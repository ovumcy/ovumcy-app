import { listDevices, type ListedDevice } from "../security/protocol-v2-device-names";
import { isListedWithKeys, MAX_REGISTRY_ENTRIES } from "../security/protocol-v2-registry";
import { findRemovedBy, readPhraseOrigin } from "../security/protocol-v2-registry-origins";
import { loadDeviceRegistry, resumePendingEntry } from "./device-registry-state";
import type { ToldPhrase } from "./sync-contract";
import { canSealPackage, sendOwnPackage } from "./sync-state-package";
import {
  changesPhrase,
  keepPhraseNews,
  type PhraseNews,
  readPhraseNews,
  readPhraseNewsWithoutList,
} from "./sync-state-phrase-news";
import {
  createPhraseSteps,
  type PhraseQuestions,
  type PhraseReport,
  type PhraseRunFailure,
  type PhraseSteps,
} from "./sync-state-phrase-run";
import { type ReadyState, settlePendingEntry } from "./sync-state-read";
import {
  failureOf,
  refusalOf,
  refusalOfBackup,
  refusalOfKey,
  refusalOfList,
  refuse,
  StateRunError,
  type StateRunFailure,
} from "./sync-state-refusal";
import {
  buildPhraseChangeQuestion,
  buildRemovalQuestion,
  describeDevices,
  type DeviceEntry,
  findOpenPhrase,
  isInList,
  judgePhraseChangeAnswer,
  judgeRemovalAnswer,
  type PhraseChangeProblem,
  type PhraseChangeQuestion,
  type RemovalAnswer,
  type RemovalProblem,
  type RemovalQuestion,
  type StaysAnswer,
} from "./sync-state-removal-question";
import {
  answerForPhrase,
  findLeaving,
  findWaiting,
  findWaitingStartOver,
  finishWaitingChange,
  isSameShown,
  type OpenedRemoval,
  openRemoval,
  type PhraseStep,
  type RemovalCopy,
  sendPhraseChange,
  sendRemoval,
} from "./sync-state-remove";
import {
  oneAtATime,
  openRun,
  type Run,
  showToCloud,
  snapshotReader,
  type StateRunInput,
  withOwnKeys,
} from "./sync-state-run";
import { endLeftSessions, type LeftSessions } from "./sync-state-sessions";
import type { ShownBackup } from "./sync-state-write";
import { readSyncRestoreEpoch, readSyncWipeEpoch } from "./sync-wipe-epoch";

/**
 * The runs behind the list of devices: showing it, removing a device, and answering
 * for a phrase that a removed device had set. Every question comes with what it is
 * about, and nothing but its answer goes on: a closed question sends nothing.
 */

/** Told with the question: once another phrase is set, nothing is left of it. */
type WithNews = { news: PhraseNews | null };

/** Null for anything but an answer. It comes after the device authentication. */
export type AskAboutRemoval = (
  question: RemovalQuestion & WithNews,
) => Promise<RemovalAnswer | null>;

export type AskBeforePhraseChange = (
  question: PhraseChangeQuestion & WithNews,
) => Promise<{ stays: StaysAnswer } | null>;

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
  /** With them the answer can be `change_now`. */
  phraseQuestions?: PhraseQuestions | undefined;
};

export type StatePhraseChangeInput = StateRunInput & {
  now: Date;
  /** Asked only where a device was let in by one that is gone, or there is news. */
  askBeforePhraseChange: AskBeforePhraseChange | undefined;
  askAboutCopy: AskAboutCopy | undefined;
  phraseQuestions: PhraseQuestions;
};

type ListChanged<Status> = {
  ok: true;
  status: Status;
  /** Everything this device took out, also with an earlier attempt that arrived now. */
  removed: readonly ListedDevice[];
  /** Whoever set the phrase in force can still open the backup and join again. */
  hasOpenPhrase: boolean;
  /** The diary here has taken the place of the backup. */
  usedOwnDiary: boolean;
  /** The backup is not the one the diary here is based on: offer a restore. */
  hasOtherBackup: boolean;
} & LeftSessions &
  PhraseReport;

