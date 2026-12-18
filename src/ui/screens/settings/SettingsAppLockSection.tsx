import { StyleSheet, Text } from "react-native";

import { BinaryToggleCard } from "../../components/BinaryToggleCard";
import { FeatureCard } from "../../components/FeatureCard";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

export type SettingsAppLockSectionProps = {
  enabled: boolean;
  errorMessage: string;
  hint: string;
  isChanging: boolean;
  label: string;
  onChange: (enabled: boolean) => void;
  stateText: string;
};

// Applies on its own after the device check, outside the interface draft and
// its Save button.
export function SettingsAppLockSection({
  enabled,
  errorMessage,
  hint,
  isChanging,
  label,
  onChange,
  stateText,
}: SettingsAppLockSectionProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <FeatureCard testID="settings-app-lock-section">
      <BinaryToggleCard
        compact
        description={hint}
        descriptionPosition="below"
        disabled={isChanging}
        label={label}
        onValueChange={onChange}
        testID="settings-toggle-app-lock"
        value={enabled}
      />
      <Text style={styles.helperText}>{stateText}</Text>
      {errorMessage ? <StatusBanner message={errorMessage} tone="error" /> : null}
    </FeatureCard>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    helperText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
  });
}
