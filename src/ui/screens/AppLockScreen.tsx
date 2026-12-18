import { Feather } from "@expo/vector-icons";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppButton } from "../components/AppButton";
import { BrandLockup } from "../components/BrandLockup";
import { StatusBanner } from "../components/StatusBanner";
import type { AppThemeColors } from "../theme/tokens";
import { fontScale, radii, spacing } from "../theme/tokens";
import { useAppTheme, useThemedStyles } from "../theme/useThemedStyles";

export type AppLockScreenProps = {
  body: string;
  isUnlocking: boolean;
  message: string | null;
  onUnlock: () => void;
  title: string;
  unlockLabel: string;
  unlockingLabel: string;
};

export function AppLockScreen({
  body,
  isUnlocking,
  message,
  onUnlock,
  title,
  unlockLabel,
  unlockingLabel,
}: AppLockScreenProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xl, paddingTop: insets.top + spacing.xl },
      ]}
      style={styles.screen}
      testID="app-lock-screen"
    >
      <View style={styles.card}>
        <BrandLockup />
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.iconTile}
        >
          <Feather color={colors.accentText} name="lock" size={28} />
        </View>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={fontScale.compact}
          style={styles.title}
        >
          {title}
        </Text>
        <Text style={styles.body}>{body}</Text>
        {message ? <StatusBanner message={message} tone="error" /> : null}
        <AppButton
          disabled={isUnlocking}
          icon="unlock"
          label={isUnlocking ? unlockingLabel : unlockLabel}
          onPress={onUnlock}
          testID="app-lock-unlock-button"
        />
      </View>
    </ScrollView>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    screen: {
      backgroundColor: colors.background,
      flex: 1,
    },
    content: {
      alignItems: "center",
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
    },
    card: {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      gap: spacing.md,
      maxWidth: 440,
      padding: 20,
      width: "100%",
    },
    iconTile: {
      alignItems: "center",
      backgroundColor: colors.accentSoft,
      borderRadius: radii.pill,
      height: 64,
      justifyContent: "center",
      marginTop: spacing.xs,
      width: 64,
    },
    title: {
      color: colors.text,
      fontSize: 26,
      fontWeight: "700",
      lineHeight: 32,
    },
    body: {
      color: colors.textMuted,
      fontSize: 16,
      lineHeight: 23,
    },
  });
}
