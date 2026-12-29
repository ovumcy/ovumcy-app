import { getCalendarCopy } from "../i18n/calendar-copy";
import { getDashboardCopy } from "../i18n/dashboard-copy";
import {
  createEmptyDayLogRecord,
  hasDayLogData,
  hasDayLogSex,
  type DayLogRecord,
} from "../models/day-log";
import {
  DEFAULT_WEEK_START_DAY,
  normalizeWeekStartDay,
  type ProfileRecord,
  type WeekStartDay,
} from "../models/profile";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import {
  MIN_DAY_LOG_DATE,
  cycleHistoryStart,
  loadPregnancySpans,
  selectWholeClustersFrom,
} from "./cycle-history-records";
import {
  buildCycleHistorySummary,
  buildCurrentCycleProjection,
} from "./cycle-history-service";
import { isAwaitingFirstCycleAfterBirth, readLatestBirthDate } from "./cycle-postpartum-gate";
import {
  cutLongPeriodAtOvulation,
  predictFertileWindow,
  type IrregularFertilityRange,
} from "./cycle-prediction-policy";
import { completedCycleWithoutTemperatureShift } from "./observed-ovulation-service";
import {
  buildDayLogEditorViewData,
  type DayLogEditorViewData,
} from "./day-log-editor-service";
import {
  addDays,
  atLocalDay,
  diffCalendarDays,
  diffLocalDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";
import { resolveConfirmedCurrentCycleShift } from "./confirmed-current-cycle-shift";
import { filterKnownSymptomIDs } from "./symptom-policy";
import { resolveDayMucusPair } from "./day-mucus-policy";
import { celsiusToUnit, formatLocaleTemperature } from "./temperature-policy";
import {
  buildCalendarPredictionNotice,
  type CalendarPredictionNoticeViewData,
} from "./calendar-notice-service";
import {
  buildCurrentCycleAdvancedFertilitySummary,
  type CurrentCycleAdvancedFertilitySummaryViewData,
} from "./current-cycle-advanced-fertility-summary-service";

export type CalendarDayStateKey =
  | "neutral"
  | "period"
  | "predicted"
  | "pre_fertile"
  | "fertility_edge"
  | "fertility_peak"
  | "ovulation"
  | "ovulation_tentative";

export type CalendarDayCellViewData = {
  accessibilityLabel: string;
  date: string;
  label: string;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  isPeriod: boolean;
  openEditDirectly: boolean;
  stateKey: CalendarDayStateKey;
  hasData: boolean;
  hasSex: boolean;
  hasOvulationMarker: boolean;
  hasTentativeOvulationMarker: boolean;
};

export type CalendarDaySummaryRowKey =
  | "period"
  | "flow"
  | "mood"
  | "symptoms"
  | "cycleFactors"
  | "sex"
  | "bbt"
  | "mucusSensation"
  | "mucusAppearance"
  | "lhTest"
  | "pregnancyTest"
  | "notes";

export type CalendarDaySummaryViewData = {
  dateLabel: string;
  // "Daily log", led by "Today" when the selected day is today.
  kicker: string;
  subtitle: string;
  advancedFertilitySummary: CurrentCycleAdvancedFertilitySummaryViewData | null;
  stateSummary: {
    hint: string;
    label: string;
    value: string;
  };
  // Which day-state family the state pill is painted in; "none" hides it.
  stateTone: "none" | "period" | "predicted" | "fertile" | "neutral";
  noEntryLabel: string;
  summaryRows: {
    key: CalendarDaySummaryRowKey;
    label: string;
    value: string;
    // 1–5 for a logged mood, drawn as its face beside the word.
    moodLevel?: number;
    // Icon + label per logged symptom or factor, listed under the label.
    items?: { key: string; icon: string; label: string }[];
  }[];
  actions: {
    addEntryLabel: string;
    editEntryLabel: string;
    doneLabel: string;
  };
  futureEntryWarning: string;
};

export type CalendarViewData = {
  title: string;
  monthLabel: string;
  monthValue: string;
  selectedDate: string;
  prevMonthValue: string;
  nextMonthValue: string;
  weekdayLabels: string[];
  usageGoal: ProfileRecord["usageGoal"];
  isPredictionDisabled: boolean;
  predictionNotice: CalendarPredictionNoticeViewData | null;
  // Web parity (calendar.html data-calendar-prediction-disclaimer): the same
  // persistent "estimates, not medical advice or contraception" disclaimer the
  // dashboard shows, reusing the shared `dashboard.prediction_disclaimer` copy.
  // Always present on this owner surface, regardless of prediction/pause state.
  predictionDisclaimer: string;
  days: CalendarDayCellViewData[];
  actions: {
    prevLabel: string;
    nextLabel: string;
    todayLabel: string;
  };
  editor: {
    title: string;
    description: string;
  };
  legend: {
    guide: string;
    meaningTitle: string;
    markersTitle: string;
    recordedPeriod: string;
    predictedPeriod: string;
    lowProbability: string;
    fertilityEdge: string;
    fertilityPeak: string;
    ovulation: string;
    ovulationTentative: string;
    loggedEntry: string;
    sexLogged: string;
    today: string;
  };
  // Visible legend captions; `legend` above keeps the full screen-reader wording.
  legendShort: {
    recordedPeriod: string;
    predictedPeriod: string;
    lowProbability: string;
    fertilityEdge: string;
    fertilityPeak: string;
    ovulation: string;
    ovulationUnconfirmed: string;
    loggedEntry: string;
  };
};

export type LoadedCalendarState = {
  records: DayLogRecord[];
  profile: ProfileRecord;
  // Either medical-safety suppression signal: an ACTIVE pregnancy record or
  // the day-log pregnancy pause.
  predictionsSuppressed: boolean;
  selectedRecord: DayLogRecord;
  selectedDaySummary: CalendarDaySummaryViewData;
  editorViewData: DayLogEditorViewData;
  viewData: CalendarViewData;
};

export async function loadCalendarScreenState(
  storage: LocalAppStorage,
  now: Date,
  monthValue?: string,
  selectedDate?: string,
  locale = "en",
  options: {
    // The managed advancedFertility unlock: drives only the derived
    // current-cycle fertility summary. LH entry is the free profile setting.
    showAdvancedFertility?: boolean;
  } = {},
): Promise<LoadedCalendarState> {
  const today = atLocalDay(now);
  const monthStart = parseMonthValue(monthValue) ?? startOfMonth(today);
  const activeDate = selectedDate ?? formatLocalDate(today);
  const gridStart = startOfWeek(startOfMonth(monthStart));
  const gridEnd = endOfWeek(endOfMonth(monthStart));
  const rangeStart = formatLocalDate(addCalendarDays(gridStart, -70));
  const rangeEnd = formatLocalDate(addCalendarDays(gridEnd, 70));
  const todayValue = formatLocalDate(today);

  const [
    profile,
    dayLogs,
    selectedRecord,
    symptomRecords,
    activePregnancy,
    activePostpartum,
  ] = await Promise.all([
      storage.readProfileRecord(),
      // One read: SQLite decrypts every row on any range read.
      storage.listDayLogRecordsInRange(
        MIN_DAY_LOG_DATE,
        rangeEnd > todayValue ? rangeEnd : todayValue,
      ),
      storage.readDayLogRecord(activeDate),
      storage.listSymptomRecords(),
      storage.readActivePregnancy(),
      storage.readActivePostpartum(),
    ]);
  const logs = dayLogs.filter(
    (record) => record.date >= rangeStart && record.date <= rangeEnd,
  );
  // Cycle readers take the shared history, not the grid window: a month paged
  // far ahead would otherwise drop the positive test that pauses predictions.
  // A month older than that history reaches back to its own window so its
  // historical phases still paint.
  const historyStart = cycleHistoryStart(today);
  const historyRecords = selectWholeClustersFrom(
    dayLogs.filter((record) => record.date <= todayValue),
    rangeStart < historyStart ? rangeStart : historyStart,
  );
  const filteredSelectedRecord: DayLogRecord = {
    ...selectedRecord,
    symptomIDs: filterKnownSymptomIDs(symptomRecords, selectedRecord.symptomIDs),
  };
  const pregnancyRead = await loadPregnancySpans(
    storage,
    historyRecords,
    today,
    "always",
    { activePregnancy, activePostpartum },
  );
  const pregnancySpans = pregnancyRead.spans;
  const latestBirthDate = await readLatestBirthDate(storage, pregnancyRead);
  const history = buildCycleHistorySummary(profile, historyRecords, today, pregnancySpans);
  const projection = buildCurrentCycleProjection(profile, history, historyRecords, today);
  const postpartumAwaitingCycle = isAwaitingFirstCycleAfterBirth(
    profile,
    historyRecords,
    todayValue,
    latestBirthDate,
  );
  const predictionsSuppressed =
    activePregnancy !== null || projection.isPregnancyPaused || postpartumAwaitingCycle;
  const effectiveSelectedRecord = resolveCalendarVisibleRecord(
    profile,
    filteredSelectedRecord,
    activeDate,
  );
  // Pregnancy-metric visibility mirrors loadDayLogEditorState: an active
  // pregnancy or postpartum record, both already read here, so the calendar
  // editor and the dashboard editor gate the weight/BP fields identically.
  const editorPremiumOptions = {
    ...(activePregnancy || activePostpartum
      ? { showPregnancyMetrics: true as const }
      : {}),
  };
  const editorViewData = buildDayLogEditorViewData(
    profile,
    activeDate,
    symptomRecords,
    effectiveSelectedRecord.symptomIDs,
    locale,
    editorPremiumOptions,
    {
      historyRecords: logs,
      now: today,
    },
  );
  const viewData = buildCalendarViewData(
    profile,
    logs,
    today,
    monthStart,
    activeDate,
    locale,
    {
      history,
      historyRecords,
      projection,
      // an ACTIVE pregnancy record must suppress predictions even when
      // resolvePregnancyPause (cycle-history-service, untouched) has itself
      // lifted the pause -- e.g. a period/bleeding day logged after the
      // latest positive test while the pregnancy is still being tracked.
      // buildCalendarViewData ORs this with its own projection.isPregnancyPaused
      // check, so this only ever widens suppression, never narrows it.
      suppressPredictions: activePregnancy !== null,
      postpartumAwaitingCycle,
    },
  );
  const selectedDay =
    viewData.days.find((day) => day.date === activeDate) ?? null;
  const advancedFertilitySummary =
    options.showAdvancedFertility === true
      ? buildCurrentCycleAdvancedFertilitySummary(
          history,
          historyRecords,
          // A null anchor drops the current-cycle fertility signals (thermal
          // shift, LH peak, ovulation confirmation) while suppression holds —
          // the same lever the dashboard and stats equivalents pull. Both
          // suppression legs matter: the paused projection deliberately keeps
          // cycleAnchorDate (so pause-mirroring alone would not suppress), and
          // an active record may exist with the day-log pause lifted.
          predictionsSuppressed ? null : projection.cycleAnchorDate,
          profile.temperatureUnit,
          locale,
          {
            visibleDate: activeDate,
          },
        )
      : null;

  return {
    records: logs,
    profile,
    predictionsSuppressed,
    selectedRecord: effectiveSelectedRecord,
    selectedDaySummary: buildCalendarDaySummaryViewData(
      effectiveSelectedRecord,
      editorViewData,
      selectedDay,
      advancedFertilitySummary,
      locale,
      today,
    ),
    editorViewData,
    viewData,
  };
}

export function buildCalendarViewData(
  profile: ProfileRecord,
  records: DayLogRecord[],
  today: Date,
  monthStart: Date,
  selectedDate: string,
  locale = "en",
  options: {
    history?: ReturnType<typeof buildCycleHistorySummary>;
    // The day logs history and projection are read from; defaults to records.
    historyRecords?: DayLogRecord[];
    projection?: ReturnType<typeof buildCurrentCycleProjection>;
    // Additive: true when an active pregnancy record exists -- the record's
    // status alone, with no gestational-age condition, so a record whose GA
    // has left the trackable window suppresses exactly the same.
    // A period logged after the latest positive test lifts
    // resolvePregnancyPause's own pause (cycle-history-service, untouched by
    // this option) -- during an ACTIVE pregnancy that lift is medically wrong,
    // so this flag suppresses predictions independently of (and ORed with)
    // projection.isPregnancyPaused below. Defaults to false, so every
    // existing caller/test keeps today's pause-only suppression unchanged.
    suppressPredictions?: boolean;
    // isAwaitingFirstCycleAfterBirth, resolved by the loader. Empties the
    // prediction maps like the pause; kept apart from suppressPredictions so
    // the pregnancy notice is not shown after a birth.
    postpartumAwaitingCycle?: boolean;
  } = {},
): CalendarViewData {
  const calendarCopy = getCalendarCopy(locale);
  const dashboardCopy = getDashboardCopy(locale);
  const historyRecords = options.historyRecords ?? records;
  const history =
    options.history ?? buildCycleHistorySummary(profile, historyRecords, today);
  const projection =
    options.projection ??
    buildCurrentCycleProjection(profile, history, historyRecords, today);
  const predictionMaps = buildCalendarPredictionMaps(
    profile,
    history,
    projection,
    historyRecords,
    today,
    monthStart,
    (options.suppressPredictions ?? false) ||
      (options.postpartumAwaitingCycle ?? false),
  );
  const recordsByDay = buildCalendarRecordsByDay(profile, records);
  const firstDayOfWeek = normalizeWeekStartDay(profile.firstDayOfWeek);
  const gridStart = startOfWeek(startOfMonth(monthStart), firstDayOfWeek);
  const gridEnd = endOfWeek(endOfMonth(monthStart), firstDayOfWeek);
  const todayValue = formatLocalDate(today);
  // suppressPredictions carries exactly one meaning -- "an active pregnancy
  // record exists" (see loadCalendarScreenState) -- so the notice explains the
  // same suppression buildCalendarPredictionMaps just applied above.
  const predictionNotice = buildCalendarPredictionNotice(profile, locale, {
    pregnancyActive: options.suppressPredictions ?? false,
    testPaused: projection.isPregnancyPaused,
    awaitingCycleStart: projection.cycleAnchorDate === null,
    postpartumAwaitingCycle: options.postpartumAwaitingCycle ?? false,
  });
  const days: CalendarDayCellViewData[] = [];

  for (let cursor = gridStart; cursor <= gridEnd; cursor = addCalendarDays(cursor, 1)) {
    const date = formatLocalDate(cursor);
    const record = recordsByDay.get(date);
    const hasData = record ? hasDayLogData(record) : false;
    const hasSex = record ? hasDayLogSex(record) : false;
    const stateKey = resolveCalendarDayStateKey(date, record, predictionMaps);
    const openEditDirectly = !hasData;

    days.push({
      accessibilityLabel: buildCalendarDayAccessibilityLabel(
        date,
        stateKey,
        {
          hasData,
          hasSex,
          isToday: date === todayValue,
          isPeriod: record?.isPeriod === true,
        },
        calendarCopy,
        locale,
      ),
      date,
      label: String(cursor.getDate()),
      isCurrentMonth: cursor.getMonth() === monthStart.getMonth(),
      isToday: date === todayValue,
      isSelected: date === selectedDate,
      isPeriod: record?.isPeriod === true,
      openEditDirectly,
      stateKey,
      hasData,
      hasSex,
      hasOvulationMarker:
        predictionMaps.ovulation.has(date) && stateKey !== "ovulation_tentative",
      hasTentativeOvulationMarker: predictionMaps.tentativeOvulation.has(date),
    });
  }

  return {
    title: calendarCopy.title,
    monthLabel: new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
    }).format(monthStart),
    monthValue: formatMonthValue(monthStart),
    selectedDate,
    prevMonthValue: formatMonthValue(addMonth(monthStart, -1)),
    nextMonthValue: formatMonthValue(addMonth(monthStart, 1)),
    weekdayLabels: buildWeekdayLabels(locale, firstDayOfWeek),
    usageGoal: profile.usageGoal,
    isPredictionDisabled: profile.unpredictableCycle,
    predictionNotice,
    predictionDisclaimer: dashboardCopy.predictionDisclaimer,
    days,
    actions: {
      prevLabel: calendarCopy.prev,
      nextLabel: calendarCopy.next,
      todayLabel: calendarCopy.today,
    },
    editor: {
      title: calendarCopy.dayEditorTitle,
      description: calendarCopy.dayEditorSubtitle,
    },
    legend: {
      guide: calendarCopy.legendGuide,
      meaningTitle: calendarCopy.legend.meaningTitle,
      markersTitle: calendarCopy.legend.markersTitle,
      recordedPeriod: calendarCopy.legend.recordedPeriod,
      predictedPeriod: calendarCopy.legend.predictedPeriod,
      lowProbability: calendarCopy.legend.lowProbability,
      fertilityEdge: calendarCopy.legend.fertilityEdge,
      fertilityPeak: calendarCopy.legend.fertilityPeak,
      ovulation: calendarCopy.legend.ovulation,
      ovulationTentative: calendarCopy.legend.ovulationTentative,
      loggedEntry: calendarCopy.legend.loggedEntry,
      sexLogged: calendarCopy.legend.sexLogged,
      today: calendarCopy.legend.today,
    },
    legendShort: { ...calendarCopy.legendShort },
  };
}

