import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { getDeviceCopy } from "../../../i18n/device-copy";
import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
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
  buildCopyQuestionTexts,
  buildRemovalChoiceView,
  buildRemovalConfirmation,
  describeRemovalFailure,
  NO_REMOVAL_CHOICE,
  type RemovalChoice,
} from "../../../services/signed-devices-view-service";
import type { SyncRecoveryKeyStepUp } from "../../../sync/sync-api-client";
import type {
  AskAboutCopy,
  AskAboutRemoval,
  CopyQuestion,
  StateDevicesResult,
  StateRemovalResult,
} from "../../../sync/sync-state-remove-run";
import type { RemovalQuestion } from "../../../sync/sync-state-removal-question";
import { openConfirmation } from "../../confirm/open-confirmation";
import { PHRASE_KEY_CHALLENGE } from "../device-auth-gate";
import type { RecoveryKeyStepUpPrompt } from "./useBackupSyncActions";
import { resolveStepUpPrompt } from "./useBackupSyncDeviceManagement";
import type { BackupSyncJoin } from "./useBackupSyncJoin";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

type DeviceList = Extract<StateDevicesResult, { ok: true }>;
export type RemovalOutcome = Extract<StateRemovalResult, { ok: true }> & {
  /** A device that left: running it again is safe, and asks the server for its sessions. */
  deviceID: string;
};

export type SignedDevicesView =
  | { status: "reading" }
  | { status: "failed"; message: string }
  | { status: "shown"; list: DeviceList };

/** What stands in place of the list while a removal runs. */
type RemovalStage =
  | { kind: "reading" }
  | { kind: "working" }
  | { kind: "removal"; question: RemovalQuestion }
  | { kind: "copy"; question: CopyQuestion; hasEntries: boolean };

type OpenPhraseForm = { setItMyself: boolean | null; typedPhrase: string; message: string };
const EMPTY_PHRASE_FORM: OpenPhraseForm = { setItMyself: null, typedPhrase: "", message: "" };

type Refusal = {
  errorCode: string;
  retryAfterSeconds?: number | undefined;
  deviceName?: string | undefined;
};
const THROWN = { ok: false, errorCode: "generic" } as const;

/**
 * Signed-devices concern under protocol v2: the list, the removal of a device with its
 * questions, and the answer for a phrase that a removed device had set. An answer goes
 * to the run only after the confirm and the device check; Cancel, Back, a dismissed
 * confirm, a failed check and leaving the screen answer null, and with null nothing is
 * sent. A typed phrase lives here, in memory, until its question is over.
 */
