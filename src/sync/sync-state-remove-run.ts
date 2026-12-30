import { listDevices, type ListedDevice } from "../security/protocol-v2-device-names";
import { isListedWithKeys } from "../security/protocol-v2-registry";
import { findRemovedBy } from "../security/protocol-v2-registry-origins";
import { loadDeviceRegistry } from "./device-registry-state";
import { canSealPackage, sendOwnPackage } from "./sync-state-package";
import { type ReadyState, settlePendingEntry } from "./sync-state-read";
import {
  refusalOf,
  refusalOfBackup,
  refusalOfKey,
  refuse,
  StateRunError,
  type StateRunFailure,
} from "./sync-state-refusal";
import {
  buildRemovalQuestion,
  describeDevices,
  type DeviceEntry,
  findOpenPhrase,
  isInList,
  judgeRemovalAnswer,
  type RemovalAnswer,
  type RemovalProblem,
  type RemovalQuestion,
} from "./sync-state-removal-question";
import {
  answerForPhrase,
  findWaitingRemoval,
  finishWaitingChange,
  isSameShown,
  type OpenedRemoval,
  openRemoval,
  type RemovalCopy,
  sendRemoval,
} from "./sync-state-remove";
import {
  endRemovedSessions,
  type EndedSessions,
  oneAtATime,
  openRun,
  type Run,
  showToCloud,
  snapshotReader,
  type StateRunInput,
  withOwnKeys,
} from "./sync-state-run";
import type { ShownBackup } from "./sync-state-write";
import { readSyncRestoreEpoch } from "./sync-wipe-epoch";

/**
 * The runs behind the list of devices: showing it, removing a device, and answering
 * for a phrase that a removed device had set. Every question comes with what it is
 * about, and nothing but its answer goes on: a closed question sends nothing.
 */

/** Null for anything but an answer. It comes after the device authentication. */
export type AskAboutRemoval = (question: RemovalQuestion) => Promise<RemovalAnswer | null>;

export type CopyQuestion = {
  /** The server has no backup any more, though it had one. Else it holds one that does not open. */
  isLost: boolean;
  /** This goes with a removal that was agreed to earlier and has not arrived yet. */
  finishesEarlierRemoval: boolean;
  /** This device still keeps a backup given up earlier, and a yes deletes that one. */
  dropsKept: boolean;
  /** The device that sealed no usable key for this one. */
  wrongKeyFrom: ListedDevice | null;
  /** The whole list, for its number: another device can have taken the same name. */
  devices: readonly ListedDevice[];
};

/**
 * Whether the diary of this device takes the place of the backup, which can hold more
 * entries. Only `true` is a yes.
 */
export type AskAboutCopy = (question: CopyQuestion) => Promise<boolean>;

export type StateRemovalInput = StateRunInput & {
  deviceID: string;
  now: Date;
  askAboutRemoval: AskAboutRemoval | undefined;
  askAboutCopy: AskAboutCopy | undefined;
};

export type StateRemovalResult =
  | {
      ok: true;
      /**
       * `already_gone`: another device had removed it, and nothing was sent for it.
       * `kept`: the person said no, after an earlier removal had arrived in this run.
       */
      status: "removed" | "already_gone" | "kept";
      /** Everything this device took out, also with an earlier attempt that arrived now. */
      removed: readonly ListedDevice[];
      sessions: EndedSessions;
      /** With `needs_credentials`: removed devices whose sessions are still there. */
      openSessions: readonly string[];
      /** Whoever set the phrase in force can still open the backup and join again. */
      hasOpenPhrase: boolean;
      /** The diary here has taken the place of the backup. */
      usedOwnDiary: boolean;
      /** The backup is not the one the diary here is based on: offer a restore. */
      hasOtherBackup: boolean;
    }
  | { ok: false; errorCode: "removal_declined" | "removes_this_device" }
  | StateRunFailure;

/** A write that got no answer is looked for, and sent once more. */
const MAX_UNCONFIRMED = 2;
const MAX_BACKUP_CHANGES = 3;

