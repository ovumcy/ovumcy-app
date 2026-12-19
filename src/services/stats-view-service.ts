import { getDashboardCopy } from "../i18n/dashboard-copy";
import { getDayLogCopy } from "../i18n/day-log-copy";
import { getStatsCopy } from "../i18n/stats-copy";
import type { DayCycleFactorKey, DayLogRecord } from "../models/day-log";
import type { PregnancyRecord } from "../models/pregnancy";
import type { ProfileRecord } from "../models/profile";
import type { SymptomRecord } from "../models/symptom";
import {
  celsiusDeltaToUnit,
  celsiusToUnit,
  formatLocaleTemperature,
  roundTemperature,
} from "./temperature-policy";
import {
  MIN_CURRENT_CYCLE_BBT_POINTS,
  STATS_FACTOR_CONTEXT_WINDOW_DAYS,
  STATS_MINIMUM_PHASE_INSIGHTS_CYCLES,
  type StatsComparisonKind,
  type StatsBBTPoint,
  type StatsCycleProjection,
  type StatsHistoryStatement,
  type StatsPhase,
} from "../models/stats";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import {
  listCycleHistoryRecords,
  loadPregnancySpans,
} from "./cycle-history-records";
import type { PregnancySpan } from "./cycle-history-service";
import {
  buildCycleHistorySummary,
  buildCurrentCycleProjection,
  buildStatsFactorContext,
  buildStatsReliability,
  hasDataDrivenPredictionSpan,
  resolveDisplayCycleDay,
  shouldShowAgeVariabilityHint,
  shouldShowIrregularityNotice,
  shouldShowIrregularModeRecommendation,
  shouldShowLongCycleNotice,
  shouldShowShortCycleNotice,
} from "./cycle-history-service";
import { isAwaitingFirstCycleAfterBirth, readLatestBirthDate } from "./cycle-postpartum-gate";
import {
  buildPredictionExplanation,
  isPausedTestConcluded,
} from "./prediction-explanation-service";
import type { ManagedCloudPremiumFeatures } from "../sync/managed-cloud-api-client";
import {
  buildLastCycleSymptomFrequency,
  buildStatsBBTPreviousCycleValues,
  buildStatsBBTSeries,
  buildStatsPhaseMoodInsights,
  buildStatsPhaseSymptomInsights,
  buildStatsSymptomFrequency,
  buildStatsSymptomPatterns,
  buildStatsTrendPoints,
} from "./stats-insights-service";
import {
  completedCycleWithoutTemperatureShift,
  detectSustainedThermalShift,
  MAX_DETECTION_BBT_CELSIUS,
  MIN_DETECTION_BBT_CELSIUS,
} from "./observed-ovulation-service";
import { buildStatsAdvancedFertility } from "./stats-advanced-fertility-service";
import {
  buildStatsCompletedCycleList,
  type StatsCompletedCycleListRow,
} from "./stats-completed-cycle-list-service";
import { buildStatsCycleStack, type StatsCycleStackViewData } from "./stats-cycle-stack-service";
import { buildStatsExtendedReports } from "./stats-extended-reports-service";
import { buildStatsHistoryStatements } from "./stats-history-statements-service";
import { buildStatsPersonalForecasts } from "./stats-personal-forecasts-service";
import { buildStatsPremiumPhaseInsights } from "./stats-premium-phase-insights-service";
import { buildStatsSexActivityInsight } from "./stats-sex-activity-insights-service";
import {
  buildShortLutealHint,
  buildStatsPremiumInsights,
  type StatsShortLutealHint,
} from "./stats-premium-insights-service";
import {
  addDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";
import { localizeSymptomRecords } from "./symptom-presentation-service";
import { buildBBTMeasurementNotes } from "./bbt-measurement-details";
import {
  buildStatsCycleHistory,
  type StatsCycleHistory,
  type StatsCycleHistoryRow,
} from "./stats-cycle-history-service";

export type StatsTopCardViewData = {
  key: string;
  title: string;
  value: string;
  description?: string;
};

export type StatsEmptyActionKind = "open_logging";

export type StatsPremiumSectionViewData = {
  title: string;
  subtitle: string;
  items: {
    key: string;
    title: string;
    value: string;
    description: string;
    tone: "info" | "success" | "warning";
  }[];
};

export type StatsPremiumLockViewData = {
  eyebrowLabel: string;
  title: string;
  description: string;
  ctaLabel: string;
};

// A history row whose temperatures were recorded densely enough to answer and
// show no confirmed shift (completedCycleWithoutTemperatureShift), set only
// while BBT is tracked: a short tag plus the screen-reader sentence.
export type StatsNoShiftRowFields = {
  noShiftTag?: string;
  noShiftLabel?: string;
};

export type StatsCycleHistoryLineKey =
  | "length"
  | "shift"
  | "luteal"
  | "excluded"
  | "details";

export type StatsViewData = {
  title: string;
  description: string;
  hasInsights: boolean;
  // Web parity (stats.html data-stats-prediction-disclaimer): the same
  // persistent "estimates, not medical advice or contraception" disclaimer the
  // dashboard shows, reusing the shared `dashboard.prediction_disclaimer` copy.
  // Always present on this owner surface — including the empty state — so the
  // Medical-safety invariant holds regardless of whether insights are unlocked.
  predictionDisclaimer: string;
  predictionExplanation?: string;
  // Free tier: recorded completed cycles, no comparison wording. Historical
  // observations, so it is independent of prediction suppression.
  completedCycleList?: {
    title: string;
    subtitle: string;
    // Present when a shown row is tagged "no shift"; explains the tag once.
    noShiftNote?: string;
    rows: ({
      key: string;
      title: string;
      cycleLengthLabel: string;
      periodLengthLabel: string;
    } & StatsNoShiftRowFields)[];
  };
  // Free tier, owner only (web cycle history table): every completed cycle,
  // newest first. The shift verdict is an observation and stays under
  // suppression; the luteal line is an estimate and is dropped under it.
  cycleHistory?: {
    title: string;
    subtitle: string;
    caption: string;
    bbtNote?: string;
    rows: {
      key: string;
      title: string;
      lines: { key: StatsCycleHistoryLineKey; label: string; value: string }[];
    }[];
  };
  // Free tier: statements about recorded history (web "What your history
  // shows"). They read no projected date, so prediction suppression keeps them.
  historyStatements?: {
    title: string;
    subtitle: string;
    items: {
      key: string;
      icon?: string;
      title: string;
      detail?: string;
    }[];
  };
  // Owner only (web Insights cycle stack): the last completed cycles side by
  // side on one axis; needs two completed cycles. Recorded history, with the
  // inferred phase layer behind showHistoricalPhases and the suppression gates.
  cycleStack?: StatsCycleStackViewData;
  extendedReports?: {
    title: string;
    subtitle: string;
    summary: string;
    noShiftNote?: string;
    rows: ({
      key: string;
      title: string;
      cycleLengthLabel: string;
      periodLengthLabel: string;
      comparisonLabel: string;
    } & StatsNoShiftRowFields)[];
  };
  advancedInsights?: StatsPremiumSectionViewData;
  advancedFertility?: StatsPremiumSectionViewData;
  personalForecasts?: StatsPremiumSectionViewData;
  premiumLocks?: {
    advancedInsights?: StatsPremiumLockViewData;
    advancedFertility?: StatsPremiumLockViewData;
    extendedReports?: StatsPremiumLockViewData;
  };
  emptyState?: {
    title: string;
    body: string;
    lockedSections: string[];
    progressLabel: string;
    progressPercent: number;
    hint: string;
    action: {
      kind: StatsEmptyActionKind;
      label: string;
    };
  };
  notices: string[];
  // "N completed cycles" beside the title once insights exist.
  completedCyclesLabel?: string;
  trendChart?: {
    title: string;
    // Range, then the median: "Your cycles: 26 to 31 days · Median 28 d".
    subtitle: string;
    averageValue: string;
    medianValue: string;
    legendActualLabel: string;
    // The average line's caption carries its value: "Average · 28 d".
    legendAverageLabel: string;
    baselineLabel: string;
    // Drawn on the plot beside the average line: "Average 29.3 d".
    baselineChartLabel: string | null;
    baselineValue: number | null;
    points: {
      key: string;
      label: string;
      value: number;
    }[];
    valueSuffix: string;
    emptyLabel: string;
    // The chart's text alternative: the same points as a list.
    tableLabel: string;
  };
  symptomFrequency?: {
    title: string;
    emptyLabel: string;
    items: {
      id: string;
      icon: string;
      label: string;
      frequencySummary: string;
    }[];
  };
  lastCycleSymptoms?: {
    title: string;
    subtitle: string;
    emptyLabel: string;
    items: {
      id: string;
      icon: string;
      label: string;
      frequencySummary: string;
    }[];
  };
  symptomPatterns?: {
    title: string;
    subtitle: string;
    items: {
      id: string;
      icon: string;
      label: string;
      summary: string;
    }[];
  };
  phaseMoodInsights?: {
    title: string;
    subtitle: string;
    items: {
      key: StatsPhase;
      phase: string;
      icon: string;
      hasData: boolean;
      averageMood: string;
      percentage: number;
      countLabel: string;
      emptyLabel: string;
    }[];
  };
  phaseSymptomInsights?: {
    title: string;
    subtitle: string;
    items: {
      key: StatsPhase;
      phase: string;
      icon: string;
      hasData: boolean;
      totalDaysLabel: string;
      emptyLabel: string;
      symptoms: {
        id: string;
        icon: string;
        label: string;
        percentageLabel: string;
      }[];
    }[];
  };
  // Free tier (web WEB-599): logged sex days by cycle day over completed
  // cycles. Absent while the owner hides sex tracking; `insight` is null below
  // the minimum-data gate. Owner surface only.
  sexActivity?: {
    title: string;
    subtitle: string;
    emptyLabel: string;
    insight: {
      summaryLabel: string;
      cyclesLabel: string;
      note: string;
      buckets: {
        key: string;
        rangeLabel: string;
        percentage: number;
        totalLabel: string;
        splitLabel: string;
      }[];
    } | null;
  };
  // Below the chart's reading floor (web stats.bbt_need_readings): the card
  // explains the gap instead of drawing a line from one or two readings.
  bbtReadingsHint?: { title: string; message: string };
  bbtTrend?: {
    title: string;
    caption: string;
    // The readings-as-a-table disclosure under the chart.
    tableLabel: string;
    unitLabel: string;
    valueSuffix: string;
    points: {
      key: string;
      label: string;
      value: number;
      // The reading as the table prints it: locale decimals plus the unit,
      // bracketed when the shift detector leaves it out.
      displayValue: string;
      // Set for a reading the shift detector skips: drawn in brackets with
      // this reason (ovumcy-web WEB-578).
      excludedReason: string | null;
      // The previous completed cycle's reading on this point's cycle day, set
      // only while previousCycle is (ovumcy-web WEB-578 unit 6).
      previousValue: number | null;
      // How the reading was taken, noted while the owner records the details
      // (ovumcy-web WEB-578 unit 9): far from the usual time and/or a new
      // thermometer. Display only: never an input to detection.
      measurementNote: string | null;
    }[];
    // Explains the brackets, present only when a point is bracketed.
    excludedNote: string | null;
    // Free-tier baseline signals matching ovumcy-web's owner BBT chart: the
    // coverline (drawn only once a sustained shift is confirmed) and the
    // probable-ovulation caption. These are baseline local analytics, never
    // gated behind managed premium (see SECURITY.md).
    coverlineValue: number | null;
    coverlineLabel: string;
    probableOvulationLabel: string | null;
    // Which detector rule confirmed the drawn shift (ovumcy-web WEB-578);
    // present exactly when the coverline is.
    shiftRuleNote: string | null;
    // °F prints to the hundredth with trailing zeros trimmed (ovumcy-web
    // WEB-578 unit 6); Celsius keeps both decimals.
    trimTrailingZeros: boolean;
    // Locale for the decimal separator of the drawn values (display only).
    numberLocale: string;
    // Copy for the opt-in previous-cycle overlay, present only when the
    // previous cycle has enough readings landing on this chart's days.
    previousCycle: {
      toggleLabel: string;
      note: string;
      label: string;
    } | null;
  };
  topCards: StatsTopCardViewData[];
  factorContext?: {
    title: string;
    description: string;
    recentFactors: {
      key: DayCycleFactorKey;
      icon: string;
      label: string;
      count: number;
    }[];
    patternSummaries: {
      key: StatsComparisonKind;
      title: string;
      items: {
        key: DayCycleFactorKey;
        icon: string;
        label: string;
        count: number;
      }[];
    }[];
    recentCycles: {
      startDate: string;
      endDate: string;
      title: string;
      comparisonLabel: string;
      factors: {
        key: DayCycleFactorKey;
        icon: string;
        label: string;
      }[];
    }[];
    hint: string;
  };
};

export type LoadedStatsState = {
  profile: ProfileRecord;
  records: DayLogRecord[];
  symptomRecords: SymptomRecord[];
  viewData: StatsViewData;
};

export async function loadStatsScreenState(
  storage: LocalAppStorage,
  now: Date,
  locale = "en",
  premiumFeatures: ManagedCloudPremiumFeatures = {
    advancedFertility: false,
    advancedInsights: false,
    doctorPDF: false,
    extendedReports: false,
    partnerAccess: false,
    reminders: false,
  },
): Promise<LoadedStatsState> {
  // The pregnancy list is read on every load, evidence or not: an ended
  // pregnancy with no positive test in the loaded logs (LMP-dated, or a test
  // outside the window) still makes its interval no completed cycle.
  const [profile, records, symptomRecords, activePregnancy, activePostpartum, pregnancies] =
    await Promise.all([
      storage.readProfileRecord(),
      listCycleHistoryRecords(storage, now),
      storage.listSymptomRecords(),
      storage.readActivePregnancy(),
      storage.readActivePostpartum(),
      storage.listPregnancyRecords(),
    ]);
  const pregnancyRead = await loadPregnancySpans(storage, records, now, "always", {
    pregnancies,
    activePregnancy,
    activePostpartum,
  });
  const pregnancySpans = pregnancyRead.spans;
  const latestBirthDate = await readLatestBirthDate(storage, pregnancyRead);
  // Ended pregnancies only reword the pause hint (read only while paused); the
  // latest recorded birth stands in for a birth with no pregnancy record.
  const endedPregnancies: Pick<PregnancyRecord, "endedAt">[] = [
    ...pregnancies.filter((record) => record.status === "ended"),
    ...(latestBirthDate !== null ? [{ endedAt: latestBirthDate }] : []),
  ];

  return {
    profile,
    records,
    symptomRecords,
    viewData: buildStatsViewData(
      profile,
      records,
      symptomRecords,
      now,
      locale,
      premiumFeatures,
      {
        // An ACTIVE pregnancy record must suppress stats
        // predictions even when resolvePregnancyPause (cycle-history-service,
        // untouched) has itself lifted the pause -- e.g. a period/bleeding day
        // logged after the latest positive test while the pregnancy is still
        // being tracked. Same flag, same meaning, same storage read as
        // loadCalendarScreenState.
        suppressPredictions: activePregnancy !== null,
        endedPregnancies,
        pregnancySpans,
        ...(latestBirthDate !== null ? { latestBirthDate } : {}),
      },
    ),
  };
}

export function buildStatsViewData(
  profile: ProfileRecord,
  records: DayLogRecord[],
  symptomRecords: SymptomRecord[],
  now: Date,
  locale = "en",
  premiumFeatures: ManagedCloudPremiumFeatures = {
    advancedFertility: false,
    advancedInsights: false,
    doctorPDF: false,
    extendedReports: false,
    partnerAccess: false,
    reminders: false,
  },
  options: {
    // Additive: true when an active pregnancy record exists -- the record's
    // status alone, with no gestational-age condition, so a record whose GA
    // has left the trackable window suppresses exactly the same.
    // A period logged after the latest positive test lifts
    // resolvePregnancyPause's own pause (cycle-history-service, untouched by
    // this option) -- during an ACTIVE pregnancy that lift is medically wrong,
    // so this flag suppresses the prediction-bearing sections (BBT current
    // cycle, prediction explanation, personal forecasts, current-cycle
    // fertility signals, phase/mucus top cards) independently of
    // projection.isPregnancyPaused. The builder ORs the day-log pause in
    // itself (the paused projection deliberately keeps cycleAnchorDate, so
    // anchor-driven sections are not covered by the pause alone). Defaults to
    // false, so a caller without the record still gets pause-driven
    // suppression, never less.
    suppressPredictions?: boolean;
    // Ended pregnancies (the latest recorded birth included): a paused
    // projection whose positive test one of them concludes gets the neutral
    // post-pregnancy hint instead of the positive-test one. Suppression reads
    // it only through the postpartum gate below, which can only widen it.
    endedPregnancies?: readonly Pick<PregnancyRecord, "endedAt">[];
    // The latest recorded birth (resolveLatestBirthDate), whatever the
    // postpartum status. With no cycle start logged after it, suppression
    // widens as on the dashboard; never narrows it.
    latestBirthDate?: string;
    // Intervals overlapping a pregnancy are no completed cycles
    // (loadPregnancySpans).
    pregnancySpans?: readonly PregnancySpan[];
  } = {},
): StatsViewData {
  const hasActivePregnancy = options.suppressPredictions ?? false;
  const statsCopy = getStatsCopy(locale);
  const dashboardCopy = getDashboardCopy(locale);
  const dayLogCopy = getDayLogCopy(locale);
  const localizedSymptomRecords = localizeSymptomRecords(symptomRecords, locale);
  const history = buildCycleHistorySummary(profile, records, now, options.pregnancySpans);
  // History observations, so prediction suppression keeps them.
  const noShiftStarts = resolveNoShiftCycleStarts(profile, history, records);

  if (!history.hasInsights) {
    return {
      title: statsCopy.title,
      description: statsCopy.subtitle,
      hasInsights: false,
      predictionDisclaimer: dashboardCopy.predictionDisclaimer,
      notices: shouldShowAgeVariabilityHint(profile)
        ? [statsCopy.ageVariabilityHint]
        : [],
      topCards: [],
      emptyState: {
        title: statsCopy.emptyTitle,
        body:
          history.completedCycleCount === 0
            ? statsCopy.emptyBodyZero
            : statsCopy.emptyBodyOne,
        lockedSections: [
          statsCopy.cycleLengthCard,
          statsCopy.cycleTrend,
          statsCopy.symptomFrequency,
          statsCopy.lastCycleSymptomsTitle,
          statsCopy.phaseMoodTitle,
          statsCopy.phaseSymptomsTitle,
        ],
        progressLabel: statsCopy.completedCyclesProgress(
          history.completedCycleCount,
        ),
        progressPercent: history.insightProgress,
        hint: statsCopy.emptyProgressHint,
        action: {
          kind: "open_logging",
          label: statsCopy.emptyActionLabel,
        },
      },
      // Web parity: the recorded-cycle list opens at its own threshold, below
      // the insights gate.
      ...buildCompletedCycleListView(
        buildStatsCompletedCycleList(history),
        statsCopy,
        locale,
        noShiftStarts,
      ),
    };
  }

  const projection = buildCurrentCycleProjection(profile, history, records, now);
  // Medical-safety suppression (SECURITY.md), mirroring the dashboard: an
  // active pregnancy record OR the un-lifted day-log pause hides every
  // current-cycle fertility signal below. The pause leg cannot ride on the
  // projection alone -- a paused projection deliberately keeps
  // cycleAnchorDate, so the anchor-driven sections (BBT trend/coverline,
  // mucus peak-fertility card, advanced-fertility current-cycle signals)
  // would keep rendering without this OR. predictionExplanation is the one
  // deliberate exception: it is blanked only for an active pregnancy, so the
  // plain pause keeps its own pregnancyPausedHint and the postpartum gate its
  // postpartumCycleHint (same split as the dashboard).
  const pausedTestConcluded =
    !hasActivePregnancy &&
    projection.isPregnancyPaused &&
    isPausedTestConcluded(projection, options.endedPregnancies ?? []);
  // A recorded birth with no cycle start after it: the projection may still be
  // anchored before the pregnancy (an LMP-dated one sets no day-log pause).
  // Same signal as the dashboard; a positive test logged after the birth is a
  // new event and keeps its own pause wording.
  const birthDate = options.latestBirthDate;
  const postpartumAwaitingCycle =
    !hasActivePregnancy &&
    !(projection.isPregnancyPaused && !pausedTestConcluded) &&
    isAwaitingFirstCycleAfterBirth(profile, records, formatLocalDate(now), birthDate);
  const suppressPredictions =
    hasActivePregnancy || projection.isPregnancyPaused || postpartumAwaitingCycle;
  // Overdue gate (projection.cycleDayLooksLong, web PredictionsSuppressed):
  // past it the personal forecasts, the one stats surface naming something
  // still to come from the projection, are withheld (the current-phase label
  // already reads "unknown" from the gated projection itself). It is kept
  // apart from suppressPredictions because the current-cycle observations
  // (BBT, mucus, LH, a confirmed ovulation) stay visible past the gate, and the
  // raw cycle day stays as the dashboard shows it. Recorded history is untouched.
  const overduePredictionsSuppressed = projection.cycleDayLooksLong;
  // No predictions to grade under suppression or in unpredictable mode
  // (ovumcy-web buildStatsPredictionReliability / HasPersonalCycleRange); the
  // overdue gate keeps the card, as on web.
  const reliability =
    suppressPredictions || profile.unpredictableCycle
      ? null
      : buildStatsReliability(profile, history);
  const factorContext = buildStatsFactorContext(profile, history, records, now);
  const trendPoints = buildStatsTrendPoints(history, locale);
  const symptomFrequency = buildStatsSymptomFrequency(
    records,
    localizedSymptomRecords,
    locale,
  );
  const lastCycleSymptoms = buildLastCycleSymptomFrequency(
    history,
    records,
    localizedSymptomRecords,
    locale,
  );
  const phaseInsightsUnlocked =
    history.completedCycleCount >= STATS_MINIMUM_PHASE_INSIGHTS_CYCLES;
  const symptomPatterns = phaseInsightsUnlocked
    ? buildStatsSymptomPatterns(history, records, localizedSymptomRecords)
    : [];
  const phaseMoodInsights = phaseInsightsUnlocked
    ? buildStatsPhaseMoodInsights(records)
    : [];
  const phaseSymptomInsights = phaseInsightsUnlocked
    ? buildStatsPhaseSymptomInsights(records, localizedSymptomRecords)
    : [];
  const personalForecasts =
    premiumFeatures.advancedInsights &&
    !suppressPredictions &&
    !overduePredictionsSuppressed
      ? buildStatsPersonalForecasts(symptomPatterns, resolveDisplayCycleDay(projection))
      : [];
  const premiumInsights = premiumFeatures.advancedInsights
    ? buildStatsPremiumInsights(history)
    : null;
  const premiumPhaseInsights = premiumFeatures.advancedInsights
    ? buildStatsPremiumPhaseInsights(phaseMoodInsights, phaseSymptomInsights)
    : null;
  const shortLutealHint = premiumFeatures.advancedInsights
    ? buildShortLutealHint(history, records)
    : null;
  const advancedInsightsSection = premiumInsights
    ? buildAdvancedInsightsSection(
        premiumInsights,
        premiumPhaseInsights,
        shortLutealHint,
        statsCopy,
      )
    : null;
  const premiumFertility = premiumFeatures.advancedFertility
    ? buildStatsAdvancedFertility(
        history,
        records,
        // A null anchor drops the current-cycle fertility signals (thermal
        // shift, LH peak, ovulation confirmation) while keeping the
        // completed-cycle facts (observed luteal, signal coverage).
        // Unpredictable mode shows recorded facts only, so it drops them too.
        suppressPredictions || profile.unpredictableCycle
          ? null
          : projection.cycleAnchorDate,
      )
    : null;
  const advancedFertilitySection = premiumFertility
    ? buildAdvancedFertilitySection(premiumFertility, profile, statsCopy, locale)
    : null;
  const personalForecastsSection =
    personalForecasts.length > 0
      ? buildPersonalForecastsSection(personalForecasts, statsCopy)
      : null;
  const extendedReports = premiumFeatures.extendedReports
    ? buildStatsExtendedReports(history)
    : null;
  // The extended reports already list these cycles (with comparison), so the
  // free list yields to them instead of repeating the rows.
  const completedCycleRows = extendedReports
    ? []
    : buildStatsCompletedCycleList(history);
  const historyStatements = buildStatsHistoryStatements(
    history,
    records,
    localizedSymptomRecords,
  );
  // The BBT series and the derived coverline / probable-ovulation marker are
  // current-cycle fertility signals: while suppressPredictions holds (active
  // pregnancy, or the day-log pause), they are phantom math and stay hidden —
  // same rule as the doctor PDF and the partner projection.
  const bbtSeries = suppressPredictions
    ? []
    : buildStatsBBTSeries(projection, records, now, locale);
  // Below MIN_CURRENT_CYCLE_BBT_POINTS the series is empty; say why (web
  // stats.bbt_need_readings) rather than drop the card silently.
  const bbtCycleAnchor = projection.cycleAnchorDate;
  const bbtReadingsHint =
    profile.trackBBT && !suppressPredictions && bbtCycleAnchor && bbtSeries.length === 0
      ? {
          title: statsCopy.bbtTitle,
          message: statsCopy.bbtNeedReadings(
            MIN_CURRENT_CYCLE_BBT_POINTS,
            countCurrentCycleBBTReadings(records, bbtCycleAnchor, formatLocalDate(now)),
          ),
        }
      : null;
  const bbtMeasurementNotes =
    profile.trackBBT && profile.trackBBTDetails === true
      ? buildBBTMeasurementNoteLabels(bbtSeries, records, statsCopy)
      : null;
  const bbtPreviousCycleValues = buildStatsBBTPreviousCycleValues(
    history,
    projection,
    records,
    bbtSeries,
  );
  // Free-tier BBT baseline (owner decision 2026-07-20): the coverline and
  // probable-ovulation marker are baseline local analytics shown for free,
  // matching ovumcy-web's owner BBT chart — never gated behind managed premium.
  // Reuse the canonical "3-over-6" detector on the current cycle up to today.
  // (Reaching this point requires history.hasInsights, so a real
  // cycleAnchorDate always exists here; the null check only narrows the type.)
  // Unpredictable mode withholds the interpretation but keeps the readings
  // (ovumcy-web buildOwnerCurrentCycleBBTChart via ConfirmedOvulationWithheld);
  // the overdue gate does not withhold it there either.
  let bbtCurrentCycleShift: ReturnType<typeof detectSustainedThermalShift> =
    null;
  if (
    !suppressPredictions &&
    !profile.unpredictableCycle &&
    projection.cycleAnchorDate
  ) {
    bbtCurrentCycleShift = detectSustainedThermalShift(
      records.filter((record) => record.date <= formatLocalDate(now)),
      projection.cycleAnchorDate,
    );
  }
  const bbtCoverlineValue = bbtCurrentCycleShift
    ? roundTemperature(
        celsiusToUnit(bbtCurrentCycleShift.coverline, profile.temperatureUnit),
      )
    : null;
  let bbtProbableOvulationLabel: string | null = null;
  if (bbtCurrentCycleShift) {
    const shiftStart = parseLocalDate(bbtCurrentCycleShift.shiftStartDate);
    /* istanbul ignore else -- unreachable: detectSustainedThermalShift only
       returns a shift whose shiftStartDate is a real, parseable calendar day
       (its consecutiveness check requires it), so shiftStart is never null. */
    if (shiftStart) {
      // Probable ovulation is the calendar day before the first elevated day.
      const probableOvulationDate = formatLocalDate(addDays(shiftStart, -1));
      bbtProbableOvulationLabel = `${statsCopy.bbtProbableOvulationLabel}: ${formatDisplayDate(
        probableOvulationDate,
        locale,
      )}`;
    }
  }
  const premiumLocks = buildStatsPremiumLocks(premiumFeatures, statsCopy);
  // Web PredictionsSuppressed (unpredictable mode, the pause, the overdue gate,
  // an irregular cycle awaiting history), ORed with this screen's own
  // pregnancy and postpartum signals.
  const historyPredictionsSuppressed =
    suppressPredictions ||
    overduePredictionsSuppressed ||
    profile.unpredictableCycle ||
    projection.awaitingIrregularHistory;
  const cycleHistory = buildStatsCycleHistory(
    profile,
    history,
    records,
    historyPredictionsSuppressed,
  );
  // The stack's inferred phases are the same cycle math applied to past
  // cycles, so they take the same gate as the history's luteal estimate.
  const cycleStack = buildStatsCycleStack({
    completedCycles: history.completedCycles,
    records,
    locale,
    lutealPhase: projection.lutealPhase,
    showHistoricalPhases: profile.showHistoricalPhases === true,
    predictionsSuppressed: historyPredictionsSuppressed,
    noShiftStarts,
    formatDate: (value) => formatDisplayDate(value, locale),
    predictionDisclaimer: dashboardCopy.predictionDisclaimer,
  });

  return {
    title: statsCopy.title,
    description: statsCopy.subtitle,
    hasInsights: true,
    predictionDisclaimer: dashboardCopy.predictionDisclaimer,
    ...(advancedInsightsSection
      ? {
          advancedInsights: advancedInsightsSection,
        }
      : {}),
    ...(advancedFertilitySection
      ? {
          advancedFertility: advancedFertilitySection,
        }
      : {}),
    ...(personalForecastsSection
      ? {
          personalForecasts: personalForecastsSection,
        }
      : {}),
    ...buildCompletedCycleListView(
      completedCycleRows,
      statsCopy,
      locale,
      noShiftStarts,
    ),
    ...buildCycleHistoryView(cycleHistory, statsCopy, locale),
    cycleStack,
    ...(historyStatements.length > 0
      ? {
          historyStatements: {
            title: statsCopy.historyStatementsTitle,
            subtitle: statsCopy.historyStatementsSubtitle,
            items: historyStatements.map((statement) =>
              buildHistoryStatementItem(statement, statsCopy),
            ),
          },
        }
      : {}),
    ...(extendedReports
      ? {
          extendedReports: {
            title: statsCopy.extendedReports.title,
            subtitle: statsCopy.extendedReports.subtitle,
            summary: statsCopy.extendedReports.summary(
              extendedReports.rowCount,
              extendedReports.minCycleLength,
              extendedReports.maxCycleLength,
            ),
            ...noShiftNoteField(extendedReports.rows, noShiftStarts, statsCopy),
            rows: extendedReports.rows.map((row) => ({
              ...noShiftRowFields(row.key, noShiftStarts, statsCopy),
              key: row.key,
              title: statsCopy.extendedReports.rowTitle(
                formatDisplayDate(row.startDate, locale),
              ),
              cycleLengthLabel: statsCopy.extendedReports.cycleLengthLabel(
                row.cycleLength,
              ),
              periodLengthLabel: statsCopy.extendedReports.periodLengthLabel(
                row.periodLength,
              ),
              comparisonLabel:
                statsCopy.extendedReports.comparisonLabels[row.comparisonKind],
            })),
          },
        }
      : {}),
    ...(premiumLocks ? { premiumLocks } : {}),
    // Blanked for an active record only: pregnancyPausedHint instructs "log a
    // new period to resume", which is exactly the wrong instruction while a
    // pregnancy is actively tracked (and would promise a resume the record
    // correctly refuses). The plain day-log pause keeps that hint --
    // buildPredictionExplanation resolves it from the paused projection
    // itself. Dedicated pregnancy-mode notice copy is still open.
    predictionExplanation: hasActivePregnancy
      ? ""
      : postpartumAwaitingCycle
        ? dashboardCopy.postpartumCycleHint
        : pausedTestConcluded
          ? dashboardCopy.pregnancyConcludedPausedHint
          : buildPredictionExplanation(profile, projection, locale),
    notices: buildStatsNotices(profile, history, statsCopy),
    completedCyclesLabel: statsCopy.completedCyclesCount(history.completedCycleCount),
    trendChart: {
      title: statsCopy.cycleLengthCard,
      ...buildCycleLengthSummary(history, statsCopy),
      legendActualLabel: statsCopy.chartActualLabel,
      baselineLabel: statsCopy.chartAverageLabel,
      baselineChartLabel: buildAverageChartLabel(history.averageCycleLength, statsCopy, locale),
      baselineValue:
        history.averageCycleLength > 0 ? history.averageCycleLength : null,
      points: trendPoints.map((point) => ({
        key: point.key,
        label: point.label,
        value: point.value,
      })),
      valueSuffix: statsCopy.daysShort,
      emptyLabel: statsCopy.noCycleData,
      tableLabel: statsCopy.cycleTableToggle,
    },
    symptomFrequency: {
      title: statsCopy.symptomFrequency,
      emptyLabel: statsCopy.noSymptomData,
      items: symptomFrequency.map((item) => ({
        id: item.id,
        icon: item.icon,
        label: item.label,
        frequencySummary: item.frequencySummary,
      })),
    },
    lastCycleSymptoms: {
      title: statsCopy.lastCycleSymptomsTitle,
      subtitle: statsCopy.lastCycleSymptomsSubtitle,
      emptyLabel: statsCopy.noCycleSymptomData,
      items: lastCycleSymptoms.map((item) => ({
        id: item.id,
        icon: item.icon,
        label: item.label,
        frequencySummary: item.frequencySummary,
      })),
    },
    symptomPatterns: {
      title: statsCopy.symptomPatternsTitle,
      subtitle: statsCopy.symptomPatternsSubtitle,
      items: symptomPatterns.map((item) => ({
        id: item.id,
        icon: item.icon,
        label: item.label,
        summary:
          item.dayStart === item.dayEnd
            ? statsCopy.symptomPatternDay(item.dayStart)
            : statsCopy.symptomPatternDays(item.dayStart, item.dayEnd),
      })),
    },
    phaseMoodInsights: {
      title: statsCopy.phaseMoodTitle,
      subtitle: statsCopy.phaseMoodSubtitle,
      items: phaseMoodInsights.map((item) => ({
        key: item.phase,
        phase: statsCopy.phaseLabels[item.phase],
        icon: statsCopy.phaseIcons[item.phase],
        hasData: item.hasData,
        averageMood: item.hasData ? `${item.averageMood.toFixed(1)} / 5` : "",
        percentage: item.percentage,
        countLabel: statsCopy.phaseMoodCount(item.entryCount),
        emptyLabel: statsCopy.phaseMoodEmpty,
      })),
    },
    phaseSymptomInsights: {
      title: statsCopy.phaseSymptomsTitle,
      subtitle: statsCopy.phaseSymptomsSubtitle,
      items: phaseSymptomInsights.map((item) => ({
        key: item.phase,
        phase: statsCopy.phaseLabels[item.phase],
        icon: statsCopy.phaseIcons[item.phase],
        hasData: item.hasData,
        totalDaysLabel: statsCopy.phaseSymptomsDays(item.totalDays),
        emptyLabel: statsCopy.phaseSymptomsEmpty,
        symptoms: item.items.map((symptom) => ({
          id: symptom.id,
          icon: symptom.icon,
          label: symptom.label,
          percentageLabel: `${Math.round(symptom.percentage)}%`,
        })),
      })),
    },
    ...(profile.hideSexChip
      ? {}
      : { sexActivity: buildSexActivitySection(history, records, statsCopy, dayLogCopy) }),
    ...(bbtReadingsHint ? { bbtReadingsHint } : {}),
    ...(bbtSeries.length > 0
      ? {
          bbtTrend: {
            title: statsCopy.bbtTitle,
            caption: statsCopy.bbtCaption,
            tableLabel: statsCopy.bbtTableToggle,
            unitLabel:
              profile.temperatureUnit === "f"
                ? statsCopy.bbtUnitFahrenheit
                : statsCopy.bbtUnitCelsius,
            valueSuffix:
              profile.temperatureUnit === "f"
                ? statsCopy.bbtUnitFahrenheit
                : statsCopy.bbtUnitCelsius,
            points: bbtSeries.map((point, index) => ({
              key: point.key,
              label: point.label,
              value: roundTemperature(
                celsiusToUnit(point.value, profile.temperatureUnit),
              ),
              displayValue: formatBBTDisplayValue(
                roundTemperature(celsiusToUnit(point.value, profile.temperatureUnit)),
                profile.temperatureUnit,
                locale,
                point.exclusion !== null,
                statsCopy,
              ),
              previousValue: toChartTemperature(
                bbtPreviousCycleValues?.[index] ?? null,
                profile.temperatureUnit,
              ),
              measurementNote: bbtMeasurementNotes?.[index] ?? null,
              excludedReason:
                point.exclusion === "out_of_range"
                  ? statsCopy.bbtExcludedOutOfRange
                  : point.exclusion === "manual"
                    ? statsCopy.bbtExcludedManual
                    : point.exclusion === "disturbed"
                    ? statsCopy.bbtExcludedDisturbed
                    : null,
            })),
            excludedNote: bbtSeries.some((point) => point.exclusion !== null)
              ? buildBBTExcludedNote(profile.temperatureUnit, statsCopy)
              : null,
            coverlineValue: bbtCoverlineValue,
            coverlineLabel: statsCopy.bbtCoverlineLabel,
            probableOvulationLabel: bbtProbableOvulationLabel,
            shiftRuleNote: bbtCurrentCycleShift
              ? statsCopy.bbtShiftRule[bbtCurrentCycleShift.rule]
              : null,
            trimTrailingZeros: profile.temperatureUnit === "f",
            numberLocale: locale,
            previousCycle: bbtPreviousCycleValues
              ? {
                  toggleLabel: statsCopy.bbtOverlayToggle,
                  note: statsCopy.bbtOverlayNote,
                  label: statsCopy.bbtOverlayPreviousLabel,
                }
              : null,
          },
        }
      : {}),
    topCards: buildTopCards(
      profile,
      history,
      projection,
      records,
      reliability,
      locale,
      statsCopy,
      suppressPredictions,
      bbtCurrentCycleShift !== null,
    ),
    ...(factorContext
      ? {
          factorContext: {
            title: statsCopy.factorContextTitle,
            description: statsCopy.factorContextWindow(
              STATS_FACTOR_CONTEXT_WINDOW_DAYS,
            ),
            recentFactors: factorContext.recentFactors.map((item) => ({
              key: item.key,
              icon: dayLogCopy.options.cycleFactors[item.key].icon,
              label: dayLogCopy.options.cycleFactors[item.key].label,
              count: item.count,
            })),
            patternSummaries: factorContext.patternSummaries.map((summary) => ({
              key: summary.kind,
              title: statsCopy.factorPatternLabels[summary.kind],
              items: summary.items.map((item) => ({
                key: item.key,
                icon: dayLogCopy.options.cycleFactors[item.key].icon,
                label: dayLogCopy.options.cycleFactors[item.key].label,
                count: item.count,
              })),
            })),
            recentCycles: factorContext.recentCycles.map((cycle) => ({
              startDate: formatDisplayDate(cycle.startDate, locale),
              endDate: formatDisplayDate(cycle.endDate, locale),
              title: statsCopy.factorCycleLength(cycle.cycleLength),
              comparisonLabel: statsCopy.factorCycleKinds[cycle.comparisonKind],
              factors: cycle.factorKeys.map((key) => ({
                key,
                icon: dayLogCopy.options.cycleFactors[key].icon,
                label: dayLogCopy.options.cycleFactors[key].label,
              })),
            })),
            hint: statsCopy.factorContextHint,
          },
        }
      : {}),
  };
}

function formatBBTDisplayValue(
  value: number,
  unit: ProfileRecord["temperatureUnit"],
  locale: string,
  excluded: boolean,
  statsCopy: ReturnType<typeof getStatsCopy>,
): string {
  const text = `${formatLocaleTemperature(value, locale, 2, unit === "f")} ${
    unit === "f" ? statsCopy.bbtUnitFahrenheit : statsCopy.bbtUnitCelsius
  }`;
  return excluded ? `[${text}]` : text;
}

// The cycle-length chart's header and legend figures: "range · median" and
// "Average · N d", each falling back to the no-data label on its own.
// The on-plot caption of the average line, one decimal as on web: "Average 29.3 d".
export function buildAverageChartLabel(
  averageCycleLength: number,
  statsCopy: ReturnType<typeof getStatsCopy>,
  locale: string,
): string | null {
  if (averageCycleLength <= 0) {
    return null;
  }
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(averageCycleLength);
  return `${statsCopy.chartAverageLabel} ${value} ${statsCopy.daysShort}`;
}

export function buildCycleLengthSummary(
  history: Pick<
    ReturnType<typeof buildCycleHistorySummary>,
    "averageCycleLength" | "maxCycleLength" | "medianCycleLength" | "minCycleLength"
  >,
  statsCopy: ReturnType<typeof getStatsCopy>,
): { averageValue: string; legendAverageLabel: string; medianValue: string; subtitle: string } {
  const hasAverage = history.averageCycleLength > 0;
  const averageValue = hasAverage
    ? statsCopy.daysValue(Math.round(history.averageCycleLength))
    : statsCopy.noData;
  const medianValue =
    history.medianCycleLength > 0
      ? statsCopy.daysValue(history.medianCycleLength)
      : statsCopy.noData;
  let subtitle = statsCopy.noData;
  if (history.minCycleLength > 0) {
    const range =
      history.minCycleLength === history.maxCycleLength
        ? statsCopy.daysValue(history.minCycleLength)
        : statsCopy.cycleRangeSummary(history.minCycleLength, history.maxCycleLength);
    subtitle =
      history.medianCycleLength > 0
        ? `${range} · ${statsCopy.medianLabel} ${medianValue}`
        : range;
  }
  return {
    averageValue,
    legendAverageLabel: hasAverage
      ? `${statsCopy.chartAverageLabel} · ${averageValue}`
      : statsCopy.chartAverageLabel,
    medianValue,
    subtitle,
  };
}

function toChartTemperature(
  celsius: number | null,
  unit: ProfileRecord["temperatureUnit"],
): number | null {
  return celsius === null ? null : roundTemperature(celsiusToUnit(celsius, unit));
}

// The detection range in the chart's unit:Celsius at the tenth the bounds are
// written in, Fahrenheit at the hundredth so the converted bound is not rounded
// across a reading the detector keeps (95, 100.04).
function buildBBTExcludedNote(
  unit: ProfileRecord["temperatureUnit"],
  statsCopy: ReturnType<typeof getStatsCopy>,
): string {
  const unitLabel =
    unit === "f" ? statsCopy.bbtUnitFahrenheit : statsCopy.bbtUnitCelsius;
  const format = (celsius: number) =>
    `${roundTemperature(celsiusToUnit(celsius, unit))} ${unitLabel}`;
  return statsCopy.bbtExcludedNote(
    format(MIN_DETECTION_BBT_CELSIUS),
    format(MAX_DETECTION_BBT_CELSIUS),
  );
}

// One label per charted reading (web stats table markers), null when the
// reading carries neither note.
function buildBBTMeasurementNoteLabels(
  points: readonly StatsBBTPoint[],
  records: readonly DayLogRecord[],
  statsCopy: ReturnType<typeof getStatsCopy>,
): (string | null)[] {
  const recordsByDate = new Map(records.map((record) => [record.date, record]));
  const notes = buildBBTMeasurementNotes(
    // Every point is one of these records' readings.
    points.map((point) => recordsByDate.get(point.key)!),
  );
  return notes.map((note) => {
    const parts = [
      ...(note.farFromUsual
        ? [statsCopy.bbtFarFromUsual(note.farFromUsual.time, note.farFromUsual.usual)]
        : []),
      ...(note.newThermometer ? [statsCopy.bbtNewThermometer] : []),
    ];
    return parts.length > 0 ? parts.join("; ") : null;
  });
}

function buildAdvancedInsightsSection(
  premiumInsights: ReturnType<typeof buildStatsPremiumInsights>,
  premiumPhaseInsights: ReturnType<typeof buildStatsPremiumPhaseInsights> | null,
  shortLutealHint: StatsShortLutealHint | null,
  statsCopy: ReturnType<typeof getStatsCopy>,
): StatsPremiumSectionViewData | null {
  const items: StatsPremiumSectionViewData["items"] = [];

  if (premiumInsights.weightedAverageCycleLength !== null) {
    items.push({
      key: "weighted-average",
      title: statsCopy.advancedInsights.weightedAverageTitle,
      value: formatDaysValue(
        premiumInsights.weightedAverageCycleLength,
        statsCopy,
      ),
      description: statsCopy.advancedInsights.weightedAverageDescription(
        premiumInsights.weightedAverageSampleCount,
      ),
      tone: "success",
    });
  }

  if (premiumInsights.patternDrift) {
    const insight = premiumInsights.patternDrift;
    items.push({
      key: "pattern-drift",
      title: statsCopy.advancedInsights.patternDriftTitle,
      value:
        insight.kind === "stable"
          ? statsCopy.advancedInsights.patternDriftStableValue
          : insight.kind === "drifting"
            ? statsCopy.advancedInsights.patternDriftDriftingValue
            : statsCopy.advancedInsights.patternDriftStrongValue,
      description:
        insight.kind === "stable"
          ? statsCopy.advancedInsights.patternDriftStableDescription(
              insight.recentAverage,
              insight.baselineAverage,
            )
          : statsCopy.advancedInsights.patternDriftDescription(
              insight.deltaDays,
              insight.recentAverage,
              insight.baselineAverage,
            ),
      tone:
        insight.kind === "stable"
          ? "success"
          : insight.kind === "drifting"
            ? "info"
            : "warning",
    });
  }

  if (premiumInsights.anomalousCycle) {
    const insight = premiumInsights.anomalousCycle;
    items.push({
      key: "anomalous-cycle",
      title: statsCopy.advancedInsights.anomalousCycleTitle,
      value:
        insight.kind === "longer"
          ? statsCopy.advancedInsights.anomalousCycleLongerValue
          : statsCopy.advancedInsights.anomalousCycleShorterValue,
      description: statsCopy.advancedInsights.anomalousCycleDescription(
        insight.cycleLength,
        insight.baselineLength,
        insight.deltaDays,
      ),
      tone: "warning",
    });
  }

  if (premiumInsights.seasonalPattern) {
    const insight = premiumInsights.seasonalPattern;
    const longestSeasonLabel =
      statsCopy.advancedInsights.seasonLabels[insight.longestSeason];
    const shortestSeasonLabel =
      statsCopy.advancedInsights.seasonLabels[insight.shortestSeason];
    items.push({
      key: "seasonal-pattern",
      title: statsCopy.advancedInsights.seasonalPatternTitle,
      value: longestSeasonLabel,
      description: statsCopy.advancedInsights.seasonalPatternDescription(
        longestSeasonLabel,
        insight.longestAverage,
        shortestSeasonLabel,
        insight.shortestAverage,
        insight.deltaDays,
      ),
      tone: "info",
    });
  }

  if (premiumPhaseInsights?.moodContrast) {
    const insight = premiumPhaseInsights.moodContrast;
    const bestPhaseLabel = statsCopy.phaseLabels[insight.bestPhase];
    const worstPhaseLabel = statsCopy.phaseLabels[insight.worstPhase];
    items.push({
      key: "phase-mood-contrast",
      title: statsCopy.advancedInsights.phaseMoodContrastTitle,
      value: statsCopy.advancedInsights.phaseMoodContrastValue(
        bestPhaseLabel,
        worstPhaseLabel,
      ),
      description: statsCopy.advancedInsights.phaseMoodContrastDescription(
        bestPhaseLabel,
        insight.bestAverageMood,
        worstPhaseLabel,
        insight.worstAverageMood,
        insight.deltaMood,
      ),
      tone: "info",
    });
  }

  if (premiumPhaseInsights?.symptomPeak) {
    const insight = premiumPhaseInsights.symptomPeak;
    const phaseLabel = statsCopy.phaseLabels[insight.phase];
    items.push({
      key: "phase-symptom-peak",
      title: statsCopy.advancedInsights.phaseSymptomPeakTitle,
      value: insight.symptom.label,
      description: statsCopy.advancedInsights.phaseSymptomPeakDescription(
        phaseLabel,
        insight.symptom.label,
        insight.percentage,
        insight.totalDays,
      ),
      tone: insight.percentage >= 50 ? "warning" : "info",
    });
  }

  if (shortLutealHint) {
    items.push({
      key: "short-luteal-warning",
      title: statsCopy.advancedInsights.shortLutealTitle,
      value: statsCopy.advancedInsights.shortLutealValue(
        shortLutealHint.averageDays,
      ),
      description: statsCopy.advancedInsights.shortLutealDescription(
        shortLutealHint.observationCount,
      ),
      tone: "warning",
    });
  }

  if (items.length === 0) {
    return null;
  }

  return {
    title: statsCopy.advancedInsights.title,
    subtitle: statsCopy.advancedInsights.subtitle,
    items,
  };
}

function buildAdvancedFertilitySection(
  premiumFertility: NonNullable<ReturnType<typeof buildStatsAdvancedFertility>>,
  profile: ProfileRecord,
  statsCopy: ReturnType<typeof getStatsCopy>,
  locale: string,
): StatsPremiumSectionViewData | null {
  const items: StatsPremiumSectionViewData["items"] = [];

  if (
    premiumFertility.observedLutealAverageDays !== null &&
    premiumFertility.observedLutealSampleCount > 0
  ) {
    items.push({
      key: "observed-luteal",
      title: statsCopy.advancedFertility.observedLutealTitle,
      value: statsCopy.advancedFertility.daysValue(
        premiumFertility.observedLutealAverageDays.toFixed(1),
      ),
      description: statsCopy.advancedFertility.observedLutealDescription(
        premiumFertility.observedLutealSampleCount,
        premiumFertility.observedLutealAverageDays.toFixed(1),
      ),
      tone: "info",
    });
  }

  if (premiumFertility.observedLutealConsistency) {
    const consistency = premiumFertility.observedLutealConsistency;
    items.push({
      key: "luteal-consistency",
      title: statsCopy.advancedFertility.lutealConsistencyTitle,
      value:
        consistency.kind === "stable"
          ? statsCopy.advancedFertility.lutealConsistencyStableValue
          : consistency.kind === "variable"
            ? statsCopy.advancedFertility.lutealConsistencyVariableValue
            : statsCopy.advancedFertility.lutealConsistencyStrongValue,
      description: statsCopy.advancedFertility.lutealConsistencyDescription(
        consistency.sampleCount,
        consistency.minDays,
        consistency.maxDays,
        consistency.spreadDays,
      ),
      tone:
        consistency.kind === "stable"
          ? "success"
          : consistency.kind === "variable"
            ? "info"
            : "warning",
    });
  }

  if (premiumFertility.signalCoverageSampleCount > 0) {
    items.push({
      key: "signal-coverage",
      title: statsCopy.advancedFertility.signalCoverageTitle,
      value: statsCopy.advancedFertility.signalCoverageValue(
        premiumFertility.signalCoverageCount,
        premiumFertility.signalCoverageSampleCount,
      ),
      description: statsCopy.advancedFertility.signalCoverageDescription(
        premiumFertility.signalCoverageCount,
        premiumFertility.signalCoverageSampleCount,
      ),
      tone:
        premiumFertility.signalCoverageCount === 0
          ? "warning"
          : premiumFertility.signalCoverageCount >=
              premiumFertility.signalCoverageSampleCount / 2
            ? "success"
            : "info",
    });
  }

  if (premiumFertility.thermalShift) {
    const unitLabel =
      profile.temperatureUnit === "f"
        ? statsCopy.bbtUnitFahrenheit
        : statsCopy.bbtUnitCelsius;
    items.push({
      key: "thermal-shift",
      title: statsCopy.advancedFertility.thermalShiftTitle,
      value:
        premiumFertility.thermalShift.kind === "confirmed"
          ? statsCopy.advancedFertility.thermalShiftConfirmedValue
          : statsCopy.advancedFertility.thermalShiftBuildingValue,
      description:
        premiumFertility.thermalShift.kind === "confirmed"
          ? statsCopy.advancedFertility.thermalShiftConfirmedDescription(
              formatLocaleTemperature(
                celsiusDeltaToUnit(
                  premiumFertility.thermalShift.rise,
                  profile.temperatureUnit,
                ),
                locale,
              ),
              unitLabel,
              premiumFertility.thermalShift.sampleCount,
            )
          : statsCopy.advancedFertility.thermalShiftBuildingDescription(
              formatLocaleTemperature(
                celsiusDeltaToUnit(
                  premiumFertility.thermalShift.rise,
                  profile.temperatureUnit,
                ),
                locale,
              ),
              unitLabel,
              premiumFertility.thermalShift.sampleCount,
            ),
      tone: premiumFertility.thermalShift.kind === "confirmed" ? "success" : "info",
    });
  }

  if (premiumFertility.ovulationConfirmation) {
    const confirmation = premiumFertility.ovulationConfirmation;
    items.push({
      key: "ovulation-confirmation",
      title: statsCopy.advancedFertility.ovulationConfirmationTitle,
      value:
        confirmation.kind === "confirmed"
          ? statsCopy.advancedFertility.ovulationConfirmationConfirmedValue
          : statsCopy.advancedFertility.ovulationConfirmationBuildingValue,
      description: statsCopy.advancedFertility.ovulationConfirmationDescription(
        formatDisplayDate(confirmation.mucusDate, locale),
        confirmation.gapDays,
      ),
      tone: confirmation.kind === "confirmed" ? "success" : "info",
    });
  }

  if (premiumFertility.lhPeakSignal) {
    const lhPeakSignal = premiumFertility.lhPeakSignal;
    items.push({
      key: "lh-peak",
      title: statsCopy.advancedFertility.lhPeakTitle,
      value:
        lhPeakSignal.kind === "aligned"
          ? statsCopy.advancedFertility.lhPeakAlignedValue
          : statsCopy.advancedFertility.lhPeakLoggedValue,
      description:
        lhPeakSignal.kind === "aligned" && lhPeakSignal.gapDays !== null
          ? statsCopy.advancedFertility.lhPeakAlignedDescription(
              formatDisplayDate(lhPeakSignal.date, locale),
              lhPeakSignal.gapDays,
            )
          : statsCopy.advancedFertility.lhPeakLoggedDescription(
              formatDisplayDate(lhPeakSignal.date, locale),
            ),
      tone: lhPeakSignal.kind === "aligned" ? "success" : "info",
    });
  }

  if (items.length === 0) {
    return null;
  }

  return {
    title: statsCopy.advancedFertility.title,
    subtitle: statsCopy.advancedFertility.subtitle,
    items,
  };
}

function buildSexActivitySection(
  history: ReturnType<typeof buildCycleHistorySummary>,
  records: readonly DayLogRecord[],
  statsCopy: ReturnType<typeof getStatsCopy>,
  dayLogCopy: ReturnType<typeof getDayLogCopy>,
): NonNullable<StatsViewData["sexActivity"]> {
  const insight = buildStatsSexActivityInsight(history, records);
  const labelFor = (value: "protected" | "unprotected") =>
    dayLogCopy.options.sexActivity.find((option) => option.value === value)!.label;
  return {
    title: statsCopy.sexActivityTitle,
    subtitle: statsCopy.sexActivitySubtitle,
    emptyLabel: statsCopy.sexActivityEmpty,
    insight: insight
      ? {
          summaryLabel: statsCopy.sexActivitySummary(insight.totalDays),
          cyclesLabel: statsCopy.sexActivityCycles(insight.cycleCount),
          note: statsCopy.sexActivityNote,
          buckets: insight.buckets.map((bucket) => ({
            key: `days-${bucket.dayStart}`,
            rangeLabel:
              bucket.dayEnd === null
                ? statsCopy.sexActivityDaysOpen(bucket.dayStart)
                : statsCopy.sexActivityDaysRange(bucket.dayStart, bucket.dayEnd),
            percentage: bucket.percentage,
            totalLabel: statsCopy.sexActivityBucketDays(bucket.total),
            splitLabel: statsCopy.sexActivitySplit(
              labelFor("protected"),
              bucket.protected,
              labelFor("unprotected"),
              bucket.unprotected,
            ),
          })),
        }
      : null,
  };
}

function buildHistoryStatementItem(
  statement: StatsHistoryStatement,
  statsCopy: ReturnType<typeof getStatsCopy>,
): NonNullable<StatsViewData["historyStatements"]>["items"][number] {
  if (statement.kind === "symptom_phase_recurrence") {
    return {
      key: `${statement.id}:${statement.phase}`,
      icon: statement.icon,
      title: `${statsCopy.phaseLabels[statement.phase]} · ${statement.label}`,
      detail: statsCopy.statementSymptomRecurrence(
        statement.count,
        statement.total,
      ),
    };
  }
  if (statement.direction === "steady") {
    return {
      key: statement.kind,
      title: statsCopy.statementCycleTrendSteady(statement.windowSize),
    };
  }
  return {
    key: statement.kind,
    title:
      statement.direction === "shorter"
        ? statsCopy.statementCycleTrendShorter(statement.days)
        : statsCopy.statementCycleTrendLonger(statement.days),
    detail: statsCopy.statementCycleTrendWindow(statement.windowSize),
  };
}

// Completed cycles tagged "no shift" on the history lists (web Insights cycle
// stack), keyed by start date. Read only while BBT is tracked: with the field
// hidden the lists name no temperature verdict.
function resolveNoShiftCycleStarts(
  profile: ProfileRecord,
  history: ReturnType<typeof buildCycleHistorySummary>,
  records: readonly DayLogRecord[],
): ReadonlySet<string> {
  if (!profile.trackBBT) {
    return new Set();
  }
  return new Set(
    history.completedCycles
      .filter((cycle) =>
        completedCycleWithoutTemperatureShift(
          records,
          cycle.startDate,
          cycle.nextStartDate,
        ),
      )
      .map((cycle) => cycle.startDate),
  );
}

function noShiftRowFields(
  key: string,
  noShiftStarts: ReadonlySet<string>,
  statsCopy: ReturnType<typeof getStatsCopy>,
): StatsNoShiftRowFields {
  return noShiftStarts.has(key)
    ? { noShiftTag: statsCopy.noShiftTag, noShiftLabel: statsCopy.noShiftRowLabel }
    : {};
}

function noShiftNoteField(
  rows: readonly { key: string }[],
  noShiftStarts: ReadonlySet<string>,
  statsCopy: ReturnType<typeof getStatsCopy>,
): { noShiftNote?: string } {
  return rows.some((row) => noShiftStarts.has(row.key))
    ? { noShiftNote: statsCopy.noShiftNote }
    : {};
}

function cycleHistoryShiftLabel(
  shift: NonNullable<StatsCycleHistoryRow["shift"]>,
  copy: ReturnType<typeof getStatsCopy>["cycleHistory"],
): string {
  switch (shift.status) {
    case "confirmed":
      return shift.rule === "fourth_reading"
        ? copy.shiftFourthReading
        : shift.rule === "one_dip"
          ? copy.shiftOneDip
          : copy.shiftStandard;
    case "no_shift":
      return copy.shiftNone;
    case "not_assessable":
      return copy.shiftNotAssessable;
  }
}

function buildCycleHistoryView(
  history: StatsCycleHistory,
  statsCopy: ReturnType<typeof getStatsCopy>,
  locale: string,
): Pick<StatsViewData, "cycleHistory"> {
  // Built only past the insights gate, so at least three rows exist.
  const copy = statsCopy.cycleHistory;
  const noValue = "—";
  return {
    cycleHistory: {
      title: copy.title,
      subtitle: copy.subtitle,
      caption: copy.caption,
      ...(history.showBBT ? { bbtNote: copy.bbtNote } : {}),
      rows: history.rows.map((row) => {
        const lines: NonNullable<StatsViewData["cycleHistory"]>["rows"][number]["lines"] = [
          {
            key: "length",
            label: copy.length,
            value: statsCopy.daysValue(row.cycleLength),
          },
        ];
        if (row.shift) {
          lines.push({
            key: "shift",
            label: copy.shift,
            value: cycleHistoryShiftLabel(row.shift, copy),
          });
          if (history.showLuteal) {
            lines.push({
              key: "luteal",
              label: copy.luteal,
              value:
                row.lutealLength === null
                  ? noValue
                  : statsCopy.daysValue(row.lutealLength),
            });
          }
          lines.push({
            key: "excluded",
            label: copy.excluded,
            value: String(row.excludedReadings),
          });
          if (history.showDetails) {
            const notes = [
              ...(row.newThermometerDay !== null
                ? [copy.newThermometer(row.newThermometerDay)]
                : []),
              ...(row.farFromUsualCount ? [copy.farFromUsual(row.farFromUsualCount)] : []),
            ];
            lines.push({
              key: "details",
              label: copy.details,
              value: notes.length > 0 ? notes.join("; ") : noValue,
            });
          }
        }
        return {
          key: row.startDate,
          title: `${copy.start}: ${formatDisplayDate(row.startDate, locale)}`,
          lines,
        };
      }),
    },
  };
}

function buildCompletedCycleListView(
  rows: readonly StatsCompletedCycleListRow[],
  statsCopy: ReturnType<typeof getStatsCopy>,
  locale: string,
  noShiftStarts: ReadonlySet<string>,
): Pick<StatsViewData, "completedCycleList"> {
  if (rows.length === 0) {
    return {};
  }
  return {
    completedCycleList: {
      title: statsCopy.recentCycles,
      subtitle: statsCopy.recentCyclesSubtitle,
      ...noShiftNoteField(rows, noShiftStarts, statsCopy),
      rows: rows.map((row) => ({
        ...noShiftRowFields(row.key, noShiftStarts, statsCopy),
        key: row.key,
        title: statsCopy.extendedReports.rowTitle(
          formatDisplayDate(row.startDate, locale),
        ),
        cycleLengthLabel: statsCopy.extendedReports.cycleLengthLabel(
          row.cycleLength,
        ),
        periodLengthLabel: statsCopy.extendedReports.periodLengthLabel(
          row.periodLength,
        ),
      })),
    },
  };
}

function buildPersonalForecastsSection(
  forecasts: ReturnType<typeof buildStatsPersonalForecasts>,
  statsCopy: ReturnType<typeof getStatsCopy>,
): StatsPremiumSectionViewData | null {
  const items: StatsPremiumSectionViewData["items"] = forecasts.map((forecast) => ({
    key: forecast.id,
    title: forecast.label,
    value:
      forecast.offsetStart <= 0
        ? statsCopy.personalForecasts.aroundNowValue
        : forecast.offsetStart === forecast.offsetEnd
          ? statsCopy.personalForecasts.inDaysValue(forecast.offsetStart)
          : statsCopy.personalForecasts.inDayRangeValue(
              forecast.offsetStart,
              forecast.offsetEnd,
            ),
    description:
      forecast.dayStart === forecast.dayEnd
        ? statsCopy.personalForecasts.descriptionSingle(forecast.dayStart)
        : statsCopy.personalForecasts.descriptionRange(
            forecast.dayStart,
            forecast.dayEnd,
          ),
    tone: forecast.offsetStart <= 0 ? "success" : "info",
  }));

  if (items.length === 0) {
    return null;
  }

  return {
    title: statsCopy.personalForecasts.title,
    subtitle: statsCopy.personalForecasts.subtitle,
    items,
  };
}

function formatDaysValue(
  value: number,
  statsCopy: ReturnType<typeof getStatsCopy>,
): string {
  const rounded = Math.round(value * 10) / 10;
  const displayValue =
    Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);

  return statsCopy.advancedInsights.daysValue(displayValue);
}

