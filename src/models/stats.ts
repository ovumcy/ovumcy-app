import type { DayCycleFactorKey } from "./day-log";
import type { LocalDateISO } from "./profile";
import type { SymptomID } from "./symptom";

// Web's statsMinimumInsightsCycles (= fertilityMinimumCycles): insights and the
// personal cycle range. The projection trusts observed lengths earlier, at
// PREDICTION_OBSERVED_LENGTH_MIN_CYCLES, pinned by the shared golden vectors.
export const STATS_MINIMUM_INSIGHTS_CYCLES = 3;
export const PREDICTION_OBSERVED_LENGTH_MIN_CYCLES = 2;
// Web's fertilityMinimumCycles: completed cycles every account needs before the
// fertility half of the projection (ovulation date, fertile window) is shown,
// the same number for regular and irregular mode.
export const FERTILITY_MINIMUM_CYCLES = 3;
export const STATS_MINIMUM_PHASE_INSIGHTS_CYCLES = 3;
export const STATS_RELIABLE_TREND_CYCLES = 3;
export const STATS_CYCLE_PREDICTION_WINDOW = 6;
export const STATS_FACTOR_CONTEXT_WINDOW_DAYS = 90;
export const STATS_FACTOR_CONTEXT_LIMIT = 3;
export const STATS_FACTOR_PATTERN_ITEM_LIMIT = 2;
export const STATS_FACTOR_RECENT_CYCLE_LIMIT = 3;
export const STATS_CYCLE_COMPARISON_DELTA = 2;
export const IRREGULAR_CYCLE_SPREAD_DAYS = 7;
export const STATS_TREND_POINT_LIMIT = 6;
export const STATS_SYMPTOM_FREQUENCY_LIMIT = 6;
export const STATS_LAST_CYCLE_SYMPTOMS_LIMIT = 3;
export const STATS_SYMPTOM_PATTERN_LIMIT = 2;
export const STATS_PHASE_SYMPTOM_LIMIT = 3;
export const STATS_BBT_POINT_LIMIT = 12;
export const MIN_CURRENT_CYCLE_BBT_POINTS = 5;

export type StatsPhase =
  | "unknown"
  | "menstrual"
  | "follicular"
  | "fertile"
  | "ovulation"
  | "luteal";

export type StatsComparisonKind = "shorter" | "longer" | "variable";
export type StatsReliabilityKind = "early" | "building" | "stable" | "variable";

export type CompletedCycleSummary = {
  startDate: LocalDateISO;
  nextStartDate: LocalDateISO;
  cycleLength: number;
  periodLength: number;
  observedPeriodLength: number | null;
  factorKeys: DayCycleFactorKey[];
  comparisonKind: StatsComparisonKind;
};

export type StatsFactorContextItem = {
  key: DayCycleFactorKey;
  count: number;
};

export type StatsFactorPatternSummary = {
  kind: StatsComparisonKind;
  items: StatsFactorContextItem[];
};

export type StatsRecentCycleSummary = {
  startDate: LocalDateISO;
  endDate: LocalDateISO;
  cycleLength: number;
  comparisonKind: StatsComparisonKind;
  factorKeys: DayCycleFactorKey[];
};

export type StatsReliabilityState = {
  sampleCount: number;
  usesRecentWindow: boolean;
  kind: StatsReliabilityKind;
  hintKind: "default" | "variable";
};

export type StatsCycleHistorySummary = {
  completedCycles: CompletedCycleSummary[];
  completedCycleCount: number;
  insightProgress: number;
  hasInsights: boolean;
  hasReliableTrend: boolean;
  recentCycleLengths: number[];
  averageCycleLength: number;
  medianCycleLength: number;
  minCycleLength: number;
  maxCycleLength: number;
  cycleLengthSpread: number;
  lastCycleLength: number;
  lastPeriodLength: number;
};

