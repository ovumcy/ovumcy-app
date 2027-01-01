import { StyleSheet, Text } from "react-native";

import type { AccountSecurityCopy } from "../../../i18n/account-security-copy";
import {
  pendingResetWarning,
  type PendingResetCopy,
} from "../../../i18n/pending-reset-copy";
import type { TOTPCopy } from "../../../i18n/totp-copy";
import type { InterfaceLanguage } from "../../../models/profile";
import type { PendingPasswordReset } from "../../../sync/pending-password-reset";
import { isSyncProofErrorCode } from "../../../sync/sync-proof-error";
import { openConfirmation } from "../../confirm/open-confirmation";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import { FeatureCard } from "../../components/FeatureCard";
import { oneTimeCodeInputProps } from "../../components/private-input-props";
import { StatusBanner } from "../../components/StatusBanner";
import { spacing, type AppThemeColors } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import type {
  PendingResetCancelErrorCode,
  PendingResetCancelOutcome,
} from "./useSyncAccountSecurityController";

export type PendingResetSectionProps = {
  copy: PendingResetCopy;
  securityCopy: AccountSecurityCopy;
  totpCopy: TOTPCopy;
  language: InterfaceLanguage;
  // Ovumcy Cloud cancels on the password alone; a self-hosted server also
  // takes the authenticator code and answers with the new recovery code.
  isManaged: boolean;
  pendingReset: PendingPasswordReset | null;
  password: string;
  onPasswordChange: (value: string) => void;
  code: string;
  onCodeChange: (value: string) => void;
  submitting: boolean;
  errorCode: PendingResetCancelErrorCode | null;
  outcome: PendingResetCancelOutcome | null;
  onCancelReset: () => void | Promise<void>;
};

export function PendingResetSection({
  copy,
  securityCopy,
  totpCopy,
  language,
  isManaged,
  pendingReset,
  password,
  onPasswordChange,
  code,
  onCodeChange,
  submitting,
  errorCode,
  outcome,
  onCancelReset,
}: PendingResetSectionProps) {
  const styles = useThemedStyles(createStyles);

  if (!pendingReset) {
    // The info tone stays on screen; the success tone dismisses itself.
    return outcome ? (
      <StatusBanner
        message={resolveOutcomeMessage(copy, outcome)}
        testID="pending-reset-outcome-banner"
        tone="info"
      />
    ) : null;
  }

  // An incomplete form goes straight to its validation error.
  const isIncomplete =
    password.length === 0 || (!isManaged && code.trim().length === 0);
  const confirmAndCancel = async () => {
    if (
      isIncomplete ||
      (await openConfirmation(
        isManaged ? copy.confirmMessage : copy.newCodeConfirmMessage,
        copy.cancelLabel,
        copy.keepLabel,
      ))
    ) {
      await onCancelReset();
    }
  };

  return (
    <FeatureCard title={copy.warningTitle}>
      <StatusBanner
        message={pendingResetWarning(
          copy,
          pendingReset.effectiveAt,
          language,
        )}
        testID="pending-reset-warning-banner"
        tone="error"
      />
      <Text style={styles.helperText}>
        {isManaged ? copy.cancelHint : copy.newCodeCancelHint}
      </Text>
      <Text style={styles.fieldLabel}>
        {securityCopy.changePassword.currentPasswordLabel}
      </Text>
      <AppTextInput
        accessibilityLabel={securityCopy.changePassword.currentPasswordLabel}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={onPasswordChange}
        secureTextEntry
        style={styles.input}
        testID="pending-reset-password"
        value={password}
      />
      {isManaged ? null : (
        <>
          <Text style={styles.fieldLabel}>
            {securityCopy.regenerate.codeLabel}
          </Text>
          <AppTextInput
            accessibilityLabel={securityCopy.regenerate.codeLabel}
            {...oneTimeCodeInputProps}
            onChangeText={onCodeChange}
            style={styles.input}
            testID="pending-reset-code"
            value={code}
          />
        </>
      )}
      {errorCode ? (
        <StatusBanner
          message={resolveErrorMessage(copy, securityCopy, totpCopy, errorCode)}
          testID="pending-reset-error-banner"
          tone="error"
        />
      ) : null}
      <AppButton
        disabled={submitting || errorCode === "rate_limited"}
        label={copy.cancelLabel}
        onPress={confirmAndCancel}
        testID="pending-reset-cancel"
      />
    </FeatureCard>
  );
}

function resolveOutcomeMessage(
  copy: PendingResetCopy,
  outcome: PendingResetCancelOutcome,
): string {
  switch (outcome) {
    case "cancelled":
      return copy.cancelledMessage;
    case "cancelled_signed_out":
      return copy.cancelledSignedOutMessage;
    case "cancelled_new_code":
      return copy.newCodeCancelledMessage;
    case "nothing_pending":
      return copy.nothingPendingMessage;
    case "voided_old_code":
      return copy.voidedOldCodeMessage;
  }
}

function resolveErrorMessage(
  copy: PendingResetCopy,
  securityCopy: AccountSecurityCopy,
  totpCopy: TOTPCopy,
  code: PendingResetCancelErrorCode,
): string {
  if (isSyncProofErrorCode(code)) return securityCopy.errors.proof[code];
  switch (code) {
    case "current_password_required":
      return securityCopy.errors.currentPasswordRequired;
    case "invalid_current_password":
      return securityCopy.errors.invalidCurrentPassword;
    case "totp_code_required":
      return securityCopy.errors.totpCodeRequired;
    case "totp_invalid_code":
      return totpCopy.errors.totpInvalidCode;
    case "totp_replayed":
      return totpCopy.errors.totpReplayed;
    case "totp_not_configured":
      return totpCopy.errors.totpNotConfigured;
    case "not_connected":
    case "unauthorized":
      return securityCopy.errors.unauthorized;
    case "rate_limited":
      return securityCopy.errors.rateLimitedRetry;
    case "generic":
      return securityCopy.errors.generic;
    case "response_lost":
      return copy.responseLostMessage;
  }
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    fieldLabel: {
      color: colors.text,
      fontSize: 14,
      marginTop: spacing.sm,
    },
    helperText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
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
  });
}
