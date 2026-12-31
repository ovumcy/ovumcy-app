import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

import type { VerifiedBackupState } from "./protocol-v2-backup-envelope";

/**
 * What the device keeps beside its keys about the signed device registry
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, rule 5
 * and "State write"). The parts share one secure-storage value, so that an
 * accepted list and the key that goes with it are stored together or not at
 * all. Like the store itself, this module loads no v2 cryptography.
 */
export type RegistryTrust = {
  /** The newest entry this device has verified; null before it has joined. */
  trusted: TrustedEntry | null;
  /**
   * The newest epoch key this device holds of that list. Once another device has
   * advanced the epoch it is the earlier one, until the delivery is opened:
   * `currentEpochKey` tells them apart.
   */
  epochKey: StoredEpochKey | null;
  /** An entry this device built and sent, until the registry settles it. */
  pending: PendingEntry | null;
  /** The newest backup verified in the scope of the trusted entry. */
  backup: StoredBackupState | null;
  /**
   * Head of the backup that the local diary is based on: the last one this device
   * made from its diary, or restored. It can be older than `backup`, after a key
   * change over a newer backup of another device; an upload then asks first.
   * `LOST_DIARY_HEAD` after the local database was lost.
   */
  diaryHead: Uint8Array | null;
  /**
   * The last backup this device sent from its own diary, until the server's
   * answer or the stored backup shows what became of it.
   */
  upload: StoredBackupState | null;
  /**
   * Hash of the entry that set the phrase in force, once the person has typed that
   * phrase here and said that they set it themselves. A later phrase needs its own
   * answer.
   */
  ownPhraseEntry: string | null;
  /** What belongs to the backup that the own diary has replaced: see `GivenUpBackup`. */
  givenUp: GivenUpBackup | null;
  /** What this device did about the recovery package of the epoch of `epochKey`. */
  packageTrace: PackageTrace | null;
};

/**
 * This device's replacement of the recovery package.
 * - `due`: another device began the epoch and sealed its package; this one still owes
 *   one of its own, once.
 * - `sent`: the owed one is on its way in the place of `replaced`.
 * - `asked`: the same for one more that the person asked for.
 * - `settled`: nothing is owed. No device puts `replaced` back, so a server that shows
 *   it again shows an earlier state.
 */
export type PackageTrace = {
  step: "due" | "sent" | "asked" | "settled";
  /** SHA-256 of a package body in lowercase hex. */
  replaced: string | null;
};

/**
 * A backup that could not be used is kept in the local database for some days, and
 * here the key that was held then, which may open it. `until` is in milliseconds.
 */
export type GivenUpBackup = { epochKey: StoredEpochKey | null; until: number };

/**
 * `checksum` is the SHA-256 of the whole envelope in lowercase hex, as the server
 * stores it: after a restore two backups can carry the same counter.
 */
export type StoredBackupState = VerifiedBackupState & { checksum: string };

/** `hash` is the entry hash in lowercase hex. */
export type TrustedEntry = { seq: number; hash: string };

export type StoredEpochKey = { epoch: number; key: Uint8Array };

/**
 * What the request that sends an entry expects the server to hold. The server
 * commits it only while all three are true; the checksum it compares for a request
 * that brings a backup.
 */
export type ExpectedServerState = {
  /** Hash of the newest entry stored there; null when it holds no registry. */
  expectedEntry: string | null;
  /** 0 when it holds no backup. */
  expectedGeneration: number;
  /**
   * `StoredBackupState.checksum` of the backup that the request replaces; null
   * when the server holds none, and undefined when the request brings no backup.
   * After a restore of the server the generation alone does not say which it is.
   */
  expectedChecksum: string | null | undefined;
};

/** The epoch and the epoch key are the ones the entry leads to. */
export type PendingEntry = TrustedEntry &
  StoredEpochKey &
  /** Of the last request: the same one goes out again with these. */
  ExpectedServerState & {
    /**
     * The highest generation any request with this entry expected. An earlier one
     * can still be on its way, so this one decides when the entry is too late.
     */
    highestGeneration: number;
    /**
     * For a first list `phraseFingerprintHex` of the phrase that opens it. The person
     * can change the phrase while the entry waits, and the entry keeps the earlier
     * one. Null when it is not known, and for every other entry.
     */
    phraseFingerprint: string | null;
  };

