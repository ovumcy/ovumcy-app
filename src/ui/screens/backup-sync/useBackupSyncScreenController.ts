import { usePreventRemove } from "expo-router/react-navigation";

import { getExistingBackupCopy } from "../../../i18n/existing-backup-copy";
import { getSubscriptionCopy } from "../../../i18n/subscription-copy";
import { backupSyncDraftClearsStoredSecrets } from "../../../services/backup-sync-screen-service";
import {
  buildBackupSyncSetupPresentation,
  resolveBackupSyncErrorPresentation,
  shouldBlockManagedRecoveryAction,
  shouldRotateManagedRecoveryPhrase,
} from "../../../services/backup-sync-view-service";
import { buildDataSharingConsentViewData } from "../../../services/data-sharing-consent-service";
import {
  resolveVisibleBillingOffers,
} from "../../../services/offers-service";
import {
  describeSubscriptionCountdown,
  formatSubscriptionCountdownMessage,
} from "../../../services/subscription-countdown-service";
import { clearManagedPartnerInviteToken } from "../../../security/managed-partner-invite-token-buffer";
import {
  openLeaveConfirmation,
} from "../../confirm/open-confirmation";
import type { BackupSyncFlowScreenProps } from "../BackupSyncFlowScreen";
import {
  useBackupSyncSessionCore,
  type BackupSyncSessionCoreOptions,
} from "./useBackupSyncSessionCore";
import { useBackupSyncRecoveryMaterials } from "./useBackupSyncRecoveryMaterials";
import { useBackupSyncAccountConnection } from "./useBackupSyncAccountConnection";
import { useBackupSyncActions } from "./useBackupSyncActions";
import { useBackupSyncJoin } from "./useBackupSyncJoin";
import { useBackupSyncDeviceCode } from "./useBackupSyncDeviceCode";
import type { JoinAccountScreenProps } from "./JoinAccountScreen";
import type { OwnDeviceCodeScreenProps } from "./OwnDeviceCodeScreen";
import type { RemoveDeviceScreenProps } from "./RemoveDeviceScreen";
import type { SignedDevicesScreenProps } from "./SignedDevicesScreen";
import { useBackupSyncSignedDevices } from "./useBackupSyncSignedDevices";
import { useBackupSyncManagedPlan } from "./useBackupSyncManagedPlan";
import { useBackupSyncPendingReset } from "./useBackupSyncPendingReset";
import { useBackupSyncPartnerAccess } from "./useBackupSyncPartnerAccess";
import { useBackupSyncAccountDeletion } from "./useBackupSyncAccountDeletion";
import { useBackupSyncDeviceManagement } from "./useBackupSyncDeviceManagement";
import { useBackupSyncGuestUpgrade } from "./useBackupSyncGuestUpgrade";
import { useBackupSyncConsentWithdrawal } from "./useBackupSyncConsentWithdrawal";

type BackupSyncScreenControllerOptions = BackupSyncSessionCoreOptions;

type BackupSyncScreenControllerResult = {
  accentColor: string;
  flowProps: BackupSyncFlowScreenProps | null;
  // Each stands in place of the flow while it is there.
  joinQuestion: JoinAccountScreenProps | null;
  ownDeviceCode: OwnDeviceCodeScreenProps | null;
  deviceRemoval: RemoveDeviceScreenProps | null;
  signedDevices: SignedDevicesScreenProps | null;
  loadingDescription: string;
  loadingTitle: string;
};

/**
 * Composition root for the backup & sync screen. It wires the shared session
 * core to the concern hooks (recovery materials, account connection, sync
 * actions, managed plan, partner access, account deletion, device management),
 * owns the cross-hook leave guard, and assembles the presentation view-data
 * into the flat `flowProps` object the screen consumes. All product logic
 * lives in the services those hooks call; this file is orchestration + glue
 * only.
 */
