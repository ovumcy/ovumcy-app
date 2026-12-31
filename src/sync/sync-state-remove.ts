import { replaceRefusedBackup } from "../security/protocol-v2-backup-envelope";
import type { ProtocolV2Keys } from "../security/protocol-v2-keys";
import {
  type BuildRefusal,
  type BuiltEntry,
  changePhrase,
  removeDevices,
} from "../security/protocol-v2-registry-builder";
import { hasRecoveryKeys } from "../security/protocol-v2-registry-trust";
import type { RegistryTrust, StoredBackupState } from "../security/registry-trust-record";
import {
  isSameHead,
  loadDeviceRegistry,
  resumePendingEntry,
  saveOwnPhrase,
} from "./device-registry-state";
import type { SyncStateAuthorization, SyncStoredBackup } from "./sync-api-client";
import {
  type OpenedBackup,
  type OwnDiary,
  sendStateChange,
  type StateChangeResult,
} from "./sync-state-change";
import { changesPhrase } from "./sync-state-phrase-news";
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
  judgePhraseChangeAnswer,
  judgeRemovalAnswer,
  type PhraseChangeProblem,
  type RemovalAnswer,
  type RemovalProblem,
  type StaysAnswer,
} from "./sync-state-removal-question";
import { placeAfter, type ShownBackup } from "./sync-state-write";

/**
 * Removing a device from the list and changing the recovery phrase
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

/**
 * Null too when the database lost the entry: another one can then take its place. A
 * start-over is no change of this list: see `findWaitingStartOver`.
 */
export async function findWaiting(
  context: SyncStateContext,
  { registry, trust: { pending } }: ReadyState,
): Promise<BuiltEntry | null> {
  if (pending === null || pending.seq === 0 || pending.expectedEntry !== registry.newest.hash) {
    return null;
  }
  const { entry } = await readWaiting(context);
  return entry && resumePendingEntry(registry, pending, entry);
}

/**
 * The hash of a start-over that the server can still put in the place of this list. No
 * change of the list goes out beside it; the next backup gives it up, after a yes.
 */
export function findWaitingStartOver({ registry, trust: { pending } }: ReadyState): string | null {
  return pending?.seq === 0 && pending.expectedEntry === registry.newest.hash
    ? pending.hash
    : null;
}

