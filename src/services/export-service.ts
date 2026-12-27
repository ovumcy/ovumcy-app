import type {
  ExportArtifactContent,
  ExportArtifactKind,
  ExportBackupEnvelope,
  ExportCSVRow,
  ExportCycleSummary,
  ExportDataSummary,
  ExportDayLogEntry,
  ExportFormat,
  ExportSymptomFlags,
  ExportRangeValues,
  LoadedExportState,
} from "../models/export";
import { createEmptyDayLogRecord, hasDayLogData, type DayLogRecord } from "../models/day-log";
import type {
  ContractionSession,
  KickCountSession,
  PregnancyRecord,
} from "../models/pregnancy";
import type { PostpartumRecord } from "../models/postpartum";
import type { ScreeningResponse } from "../models/screening";
import {
  type LocalDateISO,
  type ProfileRecord,
  withoutDeviceAppLockState,
} from "../models/profile";
import type { SymptomRecord } from "../models/symptom";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import {
  cycleHistoryStart,
  MIN_DAY_LOG_DATE,
  loadPregnancySpans,
  selectWholeClustersFrom,
} from "./cycle-history-records";
import { readLatestBirthDate } from "./cycle-postpartum-gate";
import {
  buildCycleHistorySummary,
  collectCycleStartDates,
  type PregnancySpan,
} from "./cycle-history-service";
import { cycleDayOf, describeCycleTemperatures } from "./cycle-temperature-description";
import type { ExportPDFBuildInput } from "./export-pdf-service";
import {
  applyExportPreset,
  createDefaultExportRangeValues,
  createEmptyExportSummary,
  resolveExportBounds,
  resolveExportPresetSelection,
  type ExportValidationErrorCode,
  validateExportRangeValues,
} from "./export-policy";
import { sanitizeDayBBTDetails } from "./bbt-measurement-details";
import { dayHasPeakMucus, resolveDayMucusPair } from "./day-mucus-policy";
import {
  addDays,
  diffLocalDays,
  formatLocalDate,
  isCalendarDate,
  parseLocalDate,
} from "./profile-settings-policy";
import { withoutStoredCycleStartRepointState } from "./stored-cycle-start-repoint-service";
import { normalizeSymptomLabelKey } from "./symptom-policy";
import { celsiusToUnit, roundTemperature } from "./temperature-policy";

export type ExportArtifact = {
  filename: string;
  mimeType: string;
  content: ExportArtifactContent;
};

export type ExportServiceDependencies = {
  buildPDFContent?: (input: ExportPDFBuildInput) => Promise<Uint8Array>;
};

export type ExportBuildOptions = {
  // The JSON export's opt-in cycles section; the cycles CSV always has it.
  includeCycleSummaries?: boolean;
};

export type LoadExportStateResult = {
  state: LoadedExportState;
  errorCode: ExportValidationErrorCode | null;
};

export type BuildExportArtifactResult =
  | {
      ok: true;
      artifact: ExportArtifact;
      state: LoadedExportState;
    }
  | {
      ok: false;
      errorCode: ExportValidationErrorCode | "generic";
      state: LoadedExportState;
    };

// ovumcy-web exportCSVHeaders, in its order and with its names: a consumer of
// either file reads the shared columns at the same positions. BBT is always
// Celsius, as on web, whatever unit the app displays.
export const EXPORT_CSV_HEADERS = [
  "Date",
  "Period",
  "Flow",
  "Mood rating",
  "Sex activity",
  "BBT (C)",
  "Cervical mucus",
  "Cramps",
  "Headache",
  "Acne",
  "Mood",
  "Bloating",
  "Fatigue",
  "Breast tenderness",
  "Back pain",
  "Nausea",
  "Spotting",
  "Irritability",
  "Insomnia",
  "Food cravings",
  "Diarrhea",
  "Constipation",
  "Swelling",
  "Cycle factors",
  "Other",
  "Notes",
  "Pregnancy test",
  "Cycle start",
  "Uncertain",
  "LH test",
  "BBT excluded",
  "BBT time",
  "BBT site",
  "New thermometer",
  "Mucus sensation",
  "Mucus appearance",
  "Cycle number",
  "Cycle day",
  // App-only pregnancy metrics, after every shared column. See ExportCSVRow
  // in models/export.ts for why contraction sessions have no CSV column.
  "Weight (kg)",
  "BP systolic (mmHg)",
  "BP diastolic (mmHg)",
  "Kick count",
] as const;

// ovumcy-web ExportCycleCSVHeaders, in its order.
export const EXPORT_CYCLE_CSV_HEADERS = [
  "Cycle",
  "Start",
  "Length",
  "Temperature shift",
  "Shift rule",
  "First higher reading (cycle day)",
  "Excluded readings",
  "New thermometer (cycle day)",
  "Last peak-type mucus (cycle day)",
] as const;

