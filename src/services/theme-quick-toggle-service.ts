import type { ProfileRecord, ResolvedTheme, ThemePreference } from "../models/profile";
import type { LocalAppStorage } from "../storage/local/storage-contract";

// The quick switch flips what the user currently sees, so a "system" preference
// resolved to dark becomes an explicit "light" pin (and vice versa).
export function resolveQuickToggleTheme(current: ResolvedTheme): ThemePreference {
  return current === "dark" ? "light" : "dark";
}

// Stored at once, merged onto the latest profile so no other setting is
// clobbered. The Interface settings card reloads the profile on focus and so
// adopts the new value as its saved baseline, never as an unsaved draft.
export async function saveQuickToggleTheme(
  storage: LocalAppStorage,
  next: ThemePreference,
): Promise<ProfileRecord> {
  const current = await storage.readProfileRecord();
  const nextProfile: ProfileRecord = { ...current, themeOverride: next };
  await storage.writeProfileRecord(nextProfile);
  return nextProfile;
}
