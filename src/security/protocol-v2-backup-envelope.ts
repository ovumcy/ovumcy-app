import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { getRandomBytes } from "expo-crypto";

import { DEVICE_ID_BYTES, MAX_EPOCH } from "./protocol-v2-epoch-seal";
import { AEAD_TAG_BYTES } from "./protocol-v2-hpke";
import { deriveEpochSubkeys, SCOPE_ID_BYTES } from "./protocol-v2-keys";
import { verifyEd25519Strict } from "./protocol-v2-signature";

/**
 * The v5 backup envelope
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5).
 *
 * A reader goes through three steps in this order: `parseBackupEnvelope`,
 * `checkBackupEnvelope`, `openBackupEnvelope`.
 */

const FORMAT = 5;
const SUITE = 1;

const HEAD_BYTES = 32;
const SCOPE_ID_OFFSET = 2;
const EPOCH_OFFSET = SCOPE_ID_OFFSET + SCOPE_ID_BYTES;
const COUNTER_OFFSET = EPOCH_OFFSET + 4;
const REGISTRY_SEQ_OFFSET = COUNTER_OFFSET + 8;
const PREV_HEAD_OFFSET = REGISTRY_SEQ_OFFSET + 8;
const AUTHOR_ID_OFFSET = PREV_HEAD_OFFSET + HEAD_BYTES;
const HEADER_BYTES = AUTHOR_ID_OFFSET + DEVICE_ID_BYTES;
const NONCE_BYTES = 24;
const CIPHERTEXT_OFFSET = HEADER_BYTES + NONCE_BYTES;
const SIGNATURE_BYTES = 64;
const LENGTH_PREFIX_BYTES = 4;
const MIN_ENVELOPE_BYTES =
  CIPHERTEXT_OFFSET + LENGTH_PREFIX_BYTES + AEAD_TAG_BYTES + SIGNATURE_BYTES;

const MAX_U32 = 0xffffffff;
const U32_RANGE = 2 ** 32;

const AAD_PREFIX = utf8ToBytes("ovumcy/v2/blob-aad");
const HEAD_PREFIX = utf8ToBytes("ovumcy/v2/head");
const SIGNATURE_PREFIX = utf8ToBytes("ovumcy/v2/blob-sig");

export type BackupEnvelopeHeader = {
  scopeId: Uint8Array;
  epoch: number;
  /** Also the `generation` of the blob on the wire. */
  counter: number;
  /** `seq` of the newest registry entry the author had verified. */
  registrySeq: number;
  /** Head of the backup this one replaces; zeros exactly when `counter` is 1. */
  prevHead: Uint8Array;
  authorId: Uint8Array;
};

/** The byte arrays are views into the parsed bytes, `head` excepted. */
export type BackupEnvelope = BackupEnvelopeHeader & {
  headerBytes: Uint8Array;
  nonce: Uint8Array;
  ciphertext: Uint8Array;
  signature: Uint8Array;
  /** Names this backup: the next one carries it as `prevHead`. */
  head: Uint8Array;
};

declare const checked: unique symbol;

/** Only `checkBackupEnvelope` makes one, so nothing unchecked is opened. */
export type CheckedBackupEnvelope = BackupEnvelope & { readonly [checked]: true };

/** What a device keeps of the newest backup it has verified. */
export type VerifiedBackupState = Pick<
  BackupEnvelope,
  "counter" | "epoch" | "registrySeq" | "head"
>;

export type BackupReaderState = {
  /** `scope_id`, `seq` and `epoch` of the newest registry entry verified. */
  scopeId: Uint8Array;
  registrySeq: number;
  epoch: number;
  /** The key that entry lists for the envelope's `authorId`; null if none. */
  authorSigningKey: Uint8Array | null;
  newestBackup: VerifiedBackupState | null;
};

export type BackupParseFailure =
  /** Another `format` or `suite`, such as one a later version writes. */
  | "unsupported"
  | "malformed";

export type BackupRefusal =
  | "unknown_author"
  /** Belongs to another registry, as after a start-over elsewhere. */
  | "foreign_scope"
  /** Damaged or forged: not what the listed author signed. */
  | "bad_signature"
  /** Older than the newest backup this device has verified. */
  | "rollback"
  /** Names a registry state this device has not read: read it, retry once. */
  | "registry_behind"
  /** Sealed before the key change the newest registry entry records. */
  | "superseded_epoch"
  /** Newer by counter, yet made from an older registry than the last one. */
  | "stale_author"
  /** Does not continue the newest verified backup: two histories exist. */
  | "diverged";

