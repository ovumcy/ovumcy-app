import {
  DEFAULT_CYCLE_LENGTH,
  DEFAULT_PERIOD_LENGTH,
  DEFAULT_REMINDER_LEAD_DAYS,
  DEFAULT_REMINDER_TIME,
  DEFAULT_TEMPERATURE_UNIT,
  MAX_CYCLE_LENGTH,
  MAX_PERIOD_LENGTH,
  MAX_REMINDER_LEAD_DAYS,
  MIN_CYCLE_LENGTH,
  MIN_CYCLE_RESERVE_DAYS,
  MIN_PERIOD_LENGTH,
  MIN_REMINDER_LEAD_DAYS,
  type AgeGroup,
  type CycleSettingsValues,
  type InterfaceSettingsValues,
  type LocalDateISO,
  type ReminderSettingsValues,
  type TemperatureUnit,
  type TrackingSettingsValues,
  type UsageGoal,
  normalizeInterfaceLanguage,
  normalizeThemePreference,
  normalizeWeekStartDay,
  resolveCycleViews,
} from "../models/profile";

import { normalizeCycleDayReminders } from "./cycle-day-reminder-policy";

export type CycleGuidanceState = {
  invalid: boolean;
  warning: boolean;
  adjusted: boolean;
  periodLength: number;
  periodLong: boolean;
  cycleLong: boolean;
  cycleShort: boolean;
};

const CYCLE_LENGTH_LONG_WARNING_THRESHOLD = 45;
const CYCLE_LENGTH_SHORT_WARNING_THRESHOLD = 24;

export type SettingsDateBounds = {
  minDate: LocalDateISO;
  maxDate: LocalDateISO;
};

// The age group and the temperature unit are normalized on every profile read, so
// a stored value of another type falls back rather than failing each read.
export function normalizeAgeGroup(value: unknown): AgeGroup {
  switch (typeof value === "string" ? value.trim().toLowerCase() : "") {
    case "under_40":
      return "under_40";
    case "age_40_45":
      return "age_40_45";
    case "age_45_plus":
      return "age_45_plus";
    default:
      return "";
  }
}

export function normalizeUsageGoal(value: string): UsageGoal {
  switch (value.trim().toLowerCase()) {
    case "avoid_pregnancy":
      return "avoid_pregnancy";
    case "trying_to_conceive":
      return "trying_to_conceive";
    default:
      return "health";
  }
}

export function normalizeTemperatureUnit(value: unknown): TemperatureUnit {
  return typeof value === "string" && value.trim().toLowerCase() === "f"
    ? "f"
    : DEFAULT_TEMPERATURE_UNIT;
}

// Personal crisis-support contact caps. Generous but bounded: a
// name or phone longer than these is untrusted (a hostile import or a paste
// accident), so we trim and hard-cap rather than reject. "" is the "not set"
// state. Absent/non-string input tolerates to "" (never throws).
export const CRISIS_CONTACT_NAME_MAX_LENGTH = 120;
export const CRISIS_CONTACT_PHONE_MAX_LENGTH = 60;

function normalizeCrisisContactField(value: unknown, maxLength: number): string {
  if (typeof value !== "string") {
    return "";
  }
  return value.trim().slice(0, maxLength);
}

export function normalizeCrisisContactName(value: unknown): string {
  return normalizeCrisisContactField(value, CRISIS_CONTACT_NAME_MAX_LENGTH);
}

export function normalizeCrisisContactPhone(value: unknown): string {
  return normalizeCrisisContactField(value, CRISIS_CONTACT_PHONE_MAX_LENGTH);
}

// Mirrors web's optional age: an unknown/legacy age stays "" ("Prefer not to
// say") rather than being coerced to a concrete group. Age never alters the
// prediction algorithm — only the age-variability hint (45+) and UI display.
// Combined normalizer the profile-update paths call before persisting a crisis
// contact edit. Returns the two ProfileRecord fields already trimmed and
// capped, so no screen ever writes a raw user string straight onto the
// profile.
export function sanitizeCrisisContactValues(values: {
  name: unknown;
  phone: unknown;
}): { crisisContactName: string; crisisContactPhone: string } {
  return {
    crisisContactName: normalizeCrisisContactName(values.name),
    crisisContactPhone: normalizeCrisisContactPhone(values.phone),
  };
}

export function resolveDisplayedAgeGroup(ageGroup: AgeGroup): AgeGroup {
  return normalizeAgeGroup(ageGroup);
}

