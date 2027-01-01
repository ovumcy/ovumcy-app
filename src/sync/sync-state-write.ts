import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import type { DeviceKeyStore } from "../security/device-key-store";
import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import {
  backupEnvelopeLength,
  checkBackupEnvelope,
  nextBackupCounter,
  openBackupEnvelope,
  parseBackupEnvelope,
  replaceRefusedBackup,
  sealBackupEnvelope,
} from "../security/protocol-v2-backup-envelope";
import {
  openEpochDelivery,
  openRecoveryPackage,
  sealEpochDeliveries,
  sealRecoveryPackage,
} from "../security/protocol-v2-key-delivery";
import type { ProtocolV2Keys } from "../security/protocol-v2-keys";
import type { VerifiedRegistry } from "../security/protocol-v2-registry";
import { type BuiltEntry, createRegistry } from "../security/protocol-v2-registry-builder";
import { acceptRegistryWithPhrase } from "../security/protocol-v2-registry-trust";
import type { SignedObject } from "../security/protocol-v2-signed-object";
import {
  isPhraseFingerprint,
  type PendingEntry,
  type StoredBackupState,
  type StoredEpochKey,
} from "../security/registry-trust-record";
import { exceedsBlobUploadLimit } from "./bounded-response-body";
import {
  type DeviceRegistryStores,
  type DeviceRegistryWriter,
  isSameHead,
  resumePendingEntry,
  saveDeviceRegistry,
  savePendingEntry,
  saveUpload,
  saveVerifiedBackup,
} from "./device-registry-state";
import { mayBeAttempt, updatePhraseNote } from "./phrase-note";
import type {
  SyncBackupUpload,
  SyncStateErrorCode,
  SyncStoredBackup,
} from "./sync-api-client";
import {
  BACKUP_SCHEMA_VERSION,
  type NoListState,
  type PresentState,
  type ReadyState,
  readLocally,
  requestSync,
  requireSaved,
  runSyncState,
  settlePendingEntry,
  stopAtFailure,
  type SyncStateContext,
  type SyncStateStop,
  SyncStateStopError,
} from "./sync-state-read";

/**
 * Writes the state of an account under protocol v2: the first list with its first
 * backup, and every backup after it
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, "State
 * write"). The app reaches it through `sync-state-run.ts`, while the switch is on.
 *
 * What a request leads to is stored before the request is sent. An answer that
 * did not arrive says nothing: the state is read again, and the own write is
 * looked for in it before anything counts as a conflict.
 */

const NO_HEAD = new Uint8Array(32);

export type WriteContext = Omit<SyncStateContext, "stores"> & {
  stores: DeviceRegistryStores & {
    keyStore: Pick<DeviceKeyStore, "addDeviceKeySeeds">;
  };
};

/**
 * What the person was shown when they agreed to put the own diary in the place of
 * a backup. The answer holds for exactly this list entry and this backup.
 */
export type ShownBackup = {
  entryHash: string;
  /** SHA-256 of the stored envelope; null when the server held none. */
  checksum: string | null;
};

export type SaveBackupResult =
  | { status: "saved"; state: ReadyState }
  /**
   * The local diary is not based on the newest backup, or that one was refused as
   * older or as another history. Restore it first, or show it, ask, and pass
   * `shown` back as `agreed`.
   */
  | { status: "ask_first"; shown: ShownBackup; state: ReadyState }
  /** The backup there cannot be used, and nothing says that it is this list's. */
  | { status: "backup_refused"; state: ReadyState }
  /** This device was removed from the list, or has not joined it yet. */
  | { status: "not_listed"; state: ReadyState }
  /** This device's delivery gave no current key: `state.keyRefusal` says why. */
  | { status: "key_missing"; state: ReadyState }
  /** A change of the list waits for its answer: send that one first. */
  | { status: "change_waiting"; state: ReadyState }
  /** The scope takes no further backup: only a start-over goes on. */
  | { status: "counter_used_up"; state: ReadyState }
  | { status: "backup_too_large" }
  | UnsureWrite
  | Exclude<PresentState, ReadyState>;

