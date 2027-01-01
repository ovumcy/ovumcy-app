import {
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LockAwareModal } from "../../navigation/app-lock-context";

import type {
  AccountSecurityCopy,
} from "../../../i18n/account-security-copy";
import {
  withPendingResetTime,
  type PendingResetCopy,
} from "../../../i18n/pending-reset-copy";
import type { TOTPCopy } from "../../../i18n/totp-copy";
import type { InterfaceLanguage } from "../../../models/profile";
import type { PendingPasswordReset } from "../../../sync/pending-password-reset";
import type {
  ChangeSyncPasswordErrorCode,
  RegenerateSyncRecoveryCodeErrorCode,
  RequestSyncPasswordResetErrorCode,
  ResetSyncPasswordErrorCode,
} from "../../../sync/sync-account-recovery-service";
import type { SyncTOTPEnrollmentStart } from "../../../sync/sync-contract";
import { isSyncProofErrorCode } from "../../../sync/sync-proof-error";
import type {
  DisableTOTPErrorCode,
  StartTOTPEnrollmentErrorCode,
  VerifyTOTPEnrollmentErrorCode,
} from "../../../sync/sync-totp-service";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import {
  oneTimeCodeInputProps,
  recoveryPhraseInputProps,
} from "../../components/private-input-props";
import { FeatureCard } from "../../components/FeatureCard";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import { TOTPAuthenticatorHandoffButton } from "./TOTPAuthenticatorHandoffButton";
import type {
  SyncAccountSecurityForgotStage,
  SyncAccountSecurityStatus,
  SyncAccountSecurityTOTPMode,
  SyncAccountSecurityTOTPStage,
  ChangePasswordResponseLostErrorCode,
  RegenerateResponseLostErrorCode,
  ResetPasswordResponseLostErrorCode,
  TOTPRecoveryCodeLostErrorCode,
} from "./useSyncAccountSecurityController";

type AnyErrorCode =
  | ChangeSyncPasswordErrorCode
  | RegenerateSyncRecoveryCodeErrorCode
  | RequestSyncPasswordResetErrorCode
  | ResetSyncPasswordErrorCode;

type TOTPErrorCode =
  | StartTOTPEnrollmentErrorCode
  | VerifyTOTPEnrollmentErrorCode
  | DisableTOTPErrorCode
  | TOTPRecoveryCodeLostErrorCode;

export type SyncAccountSecuritySectionProps = {
  copy: AccountSecurityCopy;

  changeCurrentPassword: string;
  onChangeCurrentPasswordChange: (value: string) => void;
  changeNewPassword: string;
  onChangeNewPasswordChange: (value: string) => void;
  changeCode: string;
  onChangeCodeChange: (value: string) => void;
  changeCodeVisible: boolean;
  changeStatus: SyncAccountSecurityStatus;
  changeErrorCode:
    | ChangeSyncPasswordErrorCode
    | ChangePasswordResponseLostErrorCode
    | null;
  onChangePassword: () => void | Promise<void>;

  forgotLogin: string;
  onForgotLoginChange: (value: string) => void;
  forgotRecoveryCode: string;
  onForgotRecoveryCodeChange: (value: string) => void;
  forgotNewPassword: string;
  onForgotNewPasswordChange: (value: string) => void;
  forgotStage: SyncAccountSecurityForgotStage;
  forgotStatus: SyncAccountSecurityStatus;
  forgotErrorCode:
    | RequestSyncPasswordResetErrorCode
    | ResetSyncPasswordErrorCode
    | ResetPasswordResponseLostErrorCode
    | null;
  forgotSignedOut: boolean;
  forgotResetTokenExpiresAt: string;
  language: InterfaceLanguage;
  pendingResetCopy: PendingResetCopy;
  forgotCodeVisible: boolean;
  forgotCode: string;
  onForgotCodeChange: (value: string) => void;
  forgotHeld: PendingPasswordReset | null;
  revealedRecoveryCodeHeld: boolean;
  onRequestReset: () => void | Promise<void>;
  onSubmitResetPassword: () => void | Promise<void>;
  onCancelForgot: () => void;

  regenerateSignedOut: boolean;
  regeneratePassword: string;
  onRegeneratePasswordChange: (value: string) => void;
  regenerateCode: string;
  onRegenerateCodeChange: (value: string) => void;
  regenerateCodeVisible: boolean;
  regenerateStatus: SyncAccountSecurityStatus;
  regenerateErrorCode:
    | RegenerateSyncRecoveryCodeErrorCode
    | RegenerateResponseLostErrorCode
    | null;
  onRegenerate: () => void | Promise<void>;

  revealedRecoveryCode: string;
  revealedRecoveryCodeFromTOTP: boolean;
  revealedRecoveryCodeFromPasswordChange: boolean;
  onAcknowledgeRecoveryCode: () => void;

  totpCopy: TOTPCopy;
  totpMode: SyncAccountSecurityTOTPMode;
  onTOTPModeChange: (mode: SyncAccountSecurityTOTPMode) => void;
  totpStage: SyncAccountSecurityTOTPStage;
  totpEnrollPassword: string;
  onTOTPEnrollPasswordChange: (value: string) => void;
  totpEnrollment: SyncTOTPEnrollmentStart | null;
  totpVerifyCode: string;
  onTOTPVerifyCodeChange: (value: string) => void;
  totpDisablePassword: string;
  onTOTPDisablePasswordChange: (value: string) => void;
  totpDisableCode: string;
  onTOTPDisableCodeChange: (value: string) => void;
  accountLogin: string | null;
  isManaged: boolean;
  twoFactorEnabled: boolean | null;
  totpStatus: SyncAccountSecurityStatus;
  totpErrorCode: TOTPErrorCode | null;
  onStartTOTPEnrollment: () => void | Promise<void>;
  onVerifyTOTPEnrollment: () => void | Promise<void>;
  onDisableTOTP: () => void | Promise<void>;
  onCancelTOTPEnrollment: () => void;
};

