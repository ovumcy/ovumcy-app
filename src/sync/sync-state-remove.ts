import { replaceRefusedBackup } from "../security/protocol-v2-backup-envelope";
import type { ProtocolV2Keys } from "../security/protocol-v2-keys";
import {
  type BuildRefusal,
  type BuiltEntry,
  removeDevices,
} from "../security/protocol-v2-registry-builder";
import type { RegistryTrust } from "../security/registry-trust-record";
import {
  isSameHead,
  loadDeviceRegistry,
  resumePendingEntry,
  saveOwnPhrase,
} from "./device-registry-state";
import type { SyncStoredBackup } from "./sync-api-client";
import {
  type OpenedBackup,
  type OwnDiary,
  sendStateChange,
  type StateChangeResult,
} from "./sync-state-change";
import {
  openServerBackup,
  type PresentState,
  readLocally,
  type ReadyState,
  requireSaved,
  runSyncState,
  settlePendingEntry,
  stateOf,
  type SyncStateContext,
  type SyncStateStop,
} from "./sync-state-read";
import {
  isInList,
  judgePhrase,
  judgeRemovalAnswer,
  type RemovalAnswer,
  type RemovalProblem,
} from "./sync-state-removal-question";
import { placeAfter, type ShownBackup } from "./sync-state-write";

/**
 * Removing a device from the list
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, "Removing a
 * device" and "When the stored backup cannot be used").
 *
 * `openRemoval` reads everything and changes nothing. The caller asks, reads again
 * and sends: over another list or another backup than the ones shown nothing goes
 * out. A removal that was stopped on the way waits as `OpenedRemoval.waiting`, with
 * its key. `finishWaitingChange` sends that same entry again; no other one can go
 * out before it.
 */

export type RemovalCopy =
  /** Opened, or none is there and nothing is lost with that. */
  | { status: "usable"; backup: OpenedBackup | null }
  /**
   * The diary here takes its place once the person agrees to `shown`. `isLost` says
   * that the server holds no backup any more, else it holds one that does not open.
   */
  | { status: "unusable"; isLost: boolean; shown: ShownBackup; diary: OwnDiary }
  /**
   * An earlier or a later version of the app made it, or the server's own words
   * about it make no sense: nothing replaces it.
   */
  | { status: "not_replaceable" };

export type OpenedRemoval = {
  state: ReadyState;
  copy: RemovalCopy;
  /** The entry of an earlier attempt that the server can still take. */
  waiting: BuiltEntry | null;
  /** The pending entry of a load from before the list was read. */
  waitingAtRead: RegistryTrust["pending"];
};

export type OpenRemovalResult =
  | { status: "opened"; opened: OpenedRemoval }
  | { status: "not_listed"; state: ReadyState }
  | Exclude<PresentState, ReadyState>;

export function openRemoval(context: SyncStateContext): Promise<OpenRemovalResult> {
  return runSyncState(async (): Promise<OpenRemovalResult> => {
    const { pending: waitingAtRead } = await readWaiting(context);
    let state = await settlePendingEntry(context);
    if (state.status === "ready" && state.isListed && readCopy(state).status !== "usable") {
      // Another device can have changed the backup or the key between the requests.
      state = await settlePendingEntry(context);
    }
    if (state.status !== "ready") {
      return state;
    }
    if (!state.isListed) {
      return { status: "not_listed", state };
    }
    return {
      status: "opened",
      opened: {
        state,
        copy: await noteKept(context, state, readCopy(state)),
        waiting: await findWaiting(context, state),
        waitingAtRead,
      },
    };
  });
}

async function readWaiting({ stores }: SyncStateContext) {
  const own = await readLocally(loadDeviceRegistry(stores));
  return "anchor" in own
    ? { pending: own.anchor.trust.pending, entry: own.pendingEntry }
    : { pending: null, entry: null };
}

/** Null too when the database lost the entry: another one can then take its place. */
async function findWaiting(
  context: SyncStateContext,
  { registry, trust: { pending } }: ReadyState,
): Promise<BuiltEntry | null> {
  if (pending === null || pending.expectedEntry !== registry.newest.hash) {
    return null;
  }
  const { entry } = await readWaiting(context);
  return entry && resumePendingEntry(registry, pending, entry);
}

/** The devices that a removal agreed to earlier still takes out. Empty without one. */
export async function findWaitingRemoval(
  context: SyncStateContext,
  state: ReadyState,
): Promise<string[]> {
  const waiting = await findWaiting(context, state);
  return waiting === null
    ? []
    : state.registry.newest.body.devices
        .map(({ device_id: deviceID }) => deviceID)
        .filter((deviceID) => !isInList(waiting, deviceID));
}