export type UnsureWrite =
  /** What was sealed did not open again. Nothing was sent. */
  | { status: "seal_failed" }
  /** No answer came, and the state shows nothing of the write yet. Try again. */
  | { status: "unconfirmed"; errorCode: SyncStateErrorCode };

export type CreateFirstStateResult =
  /** The list and the first backup are stored, there and here. */
  | { status: "created"; state: ReadyState }
  /** This device had set the account up before; its next backup goes on from there. */
  | { status: "exists"; state: ReadyState }
  /** The same, but the account's phrase is another one: the one given opens nothing. */
  | { status: "other_phrase_stored"; state: ReadyState }
  /** Something is stored there without a list: only a start-over replaces it. */
  | { status: "occupied"; state: NoListState }
  /**
   * An earlier attempt can still arrive, and only another phrase than the one of
   * this device opens it, or nothing says which one does. Nothing was sent: ask
   * the person, and pass `entryHash` back as `agreedEntry`.
   */
  | { status: "other_phrase_waiting"; entryHash: string }
  /** There is no attempt to go on with: a new one takes the phrase. */
  | { status: "phrase_needed" }
  | { status: "backup_too_large" }
  | UnsureWrite
  | Exclude<PresentState, ReadyState | NoListState>;

/**
 * Whether the person agreed to a waiting first entry as what replaces a list or a backup,
 * and not only as the first backup of an account that holds nothing. An entry that only
 * goes on a list of others replaces nothing. The note names each start-over before it goes
 * out, and one that cannot be read counts as naming this one. Only where the database has
 * lost the row of the note alone does the entry itself have to show it, which most do.
 */
export async function mayReplaceState(
  stores: Pick<DeviceRegistryStores, "storage">,
  pending: PendingEntry | null,
): Promise<boolean> {
  return (
    pending?.seq === 0 &&
    (pending.phraseFingerprint === null ||
      pending.expectedEntry !== null ||
      pending.highestGeneration > 0 ||
      (await mayBeAttempt(stores, pending.hash)))
  );
}

/**
 * Sets up an account that holds nothing: this device, the phrase and the first
 * backup, in one write. A call after an attempt that got no answer goes on with
 * the entry of that attempt, for which the phrase is not needed again.
 */
