import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { toByteArray } from "base64-js";

import type { StoredDeviceKeys } from "../security/device-keys";
import {
  type BackupOpenFailure,
  type BackupParseFailure,
  type BackupRefusal,
  type CheckedBackupEnvelope,
  checkBackupEnvelope,
  openBackupEnvelope,
  parseBackupEnvelope,
} from "../security/protocol-v2-backup-envelope";
import {
  type DeliveryRefusal,
  type DeliveryResult,
  openEpochDelivery,
  type WrongKeyDelivery,
} from "../security/protocol-v2-key-delivery";
import {
  findListedDevice,
  isListedWithKeys,
  MAX_REGISTRY_ENTRIES,
  type RegistryChainRefusal,
  type VerifiedRegistry,
} from "../security/protocol-v2-registry";
import {
  acceptRegistry,
  type ChainReadOrder,
  currentEpochKey,
  type RegistryPlaceRefusal,
} from "../security/protocol-v2-registry-trust";
import {
  MAX_ENTRY_BODY_BYTES,
  readSignedBody,
  readSignedObject,
  type SignedObject,
} from "../security/protocol-v2-signed-object";
import type {
  PendingEntry,
  RegistryTrust,
  StoredBackupState,
  StoredEpochKey,
} from "../security/registry-trust-record";
import {
  type DeviceRegistryState,
  type DeviceRegistryStores,
  type DeviceRegistryWriteResult,
  isSameHead,
  loadDeviceRegistry,
  saveDeviceRegistry,
  saveEpochKey,
  saveVerifiedBackup,
} from "./device-registry-state";
import type {
  SyncAPIClient,
  SyncStateErrorCode,
  SyncStateFailure,
  SyncStoredBackup,
} from "./sync-api-client";
import type { SyncBlobRecord } from "./sync-contract";

/**
 * Reads what the sync server holds for an account under protocol v2, and stores
 * what this device may believe of it
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5). The app
 * reaches it through `sync-state-run.ts`, while the switch is on.
 *
 * The order is part of the protocol: the own state is loaded, then the list is
 * read and judged by that load, and the backup comes after the list. In another
 * order an ordinary change in between reads as a foreign list or an old backup.
 */

/** Wire `schema_version` of a v5 envelope; anything below is a protocol 1 backup. */
export const BACKUP_SCHEMA_VERSION = 6;

export type SyncStateContext = {
  /** This device in the account. Keys that were made for another id are not used. */
  deviceID: string;
  api: Pick<
    SyncAPIClient,
    | "getBlob"
    | "getEpochDelivery"
    | "getRecoveryPackage"
    | "getRegistry"
    | "putBackup"
    | "writeState"
  >;
  /**
   * Runs one request with the session of this account. A session the server has
   * ended is renewed here and the request sent once more; only a session that
   * cannot be renewed comes back as `unauthorized`.
   */
  callSync: <R>(
    call: (sessionToken: string) => Promise<R>,
  ) => Promise<R | { ok: false; errorCode: "unauthorized" }>;
  stores: DeviceRegistryStores;
  /** `readSyncWipeEpoch()` from before the first read of the run. */
  wipeEpoch: number;
  /**
   * Whether the run may go on: the sync secrets are those it began with, and
   * nobody has left it. Asked before every request and after every answer.
   */
  isCurrent: () => boolean | Promise<boolean>;
};

/** Where a run ended without an answer about the server's state. */
export type SyncStateStop =
  | {
      status: "failed";
      errorCode:
        | SyncStateErrorCode
        /** Not enough memory for this backup: try later. It says nothing about it. */
        | "out_of_memory"
        /** The list or the backup changed during every attempt: try later. */
        | "changed_meanwhile"
        /** The local database or secure storage could not be read. */
        | "local_read_failed";
      retryAfterSeconds?: number;
    }
  /** The account changed, local data was wiped, or the run was left. */
  | { status: "stopped" }
  /** The device keys cannot be used, as `readDeviceKeys` reports it. */
  | { status: "no_keys"; reason: "unreadable" | "damaged" | "unsupported" }
  /** Storage did not keep the state. Whatever the server took is found by the next read. */
  | {
      status: "not_stored";
      reason: Exclude<DeviceRegistryWriteResult["status"], "saved">;
    };

