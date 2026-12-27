import {
  createEmptyDayLogRecord,
  DAY_CYCLE_FACTOR_KEYS,
  DAY_FLOW_VALUES,
  DAY_LH_TEST_VALUES,
  DAY_PREGNANCY_TEST_VALUES,
  DAY_SEX_ACTIVITY_VALUES,
  isBarePeriodDay,
  MAX_DAY_NOTES_LENGTH,
  type DayCycleFactorKey,
  type DayFlow,
  type DayLHTest,
  type DayLogRecord,
  type DayPregnancyTest,
  type DaySexActivity,
} from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import { sanitizeDayBBTDetails } from "./bbt-measurement-details";
import { sanitizeDayMucusFields } from "./day-mucus-policy";
import { isCalendarDate } from "./profile-settings-policy";
import { normalizeDayLogSymptomIDs } from "./symptom-policy";

export const MIN_DAY_BBT_CELSIUS = 34;
export const MAX_DAY_BBT_CELSIUS = 43;

export const MIN_DAY_WEIGHT_KG = 30;
export const MAX_DAY_WEIGHT_KG = 250;
export const MIN_DAY_BP_SYSTOLIC = 60;
export const MAX_DAY_BP_SYSTOLIC = 250;
export const MIN_DAY_BP_DIASTOLIC = 40;
export const MAX_DAY_BP_DIASTOLIC = 150;

export type DayLogVisibility = {
  showSexActivity: boolean;
  showBBT: boolean;
  showBBTDetails: boolean;
  showCervicalMucus: boolean;
  showLHTest: boolean;
  showNotes: boolean;
  showCycleFactors: boolean;
  // Pregnancy metrics (weightKg/bpSystolic/bpDiastolic), shown while a
  // pregnancy or postpartum record is active. Not a profile field like
  // trackBBT -- that status lives in separate repositories, so it is
  // threaded in as an option.
  showPregnancyMetrics: boolean;
};

export type DayLogVisibilityOptions = {
  showPregnancyMetrics?: boolean;
};

export function buildDayLogVisibility(
  profile: ProfileRecord,
  options: DayLogVisibilityOptions = {},
): DayLogVisibility {
  return {
    showSexActivity: !profile.hideSexChip,
    showBBT: profile.trackBBT,
    showBBTDetails: profile.trackBBT && profile.trackBBTDetails === true,
    showCervicalMucus: profile.trackCervicalMucus,
    // A free local setting: no managed unlock gates logging an LH result.
    showLHTest: profile.trackLHTest === true,
    showNotes: profile.hideNotes !== true,
    showCycleFactors: profile.hideCycleFactors !== true,
    showPregnancyMetrics: options.showPregnancyMetrics === true,
  };
}

// The record may come from an imported file or a decoded payload, so every
// field is rebuilt by name and type-checked: an unknown key is dropped and a
// value of the wrong type degrades to the field's default instead of being
// stored as-is or throwing partway through an import.
export function sanitizeDayLogRecord(record: DayLogRecord): DayLogRecord {
  const isPeriod = record.isPeriod === true;
  const cycleStart = isPeriod && record.cycleStart === true;
  const weightKg = normalizeDayWeightKg(record.weightKg);
  const bpSystolic = normalizeDayBpSystolic(record.bpSystolic);
  const bpDiastolic = normalizeDayBpDiastolic(record.bpDiastolic);
  const bbt = normalizeDayBBT(record.bbt);

  const sanitized: DayLogRecord = {
    ...createEmptyDayLogRecord(record.date),
    isPeriod,
    cycleStart,
    isUncertain: cycleStart && record.isUncertain === true,
    flow: isPeriod ? normalizeDayFlow(record.flow) : "none",
    mood: clampDayMood(record.mood),
    sexActivity: normalizeDaySexActivity(record.sexActivity),
    bbt,
    // Kept only beside a reading (web TestBBTExclusionNeedsAReadingOnEveryWritePath):
    // a cleared or missing reading drops the exclusion on every write path.
    ...(bbt > 0 && record.bbtExcluded === true ? { bbtExcluded: true } : {}),
    ...sanitizeDayBBTDetails(record, bbt),
    ...sanitizeDayMucusFields(record),
    lhTest: normalizeDayLHTest(record.lhTest),
    pregnancyTest: normalizeDayPregnancyTest(record.pregnancyTest),
    cycleFactorKeys: normalizeDayCycleFactorKeys(stringEntries(record.cycleFactorKeys)),
    symptomIDs: normalizeDayLogSymptomIDs(stringEntries(record.symptomIDs)),
    notes: typeof record.notes === "string" ? trimDayLogNotes(record.notes) : "",
    // BP systolic/diastolic apply independently — a lone reading (e.g.
    // diastolic without systolic) is stored as given; neither value invents
    // nor drops its counterpart.
    ...(weightKg !== undefined ? { weightKg } : {}),
    ...(bpSystolic !== undefined ? { bpSystolic } : {}),
    ...(bpDiastolic !== undefined ? { bpDiastolic } : {}),
  };
  const autoFilledFrom: unknown = record.autoFilledFrom;
  return isAutoFillMarkOf(sanitized, autoFilledFrom)
    ? { ...sanitized, autoFilledFrom }
    : sanitized;
}