export function createFirstState(
  context: WriteContext,
  input: {
    label: string;
    /** From the phrase the person has confirmed; null to go on with an attempt. */
    recovery: ProtocolV2Keys | null;
    /** `phraseFingerprintHex` of the phrase this device has now. */
    phraseFingerprint: string;
    /** The waiting entry that the person sends under its own phrase all the same. */
    agreedEntry?: string;
    /**
     * Lets a start-over that waits go on as the first backup. Only for an own server: in
     * the cloud the lost list may come back, so the person is asked first (`readRestart`).
     */
    mayFinishStartOver?: boolean;
    snapshot: Uint8Array;
    maxBlobBytes: number;
  },
): Promise<CreateFirstStateResult> {
  const { recovery, agreedEntry, mayFinishStartOver = false, snapshot, maxBlobBytes } = input;
  // The key store refuses a record it could not read again.
  const phraseFingerprint = isPhraseFingerprint(input.phraseFingerprint)
    ? input.phraseFingerprint
    : null;
  return runSyncState(async (): Promise<CreateFirstStateResult> => {
    if (exceedsBlobUploadLimit(backupEnvelopeLength(snapshot.length), maxBlobBytes)) {
      return { status: "backup_too_large" };
    }
    const state = await settlePendingEntry(context);
    if (state.status === "ready") {
      const entries = state.registry.entries.map(({ signed }) => signed);
      return recovery === null || isListOfPhrase(entries, recovery)
        ? { status: "exists", state }
        : { status: "other_phrase_stored", state };
    }
    if (state.status !== "no_list") {
      return state;
    }
    if (state.leftBehind !== null) {
      return { status: "occupied", state };
    }

    const waiting = state.own?.pendingEntry ?? null;
    const pending = state.own?.anchor.trust.pending ?? null;
    if (!mayFinishStartOver && (await mayReplaceState(context.stores, pending))) {
      return { status: "list_shortened" };
    }
    const waitingFingerprint = pending?.phraseFingerprint ?? null;
    const resumed = pending && waiting && resumePendingEntry(null, pending, waiting);
    if (resumed === null && recovery === null) {
      return { status: "phrase_needed" };
    }
    const isOwnPhrase =
      resumed === null ||
      (recovery === null
        ? phraseFingerprint !== null && waitingFingerprint === phraseFingerprint
        : isListOfPhrase([resumed.entry], recovery));
    if (resumed && !isOwnPhrase && agreedEntry !== resumed.registry.newest.hash) {
      return { status: "other_phrase_waiting", entryHash: resumed.registry.newest.hash };
    }
    const { deviceID, stores, wipeEpoch } = context;
    const keys = await ensureDeviceKeys(stores.keyStore, deviceID, wipeEpoch);
    if (keys.status !== "present") {
      return keysStopped(keys.status);
    }
    // Another run can have stored them since the read.
    if (keys.deviceID !== deviceID) {
      return { status: "other_device_keys" };
    }
    if (resumed === null) {
      // A note left from an earlier list would make this one a start-over that arrived. The
      // attempt stays while its entry waits: it can arrive until this list takes its place.
      const isKept = await updatePhraseNote(stores, wipeEpoch, ({ attempt, follows }) =>
        attempt !== null && attempt === pending?.hash
          ? { known: null, attempt, follows }
          : { known: null, attempt: null, follows: null },
      );
      if (!isKept) {
        throw new SyncStateStopError({ status: "not_stored", reason: "chain_not_stored" });
      }
    }
    const built =
      resumed ?? createRegistry({ device: keys, label: input.label, recovery: recovery! });
    const phrase = isOwnPhrase
      ? { recovery, phraseFingerprint }
      : { recovery: null, phraseFingerprint: waitingFingerprint };
    return sendFirstState(context, keys, built, pending, phrase, snapshot);
  });
}

/**
 * Saves the local diary as the next backup of the list. It never replaces a
 * backup that can hold more than the diary, unless `agreed` names that one.
 *
 * `readSnapshot` reads the diary once it is known which backup the diary is based
 * on. Read before that, it could lack a restore that finished in between, and
 * would replace the restored backup as if it held it.
 *
 * `givesUp` is the hash of a waiting entry that the person gives up. This backup takes
 * the generation that its request counts on, so the server can no longer take it; the
 * next read drops it. Where the entry came first, this backup follows it.
 */
