import { findBuiltinSymptomIDByLabel } from "../i18n/symptom-copy";
import type { DayLogRecord } from "../models/day-log";
import { BUILTIN_SYMPTOM_DEFINITIONS, type SymptomRecord } from "../models/symptom";
import { normalizeDayFlow } from "./day-log-policy";
import { formatLocalDate, isCalendarDate } from "./profile-settings-policy";
import { normalizeSymptomLabelInput, normalizeSymptomLabelKey } from "./symptom-policy";

// ovumcy-web's own JSON export ({exported_at, entries, last_period_start?}, its
// docs/export.md) read into the shapes of this app's backup, so the import has
// one walker for both files. A value is carried over as written: the walker
// sanitizes every day and counts what it does not recognise, and only what has
// no place in a DayLogRecord is judged here.

export type WebExportFile = {
  entries: unknown[];
  exportedAt: unknown;
  lastPeriodStart: unknown;
};

export type ConvertedWebExport = {
  dayLogs: DayLogRecord[];
  symptoms: SymptomRecord[];
  // The days that named a symptom this app has no place for.
  unrecognizedDayDates: Set<string>;
};

// The site calls the "Mood swings" flag `mood`; every other flag is the id.
const BUILTIN_SYMPTOM_ID_BY_FLAG = new Map(
  BUILTIN_SYMPTOM_DEFINITIONS.map(({ id }) => [id === "mood_swings" ? "mood" : id, id]),
);

export function readWebExportFile(candidate: Record<string, unknown>): WebExportFile | null {
  if (
    candidate.app !== undefined ||
    candidate.formatVersion !== undefined ||
    !Array.isArray(candidate.entries)
  ) {
    return null;
  }
  return {
    entries: candidate.entries,
    exportedAt: candidate.exported_at,
    lastPeriodStart: candidate.last_period_start,
  };
}

export function convertWebExportFile(file: WebExportFile, now: Date): ConvertedWebExport {
  const unrecognizedDayDates = new Set<string>();
  const customSymptoms = new Map<string, SymptomRecord>();
  const seenDates = new Set<string>();
  const dayLogs = file.entries.map((entry) => {
    if (!isObject(entry)) {
      // No date to place it by: the walker rejects it.
      return {} as DayLogRecord;
    }
    const symptoms = readSymptoms(entry, customSymptoms);
    // The first entry decides a date; the walker rejects the later ones, so
    // what they lost is not the restored day's.
    const date = typeof entry.date === "string" ? entry.date.trim() : "";
    if (!symptoms.recognized && !seenDates.has(date)) {
      unrecognizedDayDates.add(date);
    }
    seenDates.add(date);
    return {
      date: entry.date,
      isPeriod: entry.period,
      cycleStart: entry.cycle_start,
      isUncertain: entry.is_uncertain,
      flow: entry.flow,
      mood: entry.mood_rating,
      sexActivity: entry.sex_activity,
      bbt: entry.bbt,
      bbtExcluded: entry.bbt_excluded,
      bbtTime: entry.bbt_time,
      bbtSite: entry.bbt_site,
      newThermometer: entry.new_thermometer,
      cervicalMucus: entry.cervical_mucus,
      mucusSensation: entry.mucus_sensation,
      mucusAppearance: entry.mucus_appearance,
      lhTest: convertLHTest(entry.lh_test),
      pregnancyTest: entry.pregnancy_test,
      cycleFactorKeys: entry.cycle_factors,
      symptomIDs: symptoms.ids,
      notes: entry.notes,
    } as unknown as DayLogRecord;
  });

  return {
    dayLogs: withStoredStart(dayLogs, file.lastPeriodStart, now),
    symptoms: [...customSymptoms.values()],
    unrecognizedDayDates,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The site records one positive result, the surge itself, which is this app's
// peak; its high reading has no counterpart there.
function convertLHTest(value: unknown): unknown {
  return typeof value === "string" && value.trim().toLowerCase() === "positive" ? "peak" : value;
}

function readSymptoms(
  entry: Record<string, unknown>,
  customSymptoms: Map<string, SymptomRecord>,
): { ids: string[]; recognized: boolean } {
  const flags = entry.symptoms ?? {};
  const names = entry.other_symptoms ?? [];
  const ids: string[] = [];
  let recognized = isObject(flags) && Array.isArray(names);

  for (const [flag, value] of isObject(flags) ? Object.entries(flags) : []) {
    const id = BUILTIN_SYMPTOM_ID_BY_FLAG.get(flag);
    if (value === true && id !== undefined) {
      ids.push(id);
    } else if (value !== false) {
      recognized = false;
    }
  }

  for (const name of Array.isArray(names) ? names : []) {
    const id = resolveSymptomName(name, customSymptoms);
    if (id === null) {
      recognized = false;
    } else {
      ids.push(id);
    }
  }
  return { ids, recognized };
}

function resolveSymptomName(
  name: unknown,
  customSymptoms: Map<string, SymptomRecord>,
): string | null {
  const label = typeof name === "string" ? normalizeSymptomLabelInput(name) : null;
  if (!label?.ok) {
    return null;
  }
  // A name this app reserves for a built-in symptom, in any of its languages.
  const builtinID = findBuiltinSymptomIDByLabel(label.value);
  if (builtinID !== null) {
    return builtinID;
  }
  const key = normalizeSymptomLabelKey(label.value);
  const known = customSymptoms.get(key);
  if (known) {
    return known.id;
  }
  // The id lives in this file only: the import mints a new one.
  const id = `web_symptom_${customSymptoms.size + 1}`;
  customSymptoms.set(key, {
    id,
    slug: "",
    label: label.value,
    icon: "",
    color: "",
    isArchived: false,
    sortOrder: 0,
    isDefault: false,
  });
  return id;
}

// The site keeps the owner's start beside the days and counts it as a marked
// one, on a date no day may record. Here the mark is on a day, so the start is
// put on its own: the file's CSV does the same. A day recorded without a period,
// as spotting or with an uncertain mark, is not a start, and stays as it is.
export function withStoredStart(
  dayLogs: DayLogRecord[],
  storedStart: unknown,
  now: Date,
): DayLogRecord[] {
  const date = typeof storedStart === "string" ? storedStart.trim() : "";
  if (!isCalendarDate(date) || date > formatLocalDate(now)) {
    return dayLogs;
  }
  // The app's own file comes here unchecked: an entry may be no object at all.
  const index = (dayLogs as (Partial<DayLogRecord> | null)[]).findIndex(
    (record) => typeof record?.date === "string" && record.date.trim() === date,
  );
  const recorded = dayLogs[index];
  if (!recorded) {
    return [...dayLogs, { date, isPeriod: true, cycleStart: true } as DayLogRecord];
  }
  if (
    recorded.isPeriod !== true ||
    recorded.isUncertain === true ||
    normalizeDayFlow(recorded.flow) === "spotting"
  ) {
    return dayLogs;
  }
  return dayLogs.map((record, position) =>
    position === index ? { ...recorded, cycleStart: true } : record,
  );
}