export type StateRemovalResult =
  /**
   * `already_gone`: another device had removed it, and nothing was sent for it.
   * `kept`: the person said no, after an earlier removal had arrived in this run.
   */
  | ListChanged<"removed" | "already_gone" | "kept">
  | ({ ok: false; errorCode: "removal_declined" | "removes_this_device" } & Partial<PhraseReport>)
  | PhraseRunFailure;

export type StatePhraseChangeResult =
  /**
   * `phrase_changed` with no `newPhrase`: a change begun earlier had arrived, or was
   * finished now, and no other one was begun. The status alone never says that a phrase
   * shown in this run is valid: `newPhrase` does. `kept`: the person said no, after an
   * earlier removal had arrived in this run.
   */
  | ListChanged<"phrase_changed" | "kept">
  | ({ ok: false; errorCode: "phrase_change_declined" } & Partial<PhraseReport>)
  | PhraseRunFailure;

/** A write that got no answer is looked for, and sent once more. */
const MAX_UNCONFIRMED = 2;
const MAX_BACKUP_CHANGES = 3;

export function runStateRemoval(input: StateRemovalInput): Promise<StateRemovalResult> {
  const { deviceID, askAboutRemoval, phraseQuestions, storage } = input;
  const canChangeNow = phraseQuestions !== undefined;
  return changeList<
    RemovalAnswer,
    "removed" | "already_gone",
    "removal_declined" | "removes_this_device"
  >(input, phraseQuestions, {
    declined: "removal_declined",
    findRefusal: ({ context }) =>
      deviceID === context.deviceID ? { ok: false, errorCode: "removes_this_device" } : null,
    findEnd: async ({ state }, removed) => {
      if (isInList(state, deviceID)) {
        return null;
      }
      return removed.includes(deviceID) ? "removed" : "already_gone";
    },
    ask: async (state, isAgain) => {
      const news = await readPhraseNews({ storage }, state, null);
      return askUntilJudged<RemovalAnswer, RemovalProblem>(
        isAgain ? "list_changed" : null,
        async (problem) =>
          askAboutRemoval?.({
            ...buildRemovalQuestion(state, deviceID, problem, canChangeNow),
            news,
          }),
        (answer) => judgeRemovalAnswer(state, deviceID, answer, canChangeNow),
      );
    },
    changesPhrase: ({ phrase }) => phrase === "change_now",
    send: ({ context }, opened, sending, answer, phraseStep) =>
      sendRemoval(context, opened, { ...sending, deviceID, answer, phraseStep }),
  });
}

/** Sets another recovery phrase, under a new key for every device that stays. */
export function runStatePhraseChange(
  input: StatePhraseChangeInput,
): Promise<StatePhraseChangeResult> {
  const { askBeforePhraseChange, phraseQuestions, storage } = input;
  const readNews = async (state: ReadyState) => readPhraseNews({ storage }, state, null);
  let phraseAtStart: string | null = null;
  return changeList(input, phraseQuestions, {
    declined: "phrase_change_declined",
    findEnd: async ({ state }) => {
      const { entryHash, setBy } = readPhraseOrigin(state.registry);
      phraseAtStart ??= entryHash;
      // The phrase of a start-over is no change of it: that one is still to be made.
      if (setBy !== null && (await readNews(state))?.status === "new_in_force") {
        return "phrase_changed";
      }
      if (entryHash !== phraseAtStart) {
        // Whoever began this did not know: theirs would replace a phrase they never saw.
        throw refuse("phrase_changed_elsewhere");
      }
      return null;
    },
    ask: async (state, isAgain) => {
      const news = await readNews(state);
      const { letIn, needsRemoval } = buildPhraseChangeQuestion(state, null);
      if (needsRemoval && letIn.length === 0) {
        throw refuse("phrase_needs_removal");
      }
      if (letIn.length === 0 && news === null) {
        return { stays: {} };
      }
      return askUntilJudged<{ stays: StaysAnswer }, PhraseChangeProblem>(
        isAgain ? "list_changed" : null,
        async (problem) =>
          askBeforePhraseChange?.({ ...buildPhraseChangeQuestion(state, problem), news }),
        ({ stays }) => judgePhraseChangeAnswer(state, stays),
      );
    },
    changesPhrase: () => true,
    send: ({ context }, opened, sending, { stays }, phraseStep) =>
      sendPhraseChange(context, opened, { ...sending, stays, phraseStep: phraseStep! }),
  });
}

