import { useRef, useState } from "react";

import { selectAccountChangeRecoveryCopy } from "../../../i18n/account-change-recovery-copy";
import { getCurrentPhraseCopy } from "../../../i18n/current-phrase-copy";
import {
  resolveBackupSyncConnectedStatusMessage,
} from "../../../services/backup-sync-view-service";
import {
  completeBackupSyncRecoveryTOTPChallenge,
  completeBackupSyncTOTPChallenge,
  connectBackupSyncAccount,
  disconnectBackupSyncAccount,
  recoverBackupSyncAccess,
} from "../../../services/backup-sync-screen-service";
import {
  resolveSyncConsentPurpose,
  withdrawDataSharingConsent,
} from "../../../services/data-sharing-consent-service";
import { resolveSyncModeConsentPurposes } from "../../../sync/sync-contract";
import type { KeyReplacementReason } from "../../../sync/sync-client-service";
import type { SyncSecretsStart } from "../../../sync/sync-secrets-start";
import type { JoinedAccount } from "../../../sync/sync-state-join-run";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import { clearManagedPartnerInviteToken } from "../../../security/managed-partner-invite-token-buffer";
import { openConfirmation } from "../../confirm/open-confirmation";
import { PHRASE_KEY_CHALLENGE } from "../device-auth-gate";
import type { BackupSyncJoin } from "./useBackupSyncJoin";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

/**
 * Account-connection concern: register/login against the sync account (incl. the
 * short-lived TOTP challenge handoff), recovery-phrase re-auth on a new device,
 * and device-auth-gated disconnect. Draft is flushed through the shared core
 * before each network step, and disconnect clears the pending partner-invite
 * buffer so it cannot be redeemed under a different account after re-login.
 * Both recoveries run with the question of `join`.
 */