/** The listed devices that the entry of an earlier attempt still takes out. */
export function findLeaving({ registry }: ReadyState, waiting: BuiltEntry | null): string[] {
  return waiting === null
    ? []
    : registry.newest.body.devices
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
    !isPlausible(backup, newest)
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

/**
 * False where nothing signs the number of a backup and the counter would have to go far
 * above it, for good. With no backup verified before there is none either that the next
 * one could follow.
 */
export function isPlausible(
  backup: ReadyState["backup"],
  newest: Pick<StoredBackupState, "counter"> | null,
): boolean {
  return (
    !("signed" in backup) ||
    backup.signed !== null ||
    (newest !== null && backup.stored.generation <= newest.counter + MAX_UNSIGNED_LEAD)
  );
}

/** The server's word alone, for a backup that did not parse: it goes into the record. */
export function isReadable({ generation, checksumSHA256 }: SyncStoredBackup): boolean {
  return (
    Number.isSafeInteger(generation) && generation > 0 && /^[0-9a-f]{64}$/.test(checksumSHA256)
  );
}

export function findPlace({
  backup,
  trust: { backup: newest },
}: Pick<ReadyState, "backup" | "trust">): OwnDiary["place"] {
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

/** What an entry that sets another phrase needs beside itself, only held in memory. */
export type PhraseStep = {
  /** The keys of the phrase that the person has been shown and has confirmed. */
  recovery: ProtocolV2Keys;
  authorization: SyncStateAuthorization;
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
  input: SendInput & {
    deviceID: string;
    answer: RemovalAnswer;
    /** For the answer `change_now`, and used with no other. */
    phraseStep?: PhraseStep | null;
  },
): Promise<SendRemovalResult | SyncStateStop> {
  return runSyncState(async (): Promise<SendRemovalResult> => {
    const { deviceID, answer, phraseStep = null } = input;
    const { registry, device } = state;
    if (waiting !== null) {
      return { status: "change_waiting" };
    }
    if (deviceID === device.deviceID) {
      return { status: "own_device" };
    }
    if (!isInList(state, deviceID)) {
      return { status: "device_gone" };
    }
    const judged = judgeRemovalAnswer(state, deviceID, answer, phraseStep !== null);
    if (!judged.ok) {
      return { status: "answer_refused", problem: judged.problem };
    }
    if (!isSendable(copy, input)) {
      return refusalOfCopy(copy);
    }
    const { deviceIDs, changesPhrase: changes, ownPhraseEntry, recovery } = judged;
    const step = changes ? phraseStep : null;
    const change = { registry, signer: device, epochKey: keyOrNone(state) };
    const built = step
      ? changePhrase({ ...change, newPhrase: step.recovery, removeDeviceIDs: deviceIDs })
      : removeDevices({ ...change, deviceIDs });
    if (!built.ok) {
      return { status: "not_built", reason: built.reason };
    }
    if (ownPhraseEntry !== null) {
      await keepOwnPhrase(context, state, ownPhraseEntry);
    }
    return send(context, { state, copy, waitingAtRead }, built, step ?? { recovery }, input);
  });
}

/** Changes the phrase alone, or with devices that nobody is left to answer for. */
export function sendPhraseChange(
  context: SyncStateContext,
  { state, copy, waiting, waitingAtRead }: OpenedRemoval,
  input: SendInput & { stays: StaysAnswer; phraseStep: PhraseStep },
): Promise<
  | StateChangeResult
  | CopyRefusal
  | { status: "answer_refused"; problem: PhraseChangeProblem }
  | { status: "change_waiting" }
  | { status: "not_built"; reason: BuildRefusal["reason"] }
  | SyncStateStop
> {
  return runSyncState(async () => {
    const { stays, phraseStep } = input;
    if (waiting !== null) {
      return { status: "change_waiting" as const };
    }
    const judged = judgePhraseChangeAnswer(state, stays);
    if (!judged.ok) {
      return { status: "answer_refused" as const, problem: judged.problem };
    }
    if (!isSendable(copy, input)) {
      return refusalOfCopy(copy);
    }
    const built = changePhrase({
      registry: state.registry,
      signer: state.device,
      newPhrase: phraseStep.recovery,
      removeDeviceIDs: judged.deviceIDs,
      epochKey: keyOrNone(state),
    });
    return built.ok
      ? send(context, { state, copy, waitingAtRead }, built, phraseStep, input)
      : { status: "not_built" as const, reason: built.reason };
  });
}

/**
 * Sends the waiting entry once more, with new deliveries and a new backup. One that
 * sets another phrase goes only with the keys of that phrase: finished without them,
 * it could leave the person with a phrase that they do not have.
 */
export function finishWaitingChange(
  context: SyncStateContext,
  { state, copy, waiting, waitingAtRead }: OpenedRemoval & { waiting: BuiltEntry },
  input: SendInput & { phraseStep?: PhraseStep | null },
): Promise<StateChangeResult | CopyRefusal | { status: "phrase_step_needed" } | SyncStateStop> {
  return runSyncState(async () => {
    const step = changesPhrase(waiting) ? (input.phraseStep ?? null) : { recovery: null };
    if (step === null || (step.recovery !== null && !isPhraseOf(waiting, step.recovery))) {
      return { status: "phrase_step_needed" as const };
    }
    return isSendable(copy, input)
      ? send(context, { state, copy, waitingAtRead }, waiting, step, input)
      : refusalOfCopy(copy);
  });
}

/** Whether the entry sets the phrase of these keys. */
export function isPhraseOf({ registry }: BuiltEntry, recovery: ProtocolV2Keys): boolean {
  return hasRecoveryKeys(registry.newest.body, recovery);
}

/** Without the key the copy is `unusable`, and the person has agreed. */
function keyOrNone({ epochKey, trust }: ReadyState) {
  return epochKey ?? { withoutCurrentKey: true as const, earlierKey: trust.epochKey };
}

type SendableCopy = Exclude<RemovalCopy, { status: "not_replaceable" }>;

function isSendable(copy: RemovalCopy, { agreed }: SendInput): copy is SendableCopy {
  return (
    copy.status === "usable" || (copy.status === "unusable" && isSameShown(agreed, copy.shown))
  );
}

type CopyRefusal = { status: "ask_about_copy" | "not_replaceable" };

function refusalOfCopy({ status }: RemovalCopy): CopyRefusal {
  return { status: status === "not_replaceable" ? status : "ask_about_copy" };
}

function send(
  context: SyncStateContext,
  {
    state,
    copy,
    waitingAtRead,
  }: Pick<OpenedRemoval, "state" | "waitingAtRead"> & { copy: SendableCopy },
  built: BuiltEntry,
  phrase: { recovery: ProtocolV2Keys | null } | PhraseStep,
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
    ...phrase,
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