function buildCalendarDaySummaryViewData(
  record: DayLogRecord,
  editorViewData: DayLogEditorViewData,
  selectedDay: CalendarDayCellViewData | null,
  advancedFertilitySummary: CurrentCycleAdvancedFertilitySummaryViewData | null,
  locale: string,
  today: Date,
): CalendarDaySummaryViewData {
  const calendarCopy = getCalendarCopy(locale);
  const stateSummary = buildCalendarStateSummary(selectedDay, calendarCopy);

  return {
    dateLabel: formatCalendarSummaryDate(record.date, locale, today),
    kicker: selectedDay?.isToday
      ? `${calendarCopy.legend.today} · ${calendarCopy.dayEditorSubtitle}`
      : calendarCopy.dayEditorSubtitle,
    subtitle: calendarCopy.dayEditorSubtitle,
    advancedFertilitySummary,
    stateSummary,
    stateTone: resolveCalendarStateTone(selectedDay),
    noEntryLabel: calendarCopy.noEntry,
    summaryRows: buildCalendarDaySummaryRows(record, editorViewData, calendarCopy, locale),
    actions: {
      addEntryLabel: calendarCopy.addEntry,
      editEntryLabel: calendarCopy.editEntry,
      doneLabel: calendarCopy.doneEdit,
    },
    futureEntryWarning: calendarCopy.futureEntryWarning,
  };
}

