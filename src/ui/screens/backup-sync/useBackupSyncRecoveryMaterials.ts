import { useMemo, useRef, useState } from "react";

import { selectAccountChangeRecoveryCopy } from "../../../i18n/account-change-recovery-copy";
import { selectManagedRecoveryRotationCopy } from "../../../i18n/managed-recovery-rotation-copy";
import { getPhraseChangeCopy } from "../../../i18n/phrase-change-copy";
import {
  confirmBackupSyncRecoveryPhrase,
  prepareBackupSyncSetup,
} from "../../../services/backup-sync-screen-service";
import {
  shouldBlockManagedRecoveryAction,
  shouldRotateManagedRecoveryPhrase,
} from "../../../services/backup-sync-view-service";
import { deliverRecoveryPhraseArtifact } from "../../../services/recovery-phrase-delivery-service";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import {
  acknowledgeAccountChangeRecoveryPhrase,
  loadAccountChangeRecoveryPhraseState,
  readPendingAccountChangeRecoveryPhrase,
} from "../../../sync/account-change-recovery-phrase";
import {
  acknowledgeManagedRecoveryPhrase,
  prepareManagedRecoveryRotationCandidate,
  rotateManagedRecoveryPhrase,
} from "../../../sync/managed-recovery-rotation-service";
import { describeSyncAccountTwoFactor } from "../../../sync/sync-account-session-service";
import { PROTOCOL_V2_ENABLED } from "../../../sync/protocol-v2-switch";
import type { SyncRecoveryKeyStepUp } from "../../../sync/sync-api-client";
import { openConfirmation } from "../../confirm/open-confirmation";
import type { RecoveryKeyStepUpPrompt } from "./useBackupSyncActions";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

/** An unknown two-factor status shows the field; an empty code is not sent. */
export async function isStepUpCodeNeeded(
  ...account: Parameters<typeof describeSyncAccountTwoFactor>
): Promise<boolean> {
  try {
    return (await describeSyncAccountTwoFactor(...account))?.twoFactorEnabled ?? true;
  } catch {
    return true;
  }
}

/**
 * Recovery-materials concern: generating/regenerating the local encryption keys
 * (which reveals the recovery phrase once), rotating a connected managed
 * account's phrase, and exporting that phrase. Both paths keep a
 * confirm-then-device-auth gate; rotation adds a managed-sync consent check and
 * the step-up card, and reveals the new phrase only after Ovumcy Cloud
 * confirmed it. A key a sign-in to another account replaced reveals its phrase
 * behind the same confirm-then-device-auth gate, or, once a process kill lost
 * it, offers a new phrase through the regular path. The phrase itself lives on
 * the shared core because the focus-load reset and the draft-save both clear it.
 */