function buildStatsPremiumLocks(
  premiumFeatures: ManagedCloudPremiumFeatures,
  statsCopy: ReturnType<typeof getStatsCopy>,
): StatsViewData["premiumLocks"] | null {
  const locks: NonNullable<StatsViewData["premiumLocks"]> = {};
  if (!premiumFeatures.advancedInsights) {
    locks.advancedInsights = {
      eyebrowLabel: statsCopy.premiumLock.eyebrowLabel,
      title: statsCopy.premiumLock.advancedInsights.title,
      description: statsCopy.premiumLock.advancedInsights.description,
      ctaLabel: statsCopy.premiumLock.ctaLabel,
    };
  }
  if (!premiumFeatures.advancedFertility) {
    locks.advancedFertility = {
      eyebrowLabel: statsCopy.premiumLock.eyebrowLabel,
      title: statsCopy.premiumLock.advancedFertility.title,
      description: statsCopy.premiumLock.advancedFertility.description,
      ctaLabel: statsCopy.premiumLock.ctaLabel,
    };
  }
  if (!premiumFeatures.extendedReports) {
    locks.extendedReports = {
      eyebrowLabel: statsCopy.premiumLock.eyebrowLabel,
      title: statsCopy.premiumLock.extendedReports.title,
      description: statsCopy.premiumLock.extendedReports.description,
      ctaLabel: statsCopy.premiumLock.ctaLabel,
    };
  }

  return Object.keys(locks).length > 0 ? locks : null;
}

