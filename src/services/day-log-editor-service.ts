import { getDayLogCopy } from "../i18n/day-log-copy";
import {
  DAY_CYCLE_FACTOR_KEYS,
  createEmptyDayLogRecord,
  hasDayLogData,
  type DayCycleFactorKey,
  type DayFlow,
  type DayLHTest,
  type DayLogRecord,
  type DayBBTSite,
  type DayMucusAppearance,
  type DayMucusSensation,
  type DayPregnancyTest,
  type DaySexActivity,
  type DaySymptomID,
} from "../models/day-log";
import { MAX_PERIOD_LENGTH, type ProfileRecord } from "../models/profile";
import type { SymptomRecord } from "../models/symptom";
import type {
  DayLogChangeSet,
  DayLogUpdateReader,
  LocalAppStorage,
} from "../storage/local/storage-contract";
import { applyDayLogEdit, buildDayLogEdit, type DayLogEdit } from "./day-log-edit-service";
import {
  buildDayLogVisibility,
  type DayLogVisibilityOptions,
  MAX_DAY_BBT_CELSIUS,
  MAX_DAY_BP_DIASTOLIC,
  MAX_DAY_BP_SYSTOLIC,
  MAX_DAY_WEIGHT_KG,
  MIN_DAY_BBT_CELSIUS,
  MIN_DAY_BP_DIASTOLIC,
  MIN_DAY_BP_SYSTOLIC,
  MIN_DAY_WEIGHT_KG,
  sanitizeDayLogRecord,
} from "./day-log-policy";
import { celsiusToUnit } from "./temperature-policy";
import {
  appendAutoFilledPeriodDays,
  collectAutoFilledPeriodDaysToClear,
  shouldAutoFillPeriodWindowFromSave,
} from "./period-auto-fill-service";
import { isAllowedManualCycleStartDate } from "./manual-cycle-start-service";
import {
  collectCycleStartDates,
  repointStoredCycleStart,
  savedRowWithdrawsStoredCycleStart,
} from "./cycle-history-service";
import { addDays, formatLocalDate, parseLocalDate } from "./profile-settings-policy";
import {
  filterKnownSymptomIDs,
} from "./symptom-policy";
import { buildLocalizedEntryPickerSymptoms } from "./symptom-presentation-service";

const MIN_CANONICAL_DAY_LOG_DATE = "0001-01-01";

export type DayLogEditorViewData = {
  title: string;
  subtitle: string;
  dateLabel: string;
  visibility: ReturnType<typeof buildDayLogVisibility>;
  temperatureUnit: ProfileRecord["temperatureUnit"];
  labels: {
    periodDay: string;
    symptoms: string;
    mood: string;
    cycleFactors: string;
    cycleFactorsHint: string;
    flow: string;
    intimacy: string;
    cervicalMucus: string;
    cervicalMucusExplainer: string;
    mucusSensation: string;
    mucusAppearance: string;
    lhTest: string;
    lhTestHint: string;
    pregnancyTest: string;
    pregnancyTestHint: string;
    bbt: string;
    bbtHint: string;
    bbtRangeError: string;
    weightRangeError: string;
    bloodPressureRangeError: string;
    bbtExcluded: string;
    bbtTime: string;
    bbtTimeHint: string;
    bbtDetailsHidden: string;
    bbtSite: string;
    newThermometer: string;
    weight: string;
    weightUnit: string;
    weightHint: string;
    bloodPressure: string;
    bloodPressureUnit: string;
    bloodPressureHint: string;
    bloodPressureSystolicPlaceholder: string;
    bloodPressureDiastolicPlaceholder: string;
    notes: string;
    showMoreSymptoms: string;
    showFewerSymptoms: string;
    notesLimitReached: string;
    notesPlaceholder: string;
    periodOffHint: string;
    deleteHint: string;
    deletePrompt: string;
    deletePromptHidden: string;
  };
  actions: {
    saveLabel: string;
    updateLabel: string;
    savingLabel: string;
    savedLabel: string;
    saveFailedLabel: string;
    deleteLabel: string;
    deletedLabel: string;
    deleteFailedLabel: string;
  };
  options: {
    mood: readonly { value: number; label: string; secondaryLabel?: string }[];
    flow: readonly { value: DayFlow; label: string }[];
    sexActivity: readonly { value: DaySexActivity; label: string }[];
    mucusSensation: readonly { value: DayMucusSensation; label: string }[];
    mucusAppearance: readonly { value: DayMucusAppearance; label: string }[];
    lhTest: readonly {
      value: DayLHTest;
      label: string;
      secondaryLabel?: string;
    }[];
    bbtSite: readonly { value: DayBBTSite; label: string }[];
    pregnancyTest: readonly {
      value: DayPregnancyTest;
      label: string;
      secondaryLabel?: string;
    }[];
    cycleFactors: readonly {
      value: DayCycleFactorKey;
      label: string;
      icon: string;
    }[];
    symptoms: readonly {
      value: DaySymptomID;
      label: string;
      icon: string;
    }[];
  };
};