function resolveCalendarStateTone(
  day: CalendarDayCellViewData | null,
): CalendarDaySummaryViewData["stateTone"] {
  if (!day) {
    return "none";
  }
  if (day.isPeriod) {
    return "period";
  }
  switch (day.stateKey) {
    case "predicted":
      return "predicted";
    case "fertility_edge":
    case "fertility_peak":
    case "ovulation":
      return "fertile";
    case "pre_fertile":
    case "ovulation_tentative":
      return "neutral";
    default:
      return "none";
  }
}

// Web log_summary order: period, flow, mood, symptoms, factors, then the
// observations, then notes. Optional rows appear only when logged.
function buildCalendarDaySummaryRows(
  record: DayLogRecord,
  editorViewData: DayLogEditorViewData,
  calendarCopy: ReturnType<typeof getCalendarCopy>,
  locale: string,
): CalendarDaySummaryViewData["summaryRows"] {
  const { labels, options } = editorViewData;
  const optionLabel = <T,>(
    list: readonly { value: T; label: string }[],
    value: T,
  ): string =>
    list.find((option) => option.value === value)?.label ??
    // Stored values are normalized to a listed option before they reach here.
    /* istanbul ignore next */ calendarCopy.noData;
  const symptoms = options.symptoms
    .filter((option) => record.symptomIDs.includes(option.value))
    .map((option) => ({ key: option.value, icon: option.icon, label: option.label }));
  const factors = options.cycleFactors
    .filter((option) => record.cycleFactorKeys.includes(option.value))
    .map((option) => ({ key: option.value, icon: option.icon, label: option.label }));
  const rows: CalendarDaySummaryViewData["summaryRows"] = [
    {
      key: "period",
      label: labels.periodDay,
      value: record.isPeriod ? calendarCopy.periodDayYes : calendarCopy.periodDayNo,
    },
  ];

  if (record.isPeriod) {
    rows.push({ key: "flow", label: labels.flow, value: optionLabel(options.flow, record.flow) });
  }
  rows.push(
    record.mood > 0
      ? {
          key: "mood",
          label: labels.mood,
          value: optionLabel(options.mood, record.mood),
          moodLevel: record.mood,
        }
      : { key: "mood", label: labels.mood, value: calendarCopy.noData },
  );
  rows.push({
    key: "symptoms",
    label: labels.symptoms,
    value:
      symptoms.length > 0
        ? symptoms.map((item) => item.label).join(", ")
        : calendarCopy.noData,
    ...(symptoms.length > 0 ? { items: symptoms } : {}),
  });
  if (factors.length > 0) {
    rows.push({
      key: "cycleFactors",
      label: labels.cycleFactors,
      value: factors.map((item) => item.label).join(", "),
      items: factors,
    });
  }
  if (record.sexActivity !== "none") {
    rows.push({
      key: "sex",
      label: labels.intimacy,
      value: optionLabel(options.sexActivity, record.sexActivity),
    });
  }
  if (record.bbt > 0) {
    const unit = editorViewData.temperatureUnit;
    rows.push({
      key: "bbt",
      label: labels.bbt,
      value: `${formatLocaleTemperature(
        celsiusToUnit(record.bbt, unit),
        locale,
        2,
        unit === "f",
      )} ${unit === "f" ? "°F" : "°C"}`,
    });
  }
  const [mucusSensation, mucusAppearance] = resolveDayMucusPair(record);
  if (mucusSensation !== "none") {
    rows.push({
      key: "mucusSensation",
      label: labels.mucusSensation,
      value: optionLabel(options.mucusSensation, mucusSensation),
    });
  }
  if (mucusAppearance !== "none") {
    rows.push({
      key: "mucusAppearance",
      label: labels.mucusAppearance,
      value: optionLabel(options.mucusAppearance, mucusAppearance),
    });
  }
  if (record.lhTest !== "none") {
    rows.push({
      key: "lhTest",
      label: labels.lhTest,
      value: optionLabel(options.lhTest, record.lhTest),
    });
  }
  if (record.pregnancyTest !== "none") {
    rows.push({
      key: "pregnancyTest",
      label: labels.pregnancyTest,
      value: optionLabel(options.pregnancyTest, record.pregnancyTest),
    });
  }
  const notes = record.notes.trim();
  if (notes.length > 0) {
    rows.push({ key: "notes", label: labels.notes, value: notes });
  }

  return rows;
}