function readCopy(state: ReadyState): RemovalCopy {
  const { backup, epochKey, trust, registry } = state;
  const snapshot = openServerBackup(state);
  if (backup.status === "newest" && snapshot !== null) {
    return { status: "usable", backup: { state: stateOf(backup), snapshot } };
  }
  const { backup: newest, diaryHead } = trust;
  if (backup.status === "none") {
    const isDiaryNewest = newest === null || isSameHead(diaryHead, newest.head);
    if (epochKey !== null && isDiaryNewest) {
      return { status: "usable", backup: null };
    }
  } else if (
    backup.status === "earlier_version" ||
    (backup.status === "refused" && backup.reason === "unsupported") ||
    !isReadable(backup.stored) ||
    // Nothing signs this number, and the counter has to go above it for good. With no
    // backup verified before there is none either that the next one could follow.
    ("signed" in backup &&
      backup.signed === null &&
      (newest === null || backup.stored.generation > newest.counter + MAX_UNSIGNED_LEAD))
  ) {
    return { status: "not_replaceable" };
  }
  const replaced = backup.status === "none" ? null : backup.stored;
  return {
    status: "unusable",
    isLost: replaced === null,
    shown: { entryHash: registry.newest.hash, checksum: replaced?.checksumSHA256 ?? null },
    diary: { replaced, place: findPlace(state), dropsKept: false },
  };
}

/** This device keeps one backup that was given up: another one takes its place. */
async function noteKept(
  { stores }: SyncStateContext,
  { trust }: ReadyState,
  copy: RemovalCopy,
): Promise<RemovalCopy> {
  if (copy.status !== "unusable" || copy.isLost || trust.givenUp === null) {
    return copy;
  }
  const kept = await readLocally(stores.storage.readGivenUpBackup());
  const dropsKept = kept !== null && kept.checksumSHA256 !== copy.shown.checksum;
  return { ...copy, diary: { ...copy.diary, dropsKept } };
}

/** More backups than other devices can have made since, and few beside the whole counter. */
const MAX_UNSIGNED_LEAD = 2 ** 32;

/** The server's word alone, for a backup that did not parse: it goes into the record. */
function isReadable({ generation, checksumSHA256 }: SyncStoredBackup): boolean {
  return (
    Number.isSafeInteger(generation) && generation > 0 && /^[0-9a-f]{64}$/.test(checksumSHA256)
  );
}

function findPlace({ backup, trust: { backup: newest } }: ReadyState): OwnDiary["place"] {
  if (backup.status === "none" || backup.status === "earlier_version") {
    return placeAfter(newest);
  }
  const signed = backup.status === "newest" ? backup.envelope : backup.signed;
  if (signed !== null) {
    return newest === null ? placeAfter(signed) : replaceRefusedBackup(signed, newest);
  }
  // Nothing vouches for its bytes, so the chain goes on from the one that was
  // verified. The server takes only a number above the one it has stored.
  const place = placeAfter(newest);
  const above = placeAfter({ counter: backup.stored.generation, head: new Uint8Array(32) });
  return place && above && { ...place, counter: Math.max(place.counter, above.counter) };
}

export function isSameShown(left: ShownBackup | null, right: ShownBackup): boolean {
  return left?.entryHash === right.entryHash && left.checksum === right.checksum;
}

type SendInput = {
  /** What the person agreed to give up; it holds for this list and this backup alone. */
  agreed: ShownBackup | null;
  readSnapshot: () => Promise<Uint8Array>;
  maxBlobBytes: number;
};

export type SendRemovalResult =
  | StateChangeResult
  /** The person has not agreed yet that the diary here takes the place of `shown`. */
  | { status: "ask_about_copy" }
  | { status: "not_replaceable" }
  /** The answer leaves something open: ask again. */
  | { status: "answer_refused"; problem: RemovalProblem }
  /** An earlier change goes first. */
  | { status: "change_waiting" }
  /** This device cannot remove itself: its entry would lock out whoever signs it. */
  | { status: "own_device" }
  /** Another device has removed it already. */
  | { status: "device_gone" }
  | { status: "not_built"; reason: BuildRefusal["reason"] };

