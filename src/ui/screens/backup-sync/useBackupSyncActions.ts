import { useRef, useState } from "react";

import { getCurrentPhraseCopy, getRestorePhraseCopy } from "../../../i18n/current-phrase-copy";
import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
import { getPhraseChangeCopy } from "../../../i18n/phrase-change-copy";
import { getRestartCopy } from "../../../i18n/restart-copy";
import type { SyncProofErrorCode } from "../../../sync/sync-proof-error";
import {
  adoptBackupSyncRecoveryPhrase,
  clearUnauthorizedBackupSyncSession,
  confirmBackupSyncRecoveryPhrase,
  readBackupSyncSessionEpoch,
  restoreBackupSyncSnapshot,
  uploadBackupSyncSnapshot,
} from "../../../services/backup-sync-screen-service";
import {
  needsCurrentRecoveryPhrase,
  needsPhraseToJoin,
  resolveBackupSyncErrorMessage,
  withDeviceName,
} from "../../../services/backup-sync-view-service";
import { resolveSyncConsentPurpose } from "../../../services/data-sharing-consent-service";
import { buildGiveUpPrompt } from "../../../services/phrase-change-view-service";
import type { PhraseNews } from "../../../sync/sync-state-phrase-news";
import { formatRestoredStatus } from "../../../services/settings-view-service";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import { clearManagedPartnerInviteToken } from "../../../security/managed-partner-invite-token-buffer";
import { openConfirmation } from "../../confirm/open-confirmation";
import { PHRASE_KEY_CHALLENGE } from "../device-auth-gate";
import type { BackupSyncJoin, UnreadableJoin } from "./useBackupSyncJoin";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";
import type { SyncRecoveryKeyStepUp } from "../../../sync/sync-api-client";
import { describeSyncAccountTwoFactor } from "../../../sync/sync-account-session-service";

// Shown when an upload would replace the server's recovery-key package on a
// self-hosted account: the server wants the account password, plus a current
// TOTP code when 2FA is on. `errorCode` judges the previous attempt.
export type RecoveryKeyStepUpPrompt = {
  codeRequired: boolean;
  errorCode:
    | "invalid_current_password"
    | "totp_invalid_code"
    | "totp_replayed"
    | "rate_limited"
    // Managed recovery-phrase rotation only.
    | "totp_not_configured"
    | "sync_not_configured"
    | SyncProofErrorCode
    | "totp_fresh_code_required"
    | "rotation_unconfirmed"
    | "generic"
    | null;
  // Managed recovery-phrase rotation only: the phrase the request will carry,
  // shown to be written down before the submit is enabled.
  candidatePhrase?: string;
};

/**
 * Sync-actions concern: uploading the local snapshot ("sync now") and restoring
 * from the server. Upload guards a fresh-install overwrite behind a destructive
 * confirm; restore is device-auth gated with its own confirm. Either action, on
 * an `unauthorized` result, tears down the stale session through the shared core
 * and drops the pending partner-invite buffer. A refusal because the account's
 * phrase changed elsewhere, or because the backup was made with another one,
 * offers a field for that phrase, which runs with the question of `join`.
 */