function buildCalendarDayAccessibilityLabel(
  date: string,
  stateKey: CalendarDayStateKey,
  flags: {
    hasData: boolean;
    hasSex: boolean;
    isToday: boolean;
    isPeriod: boolean;
  },
  calendarCopy: ReturnType<typeof getCalendarCopy>,
  locale: string,
): string {
  const parts = [formatCalendarAccessibilityDate(date, locale)];
  const stateValue = resolveCalendarStateValue(
    stateKey,
    flags.isPeriod,
    flags.hasData,
    calendarCopy,
  );

  if (stateValue) {
    parts.push(stateValue);
  }
  if (flags.hasSex) {
    parts.push(calendarCopy.legend.sexLogged);
  }
  if (flags.isToday) {
    parts.push(calendarCopy.legend.today);
  }

  return parts.join(". ");
}

function buildCalendarStateSummary(
  day: CalendarDayCellViewData | null,
  calendarCopy: ReturnType<typeof getCalendarCopy>,
) {
  if (!day) {
    return {
      hint: calendarCopy.stateHints.neutral,
      label: calendarCopy.calendarMeaning,
      value: calendarCopy.noData,
    };
  }

  const stateValue = resolveCalendarStateValue(
    day.stateKey,
    day.isPeriod,
    day.hasData,
    calendarCopy,
  );
  if (stateValue) {
    return {
      hint: resolveCalendarStateHint(day.stateKey, day.isPeriod, day.hasData, calendarCopy),
      label: calendarCopy.calendarMeaning,
      value: stateValue,
    };
  }

  return {
    hint: calendarCopy.stateHints.neutral,
    label: calendarCopy.calendarMeaning,
    value: calendarCopy.noData,
  };
}

