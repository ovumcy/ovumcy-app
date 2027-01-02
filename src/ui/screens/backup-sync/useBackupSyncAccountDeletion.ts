import { useRef, useState } from "react";

import {
  buildAccountDeletionViewModel,
  deleteOvumcyAccount,
  finishLocalAccountDeletion,
  isDeleteOutcomeUnknown,
  type DeleteOvumcyAccountResult,
} from "../../../sync/account-deletion-service";
import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
import {
  isGuestPartnerAccount,
  resolveBackupSyncErrorPresentation,
} from "../../../services/backup-sync-view-service";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import { clearManagedPartnerInviteToken } from "../../../security/managed-partner-invite-token-buffer";
import { wipeMarkStore } from "../../../sync/app-wipe-scope-secret-stores";
import { describeSyncAccountTwoFactor } from "../../../sync/sync-account-session-service";
import { holdsSessionFor } from "../../../sync/sync-session-token";
import type { SyncRecoveryKeyStepUp } from "../../../sync/sync-api-client";
import { openConfirmation, openNotice } from "../../confirm/open-confirmation";
import type { RecoveryKeyStepUpPrompt } from "./useBackupSyncActions";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";
import { useScreenSignal } from "./useScreenSignal";

/**
 * handleDeleteAccount drives the irreversible "Delete account" flow:
 * device-auth challenge -> standard destructive confirm -> (only when the
 * subscription is store/paid-backed, i.e. active, canceling, or a store
 * intro-offer trial — the server-granted signup trial never triggers this,
 * see `buildAccountDeletionViewModel`) a SECOND,
 * distinctly-worded confirm that must be read and accepted separately,
 * warning that deleting the account does not cancel an active Ovumcy Cloud
 * subscription. The copy stays store-neutral. A dismissal at any step is the safe
 * answer and aborts with nothing changed, matching the confirm-dialog
 * invariant used everywhere else in this screen. A connected self-hosted or
 * managed password account then gets the step-up card: the server re-confirms
 * the password (+ TOTP code with two-factor on) before it erases anything. The
 * actual network call +
 * secrets/local-data teardown is delegated to `deleteOvumcyAccount`, which
 * aborts before touching local state if the server delete fails.
 */
/** Codes that the screen tells as "nothing was changed", which a sent deletion cannot say. */
const UNTOLD_OUTCOME_CODES: ReadonlySet<string> = new Set([
  "server_busy",
  "invalid_response",
  "generic",
]);