function ignoreRequestClose() {}

// FIX 7.2: when a flow is rate-limited the backend wants the user to pause, so
// the submit affordance is briefly disabled in addition to showing the distinct
// wait message. The controller clears a rate_limited error on the next input
// edit or submit, which re-enables the button — no countdown is needed.
function isRateLimited(
  code:
    | AnyErrorCode
    | TOTPErrorCode
    | RegenerateResponseLostErrorCode
    | ChangePasswordResponseLostErrorCode
    | ResetPasswordResponseLostErrorCode
    | null,
): boolean {
  return code === "rate_limited";
}

export function SyncAccountSecuritySection({
  copy,
  changeCurrentPassword,
  onChangeCurrentPasswordChange,
  changeNewPassword,
  onChangeNewPasswordChange,
  changeCode,
  onChangeCodeChange,
  changeCodeVisible,
  changeStatus,
  changeErrorCode,
  onChangePassword,
  forgotLogin,
  onForgotLoginChange,
  forgotRecoveryCode,
  onForgotRecoveryCodeChange,
  forgotNewPassword,
  onForgotNewPasswordChange,
  forgotStage,
  forgotStatus,
  forgotErrorCode,
  forgotSignedOut,
  forgotResetTokenExpiresAt,
  language,
  pendingResetCopy,
  forgotCodeVisible,
  forgotCode,
  onForgotCodeChange,
  forgotHeld,
  revealedRecoveryCodeHeld,
  onRequestReset,
  onSubmitResetPassword,
  onCancelForgot,
  regenerateSignedOut,
  regeneratePassword,
  onRegeneratePasswordChange,
  regenerateCode,
  onRegenerateCodeChange,
  regenerateCodeVisible,
  regenerateStatus,
  regenerateErrorCode,
  onRegenerate,
  revealedRecoveryCode,
  revealedRecoveryCodeFromTOTP,
  revealedRecoveryCodeFromPasswordChange,
  onAcknowledgeRecoveryCode,
  totpCopy,
  totpMode,
  onTOTPModeChange,
  totpStage,
  totpEnrollPassword,
  onTOTPEnrollPasswordChange,
  totpEnrollment,
  totpVerifyCode,
  onTOTPVerifyCodeChange,
  totpDisablePassword,
  onTOTPDisablePasswordChange,
  totpDisableCode,
  onTOTPDisableCodeChange,
  accountLogin,
  isManaged,
  twoFactorEnabled,
  totpStatus,
  totpErrorCode,
  onStartTOTPEnrollment,
  onVerifyTOTPEnrollment,
  onDisableTOTP,
  onCancelTOTPEnrollment,
}: SyncAccountSecuritySectionProps) {
  const styles = useThemedStyles(createStyles);
  const isRevealVisible = revealedRecoveryCode.length > 0;
  const forgotLoginLabel = isManaged
    ? copy.forgotPassword.managedLoginLabel
    : copy.forgotPassword.loginLabel;

  return (
    <View style={styles.stack}>
      {accountLogin !== null ? (
        <FeatureCard title={copy.accountId.title}>
          <Text style={styles.helperText}>{copy.accountId.hint}</Text>
          <Text
            selectable={false}
            style={styles.fieldLabel}
            testID="account-security-account-id"
          >
            {accountLogin}
          </Text>
        </FeatureCard>
      ) : null}
      <FeatureCard title={copy.changePassword.title}>
        <Text style={styles.helperText}>{copy.changePassword.hint}</Text>
        <Text style={styles.fieldLabel}>
          {copy.changePassword.currentPasswordLabel}
        </Text>
        <AppTextInput
          accessibilityLabel={copy.changePassword.currentPasswordLabel}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={onChangeCurrentPasswordChange}
          secureTextEntry
          style={styles.input}
          testID="account-security-change-current-password"
          value={changeCurrentPassword}
        />
        <Text style={styles.fieldLabel}>
          {copy.changePassword.newPasswordLabel}
        </Text>
        <AppTextInput
          accessibilityLabel={copy.changePassword.newPasswordLabel}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={onChangeNewPasswordChange}
          secureTextEntry
          style={styles.input}
          testID="account-security-change-new-password"
          value={changeNewPassword}
        />
        {changeCodeVisible ? (
          <>
            <Text style={styles.fieldLabel}>{copy.regenerate.codeLabel}</Text>
            <AppTextInput
              accessibilityLabel={copy.regenerate.codeLabel}
              {...oneTimeCodeInputProps}
              onChangeText={onChangeCodeChange}
              style={styles.input}
              testID="account-security-change-code"
              value={changeCode}
            />
          </>
        ) : null}
        {changeErrorCode ? (
          <StatusBanner
            message={resolveChangeErrorMessage(copy, totpCopy, changeErrorCode)}
            testID="account-security-change-error-banner"
            tone="error"
          />
        ) : null}
        {changeStatus === "success" ? (
          <StatusBanner
            message={copy.changePassword.successMessage}
            testID="account-security-change-success-banner"
            tone="success"
          />
        ) : null}
        <AppButton
          disabled={changeStatus === "submitting" || isRateLimited(changeErrorCode)}
          label={copy.changePassword.submitLabel}
          onPress={onChangePassword}
          testID="account-security-change-submit"
        />
      </FeatureCard>

      <FeatureCard title={copy.forgotPassword.title}>
        {forgotStage === "credentials" ? (
          <>
            <Text style={styles.helperText}>{copy.forgotPassword.hint}</Text>
            <Text style={styles.fieldLabel}>{forgotLoginLabel}</Text>
            <AppTextInput
              accessibilityLabel={forgotLoginLabel}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType={isManaged ? "default" : "email-address"}
              onChangeText={onForgotLoginChange}
              style={styles.input}
              testID="account-security-forgot-login"
              value={forgotLogin}
            />
            <Text style={styles.fieldLabel}>
              {copy.forgotPassword.recoveryCodeLabel}
            </Text>
            <AppTextInput
              accessibilityLabel={copy.forgotPassword.recoveryCodeLabel}
              {...recoveryPhraseInputProps}
              onChangeText={onForgotRecoveryCodeChange}
              style={styles.input}
              testID="account-security-forgot-recovery-code"
              value={forgotRecoveryCode}
            />
            {forgotErrorCode ? (
              <StatusBanner
                message={resolveForgotErrorMessage(
                  copy,
                  totpCopy,
                  forgotErrorCode,
                )}
                testID="account-security-forgot-error-banner"
                tone="error"
              />
            ) : null}
            <AppButton
              disabled={
                forgotStatus === "submitting" || isRateLimited(forgotErrorCode)
              }
              label={copy.forgotPassword.submitLabel}
              onPress={onRequestReset}
              testID="account-security-forgot-submit"
            />
          </>
        ) : forgotStage === "new_password" ? (
          <>
            <Text style={styles.subheading}>
              {copy.forgotPassword.stageTwoTitle}
            </Text>
            <Text style={styles.helperText}>
              {forgotCodeVisible
                ? pendingResetCopy.codeChoiceHint
                : copy.forgotPassword.stageTwoHint}
            </Text>
            {forgotResetTokenExpiresAt ? (
              <Text style={styles.helperText}>
                {forgotResetTokenExpiresAt}
              </Text>
            ) : null}
            <Text style={styles.fieldLabel}>
              {copy.forgotPassword.newPasswordLabel}
            </Text>
            <AppTextInput
              accessibilityLabel={copy.forgotPassword.newPasswordLabel}
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={onForgotNewPasswordChange}
              secureTextEntry
              style={styles.input}
              testID="account-security-forgot-new-password"
              value={forgotNewPassword}
            />
            {forgotCodeVisible ? (
              <>
                <Text style={styles.fieldLabel}>
                  {copy.regenerate.codeLabel}
                </Text>
                <AppTextInput
                  accessibilityLabel={copy.regenerate.codeLabel}
                  {...oneTimeCodeInputProps}
                  onChangeText={onForgotCodeChange}
                  style={styles.input}
                  testID="account-security-forgot-code"
                  value={forgotCode}
                />
              </>
            ) : null}
            {forgotErrorCode ? (
              <StatusBanner
                message={resolveForgotErrorMessage(
                  copy,
                  totpCopy,
                  forgotErrorCode,
                )}
                testID="account-security-forgot-error-banner"
                tone="error"
              />
            ) : null}
            <AppButton
              disabled={
                forgotStatus === "submitting" || isRateLimited(forgotErrorCode)
              }
              label={copy.forgotPassword.submitResetLabel}
              onPress={onSubmitResetPassword}
              testID="account-security-forgot-reset-submit"
            />
            <AppButton
              label={copy.forgotPassword.cancelLabel}
              onPress={onCancelForgot}
              testID="account-security-forgot-cancel"
              variant="secondary"
            />
          </>
        ) : forgotStage === "held" ? (
          // The info tone stays on screen; the success tone dismisses itself.
          <StatusBanner
            message={withPendingResetTime(
              pendingResetCopy.heldMessage,
              pendingResetCopy,
              forgotHeld?.effectiveAt ?? null,
              language,
            )}
            testID="account-security-forgot-held-banner"
            tone="info"
          />
        ) : (
          <>
            <StatusBanner
              message={copy.forgotPassword.completedMessage}
              testID="account-security-forgot-completed-banner"
              tone="success"
            />
            {forgotSignedOut ? (
              <StatusBanner
                message={copy.forgotPassword.signedOutMessage}
                testID="account-security-forgot-signed-out-banner"
                tone="info"
              />
            ) : null}
          </>
        )}
      </FeatureCard>

      <FeatureCard title={copy.regenerate.title}>
        <Text style={styles.helperText}>{copy.regenerate.hint}</Text>
        <Text style={styles.fieldLabel}>
          {copy.regenerate.currentPasswordLabel}
        </Text>
        <AppTextInput
          accessibilityLabel={copy.regenerate.currentPasswordLabel}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={onRegeneratePasswordChange}
          secureTextEntry
          style={styles.input}
          testID="account-security-regenerate-password"
          value={regeneratePassword}
        />
        {regenerateCodeVisible ? (
          <>
            <Text style={styles.fieldLabel}>{copy.regenerate.codeLabel}</Text>
            <AppTextInput
              accessibilityLabel={copy.regenerate.codeLabel}
              {...oneTimeCodeInputProps}
              onChangeText={onRegenerateCodeChange}
              style={styles.input}
              testID="account-security-regenerate-code"
              value={regenerateCode}
            />
          </>
        ) : null}
        {regenerateErrorCode ? (
          <StatusBanner
            message={resolveRegenerateErrorMessage(
              copy,
              totpCopy,
              regenerateErrorCode,
            )}
            testID="account-security-regenerate-error-banner"
            tone="error"
          />
        ) : null}
        <AppButton
          disabled={
            regenerateStatus === "submitting" ||
            isRateLimited(regenerateErrorCode)
          }
          label={copy.regenerate.submitLabel}
          onPress={onRegenerate}
          testID="account-security-regenerate-submit"
        />
        {regenerateSignedOut && !isRevealVisible ? (
          <StatusBanner
            message={copy.regenerate.signedOutMessage}
            testID="account-security-regenerate-signed-out-banner"
            tone="info"
          />
        ) : null}
      </FeatureCard>

      <FeatureCard title={totpCopy.section.title}>
        <Text style={styles.helperText}>{totpCopy.section.hint}</Text>
        {twoFactorEnabled !== null ? (
          <StatusBanner
            message={
              twoFactorEnabled
                ? totpCopy.section.statusEnabled
                : totpCopy.section.statusDisabled
            }
            testID="account-security-totp-current-status"
            tone={twoFactorEnabled ? "success" : "info"}
          />
        ) : null}
        <View style={styles.totpTabs} testID="account-security-totp-tabs">
          <AppButton
            label={totpCopy.section.enableTab}
            onPress={() => onTOTPModeChange("enable")}
            testID="account-security-totp-tab-enable"
            variant={totpMode === "enable" ? "primary" : "secondary"}
          />
          <AppButton
            label={totpCopy.section.disableTab}
            onPress={() => onTOTPModeChange("disable")}
            testID="account-security-totp-tab-disable"
            variant={totpMode === "disable" ? "primary" : "secondary"}
          />
        </View>

        {totpMode === "enable" ? (
          totpStage === "idle" ? (
            <>
              <Text style={styles.fieldLabel}>
                {totpCopy.enroll.currentPasswordLabel}
              </Text>
              <AppTextInput
                accessibilityLabel={totpCopy.enroll.currentPasswordLabel}
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={onTOTPEnrollPasswordChange}
                secureTextEntry
                style={styles.input}
                testID="account-security-totp-enroll-password"
                value={totpEnrollPassword}
              />
              {totpErrorCode ? (
                <StatusBanner
                  message={resolveTOTPErrorMessage(copy, totpCopy, totpErrorCode)}
                  testID="account-security-totp-error-banner"
                  tone="error"
                />
              ) : null}
              <AppButton
                disabled={
                  totpStatus === "submitting" || isRateLimited(totpErrorCode)
                }
                label={totpCopy.enroll.startLabel}
                onPress={onStartTOTPEnrollment}
                testID="account-security-totp-enroll-submit"
              />
            </>
          ) : totpStage === "enrolling" && totpEnrollment ? (
            <>
              <Text style={styles.subheading}>
                {totpCopy.enroll.secretTitle}
              </Text>
              <Text style={styles.helperText}>{totpCopy.enroll.secretHint}</Text>
              <Text style={styles.fieldLabel}>
                {totpCopy.enroll.secretManualLabel}
              </Text>
              <View style={styles.codeCard}>
                <Text
                  selectable={false}
                  style={styles.codeText}
                  testID="account-security-totp-secret-value"
                >
                  {totpEnrollment.secretBase32}
                </Text>
              </View>
              <Text style={styles.fieldLabel}>
                {totpCopy.enroll.provisioningUriLabel}
              </Text>
              <View style={styles.codeCard}>
                <Text
                  selectable={false}
                  style={styles.uriText}
                  testID="account-security-totp-provisioning-uri"
                >
                  {totpEnrollment.provisioningURI}
                </Text>
              </View>
              <TOTPAuthenticatorHandoffButton
                copy={totpCopy.enroll}
                secretBase32={totpEnrollment.secretBase32}
                accountLogin={accountLogin}
              />
              <Text style={styles.fieldLabel}>{totpCopy.enroll.codeLabel}</Text>
              <AppTextInput
                accessibilityLabel={totpCopy.enroll.codeLabel}
                {...oneTimeCodeInputProps}
                onChangeText={onTOTPVerifyCodeChange}
                style={styles.input}
                testID="account-security-totp-verify-code"
                value={totpVerifyCode}
              />
              {totpErrorCode ? (
                <StatusBanner
                  message={
                    totpErrorCode === "totp_invalid_code"
                      ? totpCopy.errors.totpEnrollInvalidCode
                      : resolveTOTPErrorMessage(copy, totpCopy, totpErrorCode)
                  }
                  testID="account-security-totp-error-banner"
                  tone="error"
                />
              ) : null}
              <AppButton
                disabled={
                  totpStatus === "submitting" || isRateLimited(totpErrorCode)
                }
                label={totpCopy.enroll.verifyLabel}
                onPress={onVerifyTOTPEnrollment}
                testID="account-security-totp-verify-submit"
              />
              <AppButton
                label={totpCopy.enroll.cancelLabel}
                onPress={onCancelTOTPEnrollment}
                testID="account-security-totp-cancel"
                variant="secondary"
              />
            </>
          ) : (
            <StatusBanner
              message={totpCopy.enroll.successMessage}
              testID="account-security-totp-success-banner"
              tone="success"
            />
          )
        ) : totpStage === "completed" ? (
          <StatusBanner
            message={totpCopy.disable.successMessage}
            testID="account-security-totp-success-banner"
            tone="success"
          />
        ) : (
          <>
            <Text style={styles.fieldLabel}>
              {totpCopy.disable.currentPasswordLabel}
            </Text>
            <AppTextInput
              accessibilityLabel={totpCopy.disable.currentPasswordLabel}
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={onTOTPDisablePasswordChange}
              secureTextEntry
              style={styles.input}
              testID="account-security-totp-disable-password"
              value={totpDisablePassword}
            />
            <Text style={styles.fieldLabel}>{totpCopy.disable.codeLabel}</Text>
            <AppTextInput
              accessibilityLabel={totpCopy.disable.codeLabel}
              {...oneTimeCodeInputProps}
              onChangeText={onTOTPDisableCodeChange}
              style={styles.input}
              testID="account-security-totp-disable-code"
              value={totpDisableCode}
            />
            {totpErrorCode ? (
              <StatusBanner
                message={resolveTOTPErrorMessage(copy, totpCopy, totpErrorCode)}
                testID="account-security-totp-error-banner"
                tone="error"
              />
            ) : null}
            <AppButton
              disabled={
                totpStatus === "submitting" || isRateLimited(totpErrorCode)
              }
              label={totpCopy.disable.submitLabel}
              onPress={onDisableTOTP}
              testID="account-security-totp-disable-submit"
            />
          </>
        )}
      </FeatureCard>

      <LockAwareModal
        animationType="fade"
        // Back must not discard a code that is shown only once; only the
        // explicit confirm button acknowledges it.
        onRequestClose={ignoreRequestClose}
        transparent
        visible={isRevealVisible}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={styles.modalCard}
            testID="account-security-recovery-code-modal"
          >
            <Text style={styles.modalTitle}>{copy.reveal.title}</Text>
            <Text
              style={styles.helperText}
              testID="account-security-recovery-code-hint"
            >
              {revealedRecoveryCodeHeld
                ? pendingResetCopy.revealHint
                : revealedRecoveryCodeFromTOTP
                  ? totpCopy.enroll.recoveryCodeReplacedHint
                  : revealedRecoveryCodeFromPasswordChange
                    ? copy.reveal.passwordChangedHint
                    : copy.reveal.hint}
            </Text>
            <View style={styles.codeCard}>
              <Text
                selectable={false}
                style={styles.codeText}
                testID="account-security-recovery-code-value"
              >
                {revealedRecoveryCode}
              </Text>
            </View>
            <AppButton
              label={copy.reveal.confirmLabel}
              onPress={onAcknowledgeRecoveryCode}
              testID="account-security-recovery-code-confirm"
            />
          </View>
        </View>
      </LockAwareModal>
    </View>
  );
}