export type StatsFactorContext = {
  recentFactors: StatsFactorContextItem[];
  patternSummaries: StatsFactorPatternSummary[];
  recentCycles: StatsRecentCycleSummary[];
  hintFactorKeys: DayCycleFactorKey[];
};

export type StatsCycleProjection = {
  cycleAnchorDate: LocalDateISO | null;
  currentCycleDay: number | null;
  currentPhase: StatsPhase;
  isPredictionStale: boolean;
  // Mirrors web DashboardCycleDayLooksLong: the raw cycle day from the original
  // anchor exceeds the reference length + 7 (web DashboardCycleOverdue). When
  // true the producer withholds every projected date (next period and its
  // window, current and upcoming ovulation) and the projected phase. Optional so
  // existing projection literals (e.g. frozen test fixtures) stay valid; the
  // producer always sets it.
  cycleDayLooksLong?: boolean;
  // The cycle day counted from the logged anchor, never rolled forward (web
  // stats.CurrentCycleDay). The stale dashboard hero shows it as "~N". Optional
  // for the same reason as cycleDayLooksLong; null without a usable anchor.
  rawCycleDay?: number | null;
  isPregnancyPaused: boolean;
  pregnancyTestDate: LocalDateISO | null;
  lutealPhase: number;
  nextPeriodDate: LocalDateISO | null;
  nextPeriodWindowStartDate: LocalDateISO | null;
  nextPeriodWindowEndDate: LocalDateISO | null;
  // The CURRENT projected cycle's ovulation date (from the forward-projected
  // start). May be in the past when the owner is mid/late luteal. Feeds the
  // dashboard phase ring and the history-bounded calendar/PDF ovulation markers —
  // the web parity of stats.OvulationDate.
  ovulationDate: LocalDateISO | null;
  // Web DashboardUpcomingPredictions().OvulationDate parity: the same ovulation
  // rolled forward by whole cycles (ShiftCycleStartToFutureOvulation) until it is
  // on/after `today`, so a dashboard "upcoming ovulation" surface never shows a
  // past date. Distinct from `ovulationDate` above (which stays the current-cycle
  // date), exactly as web keeps the dashboard upcoming prediction separate from
  // the baseline stats.OvulationDate. null in prediction-disabled states
  // (pregnancy pause, facts-only/unpredictable). Optional so existing projection
  // literals stay valid; the producer sets it on every predictable path.
  upcomingOvulationDate?: LocalDateISO | null;
  // Web DisplayOvulationExact parity (dashboard_cycle.go): false when the luteal
  // phase had to be clamped on a short supported cycle, so the concrete ovulation
  // date is only approximate and the surface appends an "(approximate)" qualifier.
  // Optional so existing projection literals stay valid.
  upcomingOvulationExact?: boolean;
  // Web dashboardNeedsOvulationData parity (dashboard_cycle.go:307-309): an
  // irregular cycle with fewer than STATS_RELIABLE_TREND_CYCLES completed cycles
  // is too sparse to trust an ovulation date, so the concrete date is hidden and
  // the surface shows a "needs more cycles" note instead. When true,
  // upcomingOvulationDate is null.
  upcomingOvulationNeedsMoreCycles?: boolean;
  // Web DashboardOvulationRange parity (dashboard_cycle.go:169-182): once the
  // irregular range is enabled (>=3 completed cycles with a min/max spread), the
  // upcoming ovulation is shown as a range — the next-period range shifted back
  // by the luteal phase — and upcomingOvulationDate is null. Both null in every
  // other state.
  upcomingOvulationWindowStartDate?: LocalDateISO | null;
  upcomingOvulationWindowEndDate?: LocalDateISO | null;
  // Web dashboardIrregularPredictionRangeEnabled: the recent shortest and
  // longest cycle every surface widens the current fertile window over
  // (predictFertileWindow). null or absent outside that mode and under the
  // fertility gate.
  irregularFertilityRange?: { maxCycleLength: number; minCycleLength: number } | null;
  predictionCycleLength: number;
  // Web parity: predictedPeriodLength(stats.AveragePeriodLength) — the rolling
  // average of the last six observed period lengths (INCLUDING the current
  // in-progress cycle), with the configured value only as a bootstrap fallback.
  // The projected-period-as-menstrual boundary (cycles.go resolveCyclePhase), the
  // calendar predicted-period painting (calendar_days.go), and the dashboard hero
  // menstrual phase card (dashboard_cycle_hero.go) all read this single value.
  // Optional so existing projection literals stay valid; the producer always sets it.
  projectedPeriodLength?: number;
  // Web FertilityProjectionSuppressed: the fertility half of the projection (the
  // ovulation date, the fertile window and the phases that name them) is
  // withheld. It ORs the whole-projection signals (pause, unpredictable mode,
  // the overdue gate, an irregular cycle awaiting history) with the
  // completed-cycle floor, the stale band and bleeding outside the cycle start.
  // The next-period estimate keeps its own path. Required, never optional: a
  // literal that omits it must not read as an open gate.
  fertilitySuppressed: boolean;
  // Which floor tier withheld it: no completed cycle, or fewer than
  // FERTILITY_MINIMUM_CYCLES (regular mode only; irregular mode withholds both
  // halves under `awaitingIrregularHistory` instead). null otherwise.
  fertilityAwaiting: FertilityAwaitingTier | null;
  // Web DashboardAwaitingIrregularHistory: irregular mode with fewer than
  // FERTILITY_MINIMUM_CYCLES completed cycles. The projection then names no
  // date at all, next period included.
  awaitingIrregularHistory: boolean;
};