export function runStateRemoval(input: StateRemovalInput): Promise<StateRemovalResult> {
  return oneAtATime(async (): Promise<StateRemovalResult> => {
    const { deviceID, storage, now } = input;
    const restoreEpoch = readSyncRestoreEpoch();
    const run = await openRun(input, "remove", () => readSyncRestoreEpoch() === restoreEpoch);
    if (deviceID === run.context.deviceID) {
      return { ok: false, errorCode: "removes_this_device" };
    }
    const { context, maxBlobBytes } = run;
    const readSnapshot = snapshotReader(storage, now);
    const names = new Map<string, string | null>();
    let firstOwn: number | null = null;
    let agreed: ShownBackup | null = null;
    let answered = null as { entryHash: string; answer: RemovalAnswer } | null;
    let unconfirmed = 0;
    let backupChanges = 0;
    for (;;) {
      const opened = await open(run);
      const { state, copy, waiting, waitingAtRead } = opened;
      const { registry } = state;
      const entryHash = registry.newest.hash;
      firstOwn ??= waitingAtRead?.seq ?? registry.entries.length;
      for (const { deviceID: listed, name } of describeDevices(state)) {
        names.set(listed, name);
      }

      const removed = findRemovedBy(registry, context.deviceID, firstOwn);
      const hasAgreed = agreed !== null;
      const finish = async (
        status: "removed" | "already_gone" | "kept",
      ): Promise<StateRemovalResult> => {
        const ended = await endRemovedSessions(run, registry);
        await showToCloud(run);
        const { backup } = state;
        return {
          ok: true,
          status,
          removed: removed.map((id) => ({ deviceID: id, name: names.get(id) ?? null })),
          ...ended,
          hasOpenPhrase: findOpenPhrase(state) !== null,
          usedOwnDiary: hasAgreed && backup.status === "newest" && backup.isDiary,
          hasOtherBackup: backup.status === "newest" && !backup.isDiary,
        };
      };
      // While a removal still waits, the chosen device can be the one that it takes out.
      const decline = async (): Promise<StateRemovalResult> =>
        waiting === null && removed.length > 0
          ? finish("kept")
          : { ok: false, errorCode: "removal_declined" };

      if (waiting === null && !isInList(state, deviceID)) {
        return finish(removed.includes(deviceID) ? "removed" : "already_gone");
      }

      if (waiting === null && answered?.entryHash !== entryHash) {
        const answer = await askRemoval(input, state, answered === null ? null : "list_changed");
        if (answer === null) {
          return decline();
        }
        answered = { entryHash, answer };
        // The answer can have taken long: read again before anything is sent.
        continue;
      }
      if (copy.status === "not_replaceable") {
        throw refusalOfBackup(state);
      }
      requireWholeDiary(run, opened);
      if (copy.status === "unusable" && !isSameShown(agreed, copy.shown)) {
        const question = describeCopy(opened, copy);
        if ((await input.askAboutCopy?.(question)) !== true) {
          return decline();
        }
        agreed = copy.shown;
        continue;
      }

      const sending = { agreed, readSnapshot, maxBlobBytes };
      const result = waiting
        ? await finishWaitingChange(context, { ...opened, waiting }, sending)
        : await sendRemoval(context, opened, { ...sending, deviceID, answer: answered!.answer });
      switch (result.status) {
        case "changed":
          continue;
        case "backup_changed":
          // A server can show each read another backup, and no question comes between.
          backupChanges += 1;
          if (backupChanges < MAX_BACKUP_CHANGES) {
            continue;
          }
          throw refuse("sync_state_changed");
        case "unconfirmed":
          unconfirmed += 1;
          if (unconfirmed < MAX_UNCONFIRMED) {
            continue;
          }
          throw refusalOf(result);
        case "not_built":
          throw refuse(result.reason === "chain_full" ? "device_list_full" : "generic");
        case "failed":
        case "stopped":
        case "no_keys":
        case "not_stored":
        case "seal_failed":
        case "backup_too_large":
          throw refusalOf(result);
        default:
          // `no_further_backup`. The rest was settled above for the same state.
          throw refuse("generic");
      }
    }
  });
}

async function open(run: Run): Promise<OpenedRemoval> {
  const result = await withOwnKeys(run, () => openRemoval(run.context));
  if (result.status !== "opened") {
    throw refusalOf(result);
  }
  return result.opened;
}

/** An unfinished restore left a diary that must not become the backup. */
function requireWholeDiary({ stored }: Run, { copy }: OpenedRemoval): void {
  const usesDiary = copy.status === "unusable" || (copy.status === "usable" && !copy.backup);
  if (usesDiary && stored.restoreInProgress === true) {
    throw refuse("sync_not_prepared");
  }
}

/** Asks until the answer can be carried out, or there is none. */
async function askRemoval(
  { askAboutRemoval, deviceID }: StateRemovalInput,
  state: ReadyState,
  first: RemovalProblem | null,
): Promise<RemovalAnswer | null> {
  let problem = first;
  for (;;) {
    const answer = await askAboutRemoval?.(buildRemovalQuestion(state, deviceID, problem));
    if (!answer) {
      return null;
    }
    const judged = judgeRemovalAnswer(state, deviceID, answer);
    if (judged.ok) {
      return answer;
    }
    ({ problem } = judged);
  }
}

function describeCopy(
  { state, waiting }: OpenedRemoval,
  { isLost, diary }: Extract<RemovalCopy, { status: "unusable" }>,
): CopyQuestion {
  return {
    isLost,
    finishesEarlierRemoval: waiting !== null,
    dropsKept: diary.dropsKept,
    wrongKeyFrom: findWrongKeySender(state),
    devices: describeDevices(state),
  };
}

function findWrongKeySender({ keyRefusal, registry, trust }: ReadyState): ListedDevice | null {
  return keyRefusal !== null && "senderID" in keyRefusal
    ? listDevices({ registry, epochKey: trust.epochKey }, [keyRefusal.senderID])[0]!
    : null;
}