// The question asked before a day is cleared. Clearing removes the whole day,
// so what the day holds under fields the screen does not show is named too: the
// kinds, never the values.
export function buildClearEntryPrompt(
  record: DayLogRecord,
  { labels, visibility }: Pick<DayLogEditorViewData, "labels" | "visibility">,
): string {
  const hasDetails = visibility.showBBT && !visibility.showBBTDetails;
  const hiddenKinds: [boolean, string][] = [
    [!visibility.showSexActivity && record.sexActivity !== "none", labels.intimacy],
    [!visibility.showBBT && record.bbt > 0, labels.bbt],
    [hasDetails && Boolean(record.bbtTime), labels.bbtTime],
    [hasDetails && Boolean(record.bbtSite), labels.bbtSite],
    [hasDetails && record.newThermometer === true, labels.newThermometer],
    [!visibility.showCervicalMucus && hasMucusData(record), labels.cervicalMucus],
    [!visibility.showLHTest && record.lhTest !== "none", labels.lhTest],
    [!visibility.showCycleFactors && record.cycleFactorKeys.length > 0, labels.cycleFactors],
    [!visibility.showPregnancyMetrics && Boolean(record.weightKg), labels.weight],
    [
      !visibility.showPregnancyMetrics && Boolean(record.bpSystolic || record.bpDiastolic),
      labels.bloodPressure,
    ],
    [!visibility.showNotes && record.notes.trim().length > 0, labels.notes],
  ];
  const kinds = hiddenKinds.flatMap(([goes, label]) => (goes ? [label] : []));
  return kinds.length === 0
    ? labels.deletePrompt
    : `${labels.deletePrompt} ${labels.deletePromptHidden.replace("{kinds}", kinds.join(", "))}`;
}

function hasMucusData(record: DayLogRecord): boolean {
  return [record.cervicalMucus, record.mucusSensation, record.mucusAppearance].some(
    (value) => value !== undefined && value !== "none",
  );
}

export type LoadedDayLogEditorState = {
  profile: ProfileRecord;
  record: DayLogRecord;
  symptomRecords: SymptomRecord[];
  viewData: DayLogEditorViewData;
};

export type DayLogEditorPremiumOptions = Pick<
  DayLogVisibilityOptions,
  "showPregnancyMetrics"
>;

export async function loadDayLogEditorState(
  storage: LocalAppStorage,
  date: DayLogRecord["date"],
  locale = "en",
  premiumOptions: DayLogEditorPremiumOptions = {},
): Promise<LoadedDayLogEditorState> {
  const [profile, record, symptomRecords, activePregnancy, activePostpartum] =
    await Promise.all([
      storage.readProfileRecord(),
      storage.readDayLogRecord(date),
      storage.listSymptomRecords(),
      storage.readActivePregnancy(),
      storage.readActivePostpartum(),
    ]);
  const filteredRecord: DayLogRecord = {
    ...record,
    symptomIDs: filterKnownSymptomIDs(symptomRecords, record.symptomIDs),
  };
  // Weight/BP visibility: an active pregnancy or postpartum record.
  const resolvedPremiumOptions: DayLogEditorPremiumOptions = {
    ...premiumOptions,
    ...(activePregnancy || activePostpartum
      ? { showPregnancyMetrics: true as const }
      : {}),
  };

  return {
    profile,
    record: filteredRecord,
    symptomRecords,
    viewData: buildDayLogEditorViewData(
      profile,
      date,
      symptomRecords,
      filteredRecord.symptomIDs,
      locale,
      resolvedPremiumOptions,
    ),
  };
}