function resolveCalendarStateValue(
  stateKey: CalendarDayStateKey,
  isPeriod: boolean,
  hasData: boolean,
  calendarCopy: ReturnType<typeof getCalendarCopy>,
): string | null {
  if (isPeriod) {
    return calendarCopy.legend.recordedPeriod;
  }

  if (stateKey === "predicted") {
    return calendarCopy.legend.predictedPeriod;
  }

  if (stateKey === "pre_fertile") {
    return calendarCopy.legend.lowProbability;
  }

  if (stateKey === "fertility_edge") {
    return calendarCopy.legend.fertilityEdge;
  }

  if (stateKey === "fertility_peak") {
    return calendarCopy.legend.fertilityPeak;
  }

  if (stateKey === "ovulation") {
    return calendarCopy.legend.ovulation;
  }

  if (stateKey === "ovulation_tentative") {
    return calendarCopy.legend.ovulationTentative;
  }

  if (hasData) {
    return calendarCopy.legend.loggedEntry;
  }

  return null;
}

function resolveCalendarStateHint(
  stateKey: CalendarDayStateKey,
  isPeriod: boolean,
  hasData: boolean,
  calendarCopy: ReturnType<typeof getCalendarCopy>,
): string {
  if (isPeriod) {
    return calendarCopy.stateHints.recordedPeriod;
  }

  if (stateKey === "predicted") {
    return calendarCopy.stateHints.predictedPeriod;
  }

  if (stateKey === "pre_fertile") {
    return calendarCopy.stateHints.lowProbability;
  }

  if (stateKey === "fertility_edge") {
    return calendarCopy.stateHints.fertilityEdge;
  }

  if (stateKey === "fertility_peak") {
    return calendarCopy.stateHints.fertilityPeak;
  }

  if (stateKey === "ovulation") {
    return calendarCopy.stateHints.ovulation;
  }

  if (stateKey === "ovulation_tentative") {
    return calendarCopy.stateHints.ovulationTentative;
  }

  if (hasData) {
    return calendarCopy.stateHints.loggedEntry;
  }

  return calendarCopy.stateHints.neutral;
}

function formatCalendarAccessibilityDate(value: string, locale: string): string {
  const parsed = parseLocalDate(value);
  if (!parsed) {
    return value;
  }

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    weekday: "long",
  }).format(parsed);
}

function resolveCalendarDayStateKey(
  date: string,
  record: DayLogRecord | undefined,
  predictionMaps: ReturnType<typeof buildCalendarPredictionMaps>,
): CalendarDayStateKey {
  if (record?.isPeriod) {
    return "period";
  }
  if (predictionMaps.tentativeOvulation.has(date)) {
    return "ovulation_tentative";
  }
  if (predictionMaps.ovulation.has(date)) {
    return "ovulation";
  }
  if (predictionMaps.fertilityPeak.has(date)) {
    return "fertility_peak";
  }
  if (predictionMaps.fertilityEdge.has(date)) {
    return "fertility_edge";
  }
  if (predictionMaps.preFertile.has(date)) {
    return "pre_fertile";
  }
  if (predictionMaps.predictedPeriod.has(date)) {
    return "predicted";
  }
  return "neutral";
}