/**
 * `stored` is what the server says it holds. Only for `newest` and `key_missing`,
 * and for a refusal that comes after the signature, do the bytes bear it out: with
 * `earlier_version` they were not looked at, with `malformed` the checksum or the
 * generation did not fit, and with `unsupported` the generation is unread. A
 * start-over may name it in its request, and in its question to the person as what
 * the server claims, never as a backup that this device has read.
 */
export type ServerBackup =
  | { status: "none" }
  /** Made with protocol 1. It is recognised, and neither opened nor replaced. */
  | { status: "earlier_version"; stored: SyncStoredBackup }
  /** The newest backup of the list, verified and opened at least once. */
  | {
      status: "newest";
      stored: SyncStoredBackup;
      envelope: CheckedBackupEnvelope;
      /** Null for a backup this device had verified before: `openServerBackup` opens it. */
      snapshot: Uint8Array | null;
      /** Whether the local diary is based on it. If not, it can hold more. */
      isDiary: boolean;
    }
  /** The key of the current epoch is not on this device yet. */
  | { status: "key_missing"; stored: SyncStoredBackup; signed: SignedBackup }
  /**
   * Nothing stored has moved. `replaceable` names it where the person may put the
   * own diary in its place with an ordinary upload: only for a backup whose
   * signature was found valid. A removal can replace any that it cannot use, and
   * `signed` then names it where a listed device made it for this list.
   */
  | {
      status: "refused";
      stored: SyncStoredBackup;
      reason: BackupParseFailure | BackupRefusal | BackupOpenFailure;
      replaceable: SignedBackup | null;
      signed: SignedBackup | null;
    };

export type SignedBackup = { counter: number; head: Uint8Array };

/** Why the current epoch key could not be taken from what was sealed to its reader. */
export type KeyRefusal =
  /** The server holds nothing for this reader, or something that cannot be used. */
  | { reason: "missing" | DeliveryRefusal["reason"] }
  /** `senderID` sealed no key that the list commits to. Never a wrong phrase. */
  | Omit<WrongKeyDelivery, "ok">;

/** The list is this device's own and is stored. */
export type ReadyState = {
  status: "ready";
  device: StoredDeviceKeys;
  registry: VerifiedRegistry;
  trust: RegistryTrust;
  /** The key of the current epoch; null while only an earlier one is held. */
  epochKey: StoredEpochKey | null;
  /** Why a listed device has no current key, after a second look at the list. */
  keyRefusal: KeyRefusal | null;
  /** False once another device has removed this one, and until it has joined. */
  isListed: boolean;
  backup: ServerBackup;
};

/** The server holds no list, and this device knows of none that was stored. */
export type NoListState = {
  status: "no_list";
  /** Null while this device has no keys. */
  own: Extract<DeviceRegistryState, { anchor: unknown }> | null;
  /**
   * What the server says is there all the same, unread as in `ServerBackup`; only a
   * start-over replaces it.
   */
  leftBehind: SyncStoredBackup | null;
  /** Whether that was made with protocol 1. */
  isEarlierVersion: boolean;
};

export type PresentState =
  | ReadyState
  | NoListState
  /** A list is there, and this device is no member: joining takes the phrase. */
  | { status: "not_member" }
  /** The stored keys are those of another account or device id: clear them first. */
  | { status: "other_device_keys" }
  /** The server lacks entries this device has verified. Nothing is uploaded over that. */
  | { status: "list_shortened" }
  /** Not this device's list, or no valid one. Never the phrase's fault. */
  | {
      status: "list_refused";
      reason: Exclude<
        RegistryChainRefusal["reason"] | RegistryPlaceRefusal["reason"],
        "shorter" | "empty"
      >;
    }
  | SyncStateStop;