const EXPORT_SYMPTOM_COLUMNS_BY_LABEL: Record<string, keyof ExportSymptomFlags> = {
  cramps: "cramps",
  headache: "headache",
  acne: "acne",
  "mood swings": "mood",
  bloating: "bloating",
  fatigue: "fatigue",
  "breast tenderness": "breastTenderness",
  "back pain": "backPain",
  nausea: "nausea",
  spotting: "spotting",
  irritability: "irritability",
  insomnia: "insomnia",
  "food cravings": "foodCravings",
  diarrhea: "diarrhea",
  constipation: "constipation",
  swelling: "swelling",
};

export async function loadLocalExportState(
  storage: LocalAppStorage,
  now: Date,
  values?: ExportRangeValues,
): Promise<LoadExportStateResult> {
  const [availableSummary, recordDates] = await Promise.all([
    storage.readDayLogSummary(),
    // A failed read keeps the day-log bounds rather than failing Settings.
    readExportedRecordDateSpan(storage, formatLocalDate(now)).catch(() => null),
  ]);
  const normalizedAvailable = widenSummaryToDateSpan(
    normalizeExportSummary(availableSummary),
    recordDates,
  );
  const bounds = resolveExportBounds(normalizedAvailable, now);
  const draftValues = values
    ? normalizeExportRangeValues(values, bounds, now)
    : createDefaultExportRangeValues(normalizedAvailable, now);

  const validation = validateExportRangeValues(draftValues, bounds);
  if (!validation.ok) {
    return {
      errorCode: validation.errorCode,
      state: {
        values: {
          ...draftValues,
          preset: resolveExportPresetSelection(draftValues, bounds, now),
        },
        availableSummary: normalizedAvailable,
        summary: createEmptyExportSummary(),
        bounds,
      },
    };
  }

  const summary = normalizeExportSummary(
    await storage.readDayLogSummary(validation.fromDate, validation.toDate),
  );

  return {
    errorCode: null,
    state: {
      values: {
        ...draftValues,
        fromDate: validation.fromDate,
        toDate: validation.toDate,
        preset: resolveExportPresetSelection(
          {
            ...draftValues,
            fromDate: validation.fromDate,
            toDate: validation.toDate,
          },
          bounds,
          now,
        ),
      },
      availableSummary: normalizedAvailable,
      summary,
      bounds,
    },
  };
}

// Reads the export section again under the range on the screen. An end date left
// at the last possible day moves with it, so a range up to "today" does not stop
// at the day the screen was opened.
export function reloadLocalExportState(
  storage: LocalAppStorage,
  now: Date,
  shown?: LoadedExportState,
): Promise<LoadExportStateResult> {
  if (!shown) {
    return loadLocalExportState(storage, now);
  }
  const { bounds, values } = shown;
  return values.preset === "custom" && values.toDate === bounds.maxDate
    ? loadLocalExportState(storage, now).then(({ state }) =>
        loadLocalExportState(storage, now, {
          ...values,
          toDate: state.bounds.maxDate ?? values.toDate,
        }),
      )
    : loadLocalExportState(storage, now, values);
}