export type StateDevicesResult =
  | {
      ok: true;
      devices: readonly DeviceEntry[];
      /** Show it until the phrase is changed or `runStatePhraseAnswer` has closed it. */
      hasOpenPhrase: boolean;
      /** This device sealed no usable key for this one: offer to remove it. */
      wrongKeyFrom: ListedDevice | null;
      /**
       * Devices of a removal that has not arrived. No backup goes out before it is
       * finished: offer `runStateRemoval` for one of them.
       */
      waitingRemoval: readonly ListedDevice[];
      /** An earlier recovery package is there again: say so, and offer `runStatePackage`. */
      hasReturnedPackage: ReadyState["hasReturnedPackage"];
      /** This device holds the key that `runStatePackage` seals. */
      canSendPackage: boolean;
      /** False without an answer of the server: this is the list as last read. */
      isCurrentList: boolean;
    }
  | StateRunFailure;

const UNANSWERED: readonly string[] = ["network_failed", "server_busy", "rate_limited"];

export function runStateDevices(input: StateRunInput): Promise<StateDevicesResult> {
  return oneAtATime(async (): Promise<StateDevicesResult> => {
    let refusal: unknown;
    try {
      const run = await openRun(input, "devices", () => true);
      const state = await withOwnKeys(run, () => settlePendingEntry(run.context));
      if (state.status !== "ready" || !state.isListed) {
        throw refusalOf(state);
      }
      const devices = describeDevices(state);
      const waiting = await findWaitingRemoval(run.context, state);
      return {
        ok: true,
        devices,
        hasOpenPhrase: findOpenPhrase(state) !== null,
        wrongKeyFrom: findWrongKeySender(state),
        waitingRemoval: devices.filter(({ deviceID }) => waiting.includes(deviceID)),
        hasReturnedPackage: state.hasReturnedPackage,
        canSendPackage: canSealPackage(state),
        isCurrentList: true,
      };
    } catch (error) {
      refusal = error;
    }
    const known = isUnanswered(refusal) ? await readKnownDevices(input) : null;
    if (known === null) {
      throw refusal;
    }
    return known;
  });
}

function isUnanswered(error: unknown): boolean {
  return error instanceof StateRunError && UNANSWERED.includes(error.failure.errorCode);
}

async function readKnownDevices({
  keyStore,
  storage,
  secretStore,
}: StateRunInput): Promise<StateDevicesResult | null> {
  const secrets = await secretStore.readSyncSecrets();
  const own = await loadDeviceRegistry({ keyStore, storage });
  if (own.status !== "ready" || own.device.deviceID !== secrets?.device.deviceID) {
    return null;
  }
  const { device, anchor } = own;
  const { registry, trust } = anchor;
  if (registry === null || !isListedWithKeys(registry.newest.body, device.deviceID, device.keys)) {
    return null;
  }
  return {
    ok: true,
    devices: describeDevices({ registry, trust, device }),
    hasOpenPhrase: findOpenPhrase({ registry, trust }) !== null,
    wrongKeyFrom: null,
    waitingRemoval: [],
    hasReturnedPackage: null,
    canSendPackage: false,
    isCurrentList: false,
  };
}

export type StatePackageResult =
  | { ok: true }
  /** The server predates this request. Nothing was changed. */
  | { ok: false; errorCode: "package_not_supported" }
  | StateRunFailure;

/**
 * Sends the recovery package of this device once, because the person asked for it. It
 * needs no phrase and shows nothing, so it asks for no device authentication.
 */
export function runStatePackage(input: StateRunInput): Promise<StatePackageResult> {
  return oneAtATime(async (): Promise<StatePackageResult> => {
    const run = await openRun(input, "devices", () => true);
    const state = await withOwnKeys(run, () => settlePendingEntry(run.context));
    if (state.status !== "ready" || !state.isListed) {
      throw refusalOf(state);
    }
    if (!canSealPackage(state)) {
      throw refusalOfKey(state);
    }
    const result = await sendOwnPackage(run.context, state);
    if (result.ok) {
      return result;
    }
    if (result.errorCode === "invalid_json") {
      return { ok: false, errorCode: "package_not_supported" };
    }
    throw refusalOf({ ...result, status: "failed" });
  });
}

export type StatePhraseAnswerResult =
  | { ok: true }
  | { ok: false; errorCode: "phrase_wrong" | "phrase_not_own" }
  | StateRunFailure;

/** Closes the open point on this device, by the same two questions as a removal. */
export function runStatePhraseAnswer(
  input: StateRunInput & { recoveryPhrase: string; setItMyself: boolean },
): Promise<StatePhraseAnswerResult> {
  return oneAtATime(async (): Promise<StatePhraseAnswerResult> => {
    const { recoveryPhrase, setItMyself } = input;
    const run = await openRun(input, "devices", () => true);
    const result = await withOwnKeys(run, () =>
      answerForPhrase(run.context, { recoveryPhrase, setItMyself }),
    );
    switch (result.status) {
      case "kept":
        return { ok: true };
      case "answer_refused":
        return { ok: false, errorCode: result.problem };
      default:
        throw refusalOf(result);
    }
  });
}