function buildTopCards(
  profile: ProfileRecord,
  history: ReturnType<typeof buildCycleHistorySummary>,
  projection: StatsCycleProjection,
  records: readonly DayLogRecord[],
  reliability: ReturnType<typeof buildStatsReliability>,
  locale: string,
  statsCopy: ReturnType<typeof getStatsCopy>,
  suppressPredictions: boolean,
  thermalShiftConfirmed: boolean,
): StatsTopCardViewData[] {
  const cards: StatsTopCardViewData[] = [
    {
      key: "last-cycle-length",
      title: statsCopy.lastCycleLength,
      value:
        history.lastCycleLength > 0
          ? statsCopy.daysValue(history.lastCycleLength)
          : statsCopy.noData,
    },
    {
      key: "last-period-length",
      title: statsCopy.lastPeriodLength,
      value:
        history.lastPeriodLength > 0
          ? statsCopy.daysValue(history.lastPeriodLength)
          : statsCopy.noData,
    },
  ];
  // Suppression drops the "peak fertility" framing and the phase/cycle-day
  // claim entirely: both key off an anchor the paused projection deliberately
  // keeps, which is why the caller ORs the pause into this flag rather than
  // relying on the pause alone. The phase card falls back to the same
  // unknown-phase rendering a genuinely paused projection produces.
  // The "high fertility" framing is a fertility claim, so it also yields to the
  // shared fertility gate (web FertilityProjectionSuppressed: overdue, too few
  // cycles, irregular awaiting history, stale) and to a confirmed current-cycle
  // thermal shift, after which the fertile window has closed (APP-90).
  const mucusFertilityCard =
    suppressPredictions || projection.fertilitySuppressed || thermalShiftConfirmed
      ? null
      : buildMucusFertilityCard(projection, records, locale, statsCopy);

  if (profile.unpredictableCycle) {
    cards.push({
      key: "facts-only",
      title: statsCopy.factsOnlyTitle,
      value: statsCopy.factsOnlyValue,
      description: statsCopy.factsOnlyHint,
    });
  } else if (mucusFertilityCard) {
    cards.push(mucusFertilityCard);
  } else {
    const displayCycleDay = resolveDisplayCycleDay(projection);
    const description =
      !suppressPredictions && displayCycleDay !== null
        ? statsCopy.currentCycleDayValue(displayCycleDay)
        : undefined;
    cards.push({
      key: "current-phase",
      title: statsCopy.currentPhase,
      value: buildPhaseValue(
        suppressPredictions ? "unknown" : projection.currentPhase,
        statsCopy,
      ),
      ...(description ? { description } : {}),
    });
  }

  if (reliability) {
    cards.push({
      key: "prediction-reliability",
      title: statsCopy.predictionReliability,
      value: statsCopy.reliabilityLabels[reliability.kind],
      description: `${
        reliability.usesRecentWindow
          ? statsCopy.reliabilitySampleRecent(reliability.sampleCount)
          : statsCopy.reliabilitySample(reliability.sampleCount)
      } ${
        reliability.hintKind === "variable"
          ? statsCopy.reliabilityHintVariable
          : statsCopy.reliabilityHint
      }`,
    });
  }

  return cards;
}