export type FertilityAwaitingTier = "first_cycle" | "more_cycles";

export type StatsTrendPoint = {
  key: LocalDateISO;
  label: string;
  value: number;
};

export type StatsSymptomFrequencyItem = {
  id: SymptomID;
  label: string;
  icon: string;
  count: number;
  frequencySummary: string;
};

export type StatsSymptomPattern = {
  id: SymptomID;
  label: string;
  icon: string;
  dayStart: number;
  dayEnd: number;
  occurrenceCount: number;
};

export type StatsPhaseMoodInsight = {
  phase: StatsPhase;
  hasData: boolean;
  averageMood: number;
  percentage: number;
  entryCount: number;
};

export type StatsPhaseSymptomInsightItem = {
  id: SymptomID;
  label: string;
  icon: string;
  percentage: number;
  count: number;
};

export type StatsPhaseSymptomInsight = {
  phase: StatsPhase;
  hasData: boolean;
  totalDays: number;
  items: StatsPhaseSymptomInsightItem[];
};

// Why the shift detector skips a stored reading (bbtDetectionExclusion).
export type BBTDetectionExclusion = "out_of_range" | "manual" | "disturbed";

export type StatsBBTPoint = {
  key: LocalDateISO;
  label: string;
  cycleDay: number;
  value: number;
  exclusion: BBTDetectionExclusion | null;
};

// History statements (web stats_history_statements.go): sentences about what
// was recorded, never a projection, so prediction suppression does not hide them.
export const STATS_STATEMENT_TREND_MAX_WINDOW = 6;
export const STATS_STATEMENT_RECURRENCE_MIN_HITS = 2;
export const STATS_STATEMENT_RECURRENCE_LIMIT = 3;

export type StatsCycleTrendDirection = "shorter" | "longer" | "steady";

export type StatsCycleLengthTrendStatement = {
  kind: "cycle_length_trend";
  direction: StatsCycleTrendDirection;
  days: number;
  windowSize: number;
};

export type StatsSymptomPhaseRecurrenceStatement = {
  kind: "symptom_phase_recurrence";
  id: SymptomID;
  label: string;
  icon: string;
  phase: StatsPhase;
  count: number;
  total: number;
};

export type StatsHistoryStatement =
  | StatsCycleLengthTrendStatement
  | StatsSymptomPhaseRecurrenceStatement;