export function useBackupSyncRecoveryMaterials(core: BackupSyncSessionCore) {
  const {
    accountChangeRecoveryPhrase,
    readCurrentTime,
    exportDeliveryClient,
    generatedRecoveryPhrase,
    language,
    reloadPartnerAccess,
    resetFeedbackMessages,
    setAccountStatusMessage,
    setErrorState,
    setAccountChangeRecoveryPhrase,
    setGeneratedRecoveryPhrase,
    setState,
    state,
    storage,
    syncSecretStore,
    viewData,
  } = core;

  const [isPreparingSync, setIsPreparingSync] = useState(false);
  const [isRotatingRecoveryPhrase, setIsRotatingRecoveryPhrase] = useState(false);
  const [isExportingRecoveryPhrase, setIsExportingRecoveryPhrase] = useState(false);
  const rotationInFlightRef = useRef(false);
  const revealInFlightRef = useRef(false);
  const prepareInFlightRef = useRef(false);
  const [pendingRotationStepUp, setPendingRotationStepUp] = useState<{
    prompt: RecoveryKeyStepUpPrompt;
    forState: NonNullable<typeof state>;
  } | null>(null);
  const managedRecoveryRotationStepUpPrompt =
    pendingRotationStepUp && pendingRotationStepUp.forState === state
      ? pendingRotationStepUp.prompt
      : null;
  const rotationCopy = useMemo(
    () => selectManagedRecoveryRotationCopy(language),
    [language],
  );
  const accountChangeCopy = useMemo(
    () => selectAccountChangeRecoveryCopy(language),
    [language],
  );

  function reportDeviceAuthFailure(
    reason: string,
    unavailableCode = "deviceAuthUnavailable",
  ) {
    if (reason === "unavailable") {
      setErrorState({ code: unavailableCode, scope: "local" });
    } else if (reason === "failed") {
      setErrorState({ code: "deviceAuthFailed", scope: "local" });
    }
  }

  // A second tap during the confirm or device-auth await would start a second
  // regeneration or rotation.
  async function handlePrepareSyncSetup() {
    if (prepareInFlightRef.current) {
      return;
    }
    prepareInFlightRef.current = true;
    try {
      await prepareSyncSetup();
    } finally {
      prepareInFlightRef.current = false;
    }
  }

  async function prepareSyncSetup() {
    if (!state) {
      return;
    }

    resetFeedbackMessages();

    if (
      shouldBlockManagedRecoveryAction({
        hasStoredSyncSecrets: state.hasStoredSyncSecrets,
        hasSyncSession: state.hasSyncSession,
        preferences: state.savedSyncPreferences,
      })
    ) {
      return;
    }

    const rotates = shouldRotateManagedRecoveryPhrase({
      hasStoredSyncSecrets: state.hasStoredSyncSecrets,
      hasSyncSession: state.hasSyncSession,
      preferences: state.savedSyncPreferences,
    });

    if (state.hasStoredSyncSecrets) {
      const confirmed = rotates
        ? await openConfirmation(
            rotationCopy.confirmPrompt,
            rotationCopy.confirmAccept,
            viewData.common.cancelAction,
          )
        : await openConfirmation(
            // The account that was used here follows its own list, and keeps its phrase.
            PROTOCOL_V2_ENABLED &&
              !state.hasSyncSession &&
              state.savedSyncPreferences.accountId !== null
              ? getPhraseChangeCopy(language).signedOutPrompt
              : viewData.account.regeneratePrompt,
            viewData.account.regenerateAccept,
            viewData.common.cancelAction,
          );
      if (!confirmed) {
        return;
      }

      const challengeResult = await requestSensitiveActionChallenge(
        rotates
          ? rotationCopy.deviceAuthPrompt
          : viewData.account.regenerateDeviceAuthPrompt,
      );
      if (!challengeResult.ok) {
        reportDeviceAuthFailure(
          challengeResult.reason,
          rotates ? "deviceAuthUnavailable" : "deviceAuthUnavailableRecreateKeys",
        );
        return;
      }
    }

    if (rotates) {
      // The consent dialog lists the re-wrapped key package as leaving the
      // device; without consent no step-up card opens and nothing is sent.
      if (!(await core.ensureDataSharingConsent("managed_sync"))) {
        return;
      }
      // Asked up front: a code-less try would spend the shared step-up budget.
      setIsPreparingSync(true);
      const codeRequired = await isStepUpCodeNeeded(syncSecretStore, state.savedSyncPreferences);
      const candidatePhrase = await readRotationCandidate();
      setIsPreparingSync(false);
      if (!candidatePhrase) {
        setErrorState({ code: "not_connected", scope: "local" });
        return;
      }
      setPendingRotationStepUp({
        prompt: { codeRequired, errorCode: null, candidatePhrase },
        forState: state,
      });
      return;
    }

    setIsPreparingSync(true);

    const result = await prepareBackupSyncSetup(
      storage,
      syncSecretStore,
      state,
      readCurrentTime(),
    );
    if (!result.ok) {
      if (result.errorCode !== "connection_replaced" || !(await core.reloadStoredState())) {
        setErrorState({
          code: result.errorCode,
          scope: "local",
        });
      }
      setIsPreparingSync(false);
      return;
    }

    setErrorState(null);
    setState(result.state);
    // A new key has a phrase of its own, revealed right below.
    setAccountChangeRecoveryPhrase("none");
    await reloadPartnerAccess(result.state);
    setGeneratedRecoveryPhrase(result.recoveryPhrase);
    setAccountStatusMessage(
      result.regenerated
        ? viewData.account.status.regenerated
        : viewData.account.status.prepared,
    );
    setIsPreparingSync(false);
  }

  // The password and code live only in the card's own field state and this
  // call's arguments; they are never stored, logged or put in route params.
  async function handleSubmitManagedRecoveryRotationStepUp(
    stepUp: SyncRecoveryKeyStepUp,
  ) {
    if (!pendingRotationStepUp || !managedRecoveryRotationStepUpPrompt) {
      return;
    }
    // A second tap before the busy flag renders would replay the same code.
    if (rotationInFlightRef.current) {
      return;
    }
    rotationInFlightRef.current = true;
    const forState = pendingRotationStepUp.forState;
    const codeFieldShown = managedRecoveryRotationStepUpPrompt.codeRequired;
    try {
      // Checked again per send: consent can be withdrawn while the card is open.
      if (!(await core.ensureDataSharingConsent("managed_sync"))) {
        return;
      }
      resetFeedbackMessages();
      setIsRotatingRecoveryPhrase(true);
      let result: Awaited<ReturnType<typeof rotateManagedRecoveryPhrase>>;
      try {
        result = await rotateManagedRecoveryPhrase(syncSecretStore, stepUp, readCurrentTime());
      } catch {
        result = { ok: false, errorCode: "generic" };
      }

      if (result.ok) {
        // The service also keeps the phrase until it is acknowledged, so an
        // unmount or a focus reload before that cannot lose it.
        setPendingRotationStepUp(null);
        setErrorState(null);
        setGeneratedRecoveryPhrase(result.recoveryPhrase);
        setAccountStatusMessage(rotationCopy.rotatedStatus);
        return;
      }

      if (result.errorCode === "not_connected" || result.errorCode === "unauthorized") {
        setPendingRotationStepUp(null);
        setErrorState({ code: result.errorCode, scope: "local" });
        return;
      }
      // The phrase was changed on another device: a new candidate here would
      // only replace that phrase, so the card closes and explains instead.
      if (result.errorCode === "recovery_key_conflict") {
        setPendingRotationStepUp(null);
        setErrorState({ code: "managed_recovery_key_conflict", scope: "local" });
        return;
      }
      // Usually the same phrase again; a refused or dropped candidate is
      // replaced, and the card asks for a new acknowledgement.
      const candidatePhrase = await readRotationCandidate();
      if (!candidatePhrase) {
        setPendingRotationStepUp(null);
        setErrorState({ code: "not_connected", scope: "local" });
        return;
      }
      const codeRequired =
        result.errorCode === "totp_invalid_code" ||
        result.errorCode === "totp_replayed" ||
        result.errorCode === "totp_fresh_code_required" ||
        codeFieldShown;
      setPendingRotationStepUp({
        prompt: { codeRequired, errorCode: result.errorCode, candidatePhrase },
        forState,
      });
    } finally {
      rotationInFlightRef.current = false;
      setIsRotatingRecoveryPhrase(false);
    }
  }

  function handleCancelManagedRecoveryRotationStepUp() {
    setPendingRotationStepUp(null);
  }

  async function readRotationCandidate(): Promise<string | null> {
    try {
      return await prepareManagedRecoveryRotationCandidate(syncSecretStore);
    } catch {
      return null;
    }
  }

  function handleAcknowledgeRecoveryCode() {
    core.setGeneratedRecoveryCode("");
    core.setGeneratedAccountLogin("");
  }

  // Only the explicit confirm reveals: a dismissed confirm or a failed device
  // auth keeps the offer, and the phrase stays in its buffer for a retry.
  async function handleRevealAccountChangeRecoveryPhrase() {
    if (accountChangeRecoveryPhrase !== "reveal") {
      return;
    }
    // A second tap during the confirm or device-auth await would open a second flow.
    if (revealInFlightRef.current) {
      return;
    }
    revealInFlightRef.current = true;
    try {
      resetFeedbackMessages();

      const confirmed = await openConfirmation(
        accountChangeCopy.confirmPrompt,
        accountChangeCopy.confirmAccept,
        viewData.common.cancelAction,
      );
      if (!confirmed) {
        return;
      }

      const challengeResult = await requestSensitiveActionChallenge(
        accountChangeCopy.deviceAuthPrompt,
      );
      if (!challengeResult.ok) {
        reportDeviceAuthFailure(challengeResult.reason);
        return;
      }

      const phrase = await readPendingAccountChangeRecoveryPhrase(syncSecretStore);
      if (phrase === null) {
        setAccountChangeRecoveryPhrase(
          await loadAccountChangeRecoveryPhraseState(syncSecretStore),
        );
        return;
      }
      setErrorState(null);
      setGeneratedRecoveryPhrase(phrase);
    } finally {
      revealInFlightRef.current = false;
    }
  }

  function handleAcknowledgeRecoveryPhrase() {
    // Without it the first backup under protocol v2 asks for the phrase.
    void confirmBackupSyncRecoveryPhrase(syncSecretStore, generatedRecoveryPhrase).catch(
      () => undefined,
    );
    setGeneratedRecoveryPhrase("");
    acknowledgeManagedRecoveryPhrase();
    setAccountChangeRecoveryPhrase("none");
    // A failed write leaves the flag, so the next load offers a new phrase:
    // the safe side of a lost acknowledgement.
    void acknowledgeAccountChangeRecoveryPhrase(syncSecretStore).catch(() => undefined);
  }

  async function handleExportRecoveryPhrase() {
    if (!generatedRecoveryPhrase) {
      return;
    }

    resetFeedbackMessages();
    setIsExportingRecoveryPhrase(true);

    const result = await deliverRecoveryPhraseArtifact(
      exportDeliveryClient,
      generatedRecoveryPhrase,
      readCurrentTime(),
    );

    if (!result.ok) {
      setErrorState({
        code:
          result.errorCode === "delivery_unavailable"
            ? "recovery_export_unavailable"
            : "recovery_export_failed",
        scope: "local",
      });
    }

    setIsExportingRecoveryPhrase(false);
  }

  return {
    isPreparingSync,
    isRotatingRecoveryPhrase,
    isExportingRecoveryPhrase,
    managedRecoveryRotationCopy: rotationCopy,
    accountChangeRecoveryCopy: accountChangeCopy,
    accountChangeRecoveryPhrase,
    managedRecoveryRotationStepUpPrompt,
    handlePrepareSyncSetup,
    handleRevealAccountChangeRecoveryPhrase,
    handleSubmitManagedRecoveryRotationStepUp,
    handleCancelManagedRecoveryRotationStepUp,
    handleAcknowledgeRecoveryCode,
    handleAcknowledgeRecoveryPhrase,
    handleExportRecoveryPhrase,
  };
}