type Sending = Pick<Parameters<typeof sendRemoval>[2], "agreed" | "readSnapshot" | "maxBlobBytes">;

/** What one kind of change asks, sends and ends with; `changeList` does the rest. */
type ListChange<Answer, End extends string, Declined extends string> = {
  declined: Declined;
  findRefusal?: (run: Run) => { ok: false; errorCode: Declined } | null;
  /** Whether the list shows that the change is made. Asked again for every read. */
  findEnd: (opened: OpenedRemoval, removed: readonly string[]) => Promise<End | null>;
  /** `isAgain`: the list has changed since the last answer. Null when there is none. */
  ask: (state: ReadyState, isAgain: boolean) => Promise<Answer | null>;
  changesPhrase: (answer: Answer) => boolean;
  send: (
    run: Run,
    opened: OpenedRemoval,
    sending: Sending,
    answer: Answer,
    phraseStep: PhraseStep | null,
  ) => ReturnType<typeof sendRemoval> | ReturnType<typeof sendPhraseChange>;
};

/**
 * Reads, asks one question at a time and reads again before it goes on, until the change
 * is in the list. A change that was agreed to earlier and still waits goes out first.
 */
function changeList<Answer, End extends string, Declined extends string>(
  input: StateRunInput & { now: Date; askAboutCopy: AskAboutCopy | undefined },
  phraseQuestions: PhraseQuestions | undefined,
  change: ListChange<Answer, End, Declined>,
): Promise<
  | ListChanged<End | "kept">
  | ({ ok: false; errorCode: Declined } & Partial<PhraseReport>)
  | PhraseRunFailure
> {
  return oneAtATime(async () => {
    const restoreEpoch = readSyncRestoreEpoch();
    const run = await openRun(input, "remove", () => readSyncRestoreEpoch() === restoreEpoch);
    const refusal = change.findRefusal?.(run);
    if (refusal) {
      return refusal;
    }
    const phrase = createPhraseSteps(run, phraseQuestions);
    const result = await sendUntilListed(run, input, change, phrase).catch(failureOf);
    const report = await phrase.report();
    const saysNothing = report.newPhrase === null && report.phraseNews === null;
    return !result.ok && saysNothing ? result : { ...result, ...report };
  });
}

async function sendUntilListed<Answer, End extends string, Declined extends string>(
  run: Run,
  { storage, now, askAboutCopy }: Parameters<typeof changeList>[0],
  change: ListChange<Answer, End, Declined>,
  phrase: PhraseSteps,
): Promise<
  Omit<ListChanged<End | "kept">, keyof PhraseReport> | { ok: false; errorCode: Declined }