/** Ends a run from any depth; `runSyncState` turns it into the result. */
export class SyncStateStopError extends Error {
  constructor(readonly stop: SyncStateStop) {
    super("sync_state_stop");
  }
}

export async function runSyncState<R>(run: () => Promise<R>): Promise<R | SyncStateStop> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof SyncStateStopError) {
      return error.stop;
    }
    // A failed allocation, in the cipher or in base64.
    if (error instanceof RangeError) {
      return { status: "failed", errorCode: "out_of_memory" };
    }
    throw error;
  }
}

/** One read of the list and the backup, with everything verified in it stored. */
export function readPresentState(context: SyncStateContext): Promise<PresentState> {
  return runSyncState(async () => (await readState(context, null)).state);
}

/**
 * Reads the state, and with it finds out what became of an entry that waits for
 * its answer. A list that contains the entry settles it. A later backup than its
 * request expects ends it too, but only by a list that is read after that
 * backup: a backup read after the list can have come with the entry. What still
 * waits afterwards may be sent again.
 */
export function settlePendingEntry(context: SyncStateContext): Promise<PresentState> {
  return runSyncState(async () => {
    const { state, waitingAtRead } = await readState(context, null);
    // An entry that was stored during this read is left to the next one.
    if (state.status !== "ready" || state.backup.status !== "newest" || !waitingAtRead) {
      return state;
    }
    const { counter } = state.backup.envelope;
    return state.trust.pending !== null && counter > waitingAtRead.highestGeneration
      ? (await readState(context, { waitingAtRead, readAfterBackup: counter })).state
      : state;
  });
}

/** The snapshot of the newest backup. */
export function openServerBackup({
  epochKey,
  backup,
}: Pick<ReadyState, "epochKey" | "backup">): Uint8Array | null {
  if (backup.status !== "newest" || epochKey === null) {
    return null;
  }
  if (backup.snapshot !== null) {
    return backup.snapshot;
  }
  const opened = openBackupEnvelope(backup.envelope, epochKey.key);
  return opened.ok ? opened.snapshot : null;
}

/** Sends one request, unless the run has ended meanwhile. */
export async function requestSync<R>(
  context: SyncStateContext,
  call: (sessionToken: string) => Promise<R>,
): Promise<R | { ok: false; errorCode: "unauthorized" }> {
  await requireCurrent(context);
  const result = await context.callSync(call);
  await requireCurrent(context);
  return result;
}

export async function requireCurrent({ isCurrent }: SyncStateContext): Promise<void> {
  if (!(await isCurrent())) {
    throw new SyncStateStopError({ status: "stopped" });
  }
}

export function stopAtFailure({
  errorCode,
  retryAfterSeconds,
}: SyncStateFailure): SyncStateStopError {
  return new SyncStateStopError({
    status: "failed",
    errorCode,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  });
}

/** What the state in storage is after the write. */
export function requireSaved(result: DeviceRegistryWriteResult): RegistryTrust {
  if (result.status !== "saved") {
    throw new SyncStateStopError(
      result.status === "wiped" || result.status === "other_device"
        ? { status: "stopped" }
        : { status: "not_stored", reason: result.status },
    );
  }
  return result.trust;
}

/** Rejecting is how the database says that it cannot be read. */
export async function readLocally<T>(read: Promise<T>): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof RangeError) {
      throw error;
    }
    throw new SyncStateStopError({ status: "failed", errorCode: "local_read_failed" });
  }
}

const MAX_ATTEMPTS = 3;

/** Another flow, or another device, moved the state during the attempt. */
const AGAIN = "again";
/** The backup names a later entry than the list ended with. */
const LIST_BEHIND = "list_behind";
/** The own delivery gave no key that fits the list. */
const KEY_REFUSED = "key_refused";

