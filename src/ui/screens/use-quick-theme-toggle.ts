import { useCallback } from "react";

import { resolveScreenCaptureProtectionEnabled } from "../../models/profile";
import {
  resolveQuickToggleTheme,
  saveQuickToggleTheme,
} from "../../services/theme-quick-toggle-service";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import { useAppPreferences } from "../providers/AppPreferencesProvider";

export function useQuickThemeToggle(storage: LocalAppStorage) {
  const { syncProfilePreferences, theme } = useAppPreferences();

  const toggleTheme = useCallback(async () => {
    try {
      const profile = await saveQuickToggleTheme(
        storage,
        resolveQuickToggleTheme(theme),
      );
      syncProfilePreferences({
        languageOverride: profile.languageOverride,
        themeOverride: profile.themeOverride,
        screenCaptureProtectionEnabled: resolveScreenCaptureProtectionEnabled(
          profile.screenCaptureProtectionEnabled,
        ),
      });
    } catch {
      // Not stored → not applied: the switch keeps showing the stored theme.
    }
  }, [storage, syncProfilePreferences, theme]);

  return { isDarkTheme: theme === "dark", toggleTheme };
}