function resolveTOTPErrorMessage(
  securityCopy: AccountSecurityCopy,
  copy: TOTPCopy,
  code: TOTPErrorCode,
): string {
  if (isSyncProofErrorCode(code)) return securityCopy.errors.proof[code];
  switch (code) {
    case "current_password_required":
      return copy.errors.currentPasswordRequired;
    case "invalid_current_password":
      return copy.errors.invalidCurrentPassword;
    case "totp_not_configured":
      return copy.errors.totpNotConfigured;
    case "totp_already_enabled":
      return copy.errors.totpAlreadyEnabled;
    case "totp_invalid_code":
      return copy.errors.totpInvalidCode;
    case "totp_replayed":
      return copy.errors.totpReplayed;
    case "totp_secret_failed":
      return copy.errors.totpSecretFailed;
    case "totp_enrollment_not_started":
      return copy.errors.totpEnrollmentNotStarted;
    case "totp_already_disabled":
      return copy.errors.totpAlreadyDisabled;
    case "totp_recovery_code_lost":
      return copy.errors.totpRecoveryCodeLost;
    case "not_connected":
      return copy.errors.notConnected;
    case "rate_limited":
      return copy.errors.rateLimited;
    case "network_failed":
      return copy.errors.networkFailed;
    case "unauthorized":
      return copy.errors.unauthorized;
    default:
      return copy.errors.generic;
  }
}

