import { Feather } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type PredictionDisclaimerProps = {
  text: string;
  testID?: string;
};

/**
 * Persistent "estimates, not medical advice or contraception" disclaimer shown
 * near every prediction surface (dashboard, calendar, stats). Web parity: all
 * three templates render `dashboard.prediction_disclaimer` in the same muted
 * footer (`data-*-prediction-disclaimer`) behind an info icon. The copy is
 * owned by the shared `predictionDisclaimer` i18n key; this component only
 * presents it, so the three surfaces never drift. See SECURITY.md (Medical
 * safety invariant).
 */
export function PredictionDisclaimer({ text, testID }: PredictionDisclaimerProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.row}>
      <Feather
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        name="info"
        size={16}
        style={styles.icon}
      />
      <Text style={styles.disclaimerText} testID={testID}>
        {text}
      </Text>
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    row: {
      alignItems: "flex-start",
      flexDirection: "row",
      gap: spacing.xs,
      paddingHorizontal: 4,
    },
    icon: {
      color: colors.textMuted,
      marginTop: 2,
    },
    disclaimerText: {
      color: colors.textMuted,
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
    },
  });
