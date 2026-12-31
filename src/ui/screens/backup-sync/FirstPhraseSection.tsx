import { StyleSheet, Text, View } from "react-native";

import { AppButton } from "../../components/AppButton";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

export type FirstPhraseSectionProps = {
  hint: string;
  isDisabled: boolean;
  label: string;
  message: string;
  onCreate: () => void;
};

/** The way to another phrase while the account has no backup that one could open. */
export function FirstPhraseSection({
  hint,
  isDisabled,
  label,
  message,
  onCreate,
}: FirstPhraseSectionProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.section} testID="sync-first-phrase">
      <Text style={styles.hint}>{hint}</Text>
      {message ? (
        <StatusBanner message={message} testID="sync-first-phrase-message" tone="error" />
      ) : null}
      <AppButton
        disabled={isDisabled}
        label={label}
        onPress={onCreate}
        testID="sync-first-phrase-create"
        variant="secondary"
      />
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    hint: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    section: {
      gap: spacing.sm,
    },
  });