export function clampCycleLength(value: number): number {
  return clampInteger(value, DEFAULT_CYCLE_LENGTH, MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH);
}

export function clampPeriodLength(value: number): number {
  return clampInteger(value, DEFAULT_PERIOD_LENGTH, MIN_PERIOD_LENGTH, MAX_PERIOD_LENGTH);
}

// Mirrors web's NormalizeReminderLeadDays: out-of-range values are clamped,
// never rejected — this is a numeric preference, not a security input. A
// non-numeric value falls back to the shared default (3).
export function clampReminderLeadDays(value: number): number {
  return clampInteger(
    value,
    DEFAULT_REMINDER_LEAD_DAYS,
    MIN_REMINDER_LEAD_DAYS,
    MAX_REMINDER_LEAD_DAYS,
  );
}

export function maxPeriodLengthForCycle(cycleLength: number): number {
  const safeCycleLength = clampCycleLength(cycleLength);
  const maxAllowed = safeCycleLength - MIN_CYCLE_RESERVE_DAYS;

  if (maxAllowed < MIN_PERIOD_LENGTH) {
    return MIN_PERIOD_LENGTH;
  }
  if (maxAllowed > MAX_PERIOD_LENGTH) {
    return MAX_PERIOD_LENGTH;
  }

  return maxAllowed;
}

export function isCompatibleCycleAndPeriod(
  cycleLength: number,
  periodLength: number,
): boolean {
  return clampPeriodLength(periodLength) <= maxPeriodLengthForCycle(cycleLength);
}

export function sanitizeCycleSettingsValues(
  values: CycleSettingsValues,
): CycleSettingsValues {
  const cycleLength = clampCycleLength(values.cycleLength);
  const periodLength = clampPeriodLength(values.periodLength);

  return {
    ...values,
    cycleLength,
    periodLength,
    autoPeriodFill: values.autoPeriodFill,
    irregularCycle: values.irregularCycle,
    unpredictableCycle: values.unpredictableCycle,
    ageGroup: normalizeAgeGroup(values.ageGroup),
    usageGoal: normalizeUsageGoal(values.usageGoal),
    lastPeriodStart: values.lastPeriodStart,
  };
}

export function sanitizeTrackingSettingsValues(
  values: TrackingSettingsValues,
): TrackingSettingsValues {
  return {
    trackBBT: values.trackBBT,
    trackBBTDetails: values.trackBBTDetails,
    temperatureUnit: normalizeTemperatureUnit(values.temperatureUnit),
    trackCervicalMucus: values.trackCervicalMucus,
    trackLHTest: values.trackLHTest,
    hideSexChip: values.hideSexChip,
    hideNotes: values.hideNotes,
    hideCycleFactors: values.hideCycleFactors,
    showHistoricalPhases: values.showHistoricalPhases,
  };
}