// "data_cleared": the data the edit was made to was wiped or replaced by a
// restore, so nothing was written and the edit has no day to go to.
export type DayLogSaveResult =
  | { ok: true; record: DayLogRecord }
  | { ok: false; reason: "data_cleared" | "failed" };

// Writes the edited fields onto the row stored now, read and written in one
// storage step.
export async function saveDayLogEdit(
  storage: LocalAppStorage,
  edit: DayLogEdit,
  now: Date,
): Promise<DayLogSaveResult> {
  let saved: DayLogRecord | null = null;
  try {
    await storage.updateDayLogs(async (stored) => {
      saved = null;
      if (storage.readLocalDataEpoch() !== edit.dataEpoch) {
        return null;
      }
      const { change, record } = await planDayLogSave(stored, edit, now);
      saved = record;
      return change;
    });
  } catch {
    return { ok: false, reason: "failed" };
  }

  return saved ? { ok: true, record: saved } : { ok: false, reason: "data_cleared" };
}

type DayLogSavePlan = {
  change: DayLogChangeSet;
  // How many other days lose the period that this day's tick filled in.
  clearedDayCount: number;
  record: DayLogRecord;
};

// What a save writes; auto-fill and the stored start judge the merged row.
async function planDayLogSave(
  stored: DayLogUpdateReader,
  edit: DayLogEdit,
  now: Date,
): Promise<DayLogSavePlan> {
  const [profile, symptomRecords] = await Promise.all([
    stored.readProfileRecord(),
    stored.listSymptomRecords(),
  ]);
  const relevantRecords = await loadAutoFillRelevantRecords(stored, edit.date);
  const storedRecord =
    relevantRecords.find((record) => record.date === edit.date) ??
    createEmptyDayLogRecord(edit.date);
  const merged = applyDayLogEdit(storedRecord, edit);
  const knownSymptomIDs = filterKnownSymptomIDs(symptomRecords, merged.symptomIDs);
  const normalized = sanitizeDayLogRecord({
    ...merged,
    // An id the catalog lost is not added here, and one the row already
    // holds is not this edit's to remove.
    symptomIDs: merged.symptomIDs.filter(
      (id) => knownSymptomIDs.includes(id) || storedRecord.symptomIDs.includes(id),
    ),
  });
  const recordsToWrite = new Map<string, DayLogRecord>([[normalized.date, normalized]]);
  // Neither is a day the person emptied: a day the app filled and now takes
  // back, and a day that was never stored and still holds nothing. A row for
  // it would keep an import out.
  const notStored = new Set<string>();
  let clearedDayCount = 0;
  if (
    !hasDayLogData(normalized) &&
    !relevantRecords.some((record) => record.date === normalized.date)
  ) {
    notStored.add(normalized.date);
  }

  if (shouldAutoFillPeriodWindowFromSave(profile, relevantRecords, normalized)) {
    appendAutoFilledPeriodDays(recordsToWrite, relevantRecords, normalized, profile, now);
  } else if (shouldClearAutoFilledNeighbors(profile, relevantRecords, normalized)) {
    for (const dayToClear of collectAutoFilledPeriodDaysToClear(
      relevantRecords,
      normalized.date,
    )) {
      recordsToWrite.set(
        dayToClear.date,
        sanitizeDayLogRecord({
          ...dayToClear,
          isPeriod: false,
        }),
      );
      notStored.add(dayToClear.date);
      clearedDayCount += 1;
    }
  }

  const nextProfile = await resolveStoredStartAfterSave(
    stored,
    profile,
    recordsToWrite,
    formatLocalDate(now),
  );
  return {
    change: {
      writes: [...recordsToWrite.values()].filter((record) => !notStored.has(record.date)),
      deletes: [...notStored],
      profile: nextProfile,
    },
    clearedDayCount,
    record: normalized,
  };
}

