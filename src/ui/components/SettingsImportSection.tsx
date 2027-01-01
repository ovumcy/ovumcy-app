import { StyleSheet, Text, View } from "react-native";

import type {
  SettingsImportPreviewViewData,
  SettingsViewData,
} from "../../services/settings-view-service";
import { AppButton } from "./AppButton";
import { BinaryToggleCard } from "./BinaryToggleCard";
import { FeatureCard } from "./FeatureCard";
import { StatusBanner } from "./StatusBanner";
import type { AppThemeColors } from "../theme/tokens";
import { radii, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type SettingsImportSectionProps = {
  errorMessage: string;
  isImporting: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
  onPickFile: () => void | Promise<void>;
  onRestoreRemindersChange: (value: boolean) => void;
  onTakeSettingsChange: (value: boolean) => void;
  preview: SettingsImportPreviewViewData | null;
  restoreReminders: boolean;
  statusMessage: string;
  statusTone: "success" | "info";
  takeSettings: boolean;
  viewData: SettingsViewData["import"];
};

export function SettingsImportSection({
  errorMessage,
  isImporting,
  onCancel,
  onConfirm,
  onPickFile,
  onRestoreRemindersChange,
  onTakeSettingsChange,
  preview,
  restoreReminders,
  statusMessage,
  statusTone,
  takeSettings,
  viewData,
}: SettingsImportSectionProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <FeatureCard
      description={viewData.subtitle}
      testID="settings-import-section"
      title={viewData.title}
    >
      {errorMessage ? (
        <StatusBanner
          message={errorMessage}
          tone="error"
          testID="settings-import-error-banner"
        />
      ) : null}
      {statusMessage ? (
        <StatusBanner
          message={statusMessage}
          tone={statusTone}
          testID="settings-import-status-banner"
        />
      ) : null}

      {preview ? (
        <View style={styles.previewCard} testID="settings-import-preview">
          {/* What the confirm button is about to apply. Announced as one
              element so the summary is heard whole before the irreversible
              action, not as loose lines the user can swipe past. */}
          <View
            accessibilityLabel={composePreviewAccessibilityLabel([
              viewData.previewTitle,
              ...preview.detailLines,
              preview.profileLine,
              preview.nothingNewLine,
            ])}
            accessible
            style={styles.previewSummary}
            testID="settings-import-preview-summary"
          >
            <Text style={styles.previewTitle}>{viewData.previewTitle}</Text>
            {preview.detailLines.map((line) => (
              <Text key={line} style={styles.previewText}>
                {line}
              </Text>
            ))}
            {preview.profileLine ? (
              <Text style={styles.previewText}>{preview.profileLine}</Text>
            ) : null}
            {preview.nothingNewLine ? (
              <Text style={styles.previewText}>{preview.nothingNewLine}</Text>
            ) : null}
          </View>

          {/* Off by default: this device was set up, so the backup's settings
              are its own only when asked for. */}
          {preview.settingsOptInLabel ? (
            <BinaryToggleCard
              compact
              label={preview.settingsOptInLabel}
              onValueChange={onTakeSettingsChange}
              testID="settings-import-settings-opt-in"
              value={takeSettings}
            />
          ) : null}

          {/* Off by default: a backup's reminders schedule notifications on
              this device, so they are restored only when asked for. */}
          {preview.remindersOptInLabel ? (
            <BinaryToggleCard
              compact
              label={preview.remindersOptInLabel}
              onValueChange={onRestoreRemindersChange}
              testID="settings-import-reminders-opt-in"
              value={restoreReminders}
            />
          ) : null}

          <View style={styles.actionsRow}>
            <AppButton
              disabled={isImporting || !preview.canConfirm}
              label={isImporting ? viewData.applyingLabel : viewData.confirmAction}
              onPress={onConfirm}
              testID="settings-import-confirm-button"
            />
            <AppButton
              disabled={isImporting}
              label={viewData.cancelAction}
              onPress={onCancel}
              testID="settings-import-cancel-button"
              variant="secondary"
            />
          </View>
        </View>
      ) : (
        <View style={styles.actionsRow}>
          <AppButton
            disabled={isImporting}
            label={viewData.pickAction}
            onPress={onPickFile}
            testID="settings-import-pick-button"
            variant="secondary"
          />
        </View>
      )}
    </FeatureCard>
  );
}

/**
 * Joins the preview lines into one spoken summary.
 *
 * The lines mix sentence fragments ("Days to restore: 2") with lines that are
 * already full sentences ("Your current settings stay unchanged."), so a blunt
 * `join(". ")` would read one of them out with a doubled full stop. Each line
 * gets a terminator only when it does not already have one.
 */
function composePreviewAccessibilityLabel(lines: readonly string[]): string {
  return lines
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => (/[.!?]$/.test(line) ? line : `${line}.`))
    .join(" ");
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    previewCard: {
      backgroundColor: colors.accentSoft,
      borderRadius: radii.control,
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    previewSummary: {
      gap: spacing.xs,
    },
    previewTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
    previewText: {
      color: colors.text,
      fontSize: 14,
      lineHeight: 21,
    },
    actionsRow: {
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
  });
