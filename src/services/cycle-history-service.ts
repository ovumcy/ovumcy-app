import {
  createEmptyDayLogRecord,
  DAY_CYCLE_FACTOR_KEYS,
  type DayCycleFactorKey,
  type DayLogRecord,
} from "../models/day-log";
import { DEFAULT_PERIOD_LENGTH, MAX_PERIOD_LENGTH } from "../models/profile";
import type { LocalDateISO, ProfileRecord } from "../models/profile";
import {
  LONGEST_UNCUT_PERIOD_DAYS,
  MAX_OBSERVED_LUTEAL_DAYS,
  MIN_OBSERVED_LUTEAL_DAYS,
  calcLutealPhase,
  predictCycleWindow,
  predictFertileWindow,
  resolveLutealPhase,
  type IrregularFertilityRange,
  type PredictedCycleWindow,
} from "./cycle-prediction-policy";
import { inferObservedOvulationDate } from "./observed-ovulation-service";
import {
  FERTILITY_MINIMUM_CYCLES,
  IRREGULAR_CYCLE_SPREAD_DAYS,
  STATS_CYCLE_COMPARISON_DELTA,
  STATS_CYCLE_PREDICTION_WINDOW,
  STATS_FACTOR_CONTEXT_LIMIT,
  STATS_FACTOR_CONTEXT_WINDOW_DAYS,
  STATS_FACTOR_PATTERN_ITEM_LIMIT,
  STATS_FACTOR_RECENT_CYCLE_LIMIT,
  PREDICTION_OBSERVED_LENGTH_MIN_CYCLES,
  STATS_MINIMUM_INSIGHTS_CYCLES,
  STATS_RELIABLE_TREND_CYCLES,
  type CompletedCycleSummary,
  type FertilityAwaitingTier,
  type StatsComparisonKind,
  type StatsCycleHistorySummary,
  type StatsCycleProjection,
  type StatsFactorContext,
  type StatsFactorContextItem,
  type StatsFactorPatternSummary,
  type StatsRecentCycleSummary,
  type StatsReliabilityState,
} from "../models/stats";
import {
  addDays,
  atLocalDay,
  diffCalendarDays,
  diffLocalDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";

// A pregnancy's calendar days, both ends inclusive (see buildPregnancySpans in
// cycle-history-records.ts). A cycle interval overlapping one is not a cycle.
export type PregnancySpan = { start: LocalDateISO; end: LocalDateISO };

export function buildCycleHistorySummary(
  profile: ProfileRecord,
  records: DayLogRecord[],
  now: Date,
  pregnancySpans: readonly PregnancySpan[] = [],
): StatsCycleHistorySummary {
  const completedCycles = buildCompletedCycleSummaries(profile, records, now, pregnancySpans);
  const lengths = completedCycles.map((cycle) => cycle.cycleLength);
  const recentCycleLengths = tailInts(lengths, STATS_CYCLE_PREDICTION_WINDOW);
  const completedCycleCount = completedCycles.length;
  // Range/spread describe the same recent-6 window the median prediction uses
  // (web populateObservedCycleStats -> minMaxInts(recentLengths),
  // cycles.go:290). An outlier that has aged out of the window must stop
  // widening the spread, irregularity notice, and irregular prediction range.
  const minCycleLength =
    recentCycleLengths.length > 0 ? Math.min(...recentCycleLengths) : 0;
  const maxCycleLength =
    recentCycleLengths.length > 0 ? Math.max(...recentCycleLengths) : 0;

  return {
    completedCycles,
    completedCycleCount,
    insightProgress: statsInsightProgress(completedCycleCount),
    hasInsights: completedCycleCount >= STATS_MINIMUM_INSIGHTS_CYCLES,
    hasReliableTrend: completedCycleCount >= STATS_RELIABLE_TREND_CYCLES,
    recentCycleLengths,
    averageCycleLength: averageInts(recentCycleLengths),
    medianCycleLength: medianInt(recentCycleLengths),
    minCycleLength,
    maxCycleLength,
    cycleLengthSpread:
      minCycleLength > 0 && maxCycleLength > 0 ? maxCycleLength - minCycleLength : 0,
    lastCycleLength:
      completedCycleCount > 0
        ? completedCycles[completedCycleCount - 1]!.cycleLength
        : 0,
    lastPeriodLength:
      completedCycleCount > 0
        ? completedCycles[completedCycleCount - 1]!.periodLength
        : 0,
  };
}

export function buildStatsReliability(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
): StatsReliabilityState | null {
  if (!history.hasInsights || profile.unpredictableCycle) {
    return null;
  }

  let sampleCount = history.completedCycleCount;
  let usesRecentWindow = false;
  if (sampleCount > STATS_CYCLE_PREDICTION_WINDOW) {
    sampleCount = STATS_CYCLE_PREDICTION_WINDOW;
    usesRecentWindow = true;
  }

  const variablePattern = isVariablePattern(profile, history);
  let kind: StatsReliabilityState["kind"] = "early";

  switch (true) {
    case variablePattern && sampleCount >= STATS_RELIABLE_TREND_CYCLES:
      kind = "variable";
      break;
    case sampleCount >= STATS_CYCLE_PREDICTION_WINDOW:
      kind = "stable";
      break;
    case sampleCount >= STATS_RELIABLE_TREND_CYCLES:
      kind = "building";
      break;
    default:
      kind = "early";
      break;
  }

  return {
    sampleCount,
    usesRecentWindow,
    kind,
    hintKind: variablePattern ? "variable" : "default",
  };
}

export function buildStatsFactorContext(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
  records: DayLogRecord[],
  now: Date,
): StatsFactorContext | null {
  if (!shouldBuildFactorContext(profile, history)) {
    return null;
  }

  const recentFactors = buildFactorItems(collectRecentFactorCounts(records, now));
  const completedCyclesWithFactors = history.completedCycles.filter(
    (cycle) => cycle.factorKeys.length > 0,
  );
  const patternSummaries = buildPatternSummaries(completedCyclesWithFactors);
  const recentCycles = buildRecentCycleSummaries(completedCyclesWithFactors);
  const hintFactorKeys = recentFactors.slice(0, 2).map((item) => item.key);

  if (
    recentFactors.length === 0 &&
    patternSummaries.length === 0 &&
    recentCycles.length === 0
  ) {
    return null;
  }

  return {
    recentFactors,
    patternSummaries,
    recentCycles,
    hintFactorKeys,
  };
}

type ProjectionWithoutFertilityGate = Omit<
  StatsCycleProjection,
  "fertilitySuppressed" | "fertilityAwaiting" | "awaitingIrregularHistory"
>;

export function buildCurrentCycleProjection(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
  records: DayLogRecord[],
  now: Date,
): StatsCycleProjection {
  return applyFertilityGate(
    buildProjectionDates(profile, history, records, now),
    profile,
    history,
    records,
    now,
  );
}

// Web FertilityProjectionSuppressed, the one place every fertility surface
// reads (dashboard hero and label, calendar, reminders, day-save message,
// implantation notice, partner): the disjuncts web ORs are
//   1. PredictionsSuppressed: unpredictable mode, the pregnancy pause, the
//      overdue gate, an irregular cycle awaiting history;
//   2. no completed cycle;
//   3. a regular account with fewer than FERTILITY_MINIMUM_CYCLES;
//   4./5. the stale band (past the shorter of the projection and reference
//      lengths; `isPredictionStale` already is the union of web's two);
//   6. a period day logged today or yesterday that is not the cycle start.
// 1 and 4/5 are already withheld by `buildProjectionDates`; this adds the
// rest and publishes the verdict. The next-period estimate stays in tiers 2, 3
// and 6, exactly as web keeps it; an irregular account awaiting history loses
// it too, as web's PredictionsSuppressed withholds both halves.
function applyFertilityGate(
  projection: ProjectionWithoutFertilityGate,
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
  records: DayLogRecord[],
  now: Date,
): StatsCycleProjection {
  const completedCycleCount = history.completedCycleCount;
  const awaitingIrregularHistory =
    profile.irregularCycle && completedCycleCount < FERTILITY_MINIMUM_CYCLES;
  const fertilityAwaiting: FertilityAwaitingTier | null =
    completedCycleCount < 1
      ? "first_cycle"
      : completedCycleCount < FERTILITY_MINIMUM_CYCLES && !profile.irregularCycle
        ? "more_cycles"
        : null;
  const noProjection =
    projection.isPregnancyPaused ||
    profile.unpredictableCycle ||
    projection.cycleAnchorDate === null;
  const alreadyWithheld =
    noProjection ||
    projection.isPredictionStale ||
    projection.cycleDayLooksLong === true;
  const bleedingOutsideCycleStart =
    projection.cycleAnchorDate !== null &&
    hasBleedingOutsideCycleStart(profile, records, now, projection.cycleAnchorDate);
  const gate = { fertilityAwaiting, awaitingIrregularHistory };

  if (awaitingIrregularHistory && !noProjection) {
    return {
      ...projection,
      ...gate,
      fertilitySuppressed: true,
      currentPhase: projection.currentPhase === "menstrual" ? "menstrual" : "unknown",
      // The stale band and the overdue gate keep their own verdicts (and with
      // them the raw-day display): surfaces that read them must still see them.
      nextPeriodDate: null,
      nextPeriodWindowStartDate: null,
      nextPeriodWindowEndDate: null,
      ovulationDate: null,
      upcomingOvulationDate: null,
      upcomingOvulationExact: true,
      upcomingOvulationNeedsMoreCycles: true,
      upcomingOvulationWindowStartDate: null,
      upcomingOvulationWindowEndDate: null,
      irregularFertilityRange: null,
    };
  }

  const floorWithholds =
    fertilityAwaiting !== null || bleedingOutsideCycleStart;
  if (floorWithholds && !alreadyWithheld) {
    return {
      ...projection,
      ...gate,
      fertilitySuppressed: true,
      // Phases past the menstrual card spell out the withheld ovulation day;
      // "menstrual" survives because it is read off recorded bleeding.
      currentPhase: projection.currentPhase === "menstrual" ? "menstrual" : "unknown",
      ovulationDate: null,
      upcomingOvulationDate: null,
      upcomingOvulationExact: true,
      upcomingOvulationNeedsMoreCycles: false,
      upcomingOvulationWindowStartDate: null,
      upcomingOvulationWindowEndDate: null,
      irregularFertilityRange: null,
    };
  }

  const fertilitySuppressed = alreadyWithheld || awaitingIrregularHistory;
  return {
    ...projection,
    ...gate,
    fertilitySuppressed,
    currentPhase: fertilitySuppressed
      ? projection.currentPhase
      : resolvePhaseBesideLongPeriod(projection, records, now),
  };
}

// Web resolveCyclePhase: the published ovulation day wins over a projected
// period long enough to cover it; a logged period day still reads "menstrual".
// Read after the gate, since a withheld ovulation day must not end the period.
function resolvePhaseBesideLongPeriod(
  projection: ProjectionWithoutFertilityGate,
  records: DayLogRecord[],
  now: Date,
): StatsCycleProjection["currentPhase"] {
  const todayValue = formatLocalDate(atLocalDay(now));
  const { currentPhase, ovulationDate } = projection;
  if (
    currentPhase !== "menstrual" ||
    !ovulationDate ||
    !(projection.projectedPeriodLength! > LONGEST_UNCUT_PERIOD_DAYS) ||
    todayValue < ovulationDate ||
    isPeriodLoggedOnDate(records, todayValue)
  ) {
    return currentPhase;
  }
  return todayValue === ovulationDate ? "ovulation" : "luteal";
}

// Web bleedingOutsideOpeningEpisode: a period day (spotting included) dated
// today or yesterday outside the bleeding episode that holds the cycle anchor.
// The boundary rule did not take it as a start, so the running projection and
// the log disagree about the same days.
function hasBleedingOutsideCycleStart(
  profile: ProfileRecord,
  records: DayLogRecord[],
  now: Date,
  anchorDate: string,
): boolean {
  const today = atLocalDay(now);
  const todayValue = formatLocalDate(today);
  const yesterdayValue = formatLocalDate(addDays(today, -1));
  let openingStart = anchorDate;
  let openingEnd = anchorDate;
  for (const cluster of buildObservedPeriodClusters(profile, records, todayValue)) {
    const first = cluster.days[0]!.date;
    const last = cluster.days[cluster.days.length - 1]!.date;
    if (anchorDate >= first && anchorDate <= last) {
      openingStart = first;
      openingEnd = last;
      break;
    }
  }
  return records.some(
    (record) =>
      record.isPeriod &&
      (record.date === todayValue || record.date === yesterdayValue) &&
      (record.date < openingStart || record.date > openingEnd),
  );
}

function buildProjectionDates(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
  records: DayLogRecord[],
  now: Date,
): ProjectionWithoutFertilityGate {
  const today = atLocalDay(now);
  const todayValue = formatLocalDate(today);
  const pregnancyPause = resolvePregnancyPause(profile, records, todayValue);
  const cycleAnchorDate = resolveCurrentCycleAnchorDate(profile, records, todayValue);
  const lutealPhase = resolveLutealPhase(
    inferUserLutealPhase(profile, records, todayValue) ?? 0,
  );
  const projectedPeriodLength = resolveProjectedPeriodLength(
    profile,
    history,
    records,
    todayValue,
  );

  if (pregnancyPause) {
    return {
      cycleAnchorDate,
      currentCycleDay: null,
      currentPhase: "unknown",
      isPredictionStale: false,
      isPregnancyPaused: true,
      pregnancyTestDate: pregnancyPause,
      lutealPhase,
      projectedPeriodLength,
      nextPeriodDate: null,
      nextPeriodWindowStartDate: null,
      nextPeriodWindowEndDate: null,
      ovulationDate: null,
      upcomingOvulationDate: null,
      predictionCycleLength: profile.cycleLength,
    };
  }

  if (!cycleAnchorDate) {
    return {
      cycleAnchorDate: null,
      currentCycleDay: null,
      currentPhase: "unknown",
      isPredictionStale: false,
      isPregnancyPaused: false,
      pregnancyTestDate: null,
      lutealPhase,
      projectedPeriodLength,
      nextPeriodDate: null,
      nextPeriodWindowStartDate: null,
      nextPeriodWindowEndDate: null,
      ovulationDate: null,
      predictionCycleLength: profile.cycleLength,
    };
  }

  const cycleAnchor = parseLocalDate(cycleAnchorDate);
  if (!cycleAnchor) {
    return {
      cycleAnchorDate: null,
      currentCycleDay: null,
      currentPhase: "unknown",
      isPredictionStale: false,
      isPregnancyPaused: false,
      pregnancyTestDate: null,
      lutealPhase,
      projectedPeriodLength,
      nextPeriodDate: null,
      nextPeriodWindowStartDate: null,
      nextPeriodWindowEndDate: null,
      ovulationDate: null,
      predictionCycleLength: profile.cycleLength,
    };
  }

  const predictionCycleLength = resolvePredictionCycleLength(profile, history);
  const currentCycleDay = diffCalendarDays(cycleAnchor, today) + 1;
  const nextPeriodDate = formatLocalDate(addDays(cycleAnchor, predictionCycleLength));
  const nextPeriodWindow = resolveNextPeriodWindow(
    cycleAnchor,
    history,
    profile,
    predictionCycleLength,
  );
  const predictedWindow = predictCycleWindow(
    cycleAnchorDate,
    predictionCycleLength,
    lutealPhase,
  );

  if (profile.unpredictableCycle) {
    // Unpredictable (facts-only) mode mirrors web DashboardPredictionDisabled:
    // no projected next-period date or window is surfaced — only the recorded
    // current cycle day. Neither forward-roll must resurrect a prediction here:
    // no next-period date (cycle-start roll) and no upcoming ovulation date
    // (ovulation roll).
    return {
      cycleAnchorDate,
      currentCycleDay,
      currentPhase: isPeriodLoggedOnDate(records, todayValue) ? "menstrual" : "unknown",
      isPredictionStale: false,
      cycleDayLooksLong: false,
      isPregnancyPaused: false,
      pregnancyTestDate: null,
      lutealPhase,
      projectedPeriodLength,
      nextPeriodDate: null,
      nextPeriodWindowStartDate: null,
      nextPeriodWindowEndDate: null,
      ovulationDate: null,
      upcomingOvulationDate: null,
      predictionCycleLength,
    };
  }

  // Overdue gate (web DashboardCycleOverdue / pauseDashboardPredictionDisplay),
  // evaluated before every branch that could name a date: past length + 7 the
  // running cycle's period is more than a week behind today and the only later
  // date the model could name is a whole-cycle roll, so every projected date,
  // range and the phase derived from them is withheld. The logged anchor and
  // the raw cycle day stay (web shows stats.CurrentCycleDay, counted from
  // stats.LastPeriodStart, never a rolled day).
  //
  // Both the stale band and the gate measure against the shorter of the
  // projection length and the average-first reference length (web
  // dashboardCycleOverdueLength), so a right-skewed history opens them no later
  // than the date the projection itself missed.
  const rawCycleDay = currentCycleDay;
  const referenceLength = resolveOverdueCycleLength(
    profile,
    history,
    predictionCycleLength,
  );
  const isPredictionStale = dashboardCycleDataLooksStale(
    rawCycleDay,
    referenceLength,
  );
  const cycleDayLooksLong = dashboardCycleDayLooksLong(rawCycleDay, referenceLength);

  if (cycleDayLooksLong) {
    return {
      cycleAnchorDate,
      currentCycleDay: rawCycleDay,
      currentPhase: isPeriodLoggedOnDate(records, todayValue) ? "menstrual" : "unknown",
      isPredictionStale,
      rawCycleDay,
      cycleDayLooksLong,
      isPregnancyPaused: false,
      pregnancyTestDate: null,
      lutealPhase,
      projectedPeriodLength,
      nextPeriodDate: null,
      nextPeriodWindowStartDate: null,
      nextPeriodWindowEndDate: null,
      ovulationDate: null,
      upcomingOvulationDate: null,
      predictionCycleLength,
    };
  }

  if (!predictedWindow.calculable || !predictedWindow.ovulationDate) {
    return {
      cycleAnchorDate,
      currentCycleDay,
      currentPhase: isPeriodLoggedOnDate(records, todayValue) ? "menstrual" : "unknown",
      isPredictionStale,
      rawCycleDay,
      isPregnancyPaused: false,
      pregnancyTestDate: null,
      lutealPhase,
      projectedPeriodLength,
      nextPeriodDate,
      nextPeriodWindowStartDate: nextPeriodWindow?.startDate ?? null,
      nextPeriodWindowEndDate: nextPeriodWindow?.endDate ?? null,
      ovulationDate: null,
      predictionCycleLength,
    };
  }

  const ovulationDate = parseLocalDate(predictedWindow.ovulationDate);
  if (!ovulationDate) {
    return {
      cycleAnchorDate,
      currentCycleDay,
      currentPhase: isPeriodLoggedOnDate(records, todayValue) ? "menstrual" : "unknown",
      isPredictionStale,
      rawCycleDay,
      isPregnancyPaused: false,
      pregnancyTestDate: null,
      lutealPhase,
      projectedPeriodLength,
      nextPeriodDate,
      nextPeriodWindowStartDate: nextPeriodWindow?.startDate ?? null,
      nextPeriodWindowEndDate: nextPeriodWindow?.endDate ?? null,
      ovulationDate: null,
      predictionCycleLength,
    };
  }

  // Forward-roll (web ProjectCycleStart + DashboardUpcomingPredictions): once
  // today reaches the predicted next-period start, the anchor is rolled forward
  // by whole cycle lengths so rolledStart <= today < rolledStart + cycleLength,
  // and the current cycle day, ovulation/fertile window and phase are
  // recomputed from the rolled anchor. The next period is NOT rolled: it stays
  // the one that closes the RUNNING cycle (logged anchor + length, web
  // RunningCycleNextPeriodStart), so from cycle day m+1 the owner sees the date
  // the period was due, not a date a whole cycle away. The original logged
  // anchor (cycleAnchorDate) is preserved so history-bounded consumers (stats,
  // calendar baseline period, reminders) keep anchoring on the real logged
  // cycle, exactly as web keeps stats.LastPeriodStart.
  const rolledStart = projectCycleStartForward(
    cycleAnchor,
    predictionCycleLength,
    today,
  );
  const rolledCycleDay = diffCalendarDays(rolledStart, today) + 1;

  // Stale band (web CycleDataStale): the running cycle is past its overdue
  // length, so the rolled window describes a cycle the owner has not started.
  // Every ovulation date (current-window and upcoming) and the range are
  // withheld, as web withholds fertility, and the phase reads "unknown" (a
  // logged period day is still a fact). The rolled currentCycleDay stays as
  // published; display surfaces read the raw day via `resolveDisplayCycleDay`.
  if (isPredictionStale) {
    return {
      cycleAnchorDate,
      currentCycleDay: rolledCycleDay,
      currentPhase: isPeriodLoggedOnDate(records, todayValue) ? "menstrual" : "unknown",
      isPredictionStale,
      rawCycleDay,
      cycleDayLooksLong,
      isPregnancyPaused: false,
      pregnancyTestDate: null,
      lutealPhase,
      projectedPeriodLength,
      nextPeriodDate,
      nextPeriodWindowStartDate: nextPeriodWindow?.startDate ?? null,
      nextPeriodWindowEndDate: nextPeriodWindow?.endDate ?? null,
      ovulationDate: null,
      upcomingOvulationDate: null,
      predictionCycleLength,
    };
  }

  const rolledStartValue = formatLocalDate(rolledStart);
  const rolledWindow = predictCycleWindow(
    rolledStartValue,
    predictionCycleLength,
    lutealPhase,
  );
  // Second (ovulation) forward-roll, layered on top of the cycle-start roll.
  // `rolledWindow.ovulationDate` is the CURRENT projected cycle's ovulation and
  // may already be in the past (the owner is mid/late luteal). The dashboard
  // "upcoming ovulation" surface must never show a past date, so roll it forward
  // to the next cycle whose ovulation is on/after today — exactly web
  // DashboardUpcomingPredictions (dashboard_cycle.go:215-219). Kept SEPARATE from
  // `ovulationDate` (below), which stays the current-cycle date the phase ring and
  // the history-bounded calendar/PDF markers consume, mirroring how web keeps
  // stats.OvulationDate distinct from the dashboard upcoming-prediction date.
  const upcomingOvulationDate = rollOvulationToFutureWindow(
    rolledStart,
    rolledWindow,
    predictionCycleLength,
    lutealPhase,
    today,
  );
  // Web low-reliability ovulation softening (dashboardNeedsOvulationData /
  // DashboardOvulationRange): an irregular cycle either hides the concrete
  // upcoming-ovulation date (too few cycles) or presents it as a range, so the
  // dashboard never shows a falsely precise ovulation day for a sparse/irregular
  // history. Kept in this shared projection so every prediction surface reads one
  // decision. The range derives from the running cycle's next-period window,
  // as web derives it from stats.LastPeriodStart.
  const upcomingOvulation = resolveUpcomingOvulationDisplay(
    profile,
    history,
    upcomingOvulationDate,
    rolledWindow.isExact,
    nextPeriodWindow,
    lutealPhase,
  );

  const irregularFertilityRange = resolveIrregularFertilityRange(profile, history);
  const rolledFertileWindow = predictFertileWindow(
    rolledStartValue,
    predictionCycleLength,
    lutealPhase,
    irregularFertilityRange,
  );
  const rolledFertileDates = parseFertileWindowDates(rolledFertileWindow);

  return {
    cycleAnchorDate,
    currentCycleDay: rolledCycleDay,
    // A widened window past 9999-12-31 is withheld with its ovulation day (web
    // clearUnspellableCycleWindow), and no phase is read off a withheld day.
    currentPhase: rolledFertileDates
      ? detectCurrentPhase(
          records,
          todayValue,
          today,
          rolledCycleDay,
          projectedPeriodLength,
          rolledFertileDates.fertilityStart,
          rolledFertileDates.fertilityEnd,
          // Past the projected cycle the projection is stale, so no roll reaches
          // here and the rolled ovulation day is the anchored one.
          ovulationDate,
        )
      : isPeriodLoggedOnDate(records, todayValue)
        ? "menstrual"
        : "unknown",
    isPredictionStale,
    rawCycleDay,
    cycleDayLooksLong,
    isPregnancyPaused: false,
    pregnancyTestDate: null,
    lutealPhase,
    projectedPeriodLength,
    nextPeriodDate,
    nextPeriodWindowStartDate: nextPeriodWindow?.startDate ?? null,
    nextPeriodWindowEndDate: nextPeriodWindow?.endDate ?? null,
    ovulationDate: rolledWindow.ovulationDate,
    upcomingOvulationDate: upcomingOvulation.date,
    upcomingOvulationExact: upcomingOvulation.exact,
    upcomingOvulationNeedsMoreCycles: upcomingOvulation.needsMoreCycles,
    upcomingOvulationWindowStartDate: upcomingOvulation.windowStartDate,
    upcomingOvulationWindowEndDate: upcomingOvulation.windowEndDate,
    irregularFertilityRange,
    predictionCycleLength,
  };
}

/**
 * App analog of web's dashboard ovulation display resolution
 * (dashboardNeedsOvulationData + DashboardOvulationRange, dashboard_cycle.go).
 * The concrete upcoming-ovulation date is only shown when the history supports
 * it; for an irregular cycle it is either hidden (too few cycles) or replaced by
 * a range so the dashboard never presents a falsely precise ovulation day.
 *
 * - Irregular cycle, fewer than STATS_RELIABLE_TREND_CYCLES completed cycles
 *   (web dashboardNeedsOvulationData): hide the concrete date, flag needsMoreCycles.
 * - Irregular cycle with a reliable trend and a next-period range
 *   (web DashboardOvulationRange): present the next-period range shifted back by
 *   the (already resolved) luteal phase as the ovulation range; hide the date.
 * - Otherwise: keep the concrete date and its exactness (web keeps a single
 *   ovulation date for regular cycles, appending "(approximate)" when not exact).
 */
function resolveUpcomingOvulationDisplay(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
  concreteDate: LocalDateISO | null,
  isExact: boolean,
  nextPeriodWindow: { endDate: string; startDate: string } | null,
  lutealPhase: number,
): {
  date: LocalDateISO | null;
  exact: boolean;
  needsMoreCycles: boolean;
  windowStartDate: LocalDateISO | null;
  windowEndDate: LocalDateISO | null;
} {
  if (profile.irregularCycle && !history.hasReliableTrend) {
    return {
      date: null,
      exact: false,
      needsMoreCycles: true,
      windowStartDate: null,
      windowEndDate: null,
    };
  }

  if (
    profile.irregularCycle &&
    history.hasReliableTrend &&
    nextPeriodWindow &&
    history.recentCycleLengths.length > 0
  ) {
    const rangeStart = parseLocalDate(nextPeriodWindow.startDate);
    const rangeEnd = parseLocalDate(nextPeriodWindow.endDate);
    /* istanbul ignore else -- unreachable: nextPeriodWindow's dates are
       formatLocalDate outputs, so both always parse; the guard only narrows the
       Date|null returned by parseLocalDate. */
    if (rangeStart && rangeEnd) {
      // lutealPhase is already resolveLutealPhase()'d by the caller, matching
      // web DashboardOvulationRange's ResolveLutealPhase (idempotent).
      const ovulationStart = addDays(rangeStart, -lutealPhase);
      const ovulationEnd = addDays(rangeEnd, -lutealPhase);
      /* istanbul ignore else -- unreachable: the next-period window's end never
         precedes its start, so shifting both back by the same luteal phase
         keeps ovulationEnd on or after ovulationStart. */
      if (ovulationEnd >= ovulationStart) {
        return {
          date: null,
          exact: false,
          needsMoreCycles: false,
          windowStartDate: formatLocalDate(ovulationStart),
          windowEndDate: formatLocalDate(ovulationEnd),
        };
      }
    }
  }

  return {
    date: concreteDate,
    exact: isExact,
    needsMoreCycles: false,
    windowStartDate: null,
    windowEndDate: null,
  };
}

// The plausibility window lives in cycle-prediction-policy, next to the
// arithmetic it bounds. Filtering the corrected quantity rather than the
// calendar span shifts the accepted band of observed spans by one day, so a
// cycle whose span sits exactly on the lower edge — an ovulation ten calendar
// days before the next start — is now discarded.
const MIN_OBSERVED_LUTEAL_SAMPLES = 2;
const MIN_CYCLES_FOR_LUTEAL_INFERENCE = 3;

export function inferUserLutealPhase(
  profile: ProfileRecord,
  records: DayLogRecord[],
  todayValue: string,
): number | null {
  const starts = collectCycleStartDates(profile, records, todayValue);
  if (starts.length < MIN_CYCLES_FOR_LUTEAL_INFERENCE) {
    return null;
  }

  const lutealLengths: number[] = [];
  for (let index = 0; index + 1 < starts.length; index += 1) {
    const cycleStartDate = starts[index];
    const nextStartDate = starts[index + 1];
    if (!cycleStartDate || !nextStartDate) {
      continue;
    }

    // The cycle's own days only: the detector sorts what it is given several
    // times, so a long history would be sorted again for every cycle.
    const ovulationDate = inferObservedOvulationDate(
      records.filter((record) => record.date >= cycleStartDate && record.date < nextStartDate),
      cycleStartDate,
      nextStartDate,
    );
    if (!ovulationDate) {
      continue;
    }

    const ovulation = parseLocalDate(ovulationDate);
    const nextStart = parseLocalDate(nextStartDate);
    if (!ovulation || !nextStart) {
      continue;
    }

    // Derive the parameter through the inverse of the prediction's own
    // arithmetic rather than measuring the calendar span to nextStart. That
    // span counts the ovulation day itself, so it runs one day longer than the
    // luteal phase calcOvulationDay consumes, and feeding it back in predicted
    // the day BEFORE the observed ovulation on an identical next cycle — the
    // personalized path shifted ovulation and both fertile-window edges one day
    // early on every surface that renders them.
    //
    // The start needs no null guard of its own: diffCalendarDays reads a null
    // start as a zero-day count, and an unparseable start cannot reach here
    // anyway — buildObservedPeriodClusters drops any record whose date does not
    // parse, so every value collectCycleStartDates emits has already parsed.
    const cycleStart = parseLocalDate(cycleStartDate);
    const cycleLength = diffCalendarDays(cycleStart, nextStart);
    const ovulationCycleDay = diffCalendarDays(cycleStart, ovulation) + 1;
    const lutealLength = calcLutealPhase(cycleLength, ovulationCycleDay);
    if (
      lutealLength < MIN_OBSERVED_LUTEAL_DAYS ||
      lutealLength > MAX_OBSERVED_LUTEAL_DAYS
    ) {
      continue;
    }
    lutealLengths.push(lutealLength);
  }

  if (lutealLengths.length < MIN_OBSERVED_LUTEAL_SAMPLES) {
    return null;
  }

  const average =
    lutealLengths.reduce((sum, value) => sum + value, 0) / lutealLengths.length;
  return Math.round(average);
}

/**
 * App analog of web's services.ProjectCycleStart (cycle_baseline.go:165-178).
 * Rolls the logged anchor forward by whole cycle lengths so that
 * `result <= today < result + cycleLength`. When today is on/before the anchor
 * the anchor is returned unchanged, so the regular (non-stale) path degenerates
 * to the original anchor and predictions are unaffected.
 */
export function projectCycleStartForward(
  cycleAnchor: Date,
  cycleLength: number,
  today: Date,
): Date {
  if (cycleLength <= 0) {
    return cycleAnchor;
  }
  const elapsedDays = diffCalendarDays(cycleAnchor, today);
  if (elapsedDays <= 0) {
    return cycleAnchor;
  }
  const cyclesElapsed = Math.floor(elapsedDays / cycleLength);
  return addDays(cycleAnchor, cyclesElapsed * cycleLength);
}

/**
 * App analog of web's services.ShiftCycleStartToFutureOvulation
 * (cycle_baseline.go:142-149). Rolls a projected cycle start forward by whole
 * cycle lengths so the cycle's ovulation lands on/after `today`. Only rolls when
 * the given ovulation is strictly before today; otherwise the start is returned
 * unchanged (web's `!ovulationDate.Before(today)` guard). Calendar-day based, so
 * it is DST-immune like the rest of the prediction math. Exported for the
 * projection reference test (cycle-projection-reference.test.ts), which replays
 * this primitive against the shared golden vectors exactly as ovumcy-web's
 * TestCycleProjection_GoldenVectors does.
 */
export function shiftCycleStartToFutureOvulation(
  cycleStart: Date,
  ovulationDate: Date,
  cycleLength: number,
  today: Date,
): Date {
  if (cycleLength <= 0 || ovulationDate >= today) {
    return cycleStart;
  }
  const lagDays = diffCalendarDays(ovulationDate, today);
  const shiftCycles = Math.floor(lagDays / cycleLength) + 1;
  return addDays(cycleStart, shiftCycles * cycleLength);
}

/**
 * Resolves the dashboard "upcoming ovulation" date for the current projected
 * cycle, mirroring the ovulation forward-roll inside web
 * DashboardUpcomingPredictions (dashboard_cycle.go:215-219). `rolledWindow` is
 * the window for the forward-projected (cycle-start-rolled) anchor; if its
 * ovulation has already passed `today`, roll the anchor forward via
 * shiftCycleStartToFutureOvulation and recompute the window so the returned date
 * is the NEXT ovulation on/after today. Returns the (possibly rolled) ovulation
 * date, or null when the window is not calculable. Does not touch the logged
 * anchor or any history-bounded consumer — this is a display-only value.
 */
function rollOvulationToFutureWindow(
  rolledStart: Date,
  rolledWindow: PredictedCycleWindow,
  cycleLength: number,
  lutealPhase: number,
  today: Date,
): LocalDateISO | null {
  if (!rolledWindow.calculable || !rolledWindow.ovulationDate) {
    return null;
  }
  const rolledOvulation = parseLocalDate(rolledWindow.ovulationDate);
  if (!rolledOvulation || rolledOvulation >= today) {
    return rolledWindow.ovulationDate;
  }
  const shiftedStart = shiftCycleStartToFutureOvulation(
    rolledStart,
    rolledOvulation,
    cycleLength,
    today,
  );
  const shiftedWindow = predictCycleWindow(
    formatLocalDate(shiftedStart),
    cycleLength,
    lutealPhase,
  );
  return shiftedWindow.ovulationDate ?? rolledWindow.ovulationDate;
}

/**
 * App analog of web's services.DashboardCycleDataLooksStale
 * (dashboard_cycle.go:75-81): the raw cycle day measured from the ORIGINAL
 * logged anchor exceeds the reference length. A soft signal that the logged
 * period is overdue ("log your period"), not a reason to blank predictions.
 */
function dashboardCycleDataLooksStale(
  rawCycleDay: number,
  referenceLength: number,
): boolean {
  if (rawCycleDay <= 0 || referenceLength <= 0) {
    return false;
  }
  return rawCycleDay > referenceLength;
}

/**
 * App analog of web's services.DashboardCycleDayLooksLong
 * (dashboard_cycle.go:68-73): the raw cycle day from the ORIGINAL anchor
 * exceeds reference length + 7. Like web, this is computed from the raw day, so
 * it always implies `isPredictionStale` (ref < ref+7). It is the overdue gate:
 * `buildCurrentCycleProjection` withholds every projected date when it holds.
 */
function dashboardCycleDayLooksLong(
  rawCycleDay: number,
  referenceLength: number,
): boolean {
  if (rawCycleDay <= 0 || referenceLength <= 0) {
    return false;
  }
  return rawCycleDay > referenceLength + 7;
}

/**
 * The cycle day a display surface (stats, partner share) shows. In the stale
 * band it is the raw day counted from the logged anchor (as the dashboard hero's
 * "~N"), never the rolled day 1-7 of a cycle the owner has not started;
 * otherwise it is the projection's `currentCycleDay`. The published
 * `currentCycleDay` itself is unchanged.
 */
export function resolveDisplayCycleDay(
  projection: Pick<
    StatsCycleProjection,
    "currentCycleDay" | "isPredictionStale" | "rawCycleDay"
  >,
): number | null {
  if (projection.isPredictionStale && typeof projection.rawCycleDay === "number") {
    return projection.rawCycleDay;
  }
  return projection.currentCycleDay;
}

/**
 * App analog of web's dashboardCycleOverdueLength (dashboard_cycle.go): the
 * shorter of the projection length and the average-first reference length
 * (web DashboardCycleReferenceLength). The average and median come from the
 * same recent lengths. The observed average is trusted from the same
 * completed-cycle count as the projection (resolvePredictionCycleLength);
 * below it the owner's configured length stands in, so one short cycle cannot
 * open the gate before the projected period. Both candidates are positive
 * here, so web's zero-never-wins guard reduces to a plain minimum.
 */
export function resolveOverdueCycleLength(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
  predictionCycleLength: number,
): number {
  const referenceLength =
    history.completedCycleCount >= PREDICTION_OBSERVED_LENGTH_MIN_CYCLES &&
    history.averageCycleLength > 0
      ? Math.floor(history.averageCycleLength + 0.5)
      : profile.cycleLength;
  return Math.min(predictionCycleLength, referenceLength);
}

function resolveNextPeriodWindow(
  cycleAnchor: Date,
  history: StatsCycleHistorySummary,
  profile: ProfileRecord,
  predictionCycleLength: number,
): { endDate: string; startDate: string } | null {
  if (profile.irregularCycle && !history.hasReliableTrend) {
    return null;
  }

  if (
    profile.irregularCycle &&
    history.hasReliableTrend &&
    history.recentCycleLengths.length > 0
  ) {
    const minLen = Math.max(Math.min(...history.recentCycleLengths), 1);
    const maxLen = Math.max(Math.max(...history.recentCycleLengths), minLen);
    return {
      startDate: formatLocalDate(addDays(cycleAnchor, Math.max(minLen, 1))),
      endDate: formatLocalDate(addDays(cycleAnchor, maxLen)),
    };
  }

  const spanDays = resolvePredictionSpanDays(history);
  if (spanDays === null) {
    return null;
  }

  return {
    startDate: formatLocalDate(
      addDays(cycleAnchor, Math.max(predictionCycleLength - spanDays, 1)),
    ),
    endDate: formatLocalDate(
      addDays(cycleAnchor, predictionCycleLength + spanDays),
    ),
  };
}

export const DATA_DRIVEN_PREDICTION_SPAN_MAX_DAYS = 5;

function resolvePredictionSpanDays(
  history: StatsCycleHistorySummary,
): number | null {
  if (history.completedCycleCount < STATS_RELIABLE_TREND_CYCLES) {
    return null;
  }
  const stdDev = computeCycleLengthStdDev(history.recentCycleLengths);
  if (!Number.isFinite(stdDev) || stdDev <= 0) {
    return null;
  }
  return Math.min(
    Math.max(Math.round(stdDev), 1),
    DATA_DRIVEN_PREDICTION_SPAN_MAX_DAYS,
  );
}

export function hasDataDrivenPredictionSpan(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
): boolean {
  if (profile.unpredictableCycle || profile.irregularCycle) {
    return false;
  }
  return resolvePredictionSpanDays(history) !== null;
}

// Sample standard deviation (n-1 denominator), mirroring web stddevInts
// (cycles.go:576-588). Observed cycle lengths are a small sample (at most the
// recent prediction window) of the owner's ongoing cycle process; the
// population formula (n) systematically understates variability at small n.
// With fewer than two values the spread is undefined, so 0 is returned.
function computeCycleLengthStdDev(values: readonly number[]): number {
  if (values.length < 2) {
    return 0;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    (values.length - 1);
  return Math.sqrt(variance);
}

export function shouldShowIrregularityNotice(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
): boolean {
  return (
    !profile.unpredictableCycle &&
    !profile.irregularCycle &&
    history.completedCycleCount >= STATS_RELIABLE_TREND_CYCLES &&
    history.cycleLengthSpread > IRREGULAR_CYCLE_SPREAD_DAYS
  );
}

export function shouldShowIrregularModeRecommendation(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
): boolean {
  return shouldShowIrregularityNotice(profile, history);
}

export function shouldShowAgeVariabilityHint(profile: ProfileRecord): boolean {
  return profile.ageGroup === "age_45_plus";
}

// STATS_SHORT_CYCLE_NOTICE_THRESHOLD_DAYS mirrors the app's existing "less
// common" cycle-length boundary (the settings/onboarding info_cycle_short
// advisory fires below the same value, CYCLE_LENGTH_SHORT_WARNING_THRESHOLD in
// profile-settings-policy.ts), so the logged-cycle notice and the cycle-length
// setting stay consistent. Web parity: shortCycleNoticeThresholdDays.
export const STATS_SHORT_CYCLE_NOTICE_THRESHOLD_DAYS = 24;

// STATS_LONG_CYCLE_NOTICE_THRESHOLD_DAYS is deliberately high (above the
// clinical oligomenorrhea boundary of ~35 days) so the pattern-gated notice is
// conservative: a single missed log that merges two cycles into a 60-90 day
// span is common, so only a repeated genuinely-long pattern surfaces the note.
// Mirrors the >45 cycle-length setting boundary. Web parity:
// longCycleNoticeThresholdDays.
export const STATS_LONG_CYCLE_NOTICE_THRESHOLD_DAYS = 45;

// STATS_CYCLE_NOTICE_MIN_OCCURRENCES requires a repeated pattern before either
// notice shows, so a one-off short/long cycle (or a missed-log artifact) never
// surfaces the conservative wording. Web parity:
// shortCycleNoticeMinimumOccurrences.
export const STATS_CYCLE_NOTICE_MIN_OCCURRENCES = 3;

/**
 * App analog of web's shouldShowStatsShortCycleNotice
 * (stats_page_view_service.go): a soft "several recent cycles are short" notice
 * once at least STATS_CYCLE_NOTICE_MIN_OCCURRENCES completed cycles are below
 * STATS_SHORT_CYCLE_NOTICE_THRESHOLD_DAYS. Pattern-gated on purpose — a single
 * short or merged-log cycle must not trigger the note. The owner-only gate web
 * applies (IsOwnerUser) is implicit here: stats are an owner-device surface.
 */
export function shouldShowShortCycleNotice(
  history: StatsCycleHistorySummary,
): boolean {
  const short = history.completedCycles.filter(
    (cycle) =>
      cycle.cycleLength > 0 &&
      cycle.cycleLength < STATS_SHORT_CYCLE_NOTICE_THRESHOLD_DAYS,
  ).length;
  return short >= STATS_CYCLE_NOTICE_MIN_OCCURRENCES;
}

/**
 * App analog of web's shouldShowStatsLongCycleNotice: mirrors
 * shouldShowShortCycleNotice for the long end — a soft note once at least
 * STATS_CYCLE_NOTICE_MIN_OCCURRENCES completed cycles are longer than
 * STATS_LONG_CYCLE_NOTICE_THRESHOLD_DAYS. Pattern-gated so a one-off missed-log
 * merge (which the median prediction already absorbs) never triggers it.
 */
export function shouldShowLongCycleNotice(
  history: StatsCycleHistorySummary,
): boolean {
  const long = history.completedCycles.filter(
    (cycle) => cycle.cycleLength > STATS_LONG_CYCLE_NOTICE_THRESHOLD_DAYS,
  ).length;
  return long >= STATS_CYCLE_NOTICE_MIN_OCCURRENCES;
}

function buildCompletedCycleSummaries(
  profile: ProfileRecord,
  records: DayLogRecord[],
  now: Date,
  pregnancySpans: readonly PregnancySpan[],
): CompletedCycleSummary[] {
  const todayValue = formatLocalDate(atLocalDay(now));
  const starts = collectCycleStartDates(profile, records, todayValue);
  if (starts.length < 2) {
    return [];
  }

  const recordsByDate = new Map(records.map((record) => [record.date, record]));
  const cycles: CompletedCycleSummary[] = [];

  for (let index = 0; index + 1 < starts.length; index += 1) {
    const startDate = starts[index];
    const nextStartDate = starts[index + 1];
    if (!startDate || !nextStartDate) {
      continue;
    }
    const start = parseLocalDate(startDate);
    const nextStart = parseLocalDate(nextStartDate);

    // A cycle is completed only when its next start is strictly BEFORE today
    // (web CompletedCycleTrendLengths: `if !currentStart.Before(today) break`,
    // dashboard_cycle.go:336). A cycle whose next start lands exactly on today
    // is not yet completed.
    if (!start || !nextStart || nextStartDate >= todayValue) {
      continue;
    }

    const cycleLength = diffCalendarDays(start, nextStart);
    if (cycleLength <= 0) {
      continue;
    }
    // An interval holding pregnancy days is no cycle: the first period after
    // a birth would otherwise read the pregnancy as one ~290-day cycle. The
    // cycle ending exactly on the LMP stays (its next start is the span start).
    if (
      pregnancySpans.some(
        (span) => startDate <= span.end && nextStartDate > span.start,
      )
    ) {
      continue;
    }

    const loggedPeriodLength = countLoggedPeriodLength(recordsByDate, startDate);
    cycles.push({
      startDate,
      nextStartDate,
      cycleLength,
      periodLength:
        loggedPeriodLength > 0 ? loggedPeriodLength : profile.periodLength,
      observedPeriodLength: loggedPeriodLength > 0 ? loggedPeriodLength : null,
      factorKeys: collectFactorKeysForCycle(records, startDate, nextStartDate),
      comparisonKind: "variable",
    });
  }

  const baseline = resolveCycleComparisonBaseline(cycles);

  return cycles.map((cycle) => ({
    ...cycle,
    comparisonKind: classifyCycleComparison(cycle.cycleLength, baseline),
  }));
}

export function collectCycleStartDates(
  profile: ProfileRecord,
  records: DayLogRecord[],
  todayValue: string,
): string[] {
  return buildObservedPeriodClusters(profile, records, todayValue).flatMap((cluster) => {
    const start = resolveClusterBoundary(cluster, todayValue);
    return start ? [start] : [];
  });
}

// Whether a start on `date` would join a period that already has one of its own.
export function isInPeriodOfAnotherStart(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  date: string,
  todayValue: string,
): boolean {
  const starts = new Set(collectCycleStartDates(profile, [...records], todayValue));
  const joined = buildObservedPeriodClusters(
    profile,
    [...records, { ...createEmptyDayLogRecord(date), isPeriod: true }],
    todayValue,
  ).find((cluster) => cluster.days.some((day) => day.date === date));
  return joined?.days.some((day) => day.date !== date && starts.has(day.date)) === true;
}

// The added days whose cycle-start mark falls in a period where the stored days or
// the stored start already hold a start: that one stays (ovumcy-web
// dropCompetingImportedCycleStarts). Added marks never compete with each other.
export function collectMarksInTakenPeriods(
  profile: Pick<ProfileRecord, "lastPeriodStart">,
  storedRecords: readonly DayLogRecord[],
  addedRecords: readonly DayLogRecord[],
): Set<string> {
  const lastDate = "9999-12-31";
  const taken = new Set(
    storedRecords
      .filter((record) => record.isPeriod && record.cycleStart)
      .map((record) => record.date),
  );
  const storedStart = profile.lastPeriodStart;
  if (
    storedStart &&
    ![...storedRecords, ...addedRecords].some(
      (record) =>
        record.date === storedStart && savedRowWithdrawsStoredCycleStart(record, null),
    )
  ) {
    taken.add(storedStart);
  }
  const marked = new Set(
    addedRecords.filter((record) => record.cycleStart).map((record) => record.date),
  );
  const dropped = new Set<string>();
  for (const { days } of buildObservedPeriodClusters(
    profile,
    [...storedRecords, ...addedRecords],
    lastDate,
  )) {
    if (days.some((day) => taken.has(day.date))) {
      for (const { date } of days) {
        if (marked.has(date) && !taken.has(date)) {
          dropped.add(date);
        }
      }
    }
  }
  return dropped;
}

// Whether startDate opens a cycle without the running-period rule (web
// cycleStartIsSettled): a lone unflagged day dated today or yesterday opens a
// provisional cycle that is withdrawn the day after when no second day
// follows, so it is not settled. An explicit start mark or a two-day run is.
export function isCycleStartSettled(
  profile: ProfileRecord,
  records: DayLogRecord[],
  todayValue: string,
  startDate: string,
): boolean {
  return buildObservedPeriodClusters(profile, records, todayValue).some(
    (cluster) => resolveClusterBoundary(cluster, null) === startDate,
  );
}

function countLoggedPeriodLength(
  recordsByDate: Map<string, DayLogRecord>,
  startDate: string,
): number {
  const start = parseLocalDate(startDate);
  if (!start) {
    return 0;
  }

  let periodLength = 0;
  // Web buildCycles: the unbroken run of period days from the start, up to the
  // longest period length Settings accept. These are recorded days, so the
  // reserve a short cycle puts on the setting does not apply.
  for (let offset = 0; offset < MAX_PERIOD_LENGTH; offset += 1) {
    const currentDate = formatLocalDate(addDays(start, offset));
    if (recordsByDate.get(currentDate)?.isPeriod !== true) {
      break;
    }
    periodLength += 1;
  }

  return periodLength;
}

function collectFactorKeysForCycle(
  records: DayLogRecord[],
  startDate: string,
  nextStartDate: string,
): DayCycleFactorKey[] {
  const selected = new Set<DayCycleFactorKey>();

  for (const record of records) {
    if (record.date < startDate || record.date >= nextStartDate) {
      continue;
    }

    for (const key of record.cycleFactorKeys) {
      selected.add(key);
    }
  }

  return DAY_CYCLE_FACTOR_KEYS.filter((key) => selected.has(key));
}

function resolveCycleComparisonBaseline(cycles: CompletedCycleSummary[]): number {
  const lengths = cycles.map((cycle) => cycle.cycleLength);
  const median = medianInt(tailInts(lengths, STATS_CYCLE_PREDICTION_WINDOW));
  if (median > 0) {
    return median;
  }

  const average = averageInts(tailInts(lengths, STATS_CYCLE_PREDICTION_WINDOW));
  return average > 0 ? Math.round(average) : 0;
}

function classifyCycleComparison(
  cycleLength: number,
  baseline: number,
): StatsComparisonKind {
  if (baseline > 0 && cycleLength <= baseline - STATS_CYCLE_COMPARISON_DELTA) {
    return "shorter";
  }
  if (baseline > 0 && cycleLength >= baseline + STATS_CYCLE_COMPARISON_DELTA) {
    return "longer";
  }
  return "variable";
}

function buildFactorItems(
  counts: Map<DayCycleFactorKey, number>,
): StatsFactorContextItem[] {
  const items = DAY_CYCLE_FACTOR_KEYS.filter((key) => (counts.get(key) ?? 0) > 0).map(
    (key) => ({
      key,
      count: counts.get(key) ?? 0,
    }),
  );

  items.sort((left, right) => {
    if (left.count === right.count) {
      return (
        DAY_CYCLE_FACTOR_KEYS.indexOf(left.key) -
        DAY_CYCLE_FACTOR_KEYS.indexOf(right.key)
      );
    }
    return right.count - left.count;
  });

  return items.slice(0, STATS_FACTOR_CONTEXT_LIMIT);
}

function collectRecentFactorCounts(
  records: DayLogRecord[],
  now: Date,
): Map<DayCycleFactorKey, number> {
  const today = atLocalDay(now);
  const windowStart = addDays(today, -(STATS_FACTOR_CONTEXT_WINDOW_DAYS - 1));
  const counts = new Map<DayCycleFactorKey, number>();

  for (const record of records) {
    const localDay = parseLocalDate(record.date);
    if (!localDay || localDay < windowStart || localDay > today) {
      continue;
    }

    for (const key of record.cycleFactorKeys) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  return counts;
}

function buildPatternSummaries(
  cycles: CompletedCycleSummary[],
): StatsFactorPatternSummary[] {
  const buckets = new Map<StatsComparisonKind, Map<DayCycleFactorKey, number>>();
  const order: StatsComparisonKind[] = ["longer", "shorter", "variable"];

  for (const cycle of cycles) {
    if (cycle.factorKeys.length === 0) {
      continue;
    }

    const counts =
      buckets.get(cycle.comparisonKind) ?? new Map<DayCycleFactorKey, number>();
    for (const key of cycle.factorKeys) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    buckets.set(cycle.comparisonKind, counts);
  }

  const summaries: StatsFactorPatternSummary[] = [];
  for (const kind of order) {
    const counts = buckets.get(kind);
    if (!counts) {
      continue;
    }

    const items = buildFactorItems(counts).slice(0, STATS_FACTOR_PATTERN_ITEM_LIMIT);
    if (items.length === 0) {
      continue;
    }

    summaries.push({
      kind,
      items,
    });
  }

  return summaries;
}

function buildRecentCycleSummaries(
  cycles: CompletedCycleSummary[],
): StatsRecentCycleSummary[] {
  return [...cycles]
    .sort((left, right) => right.startDate.localeCompare(left.startDate))
    .slice(0, STATS_FACTOR_RECENT_CYCLE_LIMIT)
    .map((cycle) => ({
      startDate: cycle.startDate,
      endDate: buildInclusiveCycleEndDate(cycle.nextStartDate),
      cycleLength: cycle.cycleLength,
      comparisonKind: cycle.comparisonKind,
      factorKeys: [...cycle.factorKeys],
    }));
}

function buildInclusiveCycleEndDate(nextStartDate: string): string {
  const nextStart = parseLocalDate(nextStartDate);
  if (!nextStart) {
    return nextStartDate;
  }

  return formatLocalDate(addDays(nextStart, -1));
}

/**
 * App analog of web's predictedCycleLength (cycles.go:359-372): median-first
 * cycle-length selection. The median is robust to a single missed-log merge that
 * would drag the mean by ~10 days and push every downstream date late; the mean
 * is only a degenerate fallback, and 0 when neither statistic exists (the caller
 * then bootstraps from the configured cycle length). Shared by
 * resolvePredictionCycleLength and the projection reference test
 * (cycle-projection-reference.test.ts), so the median-vs-mean pin stays parallel
 * with ovumcy-web's TestCycleProjection_GoldenVectors.
 */
export function predictedCycleLength(median: number, average: number): number {
  if (median > 0) {
    return median;
  }
  if (average > 0) {
    return Math.round(average);
  }
  return 0;
}

function resolvePredictionCycleLength(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
): number {
  // Median-first matches the canonical algorithm: a single missed-log gap that
  // merges two cycles skews the mean but not the median. The mean is only a
  // degenerate fallback; profile.cycleLength bootstraps when no statistic exists.
  //
  // INTENTIONAL divergence from web predictedCycleLength (cycles.go:359-372):
  // web trusts the observed median from the FIRST completed cycle, but a median
  // of one element offers no merge protection — a single 48-day merged-log cycle
  // would drive a 48-day prediction. We require >=2 completed cycles before
  // trusting observed data and fall back to the owner's configured cycle length
  // until then (strictly safer than web for the single-merged-cycle case). Above
  // that gate the median-first choice itself is the shared predictedCycleLength.
  if (history.completedCycleCount >= PREDICTION_OBSERVED_LENGTH_MIN_CYCLES) {
    const observed = predictedCycleLength(
      history.medianCycleLength,
      history.averageCycleLength,
    );
    if (observed > 0) {
      return observed;
    }
  }
  return profile.cycleLength;
}

/**
 * App analog of web's predictedPeriodLength (cycles.go:375-381): rounds an
 * average period length to whole days and falls back to the default when the
 * average is non-positive. `Math.round(x)` equals web's `int(x + 0.5)` for the
 * non-negative averages this ever sees, so the two implementations agree on the
 * half-up boundary (e.g. 4.5 -> 5, 2.5 -> 3). Exported for the projected-period
 * unit tests that mirror ovumcy-web's own predictedPeriodLength cases.
 */
export function predictedPeriodLength(average: number): number {
  const length = Math.round(average);
  return length > 0 ? length : DEFAULT_PERIOD_LENGTH;
}

/**
 * App analog of web's owner-surface projected period length:
 * predictedPeriodLength(stats.AveragePeriodLength). AveragePeriodLength is the
 * rolling mean of the last STATS_CYCLE_PREDICTION_WINDOW (6) observed cycles'
 * logged period lengths (web populateObservedCycleStats +
 * recentPositivePeriodLengths, cycles.go:300-333), folded through
 * predictedPeriodLength at every consuming surface (resolveCyclePhase
 * cycles.go:424, dashboard_cycle_hero.go:54, calendar_days.go:103) and seeded by
 * the ApplyUserCycleBaseline bootstrap (cycle_baseline.go:49-63).
 *
 * Semantics mirrored exactly:
 * - Bootstrap: with no completed cycle yet (web !hasObservedCycleLengths) the
 *   configured period length is the projected length. profile.periodLength is
 *   always clamped to [MIN_PERIOD_LENGTH, MAX_PERIOD_LENGTH] === web's valid
 *   IsValidOnboardingPeriodLength range, so it is exactly the value web's
 *   resolveUserCycleLengths would resolve to.
 * - Observed: once at least one completed cycle exists, average the last six
 *   observed cycles, each contributing its logged consecutive period-day count.
 *   Only positive lengths are averaged (web recentPositivePeriodLengths drops
 *   PeriodLength == 0), then rounded.
 * - The running cycle's period is only as long as it has been logged so far, so
 *   it joins the average once the configured period length has passed since its
 *   start (web runningPeriodHasEnded); a day logged without a period does not
 *   end it. Until then that cycle is dropped BEFORE the last six are taken.
 * - With no positive length left, the configured length stands in.
 *
 * collectCycleStartDates is the app's canonical port of web's ObservedCycleStarts
 * (the same source buildCycles consumes) and countLoggedPeriodLength counts the
 * same consecutive logged period days as web's buildCycles PeriodLength loop, so
 * the window and per-cycle lengths line up with web row-for-row.
 */
export function resolveProjectedPeriodLength(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
  records: DayLogRecord[],
  todayValue: string,
): number {
  if (history.completedCycleCount < 1) {
    return predictedPeriodLength(profile.periodLength);
  }

  const recordsByDate = new Map(records.map((record) => [record.date, record]));
  const starts = collectCycleStartDates(profile, records, todayValue);
  // A completed cycle means at least two starts.
  const runningStart = starts[starts.length - 1]!;
  const averagedStarts =
    diffLocalDays(runningStart, todayValue) >= profile.periodLength
      ? starts
      : starts.slice(0, -1);
  const periodLengths: number[] = [];
  for (const start of averagedStarts.slice(-STATS_CYCLE_PREDICTION_WINDOW)) {
    const length = countLoggedPeriodLength(recordsByDate, start);
    if (length > 0) {
      periodLengths.push(length);
    }
  }

  return predictedPeriodLength(
    periodLengths.length > 0 ? averageInts(periodLengths) : profile.periodLength,
  );
}

function resolveCurrentCycleAnchorDate(
  profile: ProfileRecord,
  records: DayLogRecord[],
  todayValue: string,
): string | null {
  return resolveLatestCycleStartAnchorBeforeOrOn(profile, records, todayValue);
}

export function resolveLatestCycleStartAnchorBeforeOrOn(
  profile: ProfileRecord,
  records: DayLogRecord[],
  dayValue: string,
): string | null {
  const starts = collectCycleStartDates(profile, records, dayValue).filter(
    (value) => value <= dayValue,
  );
  return starts.length > 0 ? (starts[starts.length - 1] ?? null) : null;
}

/**
 * Mirrors web's resolveCyclePhase (cycles.go:419-446), called with
 * includeProjectedPeriod=true as web's owner-surface DetectCurrentPhase does
 * (cycle_baseline.go:120-125): a logged period OR a day still inside the
 * projected period window -> menstrual; the ovulation day itself ->
 * ovulation; inside the fertility window but not the ovulation day ->
 * fertile; before ovulation -> follicular; otherwise -> luteal.
 * currentCycleDay / ovulationDate / fertilityStartDate all come from the SAME
 * (possibly forward-rolled) window the caller already computed via
 * predictCycleWindow — this function does no prediction math of its own.
 * fertilityEndDate only matters in the irregular range mode, whose widened
 * window runs past the ovulation day: those days read "unknown" (web
 * ovulationTimingUndetermined), checked before the projected period as web does.
 * periodLength is the caller's resolveProjectedPeriodLength result — web parity
 * for predictedPeriodLength(stats.AveragePeriodLength): the rolling average of
 * the last six observed period lengths, or the configured one where that
 * function falls back to it.
 */
function detectCurrentPhase(
  records: DayLogRecord[],
  todayValue: string,
  today: Date,
  currentCycleDay: number,
  periodLength: number,
  fertilityStartDate: Date | null,
  fertilityEndDate: Date | null,
  ovulationDate: Date,
): StatsCycleProjection["currentPhase"] {
  if (isPeriodLoggedOnDate(records, todayValue)) {
    return "menstrual";
  }
  if (fertilityEndDate && today > ovulationDate && today <= fertilityEndDate) {
    return "unknown";
  }
  if (currentCycleDay >= 1 && currentCycleDay <= periodLength) {
    return "menstrual";
  }

  if (sameLocalDay(today, ovulationDate)) {
    return "ovulation";
  }
  if (fertilityStartDate && today >= fertilityStartDate && today < ovulationDate) {
    return "fertile";
  }
  if (today < ovulationDate) {
    return "follicular";
  }
  return "luteal";
}

/**
 * Web dashboardIrregularPredictionRangeEnabled: an irregular account with
 * FERTILITY_MINIMUM_CYCLES completed cycles reads its next period and ovulation
 * as a range over the recent shortest-to-longest cycle, and its fertile window
 * widens with it (predictFertileWindow). null outside that mode.
 */
export function resolveIrregularFertilityRange(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
): IrregularFertilityRange | null {
  if (
    !profile.irregularCycle ||
    history.completedCycleCount < FERTILITY_MINIMUM_CYCLES ||
    history.minCycleLength <= 0 ||
    history.maxCycleLength < history.minCycleLength
  ) {
    return null;
  }
  return { maxCycleLength: history.maxCycleLength, minCycleLength: history.minCycleLength };
}

function parseFertileWindowDates(
  window: PredictedCycleWindow,
): { fertilityEnd: Date | null; fertilityStart: Date | null } | null {
  if (!window.fertilityStart || !window.fertilityEnd) {
    return null;
  }
  return {
    fertilityEnd: parseLocalDate(window.fertilityEnd),
    fertilityStart: parseLocalDate(window.fertilityStart),
  };
}

function isPeriodLoggedOnDate(records: DayLogRecord[], date: string): boolean {
  return records.some((record) => record.date === date && record.isPeriod);
}

function shouldBuildFactorContext(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
): boolean {
  return (
    !profile.unpredictableCycle &&
    history.hasInsights &&
    isVariablePattern(profile, history)
  );
}

function isVariablePattern(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
): boolean {
  return (
    profile.irregularCycle ||
    (history.completedCycleCount >= STATS_RELIABLE_TREND_CYCLES &&
      history.cycleLengthSpread > IRREGULAR_CYCLE_SPREAD_DAYS)
  );
}

function statsInsightProgress(completedCycleCount: number): number {
  if (completedCycleCount <= 0) {
    return 0;
  }

  return Math.min(
    Math.floor((completedCycleCount * 100) / STATS_MINIMUM_INSIGHTS_CYCLES),
    100,
  );
}

// tailInts / averageInts / medianInt mirror the identically named web helpers
// (cycles.go:510-576). Exported so the projection reference test can select the
// recent-window prediction length exactly as ovumcy-web's
// TestCycleProjection_GoldenVectors does (predictedCycleLength(medianInt(recent),
// averageInts(recent))); they remain in use internally for the history summary.
export function tailInts(values: number[], limit: number): number[] {
  if (values.length <= limit) {
    return values;
  }
  return values.slice(values.length - limit);
}

export function averageInts(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  const total = values.reduce((sum, value) => sum + value, 0);
  return total / values.length;
}

export function medianInt(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0;
  }

  const left = sorted[middle - 1];
  const right = sorted[middle];
  if (left === undefined || right === undefined) {
    return 0;
  }

  return Math.round((left + right) / 2);
}


function sameLocalDay(left: Date, right: Date): boolean {
  return formatLocalDate(left) === formatLocalDate(right);
}

// The date of the latest positive pregnancy test while it is still the most
// recent signal, null otherwise. "A later cycle start" is a boundary of the
// same clusters collectCycleStartDates reads (resolveClusterBoundary), minus
// the running-period rule: a lone unflagged day dated today or yesterday never
// lifts the pause (it would return the next day when no second day follows).
// Without that rule a cluster's boundary is never earlier than the one the
// anchor reads, so a lifted pause always leaves the anchor after the positive
// test. A start on the positive test's own day does not lift it: the positive
// result wins ties. Follows ovumcy-web ResolvePregnancyPause.
export function resolvePregnancyPause(
  profile: Pick<ProfileRecord, "lastPeriodStart">,
  records: readonly DayLogRecord[],
  todayValue: string,
): string | null {
  let latestPositive: string | null = null;
  for (const record of records) {
    if (record.pregnancyTest === "positive") {
      if (!latestPositive || record.date > latestPositive) {
        latestPositive = record.date;
      }
    }
  }

  if (!latestPositive) {
    return null;
  }

  let latestBoundary: string | null = null;
  for (const cluster of buildObservedPeriodClusters(profile, records, todayValue)) {
    const start = resolveClusterBoundary(cluster, null);
    if (start && (!latestBoundary || start > latestBoundary)) {
      latestBoundary = start;
    }
  }
  if (latestBoundary && latestBoundary > latestPositive) {
    return null;
  }

  return latestPositive;
}

// The one reading of where a cluster opens a cycle (ovumcy-web
// periodCluster.boundary): the earliest explicit non-spotting mark, else the
// earliest non-spotting day followed by a consecutive non-spotting day, else —
// only when todayValue is given — the earliest non-spotting day dated today or
// yesterday. Spotting never opens a cycle, even when marked; an uncertain mark
// is not explicit; a cluster matching none of these opens no cycle.
function resolveClusterBoundary(
  cluster: ObservedPeriodCluster,
  todayValue: string | null,
): string | null {
  const explicitDay = cluster.days.find((day) => day.explicit && !day.spotting);
  if (explicitDay) {
    return explicitDay.date;
  }

  const today = todayValue === null ? null : parseLocalDate(todayValue);
  for (const [index, day] of cluster.days.entries()) {
    if (day.spotting) {
      continue;
    }
    const next = cluster.days[index + 1];
    if (next && !next.spotting && diffCalendarDays(day.value, next.value) === 1) {
      return day.date;
    }
    if (today) {
      const sinceDay = diffCalendarDays(day.value, today);
      if (sinceDay === 0 || sinceDay === 1) {
        return day.date;
      }
    }
  }

  return null;
}

type ObservedPeriodCluster = {
  days: PeriodClusterDay[];
};

// One calendar day of a cluster: spotting only when every entry for the day is
// spotting, explicit only when a non-uncertain cycle-start mark sits on it.
type PeriodClusterDay = {
  date: string;
  explicit: boolean;
  spotting: boolean;
  value: Date;
};

export function isSpottingRecord(record: DayLogRecord): boolean {
  return (
    record.flow === "spotting" ||
    (record.flow === "none" && record.symptomIDs.includes("spotting"))
  );
}

// Where profile.lastPeriodStart points once it no longer stands: the latest
// cycle boundary among rows dated on or before today, read by the same cluster
// function as every projection and the pregnancy pause, the stored start itself
// left out; null when no row opens a cycle.
export function repointStoredCycleStart(
  profile: ProfileRecord,
  records: DayLogRecord[],
  todayValue: string,
): string | null {
  return resolveLatestCycleStartAnchorBeforeOrOn(
    { ...profile, lastPeriodStart: null },
    records,
    todayValue,
  );
}

// Whether saving `next` over `previous` (null: no row on that date) on the
// stored-start date takes the stored start away (ovumcy-web
// withdrawOnboardingStartOn): spotting or an uncertain cycle-start mark always
// does; a non-period save does only when it un-ticks a period row. A BBT, note
// or symptom save on a date with no row keeps the start.
export function savedRowWithdrawsStoredCycleStart(
  next: DayLogRecord,
  previous: DayLogRecord | null,
): boolean {
  if (rowAlwaysWithdrawsStoredCycleStart(next)) {
    return true;
  }
  return !next.isPeriod && previous !== null && previous.isPeriod;
}

// The withdrawal rule rows were read under before the write path repointed the
// stored start: any non-period, spotting or uncertain-marked row on its date.
// Used only to migrate data written under that rule (launch, import, restore).
export function legacyRowsWithdrawStoredCycleStart(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
): boolean {
  const storedStart = profile.lastPeriodStart;
  return (
    storedStart !== null &&
    records.some(
      (record) =>
        record.date === storedStart &&
        (!record.isPeriod || rowAlwaysWithdrawsStoredCycleStart(record)),
    )
  );
}

function rowAlwaysWithdrawsStoredCycleStart(record: DayLogRecord): boolean {
  return isSpottingRecord(record) || (record.cycleStart && record.isUncertain);
}

// Period days up to today grouped into bleeding episodes: fewer than five clear
// days between two of them keep one cluster. The stored start joins as an
// explicit non-spotting day (ovumcy-web onboarding start), trusted as stored:
// every write that would withdraw it (a spotting or uncertain-marked row on its
// date, an un-ticked period row, a cleared day, an imported row) repoints it
// instead.
function buildObservedPeriodClusters(
  profile: Pick<ProfileRecord, "lastPeriodStart">,
  records: readonly DayLogRecord[],
  todayValue: string,
): ObservedPeriodCluster[] {
  const periodDays: PeriodClusterDay[] = [];
  const pushDay = (date: string, explicit: boolean, spotting: boolean) => {
    const value = parseLocalDate(date);
    if (value) {
      periodDays.push({ date, explicit, spotting, value });
    }
  };
  for (const record of records) {
    if (record.isPeriod && record.date <= todayValue) {
      pushDay(
        record.date,
        record.cycleStart && !record.isUncertain,
        isSpottingRecord(record),
      );
    }
  }

  const storedStart = profile.lastPeriodStart;
  if (storedStart && storedStart <= todayValue) {
    pushDay(storedStart, true, false);
  }

  periodDays.sort((left, right) => left.date.localeCompare(right.date));
  const clusters: ObservedPeriodCluster[] = [];

  for (const entry of periodDays) {
    const currentCluster = clusters[clusters.length - 1];
    const last = currentCluster?.days[currentCluster.days.length - 1];
    if (!currentCluster || !last || diffCalendarDays(last.value, entry.value) - 1 >= 5) {
      clusters.push({ days: [{ ...entry }] });
      continue;
    }

    if (last.date === entry.date) {
      last.spotting = last.spotting && entry.spotting;
      last.explicit = last.explicit || entry.explicit;
      continue;
    }
    currentCluster.days.push({ ...entry });
  }

  return clusters;
}