export function useBackupSyncAccountDeletion(core: BackupSyncSessionCore) {
  const {
    certPinStore,
    deviceKeyStore,
    language,
    readCurrentTime,
    entitlementTokenStore,
    partnerShareSecretStore,
    resetFeedbackMessages,
    router,
    setErrorState,
    setPendingPartnerInviteToken,
    state,
    storage,
    syncProfilePreferences,
    syncSecretStore,
    viewData,
  } = core;

  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const readScreenSignal = useScreenSignal();
  const deletionInFlightRef = useRef(false);
  // The loaded state whose server account is erased but whose local teardown
  // failed: its retry skips the dead-token DELETE and the password card. Any
  // other state (a reload, another account) takes the full server-first flow.
  const serverDeletedForStateRef = useRef<typeof state>(null);
  // The loaded state whose DELETE was sent and got no settling answer: the
  // server may have erased the account, so a later `unauthorized` on it asks
  // to delete this device's data instead of reading as a dead session.
  const deleteOutcomeUnknownForStateRef = useRef<typeof state>(null);
  const [pendingStepUp, setPendingStepUp] = useState<{
    prompt: RecoveryKeyStepUpPrompt;
    // A reload, disconnect or another account replaces `state` and so
    // retires the prompt together with the confirms it continues.
    forState: NonNullable<typeof state>;
  } | null>(null);
  const accountDeletionStepUpPrompt =
    pendingStepUp && pendingStepUp.forState === state ? pendingStepUp.prompt : null;
  // Names the server the card speaks for; the prompt's own state decides it.
  const accountDeletionStepUpMode =
    accountDeletionStepUpPrompt && pendingStepUp
      ? pendingStepUp.forState.savedSyncPreferences.mode
      : null;

  async function handleDeleteAccount() {
    if (!state) {
      return;
    }

    resetFeedbackMessages();
    setPendingStepUp(null);
    const challengeResult = await requestSensitiveActionChallenge(
      viewData.account.deleteAccountDeviceAuthPrompt,
    );
    if (!challengeResult.ok) {
      if (challengeResult.reason === "unavailable") {
        setErrorState({
          code: "deviceAuthUnavailableDeleteAccount",
          scope: "delete_account",
        });
      } else if (challengeResult.reason === "failed") {
        setErrorState({
          code: "deviceAuthFailed",
          scope: "delete_account",
        });
      }
      return;
    }

    const confirmed = await openConfirmation(
      viewData.account.deleteAccountPrompt,
      viewData.account.deleteAccountAccept,
      viewData.common.cancelAction,
    );
    if (!confirmed) {
      return;
    }

    const deletionViewModel = buildAccountDeletionViewModel({
      hasConnectedSession: state.hasSyncSession,
      preferences: state.savedSyncPreferences,
      activeSubscription: state.managedPremiumAccess.activeSubscription,
      planStatus: state.managedPremiumAccess.planStatus,
      now: readCurrentTime(),
    });

    if (
      !deletionViewModel.requiresSubscriptionWarning &&
      deletionViewModel.billingStatusUnknown
    ) {
      // Billing could not be confirmed: never treated as "no subscription".
      const acknowledgedUnknownBilling = await openConfirmation(
        `${viewData.account.deleteAccountBillingUnknownWarningTitle}\n\n${viewData.account.deleteAccountBillingUnknownWarningMessage}`,
        viewData.account.deleteAccountSubscriptionWarningAccept,
        viewData.common.cancelAction,
      );
      if (!acknowledgedUnknownBilling) {
        return;
      }
    }

    if (deletionViewModel.requiresSubscriptionWarning) {
      // Distinct dialog, distinct wording, distinct accept label: a dismissal
      // or the shared cancel label both resolve to false here exactly like
      // every other destructive confirm, so there is no accidental one-tap
      // path into deleting an account with a live subscription.
      const acknowledgedSubscriptionWarning = await openConfirmation(
        `${viewData.account.deleteAccountSubscriptionWarningTitle}\n\n${viewData.account.deleteAccountSubscriptionWarningMessage}`,
        viewData.account.deleteAccountSubscriptionWarningAccept,
        viewData.common.cancelAction,
      );
      if (!acknowledgedSubscriptionWarning) {
        return;
      }
    }

    const preferences = state.savedSyncPreferences;
    if (
      serverDeletedForStateRef.current !== state &&
      state.hasSyncSession &&
      (preferences.mode === "self_hosted" ||
        (preferences.mode === "managed" && !isGuestPartnerAccount(preferences)))
    ) {
      // Asked up front: a bodiless try would spend the shared step-up budget.
      setIsDeletingAccount(true);
      const needsStepUp = await hasModeSessionToken(state);
      const codeRequired = needsStepUp && (await isCodeFieldNeeded(state));
      setIsDeletingAccount(false);
      if (needsStepUp) {
        setPendingStepUp({
          prompt: { codeRequired, errorCode: null },
          forState: state,
        });
        return;
      }
    }

    await runDeletion(state, undefined);
  }

  // Read again from the store: the session the screen loaded may have gone, and
  // another server's asks for no password, because the deletion refuses it.
  async function hasModeSessionToken(forState: NonNullable<typeof state>) {
    let secrets: Awaited<ReturnType<typeof syncSecretStore.readSyncSecrets>>;
    try {
      secrets = await syncSecretStore.readSyncSecrets();
    } catch {
      return true;
    }
    return holdsSessionFor(secrets, forState.savedSyncPreferences);
  }

  // The password and code live only in the card's own field state and this
  // call's arguments; they are never stored, logged or put in route params.
  async function handleSubmitAccountDeletionStepUp(stepUp: SyncRecoveryKeyStepUp) {
    if (!state || !accountDeletionStepUpPrompt) {
      return;
    }
    resetFeedbackMessages();
    const code = stepUp.code?.trim();
    await runDeletion(
      state,
      code
        ? { currentPassword: stepUp.currentPassword, code }
        : { currentPassword: stepUp.currentPassword },
    );
  }

  function handleCancelAccountDeletionStepUp() {
    setPendingStepUp(null);
  }

  // Unknown two-factor status shows the field; an empty code is not sent.
  async function isCodeFieldNeeded(forState: NonNullable<typeof state>) {
    try {
      const twoFactor = await describeSyncAccountTwoFactor(
        syncSecretStore,
        forState.savedSyncPreferences,
      );
      return twoFactor?.twoFactorEnabled ?? true;
    } catch {
      return true;
    }
  }

  async function resolveStepUpPrompt(
    errorCode: string,
    stepUp: SyncRecoveryKeyStepUp | undefined,
    forState: NonNullable<typeof state>,
  ): Promise<RecoveryKeyStepUpPrompt | null> {
    const codeFieldShown = accountDeletionStepUpPrompt?.codeRequired ?? false;
    switch (errorCode) {
      case "invalid_current_password":
        // A session taken for a guest that the server knows has a password.
        return stepUp === undefined
          ? { codeRequired: await isCodeFieldNeeded(forState), errorCode: null }
          : { codeRequired: codeFieldShown, errorCode };
      case "totp_invalid_code":
      case "totp_replayed":
        return { codeRequired: true, errorCode };
      case "rate_limited":
        return stepUp === undefined
          ? null
          : { codeRequired: codeFieldShown, errorCode };
      default:
        return null;
    }
  }

  async function runDeletion(
    forState: NonNullable<typeof state>,
    stepUp: SyncRecoveryKeyStepUp | undefined,
  ) {
    // A second tap before the busy flag renders would replay the same code.
    if (deletionInFlightRef.current) {
      return;
    }
    deletionInFlightRef.current = true;
    setIsDeletingAccount(true);
    try {
      await deleteAndSettle(forState, stepUp);
    } finally {
      deletionInFlightRef.current = false;
    }
  }

  async function deleteAndSettle(
    forState: NonNullable<typeof state>,
    stepUp: SyncRecoveryKeyStepUp | undefined,
  ) {
    const wipeScopeSecretStores = {
      certPinStore,
      deviceKeyStore,
      entitlementTokenStore,
      partnerShareSecretStore,
      wipeMarkStore,
    };
    // Closing the screen stops a deletion that is not on its way yet.
    const signal = readScreenSignal();
    let result: DeleteOvumcyAccountResult;
    try {
      result = serverDeletedForStateRef.current === forState
        ? await finishLocalAccountDeletion(
            storage,
            syncSecretStore,
            wipeScopeSecretStores,
          )
        : await deleteOvumcyAccount(
            storage,
            syncSecretStore,
            wipeScopeSecretStores,
            forState.savedSyncPreferences,
            stepUp,
            undefined,
            undefined,
            undefined,
            { expectsServerSession: forState.hasSyncSession, signal },
          );
    } catch {
      result = { ok: false, errorCode: "generic" };
    }
    if (!result.ok && result.serverDeleted) {
      serverDeletedForStateRef.current = forState;
    }
    if (isDeleteOutcomeUnknown(result)) {
      deleteOutcomeUnknownForStateRef.current = forState;
    } else if (
      !result.ok &&
      (result.deleteSent === true ||
        (stepUp !== undefined && result.errorCode === "invalid_current_password")) &&
      result.errorCode !== "unauthorized"
    ) {
      // The server judged this try (a refused password, a rate limit): the
      // account answered, so a later `unauthorized` is a session, not a gone
      // account.
      deleteOutcomeUnknownForStateRef.current = null;
    }
    if (
      !result.ok &&
      result.errorCode === "unauthorized" &&
      deleteOutcomeUnknownForStateRef.current === forState
    ) {
      setPendingStepUp(null);
      setIsDeletingAccount(false);
      // Never wiped here: the local reset keeps its own typed confirm and
      // device check. A dismissal keeps the data and reports as before.
      const wipeLocal = await openConfirmation(
        viewData.account.deleteAccountMaybeDeletedPrompt,
        viewData.account.deleteAccountMaybeDeletedAccept,
        viewData.common.cancelAction,
      );
      if (wipeLocal) {
        router.push("/settings/danger");
        return;
      }
      setErrorState({ code: result.errorCode, scope: "delete_account" });
      return;
    }
    if (!result.ok) {
      const code = result.serverDeleted
        ? "server_erased_local_incomplete"
        : isDeleteOutcomeUnknown(result) && UNTOLD_OUTCOME_CODES.has(result.errorCode)
          ? "proof_used"
          : result.errorCode;
      if (signal?.aborted) {
        const { deleteAccountMessage } = resolveBackupSyncErrorPresentation(
          code,
          "delete_account",
          viewData.account,
        );
        await openNotice(deleteAccountMessage, getJoinAccountCopy(language).joined.doneLabel);
        return;
      }
      const prompt = await resolveStepUpPrompt(result.errorCode, stepUp, forState);
      setPendingStepUp(prompt ? { prompt, forState } : null);
      if (!prompt) {
        setErrorState({ code, scope: "delete_account" });
      }
      setIsDeletingAccount(false);
      return;
    }

    serverDeletedForStateRef.current = null;
    setPendingStepUp(null);

    // Same buffers this screen already clears on disconnect; deletion just
    // wiped local data through the same danger-zone path, so also reset the
    // in-memory interface preferences the danger-zone action resets.
    clearManagedPartnerInviteToken();
    setPendingPartnerInviteToken("");
    syncProfilePreferences({
      appLockEnabled: false,
      languageOverride: null,
      themeOverride: null,
      screenCaptureProtectionEnabled: true,
    });
    router.replace(`/onboarding?reset=${Date.now().toString()}`);
  }

  return {
    accountDeletionStepUpPrompt,
    accountDeletionStepUpMode,
    isDeletingAccount,
    handleDeleteAccount,
    handleSubmitAccountDeletionStepUp,
    handleCancelAccountDeletionStepUp,
  };
}