export type BackupOpenFailure =
  /** The epoch key does not open it, although the author signed it. */
  | "not_opened"
  | "bad_padding";

export type BackupResult<Value, Reason> =
  | ({ ok: true } & Value)
  | { ok: false; reason: Reason };

/**
 * The counter after the newest verified backup of the scope, 1 when there is
 * none. A device that replaces a refused backup passes the larger of that
 * counter and its own. Null at the last integer JSON carries exactly: the scope
 * takes no further backup, and only a start-over goes on.
 */
export function nextBackupCounter(newestCounter: number | null): number | null {
  if (newestCounter === null) {
    return 1;
  }
  // Null asks for a start-over, so a damaged stored value must not give it.
  if (!isValidCounter(newestCounter)) {
    throw new Error("invalid_backup_counter");
  }
  return newestCounter < Number.MAX_SAFE_INTEGER ? newestCounter + 1 : null;
}

/**
 * Counter and `prevHead` of the backup that this device puts in the place of one
 * it refused as a rollback or a divergence: above both, and after the refused one
 * unless that is the older one. A device that took the refused backup then takes
 * this one too. Named after its own newest one instead, two devices would refuse
 * each other's backups for ever. Null as in `nextBackupCounter`.
 */
export function replaceRefusedBackup(
  refused: Pick<BackupEnvelope, "counter" | "head">,
  newest: Pick<VerifiedBackupState, "counter" | "head">,
): Pick<BackupEnvelopeHeader, "counter" | "prevHead"> | null {
  const last = refused.counter >= newest.counter ? refused : newest;
  const counter = nextBackupCounter(last.counter);
  return counter === null ? null : { counter, prevHead: last.head };
}

/** Size of the envelope for a snapshot of this many bytes, before base64. */
export function backupEnvelopeLength(snapshotLength: number): number {
  return (
    CIPHERTEXT_OFFSET +
    padmeLength(LENGTH_PREFIX_BYTES + snapshotLength) +
    AEAD_TAG_BYTES +
    SIGNATURE_BYTES
  );
}

export function sealBackupEnvelope(input: {
  header: BackupEnvelopeHeader;
  snapshot: Uint8Array;
  epochKey: Uint8Array;
  signingSeed: Uint8Array;
}): { envelope: Uint8Array; head: Uint8Array } {
  const { header, snapshot, epochKey, signingSeed } = input;
  requireWritableHeader(header);
  const { blobKey } = deriveEpochSubkeys(epochKey, header.scopeId);

  const envelope = new Uint8Array(backupEnvelopeLength(snapshot.length));
  writeHeader(envelope, header);
  envelope.set(getRandomBytes(NONCE_BYTES), HEADER_BYTES);

  const { headerBytes, nonce, ciphertext, signature } = splitEnvelope(envelope);
  const padded = ciphertext.subarray(0, -AEAD_TAG_BYTES);
  viewOf(padded).setUint32(0, snapshot.length);
  padded.set(snapshot, LENGTH_PREFIX_BYTES);
  // In place: a diary of several years is held once, not three times.
  xchacha20poly1305(blobKey, nonce, buildAad(headerBytes)).encrypt(padded, ciphertext);

  const head = hashHead(headerBytes, nonce, ciphertext);
  signature.set(ed25519.sign(buildSignedMessage(head), signingSeed));
  return { envelope, head };
}

/** Reads the public part. Nothing in the result is authenticated yet. */
export function parseBackupEnvelope(
  bytes: Uint8Array,
): BackupResult<{ envelope: BackupEnvelope }, BackupParseFailure> {
  if (bytes.length < SCOPE_ID_OFFSET) {
    return { ok: false, reason: "malformed" };
  }
  if (bytes[0] !== FORMAT || bytes[1] !== SUITE) {
    return { ok: false, reason: "unsupported" };
  }
  if (bytes.length < MIN_ENVELOPE_BYTES) {
    return { ok: false, reason: "malformed" };
  }
  const parts = splitEnvelope(bytes);
  const header = readHeader(parts.headerBytes);
  if (!isValidHeader(header)) {
    return { ok: false, reason: "malformed" };
  }
  const head = hashHead(parts.headerBytes, parts.nonce, parts.ciphertext);
  return { ok: true, envelope: { ...header, ...parts, head } };
}

