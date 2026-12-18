export const DEFAULT_CYCLE_LENGTH = 28;
export const DEFAULT_PERIOD_LENGTH = 5;
export const DEFAULT_AUTO_PERIOD_FILL = false;
export const DEFAULT_TEMPERATURE_UNIT = "c";
export const DEFAULT_REMINDER_TIME = "20:00";
// Reminder lead window mirrors ovumcy-web's reminder_lead_days contract:
// 0 means "on the day itself", 14 is the widest useful lead, and 3 matches
// both web's column default and the app's previous hardcoded upcoming-period
// lead, so an owner who never touched the setting keeps identical behavior.
export const DEFAULT_REMINDER_LEAD_DAYS = 3;
export const MIN_REMINDER_LEAD_DAYS = 0;
export const MAX_REMINDER_LEAD_DAYS = 14;

// Cycle-day reminder rule bounds mirror ovumcy-web's cycle-day reminders: day
// 90 is the longest cycle length accepted anywhere, ten rules per owner, a
// short owner-entered label, and 09:00 as the hour a new rule starts from.
export const CYCLE_DAY_REMINDER_MIN_DAY = 1;
export const CYCLE_DAY_REMINDER_MAX_DAY = 90;
export const CYCLE_DAY_REMINDER_MAX_RULES = 10;
export const CYCLE_DAY_REMINDER_LABEL_MAX_LENGTH = 64;
export const DEFAULT_CYCLE_DAY_REMINDER_HOUR = 9;

export const MIN_CYCLE_LENGTH = 15;
export const MAX_CYCLE_LENGTH = 90;
export const MIN_PERIOD_LENGTH = 1;
export const MAX_PERIOD_LENGTH = 14;
export const MIN_CYCLE_RESERVE_DAYS = 10;

export type LocalDateISO = string;

export type AgeGroup = "" | "under_40" | "age_40_45" | "age_45_plus";
// A selectable age-group option. Includes "" ("Prefer not to say"), mirroring
// web's optional age (AgeGroupUnknown): age is never coerced to a default group.
export type AgeGroupOption = AgeGroup;

export type UsageGoal = "health" | "avoid_pregnancy" | "trying_to_conceive";

export type TemperatureUnit = "c" | "f";
export type InterfaceLanguage = "en" | "ru" | "es" | "de" | "fr" | "it" | "da" | "ms";
// The stored preference tri-state. "system" defers to the OS color scheme at
// runtime; "light"/"dark" pin the theme regardless of the OS. Existing rows
// stored `null` (never "system"), which keeps meaning the default light theme
// via `?? DEFAULT_RESOLVED_THEME` — adding "system" does not repurpose null.
export type ThemePreference = "light" | "dark" | "system";
// The two concrete themes the UI can actually render. `AppPreferencesProvider`
// resolves any `ThemePreference` (including "system") down to one of these
// before exposing it as `theme`, so palette consumers never see "system".
export type ResolvedTheme = "light" | "dark";
export const DEFAULT_RESOLVED_THEME: ResolvedTheme = "light";
export type PredictionMode = "regular" | "irregular" | "facts_only";
export type ReminderTime = string;
// Only the mode notices are dismiss-and-forget: dismissing one persists its
// key into dismissedCalendarPredictionNoticeKey and it never returns. The
// pregnancy-paused notice is deliberately excluded from this union (and from
// the SUPPORTED_ persistence whitelist below): it must reappear whenever an
// active pregnancy suppresses predictions again, so its dismissal lives only
// in screen session state and is never written to the profile.
export type DismissibleCalendarPredictionNoticeKey =
  | "calendar_irregular_prediction_notice_v1"
  | "calendar_unpredictable_prediction_notice_v1";
// Session-scoped notices: dismissed in screen state only, never persisted.
export type SessionCalendarPredictionNoticeKey =
  | "calendar_pregnancy_paused_prediction_notice_v1"
  | "calendar_test_paused_prediction_notice_v1"
  | "calendar_awaiting_cycle_start_notice_v1"
  | "calendar_postpartum_awaiting_cycle_notice_v1";