// The canonical key of a day: a padded date would pass the calendar check, sort
// before every date and never match one.
export function isDayKey(value: unknown): value is string {
  return typeof value === "string" && value.length === 10 && isCalendarDate(value);
}

// A mark that cannot be true is dropped and the day stays, as entered by hand.
function isAutoFillMarkOf(record: DayLogRecord, tickedDate: unknown): tickedDate is string {
  return (
    isDayKey(tickedDate) &&
    tickedDate < record.date &&
    isBarePeriodDay(record)
  );
}

function stringEntries(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

// Imported or decoded values may be padded or mixed-case (" POSITIVE "); an
// exact match would collapse a positive pregnancy test to "none" and keep
// predictions running, so the value is trimmed and lower-cased first.
function matchDayEnumValue<T extends string>(
  values: readonly T[],
  value: unknown,
  fallback: T,
): T {
  if (typeof value !== "string") {
    return fallback;
  }
  const canonical = value.trim().toLowerCase();
  return values.includes(canonical as T) ? (canonical as T) : fallback;
}

export function normalizeDayFlow(value: string): DayFlow {
  return matchDayEnumValue(DAY_FLOW_VALUES, value, "none");
}

export function normalizeDaySexActivity(value: string): DaySexActivity {
  return matchDayEnumValue(DAY_SEX_ACTIVITY_VALUES, value, "none");
}

export function normalizeDayLHTest(value: string): DayLHTest {
  return matchDayEnumValue(DAY_LH_TEST_VALUES, value, "none");
}

export function normalizeDayPregnancyTest(value: string): DayPregnancyTest {
  return matchDayEnumValue(DAY_PREGNANCY_TEST_VALUES, value, "none");
}

export function clampDayMood(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  const rounded = Math.round(value);
  if (rounded < 0) {
    return 0;
  }
  if (rounded > 5) {
    return 5;
  }

  return rounded;
}

export function normalizeDayBBT(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  const rounded = Math.round(value * 100) / 100;
  // BBT is stored canonically in Celsius; the UI converts to/from the user's unit.
  if (rounded < MIN_DAY_BBT_CELSIUS || rounded > MAX_DAY_BBT_CELSIUS) {
    return 0;
  }

  return rounded;
}

export function normalizeDayWeightKg(
  value: number | undefined,
): number | undefined {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }

  const rounded = Math.round(value * 100) / 100;
  if (rounded < MIN_DAY_WEIGHT_KG || rounded > MAX_DAY_WEIGHT_KG) {
    return undefined;
  }

  return rounded;
}

export function normalizeDayBpSystolic(
  value: number | undefined,
): number | undefined {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }

  const rounded = Math.round(value);
  if (rounded < MIN_DAY_BP_SYSTOLIC || rounded > MAX_DAY_BP_SYSTOLIC) {
    return undefined;
  }

  return rounded;
}

export function normalizeDayBpDiastolic(
  value: number | undefined,
): number | undefined {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }

  const rounded = Math.round(value);
  if (rounded < MIN_DAY_BP_DIASTOLIC || rounded > MAX_DAY_BP_DIASTOLIC) {
    return undefined;
  }

  return rounded;
}

// Length cap without trimming: the editor keeps what the user typed (a
// trailing space is part of the next word); trimming happens when the record
// is sanitized for storage.
export function capDayLogNotes(value: string): string {
  return isWithinDayNotesLimit(value)
    ? value
    : [...value].slice(0, MAX_DAY_NOTES_LENGTH).join("");
}

// The limit counts characters as ovumcy-web does, so an emoji is one of them and
// is never cut in half.
export function isWithinDayNotesLimit(value: string): boolean {
  return value.length <= MAX_DAY_NOTES_LENGTH || [...value].length <= MAX_DAY_NOTES_LENGTH;
}

export function isDayNotesLimitReached(value: string): boolean {
  return value.length >= MAX_DAY_NOTES_LENGTH && [...value].length >= MAX_DAY_NOTES_LENGTH;
}

export function trimDayLogNotes(value: string): string {
  return capDayLogNotes(value.trim());
}

export function normalizeDayCycleFactorKeys(
  values: readonly string[],
): DayCycleFactorKey[] {
  const selected = new Set<DayCycleFactorKey>();

  for (const value of values) {
    if (DAY_CYCLE_FACTOR_KEYS.includes(value as DayCycleFactorKey)) {
      selected.add(value as DayCycleFactorKey);
    }
  }

  return DAY_CYCLE_FACTOR_KEYS.filter((value) => selected.has(value));
}