export function verifyBackupEnvelopeSignature(
  envelope: BackupEnvelope,
  authorSigningKey: Uint8Array,
): boolean {
  return verifyEd25519Strict(
    authorSigningKey,
    buildSignedMessage(envelope.head),
    envelope.signature,
  );
}

/**
 * Decides whether this device takes the backup, before any decryption. The
 * signature comes before the rules that read the header, so damage never passes
 * for a rollback. Without a key for the author nothing is authenticated: the
 * result is then a hint made of bytes a server could have changed, and no
 * reason to offer a start-over. The same holds for a failed parse. After a
 * refusal the caller keeps every value it has stored as it was.
 */
export function checkBackupEnvelope(
  envelope: BackupEnvelope,
  reader: BackupReaderState,
): BackupResult<{ envelope: CheckedBackupEnvelope }, BackupRefusal> {
  const reason =
    findOriginRefusal(envelope, reader) ?? findStateRefusal(envelope, reader);
  return reason === null
    ? { ok: true, envelope: envelope as CheckedBackupEnvelope }
    : { ok: false, reason };
}

export function openBackupEnvelope(
  envelope: CheckedBackupEnvelope,
  epochKey: Uint8Array,
): BackupResult<{ snapshot: Uint8Array }, BackupOpenFailure> {
  const { headerBytes, nonce, ciphertext, scopeId } = envelope;
  const { blobKey } = deriveEpochSubkeys(epochKey, scopeId);
  const cipher = xchacha20poly1305(blobKey, nonce, buildAad(headerBytes));
  let padded: Uint8Array;
  try {
    padded = cipher.decrypt(ciphertext);
  } catch (error) {
    // A failed allocation, which must not read as a key that does not fit.
    if (error instanceof RangeError) {
      throw error;
    }
    return { ok: false, reason: "not_opened" };
  }
  const snapshot = removePadding(padded);
  return snapshot === null
    ? { ok: false, reason: "bad_padding" }
    : { ok: true, snapshot };
}

function findOriginRefusal(
  envelope: BackupEnvelope,
  reader: BackupReaderState,
): BackupRefusal | null {
  const ownScope = sameBytes(envelope.scopeId, reader.scopeId);
  if (reader.authorSigningKey === null) {
    if (!ownScope) {
      return "foreign_scope";
    }
    // A device added since this one last read the registry is not listed yet.
    return envelope.registrySeq > reader.registrySeq ? "registry_behind" : "unknown_author";
  }
  if (!verifyBackupEnvelopeSignature(envelope, reader.authorSigningKey)) {
    return "bad_signature";
  }
  return ownScope ? null : "foreign_scope";
}

function findStateRefusal(
  envelope: BackupEnvelope,
  reader: BackupReaderState,
): BackupRefusal | null {
  const { newestBackup } = reader;
  if (newestBackup !== null && envelope.counter < newestBackup.counter) {
    return "rollback";
  }
  // Without the upper bound one listed device could write the largest
  // number, and every later honest backup would count as made from an older
  // registry.
  if (envelope.registrySeq > reader.registrySeq || envelope.epoch > reader.epoch) {
    return "registry_behind";
  }
  if (envelope.epoch < reader.epoch) {
    return "superseded_epoch";
  }
  return newestBackup === null ? null : findSuccessionRefusal(envelope, newestBackup);
}

function findSuccessionRefusal(
  envelope: BackupEnvelope,
  newest: VerifiedBackupState,
): BackupRefusal | null {
  if (envelope.counter === newest.counter) {
    return sameBytes(envelope.head, newest.head) ? null : "diverged";
  }
  if (envelope.registrySeq < newest.registrySeq || envelope.epoch < newest.epoch) {
    return "stale_author";
  }
  // A larger step leaves backups in between that this device has not seen.
  const followsDirectly = envelope.counter === newest.counter + 1;
  return followsDirectly && !sameBytes(envelope.prevHead, newest.head)
    ? "diverged"
    : null;
}

/**
 * Padmé (Nikitin et al., "Reducing Metadata Leakage from Encrypted Files and
 * Communication with PURBs"): rounds up so that a length keeps only as many
 * significant bits as its bit count needs.
 */