export type CalendarPredictionNoticeKey =
  | DismissibleCalendarPredictionNoticeKey
  | SessionCalendarPredictionNoticeKey;
export type OnboardingHelperNoticeKey = "onboarding_day1_tip_notice_v1";

export const SUPPORTED_INTERFACE_LANGUAGES = [
  "en",
  "ru",
  "es",
  "de",
  "fr",
  "it",
  "da",
  "ms",
] as const;
export const SUPPORTED_THEME_PREFERENCES = ["light", "dark", "system"] as const;
// First day of the calendar week, in JS Date.getDay() convention: 0 = Sunday,
// 1 = Monday. Mirrors web's optional "First day of the week" preference.
export type WeekStartDay = 0 | 1;
export type CycleViewKey = "ring" | "ribbon";
export const DEFAULT_WEEK_START_DAY: WeekStartDay = 0;
const MONDAY_FIRST_LANGUAGES: readonly InterfaceLanguage[] = ["da", "de", "es", "fr", "it", "ms", "ru"];

// Mirrors web's DefaultWeekStartForLanguage: the week a new profile starts with.
export function defaultWeekStartForLanguage(language: InterfaceLanguage): WeekStartDay {
  return MONDAY_FIRST_LANGUAGES.includes(language) ? 1 : DEFAULT_WEEK_START_DAY;
}
export const SUPPORTED_CALENDAR_PREDICTION_NOTICE_KEYS = [
  "calendar_irregular_prediction_notice_v1",
  "calendar_unpredictable_prediction_notice_v1",
] as const;
export const SUPPORTED_ONBOARDING_HELPER_NOTICE_KEYS = [
  "onboarding_day1_tip_notice_v1",
] as const;

// One owner-defined reminder that fires on a fixed day of the running cycle.
// `label` is owner-entered free text: it reaches the notification body only
// when `showLabel` is true, and never any log, identifier or deep link.
export type CycleDayReminder = {
  id: string;
  cycleDay: number;
  remindAtHour: number;
  label: string;
  showLabel: boolean;
};

export type ProfileRecord = {
  lastPeriodStart: LocalDateISO | null;
  cycleLength: number;
  periodLength: number;
  autoPeriodFill: boolean;
  irregularCycle: boolean;
  unpredictableCycle: boolean;
  ageGroup: AgeGroup;
  usageGoal: UsageGoal;
  trackBBT: boolean;
  // The BBT reading's measurement details in the day editor (ovumcy-web
  // WEB-578 unit 9 track_bbt_details), shown only while trackBBT is on too.
  // A hide toggle only: turning it off keeps every stored detail.
  trackBBTDetails?: boolean;
  temperatureUnit: TemperatureUnit;
  trackCervicalMucus: boolean;
  // The LH test field in the day editor (ovumcy-web track_lh_test). A free
  // local setting, off by default; the derived LH-peak insights stay behind
  // the managed advancedFertility unlock. A hide toggle only: turning it off
  // keeps every stored LH value.
  trackLHTest?: boolean;
  hideSexChip: boolean;
  hideNotes?: boolean;
  hideCycleFactors?: boolean;
  showHistoricalPhases?: boolean;
  dailyLogReminderEnabled?: boolean;
  upcomingPeriodReminderEnabled?: boolean;
  fertileWindowReminderEnabled?: boolean;
  // Optional kick-count reminder. Default OFF; only ever
  // meaningful while an active pregnancy exists at/after
  // KICK_COUNTS_START_WEEK -- see local-reminder-plan-service.ts's gating.
  // Mirrors dailyLogReminderEnabled exactly: additive, payload passthrough,
  // no storage-adapter mapping needed.
  kickCountReminderEnabled?: boolean;
  reminderTime?: ReminderTime;
  reminderLeadDays?: number;
  // Per-cycle-day reminder rules (web parity). Optional and additive: rides the
  // encrypted profile payload with no schema change, and an absent field reads
  // as no rules. Owner-only: partner projections never carry it.
  cycleDayReminders?: CycleDayReminder[];
  // Personal crisis-support contact. Additive, optional, and
  // encrypted at rest natively like every other profile field (profile rides
  // the existing encrypted payload -- no storage-adapter/schema change). These
  // are the owner's private safety data and are held to the strictest handling:
  // NEVER in logs, notification payloads, or export FILENAMES, and NEVER in a
  // partner projection at any access level (partner-shared-projection-service
  // and the PartnerSharedProfileRecord Pick both exclude them by construction --
  // see the partner-leak pins). Empty string is the "not set" state; trim +
  // length-cap normalization lives in profile-settings-policy.
  crisisContactName?: string;
  crisisContactPhone?: string;
  languageOverride: InterfaceLanguage | null;
  themeOverride: ThemePreference | null;
  firstDayOfWeek?: WeekStartDay;
  screenCaptureProtectionEnabled?: boolean;
  // Device-only: never exported, synced or imported (withoutDeviceAppLockState),
  // and changed only behind the device check (SECURITY.md, app lock). Absent
  // reads as off.
  appLockEnabled?: boolean;
  // Today's cycle views (web settings.interface.cycle_view): absent reads as
  // shown; both hidden reads as the ribbon shown (resolveCycleViews).
  showCycleRing?: boolean;
  showCycleRibbon?: boolean;
  dismissedCalendarPredictionNoticeKey?: DismissibleCalendarPredictionNoticeKey | null;
  dismissedOnboardingHelperNoticeKey?: OnboardingHelperNoticeKey | null;
  // Set once lastPeriodStart has been re-read under the write-path repoint
  // rule (stored-cycle-start-repoint-service). Rides the encrypted profile
  // payload; no schema change.
  storedCycleStartRepointVersion?: number;
};