export async function buildLocalExportArtifact(
  storage: LocalAppStorage,
  state: LoadedExportState,
  format: ExportArtifactKind,
  now: Date,
  dependencies: ExportServiceDependencies = {},
  options: ExportBuildOptions = {},
): Promise<BuildExportArtifactResult> {
  const refreshed = await loadLocalExportState(storage, now, state.values);
  const validation = validateExportRangeValues(refreshed.state.values, refreshed.state.bounds);
  if (!validation.ok) {
    return {
      ok: false,
      errorCode: validation.errorCode,
      state: refreshed.state,
    };
  }

  try {
    // Pregnancy-mode + postpartum/screening collections, never
    // premium-gated -- fetched alongside the existing profile/symptoms/dayLogs
    // reads, precisely scoped per format so the PDF path (these sections out of
    // v1 scope) never touches these repos: JSON needs all of them; CSV needs
    // only kick sessions (for the per-day kickCount sum -- weightKg/bp already
    // live on dayLogs). Pregnancies and postpartum records are NOT date-ranged
    // (both episodic; see buildJSONArtifact); kick/contraction sessions are
    // ranged at the storage layer the same way dayLogs are, and screening
    // responses are ranged in-service by completion date (their repo exposes no
    // range read -- it is an append-only history).
    const needsPregnancies = format === "json";
    const needsKickSessions = format === "json" || format === "csv";
    const needsContractionSessions = format === "json";
    const needsPostpartum = format === "json";
    const needsScreening = format === "json";
    // Only the PDF path needs to know whether a pregnancy is currently
    // ACTIVE (to suppress phantom current-cycle fertility signals) -- CSV/JSON
    // already export full pregnancy data unconditionally (see the "never
    // reads... exports full pregnancy data regardless" test), so this stays
    // scoped like the other needs* reads above rather than always-fetched.
    const needsActivePregnancy = format === "pdf";
    // The day logs are read once over the whole history and the export range
    // is cut from that read below: whether a period day opens a cycle depends
    // on the days around it, so cycle placement (CSV/JSON) and the PDF's
    // shared cycle history both need what lies before the range.
    const todayValue = formatLocalDate(now);
    const dayLogsFrom = MIN_DAY_LOG_DATE;
    const dayLogsTo = validation.toDate > todayValue ? validation.toDate : todayValue;

    const [
      profile,
      symptomRecords,
      storedDayLogs,
      pregnancies,
      kickSessions,
      contractionSessions,
      postpartumRecords,
      allScreeningResponses,
      activePregnancy,
      activePostpartum,
    ] = await Promise.all([
      storage.readProfileRecord(),
      storage.listSymptomRecords(),
      storage.listDayLogRecordsInRange(dayLogsFrom, dayLogsTo),
      needsPregnancies
        ? storage.listPregnancyRecords()
        : Promise.resolve<PregnancyRecord[]>([]),
      needsKickSessions
        ? storage.listKickSessions(validation.fromDate, validation.toDate)
        : Promise.resolve<KickCountSession[]>([]),
      needsContractionSessions
        ? listFilledContractionSessions(storage, validation.fromDate, validation.toDate)
        : Promise.resolve<ContractionSession[]>([]),
      needsPostpartum
        ? storage.listPostpartumRecords()
        : Promise.resolve<PostpartumRecord[]>([]),
      needsScreening
        ? storage.listScreeningResponses()
        : Promise.resolve<ScreeningResponse[]>([]),
      needsActivePregnancy
        ? storage.readActivePregnancy()
        : Promise.resolve<PregnancyRecord | null>(null),
      needsActivePregnancy
        ? storage.readActivePostpartum()
        : Promise.resolve<PostpartumRecord | null>(null),
    ]);
    // An emptied day is not a recorded one, so no file lists it.
    const dayLogs = storedDayLogs.filter(
      (record) =>
        record.date >= validation.fromDate &&
        record.date <= validation.toDate &&
        hasDayLogData(record),
    );
    const cycleStarts =
      format === "pdf"
        ? []
        : collectExportCycleStarts(
            profile,
            storedDayLogs,
            todayValue,
            validation.fromDate,
            validation.toDate,
          );
    const needsCycleSummaries =
      format === "cycles" || (format === "json" && options.includeCycleSummaries === true);
    const pregnancyRead =
      needsCycleSummaries || format === "pdf"
        ? await loadPregnancySpans(storage, storedDayLogs, now, "on_evidence", {
            pregnancies: needsPregnancies ? pregnancies : undefined,
            postpartumRecords: needsPostpartum ? postpartumRecords : undefined,
            activePregnancy: needsActivePregnancy ? activePregnancy : undefined,
            activePostpartum: needsActivePregnancy ? activePostpartum : undefined,
          })
        : null;
    const pregnancySpans = pregnancyRead?.spans ?? [];
    const cycleSummaries = needsCycleSummaries
      ? buildExportCycleSummaries(
          profile,
          storedDayLogs,
          cycleStarts,
          now,
          validation.toDate,
          pregnancySpans,
        )
      : null;
    const latestBirthDate =
      format === "pdf"
        ? await readLatestBirthDate(storage, pregnancyRead)
        : null;
    const cycleHistoryLogs =
      format === "pdf"
        ? selectWholeClustersFrom(
            storedDayLogs.filter((record) => record.date <= todayValue),
            cycleHistoryStart(now),
          )
        : [];

    // Screening responses are ranged by completion date like sessions (the
    // repo has no range read, so filter here). LocalDateISO is YYYY-MM-DD, so
    // lexical comparison is date-correct. Empty for CSV/PDF (never fetched).
    const screeningResponses = allScreeningResponses.filter(
      (response) =>
        response.date >= validation.fromDate &&
        response.date <= validation.toDate,
    );

    const artifact =
      format === "json"
        ? buildJSONArtifact(
            profile,
            symptomRecords,
            dayLogs,
            pregnancies,
            kickSessions,
            contractionSessions,
            postpartumRecords,
            screeningResponses,
            cycleStarts,
            cycleSummaries,
            refreshed.state.values,
            refreshed.state.summary,
            now,
          )
        : format === "cycles"
          ? buildCycleSummariesCSVArtifact(cycleSummaries!, now)
          : format === "csv"
          ? buildCSVArtifact(
              profile,
              symptomRecords,
              dayLogs,
              kickSessions,
              cycleStarts,
              refreshed.state.values,
              now,
            )
          : await buildPDFArtifact(
              profile,
              symptomRecords,
              dayLogs,
              cycleHistoryLogs,
              now,
              dependencies.buildPDFContent ?? defaultBuildPDFContent,
              activePregnancy !== null,
              latestBirthDate ?? undefined,
              pregnancySpans,
            );

    return {
      ok: true,
      artifact,
      state: refreshed.state,
    };
  } catch {
    return {
      ok: false,
      errorCode: "generic",
      state: refreshed.state,
    };
  }
}

export function normalizeExportRangeValues(
  values: ExportRangeValues,
  bounds: LoadedExportState["bounds"],
  now: Date,
): ExportRangeValues {
  if (values.preset !== "custom") {
    return applyExportPreset(values.preset, bounds, now);
  }

  return {
    preset: "custom",
    fromDate: String(values.fromDate || "").trim(),
    toDate: String(values.toDate || "").trim(),
  };
}