// Whether an edit records a new period day or pregnancy test further ahead than
// a cycle start may be: ovumcy-web refuses a whole file that holds one. A mark
// the day already has can be changed and removed.
export function isMarkTooFarAhead(
  shown: DayLogRecord,
  updates: Partial<DayLogRecord>,
  now: Date,
): boolean {
  const addsPeriod = updates.isPeriod === true && !shown.isPeriod;
  const addsTest =
    updates.pregnancyTest !== undefined &&
    updates.pregnancyTest !== "none" &&
    shown.pregnancyTest === "none";
  return (addsPeriod || addsTest) && !isAllowedManualCycleStartDate(shown.date, now);
}

export type PeriodOffQuestion = { acceptLabel: string; message: string };

// The question an un-tick of the stored period day asks, or null when it changes
// nothing beyond that day. It is read off the plan the save itself makes, so the
// days it counts are the days cleared (ovumcy-web periodOffEffectFor).
export async function readPeriodOffQuestion(
  storage: LocalAppStorage,
  date: DayLogRecord["date"],
  now: Date,
  locale: string,
): Promise<PeriodOffQuestion | null> {
  const todayValue = formatLocalDate(now);
  const [profile, records, storedRecord] = await Promise.all([
    storage.readProfileRecord(),
    storage.listDayLogRecordsInRange(MIN_CANONICAL_DAY_LOG_DATE, todayValue),
    storage.readDayLogRecord(date),
  ]);
  const { change, clearedDayCount } = await planDayLogSave(
    storage,
    buildDayLogEdit(storedRecord, { isPeriod: false }, storage.readLocalDataEpoch()),
    now,
  );
  const changedDates = new Set([
    ...change.writes.map((record) => record.date),
    ...change.deletes,
  ]);
  const startsBefore = collectCycleStartDates(profile, records, todayValue);
  const startsAfter = collectCycleStartDates(
    change.profile ?? profile,
    [...records.filter((record) => !changedDates.has(record.date)), ...change.writes],
    todayValue,
  );
  const movesCycleStart = startsBefore.join() !== startsAfter.join();
  if (!movesCycleStart && clearedDayCount === 0) {
    return null;
  }

  const copy = getDayLogCopy(locale);
  return {
    acceptLabel: copy.periodOffAccept,
    message:
      clearedDayCount === 0
        ? copy.periodOffMovesStart
        : movesCycleStart
          ? copy.periodOffMovesStartAndClears(clearedDayCount)
          : copy.periodOffClears(clearedDayCount),
  };
}

// The profile to write with a save, or null when profile.lastPeriodStart still
// stands: a save that withdraws it repoints it to the latest boundary left.
async function resolveStoredStartAfterSave(
  storage: DayLogUpdateReader,
  profile: ProfileRecord,
  recordsToWrite: ReadonlyMap<string, DayLogRecord>,
  todayValue: string,
): Promise<ProfileRecord | null> {
  const storedStart = profile.lastPeriodStart;
  const savedOnStoredStart = storedStart ? recordsToWrite.get(storedStart) : undefined;
  if (!storedStart || !savedOnStoredStart) {
    return null;
  }
  const [previous] = await storage.listDayLogRecordsInRange(storedStart, storedStart);
  if (!savedRowWithdrawsStoredCycleStart(savedOnStoredStart, previous ?? null)) {
    return null;
  }
  const storedRecords = await storage.listDayLogRecordsInRange(
    MIN_CANONICAL_DAY_LOG_DATE,
    todayValue,
  );
  const mergedRecords = [
    ...storedRecords.filter((record) => !recordsToWrite.has(record.date)),
    ...recordsToWrite.values(),
  ];
  return {
    ...profile,
    lastPeriodStart: repointStoredCycleStart(profile, mergedRecords, todayValue),
  };
}