export function saveNextBackup(
  context: SyncStateContext,
  input: {
    readSnapshot: () => Promise<Uint8Array>;
    maxBlobBytes: number;
    agreed?: ShownBackup;
    givesUp?: string | null;
  },
): Promise<SaveBackupResult> {
  const { readSnapshot, maxBlobBytes, agreed, givesUp = null } = input;
  return runSyncState(async (): Promise<SaveBackupResult> => {
    let state = await settlePendingEntry(context);
    let errorCode: SyncStateErrorCode = "generic";
    let sealed: { upload: SealedBackup; plan: UploadPlan } | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (state.status !== "ready") {
        return state;
      }
      const plan = planUpload(state, agreed, givesUp);
      if ("status" in plan) {
        return plan;
      }
      // The same bytes again while nothing moved: another nonce would make another
      // backup under the same counter.
      if (sealed === null || !isSamePlan(sealed.plan, plan)) {
        const snapshot = await readLocally(readSnapshot());
        if (exceedsBlobUploadLimit(backupEnvelopeLength(snapshot.length), maxBlobBytes)) {
          return { status: "backup_too_large" };
        }
        const upload = sealUpload(state.device, state.registry, plan, snapshot);
        if (upload === null) {
          return { status: "seal_failed" };
        }
        sealed = { upload, plan };
      }
      const { upload } = sealed;
      const { device, registry } = state;
      const writer = { device, wipeEpoch: context.wipeEpoch };
      requireSaved(await saveUpload(context.stores, writer, upload.state));

      const answer = await requestSync(context, (token) =>
        context.api.putBackup(token, { blob: upload.blob, replaced: plan.replaced }),
      );
      if (answer.ok && isAnswerFor(answer.blob, upload)) {
        const kept = await saveVerifiedBackup(context.stores, writer, registry, upload.state, true);
        if (kept.status !== "outdated") {
          const trust = requireSaved(kept);
          return { status: "saved", state: withOwnBackup({ ...state, trust }, upload) };
        }
        // Another run on this device has read a newer state: this backup is in it.
      }
      errorCode = answer.ok ? "invalid_response" : answer.errorCode;
      if (!answer.ok && !mayBeStored(answer.errorCode)) {
        throw stopAtFailure(answer);
      }
      state = await settlePendingEntry(context);
      if (hasBackup(state, upload)) {
        return { status: "saved", state };
      }
      if (!answer.ok && answer.errorCode === "server_busy") {
        // It says when to come back; the upload is known then all the same.
        throw stopAtFailure(answer);
      }
    }
    return { status: "unconfirmed", errorCode };
  });
}

async function sendFirstState(
  context: WriteContext,
  device: StoredDeviceKeys,
  built: BuiltEntry,
  waitingAtRead: PendingEntry | null,
  /** The phrase of the entry: its keys while they are at hand, and its fingerprint. */
  {
    recovery,
    phraseFingerprint,
  }: { recovery: ProtocolV2Keys | null; phraseFingerprint: string | null },
  snapshot: Uint8Array,
): Promise<CreateFirstStateResult> {
  const { registry, epochKey, entry } = built;
  const source = { registry, sender: device, epochKey };
  const deliveries = sealEpochDeliveries(source);
  const recoveryPackage = sealRecoveryPackage(source);
  const plan = { counter: 1, prevHead: NO_HEAD, epochKey, replaced: null };
  const upload = sealUpload(device, registry, plan, snapshot);
  if (
    upload === null ||
    !deliveries.some((delivery) => opensTo(openEpochDelivery(sent(delivery), registry, device), epochKey)) ||
    (recovery !== null &&
      !opensTo(openRecoveryPackage(sent(recoveryPackage), registry, recovery), epochKey))
  ) {
    return { status: "seal_failed" };
  }

  const { stores, wipeEpoch } = context;
  const writer: DeviceRegistryWriter = { device, wipeEpoch };
  const expected = { expectedEntry: null, expectedGeneration: 0, expectedChecksum: null };
  // The server was just seen to hold nothing. An earlier request can have expected a
  // list or a backup there: without them there is nothing left to ask about.
  const options = { waitingAtRead, agreed: expected, phraseFingerprint };
  requireSaved(await readLocally(savePendingEntry(stores, writer, built, expected, options)));
  requireSaved(await saveUpload(stores, writer, upload.state));

  let errorCode: SyncStateErrorCode = "generic";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const answer = await requestSync(context, (token) =>
      context.api.writeState(token, {
        operation: "append",
        entries: [entry],
        deliveries,
        recoveryPackage,
        blob: upload.blob,
        expectedEntry: null,
        replaced: null,
      }),
    );
    if (
      answer.ok &&
      answer.newest.entryHash === registry.newest.hash &&
      answer.generation === plan.counter
    ) {
      const settled = await saveDeviceRegistry(stores, writer, registry);
      const kept =
        settled.status === "saved"
          ? await saveVerifiedBackup(stores, writer, registry, upload.state, true)
          : settled;
      if (kept.status !== "outdated") {
        const trust = requireSaved(kept);
        const list = { device, registry, trust, epochKey, keyRefusal: null };
        const state = { status: "ready" as const, ...list, hasReturnedPackage: false };
        return { status: "created", state: withOwnBackup({ ...state, isListed: true }, upload) };
      }
      // Another run on this device has read a newer state: this entry is in it.
    }
    errorCode = answer.ok ? "invalid_response" : answer.errorCode;
    if (!answer.ok && !mayBeStored(answer.errorCode)) {
      throw stopAtFailure(answer);
    }
    const state = await settlePendingEntry(context);
    if (state.status === "ready") {
      // The list contains the own entry, or it would not have been accepted.
      return { status: "created", state };
    }
    if (state.status !== "no_list") {
      return state;
    }
    if (state.leftBehind !== null) {
      return { status: "occupied", state };
    }
    if (!answer.ok && answer.errorCode === "server_busy") {
      throw stopAtFailure(answer);
    }
  }
  return { status: "unconfirmed", errorCode };
}