function buildCalendarPredictionMaps(
  profile: ProfileRecord,
  history: ReturnType<typeof buildCycleHistorySummary>,
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  records: readonly DayLogRecord[],
  today: Date,
  monthStart: Date,
  suppressPredictions: boolean,
): {
  predictedPeriod: Set<string>;
  preFertile: Set<string>;
  fertilityEdge: Set<string>;
  fertilityPeak: Set<string>;
  ovulation: Set<string>;
  tentativeOvulation: Set<string>;
} {
  const predictedPeriod = new Set<string>();
  const preFertile = new Set<string>();
  const fertilityEdge = new Set<string>();
  const fertilityPeak = new Set<string>();
  const ovulation = new Set<string>();
  const tentativeOvulation = new Set<string>();
  // The one gate shared with the dashboard's temperature-shift banner.
  const resolveConfirmedShift = () =>
    resolveConfirmedCurrentCycleShift({
      profile,
      projection,
      completedCycleCount: history.completedCycleCount,
      records,
      today,
      suppressPredictions,
    });
  const appendConfirmedOvulation = () => {
    const confirmed = resolveConfirmedShift();
    if (confirmed) {
      ovulation.add(confirmed.ovulationDate);
    }
  };

  // Same empty-maps treatment as today's pause: no predicted/pre_fertile/
  // fertility_*/ovulation/ovulation_tentative states. Logged facts (period
  // days, hasData, hasSex) are untouched -- resolveCalendarDayStateKey checks
  // the day's own record before ever consulting these maps. The overdue gate
  // (projection.cycleDayLooksLong) empties them too, as web's grid returns
  // empty maps under PredictionsSuppressed (calendar_days.go): every chained
  // cycle would start from a period date more than a week in the past. The
  // one marker the gate keeps is a BBT-confirmed ovulation day: it is read
  // from the owner's own temperatures, not chained from a projected date.
  if (
    profile.unpredictableCycle ||
    projection.isPregnancyPaused ||
    suppressPredictions
  ) {
    return {
      predictedPeriod,
      preFertile,
      fertilityEdge,
      fertilityPeak,
      ovulation,
      tentativeOvulation,
    };
  }
  // The gate and the stale band are only ever set with a logged anchor.
  const anchorDate = projection.cycleAnchorDate;
  // An irregular cycle awaiting history is the same whole-projection verdict
  // (web PredictionsSuppressed): no period, window or ovulation is painted.
  if (
    (projection.cycleDayLooksLong === true ||
      projection.awaitingIrregularHistory) &&
    anchorDate
  ) {
    appendConfirmedOvulation();
    return {
      predictedPeriod,
      preFertile,
      fertilityEdge,
      fertilityPeak,
      ovulation,
      tentativeOvulation,
    };
  }

  const gridEnd = endOfWeek(
    endOfMonth(monthStart),
    normalizeWeekStartDay(profile.firstDayOfWeek),
  );
  // Web parity: the projected period length is the single rolling
  // predictedPeriodLength(stats.AveragePeriodLength) computed once by the
  // projection (cycle-history-service.resolveProjectedPeriodLength), so the
  // calendar's predicted-period painting, the dashboard hero, and the current
  // phase all agree. The ?? fallback only guards hand-built projection literals;
  // the real producer always sets projectedPeriodLength.
  const predictedPeriodLength =
    projection.projectedPeriodLength ?? profile.periodLength;

  // Web ProjectionChainSuppressed: from the day the running cycle passes the
  // overdue length (projection.isPredictionStale) its next period is due or
  // already missed, so only that one period is drawn — no fertile window, no
  // ovulation day and no later cycle rolled forward from the missed start.
  // Completed past cycles keep their own historical markers.
  if (projection.isPredictionStale && anchorDate && projection.nextPeriodDate) {
    appendPredictedPeriod(predictedPeriod, anchorDate, predictedPeriodLength);
    appendPredictedPeriod(predictedPeriod, projection.nextPeriodDate, predictedPeriodLength);
    if (profile.showHistoricalPhases) {
      appendHistoricalCycles(
        preFertile,
        fertilityEdge,
        fertilityPeak,
        ovulation,
        history,
        predictedPeriodLength,
        projection.lutealPhase,
        records,
        profile.trackBBT,
      );
    }
    appendConfirmedOvulation();
    return {
      predictedPeriod,
      preFertile,
      fertilityEdge,
      fertilityPeak,
      ovulation,
      tentativeOvulation,
    };
  }

  // Web FertilityProjectionSuppressed on the grid (calendar_days.go): the
  // completed-cycle floor and bleeding outside the cycle start keep every
  // predicted period (they rest on a recorded start) and paint no window, peak
  // band or ovulation day, the one exception being a BBT-confirmed day once a
  // cycle has completed. The historical pass stays: past cycles have their own
  // record.
  const fertilitySuppressed = projection.fertilitySuppressed;
  // Web chainedFertilityCycles: the cycle after the running one (N+1) carries a
  // window, no later cycle does (each chained cycle adds the per-cycle spread
  // until the window is narrower than the error). Irregular range mode places
  // its fertility as a range instead, so no cycle is chained there.
  const chainedFertilityCycles = profile.irregularCycle ? 0 : 1;

  // Web ResolveConfirmedCycleStats: a thermal shift the owner's temperatures
  // confirm moves the CURRENT cycle's ovulation day and window onto the day the
  // detector names, so the grid never shades the projected window beside a
  // confirmed marker days away. Chained cycles keep the model's arithmetic.
  const confirmedOvulationDate =
    fertilitySuppressed || !projection.cycleAnchorDate
      ? null
      : (resolveConfirmedShift()?.ovulationDate ?? null);

  if (projection.cycleAnchorDate) {
    // Web parity (calendar_days.go appendCurrentBaselinePeriod/PreFertile): the
    // logged-anchor cycle is always painted from the ORIGINAL anchor, its
    // period narrowed off a confirmed day so a band never shades that cell. A
    // long period also ends before the projected ovulation, which is null here
    // while fertility is withheld.
    let anchorPeriodLength = predictedPeriodLength;
    if (confirmedOvulationDate) {
      anchorPeriodLength = Math.min(
        predictedPeriodLength,
        diffLocalDays(projection.cycleAnchorDate, confirmedOvulationDate),
      );
    } else if (projection.ovulationDate) {
      anchorPeriodLength = cutLongPeriodAtOvulation(
        predictedPeriodLength,
        diffLocalDays(projection.cycleAnchorDate, projection.ovulationDate) + 1,
      );
    }
    appendPredictedPeriod(
      predictedPeriod,
      projection.cycleAnchorDate,
      anchorPeriodLength,
    );
    if (confirmedOvulationDate) {
      appendConfirmedWindow(
        preFertile,
        fertilityEdge,
        fertilityPeak,
        ovulation,
        projection.cycleAnchorDate,
        predictedPeriodLength,
        confirmedOvulationDate,
      );
    } else if (!fertilitySuppressed) {
      appendPredictedWindow(
        preFertile,
        fertilityEdge,
        fertilityPeak,
        ovulation,
        projection.cycleAnchorDate,
        projection.predictionCycleLength,
        predictedPeriodLength,
        projection.lutealPhase,
        projection.irregularFertilityRange ?? null,
      );
    }
  }

  // Web parity (calendar_days.go appendPredictedCycles): subsequent cycles are
  // painted from stats.NextPeriodStart = anchor + cycleLength, stepping forward
  // by cycleLength to the grid end. This is the NON-rolled next start (the
  // date the projection's nextPeriodDate names). The stale band and the overdue
  // gate returned above, so nothing here chains from a missed start.
  const baselineNextPeriodDate = resolveCalendarBaselineNextPeriodDate(
    projection.cycleAnchorDate,
    projection.predictionCycleLength,
  );
  if (baselineNextPeriodDate) {
    appendPredictedCycles(
      predictedPeriod,
      preFertile,
      fertilityEdge,
      fertilityPeak,
      ovulation,
      baselineNextPeriodDate,
      projection.predictionCycleLength,
      predictedPeriodLength,
      projection.lutealPhase,
      gridEnd,
      fertilitySuppressed ? 0 : chainedFertilityCycles,
    );
  }

  if (profile.showHistoricalPhases) {
    appendHistoricalCycles(
      preFertile,
      fertilityEdge,
      fertilityPeak,
      ovulation,
      history,
      predictedPeriodLength,
      projection.lutealPhase,
      records,
      profile.trackBBT,
    );
  }

  if (fertilitySuppressed) {
    appendConfirmedOvulation();
  } else {
    applyCurrentCycleBBTSignal(
      profile,
      projection,
      today,
      confirmedOvulationDate,
      ovulation,
      tentativeOvulation,
    );
  }

  return {
    predictedPeriod,
    preFertile,
    fertilityEdge,
    fertilityPeak,
    ovulation,
    tentativeOvulation,
  };
}