/** What has sent the reader back to the list. Each does it once. */
type SecondLooks = { atBackup: boolean; atKey: boolean };

/** `waitingAtRead` is the entry that waited before anything was asked of the server. */
async function readState(
  context: SyncStateContext,
  order: Required<ChainReadOrder> | null,
): Promise<{ state: PresentState; waitingAtRead: PendingEntry | null }> {
  const looks: SecondLooks = { atBackup: false, atKey: false };
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const own = await readLocally(loadDeviceRegistry(context.stores));
    const state = await tryReadState(context, own, order, looks);
    if (state === LIST_BEHIND) {
      looks.atBackup = true;
    } else if (state === KEY_REFUSED) {
      looks.atKey = true;
    } else if (state !== AGAIN) {
      return { state, waitingAtRead: "anchor" in own ? own.anchor.trust.pending : null };
    }
  }
  throw new SyncStateStopError({ status: "failed", errorCode: "changed_meanwhile" });
}

async function tryReadState(
  context: SyncStateContext,
  own: DeviceRegistryState,
  order: Required<ChainReadOrder> | null,
  looks: SecondLooks,
): Promise<PresentState | typeof AGAIN | typeof LIST_BEHIND | typeof KEY_REFUSED> {
  const { stores, wipeEpoch } = context;
  if (!("anchor" in own) && own.status !== "absent") {
    return { status: "no_keys", reason: own.status };
  }
  // The keys outlive a sign-in to another account and a recovery with the phrase.
  if ("anchor" in own && own.device.deviceID !== context.deviceID) {
    return { status: "other_device_keys" };
  }
  const chain = await readServerChain(context);
  if (chain.length === 0 && !("anchor" in own && own.anchor.trust.trusted)) {
    return readWithoutList(context, "anchor" in own ? own : null);
  }
  if (!("anchor" in own)) {
    return { status: "not_member" };
  }

  const { device, anchor } = own;
  const accepted = acceptRegistry(chain, anchor);
  if (!accepted.ok) {
    if (accepted.reason === "shorter" || accepted.reason === "empty") {
      return { status: "list_shortened" };
    }
    const isStranger = anchor.trust.trusted === null;
    return isStranger && (accepted.reason === "foreign" || accepted.reason === "unplaced")
      ? { status: "not_member" }
      : { status: "list_refused", reason: accepted.reason };
  }

  const { registry } = accepted;
  const writer = { device, wipeEpoch };
  const saved = await saveDeviceRegistry(
    stores,
    writer,
    registry,
    order ?? { waitingAtRead: anchor.trust.pending },
  );
  if (saved.status === "outdated") {
    return AGAIN;
  }
  let trust = requireSaved(saved);
  const isListed = isListedWithKeys(registry.newest.body, device.deviceID, device.keys);
  let keyRefusal: KeyRefusal | null = null;
  if (isListed && currentEpochKey(trust, registry) === null) {
    const received = await receiveEpochKey(context, registry, device);
    if (received.ok) {
      const kept = await saveEpochKey(stores, writer, registry, received.epochKey);
      if (kept.status === "outdated") {
        return AGAIN;
      }
      trust = requireSaved(kept);
      // Another device began this epoch and sealed the recovery package too. Nothing
      // here checks that one: only the phrase opens it. A package of this device's own
      // would be sent from here, and the state write takes none without an entry.
    } else if (looks.atKey) {
      const { ok: _, ...refusal } = received;
      keyRefusal = refusal;
    } else {
      return KEY_REFUSED;
    }
  }
  const epochKey = currentEpochKey(trust, registry);
  const state = {
    status: "ready" as const,
    device,
    registry,
    trust,
    epochKey,
    keyRefusal,
    isListed,
  };

  const blob = await readServerBlob(context);
  if (blob === null) {
    return { ...state, backup: { status: "none" } };
  }
  const backup = judgeBackup(blob, registry, trust, epochKey);
  if (backup.status === "refused" && backup.reason === "registry_behind") {
    // Once: a second time the refusal of this backup is final.
    return looks.atBackup ?{ ...state, backup } : LIST_BEHIND;
  }
  if (backup.status !== "newest") {
    return { ...state, backup };
  }
  const stored = await saveVerifiedBackup(stores, writer, registry, stateOf(backup));
  if (stored.status === "outdated") {
    return AGAIN;
  }
  const settled = requireSaved(stored);
  const isDiary = isSameHead(settled.diaryHead, backup.envelope.head);
  return { ...state, trust: settled, backup: { ...backup, isDiary } };
}

