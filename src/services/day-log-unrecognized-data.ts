import {
  DAY_CERVICAL_MUCUS_VALUES,
  DAY_CYCLE_FACTOR_KEYS,
  DAY_FLOW_VALUES,
  DAY_LH_TEST_VALUES,
  DAY_MUCUS_APPEARANCE_VALUES,
  DAY_MUCUS_SENSATION_VALUES,
  DAY_PREGNANCY_TEST_VALUES,
  DAY_SEX_ACTIVITY_VALUES,
  DAY_BBT_SITE_VALUES,
  MAX_DAY_NOTES_LENGTH,
  type DayLogRecord,
} from "../models/day-log";
import { parseStoredBBTTime } from "./bbt-measurement-details";
import {
  normalizeDayBBT,
  normalizeDayBpDiastolic,
  normalizeDayBpSystolic,
  normalizeDayWeightKg,
} from "./day-log-policy";
import { isCalendarDate } from "./profile-settings-policy";

type DayLogField = Exclude<keyof DayLogRecord, "date">;

function isWordOf(words: readonly string[]) {
  return (value: unknown): boolean =>
    typeof value === "string" && (value.trim() === "" || words.includes(value.trim().toLowerCase()));
}

function isBoolean(value: unknown): boolean {
  return typeof value === "boolean";
}

function isListOf(isKnown: (item: string) => boolean) {
  return (value: unknown): boolean =>
    Array.isArray(value) && value.every((item) => typeof item === "string" && isKnown(item));
}

function isReading(normalize: (value: number) => number | undefined) {
  return (value: unknown): boolean =>
    typeof value === "number" && normalize(value) !== undefined;
}

// Typed as a full record, so a new day-log field fails the build here instead
// of being lost by an import without a word.
const FIELD_CHECKS: Record<Exclude<DayLogField, "symptomIDs">, (value: unknown) => boolean> = {
  autoFilledFrom: (value) => typeof value === "string" && isCalendarDate(value),
  bbt: (value) => value === 0 || isReading((bbt) => normalizeDayBBT(bbt) || undefined)(value),
  bbtExcluded: isBoolean,
  bbtSite: isWordOf(DAY_BBT_SITE_VALUES),
  bbtTime: (value) => value === "" || parseStoredBBTTime(value) !== null,
  bpDiastolic: isReading(normalizeDayBpDiastolic),
  bpSystolic: isReading(normalizeDayBpSystolic),
  cervicalMucus: isWordOf(DAY_CERVICAL_MUCUS_VALUES),
  cycleFactorKeys: isListOf((key) => (DAY_CYCLE_FACTOR_KEYS as readonly string[]).includes(key)),
  cycleStart: isBoolean,
  flow: isWordOf(DAY_FLOW_VALUES),
  isPeriod: isBoolean,
  isUncertain: isBoolean,
  lhTest: isWordOf(DAY_LH_TEST_VALUES),
  mood: (value) => typeof value === "number" && value >= 0 && value <= 5,
  mucusAppearance: isWordOf(DAY_MUCUS_APPEARANCE_VALUES),
  mucusSensation: isWordOf(DAY_MUCUS_SENSATION_VALUES),
  newThermometer: isBoolean,
  notes: (value) => typeof value === "string" && value.trim().length <= MAX_DAY_NOTES_LENGTH,
  pregnancyTest: isWordOf(DAY_PREGNANCY_TEST_VALUES),
  sexActivity: isWordOf(DAY_SEX_ACTIVITY_VALUES),
  weightKg: isReading(normalizeDayWeightKg),
};
const CHECKED_FIELDS = Object.keys(FIELD_CHECKS) as (keyof typeof FIELD_CHECKS)[];

// Whether sanitizeDayLogRecord leaves out or cuts something a file's day says:
// a word, type or number the field does not take, or a symptom that is not in
// the list. A value it drops by rule (a flow on a day without a period, a
// detail beside no reading) is known, and an absent one says nothing.
export function hasUnrecognizedDayLogData(
  record: Partial<DayLogRecord>,
  isKnownSymptomID: (id: string) => boolean,
): boolean {
  const isKnown = (field: DayLogField, check: (value: unknown) => boolean) => {
    const value: unknown = record[field];
    return value === undefined || value === null || check(value);
  };
  return !(
    CHECKED_FIELDS.every((field) => isKnown(field, FIELD_CHECKS[field])) &&
    isKnown("symptomIDs", isListOf((id) => id.trim() === "" || isKnownSymptomID(id.trim())))
  );
}
