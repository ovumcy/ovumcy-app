import { StyleSheet, Text, View } from "react-native";
import { LockAwareModal } from "../../navigation/app-lock-context";

import type { PartnerCopy } from "../../../i18n/partner-copy";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import { FeatureCard } from "../../components/FeatureCard";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

type GuestUpgradeSectionProps = {
  copy: PartnerCopy;
  formErrorMessage: string;
  generatedAccountLogin: string;
  generatedRecoveryCode: string;
  isFormOpen: boolean;
  isGuestPartner: boolean;
  isSubmitting: boolean;
  nudgeMessage: string;
  onAcknowledgeRecoveryCode: () => void;
  onCancelForm: () => void;
  onPasswordChange: (value: string) => void;
  onSubmitForm: () => void | Promise<void>;
  onTapKeepAccess: () => void | Promise<void>;
  passwordValue: string;
};

/**
 * Guest-account-upgrade affordance (ovumcy-app#118). Deliberately rendered
 * as its own top-level section in `BackupSyncFlowScreen` — NOT nested inside
 * `SettingsPartnerAccessSection`'s "Advanced" toggle gating — so a guest
 * lands on it immediately every time they open Backup & sync, the same way
 * the accept-invite card escapes that toggle. The CTA/nudge card is gated on
 * `isGuestPartner` alone; the one-time recovery-code modal is intentionally
 * NOT gated on it, because a successful upgrade clears the guest marker
 * (flipping `isGuestPartner` to false) in the same state update that
 * populates `generatedRecoveryCode` — gating the modal too would make the
 * reveal disappear before the owner ever saw it.
 */
// Back must not discard a recovery code that is shown only once; only the
// explicit confirm button acknowledges it.
function ignoreRequestClose() {}

export function GuestUpgradeSection({
  copy,
  formErrorMessage,
  generatedAccountLogin,
  generatedRecoveryCode,
  isFormOpen,
  isGuestPartner,
  isSubmitting,
  nudgeMessage,
  onAcknowledgeRecoveryCode,
  onCancelForm,
  onPasswordChange,
  onSubmitForm,
  onTapKeepAccess,
  passwordValue,
}: GuestUpgradeSectionProps) {
  const styles = useThemedStyles(createStyles);
  const upgradeCopy = copy.guestUpgrade;

  return (
    <>
      {isGuestPartner ? (
        <FeatureCard testID="backup-sync-guest-upgrade-section" title={upgradeCopy.formTitle}>
          <View style={styles.stack}>
            {nudgeMessage ? (
              <StatusBanner
                message={nudgeMessage}
                testID="backup-sync-guest-upgrade-nudge"
                tone="info"
              />
            ) : null}
            <Text style={styles.hint}>{upgradeCopy.ctaHint}</Text>
            {!isFormOpen && formErrorMessage ? (
              <StatusBanner
                message={formErrorMessage}
                testID="backup-sync-guest-upgrade-error-banner"
                tone="error"
              />
            ) : null}
            <AppButton
              label={upgradeCopy.ctaLabel}
              onPress={onTapKeepAccess}
              testID="backup-sync-guest-upgrade-cta"
            />
          </View>
        </FeatureCard>
      ) : null}

      <LockAwareModal animationType="fade" onRequestClose={onCancelForm} transparent visible={isFormOpen}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard} testID="backup-sync-guest-upgrade-form-modal">
            <Text style={styles.modalTitle}>{upgradeCopy.formTitle}</Text>
            <Text style={styles.hint}>{upgradeCopy.formHint}</Text>

            {isFormOpen && formErrorMessage ? (
              <StatusBanner
                message={formErrorMessage}
                testID="backup-sync-guest-upgrade-form-error-banner"
                tone="error"
              />
            ) : null}

            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>{upgradeCopy.passwordLabel}</Text>
              <AppTextInput
                accessibilityLabel={upgradeCopy.passwordLabel}
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                editable={!isSubmitting}
                onChangeText={onPasswordChange}
                onSubmitEditing={onSubmitForm}
                placeholder={upgradeCopy.passwordPlaceholder}
                returnKeyType="go"
                secureTextEntry
                style={styles.input}
                testID="backup-sync-guest-upgrade-password-input"
                textContentType="newPassword"
                value={passwordValue}
              />
            </View>

            <View style={styles.actionsStack}>
              <AppButton
                disabled={isSubmitting}
                label={upgradeCopy.submitLabel}
                onPress={onSubmitForm}
                testID="backup-sync-guest-upgrade-submit-button"
              />
              <AppButton
                disabled={isSubmitting}
                label={upgradeCopy.cancelLabel}
                onPress={onCancelForm}
                testID="backup-sync-guest-upgrade-cancel-button"
                variant="secondary"
              />
            </View>
          </View>
        </View>
      </LockAwareModal>

      <LockAwareModal
        animationType="fade"
        onRequestClose={ignoreRequestClose}
        transparent
        visible={generatedRecoveryCode.length > 0}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard} testID="backup-sync-guest-upgrade-recovery-code-modal">
            <Text style={styles.modalTitle}>{upgradeCopy.revealTitle}</Text>
            <Text style={styles.hint}>{upgradeCopy.revealHint}</Text>
            {generatedAccountLogin.length > 0 ? (
              <View style={styles.recoveryCodeCard}>
                <Text style={styles.hint}>{upgradeCopy.revealAccountIdLabel}</Text>
                <Text
                  selectable={false}
                  style={styles.recoveryCodeValue}
                  testID="backup-sync-guest-upgrade-account-id-value"
                >
                  {generatedAccountLogin}
                </Text>
              </View>
            ) : null}
            <View style={styles.recoveryCodeCard}>
              <Text
                selectable={false}
                style={styles.recoveryCodeValue}
                testID="backup-sync-guest-upgrade-recovery-code-value"
              >
                {generatedRecoveryCode}
              </Text>
            </View>
            <AppButton
              label={upgradeCopy.revealConfirmLabel}
              onPress={onAcknowledgeRecoveryCode}
              testID="backup-sync-guest-upgrade-recovery-code-confirm-button"
            />
          </View>
        </View>
      </LockAwareModal>
    </>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    stack: {
      gap: spacing.md,
    },
    hint: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    formGroup: {
      gap: spacing.sm,
    },
    fieldLabel: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
    input: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      color: colors.text,
      fontSize: 15,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    actionsStack: {
      gap: spacing.sm,
    },
    modalBackdrop: {
      alignItems: "center",
      backgroundColor: colors.scrim,
      flex: 1,
      justifyContent: "center",
      padding: spacing.md,
    },
    modalCard: {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.lineSoft,
      borderRadius: 20,
      borderWidth: 1,
      gap: spacing.md,
      maxWidth: 520,
      padding: spacing.md,
      width: "100%",
    },
    modalTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "800",
    },
    recoveryCodeCard: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.lineSoft,
      borderRadius: 16,
      borderWidth: 1,
      padding: spacing.md,
    },
    recoveryCodeValue: {
      color: colors.text,
      fontSize: 17,
      fontWeight: "700",
      letterSpacing: 0.5,
      lineHeight: 28,
    },
  });
