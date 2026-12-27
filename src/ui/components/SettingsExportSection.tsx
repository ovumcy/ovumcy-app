import { Pressable, StyleSheet, Text, View } from "react-native";

import type { LoadedExportState } from "../../models/export";
import type {
  SettingsExportSectionPresentationState,
  SettingsViewData,
} from "../../services/settings-view-service";
import { AppButton } from "./AppButton";
import { AppTextInput } from "./AppTextInput";
import { BinaryToggleCard } from "./BinaryToggleCard";
import { ChoiceGroup } from "./ChoiceGroup";
import { FeatureCard } from "./FeatureCard";
import { PremiumLockCard } from "./PremiumLockCard";
import { StatusBanner } from "./StatusBanner";
import type { AppThemeColors } from "../theme/tokens";
import { radii, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type SettingsExportSectionProps = {
  errorMessage: string;
  exportState: LoadedExportState;
  includeCycleSummaries: boolean;
  isExporting: boolean;
  onCSVExport: () => void | Promise<void>;
  onCyclesExport: () => void | Promise<void>;
  onFromDatePress: () => void;
  onFromDateChange: (value: string) => void;
  onIncludeCyclesChange: (value: boolean) => void;
  onJSONExport: () => void | Promise<void>;
  onPDFExport: () => void | Promise<void>;
  onPremiumCTAPress?: (() => void) | undefined;
  onPresetSelect: (value: "all" | "30" | "90" | "365") => void;
  onToDatePress: () => void;
  onToDateChange: (value: string) => void;
  premiumLockCopy: SettingsViewData["premiumLock"];
  presentationState: SettingsExportSectionPresentationState;
  statusMessage: string;
  viewData: SettingsViewData["export"];
};

export function SettingsExportSection({
  errorMessage,
  exportState,
  includeCycleSummaries,
  isExporting,
  onCSVExport,
  onCyclesExport,
  onFromDatePress,
  onFromDateChange,
  onIncludeCyclesChange,
  onJSONExport,
  onPDFExport,
  onPremiumCTAPress,
  onPresetSelect,
  onToDatePress,
  onToDateChange,
  premiumLockCopy,
  presentationState,
  statusMessage,
  viewData,
}: SettingsExportSectionProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <FeatureCard
      description={viewData.subtitle}
      testID="settings-export-section"
      title={viewData.title}
    >
      <Text style={styles.helperText}>{viewData.storageHint}</Text>
      <Text style={styles.helperText}>{viewData.sensitiveHint}</Text>

      {presentationState.hasAnyData ? (
        <>
          <View style={styles.formGroup}>
            <Text style={styles.fieldLabel}>{viewData.presetLabel}</Text>
            <ChoiceGroup
              appearance="check"
              groupLabel={viewData.presetLabel}
              layout="grid2"
              onSelect={onPresetSelect}
              options={viewData.presetOptions}
              selectedValue={
                exportState.values.preset === "custom"
                  ? undefined
                  : exportState.values.preset
              }
              testIDPrefix="settings-export-preset"
            />
          </View>

          <View style={styles.rangeRow}>
            <View style={[styles.formGroup, styles.rangeColumn]}>
              <Text style={styles.fieldLabel}>{viewData.fromLabel}</Text>
              {presentationState.supportsNativeDatePicker ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onFromDatePress}
                  style={styles.dateFieldButton}
                  testID="settings-export-from-button"
                >
                  <Text
                    style={[
                      styles.dateFieldValue,
                      !exportState.values.fromDate ? styles.dateFieldValueMuted : null,
                    ]}
                    testID="settings-export-from-value"
                  >
                    {exportState.values.fromDate || viewData.datePlaceholder}
                  </Text>
                </Pressable>
              ) : (
                <AppTextInput
                  accessibilityLabel={viewData.fromLabel}
                  autoCapitalize="none"
                  autoCorrect={false}
                  inputMode="numeric"
                  keyboardType="number-pad"
                  maxLength={10}
                  onChangeText={onFromDateChange}
                  placeholder={viewData.datePlaceholder}
                  style={styles.dateInput}
                  testID="settings-export-from-input"
                  value={exportState.values.fromDate}
                />
              )}
            </View>

            <View style={[styles.formGroup, styles.rangeColumn]}>
              <Text style={styles.fieldLabel}>{viewData.toLabel}</Text>
              {presentationState.supportsNativeDatePicker ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onToDatePress}
                  style={styles.dateFieldButton}
                  testID="settings-export-to-button"
                >
                  <Text
                    style={[
                      styles.dateFieldValue,
                      !exportState.values.toDate ? styles.dateFieldValueMuted : null,
                    ]}
                    testID="settings-export-to-value"
                  >
                    {exportState.values.toDate || viewData.datePlaceholder}
                  </Text>
                </Pressable>
              ) : (
                <AppTextInput
                  accessibilityLabel={viewData.toLabel}
                  autoCapitalize="none"
                  autoCorrect={false}
                  inputMode="numeric"
                  keyboardType="number-pad"
                  maxLength={10}
                  onChangeText={onToDateChange}
                  placeholder={viewData.datePlaceholder}
                  style={styles.dateInput}
                  testID="settings-export-to-input"
                  value={exportState.values.toDate}
                />
              )}
            </View>
          </View>

          <View style={styles.summaryCard}>
            <Text style={styles.summaryText}>{presentationState.summaryTotalLabel}</Text>
            <Text style={styles.summaryText}>{presentationState.summaryRangeLabel}</Text>
          </View>

          {errorMessage ? (
            <StatusBanner
              message={errorMessage}
              tone="error"
              testID="settings-export-error-banner"
            />
          ) : null}
          {statusMessage ? (
            <StatusBanner
              message={statusMessage}
              tone="success"
              testID="settings-export-status-banner"
            />
          ) : null}
          {presentationState.pdfHint ? (
            <PremiumLockCard
              ctaLabel={premiumLockCopy.ctaLabel}
              description={presentationState.pdfHint}
              eyebrowLabel={premiumLockCopy.eyebrowLabel}
              onPress={onPremiumCTAPress}
              testID="settings-export-pdf-lock"
              title={premiumLockCopy.pdfExportTitle}
            />
          ) : null}

          {presentationState.canExportPDF ? (
            <Text style={styles.summaryText} testID="settings-export-pdf-scope">
              {viewData.pdfScopeHint}
            </Text>
          ) : null}

          <BinaryToggleCard
            compact
            description={viewData.includeCyclesHint}
            disabled={isExporting}
            label={viewData.includeCyclesLabel}
            onValueChange={onIncludeCyclesChange}
            testID="settings-export-include-cycles-toggle"
            value={includeCycleSummaries}
          />

          <View style={styles.actionsRow}>
            <AppButton
              disabled={isExporting}
              label={viewData.csvAction}
              onPress={onCSVExport}
              testID="settings-export-csv-button"
              variant="secondary"
            />
            <AppButton
              disabled={isExporting}
              label={viewData.jsonAction}
              onPress={onJSONExport}
              testID="settings-export-json-button"
              variant="secondary"
            />
            {includeCycleSummaries ? (
              <AppButton
                disabled={isExporting}
                label={viewData.cyclesAction}
                onPress={onCyclesExport}
                testID="settings-export-cycles-button"
                variant="secondary"
              />
            ) : null}
            <AppButton
              disabled={isExporting || !presentationState.canExportPDF}
              label={viewData.pdfAction}
              onPress={onPDFExport}
              testID="settings-export-pdf-button"
              variant="secondary"
            />
          </View>
        </>
      ) : (
        <Text style={styles.helperText}>{viewData.noData}</Text>
      )}
    </FeatureCard>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    formGroup: {
      gap: spacing.sm,
    },
    rangeRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.md,
    },
    rangeColumn: {
      flexBasis: "48%",
      flexGrow: 1,
    },
    fieldLabel: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
    helperText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    dateInput: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      color: colors.text,
      fontSize: 15,
      fontWeight: "600",
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    dateFieldButton: {
      backgroundColor: colors.surface,
      borderColor: colors.borderField,
      borderRadius: radii.control,
      borderWidth: 1.5,
      justifyContent: "center",
      minHeight: 52,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    dateFieldValue: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "600",
    },
    dateFieldValueMuted: {
      color: colors.textMuted,
    },
    summaryCard: {
      backgroundColor: colors.accentSoft,
      borderRadius: radii.control,
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    summaryText: {
      color: colors.text,
      fontSize: 14,
      lineHeight: 21,
    },
    actionsRow: {
      gap: spacing.sm,
    },
  });