// A stored day is cleared to an empty row, not removed: the row holds nothing of
// the day and tells an import that the person emptied it.
export async function clearDayLogEditorRecord(
  storage: LocalAppStorage,
  date: DayLogRecord["date"],
  now: Date,
): Promise<{ ok: true; record: DayLogRecord } | { ok: false }> {
  try {
    await storage.updateDayLogs(async (stored) => {
      const profile = await stored.readProfileRecord();
      let nextProfile: ProfileRecord | null = null;
      if (profile.lastPeriodStart === date) {
        const todayValue = formatLocalDate(now);
        const remainingRecords = (
          await stored.listDayLogRecordsInRange(MIN_CANONICAL_DAY_LOG_DATE, todayValue)
        ).filter((record) => record.date !== date);
        nextProfile = {
          ...profile,
          lastPeriodStart: repointStoredCycleStart(profile, remainingRecords, todayValue),
        };
      }
      const isStored = (await stored.listDayLogRecordsInRange(date, date)).some(
        (record) => record.date === date,
      );
      return {
        writes: isStored ? [createEmptyDayLogRecord(date)] : [],
        deletes: [],
        profile: nextProfile,
      };
    });
    return {
      ok: true,
      record: createEmptyDayLogRecord(date),
    };
  } catch {
    return { ok: false };
  }
}