export function normalizeReminderTime(value: string): string {
  const normalized = String(value ?? "").trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(normalized);
  if (!match) {
    return DEFAULT_REMINDER_TIME;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return DEFAULT_REMINDER_TIME;
  }

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function isValidReminderTime(value: string): boolean {
  return normalizeReminderTime(value) === String(value ?? "").trim();
}

export function sanitizeReminderSettingsValues(
  values: ReminderSettingsValues,
): ReminderSettingsValues {
  return {
    dailyLogReminderEnabled: values.dailyLogReminderEnabled,
    upcomingPeriodReminderEnabled: values.upcomingPeriodReminderEnabled,
    fertileWindowReminderEnabled: values.fertileWindowReminderEnabled,
    reminderTime: normalizeReminderTime(values.reminderTime),
    reminderLeadDays: clampReminderLeadDays(values.reminderLeadDays),
    cycleDayReminders: normalizeCycleDayReminders(values.cycleDayReminders),
  };
}

export function sanitizeInterfaceSettingsValues(
  values: InterfaceSettingsValues,
): InterfaceSettingsValues {
  return {
    languageOverride: normalizeInterfaceLanguage(values.languageOverride),
    themeOverride: normalizeThemePreference(values.themeOverride),
    firstDayOfWeek: normalizeWeekStartDay(values.firstDayOfWeek),
    screenCaptureProtectionEnabled: values.screenCaptureProtectionEnabled !== false,
    ...resolveCycleViews(values.showCycleRing, values.showCycleRibbon),
  };
}

export function resolveCycleAndPeriodDefaults(
  cycleLength: number,
  periodLength: number,
): Pick<CycleSettingsValues, "cycleLength" | "periodLength"> {
  const resolvedCycleLength = Number.isFinite(cycleLength)
    ? clampCycleLength(cycleLength)
    : DEFAULT_CYCLE_LENGTH;
  const resolvedPeriodLength = Number.isFinite(periodLength)
    ? clampPeriodLength(periodLength)
    : DEFAULT_PERIOD_LENGTH;

  return {
    cycleLength: resolvedCycleLength,
    periodLength: resolvedPeriodLength,
  };
}

export function buildCycleGuidanceState(
  cycleLength: number,
  periodLength: number,
): CycleGuidanceState {
  const safeCycleLength = clampCycleLength(cycleLength);
  const safePeriodLength = clampPeriodLength(periodLength);
  const incompatible = !isCompatibleCycleAndPeriod(safeCycleLength, safePeriodLength);

  return {
    invalid: incompatible,
    warning: false,
    adjusted: false,
    periodLength: safePeriodLength,
    periodLong: safePeriodLength > 8,
    cycleLong: safeCycleLength > CYCLE_LENGTH_LONG_WARNING_THRESHOLD,
    cycleShort: safeCycleLength < CYCLE_LENGTH_SHORT_WARNING_THRESHOLD,
  };
}

export function sanitizeLocalDateInput(raw: string): string {
  const digits = String(raw).replace(/\D+/g, "").slice(0, 8);
  if (digits.length <= 4) {
    return digits;
  }
  if (digits.length <= 6) {
    return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  }

  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

// The last year, ending today, as on the site: a floor at 1 January would leave
// a December start no date to be entered under in early January.
const SETTINGS_CYCLE_START_WINDOW_DAYS = 365;

export function getSettingsCycleStartDateBounds(now: Date): SettingsDateBounds {
  const today = atLocalDay(now);

  return {
    minDate: formatLocalDate(addDays(today, -SETTINGS_CYCLE_START_WINDOW_DAYS)),
    maxDate: formatLocalDate(today),
  };
}

// The date's number of days since 1970-01-01, or null for a string that names no
// calendar date. It reads no time zone: a zone that changed its day line has a
// date with no local midnight (Pacific/Apia, 2011-12-30), which parseLocalDate
// refuses although a day can be stored under it.
function calendarDayNumber(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return parsed.toISOString().slice(0, 10) === value.trim()
    ? parsed.getTime() / 86400000
    : null;
}

// Whether a file or a stored row may carry this date. A date to compute with
// still goes through parseLocalDate.
export function isCalendarDate(value: string): boolean {
  return calendarDayNumber(value) !== null;
}

export function parseLocalDate(value: string): Date | null {
  const normalized = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

export function formatLocalDate(value: Date): LocalDateISO {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// A restored cycle start after today is dropped, as Settings and onboarding
// refuse it: once the date arrives it reads as a cycle start, and a later
// start lifts a pregnancy pause logged before it.
export function sanitizeRestoredLastPeriodStart(
  value: unknown,
  now: Date = new Date(),
): string | null {
  if (typeof value !== "string" || !parseLocalDate(value)) {
    return null;
  }
  const normalized = value.trim();
  return normalized <= formatLocalDate(now) ? normalized : null;
}

export function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setDate(next.getDate() + days);
  return atLocalDay(next);
}

function clampInteger(
  value: number,
  fallback: number,
  minValue: number,
  maxValue: number,
): number {
  const numeric = Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(minValue, Math.min(maxValue, numeric));
}

export function atLocalDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

export function diffLocalDays(startDate: string, endDate: string): number {
  const start = calendarDayNumber(startDate);
  const end = calendarDayNumber(endDate);
  return start === null || end === null ? 0 : end - start;
}

export function diffCalendarDays(left: Date | null, right: Date): number {
  if (!left) {
    return 0;
  }
  return calendarDayCount(left, right);
}

// Whole-calendar-days between two dates, read from each date's local
// wall-clock Y/M/D. Anchoring the subtraction to UTC midnight (every UTC day
// is exactly 86_400_000 ms, with no DST discontinuity) makes the count exact
// and independent of the device time zone — matching the UTC-anchored
// `dateOnly` day arithmetic in the Go prediction source of truth. Subtracting
// raw local `getTime()` instants instead would drift by ±1h across a DST
// boundary and rely on rounding to absorb it (see docs/cycle-prediction.md).
function calendarDayCount(from: Date, to: Date): number {
  const fromUTC = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUTC = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUTC - fromUTC) / 86400000);
}