export function isSameExpected(
  left: ExpectedServerState,
  right: ExpectedServerState,
): boolean {
  return (
    left.expectedEntry === right.expectedEntry &&
    left.expectedGeneration === right.expectedGeneration &&
    left.expectedChecksum === right.expectedChecksum
  );
}

/**
 * In the place of `diaryHead` once the local database was lost: the diary here is no
 * longer the one that any backup was made from, `upload` included. No backup has it.
 */
export const LOST_DIARY_HEAD = new Uint8Array(32);

export function hasLostDiary({ diaryHead }: Pick<RegistryTrust, "diaryHead">): boolean {
  return diaryHead !== null && diaryHead.every((byte) => byte === 0);
}

export const NO_REGISTRY_TRUST: RegistryTrust = {
  trusted: null,
  epochKey: null,
  pending: null,
  backup: null,
  diaryHead: null,
  upload: null,
  ownPhraseEntry: null,
  givenUp: null,
  packageTrace: null,
};

const HEX_32_BYTES = /^[0-9a-f]{64}$/;
const PHRASE_FINGERPRINT = /^[0-9a-f]{16}$/;
/** A package on its way names the one it replaces; a due one names none. */
const PACKAGE_TRACE = /^(?:(sent|asked|settled) ([0-9a-f]{64})|(due|settled))$/;
const MAX_U32 = 0xffffffff;

type TrustMembers = {
  trusted: unknown;
  epoch_key: unknown;
  pending: unknown;
  backup: unknown;
  diary_head: unknown;
  upload: unknown;
  own_phrase: unknown;
  given_up: unknown;
  package: unknown;
};

export function encodeRegistryTrust({
  trusted,
  epochKey,
  pending,
  backup,
  diaryHead,
  upload,
  ownPhraseEntry,
  givenUp,
  packageTrace,
}: RegistryTrust): TrustMembers {
  return {
    trusted: trusted && encodeEntry(trusted),
    epoch_key: epochKey && encodeKey(epochKey),
    pending: pending && {
      ...encodeEntry(pending),
      ...encodeKey(pending),
      expected_entry: pending.expectedEntry,
      expected_generation: pending.expectedGeneration,
      expected_checksum: pending.expectedChecksum,
      highest_generation: pending.highestGeneration,
      phrase_fingerprint: pending.phraseFingerprint,
    },
    backup: backup && encodeBackup(backup),
    diary_head: diaryHead && bytesToHex(diaryHead),
    upload: upload && encodeBackup(upload),
    own_phrase: ownPhraseEntry,
    given_up: givenUp && {
      until: givenUp.until,
      epoch_key: givenUp.epochKey && encodeKey(givenUp.epochKey),
    },
    // Short, because the whole value may take 1800 characters.
    package: packageTrace && encodePackageTrace(packageTrace),
  };
}

/**
 * Null when a member is missing or damaged. A missing one is not read as "none":
 * the device would then take any chain for its own.
 */
export function decodeRegistryTrust(
  members: Record<string, unknown>,
): RegistryTrust | null {
  const trusted = nullable(members.trusted, decodeEntry);
  const epochKey = nullable(members.epoch_key, decodeKey);
  const pending = nullable(members.pending, (value) => {
    const entry = decodeEntry(value);
    const key = decodeKey(value);
    const expected = decodeExpected(value);
    const {
      highest_generation: highestGeneration,
      phrase_fingerprint: phraseFingerprint,
    } = value;
    return entry &&
      key &&
      expected &&
      isInteger(highestGeneration, expected.expectedGeneration, Number.MAX_SAFE_INTEGER) &&
      (phraseFingerprint === null || isPhraseFingerprint(phraseFingerprint))
      ? { ...entry, ...key, ...expected, highestGeneration, phraseFingerprint }
      : null;
  });
  const backup = nullable(members.backup, decodeBackup);
  const diaryHead = members.diary_head;
  const upload = nullable(members.upload, decodeBackup);
  const ownPhraseEntry = members.own_phrase;
  const givenUp = nullable(members.given_up, ({ until, epoch_key }) => {
    const key = nullable(epoch_key, decodeKey);
    return isInteger(until, 0, Number.MAX_SAFE_INTEGER) && key !== undefined
      ? { until, epochKey: key }
      : null;
  });
  const packageTrace = members.package === null ? null : decodePackageTrace(members.package);
  return trusted === undefined ||
    epochKey === undefined ||
    pending === undefined ||
    backup === undefined ||
    (diaryHead !== null && !isHex(diaryHead)) ||
    upload === undefined ||
    (ownPhraseEntry !== null && !isHex(ownPhraseEntry)) ||
    givenUp === undefined ||
    packageTrace === undefined
    ? null
    : {
        trusted,
        epochKey,
        pending,
        backup,
        diaryHead: diaryHead === null ? null : hexToBytes(diaryHead),
        upload,
        ownPhraseEntry,
        givenUp,
        packageTrace,
      };
}

