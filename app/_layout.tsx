import { Stack } from "expo-router";
import type { ErrorBoundaryProps } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { appStorage } from "../src/services/app-bootstrap-service";
import { runAppLaunchTasks } from "../src/services/app-launch-tasks";
import { createPlatformLocalReminderScheduler } from "../src/services/platform-local-reminder-scheduler";
import { useAppScreenProtection } from "../src/security/app-screen-protection";
import { partnerShareSecretStore } from "../src/sync/app-partner-share-service";
import { syncSecretStore } from "../src/sync/app-sync-service";
import {
  certPinStore,
  deviceKeyStore,
  entitlementTokenStore,
  wipeMarkStore,
} from "../src/sync/app-wipe-scope-secret-stores";
import { ConfirmDialogProvider } from "../src/ui/confirm/ConfirmDialogProvider";
import { AppLockGate } from "../src/ui/navigation/AppLockGate";
import {
  AppPreferencesProvider,
  useAppPreferences,
} from "../src/ui/providers/AppPreferencesProvider";
import { AppErrorScreen } from "../src/ui/screens/AppErrorScreen";

// F9 note: the invite_token scrub for web targets is bootstrapped from
// index.js (see src/security/web-invite-token-scrub-bootstrap.ts). By the
// time expo-router lazy-loads this layout, window.location has already
// been cleaned and the token (if any) is stashed in the in-memory buffer.

export default function RootLayout() {
  const [profileSettled, setProfileSettled] = useState(false);
  useEffect(() => {
    void runAppLaunchTasks(
      appStorage,
      createPlatformLocalReminderScheduler(),
      () => setProfileSettled(true),
      syncSecretStore,
      {
        certPinStore,
        deviceKeyStore,
        entitlementTokenStore,
        partnerShareSecretStore,
        wipeMarkStore,
      },
    ).catch(() => {
      // The profile gate is opened before the rebuild, which is best effort.
    });
  }, []);

  if (!profileSettled) {
    return null;
  }

  return (
    <AppPreferencesProvider>
      <RootNavigator />
    </AppPreferencesProvider>
  );
}

// expo-router renders this in place of the crashed tree, including
// AppPreferencesProvider itself — so AppErrorScreen must stay
// context-free (see its own file for the constraint).
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <AppErrorScreen
      onRetry={() => {
        void retry();
      }}
    />
  );
}

function RootNavigator() {
  const { colors, screenCaptureProtectionEnabled } = useAppPreferences();
  const screenProtectionSettled = useAppScreenProtection(
    screenCaptureProtectionEnabled,
  );

  if (!screenProtectionSettled) {
    return null;
  }

  return (
    <GestureHandlerRootView
      style={{ backgroundColor: colors.background, flex: 1 }}
    >
      <AppLockGate>
        <ConfirmDialogProvider>
          <View style={{ flex: 1 }}>
            <Stack
              screenOptions={{
                contentStyle: { backgroundColor: "transparent" },
                headerShown: false,
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="onboarding" />
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="backup-sync" />
              <Stack.Screen name="sync-account-security" />
              <Stack.Screen name="partner-shared" />
              <Stack.Screen name="privacy" />
              <Stack.Screen name="about" />
            </Stack>
          </View>
        </ConfirmDialogProvider>
      </AppLockGate>
    </GestureHandlerRootView>
  );
}
