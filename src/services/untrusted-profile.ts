import {
  createDefaultProfileRecord,
  normalizeCalendarPredictionNoticeKey,
  normalizeInterfaceLanguage,
  normalizeOnboardingHelperNoticeKey,
  normalizeThemePreference,
  normalizeWeekStartDay,
  resolveCycleViews,
  resolveScreenCaptureProtectionEnabled,
  type ProfileRecord,
} from "../models/profile";
import { normalizeCycleDayReminders } from "./cycle-day-reminder-policy";
import {
  clampCycleLength,
  clampPeriodLength,
  clampReminderLeadDays,
  normalizeAgeGroup,
  normalizeCrisisContactName,
  normalizeCrisisContactPhone,
  normalizeReminderTime,
  normalizeTemperatureUnit,
  normalizeUsageGoal,
  sanitizeRestoredLastPeriodStart,
} from "./profile-settings-policy";

// Only a primitive reaches Number()/String(): a parsed JSON object whose
// toString and valueOf are not callable makes both throw, which would abort
// the whole preview instead of defaulting the one field.
function primitiveOrUndefined(value: unknown): string | number | boolean | undefined {
  return typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
    ? value
    : undefined;
}

// Collapses an untrusted profile (an imported file's, or a sync snapshot's) to a
// valid ProfileRecord with the normalizers the settings save path applies: an
// invalid value takes its neutral default instead of failing the import or the
// restore. Null for what is no record at all.
export function sanitizeUntrustedProfileRecord(candidate: unknown): ProfileRecord | null {
  if (
    typeof candidate !== "object" ||
    candidate === null ||
    Array.isArray(candidate)
  ) {
    return null;
  }

  const record = candidate as Partial<ProfileRecord>;
  const defaults = createDefaultProfileRecord();
  const lastPeriodStart = sanitizeRestoredLastPeriodStart(record.lastPeriodStart);

  return {
    lastPeriodStart,
    cycleLength: clampCycleLength(Number(primitiveOrUndefined(record.cycleLength))),
    periodLength: clampPeriodLength(Number(primitiveOrUndefined(record.periodLength))),
    autoPeriodFill:
      typeof record.autoPeriodFill === "boolean"
        ? record.autoPeriodFill
        : defaults.autoPeriodFill,
    irregularCycle: record.irregularCycle === true,
    unpredictableCycle: record.unpredictableCycle === true,
    ageGroup: normalizeAgeGroup(String(primitiveOrUndefined(record.ageGroup) ?? "")),
    usageGoal: normalizeUsageGoal(String(primitiveOrUndefined(record.usageGoal) ?? "")),
    trackBBT: record.trackBBT === true,
    trackBBTDetails: record.trackBBTDetails === true,
    temperatureUnit: normalizeTemperatureUnit(
      String(primitiveOrUndefined(record.temperatureUnit) ?? ""),
    ),
    trackCervicalMucus: record.trackCervicalMucus === true,
    trackLHTest: record.trackLHTest === true,
    hideSexChip: record.hideSexChip === true,
    hideNotes: record.hideNotes === true,
    hideCycleFactors: record.hideCycleFactors === true,
    showHistoricalPhases: record.showHistoricalPhases === true,
    dailyLogReminderEnabled: record.dailyLogReminderEnabled === true,
    upcomingPeriodReminderEnabled: record.upcomingPeriodReminderEnabled === true,
    fertileWindowReminderEnabled: record.fertileWindowReminderEnabled === true,
    kickCountReminderEnabled: record.kickCountReminderEnabled === true,
    // Personal crisis-support contact — additive optional strings,
    // absent-tolerant (a backup predating the fields lands on "" via the
    // normalizer's non-string guard), trimmed + length-capped like every other
    // imported profile value so an oversized/hostile field can't smuggle in.
    crisisContactName: normalizeCrisisContactName(record.crisisContactName),
    crisisContactPhone: normalizeCrisisContactPhone(record.crisisContactPhone),
    reminderTime: normalizeReminderTime(
      String(primitiveOrUndefined(record.reminderTime) ?? ""),
    ),
    // Number(undefined) is NaN, so a backup predating the field lands on the
    // shared default the same way an out-of-range value does.
    reminderLeadDays: clampReminderLeadDays(
      Number(primitiveOrUndefined(record.reminderLeadDays)),
    ),
    // Untrusted rule list: bounded, invalid rules dropped, ids and labels
    // re-validated, never copied through as received.
    cycleDayReminders: normalizeCycleDayReminders(record.cycleDayReminders),
    languageOverride: normalizeInterfaceLanguage(record.languageOverride),
    themeOverride: normalizeThemePreference(record.themeOverride),
    firstDayOfWeek: normalizeWeekStartDay(record.firstDayOfWeek),
    screenCaptureProtectionEnabled: resolveScreenCaptureProtectionEnabled(
      record.screenCaptureProtectionEnabled,
    ),
    ...resolveCycleViews(
      typeof record.showCycleRing === "boolean" ? record.showCycleRing : undefined,
      typeof record.showCycleRibbon === "boolean" ? record.showCycleRibbon : undefined,
    ),
    dismissedCalendarPredictionNoticeKey: normalizeCalendarPredictionNoticeKey(
      record.dismissedCalendarPredictionNoticeKey,
    ),
    dismissedOnboardingHelperNoticeKey: normalizeOnboardingHelperNoticeKey(
      record.dismissedOnboardingHelperNoticeKey,
    ),
  };
}