function resolveChangeErrorMessage(
  copy: AccountSecurityCopy,
  totpCopy: TOTPCopy,
  code: ChangeSyncPasswordErrorCode | ChangePasswordResponseLostErrorCode,
): string {
  switch (code) {
    case "change_password_response_lost":
      return copy.errors.changePasswordResponseLost;
    case "managed_change_password_response_lost":
      return copy.errors.managedChangePasswordResponseLost;
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
      return resolveTOTPErrorMessage(copy, totpCopy, code);
    default:
      return resolveErrorMessage(copy, code);
  }
}

function resolveForgotErrorMessage(
  copy: AccountSecurityCopy,
  totpCopy: TOTPCopy,
  code:
    | RequestSyncPasswordResetErrorCode
    | ResetSyncPasswordErrorCode
    | ResetPasswordResponseLostErrorCode,
): string {
  switch (code) {
    case "reset_password_response_lost":
      return copy.errors.resetPasswordResponseLost;
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
      return resolveTOTPErrorMessage(copy, totpCopy, code);
    default:
      return resolveErrorMessage(copy, code);
  }
}

function resolveRegenerateErrorMessage(
  copy: AccountSecurityCopy,
  totpCopy: TOTPCopy,
  code: RegenerateSyncRecoveryCodeErrorCode | RegenerateResponseLostErrorCode,
): string {
  switch (code) {
    case "regenerate_response_lost":
      return copy.errors.regenerateResponseLost;
    case "recovery_code_changed":
      return copy.errors.recoveryCodeChanged;
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
    case "totp_secret_failed":
      return resolveTOTPErrorMessage(copy, totpCopy, code);
    default:
      return resolveErrorMessage(copy, code);
  }
}

