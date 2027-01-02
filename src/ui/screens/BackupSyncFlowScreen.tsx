import { useEffect, useRef, useState } from "react";
import type { HostInstance, ScrollViewInstance } from "react-native";
import { useRouter } from "expo-router";

import { selectAccountDeletionStepUpCopy } from "../../i18n/account-deletion-stepup-copy";
import { selectAccountSecurityCopy } from "../../i18n/account-security-copy";
import { getDeviceCopy } from "../../i18n/device-copy";
import { getExistingBackupCopy } from "../../i18n/existing-backup-copy";
import {
  selectRecoveryKeyStepUpCopy,
  type RecoveryKeyStepUpCopy,
} from "../../i18n/recovery-key-stepup-copy";
import {
  selectPendingResetCopy,
  selectWaitingCopy,
  waitingKind,
  waitingWarning,
} from "../../i18n/pending-reset-copy";
import { selectTOTPCopy } from "../../i18n/totp-copy";
import type {
  PendingAccountDeletion,
  PendingPasswordReset,
} from "../../sync/pending-password-reset";
import type { SyncRecoveryKeyStepUp } from "../../sync/sync-api-client";
import type { SettingsViewData } from "../../services/settings-view-service";
import type {
  BackupSyncDeviceListItemView,
  BackupSyncErrorPresentation,
  BackupSyncSetupPresentation,
} from "../../services/backup-sync-view-service";
import type { ResolvedBillingOffer } from "../../services/offers-service";
import type {
  DataSharingConsentViewData,
  DataSharingConsentWithdrawalViewData,
} from "../../services/data-sharing-consent-service";
import { DataSharingConsentDialog } from "./backup-sync/DataSharingConsentDialog";
import { DataSharingConsentWithdrawalSection } from "./backup-sync/DataSharingConsentWithdrawalSection";
import { AppButton } from "../components/AppButton";
import { StatusBanner } from "../components/StatusBanner";
import {
  revealChildAboveKeyboard,
  ScreenScaffold,
  scrollChildIntoView,
} from "../components/ScreenScaffold";
import { InlineBackButton } from "../components/InlineBackButton";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { FeatureCard } from "../components/FeatureCard";
import { JoinResultSection, type JoinResultSectionProps } from "./backup-sync/JoinResultSection";
import { SettingsSyncSetupSection } from "./backup-sync/SettingsSyncSetupSection";
import type { AccountChangeRecoveryOffer } from "./backup-sync/SettingsSyncSetupSection";
import { SettingsPartnerAccessSection } from "./backup-sync/SettingsPartnerAccessSection";
import { SettingsSyncDevicesSection } from "./backup-sync/SettingsSyncDevicesSection";
import {
  BackupSyncCurrentPhraseSection,
  type BackupSyncCurrentPhraseSectionProps,
} from "./backup-sync/BackupSyncCurrentPhraseSection";
import { FirstPhraseSection, type FirstPhraseSectionProps } from "./backup-sync/FirstPhraseSection";
import { RestartSection, type RestartSectionProps } from "./backup-sync/RestartScreen";
import { BackupSyncRecoveryKeyStepUpSection } from "./backup-sync/BackupSyncRecoveryKeyStepUpSection";
import { BackupSyncTOTPChallengeSection } from "./backup-sync/BackupSyncTOTPChallengeSection";
import type { RecoveryKeyStepUpPrompt } from "./backup-sync/useBackupSyncActions";
import { GuestUpgradeSection } from "./backup-sync/GuestUpgradeSection";
import type { SyncPreferencesRecord } from "../../sync/sync-contract";
import type { PartnerCopy } from "../../i18n/partner-copy";
import type {
  ManagedCloudPartnerAccessLevel,
  ManagedCloudPartnerAccessOverview,
} from "../../sync/managed-cloud-api-client";

/** A button that opens a screen in place of this one. */
type InPlaceEntry = {
  hint: string;
  isDisabled: boolean;
  label: string;
  onOpen: () => void;
};

