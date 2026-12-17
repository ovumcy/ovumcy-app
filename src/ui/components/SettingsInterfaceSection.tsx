import { StyleSheet, Text, View } from "react-native";

import type {
  CycleViewKey,
  InterfaceSettingsValues,
  InterfaceLanguage,
  ThemePreference,
  WeekStartDay,
} from "../../models/profile";
import { resolveEffectiveLanguage } from "../../i18n/runtime";
import type { SettingsViewData } from "../../services/settings-view-service";
import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";
import { BinaryToggleCard } from "./BinaryToggleCard";
import { ChoiceGroup } from "./ChoiceGroup";
import { FeatureCard } from "./FeatureCard";
import { MultiSelectChipGroup } from "./MultiSelectChipGroup";
import { StatusBanner } from "./StatusBanner";

type SettingsInterfaceSectionProps = {
  errorMessage: string;
  onCycleViewToggle: (value: CycleViewKey) => void;
  onFirstDayOfWeekSelect: (value: WeekStartDay) => void;
  onLanguageSelect: (value: InterfaceLanguage) => void;
  onScreenCaptureProtectionChange: (value: boolean) => void;
  onThemeSelect: (value: ThemePreference) => void;
  statusMessage: string;
  value: InterfaceSettingsValues;
  viewData: SettingsViewData["interface"];
};

export function SettingsInterfaceSection({
  errorMessage,
  onCycleViewToggle,
  onFirstDayOfWeekSelect,
  onLanguageSelect,
  onScreenCaptureProtectionChange,
  onThemeSelect,
  statusMessage,
  value,
  viewData,
}: SettingsInterfaceSectionProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <FeatureCard
      description={viewData.subtitle}
      testID="settings-interface-section"
      title={viewData.title}
    >
      <View style={styles.formGroup}>
        <Text style={styles.fieldLabel}>{viewData.languageLabel}</Text>
        <ChoiceGroup
          appearance="check"
          groupLabel={viewData.languageLabel}
          layout="grid3"
          onSelect={onLanguageSelect}
          options={viewData.languageOptions}
          // No override means the device locale decides the interface, so the
          // chip names that language rather than English.
          selectedValue={resolveEffectiveLanguage(value.languageOverride)}
          testIDPrefix="settings-interface-language"
        />
        <Text style={styles.helperText}>{viewData.languageHint}</Text>
      </View>

      <View style={styles.formGroup}>
        <Text style={styles.fieldLabel}>{viewData.themeLabel}</Text>
        <ChoiceGroup
          appearance="check"
          groupLabel={viewData.themeLabel}
          layout="grid3"
          onSelect={onThemeSelect}
          options={viewData.themeOptions}
          selectedValue={value.themeOverride ?? "light"}
          testIDPrefix="settings-interface-theme"
        />
        <Text style={styles.helperText}>{viewData.themeHint}</Text>
      </View>

      <View style={styles.formGroup}>
        <Text style={styles.fieldLabel}>{viewData.cycleViewLabel}</Text>
        <MultiSelectChipGroup
          compact
          groupLabel={viewData.cycleViewLabel}
          onToggle={onCycleViewToggle}
          options={viewData.cycleViewOptions}
          selectedValues={selectedCycleViews(value)}
          testIDPrefix="settings-interface-cycle-view"
          variant="check"
        />
        <Text style={styles.helperText}>{viewData.cycleViewHint}</Text>
      </View>

      <View style={styles.formGroup}>
        <Text style={styles.fieldLabel}>{viewData.firstDayOfWeekLabel}</Text>
        <ChoiceGroup
          appearance="check"
          groupLabel={viewData.firstDayOfWeekLabel}
          layout="grid2"
          onSelect={onFirstDayOfWeekSelect}
          options={viewData.firstDayOfWeekOptions}
          selectedValue={value.firstDayOfWeek}
          testIDPrefix="settings-interface-first-day-of-week"
        />
        <Text style={styles.helperText}>{viewData.firstDayOfWeekHint}</Text>
      </View>

      <BinaryToggleCard
        compact
        description={viewData.screenCaptureProtectionHint}
        descriptionPosition="below"
        label={viewData.screenCaptureProtectionLabel}
        onValueChange={onScreenCaptureProtectionChange}
        testID="settings-toggle-screen-capture-protection"
        value={value.screenCaptureProtectionEnabled}
      />

      <Text style={styles.helperText}>
        {value.screenCaptureProtectionEnabled
          ? viewData.screenCaptureProtectionStateOn
          : viewData.screenCaptureProtectionStateOff}
      </Text>

      <Text style={styles.helperText}>{viewData.previewHint}</Text>

      {errorMessage ? (
        <StatusBanner
          message={errorMessage}
          testID="settings-interface-error-banner"
          tone="error"
        />
      ) : null}
      {statusMessage ? (
        <StatusBanner
          message={statusMessage}
          testID="settings-interface-status-banner"
          tone="success"
        />
      ) : null}
    </FeatureCard>
  );
}

function selectedCycleViews(value: InterfaceSettingsValues): CycleViewKey[] {
  const selected: CycleViewKey[] = [];
  if (value.showCycleRing) {
    selected.push("ring");
  }
  if (value.showCycleRibbon) {
    selected.push("ribbon");
  }
  return selected;
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    formGroup: {
      gap: spacing.sm,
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
  });
