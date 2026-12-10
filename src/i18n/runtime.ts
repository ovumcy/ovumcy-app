import {
  normalizeInterfaceLanguage,
  type InterfaceLanguage,
} from "../models/profile";

export const APP_LANGUAGE_LABELS: Record<InterfaceLanguage, string> = {
  en: "English",
  ru: "Русский",
  es: "Español",
  de: "Deutsch",
  fr: "Français",
  it: "Italiano",
  da: "Dansk",
  ms: "Bahasa Melayu",
};

export function resolveCopyLanguage(
  value: string | null | undefined,
): InterfaceLanguage {
  if (!value) {
    return "en";
  }

  const normalized = normalizeInterfaceLanguage(resolveLanguageTag(value));
  return normalized ?? "en";
}

export function resolveDeviceLanguage(): InterfaceLanguage {
  try {
    return resolveCopyLanguage(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return "en";
  }
}

// The effective language the preferences provider last resolved. The crash
// screen renders after that provider is gone, so it reads this instead of
// context; before the first resolve it falls back to the device locale.
let lastEffectiveLanguage: InterfaceLanguage | null = null;

export function rememberEffectiveLanguage(language: InterfaceLanguage): void {
  lastEffectiveLanguage = language;
}

export function resolveLastEffectiveLanguage(): InterfaceLanguage {
  return lastEffectiveLanguage ?? resolveDeviceLanguage();
}

// Effective UI language: an explicit override always wins; with no override the
// device locale decides, and an unsupported device locale falls back to English.
export function resolveEffectiveLanguage(
  languageOverride: InterfaceLanguage | null | undefined,
): InterfaceLanguage {
  return languageOverride ? resolveCopyLanguage(languageOverride) : resolveDeviceLanguage();
}

function resolveLanguageTag(value: string): string {
  const normalized = String(value).trim().toLowerCase().replaceAll("_", "-");
  const separatorIndex = normalized.indexOf("-");

  return separatorIndex >= 0 ? normalized.slice(0, separatorIndex) : normalized;
}