function buildJSONArtifact(
  profile: ProfileRecord,
  symptomRecords: SymptomRecord[],
  dayLogs: DayLogRecord[],
  pregnancies: PregnancyRecord[],
  kickSessions: KickCountSession[],
  contractionSessions: ContractionSession[],
  postpartumRecords: PostpartumRecord[],
  screeningResponses: ScreeningResponse[],
  cycleStarts: readonly string[],
  cycleSummaries: ExportCycleSummary[] | null,
  values: ExportRangeValues,
  summary: ExportDataSummary,
  now: Date,
): ExportArtifact {
  const payload: ExportBackupEnvelope = {
    app: "ovumcy",
    formatVersion: 4,
    exportedAt: now.toISOString(),
    preset: values.preset,
    range: {
      fromDate: values.fromDate || null,
      toDate: values.toDate || null,
    },
    summary,
    profile: withoutDeviceAppLockState(withoutStoredCycleStartRepointState(profile)),
    symptoms: symptomRecords,
    dayLogs: dayLogs.map((record) =>
      withExportCyclePosition(
        values.preset === "all"
          ? record
          : withoutAutoFillMarkBefore(record, values.fromDate),
        cycleStarts,
      ),
    ),
    // Pregnancy records are episodic (they can span far beyond the selected
    // day-log range, e.g. an active pregnancy's due date), so unlike dayLogs/
    // kickSessions/contractionSessions they are NOT filtered by the export
    // date range -- every pregnancy record on-device is always included, the
    // same "full snapshot regardless of range" treatment `profile` already
    // gets in this envelope.
    pregnancies,
    kickSessions,
    contractionSessions,
    // Postpartum records are episodic just like pregnancies (a recovery episode
    // spans weeks beyond any single day-log window), so they are NOT ranged --
    // every postpartum record on-device is always included. Screening responses
    // ARE ranged by completion date (already filtered in buildLocalExportArtifact,
    // like kick/contraction sessions), since a screening is a point-in-time
    // check-in that fits a date window.
    postpartumRecords,
    screeningResponses,
    ...(cycleSummaries ? { cycles: cycleSummaries } : {}),
  };

  return {
    filename: buildExportFilename("json", now),
    mimeType: "application/json",
    content: `${JSON.stringify(payload, null, 2)}\n`,
  };
}

function buildCSVArtifact(
  profile: ProfileRecord,
  symptomRecords: SymptomRecord[],
  dayLogs: DayLogRecord[],
  kickSessions: KickCountSession[],
  cycleStarts: readonly string[],
  values: ExportRangeValues,
  now: Date,
): ExportArtifact {
  const rows = withStoredCycleStartRow(
    buildExportCSVRows(dayLogs, symptomRecords, "c", kickSessions),
    storedCycleStart(profile, values),
  ).map((row) => withExportCyclePosition(row, cycleStarts));

  return {
    filename: buildExportFilename("csv", now),
    mimeType: "text/csv",
    content: serializeExportCSV(EXPORT_CSV_HEADERS, rows, values),
  };
}

function buildCycleSummariesCSVArtifact(
  summaries: readonly ExportCycleSummary[],
  now: Date,
): ExportArtifact {
  return {
    // Under the export prefix, so the boot sweep drops it like every export.
    filename: `ovumcy-export-cycles-${formatLocalDate(now)}.csv`,
    mimeType: "text/csv",
    content: serializeExportCycleSummariesCSV(summaries),
  };
}

async function buildPDFArtifact(
  profile: ProfileRecord,
  symptomRecords: SymptomRecord[],
  dayLogs: DayLogRecord[],
  cycleHistoryLogs: DayLogRecord[],
  now: Date,
  buildPDFContent: (input: ExportPDFBuildInput) => Promise<Uint8Array>,
  suppressPredictions: boolean,
  latestBirthDate: string | undefined,
  pregnancySpans: readonly PregnancySpan[],
): Promise<ExportArtifact> {
  const content = await buildPDFContent({
    now,
    dayLogs,
    cycleHistoryLogs,
    profile,
    symptomRecords,
    suppressPredictions,
    ...(latestBirthDate !== undefined ? { latestBirthDate } : {}),
    pregnancySpans,
  });

  return {
    filename: buildExportFilename("pdf", now),
    mimeType: "application/pdf",
    content,
  };
}

async function defaultBuildPDFContent(
  input: ExportPDFBuildInput,
): Promise<Uint8Array> {
  const module = await import("./export-pdf-service");
  return module.buildExportPDFContent(input);
}