function padmeLength(length: number): number {
  if (!Number.isInteger(length) || length < LENGTH_PREFIX_BYTES || length > MAX_U32) {
    throw new Error("invalid_backup_length");
  }
  const exponent = floorLog2(length);
  const step = 2 ** (exponent - floorLog2(exponent) - 1);
  return Math.ceil(length / step) * step;
}

function floorLog2(value: number): number {
  return 31 - Math.clz32(value);
}

function removePadding(padded: Uint8Array): Uint8Array | null {
  const end = LENGTH_PREFIX_BYTES + viewOf(padded).getUint32(0);
  if (end > padded.length || padmeLength(end) !== padded.length) {
    return null;
  }
  for (let index = end; index < padded.length; index += 1) {
    if (padded[index] !== 0) {
      return null;
    }
  }
  return padded.subarray(LENGTH_PREFIX_BYTES, end);
}

function splitEnvelope(bytes: Uint8Array) {
  return {
    headerBytes: bytes.subarray(0, HEADER_BYTES),
    nonce: bytes.subarray(HEADER_BYTES, CIPHERTEXT_OFFSET),
    ciphertext: bytes.subarray(CIPHERTEXT_OFFSET, -SIGNATURE_BYTES),
    signature: bytes.subarray(-SIGNATURE_BYTES),
  };
}

function writeHeader(envelope: Uint8Array, header: BackupEnvelopeHeader): void {
  const view = viewOf(envelope);
  envelope[0] = FORMAT;
  envelope[1] = SUITE;
  envelope.set(header.scopeId, SCOPE_ID_OFFSET);
  view.setUint32(EPOCH_OFFSET, header.epoch);
  writeU64(view, COUNTER_OFFSET, header.counter);
  writeU64(view, REGISTRY_SEQ_OFFSET, header.registrySeq);
  envelope.set(header.prevHead, PREV_HEAD_OFFSET);
  envelope.set(header.authorId, AUTHOR_ID_OFFSET);
}

function readHeader(headerBytes: Uint8Array): BackupEnvelopeHeader {
  const view = viewOf(headerBytes);
  return {
    scopeId: headerBytes.subarray(SCOPE_ID_OFFSET, EPOCH_OFFSET),
    epoch: view.getUint32(EPOCH_OFFSET),
    counter: readU64(view, COUNTER_OFFSET),
    registrySeq: readU64(view, REGISTRY_SEQ_OFFSET),
    prevHead: headerBytes.subarray(PREV_HEAD_OFFSET, AUTHOR_ID_OFFSET),
    authorId: headerBytes.subarray(AUTHOR_ID_OFFSET),
  };
}

function isValidHeader(header: BackupEnvelopeHeader): boolean {
  return (
    Number.isInteger(header.epoch) &&
    header.epoch >= 1 &&
    header.epoch <= MAX_EPOCH &&
    isValidCounter(header.counter) &&
    Number.isSafeInteger(header.registrySeq) &&
    header.registrySeq >= 0 &&
    (header.counter === 1) === isZero(header.prevHead)
  );
}

function isValidCounter(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1;
}

function requireWritableHeader(header: BackupEnvelopeHeader): void {
  if (
    !isValidHeader(header) ||
    header.scopeId.length !== SCOPE_ID_BYTES ||
    header.prevHead.length !== HEAD_BYTES ||
    header.authorId.length !== DEVICE_ID_BYTES
  ) {
    throw new Error("invalid_backup_header");
  }
}

function buildAad(headerBytes: Uint8Array): Uint8Array {
  return concatBytes(AAD_PREFIX, headerBytes);
}

function hashHead(
  headerBytes: Uint8Array,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
): Uint8Array {
  return sha256(concatBytes(HEAD_PREFIX, headerBytes, nonce, sha256(ciphertext)));
}

function buildSignedMessage(head: Uint8Array): Uint8Array {
  return concatBytes(SIGNATURE_PREFIX, head);
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function writeU64(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, Math.floor(value / U32_RANGE));
  view.setUint32(offset + 4, value % U32_RANGE);
}

/** Not a safe integer from 2^53 on; `isValidHeader` refuses those. */
function readU64(view: DataView, offset: number): number {
  return view.getUint32(offset) * U32_RANGE + view.getUint32(offset + 4);
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

function isZero(bytes: Uint8Array): boolean {
  return bytes.every((byte) => byte === 0);
}
