import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { getDeviceCopy } from "../../../i18n/device-copy";
import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
import { getPhraseChangeCopy } from "../../../i18n/phrase-change-copy";
import { getRestartCopy } from "../../../i18n/restart-copy";
import { getSignedDevicesCopy } from "../../../i18n/signed-devices-copy";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import {
  offersBackupSyncDeviceCode,
  openBackupSyncSignedDevices,
  type BackupSyncSignedDevices,
} from "../../../services/backup-sync-screen-service";
import {
  resolveBackupSyncDeviceErrorMessage,
  resolveBackupSyncErrorMessage,
  resolveBackupSyncErrorPresentation,
} from "../../../services/backup-sync-view-service";
import { resolveSyncConsentPurpose } from "../../../services/data-sharing-consent-service";
import {
  buildBeforeChangeView,
  describePhraseChangeFailure,
  describePhraseReport,
  isFirstBackupWaiting,
  NO_PHRASE_REPORT,
  type NotedPhraseReport,
} from "../../../services/phrase-change-view-service";
import {
  buildRestartOfferView,
  buildRestartQuestionView,
  describeNothingToRestart,
  describeRestartFailure,
  findListOffer,
  findRestartOffer,
  type RestartOutcome,
} from "../../../services/restart-view-service";
import {
  buildCopyQuestionTexts,
  buildRemovalChoiceView,
  buildRemovalConfirmation,
  describeRemovalFailure,
  NO_REMOVAL_CHOICE,
  type RemovalChoice,
} from "../../../services/signed-devices-view-service";
import { isTypedWord } from "../../../services/typed-confirmation";
import { acknowledgeAccountChangeRecoveryPhrase } from "../../../sync/account-change-recovery-phrase";
import type { SyncRecoveryKeyStepUp } from "../../../sync/sync-api-client";
import type {
  ChangeCredentials,
  CredentialQuestion,
  PhraseQuestions,
  PhraseReport,
} from "../../../sync/sync-state-phrase-run";
import type {
  AskAboutCopy,
  AskAboutRemoval,
  AskBeforePhraseChange,
  CopyQuestion,
  StateDevicesResult,
  StatePhraseChangeResult,
  StateRemovalResult,
} from "../../../sync/sync-state-remove-run";
import type { StaysAnswer } from "../../../sync/sync-state-removal-question";
import type {
  AskBeforeRestart,
  RestartQuestion,
  StateRestartResult,
} from "../../../sync/sync-state-restart-run";
import { openConfirmation } from "../../confirm/open-confirmation";
import { PHRASE_KEY_CHALLENGE } from "../device-auth-gate";
import type { RecoveryKeyStepUpPrompt } from "./useBackupSyncActions";
import { resolveStepUpPrompt } from "./useBackupSyncDeviceManagement";
import type { BackupSyncJoin } from "./useBackupSyncJoin";
import { isStepUpCodeNeeded } from "./useBackupSyncRecoveryMaterials";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";
import { usePhraseReport } from "./usePhraseReport";

type DeviceList = Extract<StateDevicesResult, { ok: true }>;
type ListChange = Extract<StateRemovalResult | StatePhraseChangeResult, { ok: true }>;
export type RemovalOutcome = ListChange & {
  /**
   * A device that left: running it again is safe, and asks the server for its sessions.
   * Null where a change of the phrase took none out.
   */
  deviceID: string | null;
  isPhraseChange: boolean;
};

export type SignedDevicesView =
  | { status: "reading" }
  | { status: "failed"; message: string }
  | { status: "shown"; list: DeviceList };

/** What the run in place of the list does. */
type RunKind = "removal" | "change" | "first_phrase" | "restart";

/**
 * What the password is asked for. `isUnasked`: a start-over that was agreed to earlier
 * goes out again over a server that shows nothing, and no question came before it.
 */
type RestartStep = { isStartOver: boolean; isUnasked: boolean };

/** What stands in place of the list while one runs. */
type RunStage =
  | { kind: "reading" }
  | { kind: "working" }
  | { kind: "removal"; question: Parameters<AskAboutRemoval>[0] }
  | { kind: "copy"; question: CopyQuestion; hasEntries: boolean }
  | { kind: "before_change"; question: Parameters<AskBeforePhraseChange>[0] }
  | { kind: "restart"; question: RestartQuestion }
  | { kind: "phrase"; recoveryPhrase: string }
  | {
      kind: "credentials";
      question: CredentialQuestion;
      codeRequired: boolean;
      restart: RestartStep | null;
    };

type OpenPhraseForm = { setItMyself: boolean | null; typedPhrase: string; message: string };
const EMPTY_PHRASE_FORM: OpenPhraseForm = { setItMyself: null, typedPhrase: "", message: "" };

type Refusal = {
  errorCode: string;
  retryAfterSeconds?: number | undefined;
  deviceName?: string | undefined;
};
const THROWN = { ok: false, errorCode: "generic" } as const;

/**
 * Signed-devices concern under protocol v2: the list, the removal of a device, the change
 * of the recovery phrase, each with its questions, and the answer for a phrase that a
 * removed device had set. A yes to a removal or to another backup goes to the run only
 * after the confirm and the device check, and a change of the phrase starts only after
 * both. So does a yes to bringing the backup back; for a start-over a typed word stands in
 * the place of the confirm. Cancel, Back, a dismissed confirm, a failed check and leaving
 * the screen answer null, and with null nothing is sent. A new phrase and a typed one live here, in memory,
 * until their question is over.
 */