export function useBackupSyncScreenController(
  options: BackupSyncScreenControllerOptions,
): BackupSyncScreenControllerResult {
  const core = useBackupSyncSessionCore(options);
  const recovery = useBackupSyncRecoveryMaterials(core);
  const join = useBackupSyncJoin(core);
  const ownCode = useBackupSyncDeviceCode(core);
  const signed = useBackupSyncSignedDevices(core, join);
  const connection = useBackupSyncAccountConnection(core, join);
  const actions = useBackupSyncActions(
    core,
    join,
    signed.noteReturnedKey,
    signed.notePhraseNews,
  );
  const managedPlan = useBackupSyncManagedPlan(core);
  const partner = useBackupSyncPartnerAccess(core);
  const deletion = useBackupSyncAccountDeletion(core);
  const deviceManagement = useBackupSyncDeviceManagement(core);
  const guestUpgrade = useBackupSyncGuestUpgrade(core);
  const consentWithdrawal = useBackupSyncConsentWithdrawal(core, {
    setPartnerInviteLink: partner.setPartnerInviteLink,
  });
  const waiting = useBackupSyncPendingReset(
    core.syncSecretStore,
    core.state?.hasSyncSession ? core.state.savedSyncPreferences : null,
  );

  const {
    accountStatus,
    colors,
    dismissedOfferIDs,
    effectiveNow,
    errorState,
    generatedAccountLogin,
    generatedRecoveryCode,
    generatedRecoveryPhrase,
    hasOwnDiary,
    isLoading,
    isPartnerInviteReplaced,
    isSavingSyncDraft,
    isSyncDirty,
    language,
    navigation,
    partnerCopy,
    partnerErrorMessage,
    partnerOverview,
    partnerReshareRequiredGrantIDs,
    partnerStatusMessage,
    pendingPartnerInviteToken,
    recoveryPhraseInputValue,
    resetFeedbackMessages,
    resetPartnerFeedback,
    revertUnsavedSync,
    router,
    saveSyncDraftIfNeeded,
    setPendingPartnerInviteToken,
    setPartnerOverview,
    setShowPartnerOwnerControls,
    setState,
    shellCopy,
    showPartnerOwnerControls,
    state,
    viewData,
  } = core;

  const resolvedErrorPresentation = resolveBackupSyncErrorPresentation(
    errorState?.code,
    errorState?.scope,
    viewData.account,
    errorState?.retryAfterSeconds,
    state?.managedPremiumAccess.planStatus,
    errorState?.deviceName,
  );
  const errorPresentation =
    errorState?.code === "backup_from_other_phrase"
      ? {
          ...resolvedErrorPresentation,
          syncMessage: getExistingBackupCopy(language).otherPhraseError,
        }
      : resolvedErrorPresentation;

  // The questions, the list and the code stand in place of the screen, so Back leaves them
  // alone. After the yes it does nothing: a join or a removal that stops there is left
  // half done.
  const isQuestionOpen = join.question !== null;
  const isOwnCodeOpen = ownCode.view !== null;
  const isRemovalOpen = signed.stage !== null;
  const isDeviceListOpen = signed.view !== null;
  usePreventRemove(
    isQuestionOpen ||
      isOwnCodeOpen ||
      isRemovalOpen ||
      isDeviceListOpen ||
      (isSyncDirty &&
        !isSavingSyncDraft &&
        !recovery.isPreparingSync &&
        !recovery.isRotatingRecoveryPhrase &&
        !connection.isAuthenticatingSync &&
        !connection.isRecoveringSync &&
        !connection.isDisconnectingSync &&
        !actions.isRestoringSync &&
        !actions.isSyncingNow),
    ({ data }) => {
      if (isQuestionOpen) {
        if (!join.isWorking) {
          join.handleCancel();
        }
        return;
      }
      if (isOwnCodeOpen) {
        ownCode.close();
        return;
      }
      if (isRemovalOpen) {
        void signed.cancel();
        return;
      }
      if (isDeviceListOpen) {
        signed.close();
        return;
      }
      void (async () => {
        const outcome = await openLeaveConfirmation(
          viewData.account.unsavedPrompt,
          viewData.account.saveBeforeLeaveLabel,
          viewData.account.discardChangesLabel,
          viewData.account.keepEditingLabel,
        );

        if (outcome === "dismiss") {
          return;
        }

        if (outcome === "reject") {
          revertUnsavedSync();
          requestAnimationFrame(() => {
            navigation.dispatch(data.action);
          });
          return;
        }

        const savedState = await saveSyncDraftIfNeeded("local");
        if (savedState) {
          requestAnimationFrame(() => {
            navigation.dispatch(data.action);
          });
        }
      })();
    },
  );

  const joinQuestion: JoinAccountScreenProps | null =
    join.question && join.choice
      ? {
          cancelLabel: viewData.common.cancelAction,
          choice: join.choice,
          copy: join.copy,
          isConfirming: join.isConfirming,
          isWorking: join.isWorking,
          notice: join.notice,
          onCancel: join.handleCancel,
          onChangeCode: join.handleChangeCode,
          onContinue: () => {
            void join.handleContinue();
          },
          question: join.question,
        }
      : null;
  const ownDeviceCode: OwnDeviceCodeScreenProps | null = ownCode.view && {
    copy: ownCode.copy,
    onClose: ownCode.close,
    onShowAgain: () => {
      void ownCode.show();
    },
    view: ownCode.view,
  };
  const deviceRemoval: RemoveDeviceScreenProps | null = signed.stage && {
    cancelLabel: viewData.common.cancelAction,
    concern: signed,
    stepUpCopy: deviceManagement.deviceRemovalStepUpCopy,
  };
  const signedDevices: SignedDevicesScreenProps | null = signed.view && {
    concern: signed,
    onRestore: () => {
      // Its questions and messages belong to the sync screen.
      signed.close();
      void actions.handleRestoreSync();
    },
    onShowCode: () => {
      void ownCode.show();
    },
    restoreLabel: viewData.account.restoreLabel,
    stepUpCopy: deviceManagement.deviceRemovalStepUpCopy,
    uploadLabel: viewData.account.syncNowLabel,
  };
  const inPlace = { joinQuestion, ownDeviceCode, deviceRemoval, signedDevices };

  if (isLoading || !state) {
    return {
      accentColor: colors.accent,
      ...inPlace,
      flowProps: null,
      loadingDescription: shellCopy.loading.backupSyncDescription,
      loadingTitle: shellCopy.loading.backupSyncTitle,
    };
  }

  // A device in a list changes the phrase through it, for every kind of server. Keys of
  // its own would take it out of the account; only another connection needs them.
  const changesPhraseByList = signed.isOffered && !backupSyncDraftClearsStoredSecrets(state);
  function handleNewPhrase() {
    void (changesPhraseByList ? signed.changePhrase() : recovery.handlePrepareSyncSetup());
  }
  // A start-over that waits has a phrase of its own, and is finished first.
  const offersFirstPhrase =
    signed.isOffered &&
    !signed.isStartOverWaiting &&
    (errorState?.code === "recovery_phrase_needed" ||
      errorState?.code === "first_backup_needed");

  const subscriptionCountdown = describeSubscriptionCountdown(
    state.managedPremiumAccess.activeSubscription,
    new Date().toISOString(),
  );
  const subscriptionCountdownMessage = formatSubscriptionCountdownMessage(
    subscriptionCountdown,
    getSubscriptionCopy(language),
  );
  const presentation = buildBackupSyncSetupPresentation({
    activeSubscription: state.managedPremiumAccess.activeSubscription,
    subscriptionDaysRemaining: subscriptionCountdown.daysRemaining,
    hasStoredSyncSecrets: state.hasStoredSyncSecrets,
    hasSyncSession: state.hasSyncSession,
    isAuthenticating: connection.isAuthenticatingSync,
    isPreparing: recovery.isPreparingSync || recovery.isRotatingRecoveryPhrase,
    isRecovering: connection.isRecoveringSync,
    isRestoring: actions.isRestoringSync,
    // An in-flight account deletion or disconnect revoke disables the same
    // action set as a running upload, so the owner cannot start another
    // destructive action, or an upload that re-marks the device connected.
    isSyncing:
      actions.isSyncingNow ||
      actions.isAdoptingPhrase ||
      deletion.isDeletingAccount ||
      connection.isDisconnectingSync,
    locale: language,
    managedPlanStatus: state.managedPremiumAccess.planStatus,
    managedRecoveryRotationLabel: changesPhraseByList
      ? signed.phraseCopy.changeLabel
      : shouldRotateManagedRecoveryPhrase({
            hasStoredSyncSecrets: state.hasStoredSyncSecrets,
            hasSyncSession: state.hasSyncSession,
            preferences: state.savedSyncPreferences,
          })
        ? recovery.managedRecoveryRotationCopy.actionLabel
        : null,
    managedRecoveryBlockedHint:
      !changesPhraseByList &&
      shouldBlockManagedRecoveryAction({
        hasStoredSyncSecrets: state.hasStoredSyncSecrets,
        hasSyncSession: state.hasSyncSession,
        preferences: state.savedSyncPreferences,
      })
        ? recovery.managedRecoveryRotationCopy.noFloorHint
        : null,
    notSetLabel: viewData.common.notSet,
    preferences: state.syncPreferences,
    subscriptionCountdownMessage,
    syncCapabilities: state.syncCapabilities,
    viewData: viewData.account,
  });
  const billingOffers = resolveVisibleBillingOffers({
    offers: state.managedPremiumAccess.offers,
    now: effectiveNow,
    language,
    dismissedOfferIDs,
  });
  const showPartnerSection =
    presentation.isManaged &&
    (pendingPartnerInviteToken.length > 0 ||
      showPartnerOwnerControls ||
      partner.partnerInviteLink.length > 0 ||
      (partnerOverview?.owned.invites.length ?? 0) > 0 ||
      (partnerOverview?.owned.grants.length ?? 0) > 0 ||
      // Same filter as the shared-with-me list: a revoked grant renders nothing.
      (partnerOverview?.sharedWithMe ?? []).some((grant) => !grant.revokedAt));

  return {
    accentColor: colors.accent,
    ...inPlace,
    flowProps: {
      joinResult: join.joinedAccount && {
        account: join.joinedAccount,
        copy: join.copy,
        leftOutMessage:
          join.joinedAccount.entriesLeftOut > 0
            ? viewData.account.status.restoredLeftOutTemplate.replace(
                /%[sd]/,
                String(join.joinedAccount.entriesLeftOut),
              )
            : "",
        isDisabled: presentation.accountActionsDisabled,
        onDismiss: join.dismissJoinedAccount,
        onOpenList: () => {
          void signed.open();
        },
        openListLabel: signed.copy.afterJoin,
        onRestore: () => {
          void actions.handleRestoreSync();
        },
        restoreLabel: viewData.account.restoreLabel,
      },
      ownCodeEntry: ownCode.isOffered
        ? {
            hint: ownCode.copy.openHint,
            isDisabled: presentation.accountActionsDisabled,
            label: ownCode.copy.openLabel,
            onOpen: () => {
              void ownCode.show();
            },
          }
        : null,
      signedDevicesEntry: signed.isOffered
        ? {
            hint: signed.copy.openHint,
            isDisabled: presentation.accountActionsDisabled,
            label: signed.copy.openLabel,
            notice: signed.hasReturnedKey ? signed.copy.phraseKey.notice : "",
            phraseNotice: signed.statement
              ? [...signed.statement.summary, signed.phraseCopy.result.details].join("\n\n")
              : "",
            onOpen: () => {
              void signed.open();
            },
          }
        : null,
      firstPhraseEntry: offersFirstPhrase
        ? {
            hint: signed.phraseCopy.first.hint,
            isDisabled: presentation.accountActionsDisabled || signed.isConfirming,
            label: signed.phraseCopy.first.label,
            message: signed.firstPhraseMessage,
            onCreate: () => {
              void signed.makeFirstPhrase();
            },
          }
        : null,
      restartEntry: signed.syncOffer && {
        isDisabled: presentation.accountActionsDisabled || signed.isConfirming,
        message: signed.restartMessage,
        offer: signed.syncOffer,
        onRestart: () => {
          void signed.restart();
        },
      },
      pendingReset: waiting?.pendingReset ?? null,
      pendingDeletion: waiting?.pendingDeletion ?? null,
      authLoginValue: connection.accountLoginValue,
      authPasswordValue: connection.accountPasswordValue,
      backIcon: hasOwnDiary ? "arrow-left" : "edit-3",
      backLabel: hasOwnDiary
        ? viewData.account.backToSettingsLabel
        : partnerCopy.startOwnDiaryLabel,
      billingOffers,
      confirmActionLabel: viewData.common.confirmAction,
      dataSharingConsent: core.pendingDataSharingConsent
        ? buildDataSharingConsentViewData(core.pendingDataSharingConsent, language)
        : null,
      onAnswerDataSharingConsent: core.answerDataSharingConsent,
      dataSharingConsentWithdrawal: consentWithdrawal.dataSharingConsentWithdrawal,
      onWithdrawDataSharingConsent: consentWithdrawal.handleWithdrawDataSharingConsent,
      deviceErrorMessage: deviceManagement.deviceErrorMessage,
      deviceListItems: deviceManagement.deviceListItems,
      deviceStatusMessage: deviceManagement.deviceStatusMessage,
      errorPresentation,
      generatedAccountLogin,
      generatedRecoveryCode,
      generatedRecoveryPhrase,
      hasStoredSyncSecrets: state.hasStoredSyncSecrets,
      hasSyncSession: state.hasSyncSession,
      isDeviceBusy: deviceManagement.isDeviceBusy,
      isExportingRecoveryPhrase: recovery.isExportingRecoveryPhrase,
      isPartnerBusy: partner.isPartnerBusy,
      isPreparing: recovery.isPreparingSync,
      isRotatingRecoveryPhrase: recovery.isRotatingRecoveryPhrase,
      onBack: () => {
        if (!hasOwnDiary) {
          // Pushed, so the system back returns to the shared view.
          router.push("/onboarding");
          return;
        }
        router.dismissTo("/(tabs)/settings");
      },
      onAuthLoginChange: (value) => {
        resetFeedbackMessages();
        connection.setAccountLoginValue(value);
      },
      onAuthPasswordChange: (value) => {
        resetFeedbackMessages();
        connection.setAccountPasswordValue(value);
      },
      onDeviceLabelChange: (value) => {
        resetFeedbackMessages();
        setState((current) =>
          current
            ? {
                ...current,
                syncPreferences: {
                  ...current.syncPreferences,
                  deviceLabel: value,
                },
              }
            : current,
        );
      },
      onDisconnect: () => {
        void connection.handleDisconnectSync();
      },
      onDeleteAccount: () => {
        void deletion.handleDeleteAccount();
      },
      onDismissOffer: (offerID) => {
        void managedPlan.handleDismissOffer(offerID);
      },
      onEndpointChange: (value) => {
        resetFeedbackMessages();
        setState((current) =>
          current
            ? {
                ...current,
                syncPreferences: {
                  ...current.syncPreferences,
                  endpointInput: value,
                },
              }
            : current,
        );
      },
      onAcknowledgeRecoveryCode: recovery.handleAcknowledgeRecoveryCode,
      onAcknowledgeRecoveryPhrase: recovery.handleAcknowledgeRecoveryPhrase,
      onExportRecoveryPhrase: () => {
        void recovery.handleExportRecoveryPhrase();
      },
      onIssuePartnerInvite: () => {
        void partner.handleIssuePartnerInvite();
      },
      onLoadDevices: () => {
        void deviceManagement.handleLoadDevices();
      },
      onLogin: () => {
        void connection.handleConnectSync("login");
      },
      onModeSelect: (value) => {
        resetFeedbackMessages();
        resetPartnerFeedback();
        partner.setPartnerInviteLink("");
        setPartnerOverview(null);
        setShowPartnerOwnerControls(false);
        // A pending invite token is bound to the previously selected mode.
        // Switching modes (managed ↔ local ↔ community) makes it unredeemable
        // and risks cross-session leakage if retained.
        clearManagedPartnerInviteToken();
        setPendingPartnerInviteToken("");
        setState((current) =>
          current
            ? {
                ...current,
                syncPreferences: {
                  ...current.syncPreferences,
                  mode: value,
                  endpointInput:
                    value === "managed" ? "" : current.syncPreferences.endpointInput,
                },
              }
            : current,
        );
      },
      onOfferCTAPress: managedPlan.handleOfferCTAPress,
      onPartnerAcceptInvite: () => {
        void partner.handleAcceptPartnerInvite();
      },
      onPartnerAcceptInviteAsGuest: () => {
        void partner.handleAcceptPartnerInviteAsGuest();
      },
      onPartnerChooseSignIn: () => {
        partner.handleChoosePartnerSignIn();
      },
      onPartnerAccessLevelChange: (value) => {
        resetPartnerFeedback();
        partner.setPartnerInviteAccessLevel(value);
      },
      onPartnerOpenGrant: (grantID) => {
        partner.handleOpenPartnerGrant(grantID);
      },
      onPartnerRevokeGrant: (grantID) => {
        void partner.handleRevokePartnerGrant(grantID);
      },
      onPartnerRevokeInvite: (inviteID) => {
        void partner.handleRevokePartnerInvite(inviteID);
      },
      onPrepare: handleNewPhrase,
      onRecoverAccess: () => {
        void connection.handleRecoverSync();
      },
      onRetryPlanCheck: () => managedPlan.handleRetryPlanCheck(),
      onRecoveryPhraseChange: (value) => {
        resetFeedbackMessages();
        core.setRecoveryPhraseInputValue(value);
      },
      onRegister: () => {
        void connection.handleConnectSync("register");
      },
      onRemoveDevice: (deviceID) => {
        void deviceManagement.handleRemoveDevice(deviceID);
      },
      onRestore: () => {
        void actions.handleRestoreSync();
      },
      onSyncNow: () => {
        void actions.handleSyncNow();
      },
      onGuestUpgradeAcknowledgeRecoveryCode:
        guestUpgrade.handleAcknowledgeUpgradeRecoveryCode,
      onGuestUpgradeCancelForm: guestUpgrade.handleCancelForm,
      onGuestUpgradePasswordChange: guestUpgrade.setPasswordValue,
      onGuestUpgradeSubmitForm: () => {
        void guestUpgrade.handleSubmitUpgrade();
      },
      onGuestUpgradeTapKeepAccess: () => {
        void guestUpgrade.handleTapKeepAccess();
      },
      partnerCopy,
      partnerErrorMessage,
      partnerInviteAccessLevel: partner.partnerInviteAccessLevel,
      partnerInviteLink: partner.partnerInviteLink,
      partnerLocale: language,
      partnerOverview,
      partnerReshareRequiredGrantIDs,
      partnerStatusMessage,
      pendingPartnerInviteToken,
      isPartnerInviteReplaced,
      presentation,
      preferences: state.syncPreferences,
      guestUpgradeFormErrorMessage: guestUpgrade.formErrorMessage,
      guestUpgradeGeneratedAccountLogin: guestUpgrade.generatedAccountLogin,
      guestUpgradeGeneratedRecoveryCode: guestUpgrade.generatedRecoveryCode,
      guestUpgradeIsFormOpen: guestUpgrade.isFormOpen,
      guestUpgradeIsSubmitting: guestUpgrade.isSubmitting,
      guestUpgradeNudgeMessage: guestUpgrade.nudgeMessage,
      guestUpgradePasswordValue: guestUpgrade.passwordValue,
      isGuestPartner: guestUpgrade.isGuestPartner,
      recoveryPhraseValue: recoveryPhraseInputValue,
      // Device management needs a live sync session on the sync server (in
      // managed mode that additionally means an active plan), which is exactly
      // the canShowSyncActions gate.
      // It stays beside the signed list: a device can be signed in without being in that
      // one, and this is the only place to free its slot.
      showDeviceSection: presentation.canShowSyncActions,
      showPartnerOwnerControls,
      showPartnerSection,
      statusMessage: accountStatus.message,
      statusTone: accountStatus.tone,
      pendingTOTPChallenge: connection.pendingTOTPChallenge,
      totpChallengeCode: connection.totpChallengeCode,
      onTOTPChallengeCodeChange: connection.setTotpChallengeCode,
      onSubmitTOTPChallenge: () => {
        void connection.handleSubmitTOTPChallenge();
      },
      onCancelTOTPChallenge: connection.handleCancelTOTPChallenge,
      currentPhraseEntry: actions.offersCurrentPhrase
        ? {
            copy: actions.currentPhraseCopy,
            errorMessage: actions.currentPhraseErrorMessage,
            isBusy: actions.isAdoptingPhrase,
            isDisabled: presentation.accountActionsDisabled,
            label: viewData.account.recoveryPhraseInputLabel,
            placeholder: viewData.account.recoveryPhraseInputPlaceholder,
            onSubmit: actions.handleSubmitCurrentPhrase,
          }
        : null,
      recoveryKeyStepUpPrompt: actions.recoveryKeyStepUpPrompt,
      isSyncingNow: actions.isSyncingNow,
      onSubmitRecoveryKeyStepUp: actions.handleSubmitRecoveryKeyStepUp,
      onCancelRecoveryKeyStepUp: actions.handleCancelRecoveryKeyStepUp,
      accountDeletionStepUpPrompt: deletion.accountDeletionStepUpPrompt,
      accountDeletionStepUpMode: deletion.accountDeletionStepUpMode,
      isDeletingAccount: deletion.isDeletingAccount,
      onSubmitAccountDeletionStepUp: deletion.handleSubmitAccountDeletionStepUp,
      onCancelAccountDeletionStepUp: deletion.handleCancelAccountDeletionStepUp,
      managedRecoveryRotationStepUpCopy: recovery.managedRecoveryRotationCopy.stepUp,
      managedRecoveryRotationStepUpPrompt: recovery.managedRecoveryRotationStepUpPrompt,
      accountChangeRecovery: {
        copy: recovery.accountChangeRecoveryCopy,
        offer: recovery.accountChangeRecoveryPhrase,
        onReveal: () => {
          void recovery.handleRevealAccountChangeRecoveryPhrase();
        },
        onReplace: handleNewPhrase,
      },
      onSubmitManagedRecoveryRotationStepUp:
        recovery.handleSubmitManagedRecoveryRotationStepUp,
      onCancelManagedRecoveryRotationStepUp:
        recovery.handleCancelManagedRecoveryRotationStepUp,
      deviceRemovalStepUpCopy: deviceManagement.deviceRemovalStepUpCopy,
      deviceRemovalStepUpPrompt: deviceManagement.deviceRemovalStepUpPrompt,
      onSubmitDeviceRemovalStepUp: deviceManagement.handleSubmitDeviceRemovalStepUp,
      onCancelDeviceRemovalStepUp: deviceManagement.handleCancelDeviceRemovalStepUp,
      viewData: viewData.account,
    },
    loadingDescription: shellCopy.loading.backupSyncDescription,
    loadingTitle: shellCopy.loading.backupSyncTitle,
  };
}