function applyCurrentCycleBBTSignal(
  profile: ProfileRecord,
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  today: Date,
  confirmedOvulationDate: string | null,
  ovulation: Set<string>,
  tentativeOvulation: Set<string>,
) {
  if (
    !profile.trackBBT ||
    !projection.cycleAnchorDate ||
    !projection.ovulationDate ||
    !projection.nextPeriodDate
  ) {
    return;
  }

  const todayValue = formatLocalDate(today);
  if (projection.cycleAnchorDate > todayValue) {
    return;
  }

  // Web appendCurrentCycleBBTSignal: a confirmed shift supersedes the
  // projected day rather than keeping it solid beside the confirmed one.
  ovulation.delete(projection.ovulationDate);
  if (confirmedOvulationDate) {
    ovulation.add(confirmedOvulationDate);
    return;
  }
  tentativeOvulation.add(projection.ovulationDate);
}

// Web statsWithConfirmedOvulation on the grid: the window keeps the
// projection's arithmetic, [day-5, day] clamped to the cycle start.
function appendConfirmedWindow(
  preFertile: Set<string>,
  fertilityEdge: Set<string>,
  fertilityPeak: Set<string>,
  ovulation: Set<string>,
  cycleStartDate: string,
  periodLength: number,
  confirmedOvulationDate: string,
) {
  const confirmedDay = parseLocalDate(confirmedOvulationDate);
  /* istanbul ignore next -- the shift detector only returns parseable dates */
  if (!confirmedDay) {
    return;
  }
  const windowStart = formatLocalDate(addDays(confirmedDay, -5));
  // The clamp cannot fire today: the detector's earliest confirmed day is
  // cycle day 6, whose day-5 is the start itself. Kept as the invariant.
  /* istanbul ignore next */
  const fertilityStart = windowStart < cycleStartDate ? cycleStartDate : windowStart;
  appendPreFertile(preFertile, cycleStartDate, periodLength, fertilityStart);
  appendFertilityWindow(
    fertilityEdge,
    fertilityPeak,
    ovulation,
    fertilityStart,
    confirmedOvulationDate,
    confirmedOvulationDate,
  );
}

/**
 * App analog of web's stats.NextPeriodStart for the calendar
 * (applyProjectedBaseline → anchor + predictionCycleLength). Deliberately NOT
 * projection.nextPeriodDate, which the overdue gate nulls: the calendar paints
 * predicted cycles forward from the first cycle after the logged anchor, so a
 * stale (missed) cycle still shows its predicted period, alone, until the
 * overdue gate empties every prediction map.
 */
function resolveCalendarBaselineNextPeriodDate(
  cycleAnchorDate: string | null,
  predictionCycleLength: number,
): string | null {
  if (!cycleAnchorDate || predictionCycleLength <= 0) {
    return null;
  }

  const cycleAnchor = parseLocalDate(cycleAnchorDate);
  if (!cycleAnchor) {
    return null;
  }

  return formatLocalDate(addDays(cycleAnchor, predictionCycleLength));
}

// App analog of web's appendHistoricalCycles (calendar_days.go): paints the
// pre-fertile, ovulation, and fertile-window markers onto past completed cycles,
// using each cycle's own logged length and the inferred luteal phase. Gated on
// the owner's showHistoricalPhases preference. The current/anchor cycle keeps its
// existing predicted-window painting and is not part of history.completedCycles,
// so there is no double-painting. While BBT is tracked, a cycle whose own
// temperature record shows no shift gets no inferred window or ovulation (web
// appendHistoricalCycles, the stats list's "no shift" rule).
function appendHistoricalCycles(
  preFertile: Set<string>,
  fertilityEdge: Set<string>,
  fertilityPeak: Set<string>,
  ovulation: Set<string>,
  history: ReturnType<typeof buildCycleHistorySummary>,
  predictedPeriodLength: number,
  lutealPhase: number,
  records: readonly DayLogRecord[],
  trackBBT: boolean,
) {
  for (const cycle of history.completedCycles) {
    if (
      trackBBT &&
      completedCycleWithoutTemperatureShift(
        records,
        cycle.startDate,
        cycle.nextStartDate,
      )
    ) {
      continue;
    }
    appendPredictedWindow(
      preFertile,
      fertilityEdge,
      fertilityPeak,
      ovulation,
      cycle.startDate,
      cycle.cycleLength,
      predictedPeriodLength,
      lutealPhase,
    );
  }
}

function appendPredictedCycles(
  predictedPeriod: Set<string>,
  preFertile: Set<string>,
  fertilityEdge: Set<string>,
  fertilityPeak: Set<string>,
  ovulation: Set<string>,
  nextPeriodDate: string,
  predictionCycleLength: number,
  predictedPeriodLength: number,
  lutealPhase: number,
  gridEnd: Date,
  fertileCycles: number,
) {
  const cycleStart = parseLocalDate(nextPeriodDate);
  if (!cycleStart) {
    return;
  }

  let chainIndex = 0;
  for (
    let currentCycleStart = cycleStart;
    currentCycleStart <= gridEnd;
    currentCycleStart = addDays(currentCycleStart, predictionCycleLength)
  ) {
    const currentCycleStartValue = formatLocalDate(currentCycleStart);
    appendPredictedPeriod(
      predictedPeriod,
      currentCycleStartValue,
      predictedPeriodLength,
    );
    chainIndex += 1;
    if (chainIndex > fertileCycles) {
      continue;
    }
    appendPredictedWindow(
      preFertile,
      fertilityEdge,
      fertilityPeak,
      ovulation,
      currentCycleStartValue,
      predictionCycleLength,
      predictedPeriodLength,
      lutealPhase,
    );
  }
}