export function useBackupSyncAccountConnection(
  core: BackupSyncSessionCore,
  join: BackupSyncJoin,
) {
  const {
    readCurrentTime,
    ensureDataSharingConsent,
    language,
    reloadPartnerAccess,
    resetFeedbackMessages,
    saveSyncDraftIfNeeded,
    setAccountStatusMessage,
    setErrorState,
    setPendingPartnerInviteToken,
    setRecoveryPhraseInputValue,
    setState,
    state,
    storage,
    syncSecretStore,
    viewData,
  } = core;

  const [accountLoginValue, setAccountLoginValue] = useState("");
  // The server and login of a register whose answer was lost. A second try is
  // refused there because the first one made the account.
  const unconfirmedRegistrationRef = useRef<string | null>(null);
  const [accountPasswordValue, setAccountPasswordValue] = useState("");
  const [isAuthenticatingSync, setIsAuthenticatingSync] = useState(false);
  const [isRecoveringSync, setIsRecoveringSync] = useState(false);
  // The revoke call can run up to its timeout; the busy flag lets the screen
  // disable the other sync actions so an upload cannot rewrite `connected`
  // after the local clear, and the ref refuses a second tap before it renders.
  const [isDisconnectingSync, setIsDisconnectingSync] = useState(false);
  const disconnectInFlightRef = useRef(false);
  // Pending TOTP challenge from login. Lives in memory only — the challenge id
  // is single-use and short-lived (~5 min); persisting it would defeat the
  // purpose of the second factor. `purpose` says which flow the code resumes:
  // a connect, or a self-hosted phrase recovery (the phrase stays in its field).
  const [pendingTOTPChallenge, setPendingTOTPChallenge] = useState<{
    purpose: "connect" | "recover";
    challengeID: string;
    challengeExpiresAt: string;
    preferences: import("../../../sync/sync-contract").SyncPreferencesRecord;
    start: SyncSecretsStart;
  } | null>(null);
  const [totpChallengeCode, setTotpChallengeCode] = useState("");

  const accountKeyReplacementGuard = {
    confirmAccountKeyReplacement: (reason: KeyReplacementReason) => {
      if (reason === "same_account") {
        const copy = getCurrentPhraseCopy(language);
        return core.confirmSyncKeyRemoval(
          {
            message: copy.replaceKeyPrompt,
            accept: copy.replaceKeyAccept,
            deviceAuthPrompt: copy.replaceKeyDeviceAuthPrompt,
          },
          "account",
          PHRASE_KEY_CHALLENGE,
        );
      }
      return core.confirmSyncKeyRemoval(
        {
          message: viewData.account.accountChangePrompt,
          accept: viewData.account.accountChangeAccept,
          deviceAuthPrompt: viewData.account.accountChangeDeviceAuthPrompt,
        },
        "account",
      );
    },
  };

  // A refused late answer leaves the screen showing the earlier key or sign-in.
  // True when the device turns out to be signed in: nothing is left to ask, and
  // the typed password and phrase go as after any sign-in.
  async function isSettledByNewerSignIn(errorCode: string): Promise<boolean> {
    if (
      errorCode !== "sign_in_superseded" ||
      (await core.reloadStoredState())?.hasSyncSession !== true
    ) {
      return false;
    }
    setAccountPasswordValue("");
    setRecoveryPhraseInputValue("");
    return true;
  }

  async function handleConnectSync(mode: "register" | "login") {
    if (!state) {
      return;
    }

    resetFeedbackMessages();
    setIsAuthenticatingSync(true);

    const syncReadyState = await saveSyncDraftIfNeeded("account");
    if (!syncReadyState) {
      setIsAuthenticatingSync(false);
      return;
    }
    // Asked after the draft is saved, so the consent names the destination
    // the request goes to.
    if (
      !(await ensureDataSharingConsent(
        resolveSyncConsentPurpose(syncReadyState.syncPreferences.mode),
      ))
    ) {
      setIsAuthenticatingSync(false);
      return;
    }

    const result = await connectBackupSyncAccount(
      storage,
      syncSecretStore,
      syncReadyState,
      {
        login: accountLoginValue,
        password: accountPasswordValue,
      },
      mode,
      readCurrentTime(),
      accountKeyReplacementGuard,
    );
    if (!result.ok) {
      // The confirm already reported a failed or unavailable device check.
      if (result.errorCode === "account_key_replacement_declined") {
        setIsAuthenticatingSync(false);
        return;
      }
      if (result.recoveryCode) {
        core.setGeneratedRecoveryCode(result.recoveryCode);
        core.setGeneratedAccountLogin(result.accountLogin ?? "");
      }
      if (await isSettledByNewerSignIn(result.errorCode)) {
        setIsAuthenticatingSync(false);
        return;
      }
      const { mode: serverMode, endpointInput } = syncReadyState.syncPreferences;
      const target = JSON.stringify([
        serverMode,
        endpointInput.trim(),
        accountLoginValue.trim(),
      ]);
      if (result.errorCode === "registration_unconfirmed") {
        unconfirmedRegistrationRef.current = target;
      } else if (mode === "login" && result.errorCode === "invalid_credentials") {
        // The account is not theirs, so the next refusal speaks for itself.
        unconfirmedRegistrationRef.current = null;
      }
      // A server at its account limit answers the second try with a code that
      // reads as generic.
      const refusedByFirstTry =
        mode === "register" &&
        !result.recoveryCode &&
        unconfirmedRegistrationRef.current === target &&
        (result.errorCode === "registration_failed" || result.errorCode === "generic");
      setErrorState({
        code: refusedByFirstTry ? "registration_unconfirmed" : result.errorCode,
        scope: "account",
        retryAfterSeconds: result.retryAfterSeconds,
      });
      setIsAuthenticatingSync(false);
      return;
    }
    unconfirmedRegistrationRef.current = null;

    if ("totpChallengeRequired" in result) {
      // Keep the password we just verified out of state but DO remember the
      // challenge handoff so the user can type the 6-digit code on the next
      // screen. The challenge id is single-use and short-lived; if the user
      // cancels we drop it without persisting anywhere.
      setPendingTOTPChallenge({
        purpose: "connect",
        challengeID: result.challengeID,
        challengeExpiresAt: result.challengeExpiresAt,
        preferences: result.preferences,
        start: result.start,
      });
      setAccountPasswordValue("");
      setErrorState(null);
      setIsAuthenticatingSync(false);
      return;
    }

    setErrorState(null);
    setState(result.state);
    if (result.recoveryCode) {
      core.setGeneratedRecoveryCode(result.recoveryCode);
      core.setGeneratedAccountLogin(result.accountLogin ?? "");
    }
    await reloadPartnerAccess(result.state);
    setAccountPasswordValue("");
    announceConnected(result.state, result.accountKeyReset === true);
    setIsAuthenticatingSync(false);
  }

  // A sign-in that replaced the sync key offers the gated reveal of the new
  // phrase instead of the plain connected status.
  function announceConnected(
    connectedState: NonNullable<typeof state>,
    accountKeyReset: boolean,
  ) {
    if (accountKeyReset) {
      core.setAccountChangeRecoveryPhrase("reveal");
      setAccountStatusMessage(selectAccountChangeRecoveryCopy(language).connectedStatus);
      return;
    }
    setAccountStatusMessage(
      resolveBackupSyncConnectedStatusMessage(connectedState, viewData.account),
    );
  }

  async function handleSubmitTOTPChallenge() {
    if (!state || !pendingTOTPChallenge) {
      return;
    }

    if (pendingTOTPChallenge.purpose === "recover") {
      await submitRecoveryTOTPChallenge(state, pendingTOTPChallenge);
      return;
    }

    resetFeedbackMessages();
    setIsAuthenticatingSync(true);

    const result = await completeBackupSyncTOTPChallenge(
      storage,
      syncSecretStore,
      state,
      pendingTOTPChallenge.preferences,
      {
        challengeID: pendingTOTPChallenge.challengeID,
        code: totpChallengeCode,
        start: pendingTOTPChallenge.start,
      },
      readCurrentTime(),
      accountKeyReplacementGuard,
    );
    if (!result.ok) {
      // The spent challenge cannot be resumed; the owner signs in again.
      if (
        result.errorCode === "account_key_replacement_declined" ||
        (await isSettledByNewerSignIn(result.errorCode))
      ) {
        setPendingTOTPChallenge(null);
        setTotpChallengeCode("");
        setIsAuthenticatingSync(false);
        return;
      }
      setErrorState({
        code: result.errorCode,
        scope: "account",
        retryAfterSeconds: result.retryAfterSeconds,
      });
      // An expired or replayed challenge, or one the accepted code spent before
      // the finalisation failed, sends the user back to the login form; a
      // refused code, a rate limit or a network error is retried in place.
      if (
        result.errorCode === "totp_challenge_invalid" ||
        ("challengeSpent" in result && result.challengeSpent)
      ) {
        setPendingTOTPChallenge(null);
        setTotpChallengeCode("");
      }
      setIsAuthenticatingSync(false);
      return;
    }

    setErrorState(null);
    setState(result.state);
    setPendingTOTPChallenge(null);
    setTotpChallengeCode("");
    await reloadPartnerAccess(result.state);
    announceConnected(result.state, result.accountKeyReset === true);
    setIsAuthenticatingSync(false);
  }

  async function submitRecoveryTOTPChallenge(
    currentState: NonNullable<typeof state>,
    challenge: NonNullable<typeof pendingTOTPChallenge>,
  ) {
    resetFeedbackMessages();
    setIsRecoveringSync(true);

    const result = await join.run((options) =>
      completeBackupSyncRecoveryTOTPChallenge(
        storage,
        syncSecretStore,
        currentState,
        challenge.preferences,
        {
          challengeID: challenge.challengeID,
          code: totpChallengeCode,
          recoveryPhrase: core.recoveryPhraseInputValue,
          start: challenge.start,
        },
        readCurrentTime(),
        accountKeyReplacementGuard,
        options,
      ),
    );
    if (!result.ok) {
      if (result.state) {
        await showSignedInAllTheSame(result.state, result);
        return;
      }
      if ("isConfirmed" in result) {
        dropWhatWasTyped();
      }
      // The spent challenge cannot be resumed; the phrase stays in its field.
      if (
        result.errorCode === "account_key_replacement_declined" ||
        (await isSettledByNewerSignIn(result.errorCode))
      ) {
        setPendingTOTPChallenge(null);
        setTotpChallengeCode("");
        setIsRecoveringSync(false);
        return;
      }
      setErrorState({
        code: result.errorCode,
        scope: "account",
        retryAfterSeconds: result.retryAfterSeconds,
        deviceName: result.deviceName,
      });
      // An expired or replayed challenge, or one the accepted code spent before
      // the recovery failed, sends the user back to the form; a refused code
      // is retried in place.
      if (
        result.errorCode === "totp_challenge_invalid" ||
        ("challengeSpent" in result && result.challengeSpent)
      ) {
        setPendingTOTPChallenge(null);
        setTotpChallengeCode("");
      }
      setIsRecoveringSync(false);
      return;
    }

    setPendingTOTPChallenge(null);
    setTotpChallengeCode("");
    await showRecovered(result);
  }

  async function showRecovered({
    state: recovered,
    joinedAccount,
  }: {
    state: NonNullable<typeof state>;
    joinedAccount?: JoinedAccount;
  }) {
    if (joinedAccount) {
      await join.showJoined(recovered, joinedAccount);
    } else {
      setErrorState(null);
      setState(recovered);
      await reloadPartnerAccess(recovered);
      setAccountStatusMessage(viewData.account.status.recovered);
    }
    setAccountPasswordValue("");
    setRecoveryPhraseInputValue("");
    setIsRecoveringSync(false);
  }

  // The join stopped after the sign-in was stored, and can have replaced the diary. The
  // error offers a field of its own for the phrase, so nothing typed here is needed.
  async function showSignedInAllTheSame(
    signedIn: NonNullable<typeof state>,
    failure: Parameters<BackupSyncJoin["showUnfinished"]>[1],
  ) {
    dropWhatWasTyped();
    await join.showUnfinished(signedIn, failure);
    setIsRecoveringSync(false);
  }

  function dropWhatWasTyped() {
    setPendingTOTPChallenge(null);
    setTotpChallengeCode("");
    setAccountPasswordValue("");
    setRecoveryPhraseInputValue("");
  }

  function handleCancelTOTPChallenge() {
    setPendingTOTPChallenge(null);
    setTotpChallengeCode("");
    setErrorState(null);
  }

  async function handleRecoverSync() {
    if (!state) {
      return;
    }

    resetFeedbackMessages();
    setIsRecoveringSync(true);

    const syncReadyState = await saveSyncDraftIfNeeded("account");
    if (!syncReadyState) {
      setIsRecoveringSync(false);
      return;
    }
    // Asked after the draft is saved, so the consent names the destination
    // the request goes to.
    if (
      !(await ensureDataSharingConsent(
        resolveSyncConsentPurpose(syncReadyState.syncPreferences.mode),
      ))
    ) {
      setIsRecoveringSync(false);
      return;
    }

    const result = await join.run((options) =>
      recoverBackupSyncAccess(
        storage,
        syncSecretStore,
        syncReadyState,
        {
          login: accountLoginValue,
          password: accountPasswordValue,
        },
        core.recoveryPhraseInputValue,
        readCurrentTime(),
        accountKeyReplacementGuard,
        options,
      ),
    );
    if (!result.ok) {
      if (result.state) {
        await showSignedInAllTheSame(result.state, result);
        return;
      }
      if ("isConfirmed" in result) {
        dropWhatWasTyped();
      }
      // The confirm already reported a failed or unavailable device check.
      if (
        result.errorCode === "account_key_replacement_declined" ||
        (await isSettledByNewerSignIn(result.errorCode))
      ) {
        setIsRecoveringSync(false);
        return;
      }
      setErrorState({
        code: result.errorCode,
        scope: "account",
        retryAfterSeconds: result.retryAfterSeconds,
        deviceName: result.deviceName,
      });
      setIsRecoveringSync(false);
      return;
    }

    if ("totpChallengeRequired" in result) {
      // The verified password leaves state; the phrase stays in its field
      // until the code completes the recovery.
      setPendingTOTPChallenge({
        purpose: "recover",
        challengeID: result.challengeID,
        challengeExpiresAt: result.challengeExpiresAt,
        preferences: syncReadyState.savedSyncPreferences,
        start: result.start,
      });
      setAccountPasswordValue("");
      setErrorState(null);
      setIsRecoveringSync(false);
      return;
    }

    await showRecovered(result);
  }

  async function handleDisconnectSync() {
    if (!state || disconnectInFlightRef.current) {
      return;
    }

    disconnectInFlightRef.current = true;
    try {
      await runDisconnect(state);
    } finally {
      disconnectInFlightRef.current = false;
      setIsDisconnectingSync(false);
    }
  }

  async function runDisconnect(currentState: NonNullable<typeof state>) {
    resetFeedbackMessages();
    const challengeResult = await requestSensitiveActionChallenge(
      viewData.account.disconnectDeviceAuthPrompt,
    );
    if (!challengeResult.ok) {
      if (challengeResult.reason === "unavailable") {
        setErrorState({
          code: "deviceAuthUnavailableDisconnect",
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
      currentState.syncPreferences.mode === "managed"
        ? viewData.account.disconnectPromptManaged
        : viewData.account.disconnectPrompt,
      viewData.account.disconnectLabel,
      viewData.common.cancelAction,
    );
    if (!confirmed) {
      return;
    }

    setIsDisconnectingSync(true);
    let result: Awaited<ReturnType<typeof disconnectBackupSyncAccount>>;
    try {
      result = await disconnectBackupSyncAccount(
        storage,
        syncSecretStore,
        currentState,
        core.readCurrentTime(),
      );
    } catch {
      // The local sign-out could not finish and the session is kept.
      setErrorState({ code: "generic", scope: "sync" });
      return;
    }
    if (result.superseded) {
      // A sign-in during the disconnect stands: its invite, consent and
      // session are its own, so none of them is cleared here.
      setErrorState(null);
      setState(result.state);
      await reloadPartnerAccess(result.state);
      return;
    }
    // Drop any pending partner invite captured for the prior session so it
    // can't be redeemed under a different managed account after re-login.
    clearManagedPartnerInviteToken();
    setPendingPartnerInviteToken("");
    // Disconnecting withdraws the consent, so a later connect asks again. A
    // failed clear leaves the disconnect itself in place.
    await withdrawDataSharingConsent(
      storage,
      resolveSyncModeConsentPurposes(currentState.savedSyncPreferences.mode),
    ).catch(() => undefined);
    setErrorState(null);
    setState(result.state);
    await reloadPartnerAccess(result.state);
    if (result.remoteSignOut === "confirmed") {
      setAccountStatusMessage(viewData.account.status.disconnected);
    } else {
      setAccountStatusMessage(viewData.account.status.disconnectedRemoteUnconfirmed, "info");
    }
  }

  return {
    accountLoginValue,
    setAccountLoginValue,
    accountPasswordValue,
    setAccountPasswordValue,
    isAuthenticatingSync,
    isRecoveringSync,
    isDisconnectingSync,
    pendingTOTPChallenge,
    totpChallengeCode,
    setTotpChallengeCode,
    handleConnectSync,
    handleSubmitTOTPChallenge,
    handleCancelTOTPChallenge,
    handleRecoverSync,
    handleDisconnectSync,
  };
}