function resolveErrorMessage(
  copy: AccountSecurityCopy,
  code: AnyErrorCode,
): string {
  if (isSyncProofErrorCode(code)) return copy.errors.proof[code];
  switch (code) {
    case "current_password_required":
      return copy.errors.currentPasswordRequired;
    case "new_password_required":
      return copy.errors.newPasswordRequired;
    case "invalid_current_password":
      return copy.errors.invalidCurrentPassword;
    case "password_too_short":
    case "password_too_long":
    case "password_unreadable_text":
    case "password_too_common":
    case "password_has_product_name":
    case "password_has_sign_in_name":
    case "new_password_must_differ":
      return copy.errors.newPassword[code];
    case "weak_new_password":
      return copy.errors.weakNewPassword;
    case "invalid_recovery_credentials":
      return copy.errors.invalidRecoveryCredentials;
    case "invalid_reset_token":
      return copy.errors.invalidResetToken;
    case "not_connected":
      return copy.errors.notConnected;
    case "rate_limited":
      return copy.errors.rateLimitedRetry;
    case "network_failed":
      return copy.errors.networkFailed;
    case "login_required":
      return copy.errors.loginRequired;
    case "account_id_invalid":
      return copy.errors.accountIdInvalid;
    case "recovery_code_required":
      return copy.errors.recoveryCodeRequired;
    case "reset_token_required":
      return copy.errors.resetTokenRequired;
    case "unauthorized":
      return copy.errors.unauthorized;
    case "totp_code_required":
      return copy.errors.totpCodeRequired;
    default:
      return copy.errors.generic;
  }
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    stack: {
      gap: spacing.lg,
    },
    helperText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
    subheading: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "600",
    },
    fieldLabel: {
      color: colors.text,
      fontSize: 14,
      marginTop: spacing.sm,
    },
    input: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
      borderRadius: 8,
      borderWidth: 1,
      fontSize: 16,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    modalBackdrop: {
      alignItems: "center",
      backgroundColor: colors.scrim,
      flex: 1,
      justifyContent: "center",
      padding: spacing.lg,
    },
    modalCard: {
      backgroundColor: colors.surface,
      borderRadius: 12,
      gap: spacing.md,
      maxWidth: 420,
      padding: spacing.lg,
      width: "100%",
    },
    modalTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "600",
    },
    codeCard: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 8,
      padding: spacing.md,
    },
    codeText: {
      color: colors.text,
      fontFamily: "monospace",
      fontSize: 16,
      letterSpacing: 1,
    },
    uriText: {
      color: colors.text,
      fontFamily: "monospace",
      fontSize: 12,
    },
    totpTabs: {
      flexDirection: "row",
      gap: spacing.sm,
    },
  });
}