export function useBackupSyncActions(
  core: BackupSyncSessionCore,
  join: BackupSyncJoin,
  noteReturnedKey: (hasReturnedKey: boolean | null | undefined) => void,
  notePhraseNews: (news: PhraseNews | null | undefined) => void,
) {
  const {
    errorState,
    language,
    reloadPartnerAccess,
    resetFeedbackMessages,
    saveSyncDraftIfNeeded,
    setAccountChangeRecoveryPhrase,
    setAccountStatusMessage,
    setErrorState,
    setGeneratedRecoveryPhrase,
    setPendingPartnerInviteToken,
    setState,
    state,
    storage,
    syncSecretStore,
    viewData,
  } = core;

  const [isRestoringSync, setIsRestoringSync] = useState(false);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [pendingStepUp, setPendingStepUp] = useState<{
    prompt: RecoveryKeyStepUpPrompt;
    // The loaded session the prompt was opened for. A reload, disconnect or
    // another account replaces `state` and so retires the prompt.
    forState: NonNullable<typeof state>;
    // Whether that same attempt already passed the upload-over-backup confirm.
    // The probe state it was given for: a retry that meets another one asks again.
    confirmedProbe: string | null;
  } | null>(null);
  const recoveryKeyStepUpPrompt =
    pendingStepUp && pendingStepUp.forState === state ? pendingStepUp.prompt : null;

  const [isAdoptingPhrase, setIsAdoptingPhrase] = useState(false);
  const adoptInFlightRef = useRef(false);
  // Belongs to the refusal it was given under, so a later one starts clean.
  const [currentPhraseError, setCurrentPhraseError] = useState<{
    forRefusal: typeof errorState;
    message: string;
  } | null>(null);
  const offersCurrentPhrase =
    state !== null && state.hasSyncSession && needsCurrentRecoveryPhrase(errorState?.code);
  const currentPhraseCopy =
    errorState?.code === "backup_from_other_phrase"
      ? getRestorePhraseCopy(language)
      : needsPhraseToJoin(errorState?.code)
        ? { ...getCurrentPhraseCopy(language), hint: join.copy.phraseHint }
        : getCurrentPhraseCopy(language);
  const currentPhraseErrorMessage =
    currentPhraseError && currentPhraseError.forRefusal === errorState
      ? currentPhraseError.message
      : "";
  const { isScreenOpen } = join;

  // Ends the session the server refused. True when another one was established
  // since the call: the refusal was the old one's, so the screen shows the new
  // one and no error.
  async function isRefusalSettledByNewSession(
    forState: NonNullable<typeof state>,
    sessionEpoch: number,
  ): Promise<boolean> {
    const cleared = await clearUnauthorizedBackupSyncSession(
      storage,
      syncSecretStore,
      forState,
      sessionEpoch,
      core.readCurrentTime(),
    );
    if (cleared.outcome === "superseded") {
      setErrorState(null);
      setState(cleared.state);
      await reloadPartnerAccess(cleared.state);
      return true;
    }
    if (cleared.outcome === "signed_out") {
      clearManagedPartnerInviteToken();
      setPendingPartnerInviteToken("");
      setState(cleared.state);
      await reloadPartnerAccess(cleared.state);
    }
    return false;
  }

  // The phrase lives in the field's own state and this call's argument. Only
  // success clears the refusal it stands under.
  async function handleSubmitCurrentPhrase(phrase: string): Promise<void> {
    if (!state || !offersCurrentPhrase || adoptInFlightRef.current) {
      return;
    }
    adoptInFlightRef.current = true;
    setIsAdoptingPhrase(true);
    try {
      if (errorState?.code === "recovery_phrase_needed") {
        await confirmPhrase(phrase);
      } else {
        await adoptPhrase(state, phrase);
      }
    } finally {
      adoptInFlightRef.current = false;
      setIsAdoptingPhrase(false);
    }
  }

  // The phrase of the key this device already holds: nothing is sent or replaced.
  async function confirmPhrase(phrase: string) {
    const { phraseAccepted, phraseWrong, phraseSuperseded } = viewData.account.stateRun;
    setCurrentPhraseError(null);
    const result = await confirmBackupSyncRecoveryPhrase(syncSecretStore, phrase).catch(
      () => "failed" as const,
    );
    if (result === "confirmed") {
      setErrorState(null);
      setAccountStatusMessage(phraseAccepted);
      return;
    }
    setCurrentPhraseError({
      forRefusal: errorState,
      message:
        result === "wrong_phrase"
          ? phraseWrong
          : result === "not_prepared"
            ? phraseSuperseded
            : currentPhraseCopy.errors.failed,
    });
  }

  async function adoptPhrase(forState: NonNullable<typeof state>, phrase: string) {
    const copy = currentPhraseCopy;
    const refuse = (message: string) =>
      setCurrentPhraseError({ forRefusal: errorState, message });
    setCurrentPhraseError(null);
    if (
      !(await core.ensureDataSharingConsent(
        resolveSyncConsentPurpose(forState.savedSyncPreferences.mode),
      ))
    ) {
      return;
    }

    const sessionEpoch = readBackupSyncSessionEpoch();
    let result: Awaited<ReturnType<typeof adoptBackupSyncRecoveryPhrase>> | UnreadableJoin;
    try {
      result = await join.run((options) =>
        adoptBackupSyncRecoveryPhrase(
          storage,
          syncSecretStore,
          forState,
          phrase,
          isScreenOpen,
          {
            confirmAccountKeyReplacement: async () => {
              if (
                !(await openConfirmation(
                  copy.replaceKeyPrompt,
                  copy.replaceKeyAccept,
                  viewData.common.cancelAction,
                ))
              ) {
                return false;
              }
              const challenge = await requestSensitiveActionChallenge(
                copy.replaceKeyDeviceAuthPrompt,
                PHRASE_KEY_CHALLENGE,
              );
              if (!challenge.ok && challenge.reason !== "cancelled") {
                refuse(
                  resolveBackupSyncErrorMessage(
                    challenge.reason === "unavailable"
                      ? "deviceAuthUnavailable"
                      : "deviceAuthFailed",
                    viewData.account,
                  ),
                );
              }
              return challenge.ok;
            },
          },
          options,
        ),
      );
    } catch {
      refuse(copy.errors.failed);
      return;
    }

    if (result.ok && result.joinedAccount && result.state) {
      await join.showJoined(result.state, result.joinedAccount);
      return;
    }
    if (!result.ok && result.state) {
      // The join stopped with this device's keys, and maybe its diary, replaced.
      await join.showUnfinished(result.state, result);
      return;
    }
    if (result.ok) {
      setErrorState(null);
      // Any phrase or card still on screen belongs to the replaced package; a
      // new state object retires the cards opened for the old one.
      setGeneratedRecoveryPhrase("");
      setAccountChangeRecoveryPhrase("none");
      // A new object retires the prompts that were opened for the replaced package.
      setState((current) => (current ? { ...current } : current));
      setAccountStatusMessage(copy.acceptedStatus);
      return;
    }
    switch (result.errorCode) {
      // The confirm already said why, or was dismissed.
      case "account_key_replacement_declined":
        return;
      case "recovery_phrase_required":
      case "invalid_recovery_phrase":
        refuse(copy.errors.wrongPhrase);
        return;
      case "sign_in_superseded":
      case "sync_not_prepared":
        refuse(copy.errors.superseded);
        return;
      case "backup_key_mismatch":
        refuse(`${copy.errors.backupNotOpened} ${copy.errors.useAnyway}`);
        return;
      case "invalid_payload":
        refuse(`${copy.errors.backupUnreadable} ${copy.errors.useAnyway}`);
        return;
      case "backup_changed_meanwhile":
        refuse(copy.errors.backupChanged);
        return;
      case "connection_replaced":
        if (await core.reloadStoredState()) {
          setErrorState(null);
          return;
        }
        refuse(copy.errors.superseded);
        return;
      case "unauthorized":
        if (!(await isRefusalSettledByNewSession(forState, sessionEpoch))) {
          // A device that is not in the list yet loses its sign-in when the list changes.
          const code = needsPhraseToJoin(errorState?.code)
            ? "signed_out_before_join"
            : result.errorCode;
          setErrorState({ code, scope: "sync" });
        }
        return;
      case "generic":
        refuse(copy.errors.failed);
        return;
      default: {
        const template = resolveBackupSyncErrorMessage(
          result.errorCode,
          viewData.account,
          forState.managedPremiumAccess.planStatus,
        );
        const message =
          "deviceName" in result && result.deviceName !== undefined
            ? withDeviceName(template, result.deviceName)
            : template;
        refuse(
          result.retryAfterSeconds === undefined
            ? message
            : `${message} ${viewData.account.errors.retryInSeconds.replace("%s", String(result.retryAfterSeconds))}`,
        );
      }
    }
  }

  async function handleSyncNow() {
    setPendingStepUp(null);
    await runUpload();
  }

  // The password and code live only in the prompt's own field state and this
  // call's arguments; they are never stored, logged or put in route params.
  async function handleSubmitRecoveryKeyStepUp(stepUp: SyncRecoveryKeyStepUp) {
    if (!recoveryKeyStepUpPrompt) {
      return;
    }
    await runUpload(stepUp);
  }

  function handleCancelRecoveryKeyStepUp() {
    setPendingStepUp(null);
  }

  async function runUpload(stepUp?: SyncRecoveryKeyStepUp) {
    if (!state) {
      return;
    }

    resetFeedbackMessages();
    setIsSyncingNow(true);

    const syncReadyState = await saveSyncDraftIfNeeded("sync");
    if (!syncReadyState) {
      setIsSyncingNow(false);
      return;
    }
    // Asked after the draft is saved, so the consent names the destination
    // the request goes to.
    if (
      !(await core.ensureDataSharingConsent(
        resolveSyncConsentPurpose(syncReadyState.syncPreferences.mode),
      ))
    ) {
      setIsSyncingNow(false);
      return;
    }

    // A step-up retry skips the confirm only when it continues the attempt
    // that passed it, on the same loaded session.
    let confirmedProbe: string | null =
      stepUp !== undefined &&
      pendingStepUp !== null &&
      pendingStepUp.forState === syncReadyState
        ? pendingStepUp.confirmedProbe
        : null;
    const sessionEpoch = readBackupSyncSessionEpoch();
    const result = await uploadBackupSyncSnapshot(
      storage,
      syncSecretStore,
      syncReadyState,
      // The upload's generation orders backups across devices: the time of
      // this tap, never the screen's mount-time clock.
      core.readCurrentTime(),
      {
        // Destructive gate: fresh install about to overwrite an existing
        // server backup. Dialog dismissal resolves false = do NOT upload.
        confirmUploadOverExistingBackup: async (probe, reason) => {
          const probeKey = probe ?? "";
          if (confirmedProbe === probeKey) {
            return true;
          }
          const { stateRun, uploadOverBackupPrompt, uploadOverBackupAccept } = viewData.account;
          const accepted = await openConfirmation(
            ...(reason === "earlier_phrase"
              ? ([stateRun.earlierPhrasePrompt, stateRun.earlierPhraseAccept] as const)
              : ([
                  reason === "other_phone"
                    ? stateRun.otherPhonePrompt
                    : reason === "lost_diary"
                      ? getRestartCopy(language).lostDiaryPrompt
                      : uploadOverBackupPrompt,
                  uploadOverBackupAccept,
                ] as const)),
            viewData.common.cancelAction,
          );
          confirmedProbe = accepted ? probeKey : null;
          return accepted;
        },
        // A dismissal gives nothing up, and nothing is uploaded.
        confirmGivingUpPhraseChange: async (change) => {
          const phrase = getPhraseChangeCopy(language);
          return openConfirmation(
            buildGiveUpPrompt(change, {
              phrase,
              names: getJoinAccountCopy(language),
              restart: getRestartCopy(language),
            }),
            phrase.giveUp.accept,
            viewData.common.cancelAction,
          );
        },
      },
      stepUp,
      isScreenOpen,
    );
    if (!result.ok) {
      if (result.errorCode === "upload_over_backup_declined") {
        // Owner declined the overwrite — not an error, just stop quietly like
        // every other declined confirmation.
        setPendingStepUp(null);
        setIsSyncingNow(false);
        return;
      }
      const prompt = await resolveRecoveryKeyStepUpPrompt(
        result.errorCode,
        stepUp,
        syncReadyState,
      );
      if (prompt) {
        setPendingStepUp({ prompt, forState: syncReadyState, confirmedProbe });
        setIsSyncingNow(false);
        return;
      }
      setPendingStepUp(null);
      if (result.errorCode === "connection_replaced" && (await core.reloadStoredState())) {
        setIsSyncingNow(false);
        return;
      }
      if (
        result.errorCode === "unauthorized" &&
        (await isRefusalSettledByNewSession(syncReadyState, sessionEpoch))
      ) {
        setIsSyncingNow(false);
        return;
      }
      setErrorState({
        code: result.errorCode,
        scope: "sync",
        retryAfterSeconds: result.retryAfterSeconds,
        deviceName: result.deviceName,
      });
      setIsSyncingNow(false);
      return;
    }

    setPendingStepUp(null);
    setErrorState(null);
    setState(result.state);
    join.settleOtherBackup();
    noteReturnedKey(result.hasReturnedPackage);
    notePhraseNews(result.phraseNews);
    await reloadPartnerAccess(result.state);
    setAccountStatusMessage(viewData.account.status.uploaded);
    setIsSyncingNow(false);
  }

  async function resolveRecoveryKeyStepUpPrompt(
    errorCode: string,
    stepUp: SyncRecoveryKeyStepUp | undefined,
    syncReadyState: NonNullable<typeof state>,
  ): Promise<RecoveryKeyStepUpPrompt | null> {
    // The server checks the password first, so after a wrong one the code
    // field stays exactly as it was.
    const codeFieldShown = stepUp?.code !== undefined;
    switch (errorCode) {
      case "recovery_key_step_up_required": {
        const twoFactor = await describeSyncAccountTwoFactor(
          syncSecretStore,
          syncReadyState.savedSyncPreferences,
        );
        return {
          // Unknown status shows the field; an empty code is not sent.
          codeRequired: twoFactor?.twoFactorEnabled ?? true,
          errorCode: null,
        };
      }
      case "recovery_key_code_required":
        return { codeRequired: true, errorCode: null };
      case "invalid_current_password":
        return { codeRequired: codeFieldShown, errorCode };
      case "totp_invalid_code":
      case "totp_replayed":
        return { codeRequired: true, errorCode };
      case "recovery_key_step_up_rate_limited":
        return { codeRequired: codeFieldShown, errorCode: "rate_limited" };
      default:
        return null;
    }
  }

  async function handleRestoreSync() {
    if (!state) {
      return;
    }

    resetFeedbackMessages();

    const challengeResult = await requestSensitiveActionChallenge(
      viewData.account.restoreDeviceAuthPrompt,
    );
    if (!challengeResult.ok) {
      if (challengeResult.reason === "unavailable") {
        setErrorState({
          code: "deviceAuthUnavailableRestore",
          scope: "sync",
        });
      } else if (challengeResult.reason === "failed") {
        setErrorState({
          code: "deviceAuthFailed",
          scope: "sync",
        });
      }
      return;
    }

    const confirmed = await openConfirmation(
      viewData.account.restorePrompt,
      viewData.account.restoreAccept,
      viewData.common.cancelAction,
    );
    if (!confirmed) {
      return;
    }

    setIsRestoringSync(true);
    const sessionEpoch = readBackupSyncSessionEpoch();
    let result: Awaited<ReturnType<typeof restoreBackupSyncSnapshot>>;
    try {
      result = await restoreBackupSyncSnapshot(
        storage,
        syncSecretStore,
        state,
        core.readCurrentTime(),
        {
          // Rollback gate: the server's blob may be older than what this device
          // last synced. Dialog dismissal resolves false = do NOT restore.
          confirmRestoreOlderBackup: () =>
            openConfirmation(
              viewData.account.restoreOlderBackupPrompt,
              viewData.account.restoreOlderBackupAccept,
              viewData.common.cancelAction,
            ),
        },
        isScreenOpen,
      );
    } catch {
      // A throw must not leave the screen busy.
      setErrorState({ code: "restore_failed", scope: "sync" });
      setIsRestoringSync(false);
      return;
    }
    if (!result.ok) {
      if (result.errorCode === "restore_older_backup_declined") {
        setIsRestoringSync(false);
        return;
      }
      if (result.errorCode === "connection_replaced" && (await core.reloadStoredState())) {
        setIsRestoringSync(false);
        return;
      }
      if (
        result.errorCode === "unauthorized" &&
        (await isRefusalSettledByNewSession(state, sessionEpoch))
      ) {
        setIsRestoringSync(false);
        return;
      }
      setErrorState({
        // The phrase refusals that are not about a join belong to an upload. A
        // server can send one here too, and its message and field would lead to an
        // upload over the backup that was to be restored.
        code:
          result.errorCode !== "backup_from_other_phrase" &&
          !needsPhraseToJoin(result.errorCode) &&
          needsCurrentRecoveryPhrase(result.errorCode)
            ? "restore_failed"
            : result.errorCode,
        scope: "sync",
        retryAfterSeconds: result.retryAfterSeconds,
        deviceName: result.deviceName,
      });
      setIsRestoringSync(false);
      return;
    }

    setErrorState(null);
    setState(result.state);
    join.settleOtherBackup();
    noteReturnedKey(result.hasReturnedPackage);
    notePhraseNews(result.phraseNews);
    await reloadPartnerAccess(result.state);
    setAccountStatusMessage(
      formatRestoredStatus(viewData.account.status, result.entriesLeftOut),
      result.entriesLeftOut > 0 ? "info" : "success",
    );
    setIsRestoringSync(false);
  }

  return {
    isRestoringSync,
    isSyncingNow,
    handleSyncNow,
    handleRestoreSync,
    recoveryKeyStepUpPrompt,
    handleSubmitRecoveryKeyStepUp,
    handleCancelRecoveryKeyStepUp,
    offersCurrentPhrase,
    currentPhraseCopy,
    currentPhraseErrorMessage,
    isAdoptingPhrase,
    handleSubmitCurrentPhrase,
  };
}