export type BackupSyncFlowScreenProps = {
  joinResult: JoinResultSectionProps | null;
  ownCodeEntry: InPlaceEntry | null;
  // `phraseNotice`: what became of the recovery phrase, until the person has read it there.
  signedDevicesEntry: (InPlaceEntry & { notice: string; phraseNotice: string }) | null;
  firstPhraseEntry: FirstPhraseSectionProps | null;
  restartEntry: RestartSectionProps | null;
  authLoginValue: string;
  authPasswordValue: string;
  billingOffers: ResolvedBillingOffer[];
  confirmActionLabel: string;
  dataSharingConsent: DataSharingConsentViewData | null;
  onAnswerDataSharingConsent: (accepted: boolean) => void;
  dataSharingConsentWithdrawal: {
    viewData: DataSharingConsentWithdrawalViewData;
    hasConsent: boolean;
    statusMessage: string;
    errorMessage: string;
    isBusy: boolean;
    needsSignIn: boolean;
  };
  onWithdrawDataSharingConsent: () => void | Promise<void>;
  deviceErrorMessage: string;
  deviceListItems: BackupSyncDeviceListItemView[] | null;
  deviceStatusMessage: string;
  errorPresentation: BackupSyncErrorPresentation;
  generatedAccountLogin: string;
  generatedRecoveryCode: string;
  generatedRecoveryPhrase: string;
  hasSyncSession: boolean;
  hasStoredSyncSecrets: boolean;
  isDeviceBusy: boolean;
  isExportingRecoveryPhrase: boolean;
  isGuestPartner: boolean;
  isPartnerBusy: boolean;
  isPreparing: boolean;
  isRotatingRecoveryPhrase: boolean;
  guestUpgradeFormErrorMessage: string;
  guestUpgradeGeneratedAccountLogin: string;
  guestUpgradeGeneratedRecoveryCode: string;
  guestUpgradeIsFormOpen: boolean;
  guestUpgradeIsSubmitting: boolean;
  guestUpgradeNudgeMessage: string;
  guestUpgradePasswordValue: string;
  onAcknowledgeRecoveryCode: () => void;
  onAcknowledgeRecoveryPhrase: () => void;
  onAuthLoginChange: (value: string) => void;
  onAuthPasswordChange: (value: string) => void;
  onDisconnect: () => void | Promise<void>;
  onDeleteAccount: () => void | Promise<void>;
  onDeviceLabelChange: (value: string) => void;
  onDismissOffer: (offerID: string) => void | Promise<void>;
  onEndpointChange: (value: string) => void;
  onExportRecoveryPhrase: () => void | Promise<void>;
  onGuestUpgradeAcknowledgeRecoveryCode: () => void;
  onGuestUpgradeCancelForm: () => void;
  onGuestUpgradePasswordChange: (value: string) => void;
  onGuestUpgradeSubmitForm: () => void | Promise<void>;
  onGuestUpgradeTapKeepAccess: () => void | Promise<void>;
  onIssuePartnerInvite: () => void | Promise<void>;
  onLoadDevices: () => void | Promise<void>;
  onLogin: () => void | Promise<void>;
  onModeSelect: (value: SyncPreferencesRecord["mode"]) => void;
  onOfferCTAPress: (offer: ResolvedBillingOffer) => void;
  onPartnerAccessLevelChange: (value: ManagedCloudPartnerAccessLevel) => void;
  onPartnerAcceptInvite: () => void | Promise<void>;
  onPartnerAcceptInviteAsGuest: () => void | Promise<void>;
  onPartnerChooseSignIn: () => void;
  onPartnerRevokeGrant: (grantID: string) => void | Promise<void>;
  onPartnerRevokeInvite: (inviteID: string) => void | Promise<void>;
  onPartnerOpenGrant: (grantID: string) => void | Promise<void>;
  onPrepare: () => void | Promise<void>;
  onRecoverAccess: () => void | Promise<void>;
  onRetryPlanCheck: () => unknown;
  onRecoveryPhraseChange: (value: string) => void;
  onRegister: () => void | Promise<void>;
  onRemoveDevice: (deviceID: string) => void | Promise<void>;
  onRestore: () => void | Promise<void>;
  onSyncNow: () => void | Promise<void>;
  presentation: BackupSyncSetupPresentation;
  partnerCopy: PartnerCopy;
  partnerErrorMessage: string;
  partnerInviteAccessLevel: ManagedCloudPartnerAccessLevel;
  partnerInviteLink: string;
  partnerLocale?: string | undefined;
  partnerOverview: ManagedCloudPartnerAccessOverview | null;
  partnerReshareRequiredGrantIDs: string[];
  pendingPartnerInviteToken: string;
  isPartnerInviteReplaced: boolean;
  preferences: SyncPreferencesRecord;
  recoveryPhraseValue: string;
  showDeviceSection: boolean;
  showPartnerOwnerControls: boolean;
  showPartnerSection: boolean;
  partnerStatusMessage: string;
  statusMessage: string;
  statusTone: "success" | "info" | "error";
  // Pending TOTP challenge from login; non-null only between password
  // verification and code completion. The flow swaps the setup section for a
  // dedicated challenge form while it is present.
  pendingTOTPChallenge: {
    challengeID: string;
    challengeExpiresAt: string;
  } | null;
  totpChallengeCode: string;
  onTOTPChallengeCodeChange: (value: string) => void;
  onSubmitTOTPChallenge: () => void | Promise<void>;
  onCancelTOTPChallenge: () => void;
  currentPhraseEntry: BackupSyncCurrentPhraseSectionProps | null;
  recoveryKeyStepUpPrompt: RecoveryKeyStepUpPrompt | null;
  isSyncingNow: boolean;
  onSubmitRecoveryKeyStepUp: (
    stepUp: SyncRecoveryKeyStepUp,
  ) => void | Promise<void>;
  onCancelRecoveryKeyStepUp: () => void;
  accountDeletionStepUpPrompt: RecoveryKeyStepUpPrompt | null;
  accountDeletionStepUpMode: SyncPreferencesRecord["mode"] | null;
  isDeletingAccount: boolean;
  onSubmitAccountDeletionStepUp: (
    stepUp: SyncRecoveryKeyStepUp,
  ) => void | Promise<void>;
  onCancelAccountDeletionStepUp: () => void;
  managedRecoveryRotationStepUpCopy: RecoveryKeyStepUpCopy;
  managedRecoveryRotationStepUpPrompt: RecoveryKeyStepUpPrompt | null;
  accountChangeRecovery: AccountChangeRecoveryOffer;
  onSubmitManagedRecoveryRotationStepUp: (
    stepUp: SyncRecoveryKeyStepUp,
  ) => void | Promise<void>;
  onCancelManagedRecoveryRotationStepUp: () => void;
  deviceRemovalStepUpCopy: RecoveryKeyStepUpCopy;
  deviceRemovalStepUpPrompt: RecoveryKeyStepUpPrompt | null;
  onSubmitDeviceRemovalStepUp: (
    stepUp: SyncRecoveryKeyStepUp,
  ) => void | Promise<void>;
  onCancelDeviceRemovalStepUp: () => void;
  pendingReset: PendingPasswordReset | null;
  pendingDeletion: PendingAccountDeletion | null;
  viewData: SettingsViewData["account"];
  backIcon?: "arrow-left" | "edit-3" | undefined;
  backLabel?: string;
  onBack?: (() => void | Promise<void>) | undefined;
  showStandaloneHeader?: boolean;
};