function buildMucusFertilityCard(
  projection: StatsCycleProjection,
  records: readonly DayLogRecord[],
  locale: string,
  statsCopy: ReturnType<typeof getStatsCopy>,
): StatsTopCardViewData | null {
  const cycleAnchorDate = projection.cycleAnchorDate;
  if (!cycleAnchorDate) {
    return null;
  }

  const eggWhiteRecords = records
    .filter(
      (record) =>
        record.date >= cycleAnchorDate &&
        record.cervicalMucus === "eggwhite",
    )
    .sort((left, right) => left.date.localeCompare(right.date));
  const latestSignal = eggWhiteRecords[eggWhiteRecords.length - 1];

  if (!latestSignal) {
    return null;
  }

  return {
    key: "mucus-fertility",
    title: statsCopy.mucusFertilityTitle,
    value: statsCopy.mucusFertilityValue,
    description: statsCopy.mucusFertilityDescription(
      formatDisplayDate(latestSignal.date, locale),
    ),
  };
}

function buildStatsNotices(
  profile: ProfileRecord,
  history: ReturnType<typeof buildCycleHistorySummary>,
  statsCopy: ReturnType<typeof getStatsCopy>,
): string[] {
  const notices: string[] = [];

  if (!history.hasReliableTrend) {
    notices.push(statsCopy.dataNotice);
  }
  if (shouldShowIrregularityNotice(profile, history)) {
    notices.push(
      statsCopy.irregularNotice(history.minCycleLength, history.maxCycleLength),
    );
  }
  if (shouldShowIrregularModeRecommendation(profile, history)) {
    notices.push(statsCopy.irregularRecommendation);
  }
  if (shouldShowShortCycleNotice(history)) {
    notices.push(statsCopy.shortCycleNotice);
  }
  if (shouldShowLongCycleNotice(history)) {
    notices.push(statsCopy.longCycleNotice);
  }
  if (hasDataDrivenPredictionSpan(profile, history)) {
    notices.push(statsCopy.dataDrivenRangeHint);
  }
  if (shouldShowAgeVariabilityHint(profile)) {
    notices.push(statsCopy.ageVariabilityHint);
  }

  return notices;
}

function buildPhaseValue(
  phase: StatsPhase,
  statsCopy: ReturnType<typeof getStatsCopy>,
): string {
  return `${statsCopy.phaseIcons[phase]} ${statsCopy.phaseLabels[phase]}`;
}

function formatDisplayDate(value: string, locale: string): string {
  const parsed = parseLocalDate(value);
  if (!parsed) {
    return value;
  }

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
  }).format(parsed);
}

function countCurrentCycleBBTReadings(
  records: readonly DayLogRecord[],
  cycleAnchorDate: string,
  todayValue: string,
): number {
  return records.filter(
    (record) =>
      record.date >= cycleAnchorDate && record.date <= todayValue && record.bbt > 0,
  ).length;
}