/** `opened` is what `openRemoval` read after the last question was answered. */
export function sendRemoval(
  context: SyncStateContext,
  { state, copy, waiting, waitingAtRead }: OpenedRemoval,
  input: SendInput & { deviceID: string; answer: RemovalAnswer },
): Promise<SendRemovalResult | SyncStateStop> {
  return runSyncState(async (): Promise<SendRemovalResult> => {
    const { deviceID, answer } = input;
    const { registry, device, epochKey, trust } = state;
    if (waiting !== null) {
      return { status: "change_waiting" };
    }
    if (deviceID === device.deviceID) {
      return { status: "own_device" };
    }
    if (!isInList(state, deviceID)) {
      return { status: "device_gone" };
    }
    const judged = judgeRemovalAnswer(state, deviceID, answer);
    if (!judged.ok) {
      return { status: "answer_refused", problem: judged.problem };
    }
    if (copy.status === "not_replaceable") {
      return copy;
    }
    if (!isAgreed(copy, input.agreed)) {
      return { status: "ask_about_copy" };
    }
    const built = removeDevices({
      registry,
      signer: device,
      deviceIDs: judged.deviceIDs,
      // Without the key the copy is `unusable`, and the person has agreed.
      epochKey: epochKey ?? { withoutCurrentKey: true, earlierKey: trust.epochKey },
    });
    if (!built.ok) {
      return { status: "not_built", reason: built.reason };
    }
    if (judged.ownPhraseEntry !== null) {
      await keepOwnPhrase(context, state, judged.ownPhraseEntry);
    }
    return send(context, { state, copy, waitingAtRead }, built, judged.recovery, input);
  });
}

/** Sends the waiting entry once more, with new deliveries and a new backup. */
export function finishWaitingChange(
  context: SyncStateContext,
  { state, copy, waiting, waitingAtRead }: OpenedRemoval & { waiting: BuiltEntry },
  input: SendInput,
): Promise<
  StateChangeResult | { status: "ask_about_copy" | "not_replaceable" } | SyncStateStop
> {
  return runSyncState(async () => {
    if (copy.status === "not_replaceable") {
      return copy;
    }
    return isAgreed(copy, input.agreed)
      ? send(context, { state, copy, waitingAtRead }, waiting, null, input)
      : { status: "ask_about_copy" as const };
  });
}

type SendableCopy = Exclude<RemovalCopy, { status: "not_replaceable" }>;

function isAgreed(copy: SendableCopy, agreed: ShownBackup | null): boolean {
  return copy.status === "usable" || isSameShown(agreed, copy.shown);
}

function send(
  context: SyncStateContext,
  {
    state,
    copy,
    waitingAtRead,
  }: Pick<OpenedRemoval, "state" | "waitingAtRead"> & { copy: SendableCopy },
  built: BuiltEntry,
  recovery: ProtocolV2Keys | null,
  { readSnapshot, maxBlobBytes }: SendInput,
): Promise<StateChangeResult> {
  const { device, registry: before, trust } = state;
  const backup = copy.status === "usable" ? copy.backup : copy.diary;
  return sendStateChange(context, {
    device,
    trust,
    waitingAtRead,
    before,
    built,
    backup,
    recovery,
    readSnapshot,
    maxBlobBytes,
  });
}

async function keepOwnPhrase(
  { stores, wipeEpoch }: SyncStateContext,
  { device }: ReadyState,
  entryHash: string,
): Promise<void> {
  requireSaved(await readLocally(saveOwnPhrase(stores, { device, wipeEpoch }, entryHash)));
}

/**
 * Answers the two questions about an open phrase without a removal. The point is
 * then closed on this device alone; the others ask for themselves.
 */
export function answerForPhrase(
  context: SyncStateContext,
  answer: { recoveryPhrase: string; setItMyself: boolean },
): Promise<
  | { status: "kept"; state: ReadyState }
  | { status: "answer_refused"; problem: "phrase_wrong" | "phrase_not_own" }
  | { status: "not_listed"; state: ReadyState }
  | Exclude<PresentState, ReadyState>
> {
  return runSyncState(async () => {
    const state = await settlePendingEntry(context);
    if (state.status !== "ready") {
      return state;
    }
    if (!state.isListed) {
      return { status: "not_listed" as const, state };
    }
    const judged = judgePhrase(state, answer);
    if (!judged.ok) {
      return { status: "answer_refused" as const, problem: judged.problem };
    }
    await keepOwnPhrase(context, state, judged.ownPhraseEntry);
    const trust = { ...state.trust, ownPhraseEntry: judged.ownPhraseEntry };
    return { status: "kept" as const, state: { ...state, trust } };
  });
}