export function BackupSyncFlowScreen({
  joinResult,
  ownCodeEntry,
  signedDevicesEntry,
  firstPhraseEntry,
  restartEntry,
  authLoginValue,
  authPasswordValue,
  billingOffers,
  confirmActionLabel,
  dataSharingConsent,
  onAnswerDataSharingConsent,
  dataSharingConsentWithdrawal,
  onWithdrawDataSharingConsent,
  deviceErrorMessage,
  deviceListItems,
  deviceStatusMessage,
  errorPresentation,
  generatedAccountLogin,
  generatedRecoveryCode,
  generatedRecoveryPhrase,
  hasSyncSession,
  hasStoredSyncSecrets,
  isDeviceBusy,
  isExportingRecoveryPhrase,
  isGuestPartner,
  isPartnerBusy,
  isPreparing,
  isRotatingRecoveryPhrase,
  guestUpgradeGeneratedAccountLogin,
  guestUpgradeFormErrorMessage,
  guestUpgradeGeneratedRecoveryCode,
  guestUpgradeIsFormOpen,
  guestUpgradeIsSubmitting,
  guestUpgradeNudgeMessage,
  guestUpgradePasswordValue,
  onAcknowledgeRecoveryCode,
  onAcknowledgeRecoveryPhrase,
  onAuthLoginChange,
  onAuthPasswordChange,
  onDisconnect,
  onDeleteAccount,
  onDeviceLabelChange,
  onDismissOffer,
  onEndpointChange,
  onExportRecoveryPhrase,
  onGuestUpgradeAcknowledgeRecoveryCode,
  onGuestUpgradeCancelForm,
  onGuestUpgradePasswordChange,
  onGuestUpgradeSubmitForm,
  onGuestUpgradeTapKeepAccess,
  onIssuePartnerInvite,
  onLoadDevices,
  onLogin,
  onModeSelect,
  onOfferCTAPress,
  onPartnerAccessLevelChange,
  onPartnerAcceptInvite,
  onPartnerAcceptInviteAsGuest,
  onPartnerChooseSignIn,
  onPartnerOpenGrant,
  onPartnerRevokeGrant,
  onPartnerRevokeInvite,
  onPrepare,
  onRecoverAccess,
  onRetryPlanCheck,
  onRecoveryPhraseChange,
  onRegister,
  onRemoveDevice,
  onRestore,
  onSyncNow,
  presentation,
  partnerCopy,
  partnerErrorMessage,
  partnerInviteAccessLevel,
  partnerInviteLink,
  partnerLocale,
  partnerOverview,
  partnerReshareRequiredGrantIDs,
  pendingPartnerInviteToken,
  isPartnerInviteReplaced,
  preferences,
  recoveryPhraseValue,
  showDeviceSection,
  showPartnerOwnerControls,
  showPartnerSection,
  partnerStatusMessage,
  statusMessage,
  statusTone,
  pendingTOTPChallenge,
  totpChallengeCode,
  onTOTPChallengeCodeChange,
  onSubmitTOTPChallenge,
  onCancelTOTPChallenge,
  currentPhraseEntry,
  recoveryKeyStepUpPrompt,
  isSyncingNow,
  onSubmitRecoveryKeyStepUp,
  onCancelRecoveryKeyStepUp,
  accountDeletionStepUpPrompt,
  accountDeletionStepUpMode,
  isDeletingAccount,
  onSubmitAccountDeletionStepUp,
  onCancelAccountDeletionStepUp,
  managedRecoveryRotationStepUpCopy,
  managedRecoveryRotationStepUpPrompt,
  accountChangeRecovery,
  onSubmitManagedRecoveryRotationStepUp,
  onCancelManagedRecoveryRotationStepUp,
  deviceRemovalStepUpCopy,
  deviceRemovalStepUpPrompt,
  onSubmitDeviceRemovalStepUp,
  onCancelDeviceRemovalStepUp,
  pendingReset,
  pendingDeletion,
  viewData,
  backIcon,
  backLabel,
  onBack,
  showStandaloneHeader = true,
}: BackupSyncFlowScreenProps) {
  const router = useRouter();
  const { language } = useAppPreferences();
  const accountSecurityCopy = selectAccountSecurityCopy(language);
  const pendingResetCopy = selectPendingResetCopy(language);
  const waiting = waitingKind(pendingReset, pendingDeletion);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const totpCopy = selectTOTPCopy(language);
  const deviceCopy = getDeviceCopy(language);
  // A buffered partner invite token means the partner arrived via the invite
  // link and needs the accept UI immediately — it must not sit behind the
  // same manual "Advanced" toggle as the unrelated account-security link and
  // device list. This is sticky rather than a live read of
  // pendingPartnerInviteToken: accepting clears the token as its very first
  // step (see useBackupSyncPartnerAccess), and the section must stay open
  // afterward to show the success banner and the newly visible grant instead
  // of collapsing the moment accept succeeds. With no buffered token this
  // never latches, so every other reason the section might want to render
  // (owner controls, an issued invite link, invite/grant history) still
  // stays behind the toggle exactly as before.
  const [hasShownPartnerSectionForToken, setHasShownPartnerSectionForToken] =
    useState(() => pendingPartnerInviteToken.length > 0);
  useEffect(() => {
    if (pendingPartnerInviteToken.length > 0) {
      setHasShownPartnerSectionForToken(true);
    }
  }, [pendingPartnerInviteToken]);
  const shouldShowPartnerSection =
    showPartnerSection && (advancedOpen || hasShownPartnerSectionForToken);
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const scrollContentRef = useRef<HostInstance>(null);
  const [accountFocusRequest, setAccountFocusRequest] = useState(0);
  function handlePartnerChooseSignIn() {
    onPartnerChooseSignIn();
    setAccountFocusRequest((request) => request + 1);
  }
  function revealAccountStep(accountStep: HostInstance | null) {
    scrollChildIntoView(scrollViewRef.current, scrollContentRef.current, accountStep);
  }
  function revealAboveKeyboard(target: HostInstance | null) {
    revealChildAboveKeyboard(scrollViewRef.current, scrollContentRef.current, target);
  }
  const partnerSection = shouldShowPartnerSection ? (
    <SettingsPartnerAccessSection
      key="partner-access"
      copy={partnerCopy}
      errorMessage={partnerErrorMessage}
      hasManagedSession={hasSyncSession && presentation.isManaged}
      inviteAccessLevel={partnerInviteAccessLevel}
      inviteLink={partnerInviteLink}
      inviteReplaced={isPartnerInviteReplaced}
      isBusy={isPartnerBusy}
      locale={partnerLocale}
      onAcceptInvite={onPartnerAcceptInvite}
      onAcceptInviteAsGuest={onPartnerAcceptInviteAsGuest}
      onAccessLevelChange={onPartnerAccessLevelChange}
      onChooseSignIn={handlePartnerChooseSignIn}
      onIssueInvite={onIssuePartnerInvite}
      onOpenGrant={onPartnerOpenGrant}
      onRevokeGrant={onPartnerRevokeGrant}
      onRevokeInvite={onPartnerRevokeInvite}
      overview={partnerOverview}
      pendingInviteToken={pendingPartnerInviteToken}
      reshareRequiredGrantIDs={partnerReshareRequiredGrantIDs}
      showOwnerControls={showPartnerOwnerControls}
      statusMessage={partnerStatusMessage}
    />
  ) : null;
  // Arriving through an invite link, the accept card is the reason the
  // screen opened: it leads instead of trailing the setup steps (APP-107).
  const partnerSectionLeads = hasShownPartnerSectionForToken;
  return (
    <ScreenScaffold
      contentRef={scrollContentRef}
      description={viewData.subtitle}
      scrollViewRef={scrollViewRef}
      topAccessory={
        showStandaloneHeader && onBack && backLabel ? (
          <InlineBackButton
            icon={backIcon}
            label={backLabel}
            onPress={onBack}
            testID="backup-sync-back-button"
          />
        ) : undefined
      }
      title={viewData.title}
    >
      {waiting ? (
        <>
          <StatusBanner
            message={waitingWarning(
              pendingResetCopy,
              pendingReset,
              pendingDeletion,
              language,
            )}
            testID="backup-sync-pending-reset-banner"
            tone="error"
          />
          <AppButton
            label={
              selectWaitingCopy(pendingResetCopy, language, waiting)
                .openSecurityLabel
            }
            onPress={() => router.push("/sync-account-security")}
            testID="backup-sync-pending-reset-link"
          />
        </>
      ) : null}
      {pendingTOTPChallenge ? (
        <BackupSyncTOTPChallengeSection
          challengeExpiresAt={pendingTOTPChallenge.challengeExpiresAt}
          code={totpChallengeCode}
          copy={totpCopy}
          errorMessage={errorPresentation.accountMessage}
          onCancel={onCancelTOTPChallenge}
          onCodeChange={onTOTPChallengeCodeChange}
          onSubmit={onSubmitTOTPChallenge}
        />
      ) : null}
      {joinResult ? <JoinResultSection {...joinResult} /> : null}
      {partnerSectionLeads ? partnerSection : null}
      <SettingsSyncSetupSection
        existingBackupHint={getExistingBackupCopy(language).restoreInsteadHint}
        accountFocusRequest={accountFocusRequest}
        onRevealAccountStep={revealAccountStep}
        onRevealAboveKeyboard={revealAboveKeyboard}
        currentPhraseEntry={
          <>
            {currentPhraseEntry ? (
              <BackupSyncCurrentPhraseSection {...currentPhraseEntry} />
            ) : null}
            {firstPhraseEntry ? <FirstPhraseSection {...firstPhraseEntry} /> : null}
          </>
        }
        restartOffer={restartEntry ? <RestartSection {...restartEntry} /> : null}
        uploadStepUp={
          recoveryKeyStepUpPrompt ? (
            <BackupSyncRecoveryKeyStepUpSection
              copy={selectRecoveryKeyStepUpCopy(language)}
              isBusy={isSyncingNow}
              onCancel={onCancelRecoveryKeyStepUp}
              onSubmit={onSubmitRecoveryKeyStepUp}
              prompt={recoveryKeyStepUpPrompt}
            />
          ) : null
        }
        accountDeletionStepUp={
          accountDeletionStepUpPrompt ? (
            <BackupSyncRecoveryKeyStepUpSection
              copy={selectAccountDeletionStepUpCopy(
                language,
                accountDeletionStepUpMode,
              )}
              isBusy={isDeletingAccount}
              onCancel={onCancelAccountDeletionStepUp}
              onSubmit={onSubmitAccountDeletionStepUp}
              prompt={accountDeletionStepUpPrompt}
              testIDPrefix="sync-delete-account-stepup"
            />
          ) : null
        }
        accountChangeRecovery={accountChangeRecovery}
        recoveryRotationStepUp={
          managedRecoveryRotationStepUpPrompt ? (
            <BackupSyncRecoveryKeyStepUpSection
              copy={managedRecoveryRotationStepUpCopy}
              isBusy={isPreparing || isRotatingRecoveryPhrase}
              onCancel={onCancelManagedRecoveryRotationStepUp}
              onSubmit={onSubmitManagedRecoveryRotationStepUp}
              prompt={managedRecoveryRotationStepUpPrompt}
              testIDPrefix="sync-recovery-rotation-stepup"
            />
          ) : null
        }
        authLoginValue={authLoginValue}
        authPasswordValue={authPasswordValue}
        billingOffers={billingOffers}
        confirmActionLabel={confirmActionLabel}
        errorPresentation={errorPresentation}
        generatedAccountLogin={generatedAccountLogin}
        generatedRecoveryCode={generatedRecoveryCode}
        generatedRecoveryPhrase={generatedRecoveryPhrase}
        hasSyncSession={hasSyncSession}
        hasStoredSyncSecrets={hasStoredSyncSecrets}
        isExportingRecoveryPhrase={isExportingRecoveryPhrase}
        isPreparing={isPreparing}
        onAcknowledgeRecoveryCode={onAcknowledgeRecoveryCode}
        onAcknowledgeRecoveryPhrase={onAcknowledgeRecoveryPhrase}
        onAuthLoginChange={onAuthLoginChange}
        onAuthPasswordChange={onAuthPasswordChange}
        onDisconnect={onDisconnect}
        onDeleteAccount={onDeleteAccount}
        onDeviceLabelChange={onDeviceLabelChange}
        onDismissOffer={onDismissOffer}
        onEndpointChange={onEndpointChange}
        onExportRecoveryPhrase={onExportRecoveryPhrase}
        onLogin={onLogin}
        onModeSelect={onModeSelect}
        onOfferCTAPress={onOfferCTAPress}
        onPrepare={onPrepare}
        onRecoverAccess={onRecoverAccess}
        onRetryPlanCheck={onRetryPlanCheck}
        onRecoveryPhraseChange={onRecoveryPhraseChange}
        onRegister={onRegister}
        onRestore={onRestore}
        onSyncNow={onSyncNow}
        presentation={presentation}
        preferences={preferences}
        recoveryPhraseValue={recoveryPhraseValue}
        showCardHeader={!showStandaloneHeader}
        statusMessage={statusMessage}
        statusTone={statusTone}
        viewData={viewData}
      />
      {signedDevicesEntry ? (
        <FeatureCard description={signedDevicesEntry.hint}>
          <StatusBanner
            message={signedDevicesEntry.notice}
            testID="backup-sync-returned-key"
            tone="error"
          />
          <StatusBanner
            message={signedDevicesEntry.phraseNotice}
            testID="backup-sync-phrase-notice"
          />
          <AppButton
            disabled={signedDevicesEntry.isDisabled}
            label={signedDevicesEntry.label}
            onPress={signedDevicesEntry.onOpen}
            testID="backup-sync-signed-devices-button"
            variant="secondary"
          />
        </FeatureCard>
      ) : null}
      {ownCodeEntry ? (
        <FeatureCard description={ownCodeEntry.hint}>
          <AppButton
            disabled={ownCodeEntry.isDisabled}
            label={ownCodeEntry.label}
            onPress={ownCodeEntry.onOpen}
            testID="backup-sync-own-code-button"
            variant="secondary"
          />
        </FeatureCard>
      ) : null}
      <GuestUpgradeSection
        copy={partnerCopy}
        formErrorMessage={guestUpgradeFormErrorMessage}
        generatedAccountLogin={guestUpgradeGeneratedAccountLogin}
        generatedRecoveryCode={guestUpgradeGeneratedRecoveryCode}
        isFormOpen={guestUpgradeIsFormOpen}
        isGuestPartner={isGuestPartner}
        isSubmitting={guestUpgradeIsSubmitting}
        nudgeMessage={guestUpgradeNudgeMessage}
        onAcknowledgeRecoveryCode={onGuestUpgradeAcknowledgeRecoveryCode}
        onCancelForm={onGuestUpgradeCancelForm}
        onPasswordChange={onGuestUpgradePasswordChange}
        onSubmitForm={onGuestUpgradeSubmitForm}
        onTapKeepAccess={onGuestUpgradeTapKeepAccess}
        passwordValue={guestUpgradePasswordValue}
      />
      <DataSharingConsentWithdrawalSection
        errorMessage={dataSharingConsentWithdrawal.errorMessage}
        hasConsent={dataSharingConsentWithdrawal.hasConsent}
        isBusy={dataSharingConsentWithdrawal.isBusy}
        needsSignIn={dataSharingConsentWithdrawal.needsSignIn}
        onSignIn={() => setAccountFocusRequest((request) => request + 1)}
        onWithdraw={onWithdrawDataSharingConsent}
        statusMessage={dataSharingConsentWithdrawal.statusMessage}
        viewData={dataSharingConsentWithdrawal.viewData}
      />
      <AppButton
        label={`${viewData.advancedSectionLabel}  ${advancedOpen ? "▾" : "▸"}`}
        onPress={() => setAdvancedOpen((open) => !open)}
        testID="backup-sync-advanced-toggle"
        variant="secondary"
      />
      {advancedOpen ? (
        <>
          <AppButton
            label={accountSecurityCopy.title}
            onPress={() => router.push("/sync-account-security")}
            testID="backup-sync-account-security-link"
            variant="secondary"
          />
          {showDeviceSection ? (
            <SettingsSyncDevicesSection
              copy={deviceCopy}
              devices={deviceListItems}
              errorMessage={deviceErrorMessage}
              isBusy={isDeviceBusy}
              onLoadDevices={onLoadDevices}
              onRemoveDevice={onRemoveDevice}
              statusMessage={deviceStatusMessage}
              stepUp={
                deviceRemovalStepUpPrompt ? (
                  <BackupSyncRecoveryKeyStepUpSection
                    copy={deviceRemovalStepUpCopy}
                    isBusy={isDeviceBusy}
                    onCancel={onCancelDeviceRemovalStepUp}
                    onSubmit={onSubmitDeviceRemovalStepUp}
                    prompt={deviceRemovalStepUpPrompt}
                    testIDPrefix="sync-device-removal-stepup"
                  />
                ) : null
              }
            />
          ) : null}
        </>
      ) : null}
      {partnerSectionLeads ? null : partnerSection}
      <DataSharingConsentDialog
        consent={dataSharingConsent}
        onAnswer={onAnswerDataSharingConsent}
      />
    </ScreenScaffold>
  );
}