function encodePackageTrace({ step, replaced }: PackageTrace): string {
  return replaced === null ? step : `${step} ${replaced}`;
}

/** Undefined stands for a damaged value. */
function decodePackageTrace(value: unknown): PackageTrace | undefined {
  const parts = typeof value === "string" ? PACKAGE_TRACE.exec(value) : null;
  return parts
    ? {
        step: (parts[1] ?? parts[3]) as PackageTrace["step"],
        replaced: parts[2] ?? null,
      }
    : undefined;
}

function encodeEntry({ seq, hash }: TrustedEntry) {
  return { seq, hash };
}

function encodeBackup({ counter, epoch, registrySeq, head, checksum }: StoredBackupState) {
  return { counter, epoch, registry_seq: registrySeq, head: bytesToHex(head), checksum };
}

function encodeKey({ epoch, key }: StoredEpochKey) {
  return { epoch, key: bytesToHex(key) };
}

function decodeEntry({ seq, hash }: Record<string, unknown>): TrustedEntry | null {
  return isInteger(seq, 0, Number.MAX_SAFE_INTEGER) && isHex(hash) ? { seq, hash } : null;
}

function decodeKey({ epoch, key }: Record<string, unknown>): StoredEpochKey | null {
  return isInteger(epoch, 1, MAX_U32) && isHex(key) ? { epoch, key: hexToBytes(key) } : null;
}

function decodeExpected({
  expected_entry: expectedEntry,
  expected_generation: expectedGeneration,
  expected_checksum: expectedChecksum,
}: Record<string, unknown>): ExpectedServerState | null {
  return (expectedEntry === null || isHex(expectedEntry)) &&
    isInteger(expectedGeneration, 0, Number.MAX_SAFE_INTEGER) &&
    isChecksumFor(expectedGeneration, expectedChecksum)
    ? { expectedEntry, expectedGeneration, expectedChecksum }
    : null;
}

function isChecksumFor(
  generation: number,
  value: unknown,
): value is ExpectedServerState["expectedChecksum"] {
  return value === undefined || (generation === 0 ? value === null : isHex(value));
}

function decodeBackup({
  counter,
  epoch,
  registry_seq: registrySeq,
  head,
  checksum,
}: Record<string, unknown>): StoredBackupState | null {
  return isInteger(counter, 1, Number.MAX_SAFE_INTEGER) &&
    isInteger(epoch, 1, MAX_U32) &&
    isInteger(registrySeq, 0, Number.MAX_SAFE_INTEGER) &&
    isHex(head) &&
    isHex(checksum)
    ? { counter, epoch, registrySeq, head: hexToBytes(head), checksum }
    : null;
}

export function isPhraseFingerprint(value: unknown): value is string {
  return typeof value === "string" && PHRASE_FINGERPRINT.test(value);
}

/** Null stays null; undefined stands for a damaged value. */
function nullable<T>(
  value: unknown,
  decode: (value: Record<string, unknown>) => T | null,
): T | null | undefined {
  if (value === null) {
    return null;
  }
  return typeof value === "object"
    ? (decode(value as Record<string, unknown>) ?? undefined)
    : undefined;
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
}

function isHex(value: unknown): value is string {
  return typeof value === "string" && HEX_32_BYTES.test(value);
}
