import type { LocalDateISO } from "./profile";
import type { SymptomID } from "./symptom";

export const MAX_DAY_NOTES_LENGTH = 2000;

export const DAY_FLOW_VALUES = [
  "none",
  "spotting",
  "light",
  "medium",
  "heavy",
] as const;

export const DAY_SEX_ACTIVITY_VALUES = [
  "none",
  "protected",
  "unprotected",
] as const;

export const DAY_CERVICAL_MUCUS_VALUES = [
  "none",
  "dry",
  "moist",
  "creamy",
  "eggwhite",
] as const;

// Cervical mucus as two observations (ovumcy-web WEB-586): what is felt and
// what is seen. cervicalMucus stays, always derived from the pair
// (day-mucus-policy.ts), so every one-field reader keeps working.
export const DAY_MUCUS_SENSATION_VALUES = ["none", "dry", "moist", "wet"] as const;

export const DAY_MUCUS_APPEARANCE_VALUES = ["none", "creamy", "stretchy"] as const;

export const DAY_LH_TEST_VALUES = [
  "none",
  "negative",
  "high",
  "peak",
] as const;

export const DAY_PREGNANCY_TEST_VALUES = [
  "none",
  "negative",
  "positive",
] as const;

// Where a BBT reading was taken (ovumcy-web WEB-578 unit 9 bbt_site). "none"
// is a choice and patch value only: sanitize stores it as an absent key.
export const DAY_BBT_SITE_VALUES = [
  "none",
  "oral",
  "vaginal",
  "rectal",
  "axillary",
] as const;

export const DAY_CYCLE_FACTOR_KEYS = [
  "stress",
  "illness",
  "travel",
  "sleep_disruption",
  "medication_change",
  "alcohol",
] as const;

export type DayFlow = (typeof DAY_FLOW_VALUES)[number];
export type DaySexActivity = (typeof DAY_SEX_ACTIVITY_VALUES)[number];
export type DayCervicalMucus = (typeof DAY_CERVICAL_MUCUS_VALUES)[number];
export type DayMucusSensation = (typeof DAY_MUCUS_SENSATION_VALUES)[number];
export type DayMucusAppearance = (typeof DAY_MUCUS_APPEARANCE_VALUES)[number];
export type DayLHTest = (typeof DAY_LH_TEST_VALUES)[number];
export type DayPregnancyTest = (typeof DAY_PREGNANCY_TEST_VALUES)[number];
export type DayBBTSite = (typeof DAY_BBT_SITE_VALUES)[number];
export type DayCycleFactorKey = (typeof DAY_CYCLE_FACTOR_KEYS)[number];
export type DaySymptomID = SymptomID;

export type DayLogRecord = {
  date: LocalDateISO;
  isPeriod: boolean;
  cycleStart: boolean;
  isUncertain: boolean;
  flow: DayFlow;
  mood: number;
  sexActivity: DaySexActivity;
  bbt: number;
  // The owner left this day's reading out of the temperature-shift check
  // (ovumcy-web WEB-578 bbt_excluded). Present only as `true` beside a
  // reading; absent means counted. Owner-only: no reduced-trust projection
  // names it.
  bbtExcluded?: boolean;
  // How the reading was taken (ovumcy-web WEB-578 unit 9): local time as
  // "HH:MM", the site, and the first reading on a new thermometer. Each is
  // present only beside a reading and only when recorded (newThermometer only
  // as `true`). Display only: no estimate reads them. Owner-only: no
  // reduced-trust projection names them.
  bbtTime?: string;
  bbtSite?: DayBBTSite;
  newThermometer?: boolean;
  cervicalMucus: DayCervicalMucus;
  // Absent when the pair is exactly what cervicalMucus maps to (every record
  // written before the split), so readers go through resolveDayMucusPair.
  // Owner-only: no reduced-trust projection names them.
  mucusSensation?: DayMucusSensation;
  mucusAppearance?: DayMucusAppearance;
  lhTest: DayLHTest;
  pregnancyTest: DayPregnancyTest;
  cycleFactorKeys: DayCycleFactorKey[];
  symptomIDs: DaySymptomID[];
  notes: string;
  // Pregnancy-mode metrics (premium, additive). Genuinely optional — absent
  // means "not logged today", never a 0-sentinel like bbt/mood below. Legacy
  // rows and sync snapshots captured before these fields existed decode with
  // them absent; see sanitizeDayLogRecord in day-log-policy.ts.
  weightKg?: number;
  bpSystolic?: number;
  bpDiastolic?: number;
  // The ticked period day whose auto-fill wrote this one. Present only on a
  // bare period day nobody has edited since; absent means entered by hand, as
  // on every day filled before the key existed. An un-tick takes back only the
  // days that name it. Owner-only: no reduced-trust projection names it.
  autoFilledFrom?: LocalDateISO;
};

export function createEmptyDayLogRecord(date: LocalDateISO): DayLogRecord {
  return {
    date,
    isPeriod: false,
    cycleStart: false,
    isUncertain: false,
    flow: "none",
    mood: 0,
    sexActivity: "none",
    bbt: 0,
    cervicalMucus: "none",
    lhTest: "none",
    pregnancyTest: "none",
    cycleFactorKeys: [],
    symptomIDs: [],
    notes: "",
    // weightKg / bpSystolic / bpDiastolic intentionally omitted — absent,
    // not a sentinel value (see the DayLogRecord comment above).
  };
}

export function hasDayLogData(record: DayLogRecord): boolean {
  return (
    record.isPeriod ||
    record.cycleStart ||
    record.flow !== "none" ||
    record.mood > 0 ||
    record.sexActivity !== "none" ||
    record.bbt > 0 ||
    record.cervicalMucus !== "none" ||
    record.lhTest !== "none" ||
    record.pregnancyTest !== "none" ||
    record.cycleFactorKeys.length > 0 ||
    record.symptomIDs.length > 0 ||
    record.notes.trim().length > 0 ||
    (record.weightKg !== undefined && record.weightKg > 0) ||
    (record.bpSystolic !== undefined && record.bpSystolic > 0) ||
    (record.bpDiastolic !== undefined && record.bpDiastolic > 0)
  );
}

// A period day that says nothing else: no start mark, flow or other entry.
export function isBarePeriodDay(record: DayLogRecord): boolean {
  return (
    record.isPeriod &&
    !record.cycleStart &&
    !record.isUncertain &&
    !hasDayLogData({ ...record, isPeriod: false })
  );
}

export function hasDayLogSex(record: DayLogRecord): boolean {
  return record.sexActivity !== "none";
}
