import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getNotFoundCopy } from "../../i18n/not-found-copy";
import { AppButton } from "../components/AppButton";
import { AppScreenSurface } from "../components/AppScreenSurface";
import { BotanicalArt } from "../components/BotanicalArt";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import type { AppThemeColors } from "../theme/tokens";
import { radii, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

export function NotFoundScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { language } = useAppPreferences();
  const styles = useThemedStyles(createStyles);
  const copy = getNotFoundCopy(language);
  const artWidth = Math.min(240, Math.max(160, width * 0.5));

  return (
    <AppScreenSurface>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg },
        ]}
      >
        <View style={styles.card} testID="not-found-screen">
          <BotanicalArt testID="not-found-art" width={artWidth} />
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={styles.code}
          >
            {copy.code}
          </Text>
          <Text accessibilityRole="header" style={styles.title}>
            {copy.title}
          </Text>
          <Text style={styles.lead}>{copy.subtitle}</Text>
          <View style={styles.actions}>
            <AppButton
              label={copy.homeAction}
              onPress={() => router.replace("/")}
              testID="not-found-home"
            />
          </View>
        </View>
      </ScrollView>
    </AppScreenSurface>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    content: {
      alignItems: "center",
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
    },
    card: {
      alignItems: "center",
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      gap: spacing.sm,
      maxWidth: 480,
      padding: spacing.lg,
      width: "100%",
    },
    code: {
      color: colors.accentText,
      fontSize: 80,
      fontWeight: "300",
      lineHeight: 88,
    },
    title: {
      color: colors.text,
      fontSize: 26,
      fontWeight: "800",
      lineHeight: 32,
      textAlign: "center",
    },
    lead: {
      color: colors.textMuted,
      fontSize: 16,
      lineHeight: 24,
      textAlign: "center",
    },
    actions: {
      alignSelf: "stretch",
      paddingTop: spacing.sm,
    },
  });