function appendPredictedPeriod(
  target: Set<string>,
  cycleStartDate: string,
  periodLength: number,
) {
  const cycleStart = parseLocalDate(cycleStartDate);
  if (!cycleStart) {
    return;
  }

  for (let offset = 0; offset < periodLength; offset += 1) {
    target.add(formatLocalDate(addDays(cycleStart, offset)));
  }
}

function appendFertilityWindow(
  fertilityEdge: Set<string>,
  fertilityPeak: Set<string>,
  ovulationTarget: Set<string>,
  fertilityStartDate: string,
  fertilityEndDate: string,
  ovulationDate: string,
) {
  const fertilityStart = parseLocalDate(fertilityStartDate);
  const fertilityEnd = parseLocalDate(fertilityEndDate);
  const ovulation = parseLocalDate(ovulationDate);
  if (!fertilityStart || !fertilityEnd || !ovulation || fertilityEnd < fertilityStart) {
    return;
  }

  const ovulationValue = formatLocalDate(ovulation);
  ovulationTarget.add(ovulationValue);

  for (let day = fertilityStart; day <= fertilityEnd; day = addDays(day, 1)) {
    const value = formatLocalDate(day);
    const offset = diffCalendarDays(day, ovulation);
    if (offset >= 0 && offset <= 2) {
      fertilityPeak.add(value);
      continue;
    }
    fertilityEdge.add(value);
  }
}

function appendPredictedWindow(
  preFertile: Set<string>,
  fertilityEdge: Set<string>,
  fertilityPeak: Set<string>,
  ovulation: Set<string>,
  cycleStartDate: string,
  cycleLength: number,
  periodLength: number,
  lutealPhase: number,
  irregularFertilityRange: IrregularFertilityRange | null = null,
) {
  const predictedWindow = predictFertileWindow(
    cycleStartDate,
    cycleLength,
    lutealPhase,
    irregularFertilityRange,
  );
  if (
    !predictedWindow.calculable ||
    !predictedWindow.ovulationDate ||
    !predictedWindow.fertilityStart ||
    !predictedWindow.fertilityEnd
  ) {
    return;
  }

  appendPreFertile(
    preFertile,
    cycleStartDate,
    periodLength,
    predictedWindow.fertilityStart,
  );
  appendFertilityWindow(
    fertilityEdge,
    fertilityPeak,
    ovulation,
    predictedWindow.fertilityStart,
    predictedWindow.fertilityEnd,
    predictedWindow.ovulationDate,
  );
}

function appendPreFertile(
  target: Set<string>,
  cycleStartDate: string,
  periodLength: number,
  fertilityStartDate: string,
) {
  const cycleStart = parseLocalDate(cycleStartDate);
  const fertilityStart = parseLocalDate(fertilityStartDate);
  if (!cycleStart || !fertilityStart) {
    return;
  }

  const start = addDays(cycleStart, periodLength);
  const end = addDays(fertilityStart, -1);
  if (end < start) {
    return;
  }

  for (let day = start; day <= end; day = addDays(day, 1)) {
    target.add(formatLocalDate(day));
  }
}


function parseMonthValue(value?: string): Date | null {
  if (!value) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const parsed = new Date(year, month, 1);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month
  ) {
    return null;
  }

  return parsed;
}

function formatMonthValue(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`;
}

// The day card heading: the full weekday, capitalised ("Четверг, 17 декабря"),
// with the year only when the day is outside today's year (web
// LocalizedDayHeading).
function formatCalendarSummaryDate(value: string, locale: string, today: Date): string {
  const parsed = parseLocalDate(value);
  if (!parsed) {
    return value;
  }

  const label = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(parsed.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  }).format(parsed);
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
}

function startOfMonth(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), 1);
}

function endOfMonth(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth() + 1, 0);
}

// Days from `firstDayOfWeek` (0 = Sunday, 1 = Monday) back to `value`'s weekday.
function weekdayOffset(value: Date, firstDayOfWeek: WeekStartDay): number {
  return (value.getDay() - firstDayOfWeek + 7) % 7;
}

function startOfWeek(
  value: Date,
  firstDayOfWeek: WeekStartDay = DEFAULT_WEEK_START_DAY,
): Date {
  return addCalendarDays(value, -weekdayOffset(value, firstDayOfWeek));
}

function endOfWeek(
  value: Date,
  firstDayOfWeek: WeekStartDay = DEFAULT_WEEK_START_DAY,
): Date {
  return addCalendarDays(value, 6 - weekdayOffset(value, firstDayOfWeek));
}

function addCalendarDays(value: Date, days: number): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate() + days);
}

function addMonth(value: Date, amount: number): Date {
  return new Date(value.getFullYear(), value.getMonth() + amount, 1);
}


function buildWeekdayLabels(
  locale: string,
  firstDayOfWeek: WeekStartDay,
): string[] {
  const formatter = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const sundayReference = new Date(2026, 0, 4);

  return Array.from({ length: 7 }, (_, index) =>
    formatter
      .format(addCalendarDays(sundayReference, firstDayOfWeek + index))
      .replace(".", ""),
  );
}

function buildCalendarRecordsByDay(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
): Map<string, DayLogRecord> {
  const recordsByDay = new Map(records.map((record) => [record.date, record]));

  if (profile.lastPeriodStart) {
    recordsByDay.set(
      profile.lastPeriodStart,
      resolveCalendarVisibleRecord(
        profile,
        recordsByDay.get(profile.lastPeriodStart),
        profile.lastPeriodStart,
      ),
    );
  }

  return recordsByDay;
}

function resolveCalendarVisibleRecord(
  profile: ProfileRecord,
  record: DayLogRecord | undefined,
  date: string,
): DayLogRecord {
  if (profile.lastPeriodStart !== date) {
    return record ?? createEmptyDayLogRecord(date);
  }

  return {
    ...(record ?? createEmptyDayLogRecord(date)),
    date,
    cycleStart: true,
    isPeriod: true,
    isUncertain: false,
  };
}
