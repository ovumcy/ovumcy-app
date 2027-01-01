import { toByteArray } from "base64-js";

import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import {
  backupEnvelopeLength,
  nextBackupCounter,
  parseBackupEnvelope,
} from "../security/protocol-v2-backup-envelope";
import {
  openEpochDelivery,
  openRecoveryPackage,
  sealEpochDeliveries,
  sealRecoveryPackage,
} from "../security/protocol-v2-key-delivery";
import { buildRecoveryKeyId, type ProtocolV2Keys } from "../security/protocol-v2-keys";
import {
  isListedWithKeys,
  MAX_REGISTRY_ENTRIES,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "../security/protocol-v2-registry";
import { type BuiltEntry, createRegistry } from "../security/protocol-v2-registry-builder";
import { acceptRegistry, currentEpochKey } from "../security/protocol-v2-registry-trust";
import {
  MAX_ENTRY_BODY_BYTES,
  readSignedBody,
  type SignedObject,
} from "../security/protocol-v2-signed-object";
import type { RegistryTrust, StoredEpochKey } from "../security/registry-trust-record";
import { exceedsBlobUploadLimit } from "./bounded-response-body";
import {
  type DeviceRegistryState,
  type DeviceRegistryWriter,
  isSameHead,
  loadDeviceRegistry,
  resumePendingEntry,
  savePendingEntry,
  saveUpload,
} from "./device-registry-state";
import { updatePhraseNote } from "./phrase-note";
import type { SyncStateAuthorization } from "./sync-api-client";
import type { PhraseNote, SyncBlobRecord } from "./sync-contract";
import {
  BACKUP_SCHEMA_VERSION,
  decodeBlob,
  judgeBackup,
  type PresentState,
  readLocally,
  readServerBlob,
  readServerList,
  type ReadyState,
  requestSync,
  requireSaved,
  runSyncState,
  settlePendingEntry,
  stopAtFailure,
  SyncStateStopError,
} from "./sync-state-read";
import { findPlace, isPlausible, isReadable } from "./sync-state-remove";
import {
  keysStopped,
  mayBeStored,
  mayReplaceState,
  opensTo,
  placeAfter,
  sealUpload,
  sent,
  type UnsureWrite,
  type WriteContext,
} from "./sync-state-write";

/**
 * The way on where the server lost, shortened or replaced the state of the account
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, "Lost or
 * shortened server state" and "Start-over"). Everything goes out in one write, which
 * names what it replaces: until the server has taken it, what is there stays there, and
 * opens with the phrase it opened with before.
 */

export type RestartWay =
  /** The server holds the first part of this device's list, or nothing: it gets the rest. */
  | "put_back"
  /** It holds something else, and this device its whole list: that one takes the place. */
  | "whole_list"
  /** A new list with a new phrase. Every other device has to join again. */
  | "start_over";

/**
 * Why the server refused an ordinary write, where no read shows it. `entryHash` is the
 * newest entry of this device's list then: a list that has moved since is another case.
 */
export type RestartObstacle = {
  code: "named_entry_missing" | "start_over_required";
  entryHash: string | null;
};

/** The list this device is a member of, whole and with the key of its epoch. */
type HeldList = { registry: VerifiedRegistry; trust: RegistryTrust; epochKey: StoredEpochKey };

type OwnRegistry = Extract<DeviceRegistryState, { anchor: unknown }>;

export type Restart = {
  way: RestartWay;
  /** Null while this device has no keys. */
  own: OwnRegistry | null;
  held: HeldList | null;
  /** The start-over of an earlier attempt, which goes out again in place of a new one. */
  waiting: BuiltEntry | null;
  /**
   * `waiting` is the list of a first backup: the phrase that was confirmed for that opens
   * it, and nobody has agreed to a start-over yet.
   */
  isFirstBackup: boolean;
  /**
   * Of a cloud account: its account service can name a list that the server does not show,
   * which no read tells. A start-over takes the place of that one too.
   */
  isManaged: boolean;
  /**
   * With `start_over`: the list went on, or did once, past what the server shows. Another
   * device that has the rest can still put it back, and that would lose nothing.
   */
  mayComeBack: boolean;
  server: {
    /** The newest entry, as the server names it. */
    entryHash: string | null;
    /** How many entries it shows. */
    length: number;
    /** Its list, where that is a valid one. */
    registry: VerifiedRegistry | null;
    blob: SyncBlobRecord | null;
    /** Something of protocol 1 is stored there: a backup, or only its recovery package. */
    isEarlierVersion: boolean;
  };
};

/** What the person was shown as what gets replaced. The answer holds for exactly this. */
export type ShownState = {
  way: RestartWay;
  entryHash: string | null;
  generation: number;
  checksum: string | null;
  isEarlierVersion: boolean;
};

export type ReadRestartResult =
  | { status: "restart"; restart: Restart }
  /** This device can go on in the ordinary way, and must not be led to a start-over. */
  | { status: "usable"; state: ReadyState }
  /** Nothing is stored there and nothing was: the account is set up as a new one. */
  | { status: "nothing_there" }
  /** A later version of the app made the backup, and that one opens it. */
  | { status: "newer_backup" }
  | Exclude<PresentState, ReadyState>;

/** Finds the way on. What still waits for its answer is settled first. */
export function readRestart(
  context: WriteContext,
  { isManaged, obstacle = null }: { isManaged: boolean; obstacle?: RestartObstacle | null },
): Promise<ReadRestartResult> {
  return runSyncState(async (): Promise<ReadRestartResult> => {
    const state = await settlePendingEntry(context);
    const isStuckAt = (hash: string) =>
      obstacle?.code === "named_entry_missing" && obstacle.entryHash === hash;
    if (state.status === "ready") {
      const { registry } = state;
      if (state.isListed && !isUsedUp(state) && !isStuckAt(registry.newest.hash)) {
        return { status: "usable", state };
      }
    } else if (!isReplaceable(state)) {
      return state;
    }
    const hasEarlierPackage = obstacle?.code === "start_over_required";
    // The account had a list, as the account service says, and this device holds none.
    const isListForgotten =
      obstacle?.code === "named_entry_missing" && obstacle.entryHash === null;
    // The same, as the start-over says that this device began over the list.
    const pending = (state.status === "no_list" && state.own?.anchor.trust.pending) || null;
    const isListLost = isManaged && (await mayReplaceState(context.stores, pending));
    if (
      state.status === "no_list" &&
      state.leftBehind === null &&
      !hasEarlierPackage &&
      !isListForgotten &&
      !isListLost
    ) {
      return { status: "nothing_there" };
    }

    const loaded = await readLocally(loadDeviceRegistry(context.stores));
    const own = "anchor" in loaded ? loaded : null;
    const { entries, entryHash } = await readServerList(context);
    const blob = await readServerBlob(context);
    if (blob !== null && !isReadable(blob)) {
      // No request can name it.
      throw stopAtFailure({ ok: false, errorCode: "invalid_response" });
    }
    if (blob !== null && isOfLaterVersion(blob)) {
      return { status: "newer_backup" };
    }
    const checked = entries.length === 0 ? null : verifyRegistryChain(entries);
    const registry = checked?.ok ? checked.registry : null;
    const isEarlierVersion =
      blob === null
        ? entries.length === 0 && hasEarlierPackage
        : blob.schemaVersion < BACKUP_SCHEMA_VERSION;
    const server = { entryHash, length: entries.length, registry, blob, isEarlierVersion };
    if (state.status !== "ready" && own !== null && acceptRegistry(entries, own.anchor).ok) {
      // It has come back since the first read, so there is nothing to ask about.
      throw new SyncStateStopError({ status: "failed", errorCode: "changed_meanwhile" });
    }
    const held = readHeld(own);
    const found =
      held === null || state.status === "ready" || isStuckAt(held.registry.newest.hash)
        ? "start_over"
        : findWayOf(held, own!, entries, server);
    // No backup could go above the last number, and none goes out without a backup.
    const way =
      found !== "start_over" && findPlaceOf({ way: found, held, server }) === null
        ? "start_over"
        : found;
    const waiting = way === "start_over" ? findWaitingStart(own) : null;
    const isFirstBackup =
      waiting !== null && own!.anchor.trust.pending!.phraseFingerprint !== null;
    const trusted = own?.anchor.trust.trusted ?? null;
    const isShown = (hash: string) => registry?.entries.some((entry) => entry.hash === hash);
    // In the cloud a list that the first read still saw can come back just the same.
    const wasThere = isListForgotten || isListLost || (isManaged && state.status !== "no_list");
    const mayComeBack =
      way === "start_over" &&
      (trusted === null
        ? wasThere && entries.length === 0
        : isStuckAt(trusted.hash) || isShown(trusted.hash) !== true);
    const kind = { isFirstBackup, isManaged, mayComeBack };
    return { status: "restart", restart: { way, own, held, waiting, ...kind, server } };
  });
}

/** A list with no place left, or a scope that takes no further backup. */
function isUsedUp({ registry, trust }: ReadyState): boolean {
  return (
    registry.entries.length >= MAX_REGISTRY_ENTRIES ||
    nextBackupCounter(trust.backup?.counter ?? null) === null
  );
}

/** Not where a later version of the app, or a new sign-in, is the way on. */
function isReplaceable(state: Exclude<PresentState, ReadyState>): boolean {
  switch (state.status) {
    case "no_list":
    case "not_member":
    case "list_shortened":
      return true;
    case "list_refused":
      return state.reason !== "unsupported";
    default:
      return false;
  }
}

function isOfLaterVersion(blob: SyncBlobRecord): boolean {
  if (blob.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return blob.schemaVersion > BACKUP_SCHEMA_VERSION;
  }
  const bytes = decodeBlob(blob);
  const parsed = bytes && parseBackupEnvelope(bytes);
  return parsed !== null && !parsed.ok && parsed.reason === "unsupported";
}

function findWaitingStart(own: OwnRegistry | null): BuiltEntry | null {
  const pending = own?.anchor.trust.pending ?? null;
  const entry = own?.pendingEntry ?? null;
  return pending?.seq === 0 && entry ? resumePendingEntry(null, pending, entry) : null;
}

function readHeld(own: OwnRegistry | null): HeldList | null {
  if (own === null || own.anchor.registry === null) {
    return null;
  }
  const { trust, registry } = own.anchor;
  const { device } = own;
  const epochKey = currentEpochKey(trust, registry);
  return epochKey !== null && isListedWithKeys(registry.newest.body, device.deviceID, device.keys)
    ? { registry, trust, epochKey }
    : null;
}

function findWayOf(
  held: HeldList,
  { anchor }: OwnRegistry,
  entries: readonly SignedObject[],
  server: Restart["server"],
): RestartWay {
  const { blob, registry } = server;
  if (entries.length === 0) {
    return blob === null && !server.isEarlierVersion ? "put_back" : "whole_list";
  }
  const accepted = acceptRegistry(entries, anchor);
  if (!accepted.ok && accepted.reason === "shorter" && registry !== null) {
    const backup = blob && judgeBackup(blob, registry, held.trust, held.epochKey);
    // A number that nothing signs would move the counter of this list for good.
    return backup === null || isPlausible(backup, held.trust.backup) ? "put_back" : "start_over";
  }
  // The server takes no start-over into the scope it holds.
  return readScope(entries.at(-1)) === held.registry.newest.body.scope_id
    ? "start_over"
    : "whole_list";
}

/** Of an entry that need not be valid. */
function readScope(entry: SignedObject | undefined): unknown {
  const bytes = readSignedBody(entry, MAX_ENTRY_BODY_BYTES);
  try {
    const body: unknown = bytes && JSON.parse(new TextDecoder().decode(bytes));
    return (body as { scope_id?: unknown } | null)?.scope_id;
  } catch {
    return undefined;
  }
}

export function shownOf({ way, server }: Restart): ShownState {
  const { entryHash, blob, isEarlierVersion } = server;
  return {
    way,
    entryHash,
    generation: blob?.generation ?? 0,
    checksum: blob?.checksumSHA256 ?? null,
    isEarlierVersion,
  };
}

export function isSameShownState(left: ShownState | null, right: ShownState): boolean {
  return (
    left !== null &&
    left.way === right.way &&
    left.entryHash === right.entryHash &&
    left.generation === right.generation &&
    left.checksum === right.checksum &&
    left.isEarlierVersion === right.isEarlierVersion
  );
}

/**
 * Whether the diary here holds what the newest backup held that this device has
 * verified. Otherwise something in that backup can be missing from it.
 */
export function isDiaryNewest({ own }: Pick<Restart, "own">): boolean {
  const { backup, diaryHead } = own?.anchor.trust ?? { backup: null, diaryHead: null };
  return backup === null ? diaryHead === null : isSameHead(diaryHead, backup.head);
}

/**
 * Whether this device's list goes out and can be behind the one that the cloud lost, with
 * no list left there to show it. An older list lets a removed device in again and brings
 * an earlier phrase back into force.
 */
export function mayBeOutdated({ way, isManaged, server }: Restart): boolean {
  return way !== "start_over" && isManaged && server.length === 0;
}

/**
 * Whether the write can go out unasked: nothing at the server is lost by it, the diary
 * here is the newest, and the list is not put back over an empty cloud. A start-over of an
 * earlier attempt goes out again over an own server that holds nothing, because it can
 * then replace nothing either: the server takes it only while it is still empty. In the
 * cloud it is asked about: the account service can still name the lost list, and a
 * start-over ends the way back for the device that has it.
 */
export function needsNoAnswer(restart: Restart): boolean {
  const { way, held, waiting, isFirstBackup, isManaged, server } = restart;
  const { entryHash, blob, isEarlierVersion } = server;
  if (way === "put_back") {
    return (
      !mayBeOutdated(restart) &&
      isDiaryNewest(restart) &&
      (blob === null || blob.checksumSHA256 === held!.trust.backup?.checksum)
    );
  }
  const isEmpty = entryHash === null && blob === null && !isEarlierVersion;
  return waiting !== null && !isFirstBackup && isEmpty && !isManaged;
}

/** The entries that the write brings. */
function entriesOf({ way, held, server }: Restart, start: BuiltEntry | null): SignedObject[] {
  if (start !== null) {
    return [start.entry];
  }
  const entries = held!.registry.entries.map(({ signed }) => signed);
  return way === "put_back" ? entries.slice(server.length) : entries;
}

/** Whether a server with accounts of its own asks for the password. */
export function needsPassword(restart: Restart): boolean {
  return (
    restart.way !== "put_back" || entriesOf(restart, null).some(({ cosig }) => cosig !== undefined)
  );
}

/** The phrase that opens the new state, as a permission of the managed service names it. */
export function recoveryKeyIDOf(
  { way, held, waiting }: Restart,
  recovery: ProtocolV2Keys | null,
): string {
  const list = way === "start_over" ? waiting?.registry : held!.registry;
  return buildRecoveryKeyId(
    list ? toByteArray(list.newest.body.recovery_kem_pk) : recovery!.kemPublicKey,
  );
}

export type SendRestartResult =
  /** The server shows the list, and it is this device's. */
  | { status: "sent"; state: ReadyState }
  /** Something else is there than what the person was asked about. Nothing was sent. */
  | { status: "ask_first" }
  | { status: "backup_too_large" }
  | { status: "no_further_backup" }
  | { status: "seal_failed" }
  /** No answer came, and the state shows nothing of `entryHash` yet. Try again. */
  | (Extract<UnsureWrite, { status: "unconfirmed" }> & { entryHash: string })
  | Exclude<PresentState, ReadyState>;

/**
 * Sends the write for a state that was just read. `agreed` is what the person said yes
 * to; only a write that `needsNoAnswer` goes out without it.
 */
export function sendRestart(
  context: WriteContext,
  restart: Restart,
  input: {
    agreed: ShownState | null;
    label: string;
    /** From the phrase the person has kept. Not needed to send a waiting start-over again. */
    recovery: ProtocolV2Keys | null;
    authorization: SyncStateAuthorization | null;
    readSnapshot: () => Promise<Uint8Array>;
    maxBlobBytes: number;
  },
): Promise<SendRestartResult> {
  const { agreed, label, recovery, authorization, readSnapshot, maxBlobBytes } = input;
  const { way, held, waiting, own, server } = restart;
  return runSyncState(async (): Promise<SendRestartResult> => {
    if (!needsNoAnswer(restart) && !isSameShownState(agreed, shownOf(restart))) {
      return { status: "ask_first" };
    }
    const { stores, wipeEpoch, deviceID } = context;
    const keys = await ensureDeviceKeys(stores.keyStore, deviceID, wipeEpoch);
    if (keys.status !== "present") {
      return keysStopped(keys.status);
    }
    if (keys.deviceID !== deviceID) {
      return { status: "other_device_keys" };
    }
    const start =
      way === "start_over"
        ? (waiting ?? createRegistry({ device: keys, label, recovery: recovery! }))
        : null;
    const { registry, epochKey } = start ?? held!;
    const snapshot = await readLocally(readSnapshot());
    if (exceedsBlobUploadLimit(backupEnvelopeLength(snapshot.length), maxBlobBytes)) {
      return { status: "backup_too_large" };
    }
    const place = start ? placeAfter(null) : findPlaceOf(restart);
    if (place === null) {
      return { status: "no_further_backup" };
    }
    const upload = sealUpload(keys, registry, { ...place, epochKey, replaced: null }, snapshot);
    const objects = sealObjects(keys, registry, epochKey, start && recovery);
    if (upload === null || objects === null) {
      return { status: "seal_failed" };
    }

    const writer = { device: keys, wipeEpoch };
    if (start !== null) {
      await savePendingStart(context, writer, start, own, server);
    } else if (way === "whole_list") {
      // First: after a restart nothing else says that sessions of the other list can be left.
      await saveNote(context, { replacing: registry.newest.hash });
    }
    requireSaved(await saveUpload(stores, writer, upload.state));

    const { entryHash, blob } = server;
    const answer = await requestSync(context, (token) =>
      context.api.writeState(token, {
        operation: way === "put_back" ? "append" : "start_over",
        entries: entriesOf(restart, start),
        ...objects,
        blob: upload.blob,
        expectedEntry: entryHash,
        replaced: blob && { generation: blob.generation, checksumSHA256: blob.checksumSHA256 },
        ...(authorization && { authorization }),
      }),
    );
    if (!answer.ok && !mayBeStored(answer.errorCode)) {
      throw stopAtFailure(answer);
    }
    // The answer alone counts for nothing: the list has to be there.
    const state = await settlePendingEntry(context);
    const { newest } = registry;
    if (state.status === "ready" && state.registry.entries[newest.body.seq]?.hash === newest.hash) {
      return { status: "sent", state };
    }
    if (!answer.ok && answer.errorCode === "server_busy") {
      throw stopAtFailure(answer);
    }
    return {
      status: "unconfirmed",
      errorCode: answer.ok ? "invalid_response" : answer.errorCode,
      entryHash: newest.hash,
    };
  });
}

/** Above the newest backup of the list, and above the one that is there now. */
function findPlaceOf({ way, held, server }: Pick<Restart, "way" | "held" | "server">) {
  const { trust, epochKey } = held!;
  const { registry, blob } = server;
  // Another scope counts for itself, and the write replaces it whole.
  if (way === "whole_list" || blob === null || registry === null) {
    return placeAfter(trust.backup);
  }
  // By the list that the server shows: it can be of an earlier epoch than the own one.
  return findPlace({ backup: judgeBackup(blob, registry, trust, epochKey), trust });
}

/** Null unless they open again from the bytes that will be sent. */
function sealObjects(
  device: StoredDeviceKeys,
  registry: VerifiedRegistry,
  epochKey: StoredEpochKey,
  recovery: ProtocolV2Keys | null,
) {
  const source = { registry, sender: device, epochKey };
  const deliveries = sealEpochDeliveries(source);
  const recoveryPackage = sealRecoveryPackage(source);
  const isWhole =
    deliveries.some((delivery) =>
      opensTo(openEpochDelivery(sent(delivery), registry, device), epochKey),
    ) &&
    (recovery === null ||
      opensTo(openRecoveryPackage(sent(recoveryPackage), registry, recovery), epochKey));
  return isWhole ? { deliveries, recoveryPackage } : null;
}

async function saveNote(
  { stores, wipeEpoch }: WriteContext,
  begun: Partial<PhraseNote>,
): Promise<void> {
  if (!(await updatePhraseNote(stores, wipeEpoch, (note) => ({ ...note, ...begun })))) {
    throw new SyncStateStopError({ status: "not_stored", reason: "chain_not_stored" });
  }
}

async function savePendingStart(
  context: WriteContext,
  writer: DeviceRegistryWriter,
  start: BuiltEntry,
  own: OwnRegistry | null,
  { entryHash, blob }: Restart["server"],
): Promise<void> {
  // First: after a restart nothing else says that a phrase shown here may be in force.
  const begun = { attempt: start.registry.newest.hash, follows: entryHash };
  await saveNote(context, begun);
  const expected = {
    expectedEntry: entryHash,
    expectedGeneration: blob?.generation ?? 0,
    expectedChecksum: blob?.checksumSHA256 ?? null,
  };
  const waitingAtRead = own?.anchor.trust.pending ?? null;
  // The answer of the person was compared with exactly this state.
  const options = {
    waitingAtRead,
    agreed: expected,
    phraseFingerprint:
      waitingAtRead?.hash === begun.attempt ? waitingAtRead.phraseFingerprint : null,
  };
  const saved = savePendingEntry(context.stores, writer, start, expected, options);
  requireSaved(await readLocally(saved));
}
