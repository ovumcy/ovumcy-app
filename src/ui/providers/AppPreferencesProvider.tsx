import type { PropsWithChildren } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Platform, useColorScheme } from "react-native";

import type {
  InterfaceLanguage,
  ProfileRecord,
  ResolvedTheme,
  ThemePreference,
} from "../../models/profile";
import {
  DEFAULT_RESOLVED_THEME,
  resolveAppLockEnabled,
  resolveScreenCaptureProtectionEnabled,
} from "../../models/profile";
import { appStorage } from "../../services/app-bootstrap-service";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import {
  rememberEffectiveLanguage,
  resolveEffectiveLanguage,
} from "../../i18n/runtime";
import { darkColors, lightColors, type AppThemeColors } from "../theme/tokens";

// Collapse the stored tri-state preference to the theme the UI actually
// renders. "system" defers to the live OS color scheme (`useColorScheme`),
// falling back to the default when the OS reports null (unknown). "light"/
// "dark" pin the theme; a legacy `null` also lands on the default. This is the
// single place "system" is turned into a concrete palette.
function resolveTheme(
  themeOverride: ThemePreference | null,
  systemColorScheme: ResolvedTheme | null,
): ResolvedTheme {
  if (themeOverride === "system") {
    return systemColorScheme ?? DEFAULT_RESOLVED_THEME;
  }

  if (themeOverride === "dark") {
    return "dark";
  }

  return DEFAULT_RESOLVED_THEME;
}

type PreferenceOverrides = Pick<
  ProfileRecord,
  "languageOverride" | "themeOverride"
> & {
  appLockEnabled?: boolean;
  screenCaptureProtectionEnabled: boolean;
};

type AppPreferencesContextValue = {
  // Persisted value only: an unsaved settings draft never previews it.
  appLockEnabled: boolean;
  clearPreferencePreview: () => void;
  colors: AppThemeColors;
  isReady: boolean;
  language: InterfaceLanguage;
  languageOverride: InterfaceLanguage | null;
  previewProfilePreferences: (profile: PreferenceOverrides) => void;
  refreshPreferences: () => Promise<void>;
  screenCaptureProtectionEnabled: boolean;
  setAppLockEnabled: (enabled: boolean) => void;
  syncProfilePreferences: (profile: PreferenceOverrides) => void;
  // The resolved theme the UI renders — always "light" or "dark", never
  // "system" (that stored value is collapsed via the live OS color scheme).
  theme: ResolvedTheme;
  themeOverride: ThemePreference | null;
};

type StaticAppPreferencesOverrides = {
  appLockEnabled?: boolean;
  isReady?: boolean;
  languageOverride?: InterfaceLanguage | null;
  screenCaptureProtectionEnabled?: boolean;
  themeOverride?: ThemePreference | null;
  // Simulate the OS color scheme for the static (test) provider so a
  // themeOverride of "system" can resolve deterministically without the live
  // useColorScheme subscription. Defaults to null (OS unknown) → light.
  systemColorScheme?: ResolvedTheme | null;
};

export function createAppPreferencesContextValue(
  overrides: StaticAppPreferencesOverrides = {},
): AppPreferencesContextValue {
  const languageOverride = overrides.languageOverride ?? null;
  const themeOverride = overrides.themeOverride ?? null;
  const theme = resolveTheme(themeOverride, overrides.systemColorScheme ?? null);

  return {
    appLockEnabled: resolveAppLockEnabled(overrides.appLockEnabled),
    clearPreferencePreview: () => {},
    colors: theme === "dark" ? darkColors : lightColors,
    isReady: overrides.isReady ?? true,
    language: resolveEffectiveLanguage(languageOverride),
    languageOverride,
    previewProfilePreferences: () => {},
    refreshPreferences: async () => {},
    screenCaptureProtectionEnabled: resolveScreenCaptureProtectionEnabled(
      overrides.screenCaptureProtectionEnabled,
    ),
    setAppLockEnabled: () => {},
    syncProfilePreferences: () => {},
    theme,
    themeOverride,
  };
}

const defaultPreferencesContext = createAppPreferencesContextValue({
  isReady: false,
});

const AppPreferencesContext = createContext<AppPreferencesContextValue>(
  defaultPreferencesContext,
);

export function AppPreferencesContextProvider({
  children,
  value,
}: PropsWithChildren<{ value: AppPreferencesContextValue }>) {
  return (
    <AppPreferencesContext.Provider value={value}>
      {children}
    </AppPreferencesContext.Provider>
  );
}

type AppPreferencesProviderProps = PropsWithChildren<{
  storage?: LocalAppStorage;
}>;