export function buildExportCSVRows(
  dayLogs: readonly DayLogRecord[],
  symptomRecords: readonly Pick<SymptomRecord, "id" | "label">[],
  temperatureUnit: ProfileRecord["temperatureUnit"] = "c",
  kickSessions: readonly KickCountSession[] = [],
): ExportCSVRow[] {
  const symptomLookup = new Map(symptomRecords.map((record) => [record.id, record]));
  const kickCountByDate = buildExportKickCountByDate(kickSessions);

  return dayLogs.map((record) => {
    const { flags, otherSymptoms } = buildExportSymptomProjection(
      record.symptomIDs,
      symptomLookup,
    );

    const [mucusSensation, mucusAppearance] = resolveDayMucusPair(record);

    return {
      date: record.date,
      period: record.isPeriod,
      flow: normalizeExportFlow(record.flow),
      moodRating: normalizeExportMood(record.mood),
      sexActivity: normalizeExportSexActivity(record.sexActivity),
      bbt: normalizeExportBBT(record.bbt, temperatureUnit),
      cervicalMucus: normalizeExportCervicalMucus(record.cervicalMucus),
      lhTest: normalizeExportLHTest(record.lhTest),
      cycleFactors: [...record.cycleFactorKeys],
      symptoms: flags,
      otherSymptoms,
      notes: record.notes,
      pregnancyTest: normalizeExportPregnancyTest(record.pregnancyTest),
      cycleStart: record.cycleStart,
      isUncertain: record.isUncertain,
      weightKg: normalizeExportWeightKg(record.weightKg),
      bpSystolic: normalizeExportBpSystolic(record.bpSystolic),
      bpDiastolic: normalizeExportBpDiastolic(record.bpDiastolic),
      kickCount: kickCountByDate.get(record.date) ?? 0,
      mucusSensation: mucusSensation === "none" ? "" : mucusSensation,
      mucusAppearance: mucusAppearance === "none" ? "" : mucusAppearance,
      bbtExcluded: record.bbt > 0 && record.bbtExcluded === true,
      ...exportBBTDetails(record),
    };
  });
}

// The stored cycle start (web ExportOnboardingStart): empty when the profile
// holds none or the range leaves the date out, as a logged day would be.
function storedCycleStart(profile: ProfileRecord, values: ExportRangeValues): string {
  const start = profile.lastPeriodStart;
  if (!start || (values.fromDate && start < values.fromDate)) {
    return "";
  }
  if (values.toDate && start > values.toDate) {
    return "";
  }
  return start;
}

// Marks cycle start on the stored start's row, adding a bare row (date and
// cycle start only) in date order when no day was logged there (web
// WithOnboardingStartRow).
export function withStoredCycleStartRow(
  rows: ExportCSVRow[],
  storedStart: string,
): ExportCSVRow[] {
  if (!storedStart) {
    return rows;
  }
  if (rows.some((row) => row.date === storedStart)) {
    return rows.map((row) => (row.date === storedStart ? { ...row, cycleStart: true } : row));
  }
  const [bare] = buildExportCSVRows(
    [{ ...createEmptyDayLogRecord(storedStart), cycleStart: true }],
    [],
  );
  const position = rows.findIndex((row) => row.date > storedStart);
  const next = [...rows];
  next.splice(position === -1 ? next.length : position, 0, bare!);
  return next;
}

export function serializeExportCSV(
  headers: readonly string[],
  rows: readonly ExportCSVRow[],
  _values: ExportRangeValues,
): string {
  const lines = [headers.map(escapeCSVField).join(",")];

  for (const row of rows) {
    lines.push(
      [
        row.date,
        booleanToCSV(row.period),
        csvLabel(row.flow, "None"),
        row.moodRating > 0 ? String(row.moodRating) : "",
        csvLabel(row.sexActivity, "None"),
        row.bbt > 0 ? row.bbt.toFixed(2) : "",
        csvLabel(row.cervicalMucus, "None"),
        booleanToCSV(row.symptoms.cramps),
        booleanToCSV(row.symptoms.headache),
        booleanToCSV(row.symptoms.acne),
        booleanToCSV(row.symptoms.mood),
        booleanToCSV(row.symptoms.bloating),
        booleanToCSV(row.symptoms.fatigue),
        booleanToCSV(row.symptoms.breastTenderness),
        booleanToCSV(row.symptoms.backPain),
        booleanToCSV(row.symptoms.nausea),
        booleanToCSV(row.symptoms.spotting),
        booleanToCSV(row.symptoms.irritability),
        booleanToCSV(row.symptoms.insomnia),
        booleanToCSV(row.symptoms.foodCravings),
        booleanToCSV(row.symptoms.diarrhea),
        booleanToCSV(row.symptoms.constipation),
        booleanToCSV(row.symptoms.swelling),
        sanitizeCSVTextCell(row.cycleFactors.map((key) => csvLabel(key, "")).join("; ")),
        sanitizeCSVTextCell(row.otherSymptoms.join("; ")),
        sanitizeCSVTextCell(row.notes),
        csvLabel(row.pregnancyTest, "None"),
        booleanToCSV(row.cycleStart),
        booleanToCSV(row.isUncertain),
        csvLabel(row.lhTest, ""),
        booleanToCSV(row.bbtExcluded),
        row.bbtTime,
        row.bbtSite,
        booleanToCSV(row.newThermometer),
        csvLabel(row.mucusSensation, "None"),
        csvLabel(row.mucusAppearance, "None"),
        row.cycleNumber ? String(row.cycleNumber) : "",
        row.cycleDay ? String(row.cycleDay) : "",
        // Bounded non-negative numbers: they can never start with =+-@, so no
        // sanitizeCSVTextCell pass, only the escapeCSVField every field gets.
        row.weightKg > 0 ? String(row.weightKg) : "",
        row.bpSystolic > 0 ? String(row.bpSystolic) : "",
        row.bpDiastolic > 0 ? String(row.bpDiastolic) : "",
        row.kickCount > 0 ? String(row.kickCount) : "",
      ]
        .map(escapeCSVField)
        .join(","),
    );
  }

  return `${lines.join("\n")}\n`;
}