/**
 * The current key from the delivery made for this device. A device that was offline
 * through several changes needs no other: the backup is under the newest key.
 */
async function receiveEpochKey(
  context: SyncStateContext,
  registry: VerifiedRegistry,
  device: StoredDeviceKeys,
): Promise<DeliveryResult | { ok: false; reason: "missing" }> {
  const { deviceID } = device;
  const answer = await requestSync(context, (token) =>
    context.api.getEpochDelivery(token, { deviceID }),
  );
  if (answer.ok) {
    return openEpochDelivery(answer.delivery, registry, device);
  }
  if (answer.errorCode === "delivery_not_found") {
    return { ok: false, reason: "missing" };
  }
  throw stopAtFailure(answer);
}

async function readWithoutList(
  context: SyncStateContext,
  own: NoListState["own"],
): Promise<NoListState> {
  const blob = await readServerBlob(context);
  return {
    status: "no_list",
    own,
    leftBehind: blob && storedOf(blob),
    isEarlierVersion: blob !== null && blob.schemaVersion < BACKUP_SCHEMA_VERSION,
  };
}

/** The whole list as the server shows it, with nothing in it checked. */
export async function readServerChain(context: SyncStateContext): Promise<SignedObject[]> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const entries: unknown[] = [];
    let newestHash: string | undefined;
    for (;;) {
      const page = await requestSync(context, (token) =>
        context.api.getRegistry(token, { fromSeq: entries.length }),
      );
      if (!page.ok) {
        throw stopAtFailure(page);
      }
      const { newest } = page;
      if (newestHash !== undefined && newest?.entryHash !== newestHash) {
        // The list moved between two pages: they need not belong together.
        break;
      }
      if (newest === null) {
        return [];
      }
      newestHash = newest.entryHash;
      const { length } = page.entries;
      if (length === 0 || entries.length + length > MAX_REGISTRY_ENTRIES) {
        throw stopAtFailure({ ok: false, errorCode: "invalid_response" });
      }
      entries.push(...page.entries.map(entryOf));
      if (entries.length > newest.seq) {
        // Checked by the reader that accepts the chain.
        return entries as SignedObject[];
      }
    }
  }
  throw new SyncStateStopError({ status: "failed", errorCode: "changed_meanwhile" });
}

/**
 * What the check of the chain reads of an entry. Whatever else a server puts
 * there, or a body above the bound, would be held for every entry of the list.
 */
function entryOf(value: unknown): unknown {
  const parts = readSignedObject(value, MAX_ENTRY_BODY_BYTES);
  if (parts !== null) {
    return parts.signed;
  }
  // The body alone still tells an entry of a later version from a damaged one.
  return readSignedBody(value, MAX_ENTRY_BODY_BYTES) === null
    ? null
    : { body: (value as SignedObject).body };
}

export async function readServerBlob(context: SyncStateContext): Promise<SyncBlobRecord | null> {
  const result = await requestSync(context, (token) => context.api.getBlob(token));
  if (result.ok) {
    return result.blob;
  }
  if (result.errorCode === "blob_not_found") {
    return null;
  }
  throw stopAtFailure(result);
}

