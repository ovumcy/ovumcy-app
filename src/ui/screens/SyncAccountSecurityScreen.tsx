import { useRouter } from "expo-router";
import { ActivityIndicator, View } from "react-native";

import { selectAccountSecurityCopy } from "../../i18n/account-security-copy";
import { selectPendingResetCopy } from "../../i18n/pending-reset-copy";
import { selectTOTPCopy } from "../../i18n/totp-copy";
import { appStorage } from "../../services/app-bootstrap-service";
import type { SyncSecretStore } from "../../security/sync-secret-store";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import { syncSecretStore as defaultSyncSecretStore } from "../../sync/app-sync-service";
import { InlineBackButton } from "../components/InlineBackButton";
import { ScreenScaffold } from "../components/ScreenScaffold";
import { StatusBanner } from "../components/StatusBanner";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { PendingResetSection } from "./sync-account-security/PendingResetSection";
import { SyncAccountSecuritySection } from "./sync-account-security/SyncAccountSecuritySection";
import { useSyncAccountSecurityController } from "./sync-account-security/useSyncAccountSecurityController";

export type SyncAccountSecurityScreenProps = {
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore;
};

export function SyncAccountSecurityScreen({
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: SyncAccountSecurityScreenProps = {}) {
  const router = useRouter();
  const { language, colors } = useAppPreferences();
  const copy = selectAccountSecurityCopy(language);
  const totpCopy = selectTOTPCopy(language);
  const pendingResetCopy = selectPendingResetCopy(language);

  const controller = useSyncAccountSecurityController({
    storage,
    syncSecretStore,
  });

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/backup-sync");
    }
  };

  if (controller.isLoading) {
    return (
      <ScreenScaffold description={copy.subtitle} title={copy.title}>
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator
            accessibilityLabel={copy.title}
            accessibilityRole="progressbar"
            color={colors.accentText}
            size="large"
          />
        </View>
      </ScreenScaffold>
    );
  }

  return (
    <ScreenScaffold
      description={copy.subtitle}
      title={copy.title}
      topAccessory={
        <InlineBackButton
          label={copy.backLabel}
          onPress={goBack}
          testID="sync-account-security-back-button"
        />
      }
    >
      {controller.sessionChanged ? (
        // The info tone stays on screen; the success tone dismisses itself.
        <StatusBanner
          message={copy.sessionChangedMessage}
          testID="account-security-session-changed-banner"
          tone="info"
        />
      ) : null}
      <PendingResetSection
        code={controller.cancelResetCode}
        copy={pendingResetCopy}
        errorCode={controller.cancelResetErrorCode}
        isManaged={controller.isManaged}
        language={language}
        onCancelReset={controller.handleCancelPendingReset}
        onCodeChange={controller.setCancelResetCode}
        onPasswordChange={controller.setCancelResetPassword}
        onLookAgain={controller.handleLookAgain}
        outcome={controller.cancelResetOutcome}
        outcomeKind={controller.cancelResetOutcomeKind}
        password={controller.cancelResetPassword}
        pendingDeletion={controller.pendingDeletion}
        pendingReset={controller.pendingReset}
        securityCopy={copy}
        submitting={controller.cancelResetSubmitting}
        totpCopy={totpCopy}
      />
      <SyncAccountSecuritySection
        copy={copy}
        language={language}
        pendingResetCopy={pendingResetCopy}
        forgotCodeVisible={controller.forgotCodeVisible}
        forgotCode={controller.forgotCode}
        onForgotCodeChange={controller.setForgotCode}
        forgotHeld={controller.forgotHeld}
        revealedRecoveryCodeHeld={controller.revealedRecoveryCodeHeld}
        changeCurrentPassword={controller.changeCurrentPassword}
        onChangeCurrentPasswordChange={controller.setChangeCurrentPassword}
        changeNewPassword={controller.changeNewPassword}
        onChangeNewPasswordChange={controller.setChangeNewPassword}
        changeCode={controller.changeCode}
        onChangeCodeChange={controller.setChangeCode}
        changeCodeVisible={controller.changeCodeVisible}
        changeStatus={controller.changeStatus}
        changeErrorCode={controller.changeErrorCode}
        onChangePassword={controller.handleChangePassword}
        forgotLogin={controller.forgotLogin}
        onForgotLoginChange={controller.setForgotLogin}
        forgotRecoveryCode={controller.forgotRecoveryCode}
        onForgotRecoveryCodeChange={controller.setForgotRecoveryCode}
        forgotNewPassword={controller.forgotNewPassword}
        onForgotNewPasswordChange={controller.setForgotNewPassword}
        forgotStage={controller.forgotStage}
        forgotStatus={controller.forgotStatus}
        forgotErrorCode={controller.forgotErrorCode}
        forgotSignedOut={controller.forgotSignedOut}
        forgotResetTokenExpiresAt={controller.forgotResetTokenExpiresAt}
        onRequestReset={controller.handleRequestReset}
        onSubmitResetPassword={controller.handleSubmitResetPassword}
        onCancelForgot={controller.handleCancelForgot}
        regenerateSignedOut={controller.regenerateSignedOut}
        regeneratePassword={controller.regeneratePassword}
        onRegeneratePasswordChange={controller.setRegeneratePassword}
        regenerateCode={controller.regenerateCode}
        onRegenerateCodeChange={controller.setRegenerateCode}
        regenerateCodeVisible={controller.regenerateCodeVisible}
        regenerateStatus={controller.regenerateStatus}
        regenerateErrorCode={controller.regenerateErrorCode}
        onRegenerate={controller.handleRegenerate}
        revealedRecoveryCode={controller.revealedRecoveryCode}
        revealedRecoveryCodeFromTOTP={controller.revealedRecoveryCodeFromTOTP}
        revealedRecoveryCodeFromPasswordChange={
          controller.revealedRecoveryCodeFromPasswordChange
        }
        onAcknowledgeRecoveryCode={controller.handleAcknowledgeRecoveryCode}
        totpCopy={totpCopy}
        accountLogin={controller.accountLogin}
        isManaged={controller.isManaged}
        twoFactorEnabled={controller.twoFactorEnabled}
        totpMode={controller.totpMode}
        onTOTPModeChange={controller.handleTOTPModeChange}
        totpStage={controller.totpStage}
        totpEnrollPassword={controller.totpEnrollPassword}
        onTOTPEnrollPasswordChange={controller.setTotpEnrollPassword}
        totpEnrollment={controller.totpEnrollment}
        totpVerifyCode={controller.totpVerifyCode}
        onTOTPVerifyCodeChange={controller.setTotpVerifyCode}
        totpDisablePassword={controller.totpDisablePassword}
        onTOTPDisablePasswordChange={controller.setTotpDisablePassword}
        totpDisableCode={controller.totpDisableCode}
        onTOTPDisableCodeChange={controller.setTotpDisableCode}
        totpStatus={controller.totpStatus}
        totpErrorCode={controller.totpErrorCode}
        onStartTOTPEnrollment={controller.handleStartTOTPEnrollment}
        onVerifyTOTPEnrollment={controller.handleVerifyTOTPEnrollment}
        onDisableTOTP={controller.handleDisableTOTP}
        onCancelTOTPEnrollment={controller.handleCancelTOTPEnrollment}
      />
    </ScreenScaffold>
  );
}