// The cycle starts that fall inside the export range, ascending (ovumcy-web
// ExportCycles): numbering begins at the first of them, so a cycle opened
// before the range carries no position — the range limits what leaves the
// device, and a cycle day there would date a start the file does not carry.
export function collectExportCycleStarts(
  profile: ProfileRecord,
  records: DayLogRecord[],
  todayValue: string,
  fromDate: string,
  toDate: string,
): string[] {
  return collectCycleStartDates(profile, records, todayValue).filter(
    (start) => start >= fromDate && start <= toDate,
  );
}

// The mark of a start before a chosen range would date a day the file does not
// carry. The whole history has no such range: there only a cleared start can lie
// before the first day, and its mark is kept, so the backup restores as it was.
function withoutAutoFillMarkBefore(record: DayLogRecord, fromDate: string): DayLogRecord {
  const { autoFilledFrom, ...rest } = record;
  return autoFilledFrom !== undefined && autoFilledFrom < fromDate ? rest : record;
}

export function resolveExportCyclePosition(
  cycleStarts: readonly string[],
  date: string,
): { cycleNumber: number; cycleDay: number } | null {
  const opened = cycleStarts.filter((start) => start <= date);
  const start = opened[opened.length - 1];
  if (!start || !isCalendarDate(date)) {
    return null;
  }
  return { cycleNumber: opened.length, cycleDay: diffLocalDays(start, date) + 1 };
}

function withExportCyclePosition<Row extends ExportCSVRow | ExportDayLogEntry>(
  row: Row,
  cycleStarts: readonly string[],
): Row {
  const position = resolveExportCyclePosition(cycleStarts, row.date);
  return position ? { ...row, ...position } : row;
}

// The completed cycles that open inside the export range and end inside it
// (ovumcy-web ExportCycles.Summaries), oldest first, numbered as the per-day
// cycle positions are. The cycles and the shift description are the stats
// cycle history's; the luteal length is left out, being inferred.
export function buildExportCycleSummaries(
  profile: ProfileRecord,
  records: DayLogRecord[],
  cycleStarts: readonly string[],
  now: Date,
  toDate: string,
  pregnancySpans: readonly PregnancySpan[],
): ExportCycleSummary[] {
  return buildCycleHistorySummary(
    profile,
    records,
    now,
    pregnancySpans,
  ).completedCycles.flatMap((cycle) => {
    const cycleNumber = cycleStarts.indexOf(cycle.startDate) + 1;
    const lastDay = formatLocalDate(addDays(parseLocalDate(cycle.nextStartDate)!, -1));
    if (cycleNumber === 0 || lastDay > toDate) {
      return [];
    }
    const described = describeCycleTemperatures(records, cycle);
    return [
      {
        cycle: cycleNumber,
        start: cycle.startDate,
        length: cycle.cycleLength,
        shift: described.shift.status,
        shiftRule: described.shift.status === "confirmed" ? described.shift.rule : "",
        firstHighCycleDay: described.firstHighDay ?? 0,
        excludedReadings: described.excludedReadings,
        newThermometerCycleDay: described.newThermometerDay ?? 0,
        lastPeakMucusCycleDay: lastPeakMucusCycleDay(records, cycle),
      },
    ];
  });
}

function lastPeakMucusCycleDay(
  records: readonly DayLogRecord[],
  cycle: { startDate: string; nextStartDate: string },
): number {
  return records.reduce(
    (last, record) =>
      record.date >= cycle.startDate &&
      record.date < cycle.nextStartDate &&
      dayHasPeakMucus(record)
        ? Math.max(last, cycleDayOf(cycle.startDate, record.date))
        : last,
    0,
  );
}

const EXPORT_CYCLE_SHIFT_LABELS: Record<ExportCycleSummary["shift"], string> = {
  confirmed: "Confirmed",
  no_shift: "None detected",
  not_assessable: "Not assessable",
};

const EXPORT_CYCLE_SHIFT_RULE_LABELS: Record<ExportCycleSummary["shiftRule"], string> = {
  standard: "Standard",
  fourth_reading: "Fourth reading",
  one_dip: "One dip",
  "": "",
};