function storedOf({ generation, checksumSHA256 }: SyncBlobRecord): SyncStoredBackup {
  return { generation, checksumSHA256 };
}

/** Decides about the backup by the list, and changes nothing. */
export function judgeBackup(
  blob: SyncBlobRecord,
  registry: VerifiedRegistry,
  trust: RegistryTrust,
  epochKey: StoredEpochKey | null,
): ServerBackup {
  const stored = storedOf(blob);
  if (blob.schemaVersion < BACKUP_SCHEMA_VERSION) {
    return { status: "earlier_version", stored };
  }
  const refused = (
    reason: Extract<ServerBackup, { status: "refused" }>["reason"],
    signed: SignedBackup | null = null,
  ): ServerBackup => ({ status: "refused", stored, reason, replaceable: null, signed });

  const bytes = decodeBlob(blob);
  if (bytes === null) {
    return refused("malformed");
  }
  const parsed = parseBackupEnvelope(bytes);
  if (!parsed.ok) {
    return refused(parsed.reason);
  }
  const { envelope } = parsed;
  if (envelope.counter !== blob.generation) {
    return refused("malformed");
  }

  const { body } = registry.newest;
  const author = findListedDevice(body, bytesToHex(envelope.authorId));
  const checked = checkBackupEnvelope(envelope, {
    scopeId: hexToBytes(body.scope_id),
    registrySeq: body.seq,
    epoch: body.epoch,
    authorSigningKey: author ? hexToBytes(author.sig_pk) : null,
    newestBackup: isOwnUpload(envelope, trust) ? null : trust.backup,
  });
  const { counter, head } = envelope;
  const signed = { counter, head };
  if (!checked.ok) {
    const { reason } = checked;
    // Both come after the signature was found valid.
    const isReplaceable = reason === "rollback" || reason === "diverged";
    // The other refusals of a listed author do too, but for these two.
    const isSigned = author !== null && reason !== "bad_signature" && reason !== "foreign_scope";
    return {
      ...refused(reason, isSigned ? signed : null),
      replaceable: isReplaceable ? signed : null,
    } as ServerBackup;
  }
  if (epochKey === null) {
    return { status: "key_missing", stored, signed };
  }
  if (isSameHead(trust.backup?.head ?? null, envelope.head)) {
    return { status: "newest", stored, envelope: checked.envelope, snapshot: null, isDiary: false };
  }
  const opened = openBackupEnvelope(checked.envelope, epochKey.key);
  return opened.ok
    ? {
        status: "newest",
        stored,
        envelope: checked.envelope,
        snapshot: opened.snapshot,
        isDiary: false,
      }
    : refused(opened.reason, signed);
}

/**
 * A backup that this device sent in the place of a refused one names that one,
 * and not the newest it had verified. After a lost answer the device knows it by
 * its head; the signature, the scope and the epoch are checked as always.
 */
function isOwnUpload(
  { counter, head }: { counter: number; head: Uint8Array },
  { backup, upload }: RegistryTrust,
): boolean {
  return (
    upload !== null &&
    isSameHead(upload.head, head) &&
    counter > (backup === null ? 0 : backup.counter)
  );
}

/** Null when the text is no base64, or not what the server says it stored. */
function decodeBlob({ ciphertextBase64, checksumSHA256 }: SyncBlobRecord): Uint8Array | null {
  let bytes: Uint8Array;
  try {
    bytes = toByteArray(ciphertextBase64);
  } catch (error) {
    if (error instanceof RangeError) {
      throw error;
    }
    return null;
  }
  return bytesToHex(sha256(bytes)) === checksumSHA256 ? bytes : null;
}

export function stateOf({
  envelope,
  stored,
}: Extract<ServerBackup, { status: "newest" }>): StoredBackupState {
  const { counter, epoch, registrySeq, head } = envelope;
  return { counter, epoch, registrySeq, head, checksum: stored.checksumSHA256 };
}