/** What the next backup is made of, and what it replaces. */
type UploadPlan = {
  counter: number;
  prevHead: Uint8Array;
  epochKey: StoredEpochKey;
  replaced: SyncStoredBackup | null;
};

type SealedBackup = {
  blob: SyncBackupUpload;
  state: StoredBackupState;
  envelope: Parameters<typeof openBackupEnvelope>[0];
};

function planUpload(
  state: ReadyState,
  agreed: ShownBackup | undefined,
  givesUp: string | null,
): UploadPlan | SaveBackupResult {
  const { trust, epochKey, backup, registry } = state;
  if (!state.isListed) {
    return { status: "not_listed", state };
  }
  const { pending } = trust;
  // A start-over that expects another newest entry than this one cannot arrive here. It
  // stays in the record: should it ever land, only its key opens the new list.
  const isElsewhere = pending?.seq === 0 && pending.expectedEntry !== registry.newest.hash;
  if (pending !== null && !isElsewhere && pending.hash !== givesUp) {
    return { status: "change_waiting", state };
  }
  if (epochKey === null || backup.status === "key_missing") {
    return { status: "key_missing", state };
  }
  const isUsable =
    backup.status === "none" || backup.status === "newest" || isReplaceable(backup);
  if (!isUsable) {
    return { status: "backup_refused", state };
  }

  const replaced = backup.status === "none" ? null : backup.stored;
  const shown = {
    entryHash: registry.newest.hash,
    checksum: replaced?.checksumSHA256 ?? null,
  };
  const isDiaryNewest =
    trust.backup === null ? replaced === null : isSameHead(trust.diaryHead, trust.backup.head);
  const isBasis = backup.status !== "refused" && isDiaryNewest;
  if (!isBasis && !isSameBackup(agreed, shown)) {
    return { status: "ask_first", shown, state };
  }
  const place =
    backup.status === "refused"
      ? replaceRefusedBackup(backup.replaceable!, trust.backup!)
      : placeAfter(trust.backup);
  return place === null
    ? { status: "counter_used_up", state }
    : { ...place, epochKey, replaced };
}

function isReplaceable(backup: ReadyState["backup"]): boolean {
  return backup.status === "refused" && backup.replaceable !== null;
}

/** After the newest verified backup, also when the server has lost it. */
export function placeAfter(newest: Pick<StoredBackupState, "counter" | "head"> | null) {
  const counter = nextBackupCounter(newest?.counter ?? null);
  return counter === null ? null : { counter, prevHead: newest?.head ?? NO_HEAD };
}

function isSameBackup(agreed: ShownBackup | undefined, shown: ShownBackup): boolean {
  return agreed?.entryHash === shown.entryHash && agreed.checksum === shown.checksum;
}

function isSamePlan(left: UploadPlan, right: UploadPlan): boolean {
  return (
    left.counter === right.counter &&
    left.epochKey.epoch === right.epochKey.epoch &&
    isSameHead(left.prevHead, right.prevHead) &&
    left.replaced?.checksumSHA256 === right.replaced?.checksumSHA256
  );
}