export function useBackupSyncSignedDevices(core: BackupSyncSessionCore, join: BackupSyncJoin) {
  const { language, state, storage, syncSecretStore, viewData } = core;
  const copy = getSignedDevicesCopy(language);
  const names = getJoinAccountCopy(language);
  const phraseCopy = getPhraseChangeCopy(language);
  const restartCopy = getRestartCopy(language);
  const texts = { copy, names, phrase: phraseCopy, restart: restartCopy };
  const uploadLabel = viewData.account.syncNowLabel;
  const { isScreenOpen } = join;

  const [view, setView] = useState<SignedDevicesView | null>(null);
  const [runKind, setRunKind] = useState<RunKind>("removal");
  const [stage, setStage] = useState<RunStage | null>(null);
  const [choice, setChoice] = useState<RemovalChoice>(NO_REMOVAL_CHOICE);
  const [stays, setStays] = useState<StaysAnswer>({});
  const [typedNewPhrase, setTypedNewPhrase] = useState("");
  const [typedWord, setTypedWord] = useState("");
  const [notice, setNotice] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const isConfirmingRef = useRef(false);
  // One of the two at a time: a finished restart has replaced what the other speaks of.
  const [outcome, setOutcome] = useState<RemovalOutcome | null>(null);
  const [restarted, setRestarted] = useState<RestartOutcome | null>(null);
  const [message, setMessage] = useState("");
  // Why the list, or a run from it, was refused: bringing the backup back can help.
  const [refusedCode, setRefusedCode] = useState<string | null>(null);
  // Beside the offer on the sync screen.
  const [restartMessage, setRestartMessage] = useState("");
  const [phraseForm, setPhraseForm] = useState(EMPTY_PHRASE_FORM);
  const [phraseSettled, setPhraseSettled] = useState(false);
  const [hasReturnedKey, setHasReturnedKey] = useState(false);
  const [firstPhraseMessage, setFirstPhraseMessage] = useState("");
  const [newsAccount, setNewsAccount] = useState<string | null>(null);
  const [keySent, setKeySent] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);
  const [stepUpPrompt, setStepUpPrompt] = useState<RecoveryKeyStepUpPrompt | null>(null);

  // The opening that the screen waits for. Closing the list leaves none.
  const openingRef = useRef<object | null>(null);
  // The run that may still ask. Leaving the screen before an answer ends it; after one
  // it goes on.
  const runRef = useRef<{ isWorking: boolean; isLeft: boolean } | null>(null);
  const questionRef = useRef<{ asked: RunStage; answer: (given: unknown) => void } | null>(null);
  const isFocusedRef = useRef(true);

  const isOffered = state !== null && offersBackupSyncDeviceCode(state);
  // A newer sign-in can take the place of this one without a signed-out screen between.
  const account = isOffered
    ? `${state.savedSyncPreferences.normalizedEndpoint} ${state.savedSyncPreferences.accountId}`
    : null;
  const phraseReport = usePhraseReport(storage, syncSecretStore, account);
  const accountRef = useRef(account);
  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  const decline = useCallback(() => {
    const open = questionRef.current;
    questionRef.current = null;
    open?.answer(null);
  }, []);
  const clearAnswers = useCallback(() => {
    setChoice(NO_REMOVAL_CHOICE);
    setStays({});
    setTypedNewPhrase("");
    setTypedWord("");
    setNotice("");
  }, [setChoice, setNotice, setStays, setTypedNewPhrase, setTypedWord]);
  /** Ends a run that nobody has said yes to yet, or that waits for an answer. */
  const cancelRun = useCallback(() => {
    const run = runRef.current;
    if (run === null || run.isWorking) {
      return;
    }
    if (questionRef.current === null) {
      run.isLeft = true;
      runRef.current = null;
    }
    setStage(null);
    clearAnswers();
    decline();
  }, [clearAnswers, decline]);
  const listed = view?.status === "shown" ? view.list.devices : [];
  const statement = describePhraseReport(phraseReport.report, listed, texts);
  const isStartOverWaiting = saysStartOverWaits(phraseReport.report);
  function saysStartOverWaits(report: NotedPhraseReport): boolean {
    const said = describePhraseReport(report, [], texts);
    return said?.isUndecided === true && said.isStartOver;
  }
  function close() {
    openingRef.current = null;
    setView(null);
    setOutcome(null);
    setRestarted(null);
    setRefusedCode(null);
    setMessage("");
    setPhraseForm(EMPTY_PHRASE_FORM);
    setPhraseSettled(false);
    setKeySent(false);
    setStepUpPrompt(null);
    if (statement && !statement.isUndecided && statement.told === null) {
      phraseReport.clear();
    }
  }

  useEffect(
    () => () => {
      openingRef.current = null;
      runRef.current = null;
      decline();
    },
    [decline],
  );
  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        isFocusedRef.current = false;
        cancelRun();
        setPhraseForm(EMPTY_PHRASE_FORM);
      };
    }, [cancelRun, setPhraseForm]),
  );

  // It is about the account that was signed in.
  if (view && !isOffered && stage === null) {
    setView(null);
    setOutcome(null);
    setRestarted(null);
    setRefusedCode(null);
    setMessage("");
    setStepUpPrompt(null);
    setPhraseForm(EMPTY_PHRASE_FORM);
    setPhraseSettled(false);
    setKeySent(false);
  }
  if (newsAccount !== account) {
    setNewsAccount(account);
    setHasReturnedKey(false);
    setFirstPhraseMessage("");
    setRestartMessage("");
  }
  useEffect(() => {
    if (!isOffered) {
      // What is still on its way must not reach the next account.
      openingRef.current = null;
    }
  }, [isOffered]);

  function describeRefusal({ errorCode, retryAfterSeconds, deviceName }: Refusal): string {
    return resolveBackupSyncErrorPresentation(
      errorCode,
      "sync",
      viewData.account,
      retryAfterSeconds,
      state?.managedPremiumAccess.planStatus,
      deviceName,
    ).syncMessage;
  }

  /** A run that could not read the key, or did not look, leaves what is said about it. */
  function noteReturnedKey(hasReturned: boolean | null | undefined) {
    if (typeof hasReturned === "boolean") {
      setHasReturnedKey(hasReturned);
    }
  }

  /** The sync screen says it, where the first backup is made. */
  function leadToFirstBackup() {
    close();
    core.setErrorState({ code: "first_backup_needed", scope: "sync" });
  }

  async function read(devices: BackupSyncSignedDevices, opening: object) {
    const result = await devices.read().catch(() => THROWN);
    if (openingRef.current !== opening) {
      return;
    }
    if (result.ok) {
      noteReturnedKey(result.hasReturnedPackage);
      phraseReport.noteNews(result.phraseNews);
    } else if (result.errorCode === "first_backup_needed") {
      leadToFirstBackup();
      return;
    } else {
      setRefusedCode(result.errorCode);
    }
    setView(
      result.ok
        ? { status: "shown", list: result }
        : {
            status: "failed",
            message: result.errorCode === "generic" ? copy.list.failed : describeRefusal(result),
          },
    );
  }

  /**
   * These runs send the backup again. The consent is asked over the sync screen, which
   * the list hides.
   */
  function ensureConsent(forState: NonNullable<typeof state>): Promise<boolean> {
    return core.ensureDataSharingConsent(
      resolveSyncConsentPurpose(forState.savedSyncPreferences.mode),
    );
  }

  /** The list, read from the server. Also behind the button that reads it again. */
  async function open() {
    if (!state || !isOffered || view?.status === "reading" || stage !== null) {
      return;
    }
    if (view === null && !(await ensureConsent(state))) {
      return;
    }
    const opening = {};
    openingRef.current = opening;
    setMessage("");
    setRefusedCode(null);
    setKeySent(false);
    setView({ status: "reading" });
    await read(signedDevices(state), opening);
  }

  /** The person wants to change a full list, which refuses that like any other change. */
  function changeFullList() {
    setMessage("");
    setRefusedCode("device_list_full");
  }

  function signedDevices(
    forState: NonNullable<typeof state>,
    isWanted = isScreenOpen,
  ): BackupSyncSignedDevices {
    return openBackupSyncSignedDevices(storage, syncSecretStore, forState, isWanted);
  }

  /** What every run shares: one question at a time, and nothing once it is not wanted. */
  function startRun(forState: NonNullable<typeof state>, kind: RunKind, isWorking = false) {
    const run = { isWorking, isLeft: false };
    runRef.current = run;
    setMessage("");
    setRefusedCode(null);
    setFirstPhraseMessage("");
    setRestartMessage("");
    clearAnswers();
    setRunKind(kind);
    setStage({ kind: isWorking ? "working" : "reading" });
    // A restart can send without a question, so one that was left sends nothing more. A
    // removal or a change that was agreed to earlier is still finished then.
    const devices = signedDevices(
      forState,
      kind === "restart" ? () => isScreenOpen() && !run.isLeft : isScreenOpen,
    );
    const isWanted = () => runRef.current === run && isFocusedRef.current;
    let hasShownPhrase = false;
    let declinedCopy: CopyQuestion | null = null;
    let isCodeNeeded: Promise<boolean> | null = null;

    /** Null at once where nobody waits for the question any more. */
    const ask = async <T,>(asked: RunStage): Promise<T | null> =>
      !isWanted()
        ? null
        : new Promise((resolve) => {
            questionRef.current = {
              asked,
              answer: (given) => {
                run.isWorking = given !== null;
                resolve(given as T | null);
              },
            };
            run.isWorking = false;
            setNotice("");
            // Another question needs the word anew.
            setTypedWord("");
            setStage(asked);
          });
    const showNewPhrase: PhraseQuestions["showNewPhrase"] = async (recoveryPhrase) => {
      hasShownPhrase ||= isWanted();
      return (await ask<true>({ kind: "phrase", recoveryPhrase })) === true;
    };
    const askForCredentials = async (
      question: CredentialQuestion,
      restart: RestartStep | null,
    ) => {
      isCodeNeeded ??= isStepUpCodeNeeded(syncSecretStore, forState.savedSyncPreferences);
      const codeRequired =
        (await isCodeNeeded) ||
        question.problem === "totp_invalid_code" ||
        question.problem === "totp_replayed";
      return ask<ChangeCredentials>({ kind: "credentials", question, codeRequired, restart });
    };
    const askAboutCopy: AskAboutCopy = async (question) => {
      const hasEntries = await devices.hasEntries();
      const isAgreedTo = (await ask<true>({ kind: "copy", question, hasEntries })) === true;
      declinedCopy = isAgreedTo ? null : question;
      return isAgreedTo;
    };

    return {
      devices,
      ask,
      askAboutCopy,
      askForCredentials,
      phraseQuestions: {
        showNewPhrase,
        askForCredentials: (question) => askForCredentials(question, null),
      } satisfies PhraseQuestions,
      hasShownPhrase: () => hasShownPhrase,
      readDeclinedCopy: () => declinedCopy,
      isOfThisAccount: () => accountRef.current === account,
      /** Whether nobody has left it. The stage of a run that was left is gone already. */
      finish: (): boolean => {
        if (runRef.current !== run) {
          return false;
        }
        runRef.current = null;
        setStage(null);
        clearAnswers();
        return true;
      },
    };
  }

  /**
   * Notes what the run says about the phrase. One that was never on the screen is not
   * spoken of, and one that was is undecided where the run could not say how it ended.
   * Returns what is known from then on.
   */
  function noteReport(
    result: { ok: boolean } & Partial<PhraseReport>,
    hasShownPhrase: boolean,
    isStartOver = false,
  ): NotedPhraseReport {
    const { newPhrase, phraseNews } = result;
    let noted: NotedPhraseReport;
    if (newPhrase !== undefined && phraseNews !== undefined) {
      noted = { newPhrase: hasShownPhrase ? newPhrase : null, phraseNews, isStartOver };
    } else if (hasShownPhrase) {
      noted = { newPhrase: "unknown", phraseNews: null, isStartOver };
    } else {
      return phraseReport.report;
    }
    phraseReport.noteReport(noted);
    return noted;
  }

  /**
   * Whether nothing on the screen waits for the end of this run any more: it was left, or
   * another account has taken the place of the one it was begun for.
   */
  function isOver(
    run: ReturnType<typeof startRun>,
    opening: object | null,
    wasWaitedFor: boolean,
  ): boolean {
    const isShown = openingRef.current === opening;
    if (isShown && run.isOfThisAccount()) {
      return false;
    }
    if (isShown || wasWaitedFor) {
      close();
    }
    return true;
  }

  /** An offer to reveal an earlier phrase, or one still on the screen, is out of date. */
  function dropEarlierPhrase() {
    core.setErrorState(null);
    core.setGeneratedRecoveryPhrase("");
    core.setAccountChangeRecoveryPhrase("none");
    void acknowledgeAccountChangeRecoveryPhrase(syncSecretStore).catch(() => undefined);
  }

  function describeEnd(
    result: Refusal & Partial<PhraseReport>,
    kind: RunKind,
    declinedCopy: CopyQuestion | null,
  ): string {
    // The card about the phrase says what waits, and how it is finished.
    const isUndecided = result.phraseNews?.status === "undecided";
    if (
      result.errorCode === "removal_declined" ||
      result.errorCode === "phrase_change_declined"
    ) {
      if (declinedCopy === null) {
        return "";
      }
      if (!declinedCopy.finishesEarlierRemoval) {
        return copy.failure.copyDeclined;
      }
      return isUndecided ? "" : copy.failure.copyDeclinedWaiting;
    }
    return (
      (kind === "change" || isUndecided
        ? describePhraseChangeFailure(result.errorCode, phraseCopy)
        : describeRemovalFailure(result.errorCode, copy)) ?? describeRefusal(result)
    );
  }

  /**
   * Removes a device. For one of an unfinished removal nothing is asked first: that one
   * was agreed to, and goes out as it is.
   */
  async function remove(deviceID: string, { isAgreed = false } = {}) {
    const opening = openingRef.current;
    if (!state || opening === null || runRef.current !== null || isBusyRef.current) {
      return;
    }
    const run = startRun(state, "removal", isAgreed);
    const askAboutRemoval: AskAboutRemoval = async (question) => {
      if (question.problem === "list_changed") {
        setChoice(NO_REMOVAL_CHOICE);
      }
      return run.ask({ kind: "removal", question });
    };
    const { devices, askAboutCopy, phraseQuestions } = run;
    const result = await devices
      .remove(deviceID, core.readCurrentTime(), {
        askAboutRemoval,
        askAboutCopy,
        phraseQuestions,
      })
      .catch(() => THROWN);
    await endListRun(run, opening, "removal", result, deviceID);
  }

  /** `chosenID`: null for a change of the phrase. */
  async function endListRun(
    run: ReturnType<typeof startRun>,
    opening: object,
    kind: "removal" | "change",
    result: ListChange | (Refusal & { ok: false } & Partial<PhraseReport>),
    chosenID: string | null,
  ) {
    const wasWaitedFor = run.finish();
    noteReport(result, run.hasShownPhrase());
    if (isOver(run, opening, wasWaitedFor)) {
      if (result.ok && result.removed.length > 0 && run.isOfThisAccount()) {
        // No later opening of the list says that these devices are out now.
        core.setAccountStatusMessage(
          [
            phraseCopy.result.removalFinished,
            copy.result.openEverywhere,
            ...(result.sessions === "ended" ? [] : [copy.result.sessionsLeftOpen]),
          ].join(" "),
          // A success goes away by itself, and this leaves something to do.
          "info",
        );
      }
      return;
    }
    // Left while it was being read, it can still have finished an earlier change.
    if (result.ok) {
      showOutcome(result, chosenID);
      if (result.newPhrase === "in_force" || result.status === "phrase_changed") {
        dropEarlierPhrase();
      }
    } else if (result.errorCode === "first_backup_needed") {
      leadToFirstBackup();
      return;
    } else if (wasWaitedFor) {
      setMessage(describeEnd(result, kind, run.readDeclinedCopy()));
      setRefusedCode(result.errorCode);
    } else if (kind === "removal") {
      return;
    }
    // A change that was begun on the sync screen has not read the list yet.
    await read(run.devices, opening);
  }

  function showOutcome(result: ListChange, chosenID: string | null) {
    const isPhraseChange = chosenID === null;
    // One that stays must not be what "ask the server again" runs a removal for.
    const leftID =
      isPhraseChange || result.status === "kept"
        ? (result.removed[0]?.deviceID ?? null)
        : chosenID;
    setRestarted(null);
    // Another result, or the server's new answer about its sessions, must not forget what
    // a card that is still open says was removed.
    setOutcome((before) => {
      const known = before?.removed ?? [];
      const deviceID = leftID ?? before?.deviceID ?? null;
      return {
        ...result,
        deviceID,
        removed: [
          ...known,
          ...result.removed.filter(
            (one) => !known.some((other) => other.deviceID === one.deviceID),
          ),
        ],
        ...(!isPhraseChange && before?.deviceID === deviceID
          ? { status: before.status, isPhraseChange: before.isPhraseChange }
          : { isPhraseChange }),
        // No longer true once another device has uploaded.
        usedOwnDiary:
          result.usedOwnDiary || (before?.usedOwnDiary === true && !result.hasOtherBackup),
      } as RemovalOutcome;
    });
    setStepUpPrompt(
      result.sessions === "needs_credentials" ? { codeRequired: true, errorCode: null } : null,
    );
    join.settleStillListed([
      ...(leftID === null ? [] : [leftID]),
      ...result.removed.map((one) => one.deviceID),
    ]);
    if (result.usedOwnDiary) {
      join.settleOtherBackup();
    }
  }

  /** Null when it is passed. */
  async function challengeDevice(
    prompt: string,
  ): Promise<null | "cancelled" | "deviceAuthUnavailable" | "deviceAuthFailed"> {
    const challenge = await requestSensitiveActionChallenge(prompt, PHRASE_KEY_CHALLENGE);
    if (challenge.ok) {
      return null;
    }
    return challenge.reason === "cancelled"
      ? "cancelled"
      : challenge.reason === "unavailable"
        ? "deviceAuthUnavailable"
        : "deviceAuthFailed";
  }

  /** Null when it is passed, else what to say about it: nothing where it was cancelled. */
  async function checkDevice(prompt: string): Promise<string | null> {
    const refusal = await challengeDevice(prompt);
    return refusal === null || refusal === "cancelled"
      ? refusal && ""
      : resolveBackupSyncErrorMessage(refusal, viewData.account);
  }

  async function whileConfirming(run: () => Promise<void>) {
    if (isConfirmingRef.current) {
      return;
    }
    isConfirmingRef.current = true;
    setIsConfirming(true);
    try {
      await run();
    } finally {
      isConfirmingRef.current = false;
      setIsConfirming(false);
    }
  }

  /** Only to the question that was on the screen when the button was pressed. */
  function giveAnswer(given: unknown) {
    const waiting = questionRef.current;
    if (waiting === null || waiting.asked !== stage) {
      return;
    }
    questionRef.current = null;
    setNotice("");
    setStage({ kind: "working" });
    waiting.answer(given);
  }

  /**
   * Confirm, device check, and only then the answer that the run waits for. `message` is
   * null where a typed word or a password has already stood in the place of the confirm.
   */
  async function confirmAndAnswer(
    given: unknown,
    question: { message: string | null; accept: string; deviceAuthPrompt: string },
  ) {
    const waiting = questionRef.current;
    if (!waiting) {
      return;
    }
    await whileConfirming(async () => {
      setNotice("");
      try {
        const { message: asked, accept, deviceAuthPrompt } = question;
        if (
          asked !== null &&
          !(await openConfirmation(asked, accept, viewData.common.cancelAction))
        ) {
          return;
        }
        if (questionRef.current !== waiting) {
          return;
        }
        const refusal = await checkDevice(deviceAuthPrompt);
        // The question can have been closed behind the check.
        if (questionRef.current !== waiting) {
          return;
        }
        if (refusal !== null) {
          setNotice(refusal);
          return;
        }
        giveAnswer(given);
      } catch {
        setNotice(copy.confirm.failed);
      }
    });
  }

  /**
   * Confirm and device check before a phrase is made. Null when both are passed and the
   * screen is still the one that was asked on.
   */
  async function passStartGate(gate: {
    prompt: string;
    accept: string;
    deviceAuthPrompt: string;
  }): Promise<null | "cancelled" | "deviceAuthUnavailable" | "deviceAuthFailed"> {
    const opening = openingRef.current;
    if (!(await openConfirmation(gate.prompt, gate.accept, viewData.common.cancelAction))) {
      return "cancelled";
    }
    const refusal = await challengeDevice(gate.deviceAuthPrompt).catch(
      () => "deviceAuthFailed" as const,
    );
    return !isFocusedRef.current || openingRef.current !== opening || runRef.current !== null
      ? "cancelled"
      : refusal;
  }

  /**
   * Sets another recovery phrase, or finishes a change of it that waits. From the sync
   * screen it opens the list too: how it ended is said there.
   */
  async function changePhrase() {
    if (isStartOverWaiting) {
      // It could still take the place of the list that a change goes into.
      await restart();
      return;
    }
    if (
      !state ||
      !isOffered ||
      runRef.current !== null ||
      isBusyRef.current ||
      view?.status === "reading"
    ) {
      return;
    }
    const isFromList = view !== null;
    let isPassed = false;
    await whileConfirming(async () => {
      if (!isFromList) {
        core.resetFeedbackMessages();
        if (!(await ensureConsent(state))) {
          return;
        }
      }
      const { waiting, start } = phraseCopy;
      const refusal = await passStartGate(
        statement?.isUndecided ? { ...waiting, accept: waiting.finishLabel } : start,
      );
      isPassed = refusal === null;
      if (refusal === null || refusal === "cancelled") {
        return;
      }
      if (isFromList) {
        setMessage(resolveBackupSyncErrorMessage(refusal, viewData.account));
      } else {
        core.setErrorState({ code: refusal, scope: "local" });
      }
    });
    if (!isPassed) {
      return;
    }
    const opening = openingRef.current ?? {};
    openingRef.current = opening;
    if (!isFromList) {
      setKeySent(false);
      setView({ status: "reading" });
    }
    const run = startRun(state, "change");
    const askBeforePhraseChange: AskBeforePhraseChange = async (question) => {
      if (question.problem === "list_changed") {
        setStays({});
      }
      return run.ask({ kind: "before_change", question });
    };
    const { devices, askAboutCopy, phraseQuestions } = run;
    const result = await devices
      .changePhrase(core.readCurrentTime(), {
        askBeforePhraseChange,
        askAboutCopy,
        phraseQuestions,
      })
      .catch(() => THROWN);
    await endListRun(run, opening, "change", result, null);
  }

  /**
   * Brings the backup back, starts over, or finishes a start-over that waits: the run finds
   * out which. It replaces nothing without an answer, so the press itself asks nothing.
   */
  async function restart() {
    if (
      !state ||
      !isOffered ||
      runRef.current !== null ||
      isBusyRef.current ||
      view?.status === "reading"
    ) {
      return;
    }
    const isFromList = view !== null;
    if (!isFromList) {
      let hasConsent = false;
      await whileConfirming(async () => {
        hasConsent = await ensureConsent(state);
      });
      if (!hasConsent || !isFocusedRef.current || runRef.current !== null) {
        return;
      }
    }
    // One of its own on the sync screen: a run that was left there can still end behind it.
    const opening = (isFromList ? openingRef.current : null) ?? {};
    openingRef.current = opening;
    const run = startRun(state, "restart");
    let agreedWay: RestartQuestion["way"] | null = null;
    const askBeforeRestart: AskBeforeRestart = async (question) => {
      const isAgreedTo = (await run.ask<true>({ kind: "restart", question })) === true;
      agreedWay = isAgreedTo ? question.way : null;
      return isAgreedTo;
    };
    const { showNewPhrase } = run.phraseQuestions;
    const askForCredentials: PhraseQuestions["askForCredentials"] = (question) => {
      const isStartOver = question.way === "start_over";
      return run.askForCredentials(question, {
        isStartOver,
        isUnasked: isStartOver && agreedWay !== "start_over",
      });
    };
    const result = await run.devices
      .restart(core.readCurrentTime(), {
        askBeforeRestart,
        phraseQuestions: { showNewPhrase, askForCredentials },
      })
      .catch(() => THROWN);
    // Told is only what the screen goes on to show.
    const isTold =
      openingRef.current === opening &&
      run.isOfThisAccount() &&
      (await keepRestartTold(run.devices, result));
    const wasWaitedFor = run.finish();
    let isStillOffered = findRestartOffer(core.errorState?.code) !== null;
    // A phrase shown for a start-over that was not needed after all is an unused one.
    const isOfStartOver = !result.ok || result.status === "start_over";
    if (isTold) {
      phraseReport.noteReport(NO_PHRASE_REPORT);
    } else if (saysStartOverWaits(noteReport(result, run.hasShownPhrase(), isOfStartOver))) {
      isStillOffered = true;
    }
    if (result.ok && run.isOfThisAccount()) {
      settleAfterRestart(result);
    }
    if (isOver(run, opening, wasWaitedFor)) {
      return;
    }
    await showRestartEnd(run.devices, opening, result, {
      isFromList,
      isStillOffered,
      wasWaitedFor,
    });
  }

  /**
   * Once is enough where the person has the new phrase and the screen now says that it is in
   * use. Left or in the background, the news stays and is told at the next opening.
   */
  async function keepRestartTold(
    devices: BackupSyncSignedDevices,
    result: StateRestartResult | typeof THROWN,
  ): Promise<boolean> {
    if (!result.ok || result.status !== "start_over" || result.needsPhraseChange) {
      return false;
    }
    const news = result.phraseNews;
    if (news?.status !== "new_in_force" || !news.isLastShown || news.canStillArrive) {
      return false;
    }
    return (
      isFocusedRef.current &&
      AppState.currentState !== "background" &&
      (await devices.keepPhraseNewsTold(news.told).catch(() => false))
    );
  }

  /** What the sync screen still says about the backup and the phrase before. */
  function settleAfterRestart({ status, hasOtherBackup, preferences }: RestartOutcome) {
    if (status === "start_over") {
      dropEarlierPhrase();
    } else {
      core.setErrorState(null);
    }
    if (status !== "put_back") {
      join.dismissJoinedAccount();
    } else if (!hasOtherBackup) {
      join.settleOtherBackup();
    }
    const { lastSyncedAt } = preferences;
    core.setState(
      (current) =>
        current && {
          ...current,
          syncPreferences: { ...current.syncPreferences, lastSyncedAt },
          savedSyncPreferences: { ...current.savedSyncPreferences, lastSyncedAt },
        },
    );
  }

  /** A run from the sync screen opens the list only for a result: the rest is said there. */
  async function showRestartEnd(
    devices: BackupSyncSignedDevices,
    opening: object,
    result: StateRestartResult | typeof THROWN,
    {
      isFromList,
      isStillOffered,
      wasWaitedFor,
    }: { isFromList: boolean; isStillOffered: boolean; wasWaitedFor: boolean },
  ) {
    if (result.ok) {
      if (!isFromList && !wasWaitedFor) {
        // It was left while it was being read, and nothing had to be asked.
        close();
        core.setAccountStatusMessage(restartCopy.result.done[result.status]);
        return;
      }
      setOutcome(null);
      setRestarted(result);
      setStepUpPrompt(
        result.sessions === "needs_credentials" ? { codeRequired: true, errorCode: null } : null,
      );
      if (!isFromList) {
        setView({ status: "reading" });
      }
      await read(devices, opening);
      return;
    }
    const { errorCode } = result;
    if (!wasWaitedFor || errorCode === "restart_declined") {
      if (isFromList) {
        // As before the press: the way back is still offered.
        setRefusedCode(refusedCode);
      } else {
        close();
      }
      return;
    }
    const news = "phraseNews" in result ? result.phraseNews : null;
    if (errorCode === "restart_not_needed" && news?.status === "new_in_force") {
      // It had arrived, and only the answer was lost: the card about the phrase says so.
      dropEarlierPhrase();
      if (isFromList) {
        await read(devices, opening);
      } else {
        close();
      }
      return;
    }
    const nothingToDo = describeNothingToRestart(errorCode, restartCopy, uploadLabel);
    if (nothingToDo !== null) {
      close();
      core.setErrorState(null);
      core.setAccountStatusMessage(nothingToDo, "info");
      return;
    }
    const failure = describeRestartFailure(errorCode, restartCopy) ?? describeRefusal(result);
    if (isFromList) {
      setMessage(failure);
      // A full list can still be read, so no new refusal would offer the way again.
      setRefusedCode(refusedCode === "device_list_full" ? refusedCode : errorCode);
      await read(devices, opening);
      return;
    }
    close();
    if (findRestartOffer(errorCode) !== null) {
      core.setErrorState({ code: errorCode, scope: "sync" });
    } else if (isStillOffered) {
      setRestartMessage(failure);
    } else {
      // The offer that it would stand beside is gone with the start-over that waited.
      core.setAccountStatusMessage(failure, "error");
    }
  }

  /** Another phrase before the first backup, for one that nobody has written down. */
  async function makeFirstPhrase() {
    if (!state || !isOffered || view !== null || runRef.current !== null) {
      return;
    }
    let isPassed = false;
    await whileConfirming(async () => {
      setFirstPhraseMessage("");
      if (!(await ensureConsent(state))) {
        return;
      }
      const refusal = await passStartGate(phraseCopy.first);
      isPassed = refusal === null;
      if (refusal !== null && refusal !== "cancelled") {
        setFirstPhraseMessage(resolveBackupSyncErrorMessage(refusal, viewData.account));
      }
    });
    if (!isPassed) {
      return;
    }
    const run = startRun(state, "first_phrase");
    const result = await run.devices
      .makeFirstPhrase(run.phraseQuestions.showNewPhrase)
      .catch(() => THROWN);
    run.finish();
    if (result.ok) {
      dropEarlierPhrase();
      core.setAccountStatusMessage(phraseCopy.first.stored);
      return;
    }
    const { errorCode } = result;
    const { declined, failed, registered } = phraseCopy.first;
    if (errorCode === "recovery_phrase_needed") {
      // Asked for here it would lead back to this very button.
      setFirstPhraseMessage(run.hasShownPhrase() ? `${declined} ${registered}` : registered);
    } else if (!run.hasShownPhrase()) {
      setFirstPhraseMessage(errorCode === "first_phrase_declined" ? "" : describeRefusal(result));
    } else if (errorCode === "generic" || errorCode === "sync_not_prepared") {
      setFirstPhraseMessage(failed);
    } else {
      // What was written down must not be taken for the phrase of the first backup.
      setFirstPhraseMessage(
        errorCode === "first_phrase_declined" ? declined : `${declined} ${describeRefusal(result)}`,
      );
    }
  }

  const removalQuestion = stage?.kind === "removal" ? stage.question : null;
  const choiceView = removalQuestion && buildRemovalChoiceView(removalQuestion, choice, texts);

  async function handleContinueRemoval() {
    if (!removalQuestion || !choiceView?.answer) {
      return;
    }
    await confirmAndAnswer(choiceView.answer, {
      message: buildRemovalConfirmation(
        removalQuestion,
        choiceView.answer,
        texts,
        phraseCopy.removal.confirmsNew,
      ),
      accept: copy.confirm.accept,
      deviceAuthPrompt: copy.confirm.deviceAuthPrompt,
    });
  }

  const copyTexts =
    stage?.kind === "copy"
      ? buildCopyQuestionTexts(
          stage.question,
          stage.hasEntries,
          texts,
          statement?.isUndecided
            ? {
                earlier: phraseCopy.copyQuestion.earlierChange,
                cancelWaits: phraseCopy.copyQuestion.cancelWaits,
              }
            : undefined,
        )
      : null;

  async function handleContinueCopy() {
    if (!copyTexts) {
      return;
    }
    await confirmAndAnswer(true, {
      message: copyTexts.confirmation,
      accept: copy.copy.acceptLabel,
      deviceAuthPrompt: copy.copy.deviceAuthPrompt,
    });
  }

  const changeQuestion = stage?.kind === "before_change" ? stage.question : null;
  const beforeChangeView = changeQuestion && buildBeforeChangeView(changeQuestion, stays, texts);

  async function handleContinueChange() {
    if (!beforeChangeView?.answer) {
      return;
    }
    const { answer, confirmation } = beforeChangeView;
    if (confirmation === null) {
      giveAnswer(answer);
      return;
    }
    await confirmAndAnswer(answer, {
      message: confirmation,
      accept: phraseCopy.before.accept,
      deviceAuthPrompt: phraseCopy.start.deviceAuthPrompt,
    });
  }

  const restartView =
    stage?.kind === "restart" ? buildRestartQuestionView(stage.question, texts, language) : null;

  async function handleContinueRestart() {
    if (!restartView) {
      return;
    }
    const { word, confirmation, acceptLabel, deviceAuthPrompt } = restartView;
    if (word !== null && !isTypedWord(typedWord, word)) {
      setNotice(restartCopy.question.wordWrong.replace("%s", () => word));
      return;
    }
    await confirmAndAnswer(true, {
      message: confirmation,
      accept: acceptLabel,
      deviceAuthPrompt,
    });
  }

  function handleWrittenDown() {
    if (stage?.kind === "phrase" && !isConfirmingRef.current) {
      giveAnswer(true);
    }
  }

  // The password and code live only in the card's own field state and in this answer;
  // they are never stored, logged or put in route params.
  function handleSubmitCredentials({ currentPassword, code }: SyncRecoveryKeyStepUp) {
    if (stage?.kind !== "credentials") {
      return;
    }
    const trimmed = code?.trim();
    const given = {
      currentPassword,
      ...(trimmed ? { code: trimmed } : {}),
      ...(stage.question.needsNewPhrase ? { recoveryPhrase: typedNewPhrase } : {}),
    } satisfies ChangeCredentials;
    if (stage.restart?.isUnasked) {
      // No question came before this one, so no device check did.
      void confirmAndAnswer(given, {
        message: null,
        accept: "",
        deviceAuthPrompt: restartCopy.question.startOverAuthPrompt,
      });
      return;
    }
    giveAnswer(given);
  }

  /** Back and Cancel. A phrase on the screen is shown only once, so that one asks. */
  async function cancel() {
    if (stage?.kind !== "phrase") {
      cancelRun();
      return;
    }
    const waiting = questionRef.current;
    const { leavePrompt, firstLeavePrompt, leaveAccept, leaveCancel } = phraseCopy.shown;
    await whileConfirming(async () => {
      const isLeaving = await openConfirmation(
        runKind === "first_phrase"
          ? firstLeavePrompt
          : runKind === "restart"
            ? restartCopy.leavePhrasePrompt
            : leavePrompt,
        leaveAccept,
        leaveCancel,
      );
      if (isLeaving && questionRef.current === waiting) {
        cancelRun();
      }
    });
  }

  async function runBusy(run: () => Promise<void>) {
    if (isBusyRef.current || runRef.current !== null) {
      return;
    }
    isBusyRef.current = true;
    setIsBusy(true);
    try {
      await run();
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  }

  /** The person has read what is said about the phrase: it is not said again. */
  async function acknowledgePhraseNews() {
    if (!state || !statement || statement.isUndecided) {
      return;
    }
    const { told } = statement;
    if (told === null) {
      phraseReport.clear();
      return;
    }
    await runBusy(async () => {
      setMessage("");
      if (await signedDevices(state).keepPhraseNewsTold(told).catch(() => false)) {
        phraseReport.clear();
      } else {
        setMessage(phraseCopy.failure.notStored);
      }
    });
  }

  async function handleSubmitOpenPhrase() {
    const { setItMyself, typedPhrase } = phraseForm;
    const opening = openingRef.current;
    if (!state || opening === null || setItMyself !== true || typedPhrase.trim() === "") {
      return;
    }
    await runBusy(async () => {
      const refused = await checkDevice(copy.openPhrase.deviceAuthPrompt).catch(
        () => copy.openPhrase.failed,
      );
      // Leaving the screen has cleared the form behind the check.
      if (openingRef.current !== opening || !isFocusedRef.current) {
        return;
      }
      if (refused !== null) {
        setPhraseForm((current) => ({ ...current, message: refused }));
        return;
      }
      const devices = signedDevices(state);
      const result = await devices.answerForPhrase(typedPhrase, setItMyself).catch(() => THROWN);
      if (openingRef.current !== opening) {
        return;
      }
      if (result.ok) {
        setPhraseForm(EMPTY_PHRASE_FORM);
        setPhraseSettled(true);
        setOutcome((current) => current && { ...current, hasOpenPhrase: false });
        await read(devices, opening);
        return;
      }
      const { problems } = copy.question;
      const refusal =
        result.errorCode === "phrase_wrong" || result.errorCode === "phrase_not_own"
          ? problems[result.errorCode]
          : result.errorCode === "generic"
            ? copy.openPhrase.failed
            : describeRefusal(result);
      setPhraseForm((current) => ({ ...current, message: refusal }));
    });
  }

  /** One press is one sending. It shows and deletes nothing, so no device check. */
  async function sendPhraseKey() {
    const opening = openingRef.current;
    if (!state || opening === null) {
      return;
    }
    await runBusy(async () => {
      setMessage("");
      setKeySent(false);
      const devices = signedDevices(state);
      const result = await devices.sendPhraseKey().catch(() => THROWN);
      if (result.ok) {
        // The sync screen says it too, where a closed list is not read again.
        setHasReturnedKey(false);
      }
      if (openingRef.current !== opening) {
        return;
      }
      if (result.ok) {
        setKeySent(true);
      } else if (result.errorCode === "package_not_supported") {
        setMessage(copy.phraseKey.notSupported);
      } else {
        setMessage(
          result.errorCode === "generic" ? copy.phraseKey.failed : describeRefusal(result),
        );
      }
      await read(devices, opening);
    });
  }

  // The password and code live only in the card's own field state and this call's
  // arguments; they are never stored, logged or put in route params.
  async function handleSubmitStepUp({ currentPassword, code }: SyncRecoveryKeyStepUp) {
    const finished = outcome ?? restarted;
    if (!state || !finished || stepUpPrompt === null) {
      return;
    }
    const opening = openingRef.current;
    const stepUp = code?.trim()
      ? { currentPassword, code: code.trim() }
      : { currentPassword };
    await runBusy(async () => {
      const devices = signedDevices(state);
      let left = finished.openSessions;
      let prompt: RecoveryKeyStepUpPrompt | null = null;
      let refusal = "";
      while (left.length > 0) {
        const result = await devices.endSession(left[0]!, stepUp).catch(() => THROWN);
        if (!result.ok && result.errorCode !== "device_not_found") {
          prompt = resolveStepUpPrompt(result.errorCode, stepUp);
          refusal = prompt
            ? ""
            : resolveBackupSyncDeviceErrorMessage(
                result.errorCode,
                getDeviceCopy(language),
                undefined,
                state.managedPremiumAccess.planStatus,
              );
          break;
        }
        left = left.slice(1);
      }
      if (openingRef.current !== opening) {
        return;
      }
      const isDone = left.length === 0;
      const ended = { openSessions: left, ...(isDone && { sessions: "ended" as const }) };
      setOutcome((current) => current && { ...current, ...ended });
      setRestarted((current) => current && { ...current, ...ended });
      setStepUpPrompt(isDone ? null : (prompt ?? { codeRequired: true, errorCode: null }));
      setMessage(refusal);
    });
  }

  const asksWithNews = removalQuestion ?? changeQuestion;
  // On an empty server the list cannot be opened, so the sync screen offers it as well.
  const syncOffer = !isOffered
    ? null
    : isStartOverWaiting
      ? isFirstBackupWaiting(phraseReport.report.phraseNews)
        ? "first_backup_waiting"
        : "waiting"
      : findRestartOffer(core.errorState?.code);
  // The card about the phrase finishes a start-over that waits.
  const listOffer = isStartOverWaiting ? null : findListOffer(refusedCode);
  return {
    copy,
    names,
    phraseCopy,
    restartCopy,
    restartView,
    typedWord,
    restarted,
    restart,
    restartMessage,
    isStartOverWaiting,
    syncOffer: syncOffer && buildRestartOfferView(syncOffer, restartCopy, uploadLabel),
    listOffer: listOffer && buildRestartOfferView(listOffer, restartCopy, uploadLabel),
    handleContinueRestart,
    handleChangeWord: (typed: string) => {
      setNotice("");
      setTypedWord(typed);
    },
    isOffered,
    view,
    runKind,
    stage,
    choice,
    choiceView,
    copyTexts,
    beforeChangeView,
    /** What the question that is open has to say about the phrase first. */
    questionNews: asksWithNews
      ? (describePhraseReport(
          { newPhrase: null, phraseNews: asksWithNews.news },
          asksWithNews.devices,
          texts,
        )?.lines ?? [])
      : [],
    typedNewPhrase,
    notice,
    isConfirming,
    isBusy,
    outcome,
    message,
    statement,
    notePhraseNews: phraseReport.noteNews,
    acknowledgePhraseNews,
    firstPhraseMessage,
    phraseForm,
    phraseSettled,
    hasReturnedKey,
    noteReturnedKey,
    keySent,
    sendPhraseKey,
    stepUpPrompt,
    open,
    close,
    changeFullList,
    remove,
    changePhrase,
    makeFirstPhrase,
    cancel,
    dismissOutcome: () => {
      setOutcome(null);
      setRestarted(null);
      setStepUpPrompt(null);
    },
    handleChangeChoice: (change: Partial<RemovalChoice>) =>
      setChoice((current) => ({ ...current, ...change })),
    handleContinueRemoval,
    handleContinueCopy,
    handleChangeStays: (deviceID: string, isStaying: boolean) =>
      setStays((current) => ({ ...current, [deviceID]: isStaying })),
    handleContinueChange,
    handleWrittenDown,
    handleChangeNewPhrase: setTypedNewPhrase,
    handleSubmitCredentials,
    handleChangePhraseForm: (change: Partial<OpenPhraseForm>) =>
      setPhraseForm((current) => ({ ...current, message: "", ...change })),
    handleSubmitOpenPhrase,
    handleSubmitStepUp,
    handleCancelStepUp: () => setStepUpPrompt(null),
  };
}

export type BackupSyncSignedDevicesConcern = ReturnType<typeof useBackupSyncSignedDevices>;