> {
  const { context, maxBlobBytes } = run;
  const readSnapshot = snapshotReader(storage, now);
  const names = new Map<string, string | null>();
  let firstOwn: number | null = null;
  let agreed: ShownBackup | null = null;
  let answered = null as { entryHash: string; answer: Answer } | null;
  let unconfirmed = 0;
  let backupChanges = 0;
  for (;;) {
    const opened = await open(run);
    const { state, copy, waiting, waitingAtRead } = opened;
    const { registry } = state;
    phrase.follow(waiting);
    const entryHash = registry.newest.hash;
    const devices = describeDevices(state);
    firstOwn ??= waitingAtRead?.seq ?? registry.entries.length;
    for (const { deviceID, name } of devices) {
      names.set(deviceID, name);
    }

    const removed = findRemovedBy(registry, context.deviceID, firstOwn);
    const hasAgreed = agreed !== null;
    const finish = async <Status>(status: Status) => {
      const ended = await endLeftSessions(run, registry);
      await showToCloud(run);
      const { backup } = state;
      return {
        ok: true as const,
        status,
        removed: removed.map((id) => ({ deviceID: id, name: names.get(id) ?? null })),
        ...ended,
        hasOpenPhrase: findOpenPhrase(state) !== null,
        usedOwnDiary: hasAgreed && backup.status === "newest" && backup.isDiary,
        hasOtherBackup: backup.status === "newest" && !backup.isDiary,
      };
    };
    // While a removal still waits, the chosen device can be the one that it takes out. An
    // earlier one that arrived in the same run is then not named: `kept` would say that
    // nothing goes out any more. The list read after this shows it without that device.
    const decline = async () =>
      waiting === null && removed.length > 0
        ? finish("kept" as const)
        : { ok: false as const, errorCode: change.declined };

    const end = await change.findEnd(opened, removed);
    if (waiting === null && end !== null) {
      return finish(end);
    }

    if (findWaitingStartOver(state) !== null) {
      // It could still take the place of the list that this changes.
      throw refuse("start_over_waiting");
    }
    if (waiting === null && answered?.entryHash !== entryHash) {
      const answer = await change.ask(state, answered !== null);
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
      if ((await askAboutCopy?.(describeCopy(opened, copy))) !== true) {
        return decline();
      }
      agreed = copy.shown;
      continue;
    }

    const setsPhrase = waiting ? changesPhrase(waiting) : change.changesPhrase(answered!.answer);
    const phraseStep = setsPhrase ? phrase.readStep() : null;
    if (setsPhrase && phraseStep === null) {
      if (registry.entries.length >= MAX_REGISTRY_ENTRIES) {
        // Before a phrase is shown that no entry can set.
        throw refuse("device_list_full");
      }
      const leaving = findLeaving(state, waiting);
      const removes = devices.filter(({ deviceID }) => leaving.includes(deviceID));
      if (!(await phrase.prepare(waiting, removes))) {
        return decline();
      }
      continue;
    }

    const sending = { agreed, readSnapshot, maxBlobBytes };
    const result = waiting
      ? await finishWaitingChange(context, { ...opened, waiting }, { ...sending, phraseStep })
      : await change.send(run, opened, sending, answered!.answer, phraseStep);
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
        if (phrase.isRefused(result.errorCode)) {
          continue;
        }
        throw refusalOf(result);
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
}

async function open(run: Run): Promise<OpenedRemoval> {
  const result = await withOwnKeys(run, () => openRemoval(run.context));
  if (result.status !== "opened") {
    throw refusalOfList(result);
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
async function askUntilJudged<Answer, Problem>(
  first: Problem | null,
  ask: (problem: Problem | null) => Promise<Answer | null | undefined>,
  judge: (answer: Answer) => { ok: true } | { ok: false; problem: Problem },
): Promise<Answer | null> {
  let problem = first;
  for (;;) {
    const answer = await ask(problem);
    if (!answer) {
      return null;
    }
    const judged = judge(answer);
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
       * finished: offer `runStateRemoval` for one of them. With `undecided` news the
       * same entry sets a new phrase, and `phraseQuestions` have to go with the run.
       */
      waitingRemoval: readonly ListedDevice[];
      /** Show it, and call `keepStatePhraseNews` once the person has seen it. */
      phraseNews: PhraseNews | null;
      /** An earlier recovery package is there again: say so, and offer `runStatePackage`. */
      hasReturnedPackage: ReadyState["hasReturnedPackage"];
      /** This device holds the key that `runStatePackage` seals. */
      canSendPackage: boolean;
      /** No change goes into it any more. Backups do. */
      isFull: boolean;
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
        throw refusalOfList(state);
      }
      const devices = describeDevices(state);
      const waiting = await findWaiting(run.context, state);
      const leaving = findLeaving(state, waiting);
      return {
        ok: true,
        devices,
        hasOpenPhrase: findOpenPhrase(state) !== null,
        wrongKeyFrom: findWrongKeySender(state),
        waitingRemoval: devices.filter(({ deviceID }) => leaving.includes(deviceID)),
        phraseNews: await readPhraseNews(run.context.stores, state, waiting),
        hasReturnedPackage: state.hasReturnedPackage,
        canSendPackage: canSealPackage(state),
        isFull: isFull(state),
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

type KnownListStores = Pick<StateRunInput, "keyStore" | "storage" | "secretStore">;

/**
 * The list as this device knows it. Null where the stored keys are not of the present
 * sync key, as after a deletion of the earlier ones that failed: they are of another account.
 */
async function loadKnownList({ keyStore, storage, secretStore }: KnownListStores) {
  const secrets = await secretStore.readSyncSecrets();
  const own = await loadDeviceRegistry({ keyStore, storage });
  if (!("anchor" in own) || own.device.deviceID !== secrets?.device.deviceID) {
    return null;
  }
  const { device, anchor, pendingEntry } = own;
  const { registry, trust } = anchor;
  if (registry === null || !isListedWithKeys(registry.newest.body, device.deviceID, device.keys)) {
    return { state: null, trust };
  }
  const { pending } = trust;
  // Can still arrive, also where the note of it is lost.
  const waiting = pending && pendingEntry && resumePendingEntry(registry, pending, pendingEntry);
  return { state: { device, registry, trust }, waiting };
}

async function readKnownDevices(stores: KnownListStores): Promise<StateDevicesResult | null> {
  const known = await loadKnownList(stores);
  if (!known?.state) {
    return null;
  }
  return {
    ok: true,
    devices: describeDevices(known.state),
    hasOpenPhrase: findOpenPhrase(known.state) !== null,
    wrongKeyFrom: null,
    waitingRemoval: [],
    phraseNews: await readPhraseNews(stores, known.state, known.waiting, { isStored: true }),
    hasReturnedPackage: null,
    canSendPackage: false,
    isFull: isFull(known.state),
    isCurrentList: false,
  };
}

function isFull({ registry }: Pick<ReadyState, "registry">): boolean {
  return registry.entries.length >= MAX_REGISTRY_ENTRIES;
}

/**
 * What this device knows of the phrase without a server, for the next opening of the
 * screen: a change whose answer never came is told there, and a start-over as well where
 * the device follows no list.
 */
export function readKnownPhraseNews(stores: KnownListStores): Promise<PhraseNews | null> {
  return oneAtATime(async () => {
    const known = await loadKnownList(stores);
    if (known === null) {
      return null;
    }
    return known.state
      ? readPhraseNews(stores, known.state, known.waiting, { isStored: true })
      : readPhraseNewsWithoutList(stores, known.trust);
  }).then((news) => (news !== null && "status" in news ? news : null));
}

/**
 * Stores that the person has seen this news, so that it is told once. It needs no
 * server. False when it is not stored: the same news then comes again.
 */
export function keepStatePhraseNews(
  { keyStore, storage }: Pick<StateRunInput, "keyStore" | "storage">,
  told: ToldPhrase,
): Promise<boolean> {
  const wipeEpoch = readSyncWipeEpoch();
  return oneAtATime(async () => {
    const own = await loadDeviceRegistry({ keyStore, storage });
    // The device can have joined another list since the news was read.
    const isOfThisList =
      own.status === "ready" &&
      own.anchor.registry!.entries.some(({ hash }) => hash === told.known);
    return isOfThisList && (await keepPhraseNews({ storage }, wipeEpoch, told));
  }).then((kept) => kept === true);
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