export function serializeExportCycleSummariesCSV(
  summaries: readonly ExportCycleSummary[],
): string {
  const cycleDay = (value: number) => (value > 0 ? String(value) : "");
  // Every cell is a count, a date or a fixed label, so none can open a formula.
  const lines = [
    EXPORT_CYCLE_CSV_HEADERS.map(escapeCSVField).join(","),
    ...summaries.map((summary) =>
      [
        String(summary.cycle),
        summary.start,
        String(summary.length),
        EXPORT_CYCLE_SHIFT_LABELS[summary.shift],
        EXPORT_CYCLE_SHIFT_RULE_LABELS[summary.shiftRule],
        cycleDay(summary.firstHighCycleDay),
        String(summary.excludedReadings),
        cycleDay(summary.newThermometerCycleDay),
        cycleDay(summary.lastPeakMucusCycleDay),
      ]
        .map(escapeCSVField)
        .join(","),
    ),
  ];
  return `${lines.join("\n")}\n`;
}

function buildExportSymptomProjection(
  symptomIDs: readonly string[],
  symptomLookup: Map<string, Pick<SymptomRecord, "id" | "label">>,
): { flags: ExportSymptomFlags; otherSymptoms: string[] } {
  const flags = createEmptyExportSymptomFlags();
  const otherSymptoms: string[] = [];

  for (const symptomID of symptomIDs) {
    const resolved = symptomLookup.get(symptomID);
    const label = resolved?.label?.trim() || symptomID;
    const normalized = normalizeSymptomLabelKey(label);
    const mappedColumn = EXPORT_SYMPTOM_COLUMNS_BY_LABEL[normalized];
    if (mappedColumn) {
      flags[mappedColumn] = true;
      continue;
    }

    if (label && !otherSymptoms.includes(label)) {
      otherSymptoms.push(label);
    }
  }

  otherSymptoms.sort((left, right) => left.localeCompare(right));

  return {
    flags,
    otherSymptoms,
  };
}

function createEmptyExportSymptomFlags(): ExportSymptomFlags {
  return {
    cramps: false,
    headache: false,
    acne: false,
    mood: false,
    bloating: false,
    fatigue: false,
    breastTenderness: false,
    backPain: false,
    nausea: false,
    spotting: false,
    irritability: false,
    insomnia: false,
    foodCravings: false,
    diarrhea: false,
    constipation: false,
    swelling: false,
  };
}

function normalizeExportSummary(
  summary: Awaited<ReturnType<LocalAppStorage["readDayLogSummary"]>>,
): ExportDataSummary {
  return {
    totalEntries: summary.totalEntries,
    hasData: summary.hasData,
    dateFrom: summary.dateFrom,
    dateTo: summary.dateTo,
  };
}

type ExportDateSpan = { from: LocalDateISO; to: LocalDateISO };

// The JSON backup carries more than day logs, so the bounds -- and with them
// the "all" preset -- span every exported collection; otherwise a check-in or
// session dated before the first day log fell outside "all", and a device with
// no day logs had no valid range at all. totalEntries stays the day-log count.
async function readExportedRecordDateSpan(
  storage: LocalAppStorage,
  todayValue: LocalDateISO,
): Promise<ExportDateSpan | null> {
  const [profile, screening, pregnancies, kickSessions, contractionSessions, postpartum] =
    await Promise.all([
      storage.readProfileRecord(),
      storage.listScreeningResponses(),
      storage.listPregnancyRecords(),
      storage.listKickSessions(),
      listFilledContractionSessions(storage),
      storage.listPostpartumRecords(),
    ]);
  // A start given at setup has no day log, and the export carries it as a row
  // and as the start its cycle is counted from.
  const storedStart = profile.lastPeriodStart;
  const dates: (LocalDateISO | null)[] = [
    storedStart !== null && storedStart <= todayValue ? storedStart : null,
    ...screening.map((response) => response.date),
    ...kickSessions.map((session) => session.date),
    ...contractionSessions.map((session) => session.date),
    ...pregnancies.flatMap((record) => [record.startedAt, record.endedAt]),
    ...postpartum.flatMap((record) => [record.startedAt, record.endedAt]),
  ];

  let from: LocalDateISO | null = null;
  let to: LocalDateISO | null = null;
  for (const date of dates) {
    if (!date || !isCalendarDate(date)) {
      continue;
    }
    if (from === null || date < from) {
      from = date;
    }
    if (to === null || date > to) {
      to = date;
    }
  }
  return from !== null && to !== null ? { from, to } : null;
}

function widenSummaryToDateSpan(
  summary: ExportDataSummary,
  span: ExportDateSpan | null,
): ExportDataSummary {
  if (!span) {
    return summary;
  }
  if (!summary.hasData || !summary.dateFrom || !summary.dateTo) {
    return { ...summary, hasData: true, dateFrom: span.from, dateTo: span.to };
  }
  return {
    ...summary,
    dateFrom: span.from < summary.dateFrom ? span.from : summary.dateFrom,
    dateTo: span.to > summary.dateTo ? span.to : summary.dateTo,
  };
}

