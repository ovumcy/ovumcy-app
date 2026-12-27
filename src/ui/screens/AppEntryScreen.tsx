import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getErrorCopy } from "../../i18n/error-copy";
import { getShellCopy } from "../../i18n/shell-copy";
import {
  appStorage,
  resolveInitialEntryHref,
} from "../../services/app-bootstrap-service";
import type { SyncSecretStore } from "../../security/sync-secret-store";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import { syncSecretStore as defaultSyncSecretStore } from "../../sync/app-sync-service";
import { AppButton } from "../components/AppButton";
import { BrandLockup } from "../components/BrandLockup";
import { AppScreenSurface } from "../components/AppScreenSurface";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type AppEntryScreenProps = {
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore;
};

export function AppEntryScreen({
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: AppEntryScreenProps) {
  const { colors, language } = useAppPreferences();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const shellCopy = getShellCopy(language);
  const errorCopy = getErrorCopy(language);
  const [attempt, setAttempt] = useState(0);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let isMounted = true;

    // A failed hydrate is not cached by the storage layer, so a retry opens
    // the database again instead of leaving the splash up forever.
    resolveInitialEntryHref(storage, syncSecretStore).then(
      (href) => {
        if (isMounted) {
          router.replace(href);
        }
      },
      () => {
        if (isMounted) {
          setHasFailed(true);
        }
      },
    );

    return () => {
      isMounted = false;
    };
  }, [attempt, router, storage, syncSecretStore]);

  return (
    <AppScreenSurface>
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <BrandLockup />
        </View>
        <View style={styles.content}>
          <View style={styles.card}>
            <Text style={styles.kicker}>OVUMCY</Text>
            <Text accessibilityRole="header" style={styles.title}>
              {hasFailed ? errorCopy.title : shellCopy.loading.appShellTitle}
            </Text>
            <Text style={styles.description}>
              {hasFailed
                ? errorCopy.description
                : shellCopy.loading.appShellDescription}
            </Text>
            <View style={styles.spinnerRow}>
              {hasFailed ? (
                <AppButton
                  label={errorCopy.retryAction}
                  onPress={() => {
                    setHasFailed(false);
                    setAttempt((value) => value + 1);
                  }}
                  testID="app-entry-retry"
                />
              ) : (
                <ActivityIndicator
                  accessibilityLabel={shellCopy.loading.appShellTitle}
                  accessibilityRole="progressbar"
                  color={colors.accentText}
                  size="large"
                />
              )}
            </View>
          </View>
        </View>
      </View>
    </AppScreenSurface>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    screen: {
      backgroundColor: "transparent",
      flex: 1,
    },
    header: {
      backgroundColor: colors.headerBg,
      borderBottomColor: colors.headerBorder,
      borderBottomWidth: 1,
      paddingHorizontal: 20,
      paddingBottom: 12,
    },
    content: {
      alignItems: "center",
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: 20,
      paddingVertical: spacing.xl,
    },
    card: {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.lineSoft,
      borderRadius: 24,
      borderWidth: 1,
      gap: spacing.sm,
      maxWidth: 760,
      padding: 40,
      shadowColor: colors.shadowStrong,
      shadowOffset: { width: 0, height: 18 },
      shadowOpacity: 0.9,
      shadowRadius: 30,
      width: "100%",
    },
    kicker: {
      color: colors.accentText,
      fontSize: 14,
      fontWeight: "800",
      letterSpacing: 1.4,
      textTransform: "uppercase",
    },
    title: {
      color: colors.text,
      fontSize: 38,
      fontWeight: "800",
      lineHeight: 44,
    },
    description: {
      color: colors.textMuted,
      fontSize: 18,
      lineHeight: 28,
      maxWidth: 520,
    },
    spinnerRow: {
      alignItems: "center",
      paddingTop: spacing.lg,
      paddingBottom: spacing.sm,
    },
  });