export function buildDayLogEditorViewData(
  profile: ProfileRecord,
  date: DayLogRecord["date"],
  symptomRecords: readonly SymptomRecord[],
  selectedSymptomIDs: readonly DaySymptomID[] = [],
  locale = "en",
  premiumOptions: DayLogEditorPremiumOptions = {},
  personalizationOptions: {
    historyRecords?: readonly DayLogRecord[];
    now?: Date;
  } = {},
): DayLogEditorViewData {
  const dayLogCopy = getDayLogCopy(locale);
  const pickerSymptoms = buildLocalizedEntryPickerSymptoms(
    symptomRecords,
    selectedSymptomIDs,
    locale,
    personalizationOptions,
  );

  return {
    title: dayLogCopy.title,
    subtitle: dayLogCopy.subtitle,
    dateLabel: formatDayLogDateLabel(date, locale),
    visibility: buildDayLogVisibility(profile, premiumOptions),
    temperatureUnit: profile.temperatureUnit,
    labels: {
      periodDay: dayLogCopy.periodDay,
      symptoms: dayLogCopy.symptoms,
      mood: dayLogCopy.mood,
      cycleFactors: dayLogCopy.cycleFactors,
      cycleFactorsHint: dayLogCopy.cycleFactorsHint,
      flow: dayLogCopy.flow,
      intimacy: dayLogCopy.intimacy,
      cervicalMucus: dayLogCopy.cervicalMucus,
      cervicalMucusExplainer: dayLogCopy.cervicalMucusExplainer,
      mucusSensation: dayLogCopy.mucusSensation,
      mucusAppearance: dayLogCopy.mucusAppearance,
      lhTest: dayLogCopy.lhTest,
      lhTestHint: dayLogCopy.lhTestHint,
      pregnancyTest: dayLogCopy.pregnancyTest,
      pregnancyTestHint: dayLogCopy.pregnancyTestHint,
      bbt: dayLogCopy.bbt,
      bbtHint: `${dayLogCopy.bbtHint} ${profile.temperatureUnit === "f" ? "°F" : "°C"}.`,
      bbtRangeError: dayLogCopy.bbtRangeError
        .replace("{min}", celsiusToUnit(MIN_DAY_BBT_CELSIUS, profile.temperatureUnit).toFixed(1))
        .replace("{max}", celsiusToUnit(MAX_DAY_BBT_CELSIUS, profile.temperatureUnit).toFixed(1))
        .replace("{unit}", profile.temperatureUnit === "f" ? "°F" : "°C"),
      weightRangeError: dayLogCopy.weightRangeError
        .replace("{min}", String(MIN_DAY_WEIGHT_KG))
        .replace("{max}", String(MAX_DAY_WEIGHT_KG)),
      bloodPressureRangeError: dayLogCopy.bloodPressureRangeError
        .replace("{sysMin}", String(MIN_DAY_BP_SYSTOLIC))
        .replace("{sysMax}", String(MAX_DAY_BP_SYSTOLIC))
        .replace("{diaMin}", String(MIN_DAY_BP_DIASTOLIC))
        .replace("{diaMax}", String(MAX_DAY_BP_DIASTOLIC)),
      bbtExcluded: dayLogCopy.bbtExcluded,
      bbtTime: dayLogCopy.bbtTime,
      bbtTimeHint: dayLogCopy.bbtTimeHint,
      bbtDetailsHidden: dayLogCopy.bbtDetailsHidden,
      bbtSite: dayLogCopy.bbtSite,
      newThermometer: dayLogCopy.newThermometer,
      weight: dayLogCopy.weight,
      weightUnit: dayLogCopy.weightUnit,
      weightHint: dayLogCopy.weightHint,
      bloodPressure: dayLogCopy.bloodPressure,
      bloodPressureUnit: dayLogCopy.bloodPressureUnit,
      bloodPressureHint: dayLogCopy.bloodPressureHint,
      bloodPressureSystolicPlaceholder: dayLogCopy.bloodPressureSystolicPlaceholder,
      bloodPressureDiastolicPlaceholder: dayLogCopy.bloodPressureDiastolicPlaceholder,
      notes: dayLogCopy.notes,
      showMoreSymptoms: dayLogCopy.showMoreSymptoms,
      showFewerSymptoms: dayLogCopy.showFewerSymptoms,
      notesLimitReached: dayLogCopy.notesLimitReached,
      notesPlaceholder: dayLogCopy.notesPlaceholder,
      periodOffHint: dayLogCopy.periodOffHint,
      deleteHint: dayLogCopy.deleteHint,
      deletePrompt: dayLogCopy.deletePrompt,
      deletePromptHidden: dayLogCopy.deletePromptHidden,
    },
    actions: {
      saveLabel: dayLogCopy.saveDay,
      updateLabel: dayLogCopy.saveDay,
      savingLabel: dayLogCopy.saving,
      savedLabel: dayLogCopy.saved,
      saveFailedLabel: dayLogCopy.saveFailed,
      deleteLabel: dayLogCopy.deleteEntry,
      deletedLabel: dayLogCopy.deleted,
      deleteFailedLabel: dayLogCopy.deleteFailed,
    },
    options: {
      mood: [...dayLogCopy.options.mood],
      flow: [...dayLogCopy.options.flow],
      sexActivity: [...dayLogCopy.options.sexActivity],
      mucusSensation: [...dayLogCopy.options.mucusSensation],
      mucusAppearance: [...dayLogCopy.options.mucusAppearance],
      lhTest: [...dayLogCopy.options.lhTest],
      bbtSite: [...dayLogCopy.options.bbtSite],
      pregnancyTest: [...dayLogCopy.options.pregnancyTest],
      cycleFactors: DAY_CYCLE_FACTOR_KEYS.map((value) => ({
        value,
        label: dayLogCopy.options.cycleFactors[value].label,
        icon: dayLogCopy.options.cycleFactors[value].icon,
      })),
      symptoms: pickerSymptoms,
    },
  };
}

// ACOG red-flag guidance, surfaced as a soft, non-diagnostic hint next to the
// flow field (SECURITY.md "Medical safety": estimates/guidance, never a
// diagnosis). ovumcy-web carries no equivalent — its flow enum has no safety
// prompt — so these thresholds are a conservative app-only default rather than a
// ported value. Two observable bleeding patterns trigger the hint:
//
//  - Prolonged bleeding: a run of period days longer than ~7 days
//    (PROLONGED_BLEEDING_HINT_THRESHOLD_DAYS = 8, i.e. the 8th day onward).
//  - Sustained very heavy flow: the app records only a daily flow CATEGORY, not
//    the "soaking through protection every hour for several consecutive hours"
//    ACOG describes, so that criterion is proxied by several consecutive days
//    logged at the heaviest category (HEAVY_FLOW_RUN_HINT_THRESHOLD_DAYS = 3).
//
// Both are deliberately conservative: firing a little early is safe for a hint
// that only suggests raising the pattern with a clinician.
export const HEAVY_FLOW_RUN_HINT_THRESHOLD_DAYS = 3;
export const PROLONGED_BLEEDING_HINT_THRESHOLD_DAYS = 8;