export function AppPreferencesProvider({
  children,
  storage = appStorage,
}: AppPreferencesProviderProps) {
  const [persistedOverrides, setPersistedOverrides] = useState<PreferenceOverrides>({
    languageOverride: null,
    themeOverride: null,
    screenCaptureProtectionEnabled: true,
  });
  const [previewOverrides, setPreviewOverrides] = useState<PreferenceOverrides | null>(
    null,
  );
  const [isReady, setIsReady] = useState(false);
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  // Live OS color scheme. useColorScheme subscribes to Appearance change
  // events on native and to the prefers-color-scheme media query on
  // react-native-web, so a mid-session OS theme switch re-renders here and,
  // when the preference is "system", flips the resolved theme immediately.
  // React Native manages the listener lifecycle (add on mount, remove on
  // unmount) inside the hook, so there is nothing to clean up here.
  const rawColorScheme = useColorScheme();
  const systemColorScheme: ResolvedTheme | null =
    rawColorScheme === "dark" ? "dark" : rawColorScheme === "light" ? "light" : null;

  const refreshPreferences = useCallback(async () => {
    try {
      const profile = await storage.readProfileRecord();
      setPersistedOverrides({
        languageOverride: profile.languageOverride,
        themeOverride: profile.themeOverride,
        screenCaptureProtectionEnabled: resolveScreenCaptureProtectionEnabled(
          profile.screenCaptureProtectionEnabled,
        ),
      });
      setAppLockEnabled(resolveAppLockEnabled(profile.appLockEnabled));
      setPreviewOverrides(null);
    } catch {
      setPersistedOverrides({
        languageOverride: null,
        themeOverride: null,
        screenCaptureProtectionEnabled: true,
      });
      // An unreadable setting fails closed. Nobody is stranded: on a device
      // without a passcode the lock screen opens on its first tap.
      setAppLockEnabled(true);
      setPreviewOverrides(null);
    } finally {
      setIsReady(true);
    }
  }, [storage]);

  useEffect(() => {
    void refreshPreferences();
  }, [refreshPreferences]);

  const value = useMemo<AppPreferencesContextValue>(() => {
    const effectiveOverrides = previewOverrides ?? persistedOverrides;
    const language =
      resolveEffectiveLanguage(effectiveOverrides.languageOverride);
    const theme = resolveTheme(
      effectiveOverrides.themeOverride,
      systemColorScheme,
    );

    return {
      appLockEnabled,
      clearPreferencePreview: () => {
        setPreviewOverrides(null);
      },
      colors: theme === "dark" ? darkColors : lightColors,
      isReady,
      language,
      languageOverride: effectiveOverrides.languageOverride,
      previewProfilePreferences: (profile) => {
        setPreviewOverrides({
          languageOverride: profile.languageOverride,
          themeOverride: profile.themeOverride,
          screenCaptureProtectionEnabled: resolveScreenCaptureProtectionEnabled(
            profile.screenCaptureProtectionEnabled,
          ),
        });
      },
      refreshPreferences,
      screenCaptureProtectionEnabled:
        effectiveOverrides.screenCaptureProtectionEnabled,
      setAppLockEnabled,
      syncProfilePreferences: (profile) => {
        setPersistedOverrides({
          languageOverride: profile.languageOverride,
          themeOverride: profile.themeOverride,
          screenCaptureProtectionEnabled: resolveScreenCaptureProtectionEnabled(
            profile.screenCaptureProtectionEnabled,
          ),
        });
        // Only a caller that rewrote the whole profile (a wipe) passes the lock.
        if ("appLockEnabled" in profile) {
          setAppLockEnabled(resolveAppLockEnabled(profile.appLockEnabled));
        }
        setPreviewOverrides(null);
      },
      theme,
      themeOverride: effectiveOverrides.themeOverride,
    };
  }, [
    appLockEnabled,
    persistedOverrides,
    isReady,
    previewOverrides,
    refreshPreferences,
    systemColorScheme,
  ]);

  // Web only: keep <html lang> on the effective UI language so screen readers
  // pick the right voice. Native has no document, so this is a no-op there.
  const effectiveLanguage = value.language;
  useEffect(() => {
    rememberEffectiveLanguage(effectiveLanguage);
    if (Platform.OS === "web" && typeof document !== "undefined") {
      document.documentElement.lang = effectiveLanguage;
    }
  }, [effectiveLanguage]);

  return (
    <AppPreferencesContext.Provider value={value}>
      {children}
    </AppPreferencesContext.Provider>
  );
}

export function useAppPreferences() {
  return useContext(AppPreferencesContext);
}