export function useBackupSyncSignedDevices(core: BackupSyncSessionCore, join: BackupSyncJoin) {
  const { language, state, storage, syncSecretStore, viewData } = core;
  const copy = getSignedDevicesCopy(language);
  const names = getJoinAccountCopy(language);
  const texts = { copy, names };
  const { isScreenOpen } = join;

  const [view, setView] = useState<SignedDevicesView | null>(null);
  const [stage, setStage] = useState<RemovalStage | null>(null);
  const [choice, setChoice] = useState<RemovalChoice>(NO_REMOVAL_CHOICE);
  const [notice, setNotice] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const isConfirmingRef = useRef(false);
  const [outcome, setOutcome] = useState<RemovalOutcome | null>(null);
  const [message, setMessage] = useState("");
  const [phraseForm, setPhraseForm] = useState(EMPTY_PHRASE_FORM);
  const [phraseSettled, setPhraseSettled] = useState(false);
  const [hasReturnedKey, setHasReturnedKey] = useState(false);
  const [newsAccount, setNewsAccount] = useState<string | null>(null);
  const [keySent, setKeySent] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);
  const [stepUpPrompt, setStepUpPrompt] = useState<RecoveryKeyStepUpPrompt | null>(null);

  // The opening that the screen waits for. Closing the list leaves none.
  const openingRef = useRef<object | null>(null);
  // The removal that may still ask. Leaving the screen before an answer ends it; after
  // one it goes on.
  const removalRef = useRef<{ isWorking: boolean } | null>(null);
  const questionRef = useRef<{ answer: (given: unknown) => void } | null>(null);
  const isFocusedRef = useRef(true);

  const decline = useCallback(() => {
    const open = questionRef.current;
    questionRef.current = null;
    open?.answer(null);
  }, []);
  /** Ends a removal that nobody has said yes to yet. */
  const cancelRemoval = useCallback(() => {
    const removal = removalRef.current;
    if (removal === null || removal.isWorking) {
      return;
    }
    if (questionRef.current === null) {
      removalRef.current = null;
    }
    setStage(null);
    setChoice(NO_REMOVAL_CHOICE);
    setNotice("");
    decline();
  }, [decline, setChoice, setNotice, setStage]);
  function close() {
    openingRef.current = null;
    setView(null);
    setOutcome(null);
    setMessage("");
    setPhraseForm(EMPTY_PHRASE_FORM);
    setPhraseSettled(false);
    setKeySent(false);
    setStepUpPrompt(null);
  }

  useEffect(
    () => () => {
      openingRef.current = null;
      removalRef.current = null;
      decline();
    },
    [decline],
  );
  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        isFocusedRef.current = false;
        cancelRemoval();
        setPhraseForm(EMPTY_PHRASE_FORM);
      };
    }, [cancelRemoval, setPhraseForm]),
  );

  const isOffered = state !== null && offersBackupSyncDeviceCode(state);
  // It is about the account that was signed in.
  if (view && !isOffered && stage === null) {
    setView(null);
    setOutcome(null);
    setMessage("");
    setStepUpPrompt(null);
    setPhraseForm(EMPTY_PHRASE_FORM);
    setPhraseSettled(false);
    setKeySent(false);
  }
  // A newer sign-in can take the place of this one without a signed-out screen between.
  const account = isOffered
    ? `${state.savedSyncPreferences.normalizedEndpoint} ${state.savedSyncPreferences.accountId}`
    : null;
  if (newsAccount !== account) {
    setNewsAccount(account);
    setHasReturnedKey(false);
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

  async function read(devices: BackupSyncSignedDevices, opening: object) {
    const result = await devices.read().catch(() => THROWN);
    if (openingRef.current !== opening) {
      return;
    }
    if (result.ok) {
      noteReturnedKey(result.hasReturnedPackage);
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

  /** The list, read from the server. Also behind the button that reads it again. */
  async function open() {
    if (!state || !isOffered || view?.status === "reading" || stage !== null) {
      return;
    }
    // A removal sends the backup again. The consent is asked over the sync screen, which
    // the list hides.
    if (
      view === null &&
      !(await core.ensureDataSharingConsent(
        resolveSyncConsentPurpose(state.savedSyncPreferences.mode),
      ))
    ) {
      return;
    }
    const opening = {};
    openingRef.current = opening;
    setMessage("");
    setKeySent(false);
    setView({ status: "reading" });
    await read(signedDevices(state), opening);
  }

  function signedDevices(forState: NonNullable<typeof state>): BackupSyncSignedDevices {
    return openBackupSyncSignedDevices(storage, syncSecretStore, forState, isScreenOpen);
  }

  /**
   * Removes a device. For one of an unfinished removal nothing is asked first: that one
   * was agreed to, and goes out as it is.
   */
  async function remove(deviceID: string, { isAgreed = false } = {}) {
    const opening = openingRef.current;
    if (!state || opening === null || removalRef.current !== null || isBusyRef.current) {
      return;
    }
    const removal = { isWorking: isAgreed };
    const isWanted = () => removalRef.current === removal && isFocusedRef.current;
    removalRef.current = removal;
    setMessage("");
    setNotice("");
    setChoice(NO_REMOVAL_CHOICE);
    setStage({ kind: isAgreed ? "working" : "reading" });
    const devices = signedDevices(state);
    let declined: CopyQuestion | null = null;

    const ask = <T,>(asked: RemovalStage): Promise<T | null> =>
      new Promise((resolve) => {
        questionRef.current = {
          answer: (given) => {
            removal.isWorking = given !== null;
            resolve(given as T | null);
          },
        };
        removal.isWorking = false;
        setNotice("");
        setStage(asked);
      });
    const askAboutRemoval: AskAboutRemoval = async (question) => {
      if (!isWanted()) {
        return null;
      }
      if (question.problem === "list_changed") {
        setChoice(NO_REMOVAL_CHOICE);
      }
      return ask({ kind: "removal", question });
    };
    const askAboutCopy: AskAboutCopy = async (question) => {
      const hasEntries = await devices.hasEntries();
      const isAgreedTo =
        isWanted() && (await ask<true>({ kind: "copy", question, hasEntries })) === true;
      declined = isAgreedTo ? null : question;
      return isAgreedTo;
    };

    const result = await devices
      .remove(deviceID, core.readCurrentTime(), { askAboutRemoval, askAboutCopy })
      .catch(() => THROWN);
    if (removalRef.current === removal) {
      removalRef.current = null;
      setStage(null);
      setChoice(NO_REMOVAL_CHOICE);
      if (openingRef.current !== opening) {
        close();
        return;
      }
    } else if (!result.ok || openingRef.current !== opening) {
      return;
    }
    // Left while it was being read, it can still have finished an earlier removal.
    if (result.ok) {
      showOutcome(result, deviceID);
    } else if (result.errorCode !== "removal_declined") {
      setMessage(describeRemovalFailure(result.errorCode, copy) ?? describeRefusal(result));
    } else {
      setMessage(describeDeclinedCopy(declined));
    }
    await read(devices, opening);
  }

  function describeDeclinedCopy(declined: CopyQuestion | null): string {
    if (declined === null) {
      return "";
    }
    return declined.finishesEarlierRemoval
      ? copy.failure.copyDeclinedWaiting
      : copy.failure.copyDeclined;
  }

  function showOutcome(result: Extract<StateRemovalResult, { ok: true }>, chosenID: string) {
    // One that stays must not be what "ask the server again" runs a removal for.
    const deviceID = result.status === "kept" ? result.removed[0]!.deviceID : chosenID;
    // Another result, or the server's new answer about its sessions, must not forget what
    // a card that is still open says was removed.
    setOutcome((before) => {
      const known = before?.removed ?? [];
      return {
        ...result,
        deviceID,
        removed: [
          ...known,
          ...result.removed.filter(
            (one) => !known.some((other) => other.deviceID === one.deviceID),
          ),
        ],
        status: before?.deviceID === deviceID ? before.status : result.status,
        // No longer true once another device has uploaded.
        usedOwnDiary:
          result.usedOwnDiary || (before?.usedOwnDiary === true && !result.hasOtherBackup),
      };
    });
    setStepUpPrompt(
      result.sessions === "needs_credentials" ? { codeRequired: true, errorCode: null } : null,
    );
    join.settleStillListed([deviceID, ...result.removed.map((one) => one.deviceID)]);
    if (result.usedOwnDiary) {
      join.settleOtherBackup();
    }
  }

  /** Null when it is passed, else what to say about it: nothing where it was cancelled. */
  async function checkDevice(prompt: string): Promise<string | null> {
    const challenge = await requestSensitiveActionChallenge(prompt, PHRASE_KEY_CHALLENGE);
    if (challenge.ok) {
      return null;
    }
    return challenge.reason === "cancelled"
      ? ""
      : resolveBackupSyncErrorMessage(
          challenge.reason === "unavailable" ? "deviceAuthUnavailable" : "deviceAuthFailed",
          viewData.account,
        );
  }

  /** Confirm, device check, and only then the answer that the run waits for. */
  async function confirmAndAnswer(
    given: unknown,
    question: { message: string; accept: string; deviceAuthPrompt: string },
  ) {
    const waiting = questionRef.current;
    if (!waiting || isConfirmingRef.current) {
      return;
    }
    isConfirmingRef.current = true;
    setIsConfirming(true);
    setNotice("");
    try {
      const { message: asked, accept, deviceAuthPrompt } = question;
      if (!(await openConfirmation(asked, accept, viewData.common.cancelAction))) {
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
      questionRef.current = null;
      setStage({ kind: "working" });
      waiting.answer(given);
    } catch {
      setNotice(copy.confirm.failed);
    } finally {
      isConfirmingRef.current = false;
      setIsConfirming(false);
    }
  }

  const choiceView =
    stage?.kind === "removal" ? buildRemovalChoiceView(stage.question, choice, texts) : null;

  async function handleContinueRemoval() {
    if (stage?.kind !== "removal" || !choiceView?.answer) {
      return;
    }
    await confirmAndAnswer(choiceView.answer, {
      message: buildRemovalConfirmation(stage.question, choiceView.answer, texts),
      accept: copy.confirm.accept,
      deviceAuthPrompt: copy.confirm.deviceAuthPrompt,
    });
  }

  const copyTexts =
    stage?.kind === "copy"
      ? buildCopyQuestionTexts(stage.question, stage.hasEntries, texts)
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

  async function runBusy(run: () => Promise<void>) {
    if (isBusyRef.current || removalRef.current !== null) {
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
    if (!state || !outcome || stepUpPrompt === null) {
      return;
    }
    const opening = openingRef.current;
    const stepUp = code?.trim()
      ? { currentPassword, code: code.trim() }
      : { currentPassword };
    await runBusy(async () => {
      const devices = signedDevices(state);
      let left = outcome.openSessions;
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
      setOutcome((current) =>
        current && {
          ...current,
          openSessions: left,
          sessions: isDone ? "ended" : current.sessions,
        },
      );
      setStepUpPrompt(isDone ? null : (prompt ?? { codeRequired: true, errorCode: null }));
      setMessage(refusal);
    });
  }

  return {
    copy,
    names,
    isOffered,
    view,
    stage,
    choice,
    choiceView,
    copyTexts,
    notice,
    isConfirming,
    isBusy,
    outcome,
    message,
    phraseForm,
    phraseSettled,
    hasReturnedKey,
    noteReturnedKey,
    keySent,
    sendPhraseKey,
    stepUpPrompt,
    open,
    close,
    remove,
    cancelRemoval,
    dismissOutcome: () => {
      setOutcome(null);
      setStepUpPrompt(null);
    },
    handleChangeChoice: (change: Partial<RemovalChoice>) =>
      setChoice((current) => ({ ...current, ...change })),
    handleContinueRemoval,
    handleContinueCopy,
    handleChangePhraseForm: (change: Partial<OpenPhraseForm>) =>
      setPhraseForm((current) => ({ ...current, message: "", ...change })),
    handleSubmitOpenPhrase,
    handleSubmitStepUp,
    handleCancelStepUp: () => setStepUpPrompt(null),
  };
}

export type BackupSyncSignedDevicesConcern = ReturnType<typeof useBackupSyncSignedDevices>;