export type CycleSettingsValues = Pick<
  ProfileRecord,
  | "lastPeriodStart"
  | "cycleLength"
  | "periodLength"
  | "autoPeriodFill"
  | "irregularCycle"
  | "unpredictableCycle"
  | "ageGroup"
  | "usageGoal"
>;

export type TrackingSettingsValues = {
  trackBBT: boolean;
  trackBBTDetails: boolean;
  temperatureUnit: TemperatureUnit;
  trackCervicalMucus: boolean;
  trackLHTest: boolean;
  hideSexChip: boolean;
  hideNotes: boolean;
  hideCycleFactors: boolean;
  showHistoricalPhases: boolean;
};

export type ReminderSettingsValues = {
  dailyLogReminderEnabled: boolean;
  upcomingPeriodReminderEnabled: boolean;
  fertileWindowReminderEnabled: boolean;
  reminderTime: ReminderTime;
  reminderLeadDays: number;
  cycleDayReminders: CycleDayReminder[];
};

export type InterfaceSettingsValues = Pick<
  ProfileRecord,
  "languageOverride" | "themeOverride"
> & {
  firstDayOfWeek: WeekStartDay;
  screenCaptureProtectionEnabled: boolean;
  showCycleRing: boolean;
  showCycleRibbon: boolean;
};

export function normalizeWeekStartDay(value: unknown): WeekStartDay {
  return value === 1 ? 1 : DEFAULT_WEEK_START_DAY;
}

export function normalizeInterfaceLanguage(
  value: string | null | undefined,
): InterfaceLanguage | null {
  if (!value) {
    return null;
  }

  return SUPPORTED_INTERFACE_LANGUAGES.includes(value as InterfaceLanguage)
    ? (value as InterfaceLanguage)
    : null;
}

export function normalizeThemePreference(
  value: string | null | undefined,
): ThemePreference | null {
  if (!value) {
    return null;
  }

  return SUPPORTED_THEME_PREFERENCES.includes(value as ThemePreference)
    ? (value as ThemePreference)
    : null;
}

// Web theme-bootstrap.js: a stored "both off" draws the ribbon, so Today always
// keeps one cycle view.
export function resolveCycleViews(
  ring: boolean | null | undefined,
  ribbon: boolean | null | undefined,
): { showCycleRing: boolean; showCycleRibbon: boolean } {
  const showCycleRing = ring !== false;
  return {
    showCycleRing,
    showCycleRibbon: ribbon !== false || !showCycleRing,
  };
}