/** Null unless the bytes that will be sent open again to the same diary. */
export function sealUpload(
  device: StoredDeviceKeys,
  { newest }: VerifiedRegistry,
  { counter, prevHead, epochKey }: UploadPlan,
  snapshot: Uint8Array,
): SealedBackup | null {
  const { scope_id, seq, epoch } = newest.body;
  const header = {
    scopeId: hexToBytes(scope_id),
    epoch,
    counter,
    registrySeq: seq,
    prevHead,
    authorId: hexToBytes(device.deviceID),
  };
  const { envelope: sealedBytes, head } = sealBackupEnvelope({
    header,
    snapshot,
    epochKey: epochKey.key,
    signingSeed: device.keys.signingSeed,
  });
  const checksumSHA256 = bytesToHex(sha256(sealedBytes));
  const ciphertextBase64 = fromByteArray(sealedBytes);

  const parsed = parseBackupEnvelope(toByteArray(ciphertextBase64));
  if (!parsed.ok) {
    return null;
  }
  // Without the newest backup: one that replaces a refused backup names that one.
  const checked = checkBackupEnvelope(parsed.envelope, {
    scopeId: header.scopeId,
    registrySeq: seq,
    epoch,
    authorSigningKey: device.keys.signingPublicKey,
    newestBackup: null,
  });
  if (!checked.ok) {
    return null;
  }
  const opened = openBackupEnvelope(checked.envelope, epochKey.key);
  return opened.ok && isSameBytes(opened.snapshot, snapshot)
    ? {
        blob: {
          schemaVersion: BACKUP_SCHEMA_VERSION,
          generation: counter,
          checksumSHA256,
          ciphertextBase64,
        },
        state: { counter, epoch, registrySeq: seq, head, checksum: checksumSHA256 },
        envelope: checked.envelope,
      }
    : null;
}

/** The object as the server will read it from the request. */
export function sent(object: SignedObject): unknown {
  return JSON.parse(JSON.stringify(object));
}

export function opensTo(
  opened: ReturnType<typeof openEpochDelivery>,
  { key }: StoredEpochKey,
): boolean {
  return opened.ok && isSameBytes(opened.epochKey.key, key);
}

function isListOfPhrase(entries: SignedObject[], recovery: ProtocolV2Keys): boolean {
  return acceptRegistryWithPhrase(entries, recovery).ok;
}

/**
 * Whether the server can have stored a write that it did not confirm: no answer,
 * an unusable one, or a conflict that an earlier request of the same write can
 * have caused.
 */
export function mayBeStored(errorCode: SyncStateErrorCode): boolean {
  switch (errorCode) {
    case "network_failed":
    case "invalid_response":
    case "server_busy":
    case "generic":
    case "registry_conflict":
    case "stale_generation":
    case "blob_registry_mismatch":
    case "start_over_required":
    case "proof_used":
      return true;
    default:
      return false;
  }
}

function isAnswerFor(
  answer: { generation: number; checksumSHA256: string },
  { blob }: SealedBackup,
): boolean {
  return (
    answer.generation === blob.generation && answer.checksumSHA256 === blob.checksumSHA256
  );
}

function hasBackup(state: PresentState, { state: { head } }: SealedBackup): state is ReadyState {
  return (
    state.status === "ready" &&
    state.backup.status === "newest" &&
    isSameHead(state.backup.envelope.head, head)
  );
}

function withOwnBackup(
  state: Omit<ReadyState, "backup">,
  { blob, envelope }: SealedBackup,
): ReadyState {
  const { generation, checksumSHA256 } = blob;
  const stored = { generation, checksumSHA256 };
  return {
    ...state,
    backup: { status: "newest", stored, envelope, snapshot: null, isDiary: true },
  };
}

export function keysStopped(
  status: "unreadable" | "damaged" | "unsupported" | "wiped" | "write_failed",
): SyncStateStop {
  switch (status) {
    case "wiped":
      return { status: "stopped" };
    case "write_failed":
      return { status: "not_stored", reason: status };
    default:
      return { status: "no_keys", reason: status };
  }
}

function isSameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}