export function resolveBleedingSafetyHint(
  record: DayLogRecord,
  historyRecords: readonly DayLogRecord[],
  locale = "en",
): string | null {
  if (!record.isPeriod) {
    return null;
  }

  // The live record (which may carry unsaved edits) wins over any persisted copy
  // for the same day, so the hint reacts to the flow the owner is choosing now.
  const recordsByDate = new Map(
    historyRecords.map((current) => [current.date, current]),
  );
  recordsByDate.set(record.date, record);

  const prolongedBleeding =
    contiguousDayRunLength(
      recordsByDate,
      record.date,
      (candidate) => candidate?.isPeriod === true,
    ) >= PROLONGED_BLEEDING_HINT_THRESHOLD_DAYS;

  const sustainedHeavyFlow =
    record.flow === "heavy" &&
    contiguousDayRunLength(
      recordsByDate,
      record.date,
      (candidate) => candidate?.isPeriod === true && candidate.flow === "heavy",
    ) >= HEAVY_FLOW_RUN_HINT_THRESHOLD_DAYS;

  if (!prolongedBleeding && !sustainedHeavyFlow) {
    return null;
  }

  return getDayLogCopy(locale).bleedingSafetyHint;
}

// Length of the maximal run of calendar-consecutive days around `date` whose
// records all satisfy `predicate` (the anchor day included). Both directions are
// walked so the hint fires whether the owner is editing the day that tips the
// run over or an earlier day already inside it.
function contiguousDayRunLength(
  recordsByDate: Map<string, DayLogRecord>,
  date: string,
  predicate: (record: DayLogRecord | undefined) => boolean,
): number {
  const anchor = parseLocalDate(date);
  if (!anchor || !predicate(recordsByDate.get(date))) {
    return 0;
  }

  let length = 1;
  for (let step = 1; ; step += 1) {
    const previous = recordsByDate.get(formatLocalDate(addDays(anchor, -step)));
    if (!predicate(previous)) {
      break;
    }
    length += 1;
  }
  for (let step = 1; ; step += 1) {
    const next = recordsByDate.get(formatLocalDate(addDays(anchor, step)));
    if (!predicate(next)) {
      break;
    }
    length += 1;
  }
  return length;
}

function formatDayLogDateLabel(
  date: DayLogRecord["date"],
  locale: string,
): string {
  const parsed = parseLocalDate(date);
  if (!parsed) {
    return date;
  }

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parsed);
}

async function loadAutoFillRelevantRecords(
  storage: DayLogUpdateReader,
  date: DayLogRecord["date"],
) {
  const parsedDate = parseLocalDate(date);
  if (!parsedDate) {
    return [];
  }

  return storage.listDayLogRecordsInRange(
    formatLocalDate(addDays(parsedDate, -1)),
    formatLocalDate(addDays(parsedDate, MAX_PERIOD_LENGTH - 1)),
  );
}

function shouldClearAutoFilledNeighbors(
  profile: ProfileRecord,
  existingRecords: readonly DayLogRecord[],
  nextRecord: DayLogRecord,
): boolean {
  if (!profile.autoPeriodFill || nextRecord.isPeriod) {
    return false;
  }

  const existingRecord = existingRecords.find(
    (record) => record.date === nextRecord.date,
  );
  if (!existingRecord?.isPeriod) {
    return false;
  }

  const parsedDate = parseLocalDate(nextRecord.date);
  if (!parsedDate) {
    return false;
  }

  const previousDate = formatLocalDate(addDays(parsedDate, -1));
  const previousRecord = existingRecords.find(
    (record) => record.date === previousDate,
  );
  return !previousRecord?.isPeriod;
}
