import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getErrorCopy } from "../../i18n/error-copy";
import { resolveLastEffectiveLanguage } from "../../i18n/runtime";
import { lightColors, radii, spacing } from "../theme/tokens";

type AppErrorScreenProps = {
  onRetry: () => void;
};

// This screen renders when the root app tree — including
// AppPreferencesProvider — has already crashed, so it cannot depend on any
// React context (no useThemedStyles, no useAppPreferences). It uses a
// static light theme and the language the provider last resolved. The raw
// error message is never shown: it is untranslated developer text and may
// carry internals into a screenshot.
export function AppErrorScreen({ onRetry }: AppErrorScreenProps) {
  const copy = getErrorCopy(resolveLastEffectiveLanguage());

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.iconTile}
        >
          <Feather color={lightColors.accentText} name="alert-triangle" size={24} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {copy.title}
        </Text>
        <Text style={styles.description}>{copy.description}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={({ pressed }) => [styles.retryButton, pressed ? styles.retryPressed : null]}
        >
          <Text style={styles.retryLabel}>{copy.retryAction}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    alignItems: "center",
    backgroundColor: lightColors.background,
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: spacing.xl,
  },
  card: {
    backgroundColor: lightColors.surfaceElevated,
    borderColor: lightColors.lineSoft,
    borderRadius: radii.card,
    borderWidth: 1,
    gap: spacing.sm,
    maxWidth: 480,
    padding: 24,
    width: "100%",
  },
  iconTile: {
    alignItems: "center",
    backgroundColor: lightColors.accentSoft,
    borderRadius: radii.control,
    height: 52,
    justifyContent: "center",
    marginBottom: spacing.xs,
    width: 52,
  },
  title: {
    color: lightColors.text,
    fontSize: 26,
    fontWeight: "800",
    lineHeight: 32,
  },
  description: {
    color: lightColors.textMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  retryButton: {
    alignItems: "center",
    backgroundColor: lightColors.accent,
    borderRadius: radii.control,
    justifyContent: "center",
    marginTop: spacing.xs,
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryPressed: {
    opacity: 0.8,
  },
  retryLabel: {
    color: lightColors.accentContrastText,
    fontSize: 16,
    fontWeight: "700",
  },
});