function buildExportFilename(format: ExportFormat, now: Date): string {
  const stamp = formatLocalDate(now);
  return `ovumcy-export-${stamp}.${format}`;
}

function normalizeExportFlow(value: DayLogRecord["flow"]): string {
  return value === "none" ? "" : value;
}

function normalizeExportPregnancyTest(
  value: DayLogRecord["pregnancyTest"],
): string {
  return value === "none" ? "" : value;
}

function normalizeExportMood(value: DayLogRecord["mood"]): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function normalizeExportSexActivity(value: DayLogRecord["sexActivity"]): string {
  return value === "none" ? "" : value;
}

function normalizeExportBBT(
  value: DayLogRecord["bbt"],
  temperatureUnit: ProfileRecord["temperatureUnit"],
): number {
  return Number.isFinite(value) && value > 0
    ? roundTemperature(celsiusToUnit(value, temperatureUnit))
    : 0;
}

function normalizeExportCervicalMucus(
  value: DayLogRecord["cervicalMucus"],
): string {
  return value === "none" ? "" : value;
}

function normalizeExportLHTest(value: DayLogRecord["lhTest"]): string {
  return value === "none" ? "" : value;
}

// weightKg/bpSystolic/bpDiastolic are genuinely optional on DayLogRecord
// (undefined = "not logged today", never a stored 0 -- see the model
// comment in models/day-log.ts). Collapsing to the same 0-renders-blank
// convention normalizeExportMood/normalizeExportBBT already use keeps every
// ExportCSVRow numeric field consistent, and is safe: day-log-policy's
// normalizers only ever persist positive values or omit the key entirely.
function normalizeExportWeightKg(value: DayLogRecord["weightKg"]): number {
  return typeof value === "number" && value > 0 ? value : 0;
}

function normalizeExportBpSystolic(value: DayLogRecord["bpSystolic"]): number {
  return typeof value === "number" && value > 0 ? value : 0;
}

function normalizeExportBpDiastolic(value: DayLogRecord["bpDiastolic"]): number {
  return typeof value === "number" && value > 0 ? value : 0;
}

// Per-day total kick count across that date's kick-count sessions (usually
// zero or one session per day, but summed in case of more). A date with no
// sessions is absent from the map, so `.get(date) ?? 0` renders blank the
// same way an unlogged weight/BBT does.
function buildExportKickCountByDate(
  kickSessions: readonly KickCountSession[],
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const session of kickSessions) {
    totals.set(session.date, (totals.get(session.date) ?? 0) + session.kickCount);
  }
  return totals;
}

function booleanToCSV(value: boolean): string {
  return value ? "Yes" : "No";
}

// ovumcy-web's CSV labels: a stored key in sentence case ("egg white",
// "sleep disruption" -> "Egg white", "Sleep disruption"), `empty` for none.
const CSV_LABEL_OVERRIDES: Readonly<Record<string, string>> = { eggwhite: "Egg white" };

function csvLabel(value: string, empty: string): string {
  if (!value || value === "none") {
    return empty;
  }
  const words = CSV_LABEL_OVERRIDES[value] ?? value.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Through the day normaliser, so a detail beside no reading writes nothing.
function exportBBTDetails(
  record: DayLogRecord,
): Pick<ExportCSVRow, "bbtTime" | "bbtSite" | "newThermometer"> {
  const details = sanitizeDayBBTDetails(record, record.bbt);
  return {
    bbtTime: details.bbtTime ?? "",
    bbtSite: details.bbtSite ?? "",
    newThermometer: details.newThermometer === true,
  };
}

// ovumcy-web sanitizeCSVTextCell: a formula is neutralised at the start of
// the cell and after every ';', since a spreadsheet importing with ';' as its
// separator (the de/fr default) splits the cell there.
function sanitizeCSVTextCell(value: string): string {
  if (value === "") {
    return "";
  }
  return value
    .split(";")
    .map((piece) => (hasDangerousCSVPrefix(piece) ? "'" + piece : piece))
    .join(";");
}

// Reads past leading whitespace, control and invisible format characters a
// spreadsheet skips, then checks the first visible one, full-width operators
// included.
function hasDangerousCSVPrefix(value: string): boolean {
  for (const char of value) {
    if ("=+-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20".includes(char)) {
      return true;
    }
    if (/^[\s\p{Cc}\p{Cf}]$/u.test(char)) {
      continue;
    }
    return false;
  }
  return false;
}

function escapeCSVField(raw: string): string {
  const normalized = String(raw ?? "");
  if (
    normalized.includes(",") ||
    normalized.includes(";") ||
    normalized.includes('"') ||
    normalized.includes("\r") ||
    normalized.includes("\n")
  ) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }

  return normalized;
}

// The timer stores an empty session to end the one before it: no record.
async function listFilledContractionSessions(
  storage: LocalAppStorage,
  fromDate?: LocalDateISO,
  toDate?: LocalDateISO,
): Promise<ContractionSession[]> {
  const sessions = await storage.listContractionSessions(fromDate, toDate);
  return sessions.filter((session) => session.contractions.length > 0);
}