export function resolveScreenCaptureProtectionEnabled(
  value: boolean | null | undefined,
): boolean {
  return value !== false;
}

export function resolveAppLockEnabled(value: unknown): boolean {
  return value === true;
}

export function withoutDeviceAppLockState(profile: ProfileRecord): ProfileRecord {
  const outgoing = { ...profile };
  delete outgoing.appLockEnabled;
  return outgoing;
}

export function normalizeCalendarPredictionNoticeKey(
  value: string | null | undefined,
): DismissibleCalendarPredictionNoticeKey | null {
  if (!value) {
    return null;
  }

  return SUPPORTED_CALENDAR_PREDICTION_NOTICE_KEYS.includes(
    value as DismissibleCalendarPredictionNoticeKey,
  )
    ? (value as DismissibleCalendarPredictionNoticeKey)
    : null;
}

export function normalizeOnboardingHelperNoticeKey(
  value: string | null | undefined,
): OnboardingHelperNoticeKey | null {
  if (!value) {
    return null;
  }

  return SUPPORTED_ONBOARDING_HELPER_NOTICE_KEYS.includes(
    value as OnboardingHelperNoticeKey,
  )
    ? (value as OnboardingHelperNoticeKey)
    : null;
}

export function resolvePredictionMode(
  value: Pick<ProfileRecord, "irregularCycle" | "unpredictableCycle">,
): PredictionMode {
  if (value.unpredictableCycle) {
    return "facts_only";
  }

  if (value.irregularCycle) {
    return "irregular";
  }

  return "regular";
}

export function resolvePredictionModeFlags(
  mode: PredictionMode,
): Pick<ProfileRecord, "irregularCycle" | "unpredictableCycle"> {
  switch (mode) {
    case "irregular":
      return {
        irregularCycle: true,
        unpredictableCycle: false,
      };
    case "facts_only":
      return {
        irregularCycle: false,
        unpredictableCycle: true,
      };
    default:
      return {
        irregularCycle: false,
        unpredictableCycle: false,
      };
  }
}

export function createDefaultProfileRecord(): ProfileRecord {
  return {
    lastPeriodStart: null,
    cycleLength: DEFAULT_CYCLE_LENGTH,
    periodLength: DEFAULT_PERIOD_LENGTH,
    autoPeriodFill: DEFAULT_AUTO_PERIOD_FILL,
    irregularCycle: false,
    unpredictableCycle: false,
    ageGroup: "",
    usageGoal: "health",
    trackBBT: false,
    trackBBTDetails: false,
    temperatureUnit: DEFAULT_TEMPERATURE_UNIT,
    trackCervicalMucus: false,
    trackLHTest: false,
    hideSexChip: false,
    hideNotes: false,
    hideCycleFactors: false,
    showHistoricalPhases: false,
    dailyLogReminderEnabled: false,
    upcomingPeriodReminderEnabled: false,
    fertileWindowReminderEnabled: false,
    kickCountReminderEnabled: false,
    reminderTime: DEFAULT_REMINDER_TIME,
    reminderLeadDays: DEFAULT_REMINDER_LEAD_DAYS,
    // Materialized as an empty list (not absent) so the pristine-profile
    // comparison enumerates it: a device that already holds rules is never
    // treated as untouched by a JSON import. The comparison matches lists by
    // content, since two empty lists are never the same reference.
    cycleDayReminders: [],
    // Materialized to "" (not absent) so the field is enumerated by the profile
    // pristine-comparison (import-service.profileFieldsEqual) and thus protected
    // from being clobbered by a JSON import onto a device that already has a
    // crisis contact set. "" is the canonical "not set" state.
    crisisContactName: "",
    crisisContactPhone: "",
    languageOverride: null,
    themeOverride: null,
    firstDayOfWeek: DEFAULT_WEEK_START_DAY,
    screenCaptureProtectionEnabled: true,
    showCycleRing: true,
    showCycleRibbon: true,
    dismissedCalendarPredictionNoticeKey: null,
    dismissedOnboardingHelperNoticeKey: null,
  };
}
