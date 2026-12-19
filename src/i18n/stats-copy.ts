import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";
import { ruDayWord, ruDayWordGenitive, ruPlural } from "./ru-plural";

// Russian participle agreement on «записанный день»
function ruRecordedDayPhrase(count: number): string {
  return `${count} ${ruPlural(count, "записанный день", "записанных дня", "записанных дней")}`;
}

function ruCompletedCyclePhrase(count: number): string {
  return ruPlural(count, "завершённый цикл", "завершённых цикла", "завершённых циклов");
}

const statsCopyEn = {
  title: "Insights",
  subtitle: "See how your cycle length, phases, and recorded factors change over time.",
  noData: "-",
  dataNotice: "Data is still limited. The picture will sharpen as you log more cycles.",
  emptyTitle: "Keep logging to unlock insights",
  emptyBodyZero:
    "Complete 3 cycles to unlock insights. Start by entering the first day of your next period.",
  emptyBodyOne:
    "Insights unlock after 3 completed cycles. Keep logging the first day of each period.",
  emptyProgressHint: "Predictions become clearer after at least 3 completed cycles.",
  emptyActionLabel: "Log today to speed this up",
  completedCyclesProgress: (count: number) => `Cycle ${count} of 3 completed`,
  completedCyclesCount: (count: number) =>
    count === 1 ? `${count} completed cycle` : `${count} completed cycles`,
  irregularNotice: (minDays: number, maxDays: number) =>
    `Your cycles vary from ${minDays} to ${maxDays} days. This is an irregular rhythm. Predictions are approximate.`,
  irregularRecommendation: "Consider enabling irregular cycle mode in settings.",
  ageVariabilityHint:
    "After 45, cycles often become less predictable. If two consecutive cycles differ in length by 7 or more days and that happens again within the next 10 cycles, it can be an early sign of perimenopause — consider speaking with a healthcare professional.",
  dataDrivenRangeHint:
    "Your prediction shows a range that reflects how much your cycle length varies.",
  shortCycleNotice:
    "Several of your recent cycles are shorter than 24 days. Cycles this short are less common — consider discussing them with a health professional.",
  longCycleNotice:
    "Several of your recent cycles are longer than 45 days. Cycles this long are less common and can have many causes — consider discussing them with a health professional.",
  lastCycleLength: "Last cycle",
  lastPeriodLength: "Period",
  currentPhase: "Phase · estimate",
  currentCycleDayValue: (day: number) => `Cycle day ${day}`,
  predictionReliability: "Prediction reliability",
  factsOnlyTitle: "Facts only",
  factsOnlyValue: "Predictions off",
  factsOnlyHint:
    "This mode keeps the page focused on logged history rather than estimates.",
  mucusFertilityTitle: "High fertility",
  mucusFertilityValue: "Mucus signal",
  mucusFertilityDescription: (date: string) =>
    `Peak-type mucus was logged on ${date}.`,
  cycleLengthCard: "Cycle length",
  cycleRange: "Range",
  averageLabel: "Average",
  medianLabel: "median",
  cycleRangeSummary: (minDays: number, maxDays: number) =>
    `From ${minDays} to ${maxDays} days`,
  // Whole-day card values and the cycle-trend chart suffix. The abbreviation
  // matches the premium sections' `daysValue` so one stats screen never mixes
  // two day abbreviations.
  daysShort: "d",
  daysValue: (days: number) => `${days} d`,
  factorContextTitle: "Recent cycle factors",
  factorContextWindow: (days: number) => `Logged in the last ${days} days.`,
  factorContextHint:
    "These tags can add context when timing feels less consistent, but they do not prove a medical cause.",
  factorPatternLabels: {
    longer: "Factors seen more often in longer cycles",
    shorter: "Factors seen more often in shorter cycles",
    variable: "Factors seen across variable cycles",
  },
  factorRecentCyclesTitle: "Recent cycle context",
  factorCycleLength: (days: number) => `${days}-day cycle`,
  factorCycleDates: (start: string, end: string) => `${start} to ${end}`,
  factorCycleKinds: {
    longer: "Longer than your usual median",
    shorter: "Shorter than your usual median",
    variable: "Within a variable pattern",
  },
  cycleTrend: "Cycle trend",
  recentCycles: "Recent cycles",
  recentCyclesSubtitle: "Your latest completed cycles, newest first.",
  noCycleData: "No completed cycle history yet.",
  noShiftTag: "no shift",
  noShiftRowLabel:
    "Temperatures were recorded on most days of this cycle and show no confirmed shift.",
  noShiftNote:
    "No shift: temperatures were recorded on most days of that cycle and the shift check found no sustained rise. That cycle is left out of your luteal-phase estimate and its estimated phases are not drawn. This describes your recorded readings only.",
  // Insights cycle stack (web stats.cycle_stack_*): the last completed cycles
  // on one shared axis.
  cycleStack: {
    title: "Your recent cycles, side by side",
    subtitle: "One row per completed cycle, on a shared scale: a longer row is a longer cycle.",
    truncated:
      "A cycle longer than the scale has its band cut off at the edge: read that row's length from the number beside it.",
    count: (shown: number, total: number) => `Showing ${shown} of ${total} completed cycles.`,
    hiddenNote:
      "Older cycles are left out, so unusually short or long ones among them do not appear here.",
    length: (days: number) => `${days} d`,
    rowSummary: (date: string, length: number, period: number, logged: number) =>
      `Cycle starting ${date}. Length: ${length} d. Period: ${period} d. Days with an entry: ${logged}.`,
    rowFertile: (start: number, end: number) =>
      `Estimated fertile window: day ${start} to day ${end}.`,
    rowNoShift:
      "Temperatures were recorded on most days of this cycle and show no confirmed shift.",
    noShiftTag: "no shift",
    noShiftNote:
      "No shift: temperatures were recorded on most days of the cycle and the shift check found no sustained rise. Such a cycle is left out of your luteal-phase estimate and its estimated phases are not drawn. This describes your recorded readings only.",
    legendPeriod: "Period",
    legendFertile: "Estimated fertile window",
    legendOther: "Other days",
    legendLogged: "Day with an entry",
    legendEstimate:
      "Phases and the fertile window are estimated from cycle lengths, not measured.",
  },
  chartActualLabel: "Cycle days",
  chartAverageLabel: "Average",
  symptomFrequency: "Symptom frequency",
  symptomFrequencySummary: (count: number) =>
    count === 1 ? "1 day" : `${count} days`,
  noSymptomData: "No logged symptom history yet.",
  lastCycleSymptomsTitle: "Last cycle symptoms",
  lastCycleSymptomsSubtitle: "What showed up most often in your last completed cycle.",
  noCycleSymptomData: "No symptom data in the last completed cycle yet.",
  symptomPatternsTitle: "Symptom patterns",
  symptomPatternsSubtitle: "Patterns from repeated symptom timing across completed cycles.",
  symptomPatternDay: (day: number) => `Usually around cycle day ${day}`,
  symptomPatternDays: (start: number, end: number) =>
    `Usually around cycle days ${start} to ${end}`,
  phaseMoodTitle: "Phase moods",
  phaseMoodSubtitle: "Average logged mood across your recorded cycle phases.",
  phaseMoodEmpty: "No mood entries in this phase yet.",
  phaseMoodCount: (count: number) => (count === 1 ? "1 logged day" : `${count} logged days`),
  phaseSymptomsTitle: "Phase symptoms",
  phaseSymptomsSubtitle: "The symptoms you logged most often in each phase.",
  phaseSymptomsEmpty: "No repeated symptom pattern in this phase yet.",
  phaseSymptomsDays: (count: number) =>
    count === 1 ? "1 logged day in this phase" : `${count} logged days in this phase`,
  sexActivityTitle: "Logged sex by cycle day",
  sexActivitySubtitle:
    "Days you marked sex in completed cycles, grouped by cycle day. Only what you logged is counted.",
  sexActivitySummary: (count: number) =>
    count === 1 ? "1 logged day in completed cycles" : `${count} logged days in completed cycles`,
  sexActivityCycles: (count: number) => `Completed cycles: ${count}`,
  sexActivityDaysRange: (start: number, end: number) => `Days ${start}–${end}`,
  sexActivityDaysOpen: (start: number) => `Day ${start} and later`,
  sexActivityBucketDays: (count: number) =>
    count === 1 ? "1 day" : `${count} days`,
  sexActivitySplit: (
    protectedLabel: string,
    protectedCount: number,
    unprotectedLabel: string,
    unprotectedCount: number,
  ) => `${protectedLabel}: ${protectedCount} · ${unprotectedLabel}: ${unprotectedCount}`,
  sexActivityNote:
    "A count of your own entries. It does not estimate the chance of pregnancy and is not a method of contraception.",
  sexActivityEmpty:
    "Not enough logged data yet: this view needs a few completed cycles with sex days marked.",
  historyStatementsTitle: "What your history shows",
  historyStatementsSubtitle:
    "Statements drawn from the days you logged. They describe your records, not a cause.",
  statementCycleTrendShorter: (days: number) =>
    `Your recent cycles are about ${days} ${days === 1 ? "day" : "days"} shorter than the earlier ones.`,
  statementCycleTrendLonger: (days: number) =>
    `Your recent cycles are about ${days} ${days === 1 ? "day" : "days"} longer than the earlier ones.`,
  statementCycleTrendSteady: (count: number) =>
    `Your cycle length has stayed steady across ${count} completed ${count === 1 ? "cycle" : "cycles"}.`,
  statementCycleTrendWindow: (count: number) =>
    `Compared across ${count} completed ${count === 1 ? "cycle" : "cycles"}.`,
  statementSymptomRecurrence: (count: number, total: number) =>
    `Logged in ${count} of ${total} recorded ${total === 1 ? "phase" : "phases"}.`,
  bbtTitle: "BBT trend",
  bbtTableToggle: "Readings as a table",
  cycleTableToggle: "Cycle lengths as a table",
  bbtNeedReadings: (required: number, count: number) =>
    `The chart needs at least ${required} readings in this cycle; you have recorded ${count} so far.`,
  bbtUnitCelsius: "°C",
  bbtUnitFahrenheit: "°F",
  bbtCaption:
    "BBT appears only when you track it. Readings stay local and are shown for the current cycle only.",
  bbtCoverlineLabel: "Coverline",
  bbtShiftRule: {
    standard: "Shift confirmed by the standard rule: three readings above the coverline, the third at least 0.2 °C (0.36 °F) above it.",
    fourth_reading: "Shift confirmed by the fourth-reading exception: the third reading was less than 0.2 °C (0.36 °F) above the coverline, and a fourth reading above it confirmed the rise.",
    one_dip: "Shift confirmed by the one-dip exception: one reading inside the rise fell to or below the coverline and was not counted; the next readings stayed above it, the last at least 0.2 °C (0.36 °F) above.",
  },
  bbtProbableOvulationLabel: "Probable ovulation",
  bbtExcludedOutOfRange: "outside the detection range",
  bbtExcludedDisturbed: "illness, sleep disruption or alcohol",
  bbtExcludedManual: "excluded by you",
  bbtExcludedNote: (low: string, high: string) =>
    `Readings in brackets are left out of the temperature-shift check: values below ${low} or above ${high}, days tagged Illness, Sleep disruption or Alcohol, and readings you excluded yourself. They stay in your records.`,
  bbtOverlayToggle: "Show the previous cycle",
  bbtOverlayNote:
    "The dotted marks show your previous cycle's readings on the same cycle days, for comparison only. They are not a forecast for this cycle.",
  bbtOverlayPreviousLabel: "Previous cycle",
  bbtFarFromUsual: (time: string, usual: string) => `measured at ${time}, usual ${usual}`,
  bbtNewThermometer: "new thermometer",
  cycleHistory: {
    title: "Cycle history",
    subtitle:
      "Each completed cycle as you recorded it, newest first. It describes past cycles and predicts nothing.",
    caption: "Completed cycles: start date, length and what the recorded temperatures showed.",
    start: "Start",
    length: "Length",
    shift: "Temperature shift",
    luteal: "Luteal phase (estimate)",
    excluded: "Excluded readings",
    details: "Measurement notes",
    shiftStandard: "Confirmed (standard rule)",
    shiftFourthReading: "Confirmed (fourth-reading exception)",
    shiftOneDip: "Confirmed (one-dip exception)",
    shiftNone: "No shift",
    shiftNotAssessable: "Not assessable (too few readings)",
    newThermometer: (day: number) => `New thermometer from day ${day}`,
    farFromUsual: (count: number) =>
      `${count} ${count === 1 ? "reading" : "readings"} far from the usual time`,
    bbtNote:
      "The shift is read by the same check as the temperature chart. The luteal phase counts the days after the estimated ovulation, the day before the first higher reading, and is shown only where a shift was confirmed. Excluded readings stay in your records.",
  },
  advancedInsights: {
    title: "Advanced insights",
    subtitle: "Premium patterns derived only from your recent local cycle history.",
    weightedAverageTitle: "Weighted average",
    weightedAverageDescription: (count: number) =>
      `Recent cycles are weighted toward your last ${count} completed cycles.`,
    patternDriftTitle: "Pattern drift",
    patternDriftStableValue: "Stable rhythm",
    patternDriftDriftingValue: "Drifting",
    patternDriftStrongValue: "Strong drift",
    patternDriftStableDescription: (recent: number, baseline: number) =>
      `Recent average ${recent.toFixed(1)} d vs baseline ${baseline.toFixed(1)} d.`,
    patternDriftDescription: (
      delta: number,
      recent: number,
      baseline: number,
    ) =>
      `Recent average ${recent.toFixed(1)} d vs baseline ${baseline.toFixed(1)} d (${delta > 0 ? "+" : ""}${delta.toFixed(1)} d).`,
    anomalousCycleTitle: "Anomalous cycle",
    anomalousCycleLongerValue: "Longer than usual",
    anomalousCycleShorterValue: "Shorter than usual",
    anomalousCycleDescription: (
      cycleLength: number,
      baselineLength: number,
      deltaDays: number,
    ) =>
      `Last completed cycle ${cycleLength} d vs expected ${baselineLength.toFixed(1)} d (${deltaDays > 0 ? "+" : ""}${deltaDays.toFixed(1)} d).`,
    seasonalPatternTitle: "Seasonal pattern",
    seasonalPatternDescription: (
      longestSeason: string,
      longestAverage: number,
      shortestSeason: string,
      shortestAverage: number,
      deltaDays: number,
    ) =>
      `Cycles look longest in ${longestSeason} (${longestAverage.toFixed(1)} d) and shortest in ${shortestSeason} (${shortestAverage.toFixed(1)} d), a ${deltaDays.toFixed(1)} d swing.`,
    phaseMoodContrastTitle: "Phase mood contrast",
    phaseMoodContrastValue: (bestPhase: string, worstPhase: string) =>
      `${bestPhase} vs ${worstPhase}`,
    phaseMoodContrastDescription: (
      bestPhase: string,
      bestAverageMood: number,
      worstPhase: string,
      worstAverageMood: number,
      deltaMood: number,
    ) =>
      `Average mood peaks in ${bestPhase} (${bestAverageMood.toFixed(1)}/5) and dips in ${worstPhase} (${worstAverageMood.toFixed(1)}/5), a ${deltaMood.toFixed(1)} point gap.`,
    phaseSymptomPeakTitle: "Phase symptom peak",
    phaseSymptomPeakDescription: (
      phase: string,
      symptom: string,
      percentage: number,
      totalDays: number,
    ) =>
      `${symptom} appears most often in the ${phase} phase, on ${percentage.toFixed(0)}% of ${totalDays} tracked days.`,
    shortLutealTitle: "Short luteal phase",
    shortLutealValue: (averageDays: number) =>
      `${averageDays.toFixed(1)} d average`,
    shortLutealDescription: (count: number) =>
      `Observed luteal phase under 10 days across ${count} recent cycles. Typical is 11-14 days. A short luteal phase can affect conception — consider discussing this with a doctor.`,
    seasonLabels: {
      winter: "Winter",
      spring: "Spring",
      summer: "Summer",
      autumn: "Autumn",
    },
    daysValue: (value: string) => `${value} d`,
  },
  advancedFertility: {
    title: "Advanced fertility",
    subtitle:
      "Premium fertility signals derived from your local BBT and cervical mucus history.",
    observedLutealTitle: "Observed luteal phase",
    observedLutealDescription: (count: number, value: string) =>
      `Signal-derived average from ${count} recent ${count === 1 ? "cycle" : "cycles"}: ${value} d.`,
    lutealConsistencyTitle: "Luteal consistency",
    lutealConsistencyStableValue: "Consistent",
    lutealConsistencyVariableValue: "Some variation",
    lutealConsistencyStrongValue: "Variable",
    lutealConsistencyDescription: (
      count: number,
      minDays: number,
      maxDays: number,
      spreadDays: number,
    ) =>
      `Observed luteal days ranged from ${minDays} to ${maxDays} d across ${count} cycles (${spreadDays.toFixed(1)} d spread).`,
    signalCoverageTitle: "Signal coverage",
    signalCoverageValue: (count: number, total: number) => `${count}/${total} cycles`,
    signalCoverageDescription: (count: number, total: number) =>
      `Fertile-quality mucus or a thermal rise appeared in ${count} of your last ${total} completed cycles.`,
    thermalShiftTitle: "Thermal shift",
    thermalShiftConfirmedValue: "Confirmed",
    thermalShiftBuildingValue: "Building",
    thermalShiftConfirmedDescription: (
      rise: string,
      unit: string,
      count: number,
    ) => `Current cycle shows a sustained +${rise} ${unit} rise across ${count} readings.`,
    thermalShiftBuildingDescription: (
      rise: string,
      unit: string,
      count: number,
    ) => `A possible +${rise} ${unit} rise is forming across ${count} readings.`,
    ovulationConfirmationTitle: "Ovulation confirmation",
    ovulationConfirmationConfirmedValue: "Signals aligned",
    ovulationConfirmationBuildingValue: "Signals building",
    ovulationConfirmationDescription: (date: string, gapDays: number) =>
      gapDays === 0
        ? `Peak-type mucus and the latest temperature rise were both logged on ${date}.`
        : `Peak-type mucus was logged on ${date}, and the latest temperature rise followed ${gapDays} d later.`,
    ovulationConfirmationConfirmedHint:
      "This usually means ovulation likely happened recently and the fertile window may be closing.",
    ovulationConfirmationBuildingHint:
      "Keep logging BBT over the next 1-2 mornings to see whether this turns into a confirmed shift.",
    lhPeakTitle: "LH peak",
    lhPeakLoggedValue: "Peak logged",
    lhPeakAlignedValue: "Peak + thermal rise",
    lhPeakLoggedDescription: (date: string) =>
      `A peak LH test was logged on ${date}.`,
    lhPeakAlignedDescription: (date: string, gapDays: number) =>
      gapDays === 0
        ? `A peak LH test and the latest temperature rise were both logged on ${date}.`
        : `A peak LH test was logged on ${date}, and the latest temperature rise followed ${gapDays} d later.`,
    lhPeakLoggedHint:
      "A peak LH test often lands near the most fertile days. Keep logging BBT over the next 1-3 mornings.",
    lhPeakAlignedHint:
      "Peak LH plus a later rise suggests the most fertile days likely just happened.",
    daysValue: (value: string) => `${value} d`,
    thermalShiftConfirmedHint:
      "A sustained rise usually means ovulation may have happened recently. Keep logging to confirm it stays elevated.",
    thermalShiftBuildingHint:
      "Keep logging BBT for another 2-3 mornings before treating this as a confirmed shift.",
  },
  personalForecasts: {
    title: "Personal forecasts",
    subtitle:
      "Premium hints about what your repeated symptom timing may suggest next.",
    aroundNowValue: "Around now",
    inDaysValue: (days: number) => (days === 1 ? "In 1 day" : `In ${days} days`),
    inDayRangeValue: (start: number, end: number) => `In ${start}-${end} days`,
    descriptionSingle: (day: number) => `Usually around cycle day ${day}.`,
    descriptionRange: (start: number, end: number) =>
      `Usually around cycle days ${start}-${end}.`,
  },
  extendedReports: {
    title: "Extended reports",
    subtitle: "Compare recent completed cycles side by side.",
    summary: (count: number, minDays: number, maxDays: number) =>
      `Showing ${count} completed cycles. Range ${minDays}-${maxDays} d.`,
    rowTitle: (date: string) => `Started ${date}`,
    cycleLengthLabel: (days: number) => `Cycle ${days} d`,
    periodLengthLabel: (days: number) => `Period ${days} d`,
    comparisonLabels: {
      longer: "Longer than your usual pattern",
      shorter: "Shorter than your usual pattern",
      variable: "Within a variable pattern",
    },
  },
  premiumLock: {
    eyebrowLabel: "Premium",
    ctaLabel: "Open Ovumcy Cloud",
    advancedInsights: {
      title: "Advanced insights",
      description:
        "Weighted averages, drift detection, anomalous cycle alerts, seasonal patterns and personal forecasts based on your cycle history.",
    },
    advancedFertility: {
      title: "Advanced fertility",
      description:
        "Track LH tests, BBT thermal shifts, ovulation confirmation, luteal phase consistency and LH peak signals.",
    },
    extendedReports: {
      title: "Extended reports",
      description:
        "Compare each recent completed cycle side by side with length, period and variation labels.",
    },
  },
  reliabilityLabels: {
    early: "Early estimate",
    building: "Building pattern",
    stable: "More stable pattern",
    variable: "Variable pattern",
  },
  reliabilitySample: (count: number) => `Based on ${count} completed cycles.`,
  reliabilitySampleRecent: (count: number) =>
    `Based on the last ${count} completed cycles.`,
  reliabilityHint:
    "More completed cycles make the predicted range steadier.",
  reliabilityHintVariable:
    "Predictions may vary more when cycle length changes from cycle to cycle.",
  phaseLabels: {
    unknown: "Unknown",
    menstrual: "Menstrual",
    follicular: "Follicular",
    fertile: "Fertile",
    ovulation: "Ovulation",
    luteal: "Luteal",
  },
  phaseIcons: {
    unknown: "◌",
    menstrual: "🩸",
    follicular: "🌱",
    fertile: "✨",
    ovulation: "◉",
    luteal: "🌙",
  },
} as const;

type StatsCopy = WidenLiteral<typeof statsCopyEn>;

const statsCopyDe: StatsCopy = {
  title: "Einblicke",
  subtitle:
    "Sehen Sie, wie sich Zykluslänge, Phasen und erfasste Faktoren im Laufe der Zeit verändern.",
  noData: "-",
  dataNotice:
    "Es gibt noch wenige Daten. Das Bild wird klarer, je mehr Zyklen Sie erfassen.",
  emptyTitle: "Erfassen Sie weiter, um Einblicke freizuschalten",
  emptyBodyZero:
    "Schließen Sie 3 Zyklen ab, um Einblicke freizuschalten. Beginnen Sie damit, den ersten Tag Ihrer nächsten Periode einzugeben.",
  emptyBodyOne:
    "Einblicke werden nach 3 abgeschlossenen Zyklen freigeschaltet. Tragen Sie weiter den ersten Tag jeder Periode ein.",
  emptyProgressHint:
    "Vorhersagen werden nach mindestens 3 abgeschlossenen Zyklen klarer.",
  emptyActionLabel: "Heute eintragen, damit es schneller geht",
  completedCyclesProgress: (count: number) => `Zyklus ${count} von 3 abgeschlossen`,
  completedCyclesCount: (count: number) =>
    count === 1 ? `${count} abgeschlossener Zyklus` : `${count} abgeschlossene Zyklen`,
  irregularNotice: (minDays: number, maxDays: number) =>
    `Ihre Zyklen schwanken zwischen ${minDays} und ${maxDays} Tagen. Das ist ein unregelmäßiger Rhythmus. Vorhersagen sind nur ungefähr.`,
  irregularRecommendation:
    "Erwägen Sie, den Modus für unregelmäßige Zyklen in den Einstellungen zu aktivieren.",
  ageVariabilityHint:
    "Nach 45 werden Zyklen oft weniger vorhersehbar. Wenn sich zwei aufeinanderfolgende Zyklen um 7 oder mehr Tage in der Länge unterscheiden und das innerhalb der nächsten 10 Zyklen erneut vorkommt, kann das ein frühes Anzeichen für die Perimenopause sein — sprechen Sie es mit einer medizinischen Fachperson an.",
  dataDrivenRangeHint:
    "Ihre Vorhersage wird als Bereich angezeigt, der widerspiegelt, wie stark Ihre Zykluslänge schwankt.",
  shortCycleNotice:
    "Mehrere Ihrer letzten Zyklen sind kürzer als 24 Tage. So kurze Zyklen sind seltener — besprechen Sie das gegebenenfalls mit einer Ärztin oder einem Arzt.",
  longCycleNotice:
    "Mehrere Ihrer letzten Zyklen sind länger als 45 Tage. So lange Zyklen sind seltener und können viele Ursachen haben — besprechen Sie das gegebenenfalls mit einer Ärztin oder einem Arzt.",
  lastCycleLength: "Letzter Zyklus",
  lastPeriodLength: "Periode",
  currentPhase: "Phase · Schätzung",
  currentCycleDayValue: (day: number) => `Zyklustag ${day}`,
  predictionReliability: "Zuverlässigkeit der Vorhersage",
  factsOnlyTitle: "Nur Fakten",
  factsOnlyValue: "Vorhersagen aus",
  factsOnlyHint:
    "In diesem Modus konzentriert sich die Seite auf Ihren erfassten Verlauf statt auf Schätzungen.",
  mucusFertilityTitle: "Hohe Fruchtbarkeit",
  mucusFertilityValue: "Schleim-Signal",
  mucusFertilityDescription: (date: string) =>
    `Zervixschleim vom Höhepunkt-Typ wurde am ${date} erfasst.`,
  cycleLengthCard: "Zykluslänge",
  cycleRange: "Bereich",
  averageLabel: "Durchschnitt",
  medianLabel: "Median",
  cycleRangeSummary: (minDays: number, maxDays: number) =>
    `Von ${minDays} bis ${maxDays} Tagen`,
  daysShort: "T.",
  daysValue: (days: number) => `${days} T.`,
  factorContextTitle: "Jüngste Zyklusfaktoren",
  factorContextWindow: (days: number) =>
    `In den letzten ${days} Tagen erfasst.`,
  factorContextHint:
    "Diese Tags können Kontext geben, wenn sich der Zyklus weniger konstant anfühlt, beweisen aber keine medizinische Ursache.",
  factorPatternLabels: {
    longer: "Faktoren, die häufiger in längeren Zyklen vorkommen",
    shorter: "Faktoren, die häufiger in kürzeren Zyklen vorkommen",
    variable: "Faktoren, die in variablen Zyklen vorkommen",
  },
  factorRecentCyclesTitle: "Kontext der letzten Zyklen",
  factorCycleLength: (days: number) => `${days}-Tage-Zyklus`,
  factorCycleDates: (start: string, end: string) => `${start} bis ${end}`,
  factorCycleKinds: {
    longer: "Länger als Ihr üblicher Median",
    shorter: "Kürzer als Ihr üblicher Median",
    variable: "Innerhalb eines variablen Musters",
  },
  cycleTrend: "Zyklustrend",
  recentCycles: "Letzte Zyklen",
  recentCyclesSubtitle: "Ihre letzten abgeschlossenen Zyklen, neueste zuerst.",
  noCycleData: "Es gibt noch keinen abgeschlossenen Zyklusverlauf.",
  noShiftTag: "kein Anstieg",
  noShiftRowLabel:
    "In diesem Zyklus wurde an den meisten Tagen gemessen; die Temperaturen zeigen keinen bestätigten Anstieg.",
  noShiftNote:
    "Kein Anstieg: In diesem Zyklus wurde an den meisten Tagen gemessen, und die Anstiegsprüfung fand keinen anhaltenden Anstieg. Der Zyklus fließt nicht in die Schätzung Ihrer Lutealphase ein, und seine geschätzten Phasen werden nicht gezeichnet. Das beschreibt nur Ihre erfassten Werte.",
  cycleStack: {
    title: "Ihre letzten Zyklen nebeneinander",
    subtitle:
      "Eine Zeile je abgeschlossenem Zyklus, im gleichen Maßstab: eine längere Zeile ist ein längerer Zyklus.",
    truncated:
      "Ein Zyklus, der länger als die Skala ist, wird am Rand abgeschnitten: Lesen Sie die Länge dieser Zeile an der Zahl daneben ab.",
    count: (shown: number, total: number) =>
      `${shown} von ${total} abgeschlossenen Zyklen angezeigt.`,
    hiddenNote:
      "Ältere Zyklen werden nicht angezeigt, daher fehlen ungewöhnlich kurze oder lange darunter.",
    length: (days: number) => `${days} T`,
    rowSummary: (date: string, length: number, period: number, logged: number) =>
      `Zyklus ab ${date}. Länge: ${length} T. Periode: ${period} T. Tage mit Eintrag: ${logged}.`,
    rowFertile: (start: number, end: number) =>
      `Geschätztes fruchtbares Fenster: Tag ${start} bis Tag ${end}.`,
    rowNoShift:
      "In diesem Zyklus wurde an den meisten Tagen gemessen; die Temperaturen zeigen keinen bestätigten Anstieg.",
    noShiftTag: "kein Anstieg",
    noShiftNote:
      "Kein Anstieg: Im Zyklus wurde an den meisten Tagen gemessen, und die Anstiegsprüfung fand keinen anhaltenden Anstieg. Ein solcher Zyklus fließt nicht in die Schätzung Ihrer Lutealphase ein, und seine geschätzten Phasen werden nicht gezeichnet. Das beschreibt nur Ihre erfassten Werte.",
    legendPeriod: "Periode",
    legendFertile: "Geschätztes fruchtbares Fenster",
    legendOther: "Übrige Tage",
    legendLogged: "Tag mit Eintrag",
    legendEstimate:
      "Phasen und fruchtbares Fenster werden aus den Zykluslängen geschätzt, nicht gemessen.",
  },
  chartActualLabel: "Zyklustage",
  chartAverageLabel: "Durchschnitt",
  symptomFrequency: "Symptomhäufigkeit",
  symptomFrequencySummary: (count: number) =>
    count === 1 ? "1 Tag" : `${count} Tage`,
  noSymptomData: "Es gibt noch keinen erfassten Symptomverlauf.",
  lastCycleSymptomsTitle: "Symptome im letzten Zyklus",
  lastCycleSymptomsSubtitle:
    "Was in Ihrem letzten abgeschlossenen Zyklus am häufigsten aufgetreten ist.",
  noCycleSymptomData:
    "Im letzten abgeschlossenen Zyklus gibt es noch keine Symptomdaten.",
  symptomPatternsTitle: "Symptommuster",
  symptomPatternsSubtitle:
    "Muster aus wiederkehrendem Symptom-Timing über abgeschlossene Zyklen hinweg.",
  symptomPatternDay: (day: number) => `Meist um den ${day}. Zyklustag`,
  symptomPatternDays: (start: number, end: number) =>
    `Meist um die Zyklustage ${start} bis ${end}`,
  phaseMoodTitle: "Stimmung nach Phase",
  phaseMoodSubtitle:
    "Durchschnittlich erfasste Stimmung über Ihre Zyklusphasen hinweg.",
  phaseMoodEmpty: "Für diese Phase gibt es noch keine Stimmungseinträge.",
  phaseMoodCount: (count: number) =>
    count === 1 ? "1 erfasster Tag" : `${count} erfasste Tage`,
  phaseSymptomsTitle: "Symptome nach Phase",
  phaseSymptomsSubtitle:
    "Die Symptome, die Sie in jeder Phase am häufigsten erfasst haben.",
  phaseSymptomsEmpty:
    "Für diese Phase gibt es noch kein wiederkehrendes Symptommuster.",
  phaseSymptomsDays: (count: number) =>
    count === 1
      ? "1 erfasster Tag in dieser Phase"
      : `${count} erfasste Tage in dieser Phase`,
  sexActivityTitle: "Protokollierter Sex nach Zyklustag",
  sexActivitySubtitle:
    "Tage, an denen Sie in abgeschlossenen Zyklen Sex markiert haben, nach Zyklustag gruppiert. Gezählt wird nur, was Sie protokolliert haben.",
  sexActivitySummary: (count: number) =>
    count === 1 ? "1 protokollierter Tag in abgeschlossenen Zyklen" : `${count} protokollierte Tage in abgeschlossenen Zyklen`,
  sexActivityCycles: (count: number) => `Abgeschlossene Zyklen: ${count}`,
  sexActivityDaysRange: (start: number, end: number) => `Tage ${start}–${end}`,
  sexActivityDaysOpen: (start: number) => `Ab Tag ${start}`,
  sexActivityBucketDays: (count: number) =>
    count === 1 ? "1 Tag" : `${count} Tage`,
  sexActivitySplit: (
    protectedLabel: string,
    protectedCount: number,
    unprotectedLabel: string,
    unprotectedCount: number,
  ) => `${protectedLabel}: ${protectedCount} · ${unprotectedLabel}: ${unprotectedCount}`,
  sexActivityNote:
    "Eine Zählung Ihrer eigenen Einträge. Sie schätzt keine Schwangerschaftswahrscheinlichkeit und ist keine Verhütungsmethode.",
  sexActivityEmpty:
    "Noch nicht genug Daten: Diese Ansicht braucht einige abgeschlossene Zyklen mit markierten Sex-Tagen.",
  historyStatementsTitle: "Was Ihr Verlauf zeigt",
  historyStatementsSubtitle:
    "Aussagen aus den Tagen, die Sie erfasst haben. Sie beschreiben Ihre Einträge, keine Ursache.",
  statementCycleTrendShorter: (days: number) =>
    `Ihre letzten Zyklen sind etwa ${days} ${days === 1 ? "Tag" : "Tage"} kürzer als die früheren.`,
  statementCycleTrendLonger: (days: number) =>
    `Ihre letzten Zyklen sind etwa ${days} ${days === 1 ? "Tag" : "Tage"} länger als die früheren.`,
  statementCycleTrendSteady: (count: number) =>
    `Ihre Zykluslänge ist über ${count} ${count === 1 ? "abgeschlossenen Zyklus" : "abgeschlossene Zyklen"} stabil geblieben.`,
  statementCycleTrendWindow: (count: number) =>
    `Verglichen über ${count} ${count === 1 ? "abgeschlossenen Zyklus" : "abgeschlossene Zyklen"}.`,
  statementSymptomRecurrence: (count: number, total: number) =>
    `Erfasst in ${count} von ${total} ${total === 1 ? "erfassten Phase" : "erfassten Phasen"}.`,
  bbtTitle: "BBT-Trend",
  bbtTableToggle: "Messungen als Tabelle",
  cycleTableToggle: "Zykluslängen als Tabelle",
  bbtNeedReadings: (required: number, count: number) =>
    `Das Diagramm benötigt mindestens ${required} Messungen in diesem Zyklus; bisher erfasst: ${count}.`,
  bbtUnitCelsius: "°C",
  bbtUnitFahrenheit: "°F",
  bbtCaption:
    "BBT erscheint nur, wenn Sie sie erfassen. Die Werte bleiben lokal und werden nur für den aktuellen Zyklus angezeigt.",
  bbtCoverlineLabel: "Coverline",
  bbtShiftRule: {
    standard: "Anstieg nach der Grundregel bestätigt: drei Werte über der Hilfslinie, der dritte mindestens 0,2 °C (0,36 °F) darüber.",
    fourth_reading: "Anstieg nach der Ausnahme „vierter Wert“ bestätigt: Der dritte Wert lag weniger als 0,2 °C (0,36 °F) über der Hilfslinie, ein vierter Wert darüber bestätigte den Anstieg.",
    one_dip: "Anstieg nach der Ausnahme „ein Absinken“ bestätigt: Ein Wert im Anstieg lag auf oder unter der Hilfslinie und wurde nicht gezählt; die folgenden Werte blieben darüber, der letzte mindestens 0,2 °C (0,36 °F).",
  },
  bbtProbableOvulationLabel: "Wahrscheinlicher Eisprung",
  bbtExcludedOutOfRange: "außerhalb des Auswertungsbereichs",
  bbtExcludedDisturbed: "Krankheit, Schlafstörung oder Alkohol",
  bbtExcludedManual: "von Ihnen ausgeschlossen",
  bbtExcludedNote: (low: string, high: string) =>
    `Werte in Klammern fließen nicht in die Prüfung auf einen Temperaturanstieg ein: Messungen unter ${low} oder über ${high} sowie Tage mit „Krankheit“, „Schlafstörung“ oder „Alkohol“, und Werte, die Sie selbst ausgeschlossen haben. In Ihren Einträgen bleiben sie erhalten.`,
  bbtOverlayToggle: "Vorherigen Zyklus anzeigen",
  bbtOverlayNote:
    "Die gepunkteten Markierungen zeigen Ihre Messwerte aus dem vorherigen Zyklus an denselben Zyklustagen, nur zum Vergleich. Sie sind keine Vorhersage für diesen Zyklus.",
  bbtOverlayPreviousLabel: "Vorheriger Zyklus",
  bbtFarFromUsual: (time: string, usual: string) => `gemessen um ${time}, üblich ${usual}`,
  bbtNewThermometer: "neues Thermometer",
  cycleHistory: {
    title: "Zyklusverlauf",
    subtitle:
      "Jeder abgeschlossene Zyklus so, wie Sie ihn erfasst haben, der neueste zuerst. Er beschreibt vergangene Zyklen und sagt nichts voraus.",
    caption:
      "Abgeschlossene Zyklen: Beginn, Länge und was die erfassten Temperaturen zeigten.",
    start: "Beginn",
    length: "Länge",
    shift: "Temperaturanstieg",
    luteal: "Lutealphase (Schätzung)",
    excluded: "Ausgeschlossene Messungen",
    details: "Messhinweise",
    shiftStandard: "Bestätigt (Standardregel)",
    shiftFourthReading: "Bestätigt (Ausnahme vierte Messung)",
    shiftOneDip: "Bestätigt (Ausnahme ein Einbruch)",
    shiftNone: "Kein Anstieg",
    shiftNotAssessable: "Nicht auswertbar (zu wenige Messungen)",
    newThermometer: (day: number) => `Neues Thermometer ab Tag ${day}`,
    farFromUsual: (count: number) =>
      `${count} ${count === 1 ? "Messung" : "Messungen"} weit von der üblichen Uhrzeit`,
    bbtNote:
      "Der Anstieg wird mit derselben Prüfung gelesen wie das Temperaturdiagramm. Die Lutealphase zählt die Tage nach dem geschätzten Eisprung, dem Tag vor der ersten höheren Messung, und erscheint nur, wo ein Anstieg bestätigt wurde. Ausgeschlossene Messungen bleiben in Ihren Aufzeichnungen.",
  },
  advancedInsights: {
    title: "Erweiterte Analysen",
    subtitle: "Premium-Muster nur aus Ihrem lokalen Zyklusverlauf der letzten Zyklen.",
    weightedAverageTitle: "Gewichteter Durchschnitt",
    weightedAverageDescription: (count: number) =>
      `Neuere Zyklen zählen stärker, basierend auf den letzten ${count} abgeschlossenen Zyklen.`,
    patternDriftTitle: "Musterdrift",
    patternDriftStableValue: "Stabiler Rhythmus",
    patternDriftDriftingValue: "Leichte Drift",
    patternDriftStrongValue: "Starke Drift",
    patternDriftStableDescription: (recent: number, baseline: number) =>
      `Jüngster Durchschnitt ${recent.toFixed(1)} T. gegenüber Basis ${baseline.toFixed(1)} T.`,
    patternDriftDescription: (
      delta: number,
      recent: number,
      baseline: number,
    ) =>
      `Jüngster Durchschnitt ${recent.toFixed(1)} T. gegenüber Basis ${baseline.toFixed(1)} T. (${delta > 0 ? "+" : ""}${delta.toFixed(1)} T.).`,
    anomalousCycleTitle: "Auffälliger Zyklus",
    anomalousCycleLongerValue: "Länger als üblich",
    anomalousCycleShorterValue: "Kürzer als üblich",
    anomalousCycleDescription: (
      cycleLength: number,
      baselineLength: number,
      deltaDays: number,
    ) =>
      `Letzter abgeschlossener Zyklus ${cycleLength} T. statt erwarteter ${baselineLength.toFixed(1)} T. (${deltaDays > 0 ? "+" : ""}${deltaDays.toFixed(1)} T.).`,
    seasonalPatternTitle: "Saisonales Muster",
    seasonalPatternDescription: (
      longestSeason: string,
      longestAverage: number,
      shortestSeason: string,
      shortestAverage: number,
      deltaDays: number,
    ) =>
      `Ihre Zyklen wirken in ${longestSeason} am längsten (${longestAverage.toFixed(1)} T.) und in ${shortestSeason} am kürzesten (${shortestAverage.toFixed(1)} T.), mit einer Spanne von ${deltaDays.toFixed(1)} T.`,
    phaseMoodContrastTitle: "Stimmungskontrast der Phasen",
    phaseMoodContrastValue: (bestPhase: string, worstPhase: string) =>
      `${bestPhase} vs ${worstPhase}`,
    phaseMoodContrastDescription: (
      bestPhase: string,
      bestAverageMood: number,
      worstPhase: string,
      worstAverageMood: number,
      deltaMood: number,
    ) =>
      `Die durchschnittliche Stimmung ist in ${bestPhase} am höchsten (${bestAverageMood.toFixed(1)}/5) und in ${worstPhase} am niedrigsten (${worstAverageMood.toFixed(1)}/5), mit ${deltaMood.toFixed(1)} Punkten Unterschied.`,
    phaseSymptomPeakTitle: "Symptomhöhepunkt einer Phase",
    phaseSymptomPeakDescription: (
      phase: string,
      symptom: string,
      percentage: number,
      totalDays: number,
    ) =>
      `${symptom} tritt in der Phase „${phase}“ am häufigsten auf: an ${percentage.toFixed(0)}% von ${totalDays} erfassten Tagen.`,
    shortLutealTitle: "Kurze Lutealphase",
    shortLutealValue: (averageDays: number) =>
      `Ø ${averageDays.toFixed(1)} T.`,
    shortLutealDescription: (count: number) =>
      `Beobachtete Lutealphase unter 10 Tagen in ${count} aktuellen Zyklen. Typisch sind 11-14 Tage. Eine kurze Lutealphase kann die Empfängnis beeinflussen — sprechen Sie das mit einer Fachperson ab.`,
    seasonLabels: {
      winter: "Winter",
      spring: "Frühling",
      summer: "Sommer",
      autumn: "Herbst",
    },
    daysValue: (value: string) => `${value} T.`,
  },
  advancedFertility: {
    title: "Erweiterte Fruchtbarkeit",
    subtitle:
      "Premium-Fruchtbarkeitssignale aus Ihrem lokalen BBT- und Zervixschleim-Verlauf.",
    observedLutealTitle: "Beobachtete Lutealphase",
    observedLutealDescription: (count: number, value: string) =>
      `Signalbasierter Durchschnitt aus ${count} letzten Zyklen: ${value} T.`,
    lutealConsistencyTitle: "Lutealkonstanz",
    lutealConsistencyStableValue: "Konstant",
    lutealConsistencyVariableValue: "Etwas variabel",
    lutealConsistencyStrongValue: "Variabel",
    lutealConsistencyDescription: (
      count: number,
      minDays: number,
      maxDays: number,
      spreadDays: number,
    ) =>
      `Beobachtete Lutealtage lagen in ${count} Zyklen zwischen ${minDays} und ${maxDays} T. (${spreadDays.toFixed(1)} T. Spannweite).`,
    signalCoverageTitle: "Signalabdeckung",
    signalCoverageValue: (count: number, total: number) => `${count}/${total} Zyklen`,
    signalCoverageDescription: (count: number, total: number) =>
      `Fruchtbarer Schleim oder ein Temperaturanstieg erschien in ${count} Ihrer letzten ${total} abgeschlossenen Zyklen.`,
    thermalShiftTitle: "Temperaturanstieg",
    thermalShiftConfirmedValue: "Bestätigt",
    thermalShiftBuildingValue: "Im Aufbau",
    thermalShiftConfirmedDescription: (
      rise: string,
      unit: string,
      count: number,
    ) => `Der aktuelle Zyklus zeigt einen stabilen Anstieg von +${rise} ${unit} über ${count} Messungen.`,
    thermalShiftBuildingDescription: (
      rise: string,
      unit: string,
      count: number,
    ) => `Ein möglicher Anstieg von +${rise} ${unit} zeichnet sich über ${count} Messungen ab.`,
    ovulationConfirmationTitle: "Ovulationsbestätigung",
    ovulationConfirmationConfirmedValue: "Signale stimmen überein",
    ovulationConfirmationBuildingValue: "Signale bauen sich auf",
    ovulationConfirmationDescription: (date: string, gapDays: number) =>
      gapDays === 0
        ? `Zervixschleim vom Höhepunkt-Typ und der jüngste Temperaturanstieg wurden beide am ${date} erfasst.`
        : `Zervixschleim vom Höhepunkt-Typ wurde am ${date} erfasst, und der jüngste Temperaturanstieg folgte ${gapDays} T. später.`,
    ovulationConfirmationConfirmedHint:
      "Das bedeutet meist, dass der Eisprung wahrscheinlich gerade stattgefunden hat und das fruchtbare Fenster sich schließen könnte.",
    ovulationConfirmationBuildingHint:
      "Messen Sie in den nächsten 1-2 Morgen weiter die BBT, um zu sehen, ob daraus ein bestätigter Anstieg wird.",
    lhPeakTitle: "LH-Peak",
    lhPeakLoggedValue: "Peak erfasst",
    lhPeakAlignedValue: "Peak + Temperaturanstieg",
    lhPeakLoggedDescription: (date: string) =>
      `Ein LH-Test mit Peak wurde am ${date} erfasst.`,
    lhPeakAlignedDescription: (date: string, gapDays: number) =>
      gapDays === 0
        ? `Ein LH-Test mit Peak und der jüngste Temperaturanstieg wurden beide am ${date} erfasst.`
        : `Ein LH-Test mit Peak wurde am ${date} erfasst, und der jüngste Temperaturanstieg folgte ${gapDays} T. später.`,
    lhPeakLoggedHint:
      "Ein LH-Peak liegt oft nahe an den fruchtbarsten Tagen. Messen Sie in den nächsten 1-3 Morgen weiter die BBT.",
    lhPeakAlignedHint:
      "LH-Peak plus späterer Temperaturanstieg deutet darauf hin, dass die fruchtbarsten Tage wahrscheinlich gerade vorbei sind.",
    daysValue: (value: string) => `${value} T.`,
    thermalShiftConfirmedHint:
      "Ein stabiler Anstieg bedeutet meist, dass der Eisprung vor Kurzem stattgefunden haben könnte. Messen Sie weiter, um zu bestätigen, dass die Werte erhöht bleiben.",
    thermalShiftBuildingHint:
      "Messen Sie die BBT noch 2-3 Morgen weiter, bevor Sie dies als bestätigten Anstieg werten.",
  },
  personalForecasts: {
    title: "Persönliche Vorhersagen",
    subtitle:
      "Premium-Hinweise dazu, was Ihr wiederkehrendes Symptom-Timing als Nächstes andeutet.",
    aroundNowValue: "Etwa jetzt",
    inDaysValue: (days: number) => (days === 1 ? "In 1 Tag" : `In ${days} Tagen`),
    inDayRangeValue: (start: number, end: number) => `In ${start}-${end} Tagen`,
    descriptionSingle: (day: number) => `Meist um Zyklustag ${day}.`,
    descriptionRange: (start: number, end: number) =>
      `Meist um die Zyklustage ${start}-${end}.`,
  },
  extendedReports: {
    title: "Erweiterte Berichte",
    subtitle: "Vergleichen Sie Ihre letzten abgeschlossenen Zyklen nebeneinander.",
    summary: (count: number, minDays: number, maxDays: number) =>
      `${count} abgeschlossene Zyklen. Bereich ${minDays}-${maxDays} T.`,
    rowTitle: (date: string) => `Beginn ${date}`,
    cycleLengthLabel: (days: number) => `Zyklus ${days} T.`,
    periodLengthLabel: (days: number) => `Periode ${days} T.`,
    comparisonLabels: {
      longer: "Länger als Ihr übliches Muster",
      shorter: "Kürzer als Ihr übliches Muster",
      variable: "Innerhalb eines variablen Musters",
    },
  },
  premiumLock: {
    eyebrowLabel: "Premium",
    ctaLabel: "Ovumcy Cloud öffnen",
    advancedInsights: {
      title: "Erweiterte Einblicke",
      description:
        "Gewichtete Durchschnitte, Drift-Erkennung, Warnungen bei untypischen Zyklen, saisonale Muster und persönliche Vorhersagen aus Ihrem Verlauf.",
    },
    advancedFertility: {
      title: "Erweiterte Fruchtbarkeit",
      description:
        "Erfassen Sie LH-Tests, BBT-Temperaturanstiege, Eisprungbestätigung, Konsistenz der Lutealphase und LH-Peak-Signale.",
    },
    extendedReports: {
      title: "Erweiterte Berichte",
      description:
        "Vergleichen Sie abgeschlossene Zyklen Seite an Seite mit Länge, Periode und Variationskennzeichnung.",
    },
  },
  reliabilityLabels: {
    early: "Frühe Schätzung",
    building: "Muster entsteht",
    stable: "Stabileres Muster",
    variable: "Variables Muster",
  },
  reliabilitySample: (count: number) =>
    `Basierend auf ${count} abgeschlossenen Zyklen.`,
  reliabilitySampleRecent: (count: number) =>
    `Basierend auf den letzten ${count} abgeschlossenen Zyklen.`,
  reliabilityHint:
    "Mehr abgeschlossene Zyklen machen den vorhergesagten Bereich stabiler.",
  reliabilityHintVariable:
    "Vorhersagen können stärker schwanken, wenn sich die Zykluslänge von Zyklus zu Zyklus verändert.",
  phaseLabels: {
    unknown: "Unbekannt",
    menstrual: "Menstruell",
    follicular: "Follikulär",
    fertile: "Fruchtbar",
    ovulation: "Eisprung",
    luteal: "Luteal",
  },
  phaseIcons: statsCopyEn.phaseIcons,
};

const statsCopyFr: StatsCopy = {
  title: "Analyses",
  subtitle:
    "Observez comment la durée du cycle, les phases et les facteurs enregistrés évoluent au fil du temps.",
  noData: "-",
  dataNotice:
    "Les données sont encore limitées. La vue d'ensemble sera plus nette à mesure que vous enregistrez plus de cycles.",
  emptyTitle: "Continuez à enregistrer pour débloquer les analyses",
  emptyBodyZero:
    "Complétez 3 cycles pour débloquer les analyses. Commencez par saisir le premier jour de vos prochaines règles.",
  emptyBodyOne:
    "Les analyses se débloquent après 3 cycles terminés. Continuez à saisir le premier jour de vos règles.",
  emptyProgressHint:
    "Les prédictions deviennent plus claires après au moins 3 cycles terminés.",
  emptyActionLabel: "Noter aujourd'hui pour aller plus vite",
  completedCyclesProgress: (count: number) => `Cycle ${count} sur 3 terminé`,
  completedCyclesCount: (count: number) =>
    count < 2 ? `${count} cycle terminé` : `${count} cycles terminés`,
  irregularNotice: (minDays: number, maxDays: number) =>
    `Vos cycles varient entre ${minDays} et ${maxDays} jours. C'est un rythme irrégulier. Les prédictions restent approximatives.`,
  irregularRecommendation:
    "Pensez à activer le mode cycle irrégulier dans les réglages.",
  ageVariabilityHint:
    "Après 45 ans, les cycles deviennent souvent moins prévisibles. Si deux cycles consécutifs diffèrent de 7 jours ou plus en durée et que cela se reproduit dans les 10 cycles suivants, cela peut être un signe précoce de périménopause — pensez à en parler à un·e professionnel·le de santé.",
  dataDrivenRangeHint:
    "Votre prédiction s'affiche en plage pour refléter la variabilité naturelle de la durée de votre cycle.",
  shortCycleNotice:
    "Plusieurs de vos cycles récents durent moins de 24 jours. Des cycles aussi courts sont moins fréquents — pensez à en parler à un médecin.",
  longCycleNotice:
    "Plusieurs de vos cycles récents durent plus de 45 jours. Des cycles aussi longs sont moins fréquents et peuvent avoir de nombreuses causes — pensez à en parler à un médecin.",
  lastCycleLength: "Dernier cycle",
  lastPeriodLength: "Règles",
  currentPhase: "Phase · estimation",
  currentCycleDayValue: (day: number) => `Jour ${day} du cycle`,
  predictionReliability: "Fiabilité de la prédiction",
  factsOnlyTitle: "Seulement les faits",
  factsOnlyValue: "Prédictions désactivées",
  factsOnlyHint:
    "Ce mode garde la page centrée sur l'historique enregistré plutôt que sur des estimations.",
  mucusFertilityTitle: "Fertilité élevée",
  mucusFertilityValue: "Signal de glaire",
  mucusFertilityDescription: (date: string) =>
    `Une glaire de type pic a été enregistrée le ${date}.`,
  cycleLengthCard: "Durée du cycle",
  cycleRange: "Plage",
  averageLabel: "Moyenne",
  medianLabel: "médiane",
  cycleRangeSummary: (minDays: number, maxDays: number) =>
    `De ${minDays} à ${maxDays} jours`,
  daysShort: "j",
  daysValue: (days: number) => `${days} j`,
  factorContextTitle: "Facteurs récents du cycle",
  factorContextWindow: (days: number) =>
    `Enregistrés au cours des ${days} derniers jours.`,
  factorContextHint:
    "Ces étiquettes peuvent apporter du contexte quand le rythme semble moins régulier, mais elles ne prouvent pas une cause médicale.",
  factorPatternLabels: {
    longer: "Facteurs vus plus souvent dans les cycles plus longs",
    shorter: "Facteurs vus plus souvent dans les cycles plus courts",
    variable: "Facteurs vus dans des cycles variables",
  },
  factorRecentCyclesTitle: "Contexte des cycles récents",
  factorCycleLength: (days: number) => `Cycle de ${days} jours`,
  factorCycleDates: (start: string, end: string) => `${start} à ${end}`,
  factorCycleKinds: {
    longer: "Plus long que votre médiane habituelle",
    shorter: "Plus court que votre médiane habituelle",
    variable: "Dans un schéma variable",
  },
  cycleTrend: "Tendance du cycle",
  recentCycles: "Cycles récents",
  recentCyclesSubtitle:
    "Vos derniers cycles terminés, du plus récent au plus ancien.",
  noCycleData: "Pas encore d'historique de cycles terminés.",
  noShiftTag: "pas de montée",
  noShiftRowLabel:
    "La température a été relevée la plupart des jours de ce cycle et ne montre aucune montée confirmée.",
  noShiftNote:
    "Pas de montée : la température a été relevée la plupart des jours de ce cycle et la vérification n'a trouvé aucune montée durable. Ce cycle est exclu de l'estimation de votre phase lutéale et ses phases estimées ne sont pas dessinées. Cela décrit uniquement vos relevés enregistrés.",
  cycleStack: {
    title: "Vos derniers cycles, côte à côte",
    subtitle:
      "Une ligne par cycle terminé, à la même échelle : une ligne plus longue est un cycle plus long.",
    truncated:
      "Un cycle plus long que l'échelle est coupé au bord : lisez la durée de cette ligne sur le nombre affiché à côté.",
    count: (shown: number, total: number) => `${shown} cycles affichés sur ${total} terminés.`,
    hiddenNote:
      "Les cycles plus anciens ne sont pas affichés ; ceux qui sont inhabituellement courts ou longs n'apparaissent donc pas ici.",
    length: (days: number) => `${days} j`,
    rowSummary: (date: string, length: number, period: number, logged: number) =>
      `Cycle commencé le ${date}. Durée : ${length} j. Règles : ${period} j. Jours avec une saisie : ${logged}.`,
    rowFertile: (start: number, end: number) =>
      `Fenêtre fertile estimée : du jour ${start} au jour ${end}.`,
    rowNoShift:
      "La température a été relevée la plupart des jours de ce cycle et ne montre aucune montée confirmée.",
    noShiftTag: "pas de montée",
    noShiftNote:
      "Pas de montée : la température a été relevée la plupart des jours du cycle et la vérification n'a trouvé aucune montée durable. Un tel cycle est exclu de l'estimation de votre phase lutéale et ses phases estimées ne sont pas dessinées. Cela décrit uniquement vos relevés enregistrés.",
    legendPeriod: "Règles",
    legendFertile: "Fenêtre fertile estimée",
    legendOther: "Autres jours",
    legendLogged: "Jour avec une saisie",
    legendEstimate:
      "Les phases et la fenêtre fertile sont estimées à partir de la durée des cycles, pas mesurées.",
  },
  chartActualLabel: "Jours du cycle",
  chartAverageLabel: "Moyenne",
  symptomFrequency: "Fréquence des symptômes",
  symptomFrequencySummary: (count: number) =>
    count <= 1 ? `${count} jour` : `${count} jours`,
  noSymptomData: "Pas encore d'historique de symptômes enregistrés.",
  lastCycleSymptomsTitle: "Symptômes du dernier cycle",
  lastCycleSymptomsSubtitle:
    "Ce qui est apparu le plus souvent dans votre dernier cycle terminé.",
  noCycleSymptomData:
    "Pas encore de données de symptômes dans le dernier cycle terminé.",
  symptomPatternsTitle: "Schémas des symptômes",
  symptomPatternsSubtitle:
    "Schémas issus du moment récurrent des symptômes à travers les cycles terminés.",
  symptomPatternDay: (day: number) =>
    `Habituellement autour du jour ${day} du cycle`,
  symptomPatternDays: (start: number, end: number) =>
    `Habituellement autour des jours ${start} à ${end} du cycle`,
  phaseMoodTitle: "Humeur selon la phase",
  phaseMoodSubtitle:
    "Humeur moyenne enregistrée selon les phases de votre cycle.",
  phaseMoodEmpty: "Aucune entrée d'humeur pour cette phase pour le moment.",
  phaseMoodCount: (count: number) =>
    count <= 1 ? `${count} jour enregistré` : `${count} jours enregistrés`,
  phaseSymptomsTitle: "Symptômes selon la phase",
  phaseSymptomsSubtitle:
    "Les symptômes que vous avez le plus souvent enregistrés dans chaque phase.",
  phaseSymptomsEmpty:
    "Pas encore de schéma répété de symptômes dans cette phase.",
  phaseSymptomsDays: (count: number) =>
    count <= 1
      ? `${count} jour enregistré dans cette phase`
      : `${count} jours enregistrés dans cette phase`,
  sexActivityTitle: "Rapports enregistrés par jour du cycle",
  sexActivitySubtitle:
    "Jours où vous avez noté un rapport dans des cycles terminés, regroupés par jour du cycle. Seul ce que vous avez enregistré est compté.",
  sexActivitySummary: (count: number) =>
    count <= 1 ? `${count} jour enregistré dans des cycles terminés` : `${count} jours enregistrés dans des cycles terminés`,
  sexActivityCycles: (count: number) => `Cycles terminés : ${count}`,
  sexActivityDaysRange: (start: number, end: number) => `Jours ${start}–${end}`,
  sexActivityDaysOpen: (start: number) => `Jour ${start} et après`,
  sexActivityBucketDays: (count: number) =>
    count <= 1 ? `${count} jour` : `${count} jours`,
  sexActivitySplit: (
    protectedLabel: string,
    protectedCount: number,
    unprotectedLabel: string,
    unprotectedCount: number,
  ) => `${protectedLabel} : ${protectedCount} · ${unprotectedLabel} : ${unprotectedCount}`,
  sexActivityNote:
    "Un décompte de vos propres saisies. Il n'estime pas la probabilité de grossesse et n'est pas une méthode de contraception.",
  sexActivityEmpty:
    "Pas encore assez de données : cette vue nécessite quelques cycles terminés avec des jours de rapport notés.",
  historyStatementsTitle: "Ce que montre votre historique",
  historyStatementsSubtitle:
    "Des constats tirés des jours que vous avez enregistrés. Ils décrivent vos données, pas une cause.",
  statementCycleTrendShorter: (days: number) =>
    `Vos cycles récents sont plus courts d'environ ${days} ${days <= 1 ? "jour" : "jours"} que les précédents.`,
  statementCycleTrendLonger: (days: number) =>
    `Vos cycles récents sont plus longs d'environ ${days} ${days <= 1 ? "jour" : "jours"} que les précédents.`,
  statementCycleTrendSteady: (count: number) =>
    `La durée de votre cycle est restée stable sur ${count} ${count <= 1 ? "cycle terminé" : "cycles terminés"}.`,
  statementCycleTrendWindow: (count: number) =>
    `Comparaison sur ${count} ${count <= 1 ? "cycle terminé" : "cycles terminés"}.`,
  statementSymptomRecurrence: (count: number, total: number) =>
    `Enregistré dans ${count} sur ${total} ${total <= 1 ? "phase enregistrée" : "phases enregistrées"}.`,
  bbtTitle: "Tendance TB",
  bbtTableToggle: "Mesures sous forme de tableau",
  cycleTableToggle: "Durées des cycles sous forme de tableau",
  bbtNeedReadings: (required: number, count: number) =>
    `Le graphique nécessite au moins ${required} mesures sur ce cycle ; ${count} ${count <= 1 ? "enregistrée" : "enregistrées"} pour l'instant.`,
  bbtUnitCelsius: "°C",
  bbtUnitFahrenheit: "°F",
  bbtCaption:
    "La TB apparaît seulement quand vous la suivez. Les mesures restent locales et ne sont affichées que pour le cycle en cours.",
  bbtCoverlineLabel: "Ligne de couverture",
  bbtShiftRule: {
    standard: "Montée confirmée par la règle de base : trois relevés au-dessus de la ligne de couverture, le troisième d'au moins 0,2 °C (0,36 °F).",
    fourth_reading: "Montée confirmée par l'exception du quatrième relevé : le troisième dépassait la ligne de couverture de moins de 0,2 °C (0,36 °F), et un quatrième relevé au-dessus a confirmé la montée.",
    one_dip: "Montée confirmée par l'exception d'une baisse : un relevé pendant la montée est retombé sur la ligne de couverture ou en dessous et n'a pas été compté ; les suivants sont restés au-dessus, le dernier d'au moins 0,2 °C (0,36 °F).",
  },
  bbtProbableOvulationLabel: "Ovulation probable",
  bbtExcludedOutOfRange: "hors de la plage d'analyse",
  bbtExcludedDisturbed: "maladie, sommeil perturbé ou alcool",
  bbtExcludedManual: "exclue par vous",
  bbtExcludedNote: (low: string, high: string) =>
    `Les mesures entre crochets ne sont pas prises en compte pour détecter une hausse de température : valeurs inférieures à ${low} ou supérieures à ${high}, jours marqués « Maladie », « Sommeil perturbé » ou « Alcool », et celles que vous avez exclues. Elles restent dans vos données.`,
  bbtOverlayToggle: "Afficher le cycle précédent",
  bbtOverlayNote:
    "Les repères pointillés montrent vos relevés du cycle précédent aux mêmes jours du cycle, à titre de comparaison uniquement. Ce n'est pas une prévision pour ce cycle.",
  bbtOverlayPreviousLabel: "Cycle précédent",
  bbtFarFromUsual: (time: string, usual: string) => `mesurée à ${time}, habituellement ${usual}`,
  bbtNewThermometer: "nouveau thermomètre",
  cycleHistory: {
    title: "Historique des cycles",
    subtitle:
      "Chaque cycle terminé tel que vous l’avez enregistré, du plus récent au plus ancien. Il décrit des cycles passés et ne prédit rien.",
    caption:
      "Cycles terminés : date de début, durée et ce que montraient les températures enregistrées.",
    start: "Début",
    length: "Durée",
    shift: "Montée de température",
    luteal: "Phase lutéale (estimation)",
    excluded: "Mesures exclues",
    details: "Notes de mesure",
    shiftStandard: "Confirmée (règle standard)",
    shiftFourthReading: "Confirmée (exception de la quatrième mesure)",
    shiftOneDip: "Confirmée (exception d’un creux)",
    shiftNone: "Pas de montée",
    shiftNotAssessable: "Non évaluable (trop peu de mesures)",
    newThermometer: (day: number) => `Nouveau thermomètre à partir du jour ${day}`,
    farFromUsual: (count: number) =>
      `${count} ${count <= 1 ? "mesure" : "mesures"} loin de l’heure habituelle`,
    bbtNote:
      "La montée est lue par la même vérification que le graphique de température. La phase lutéale compte les jours après l’ovulation estimée, la veille de la première mesure plus haute, et n’apparaît que là où une montée a été confirmée. Les mesures exclues restent dans vos données.",
  },
  advancedInsights: {
    title: "Analyses avancées",
    subtitle: "Schémas premium calculés uniquement à partir de votre historique local récent.",
    weightedAverageTitle: "Moyenne pondérée",
    weightedAverageDescription: (count: number) =>
      `Les cycles récents comptent davantage sur les ${count} derniers cycles terminés.`,
    patternDriftTitle: "Dérive du schéma",
    patternDriftStableValue: "Rythme stable",
    patternDriftDriftingValue: "Dérive légère",
    patternDriftStrongValue: "Dérive marquée",
    patternDriftStableDescription: (recent: number, baseline: number) =>
      `Moyenne récente ${recent.toFixed(1)} j contre base ${baseline.toFixed(1)} j.`,
    patternDriftDescription: (
      delta: number,
      recent: number,
      baseline: number,
    ) =>
      `Moyenne récente ${recent.toFixed(1)} j contre base ${baseline.toFixed(1)} j (${delta > 0 ? "+" : ""}${delta.toFixed(1)} j).`,
    anomalousCycleTitle: "Cycle inhabituel",
    anomalousCycleLongerValue: "Plus long que d'habitude",
    anomalousCycleShorterValue: "Plus court que d'habitude",
    anomalousCycleDescription: (
      cycleLength: number,
      baselineLength: number,
      deltaDays: number,
    ) =>
      `Dernier cycle terminé ${cycleLength} j au lieu de ${baselineLength.toFixed(1)} j attendus (${deltaDays > 0 ? "+" : ""}${deltaDays.toFixed(1)} j).`,
    seasonalPatternTitle: "Tendance saisonnière",
    seasonalPatternDescription: (
      longestSeason: string,
      longestAverage: number,
      shortestSeason: string,
      shortestAverage: number,
      deltaDays: number,
    ) =>
      `Vos cycles paraissent les plus longs en ${longestSeason} (${longestAverage.toFixed(1)} j) et les plus courts en ${shortestSeason} (${shortestAverage.toFixed(1)} j), avec un écart de ${deltaDays.toFixed(1)} j.`,
    phaseMoodContrastTitle: "Contraste d’humeur par phase",
    phaseMoodContrastValue: (bestPhase: string, worstPhase: string) =>
      `${bestPhase} vs ${worstPhase}`,
    phaseMoodContrastDescription: (
      bestPhase: string,
      bestAverageMood: number,
      worstPhase: string,
      worstAverageMood: number,
      deltaMood: number,
    ) =>
      `L’humeur moyenne est la plus haute en ${bestPhase} (${bestAverageMood.toFixed(1)}/5) et la plus basse en ${worstPhase} (${worstAverageMood.toFixed(1)}/5), soit ${deltaMood.toFixed(1)} point d’écart.`,
    phaseSymptomPeakTitle: "Pic de symptôme par phase",
    phaseSymptomPeakDescription: (
      phase: string,
      symptom: string,
      percentage: number,
      totalDays: number,
    ) =>
      `${symptom} apparaît le plus souvent pendant la phase ${phase}, sur ${percentage.toFixed(0)}% de ${totalDays} jours suivis.`,
    shortLutealTitle: "Phase lutéale courte",
    shortLutealValue: (averageDays: number) =>
      `Moy. ${averageDays.toFixed(1)} j`,
    shortLutealDescription: (count: number) =>
      `Phase lutéale observée inférieure à 10 jours sur ${count} cycles récents. La durée typique est de 11 à 14 jours. Une phase lutéale courte peut affecter la conception — pensez à en parler à un·e professionnel·le de santé.`,
    seasonLabels: {
      winter: "hiver",
      spring: "printemps",
      summer: "été",
      autumn: "automne",
    },
    daysValue: (value: string) => `${value} j`,
  },
  advancedFertility: {
    title: "Fertilité avancée",
    subtitle:
      "Signaux premium de fertilité issus de votre historique local de TB et de glaire cervicale.",
    observedLutealTitle: "Phase lutéale observée",
    observedLutealDescription: (count: number, value: string) =>
      `Moyenne dérivée du signal sur ${count} ${count <= 1 ? "cycle récent" : "cycles récents"} : ${value} j.`,
    lutealConsistencyTitle: "Régularité lutéale",
    lutealConsistencyStableValue: "Régulière",
    lutealConsistencyVariableValue: "Légère variation",
    lutealConsistencyStrongValue: "Variable",
    lutealConsistencyDescription: (
      count: number,
      minDays: number,
      maxDays: number,
      spreadDays: number,
    ) =>
      `Les jours lutéaux observés vont de ${minDays} à ${maxDays} j sur ${count} cycles (${spreadDays.toFixed(1)} j d’écart).`,
    signalCoverageTitle: "Couverture des signaux",
    signalCoverageValue: (count: number, total: number) => `${count}/${total} cycles`,
    signalCoverageDescription: (count: number, total: number) =>
      `Une glaire fertile ou une hausse thermique est apparue dans ${count} de vos ${total} derniers cycles terminés.`,
    thermalShiftTitle: "Hausse thermique",
    thermalShiftConfirmedValue: "Confirmée",
    thermalShiftBuildingValue: "En cours",
    thermalShiftConfirmedDescription: (
      rise: string,
      unit: string,
      count: number,
    ) => `Le cycle actuel montre une hausse stable de +${rise} ${unit} sur ${count} ${count <= 1 ? "mesure" : "mesures"}.`,
    thermalShiftBuildingDescription: (
      rise: string,
      unit: string,
      count: number,
    ) => `Une possible hausse de +${rise} ${unit} se forme sur ${count} ${count <= 1 ? "mesure" : "mesures"}.`,
    ovulationConfirmationTitle: "Confirmation de l’ovulation",
    ovulationConfirmationConfirmedValue: "Signaux alignés",
    ovulationConfirmationBuildingValue: "Signaux en cours",
    ovulationConfirmationDescription: (date: string, gapDays: number) =>
      gapDays === 0
        ? `La glaire de type pic et la dernière hausse thermique ont été enregistrées le ${date}.`
        : `Une glaire de type pic a été enregistrée le ${date}, puis la dernière hausse thermique a suivi ${gapDays} j plus tard.`,
    ovulationConfirmationConfirmedHint:
      "Cela signifie généralement que l’ovulation a probablement eu lieu récemment et que la fenêtre fertile est peut-être en train de se refermer.",
    ovulationConfirmationBuildingHint:
      "Continuez à enregistrer la TB pendant les 1-2 prochains matins pour voir si cela devient une hausse confirmée.",
    lhPeakTitle: "Pic LH",
    lhPeakLoggedValue: "Pic enregistré",
    lhPeakAlignedValue: "Pic + hausse thermique",
    lhPeakLoggedDescription: (date: string) =>
      `Un test LH au pic a été enregistré le ${date}.`,
    lhPeakAlignedDescription: (date: string, gapDays: number) =>
      gapDays === 0
        ? `Un test LH au pic et la dernière hausse thermique ont été enregistrés le ${date}.`
        : `Un test LH au pic a été enregistré le ${date}, puis la dernière hausse thermique a suivi ${gapDays} j plus tard.`,
    lhPeakLoggedHint:
      "Un pic LH tombe souvent près des jours les plus fertiles. Continuez à enregistrer la TB pendant les 1-3 prochains matins.",
    lhPeakAlignedHint:
      "Un pic LH suivi d’une hausse thermique suggère que les jours les plus fertiles viennent probablement de passer.",
    daysValue: (value: string) => `${value} j`,
    thermalShiftConfirmedHint:
      "Une hausse durable signifie souvent que l’ovulation a peut-être eu lieu récemment. Continuez à enregistrer pour vérifier qu’elle reste élevée.",
    thermalShiftBuildingHint:
      "Continuez à enregistrer la TB encore 2-3 matins avant de traiter cela comme une hausse confirmée.",
  },
  personalForecasts: {
    title: "Prévisions personnelles",
    subtitle:
      "Indices premium sur ce que le timing répété de vos symptômes peut annoncer ensuite.",
    aroundNowValue: "Autour de maintenant",
    inDaysValue: (days: number) => (days <= 1 ? "Dans 1 jour" : `Dans ${days} jours`),
    inDayRangeValue: (start: number, end: number) => `Dans ${start}-${end} jours`,
    descriptionSingle: (day: number) =>
      `Habituellement vers le jour ${day} du cycle.`,
    descriptionRange: (start: number, end: number) =>
      `Habituellement vers les jours ${start}-${end} du cycle.`,
  },
  extendedReports: {
    title: "Rapports étendus",
    subtitle: "Comparez vos derniers cycles terminés côte à côte.",
    summary: (count: number, minDays: number, maxDays: number) =>
      `${count} ${count <= 1 ? "cycle terminé" : "cycles terminés"}. Plage ${minDays}-${maxDays} j.`,
    rowTitle: (date: string) => `Début ${date}`,
    cycleLengthLabel: (days: number) => `Cycle ${days} j`,
    periodLengthLabel: (days: number) => `Règles ${days} j`,
    comparisonLabels: {
      longer: "Plus long que votre schéma habituel",
      shorter: "Plus court que votre schéma habituel",
      variable: "Dans un schéma variable",
    },
  },
  premiumLock: {
    eyebrowLabel: "Premium",
    ctaLabel: "Ouvrir Ovumcy Cloud",
    advancedInsights: {
      title: "Analyses avancées",
      description:
        "Moyennes pondérées, détection de dérive, alertes de cycles atypiques, schémas saisonniers et prévisions personnelles selon votre historique.",
    },
    advancedFertility: {
      title: "Fertilité avancée",
      description:
        "Suivez les tests LH, les hausses thermiques de TB, la confirmation d'ovulation, la régularité de la phase lutéale et les pics de LH.",
    },
    extendedReports: {
      title: "Rapports étendus",
      description:
        "Comparez côte à côte chaque cycle terminé : durée, règles et étiquettes de variation.",
    },
  },
  reliabilityLabels: {
    early: "Estimation précoce",
    building: "Schéma en cours",
    stable: "Schéma plus stable",
    variable: "Schéma variable",
  },
  reliabilitySample: (count: number) =>
    `Basé sur ${count} ${count <= 1 ? "cycle terminé" : "cycles terminés"}.`,
  reliabilitySampleRecent: (count: number) =>
    `Basé sur ${count <= 1 ? "le dernier cycle terminé" : `les ${count} derniers cycles terminés`}.`,
  reliabilityHint:
    "Plus il y a de cycles terminés, plus la plage prédite devient stable.",
  reliabilityHintVariable:
    "Les prédictions peuvent varier davantage quand la durée du cycle change d'un cycle à l'autre.",
  phaseLabels: {
    unknown: "Inconnue",
    menstrual: "Menstruelle",
    follicular: "Folliculaire",
    fertile: "Fertile",
    ovulation: "Ovulation",
    luteal: "Lutéale",
  },
  phaseIcons: statsCopyEn.phaseIcons,
};

const statsCopyCatalog: Record<InterfaceLanguage, StatsCopy> = {
  en: statsCopyEn,
  ru: {
    title: "Аналитика",
    subtitle: "Смотрите, как со временем меняются длина цикла, фазы и записанные факторы.",
    noData: "-",
    dataNotice: "Данных пока мало. Картина станет точнее по мере записи новых циклов.",
    emptyTitle: "Продолжайте записи, чтобы открыть аналитику",
    emptyBodyZero:
      "Чтобы открыть аналитику, нужны 3 завершённых цикла. Начните с фиксации первого дня следующих месячных.",
    emptyBodyOne:
      "Чтобы открыть аналитику, нужно 3 завершённых цикла. Продолжайте отмечать первый день месячных.",
    emptyProgressHint: "Прогнозы становятся точнее как минимум после 3 завершённых циклов.",
    emptyActionLabel: "Записать сегодня, чтобы открыть быстрее",
    completedCyclesProgress: (count: number) => `Завершён цикл ${count} из 3`,
    completedCyclesCount: (count: number) =>
      `${count} ${ruPlural(count, "завершённый цикл", "завершённых цикла", "завершённых циклов")}`,
    irregularNotice: (minDays: number, maxDays: number) =>
      `Ваши циклы варьируются от ${minDays} до ${maxDays} ${ruDayWordGenitive(maxDays)}. Это нерегулярный ритм. Прогнозы приблизительны.`,
    irregularRecommendation: "Подумайте о включении режима нерегулярного цикла в настройках.",
    ageVariabilityHint:
      "После 45 лет циклы часто становятся менее предсказуемыми. Если длина двух соседних циклов различается на 7 и более дней и это повторяется в течение следующих 10 циклов, это может быть ранним признаком перименопаузы — стоит обсудить это с врачом.",
    dataDrivenRangeHint:
      "Прогноз показан диапазоном, который отражает вариативность длины Вашего цикла.",
    shortCycleNotice:
      "Несколько Ваших недавних циклов короче 24 дней. Такие короткие циклы встречаются реже — возможно, стоит обсудить это с врачом.",
    longCycleNotice:
      "Несколько Ваших недавних циклов длиннее 45 дней. Такие длинные циклы встречаются реже и могут иметь разные причины — возможно, стоит обсудить это с врачом.",
    lastCycleLength: "Последний цикл",
    lastPeriodLength: "Месячные",
    currentPhase: "Фаза · оценка",
    currentCycleDayValue: (day: number) => `${day}-й день цикла`,
    predictionReliability: "Надёжность прогноза",
    factsOnlyTitle: "Только факты",
    factsOnlyValue: "Прогнозы выключены",
    factsOnlyHint:
      "Этот режим держит страницу сфокусированной на записанной истории, а не на оценках.",
    mucusFertilityTitle: "Высокая фертильность",
    mucusFertilityValue: "Сигнал по слизи",
    mucusFertilityDescription: (date: string) =>
      `Слизь пикового типа была отмечена ${date}`,
    cycleLengthCard: "Длина цикла",
    cycleRange: "Диапазон",
    averageLabel: "Среднее",
    medianLabel: "медиана",
    cycleRangeSummary: (minDays: number, maxDays: number) =>
      `От ${minDays} до ${maxDays} ${ruDayWordGenitive(maxDays)}`,
    daysShort: "д.",
    daysValue: (days: number) => `${days} д.`,
    factorContextTitle: "Недавние факторы цикла",
    factorContextWindow: (days: number) => `Отмечено за последние ${days} ${ruDayWord(days)}.`,
    factorContextHint:
      "Эти теги могут дать контекст, когда ритм цикла выглядит менее устойчивым, но они не доказывают медицинскую причину.",
    factorPatternLabels: {
      longer: "Факторы, чаще встречающиеся в более длинных циклах",
      shorter: "Факторы, чаще встречающиеся в более коротких циклах",
      variable: "Факторы, встречающиеся при вариативных циклах",
    },
    factorRecentCyclesTitle: "Контекст последних циклов",
    factorCycleLength: (days: number) => `${days}-дневный цикл`,
    factorCycleDates: (start: string, end: string) => `${start} — ${end}`,
    factorCycleKinds: {
      longer: "Длиннее Вашей обычной медианы",
      shorter: "Короче Вашей обычной медианы",
      variable: "В пределах вариативного паттерна",
    },
    cycleTrend: "Тренд цикла",
    recentCycles: "Последние циклы",
    recentCyclesSubtitle: "Ваши последние завершённые циклы, сначала новые.",
    noCycleData: "Пока нет истории завершённых циклов.",
    noShiftTag: "без подъёма",
    noShiftRowLabel:
      "Температура в этом цикле записана в большинство дней и не показывает подтверждённого подъёма.",
    noShiftNote:
      "Без подъёма: температура в этом цикле записана в большинство дней, и проверка не нашла устойчивого подъёма. Такой цикл не учитывается в оценке Вашей лютеиновой фазы, и его предполагаемые фазы не рисуются. Это описывает только Ваши записанные значения.",
    cycleStack: {
      title: "Ваши последние циклы рядом",
      subtitle:
        "Одна строка — один завершённый цикл, в общем масштабе: строка длиннее — цикл длиннее.",
      truncated:
        "Цикл длиннее шкалы обрезается по краю: длину такой строки смотрите по числу рядом.",
      count: (shown: number, total: number) =>
        `Показано циклов: ${shown} из ${total} завершённых.`,
      hiddenNote:
        "Более ранние циклы не показаны, поэтому необычно короткие или длинные среди них здесь не видны.",
      length: (days: number) => `${days} дн.`,
      rowSummary: (date: string, length: number, period: number, logged: number) =>
        `Цикл с ${date}. Длина: ${length} дн. Менструация: ${period} дн. Дней с записью: ${logged}.`,
      rowFertile: (start: number, end: number) =>
        `Предполагаемое фертильное окно: с дня ${start} по день ${end}.`,
      rowNoShift:
        "Температура в этом цикле записана в большинство дней и не показывает подтверждённого подъёма.",
      noShiftTag: "без подъёма",
      noShiftNote:
        "Без подъёма: температура в цикле записана в большинство дней, и проверка не нашла устойчивого подъёма. Такой цикл не учитывается в оценке Вашей лютеиновой фазы, и его предполагаемые фазы не рисуются. Это описывает только Ваши записанные значения.",
      legendPeriod: "Менструация",
      legendFertile: "Предполагаемое фертильное окно",
      legendOther: "Остальные дни",
      legendLogged: "День с записью",
      legendEstimate:
        "Фазы и фертильное окно рассчитаны по длине циклов, а не измерены.",
    },
    chartActualLabel: "Дни цикла",
    chartAverageLabel: "Среднее",
    symptomFrequency: "Частота симптомов",
    symptomFrequencySummary: (count: number) =>
      `${count} ${ruDayWord(count)}`,
    noSymptomData: "Пока нет истории записанных симптомов.",
    lastCycleSymptomsTitle: "Симптомы последнего цикла",
    lastCycleSymptomsSubtitle: "Что чаще всего встречалось в Вашем последнем завершённом цикле.",
    noCycleSymptomData: "В последнем завершённом цикле пока нет данных о симптомах.",
    symptomPatternsTitle: "Паттерны симптомов",
    symptomPatternsSubtitle: "Симптомы, которые обычно повторяются в похожие дни цикла.",
    symptomPatternDay: (day: number) => `Обычно около ${day}-го дня цикла`,
    symptomPatternDays: (start: number, end: number) =>
      `Обычно около ${start}-${end}-го дня цикла`,
    phaseMoodTitle: "Настроение по фазам",
    phaseMoodSubtitle: "Среднее записанное настроение по фазам цикла.",
    phaseMoodEmpty: "Для этой фазы пока нет записей настроения.",
    phaseMoodCount: (count: number) => ruRecordedDayPhrase(count),
    phaseSymptomsTitle: "Симптомы по фазам",
    phaseSymptomsSubtitle: "Симптомы, которые Вы чаще всего отмечали в каждой фазе.",
    phaseSymptomsEmpty: "Для этой фазы пока нет повторяющегося паттерна симптомов.",
    phaseSymptomsDays: (count: number) => `${ruRecordedDayPhrase(count)} в этой фазе`,
    sexActivityTitle: "Отмеченный секс по дням цикла",
    sexActivitySubtitle:
      "Дни, когда Вы отмечали секс в завершённых циклах, сгруппированные по дню цикла. Учитывается только то, что Вы записали.",
    sexActivitySummary: (count: number) =>
      `${count} ${ruPlural(count, "отмеченный день", "отмеченных дня", "отмеченных дней")} в завершённых циклах`,
    sexActivityCycles: (count: number) => `Завершённых циклов: ${count}`,
    sexActivityDaysRange: (start: number, end: number) => `Дни ${start}–${end}`,
    sexActivityDaysOpen: (start: number) => `День ${start} и далее`,
    sexActivityBucketDays: (count: number) =>
      `${count} ${ruPlural(count, "день", "дня", "дней")}`,
    sexActivitySplit: (
      protectedLabel: string,
      protectedCount: number,
      unprotectedLabel: string,
      unprotectedCount: number,
    ) => `${protectedLabel}: ${protectedCount} · ${unprotectedLabel}: ${unprotectedCount}`,
    sexActivityNote:
      "Это подсчёт Ваших собственных записей. Он не оценивает вероятность беременности и не является методом контрацепции.",
    sexActivityEmpty:
      "Пока недостаточно данных: нужно несколько завершённых циклов с отмеченными днями секса.",
    historyStatementsTitle: "Что показывает Ваша история",
    historyStatementsSubtitle:
      "Наблюдения из отмеченных Вами дней. Они описывают записи, а не причину.",
    statementCycleTrendShorter: (days: number) =>
      `Недавние циклы примерно на ${days} ${ruDayWord(days)} короче предыдущих.`,
    statementCycleTrendLonger: (days: number) =>
      `Недавние циклы примерно на ${days} ${ruDayWord(days)} длиннее предыдущих.`,
    statementCycleTrendSteady: (count: number) =>
      `Длина цикла остаётся стабильной: сравнили ${count} ${ruCompletedCyclePhrase(count)}.`,
    statementCycleTrendWindow: (count: number) =>
      `Сравнили ${count} ${ruCompletedCyclePhrase(count)}.`,
    statementSymptomRecurrence: (count: number, total: number) =>
      `Отмечено в ${count} из ${total} ${ruPlural(total, "фазы", "фаз", "фаз")} с записями.`,
    bbtTitle: "Тренд БТТ",
    bbtTableToggle: "Измерения таблицей",
    cycleTableToggle: "Длины циклов таблицей",
    bbtNeedReadings: (required: number, count: number) =>
      `Для графика нужно не менее ${required} измерений в этом цикле; сейчас записано: ${count}.`,
    bbtUnitCelsius: "°C",
    bbtUnitFahrenheit: "°F",
    bbtCaption:
      "БТТ появляется только когда Вы её отслеживаете. Показания остаются локальными и показываются только для текущего цикла.",
    bbtCoverlineLabel: "Покровная линия",
    bbtShiftRule: {
      standard: "Подъём подтверждён основным правилом: три значения выше покровной линии, третье — не меньше чем на 0,2 °C (0,36 °F).",
      fourth_reading: "Подъём подтверждён исключением «четвёртое значение»: третье значение было выше покровной линии меньше чем на 0,2 °C (0,36 °F), и подъём подтвердило четвёртое значение выше неё.",
      one_dip: "Подъём подтверждён исключением «один провал»: одно значение внутри подъёма опустилось до покровной линии или ниже и не учитывалось; следующие остались выше неё, последнее — не меньше чем на 0,2 °C (0,36 °F).",
    },
    bbtProbableOvulationLabel: "Вероятная овуляция",
    bbtExcludedOutOfRange: "вне диапазона проверки",
    bbtExcludedDisturbed: "болезнь, сбой сна или алкоголь",
    bbtExcludedManual: "исключено Вами",
    bbtExcludedNote: (low: string, high: string) =>
      `Показания в скобках не учитываются при поиске температурного сдвига: значения ниже ${low} или выше ${high}, дни с отметкой «Болезнь», «Сбой сна» или «Алкоголь», а также показания, которые Вы исключили сами. В записях они остаются.`,
    bbtOverlayToggle: "Показать предыдущий цикл",
    bbtOverlayNote:
      "Точечные отметки — показания предыдущего цикла в те же дни цикла, только для сравнения. Это не прогноз для текущего цикла.",
    bbtOverlayPreviousLabel: "Предыдущий цикл",
    bbtFarFromUsual: (time: string, usual: string) => `измерено в ${time}, обычно в ${usual}`,
    bbtNewThermometer: "новый термометр",
    cycleHistory: {
      title: "История циклов",
      subtitle:
        "Каждый завершённый цикл так, как Вы его записали, сначала последние. Это описание прошлых циклов, а не прогноз.",
      caption:
        "Завершённые циклы: дата начала, длительность и что показали записанные температуры.",
      start: "Начало",
      length: "Длительность",
      shift: "Подъём температуры",
      luteal: "Лютеиновая фаза (оценка)",
      excluded: "Исключённые измерения",
      details: "Заметки об измерениях",
      shiftStandard: "Подтверждён (основное правило)",
      shiftFourthReading: "Подтверждён (исключение четвёртого измерения)",
      shiftOneDip: "Подтверждён (исключение одного провала)",
      shiftNone: "Без подъёма",
      shiftNotAssessable: "Не оценить (мало измерений)",
      newThermometer: (day: number) => `Новый термометр с дня ${day}`,
      farFromUsual: (count: number) =>
        `${count} ${ruPlural(count, "измерение", "измерения", "измерений")} далеко от обычного времени`,
      bbtNote:
        "Подъём определяется той же проверкой, что и на графике БТТ. Лютеиновая фаза — это дни после оценочной овуляции (дня перед первым повышенным измерением); она показана только там, где подъём подтверждён. Исключённые измерения остаются в Ваших записях.",
    },
    advancedInsights: {
      title: "Расширенная аналитика",
      subtitle: "Премиум-паттерны, рассчитанные только по Вашей недавней локальной истории циклов.",
      weightedAverageTitle: "Взвешенное среднее",
      weightedAverageDescription: (count: number) =>
        `Больший вес у ${count} ${ruPlural(count, "последнего завершённого цикла", "последних завершённых циклов", "последних завершённых циклов")}.`,
      patternDriftTitle: "Дрейф паттерна",
      patternDriftStableValue: "Стабильный ритм",
      patternDriftDriftingValue: "Есть дрейф",
      patternDriftStrongValue: "Сильный дрейф",
      patternDriftStableDescription: (recent: number, baseline: number) =>
        `Недавнее среднее ${recent.toFixed(1)} д. против базового ${baseline.toFixed(1)} д.`,
      patternDriftDescription: (
        delta: number,
        recent: number,
        baseline: number,
      ) =>
        `Недавнее среднее ${recent.toFixed(1)} д. против базового ${baseline.toFixed(1)} д. (${delta > 0 ? "+" : ""}${delta.toFixed(1)} д.).`,
      anomalousCycleTitle: "Аномальный цикл",
      anomalousCycleLongerValue: "Длиннее обычного",
      anomalousCycleShorterValue: "Короче обычного",
      anomalousCycleDescription: (
        cycleLength: number,
        baselineLength: number,
        deltaDays: number,
      ) =>
        `Последний завершённый цикл ${cycleLength} д. вместо ожидаемых ${baselineLength.toFixed(1)} д. (${deltaDays > 0 ? "+" : ""}${deltaDays.toFixed(1)} д.).`,
      seasonalPatternTitle: "Сезонный паттерн",
      seasonalPatternDescription: (
        longestSeason: string,
        longestAverage: number,
        shortestSeason: string,
        shortestAverage: number,
        deltaDays: number,
      ) =>
        `Циклы выглядят самыми длинными в сезоне «${longestSeason}» (${longestAverage.toFixed(1)} д.) и самыми короткими в сезоне «${shortestSeason}» (${shortestAverage.toFixed(1)} д.), разница ${deltaDays.toFixed(1)} д.`,
      phaseMoodContrastTitle: "Контраст настроения по фазам",
      phaseMoodContrastValue: (bestPhase: string, worstPhase: string) =>
        `${bestPhase} vs ${worstPhase}`,
      phaseMoodContrastDescription: (
        bestPhase: string,
        bestAverageMood: number,
        worstPhase: string,
        worstAverageMood: number,
        deltaMood: number,
      ) =>
        `Среднее настроение самое высокое в фазе «${bestPhase}» (${bestAverageMood.toFixed(1)}/5) и самое низкое в фазе «${worstPhase}» (${worstAverageMood.toFixed(1)}/5), разница ${deltaMood.toFixed(1)} балла.`,
      phaseSymptomPeakTitle: "Пик симптома по фазе",
      phaseSymptomPeakDescription: (
        phase: string,
        symptom: string,
        percentage: number,
        totalDays: number,
      ) =>
        `${symptom} чаще всего встречается в фазе «${phase}»: на ${percentage.toFixed(0)}% из ${totalDays} ${ruPlural(totalDays, "отмеченного дня", "отмеченных дней", "отмеченных дней")}.`,
      shortLutealTitle: "Короткая лютеиновая фаза",
      shortLutealValue: (averageDays: number) =>
        `В среднем ${averageDays.toFixed(1)} д.`,
      shortLutealDescription: (count: number) =>
        `Наблюдаемая лютеиновая фаза короче 10 дней в ${count} ${ruPlural(count, "последнем цикле", "последних циклах", "последних циклах")}. Типично 11-14 дней. Короткая лютеиновая фаза может влиять на зачатие — стоит обсудить это с врачом.`,
      seasonLabels: {
        winter: "зима",
        spring: "весна",
        summer: "лето",
        autumn: "осень",
      },
      daysValue: (value: string) => `${value} д.`,
    },
    advancedFertility: {
      title: "Расширенная фертильность",
      subtitle:
        "Премиальные сигналы фертильности на основе локальной истории БТТ и цервикальной слизи.",
      observedLutealTitle: "Наблюдаемая лютеиновая фаза",
      observedLutealDescription: (count: number, value: string) =>
        `Среднее по сигналам за ${count} ${ruPlural(count, "последний цикл", "последних цикла", "последних циклов")}: ${value} д.`,
      lutealConsistencyTitle: "Стабильность лютеиновой фазы",
      lutealConsistencyStableValue: "Стабильно",
      lutealConsistencyVariableValue: "Есть вариации",
      lutealConsistencyStrongValue: "Вариабельно",
      lutealConsistencyDescription: (
        count: number,
        minDays: number,
        maxDays: number,
        spreadDays: number,
      ) =>
        `Наблюдаемая длина лютеиновой фазы колебалась от ${minDays} до ${maxDays} д. в ${count} ${ruPlural(count, "цикле", "циклах", "циклах")} (разброс ${spreadDays.toFixed(1)} д.).`,
      signalCoverageTitle: "Покрытие сигналами",
      signalCoverageValue: (count: number, total: number) => `${count}/${total} циклов`,
      signalCoverageDescription: (count: number, total: number) =>
        `Фертильная слизь или температурный подъём были в ${count} из ${total} ${ruPlural(total, "последнего завершённого цикла", "последних завершённых циклов", "последних завершённых циклов")}.`,
      thermalShiftTitle: "Температурный подъём",
      thermalShiftConfirmedValue: "Подтверждён",
      thermalShiftBuildingValue: "Формируется",
      thermalShiftConfirmedDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `Текущий цикл показывает устойчивый подъём на +${rise} ${unit} по ${count} ${ruPlural(count, "измерению", "измерениям", "измерениям")}.`,
      thermalShiftBuildingDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `В текущем цикле формируется возможный подъём на +${rise} ${unit} по ${count} ${ruPlural(count, "измерению", "измерениям", "измерениям")}.`,
      ovulationConfirmationTitle: "Подтверждение овуляции",
      ovulationConfirmationConfirmedValue: "Сигналы совпали",
      ovulationConfirmationBuildingValue: "Сигналы формируются",
      ovulationConfirmationDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `Слизь пикового типа и последний температурный подъём были отмечены в один день: ${date}`
          : `Слизь пикового типа была отмечена ${date}, а последний температурный подъём последовал через ${gapDays} д.`,
      ovulationConfirmationConfirmedHint:
        "Обычно это значит, что овуляция, вероятно, уже произошла недавно и фертильное окно может закрываться.",
      ovulationConfirmationBuildingHint:
        "Продолжайте отмечать БТТ ещё 1-2 утра, чтобы понять, превратится ли это в подтверждённый подъём.",
      lhPeakTitle: "Пик ЛГ",
      lhPeakLoggedValue: "Пик отмечен",
      lhPeakAlignedValue: "Пик + температурный подъём",
      lhPeakLoggedDescription: (date: string) =>
        `Пиковый ЛГ-тест был отмечен ${date}`,
      lhPeakAlignedDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `Пиковый ЛГ-тест и последний температурный подъём были отмечены в один день: ${date}`
          : `Пиковый ЛГ-тест был отмечен ${date}, а последний температурный подъём последовал через ${gapDays} д.`,
      lhPeakLoggedHint:
        "Пик ЛГ часто приходится на самые фертильные дни. Продолжайте отмечать БТТ ещё 1-3 утра.",
      lhPeakAlignedHint:
        "Пик ЛГ вместе с более поздним температурным подъёмом подсказывает, что самые фертильные дни, вероятно, только что прошли.",
      daysValue: (value: string) => `${value} д.`,
      thermalShiftConfirmedHint:
        "Устойчивый подъём обычно означает, что овуляция могла произойти недавно. Продолжайте измерения, чтобы убедиться, что температура остаётся повышенной.",
      thermalShiftBuildingHint:
        "Продолжайте отмечать БТТ ещё 2-3 утра, прежде чем считать этот подъём подтверждённым.",
    },
    personalForecasts: {
      title: "Личные прогнозы",
      subtitle:
        "Премиальные подсказки о том, в какие дни цикла повторяются симптомы.",
      aroundNowValue: "Примерно сейчас",
      inDaysValue: (days: number) => (days === 1 ? "Через 1 день" : `Через ${days} д.`),
      inDayRangeValue: (start: number, end: number) => `Через ${start}-${end} д.`,
      descriptionSingle: (day: number) => `Обычно около ${day}-го дня цикла.`,
      descriptionRange: (start: number, end: number) =>
        `Обычно около ${start}-${end}-го дня цикла.`,
    },
    extendedReports: {
      title: "Расширенные отчёты",
      subtitle: "Сравнение последних завершённых циклов рядом.",
      summary: (count: number, minDays: number, maxDays: number) =>
        `${count} ${ruPlural(count, "завершённый цикл", "завершённых цикла", "завершённых циклов")}. Диапазон ${minDays}-${maxDays} д.`,
      rowTitle: (date: string) => `Начало ${date}`,
      cycleLengthLabel: (days: number) => `Цикл ${days} д.`,
      periodLengthLabel: (days: number) => `Месячные ${days} д.`,
      comparisonLabels: {
        longer: "Длиннее Вашего обычного паттерна",
        shorter: "Короче Вашего обычного паттерна",
        variable: "В пределах вариативного паттерна",
      },
    },
    premiumLock: {
      eyebrowLabel: "Премиум",
      ctaLabel: "Открыть Ovumcy Cloud",
      advancedInsights: {
        title: "Расширенная аналитика",
        description:
          "Взвешенное среднее, выявление дрейфа, сигналы аномальных циклов, сезонные паттерны и персональные прогнозы по Вашей истории.",
      },
      advancedFertility: {
        title: "Расширенная фертильность",
        description:
          "Отслеживайте тесты ЛГ, тепловой сдвиг БТТ, подтверждение овуляции, стабильность лютеиновой фазы и пики ЛГ.",
      },
      extendedReports: {
        title: "Расширенные отчёты",
        description:
          "Сравнивайте завершённые циклы рядом — длина, длительность месячных и метки вариативности.",
      },
    },
    reliabilityLabels: {
      early: "Ранняя оценка",
      building: "Паттерн формируется",
      stable: "Более стабильный паттерн",
      variable: "Вариативный паттерн",
    },
    reliabilitySample: (count: number) => `Основано на ${count} ${ruPlural(count, "завершённом цикле", "завершённых циклах", "завершённых циклах")}.`,
    reliabilitySampleRecent: (count: number) =>
      `Основано на ${count} ${ruPlural(count, "последнем завершённом цикле", "последних завершённых циклах", "последних завершённых циклах")}.`,
    reliabilityHint:
      "Чем больше завершённых циклов, тем стабильнее становится прогнозируемый диапазон.",
    reliabilityHintVariable:
      "Прогнозы могут сильнее колебаться, когда длина цикла меняется от цикла к циклу.",
    phaseLabels: {
      unknown: "Неизвестно",
      menstrual: "Менструальная",
      follicular: "Фолликулярная",
      fertile: "Фертильная",
      ovulation: "Овуляция",
      luteal: "Лютеиновая",
    },
    phaseIcons: statsCopyEn.phaseIcons,
  },
  es: {
    title: "Análisis",
    subtitle: "Observa cómo cambian con el tiempo la duración del ciclo, las fases y los factores registrados.",
    noData: "-",
    dataNotice: "Todavía hay pocos datos. La imagen será más clara a medida que registres más ciclos.",
    emptyTitle: "Sigue registrando para desbloquear análisis",
    emptyBodyZero:
      "Completa 3 ciclos para desbloquear análisis. Empieza introduciendo el primer día de tu próximo período.",
    emptyBodyOne:
      "Los análisis se desbloquean tras 3 ciclos completados. Sigue registrando el primer día de cada período.",
    emptyProgressHint: "Las predicciones se vuelven más claras tras al menos 3 ciclos completos.",
    emptyActionLabel: "Registrar hoy para desbloquear antes",
    completedCyclesProgress: (count: number) => `Ciclo ${count} de 3 completado`,
    completedCyclesCount: (count: number) =>
      count === 1 ? `${count} ciclo completado` : `${count} ciclos completados`,
    irregularNotice: (minDays: number, maxDays: number) =>
      `Tus ciclos varían entre ${minDays} y ${maxDays} días. Es un ritmo irregular. Las predicciones son aproximadas.`,
    irregularRecommendation: "Considera activar el modo de ciclo irregular en ajustes.",
    ageVariabilityHint:
      "Después de los 45, los ciclos suelen volverse menos predecibles. Si dos ciclos consecutivos difieren en 7 o más días de duración y eso vuelve a ocurrir en los 10 ciclos siguientes, puede ser un signo temprano de perimenopausia — conviene comentarlo con un profesional de la salud.",
    dataDrivenRangeHint:
      "La predicción se muestra como un rango que refleja cuánto varía la duración de tu ciclo.",
    shortCycleNotice:
      "Varios de tus ciclos recientes duran menos de 24 días. Los ciclos tan cortos son menos comunes; considera comentarlo con un profesional de la salud.",
    longCycleNotice:
      "Varios de tus ciclos recientes duran más de 45 días. Los ciclos tan largos son menos comunes y pueden tener muchas causas; considera comentarlo con un profesional de la salud.",
    lastCycleLength: "Último ciclo",
    lastPeriodLength: "Periodo",
    currentPhase: "Fase · estimación",
    currentCycleDayValue: (day: number) => `Día ${day} del ciclo`,
    predictionReliability: "Fiabilidad de la predicción",
    factsOnlyTitle: "Solo hechos",
    factsOnlyValue: "Predicciones desactivadas",
    factsOnlyHint:
      "Este modo mantiene la página centrada en el historial registrado y no en estimaciones.",
    mucusFertilityTitle: "Alta fertilidad",
    mucusFertilityValue: "Señal por moco",
    mucusFertilityDescription: (date: string) =>
      `Se registró moco de tipo pico el ${date}.`,
    cycleLengthCard: "Duración del ciclo",
    cycleRange: "Rango",
    averageLabel: "Promedio",
    medianLabel: "mediana",
    cycleRangeSummary: (minDays: number, maxDays: number) =>
      `De ${minDays} a ${maxDays} días`,
    daysShort: "d",
    daysValue: (days: number) => `${days} d`,
    factorContextTitle: "Factores recientes del ciclo",
    factorContextWindow: (days: number) => `Registrado en los últimos ${days} días.`,
    factorContextHint:
      "Estas etiquetas pueden añadir contexto cuando el ritmo es menos constante, pero no prueban una causa médica.",
    factorPatternLabels: {
      longer: "Factores vistos más a menudo en ciclos más largos",
      shorter: "Factores vistos más a menudo en ciclos más cortos",
      variable: "Factores vistos en ciclos variables",
    },
    factorRecentCyclesTitle: "Contexto de ciclos recientes",
    factorCycleLength: (days: number) => `Ciclo de ${days} días`,
    factorCycleDates: (start: string, end: string) => `${start} a ${end}`,
    factorCycleKinds: {
      longer: "Más largo que tu mediana habitual",
      shorter: "Más corto que tu mediana habitual",
      variable: "Dentro de un patrón variable",
    },
    cycleTrend: "Tendencia del ciclo",
    recentCycles: "Ciclos recientes",
    recentCyclesSubtitle:
      "Tus últimos ciclos completados, del más reciente al más antiguo.",
    noCycleData: "Todavía no hay historial de ciclos completos.",
    noShiftTag: "sin ascenso",
    noShiftRowLabel:
      "La temperatura se registró la mayoría de los días de este ciclo y no muestra un ascenso confirmado.",
    noShiftNote:
      "Sin ascenso: la temperatura se registró la mayoría de los días de ese ciclo y la comprobación no encontró un ascenso sostenido. Ese ciclo queda fuera de la estimación de tu fase lútea y sus fases estimadas no se dibujan. Esto describe solo tus lecturas registradas.",
    cycleStack: {
      title: "Tus últimos ciclos, uno junto a otro",
      subtitle:
        "Una fila por ciclo completado, en la misma escala: una fila más larga es un ciclo más largo.",
      truncated:
        "Un ciclo más largo que la escala se corta en el borde: lee la duración de esa fila en el número que aparece al lado.",
      count: (shown: number, total: number) =>
        `Se muestran ${shown} de ${total} ciclos completados.`,
      hiddenNote:
        "Los ciclos más antiguos no se muestran, así que los inusualmente cortos o largos entre ellos no aparecen aquí.",
      length: (days: number) => `${days} d`,
      rowSummary: (date: string, length: number, period: number, logged: number) =>
        `Ciclo iniciado el ${date}. Duración: ${length} d. Menstruación: ${period} d. Días con registro: ${logged}.`,
      rowFertile: (start: number, end: number) =>
        `Ventana fértil estimada: del día ${start} al día ${end}.`,
      rowNoShift:
        "La temperatura se registró la mayoría de los días de este ciclo y no muestra un ascenso confirmado.",
      noShiftTag: "sin ascenso",
      noShiftNote:
        "Sin ascenso: la temperatura se registró la mayoría de los días del ciclo y la comprobación no encontró un ascenso sostenido. Un ciclo así queda fuera de la estimación de tu fase lútea y sus fases estimadas no se dibujan. Esto describe solo tus lecturas registradas.",
      legendPeriod: "Menstruación",
      legendFertile: "Ventana fértil estimada",
      legendOther: "Otros días",
      legendLogged: "Día con registro",
      legendEstimate:
        "Las fases y la ventana fértil se estiman a partir de la duración de los ciclos, no se miden.",
    },
    chartActualLabel: "Días del ciclo",
    chartAverageLabel: "Promedio",
    symptomFrequency: "Frecuencia de síntomas",
    symptomFrequencySummary: (count: number) =>
      count === 1 ? "1 día" : `${count} días`,
    noSymptomData: "Todavía no hay historial de síntomas registrados.",
    lastCycleSymptomsTitle: "Síntomas del último ciclo",
    lastCycleSymptomsSubtitle: "Lo que apareció con más frecuencia en tu último ciclo completo.",
    noCycleSymptomData: "Todavía no hay datos de síntomas en el último ciclo completo.",
    symptomPatternsTitle: "Patrones de síntomas",
    symptomPatternsSubtitle: "Patrones a partir del momento repetido de los síntomas en ciclos completos.",
    symptomPatternDay: (day: number) => `Normalmente alrededor del día ${day} del ciclo`,
    symptomPatternDays: (start: number, end: number) =>
      `Normalmente alrededor de los días ${start} a ${end} del ciclo`,
    phaseMoodTitle: "Ánimo por fases",
    phaseMoodSubtitle: "Promedio de ánimo registrado en las fases del ciclo.",
    phaseMoodEmpty: "Todavía no hay entradas de ánimo en esta fase.",
    phaseMoodCount: (count: number) =>
      count === 1 ? "1 día registrado" : `${count} días registrados`,
    phaseSymptomsTitle: "Síntomas por fases",
    phaseSymptomsSubtitle: "Los síntomas que registraste con más frecuencia en cada fase.",
    phaseSymptomsEmpty: "Todavía no hay un patrón repetido de síntomas en esta fase.",
    phaseSymptomsDays: (count: number) =>
      count === 1
        ? "1 día registrado en esta fase"
        : `${count} días registrados en esta fase`,
    sexActivityTitle: "Relaciones registradas por día del ciclo",
    sexActivitySubtitle:
      "Días en los que marcaste relaciones en ciclos completados, agrupados por día del ciclo. Solo cuenta lo que registraste.",
    sexActivitySummary: (count: number) =>
      count === 1 ? "1 día registrado en ciclos completados" : `${count} días registrados en ciclos completados`,
    sexActivityCycles: (count: number) => `Ciclos completados: ${count}`,
    sexActivityDaysRange: (start: number, end: number) => `Días ${start}–${end}`,
    sexActivityDaysOpen: (start: number) => `Día ${start} en adelante`,
    sexActivityBucketDays: (count: number) =>
      count === 1 ? "1 día" : `${count} días`,
    sexActivitySplit: (
      protectedLabel: string,
      protectedCount: number,
      unprotectedLabel: string,
      unprotectedCount: number,
    ) => `${protectedLabel}: ${protectedCount} · ${unprotectedLabel}: ${unprotectedCount}`,
    sexActivityNote:
      "Un recuento de tus propios registros. No estima la probabilidad de embarazo y no es un método anticonceptivo.",
    sexActivityEmpty:
      "Aún no hay suficientes datos: esta vista necesita algunos ciclos completados con días de relaciones marcados.",
    historyStatementsTitle: "Lo que muestra tu historial",
    historyStatementsSubtitle:
      "Afirmaciones a partir de los días que registraste. Describen tus registros, no una causa.",
    statementCycleTrendShorter: (days: number) =>
      `Tus ciclos recientes son unos ${days} ${days === 1 ? "día" : "días"} más cortos que los anteriores.`,
    statementCycleTrendLonger: (days: number) =>
      `Tus ciclos recientes son unos ${days} ${days === 1 ? "día" : "días"} más largos que los anteriores.`,
    statementCycleTrendSteady: (count: number) =>
      `La duración de tu ciclo se ha mantenido estable en ${count} ${count === 1 ? "ciclo completado" : "ciclos completados"}.`,
    statementCycleTrendWindow: (count: number) =>
      `Comparado en ${count} ${count === 1 ? "ciclo completado" : "ciclos completados"}.`,
    statementSymptomRecurrence: (count: number, total: number) =>
      `Registrado en ${count} de ${total} ${total === 1 ? "fase registrada" : "fases registradas"}.`,
    bbtTitle: "Tendencia de TCB",
    bbtTableToggle: "Mediciones en forma de tabla",
    cycleTableToggle: "Duraciones de los ciclos en forma de tabla",
    bbtNeedReadings: (required: number, count: number) =>
      `El gráfico necesita al menos ${required} mediciones en este ciclo; llevas ${count} registradas.`,
    bbtUnitCelsius: "°C",
    bbtUnitFahrenheit: "°F",
    bbtCaption:
      "La TCB aparece solo cuando la registras. Las lecturas siguen siendo locales y se muestran solo para el ciclo actual.",
    bbtCoverlineLabel: "Línea de cobertura",
    bbtShiftRule: {
      standard: "Ascenso confirmado por la regla estándar: tres lecturas por encima de la línea de cobertura, la tercera al menos 0,2 °C (0,36 °F) por encima.",
      fourth_reading: "Ascenso confirmado por la excepción de la cuarta lectura: la tercera quedó menos de 0,2 °C (0,36 °F) por encima de la línea de cobertura y una cuarta lectura por encima confirmó el ascenso.",
      one_dip: "Ascenso confirmado por la excepción de un descenso: una lectura dentro del ascenso quedó en la línea de cobertura o por debajo y no se contó; las siguientes siguieron por encima, la última al menos 0,2 °C (0,36 °F).",
    },
    bbtProbableOvulationLabel: "Ovulación probable",
    bbtExcludedOutOfRange: "fuera del rango de análisis",
    bbtExcludedDisturbed: "enfermedad, sueño alterado o alcohol",
    bbtExcludedManual: "excluida por ti",
    bbtExcludedNote: (low: string, high: string) =>
      `Las mediciones entre corchetes no se tienen en cuenta para detectar una subida de temperatura: valores por debajo de ${low} o por encima de ${high}, días marcados con «Enfermedad», «Sueño alterado» o «Alcohol», y las que has excluido tú. Siguen en tus registros.`,
    bbtOverlayToggle: "Mostrar el ciclo anterior",
    bbtOverlayNote:
      "Las marcas punteadas muestran tus mediciones del ciclo anterior en los mismos días del ciclo, solo para comparar. No son una previsión para este ciclo.",
    bbtOverlayPreviousLabel: "Ciclo anterior",
    bbtFarFromUsual: (time: string, usual: string) => `medida a las ${time}, lo habitual ${usual}`,
    bbtNewThermometer: "termómetro nuevo",
    cycleHistory: {
      title: "Historial de ciclos",
      subtitle:
        "Cada ciclo completado tal como lo registraste, del más reciente al más antiguo. Describe ciclos pasados y no predice nada.",
      caption:
        "Ciclos completados: fecha de inicio, duración y lo que mostraron las temperaturas registradas.",
      start: "Inicio",
      length: "Duración",
      shift: "Subida de temperatura",
      luteal: "Fase lútea (estimación)",
      excluded: "Lecturas excluidas",
      details: "Notas de medición",
      shiftStandard: "Confirmada (regla estándar)",
      shiftFourthReading: "Confirmada (excepción de la cuarta lectura)",
      shiftOneDip: "Confirmada (excepción de una bajada)",
      shiftNone: "Sin subida",
      shiftNotAssessable: "No evaluable (pocas lecturas)",
      newThermometer: (day: number) => `Termómetro nuevo desde el día ${day}`,
      farFromUsual: (count: number) =>
        `${count} ${count === 1 ? "lectura" : "lecturas"} lejos de la hora habitual`,
      bbtNote:
        "La subida se lee con la misma comprobación que el gráfico de TCB. La fase lútea cuenta los días tras la ovulación estimada, el día anterior a la primera lectura más alta, y solo se muestra donde se confirmó una subida. Las lecturas excluidas siguen en tus registros.",
    },
    advancedInsights: {
      title: "Análisis avanzados",
      subtitle: "Patrones premium calculados solo a partir de tu historial local reciente.",
      weightedAverageTitle: "Promedio ponderado",
      weightedAverageDescription: (count: number) =>
        `Los ciclos recientes pesan más, basándose en los últimos ${count} ciclos completados.`,
      patternDriftTitle: "Deriva del patrón",
      patternDriftStableValue: "Ritmo estable",
      patternDriftDriftingValue: "Con deriva",
      patternDriftStrongValue: "Deriva fuerte",
      patternDriftStableDescription: (recent: number, baseline: number) =>
        `Promedio reciente ${recent.toFixed(1)} d frente a base ${baseline.toFixed(1)} d.`,
      patternDriftDescription: (
        delta: number,
        recent: number,
        baseline: number,
      ) =>
        `Promedio reciente ${recent.toFixed(1)} d frente a base ${baseline.toFixed(1)} d (${delta > 0 ? "+" : ""}${delta.toFixed(1)} d).`,
      anomalousCycleTitle: "Ciclo anómalo",
      anomalousCycleLongerValue: "Más largo de lo normal",
      anomalousCycleShorterValue: "Más corto de lo normal",
      anomalousCycleDescription: (
        cycleLength: number,
        baselineLength: number,
        deltaDays: number,
      ) =>
        `Último ciclo completo ${cycleLength} d frente a ${baselineLength.toFixed(1)} d esperados (${deltaDays > 0 ? "+" : ""}${deltaDays.toFixed(1)} d).`,
      seasonalPatternTitle: "Patrón estacional",
      seasonalPatternDescription: (
        longestSeason: string,
        longestAverage: number,
        shortestSeason: string,
        shortestAverage: number,
        deltaDays: number,
      ) =>
        `Tus ciclos parecen más largos en ${longestSeason} (${longestAverage.toFixed(1)} d) y más cortos en ${shortestSeason} (${shortestAverage.toFixed(1)} d), con una diferencia de ${deltaDays.toFixed(1)} d.`,
      phaseMoodContrastTitle: "Contraste de ánimo por fase",
      phaseMoodContrastValue: (bestPhase: string, worstPhase: string) =>
        `${bestPhase} vs ${worstPhase}`,
      phaseMoodContrastDescription: (
        bestPhase: string,
        bestAverageMood: number,
        worstPhase: string,
        worstAverageMood: number,
        deltaMood: number,
      ) =>
        `El ánimo medio es más alto en ${bestPhase} (${bestAverageMood.toFixed(1)}/5) y más bajo en ${worstPhase} (${worstAverageMood.toFixed(1)}/5), con una diferencia de ${deltaMood.toFixed(1)} puntos.`,
      phaseSymptomPeakTitle: "Pico de síntoma por fase",
      phaseSymptomPeakDescription: (
        phase: string,
        symptom: string,
        percentage: number,
        totalDays: number,
      ) =>
        `${symptom} aparece con mayor frecuencia en la fase ${phase}, en el ${percentage.toFixed(0)}% de ${totalDays} días registrados.`,
      shortLutealTitle: "Fase lútea corta",
      shortLutealValue: (averageDays: number) =>
        `Prom. ${averageDays.toFixed(1)} d`,
      shortLutealDescription: (count: number) =>
        `Fase lútea observada inferior a 10 días en ${count} ciclos recientes. Lo típico son 11-14 días. Una fase lútea corta puede afectar la concepción — considera comentarlo con un profesional de la salud.`,
      seasonLabels: {
        winter: "invierno",
        spring: "primavera",
        summer: "verano",
        autumn: "otoño",
      },
      daysValue: (value: string) => `${value} d`,
    },
    advancedFertility: {
      title: "Fertilidad avanzada",
      subtitle:
        "Señales premium de fertilidad a partir de tu historial local de TCB y moco cervical.",
      observedLutealTitle: "Fase lútea observada",
      observedLutealDescription: (count: number, value: string) =>
        `Promedio derivado de señales en ${count} ciclos recientes: ${value} d.`,
      lutealConsistencyTitle: "Consistencia lútea",
      lutealConsistencyStableValue: "Constante",
      lutealConsistencyVariableValue: "Con algo de variación",
      lutealConsistencyStrongValue: "Variable",
      lutealConsistencyDescription: (
        count: number,
        minDays: number,
        maxDays: number,
        spreadDays: number,
      ) =>
        `Los días lúteos observados variaron entre ${minDays} y ${maxDays} d en ${count} ciclos (${spreadDays.toFixed(1)} d de diferencia).`,
      signalCoverageTitle: "Cobertura de señales",
      signalCoverageValue: (count: number, total: number) => `${count}/${total} ciclos`,
      signalCoverageDescription: (count: number, total: number) =>
        `Moco fértil o aumento térmico apareció en ${count} de tus últimos ${total} ciclos completados.`,
      thermalShiftTitle: "Aumento térmico",
      thermalShiftConfirmedValue: "Confirmado",
      thermalShiftBuildingValue: "En curso",
      thermalShiftConfirmedDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `El ciclo actual muestra un aumento estable de +${rise} ${unit} en ${count} mediciones.`,
      thermalShiftBuildingDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `Se está formando un posible aumento de +${rise} ${unit} en ${count} mediciones.`,
      ovulationConfirmationTitle: "Confirmación de ovulación",
      ovulationConfirmationConfirmedValue: "Señales alineadas",
      ovulationConfirmationBuildingValue: "Señales en progreso",
      ovulationConfirmationDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `El moco de tipo pico y el último aumento térmico se registraron el mismo día: ${date}.`
          : `Se registró moco de tipo pico el ${date}, y el último aumento térmico apareció ${gapDays} d después.`,
      ovulationConfirmationConfirmedHint:
        "Esto suele significar que la ovulación probablemente ocurrió hace poco y que la ventana fértil puede estar cerrándose.",
      ovulationConfirmationBuildingHint:
        "Sigue registrando la TCB durante las próximas 1-2 mañanas para ver si esto se convierte en un aumento confirmado.",
      lhPeakTitle: "Pico LH",
      lhPeakLoggedValue: "Pico registrado",
      lhPeakAlignedValue: "Pico + aumento térmico",
      lhPeakLoggedDescription: (date: string) =>
        `Se registró un test LH en pico el ${date}.`,
      lhPeakAlignedDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `Se registraron el mismo día un test LH en pico y el último aumento térmico: ${date}.`
          : `Se registró un test LH en pico el ${date}, y el último aumento térmico apareció ${gapDays} d después.`,
      lhPeakLoggedHint:
        "Un pico LH suele aparecer cerca de los días más fértiles. Sigue registrando la TCB durante las próximas 1-3 mañanas.",
      lhPeakAlignedHint:
        "Un pico LH junto con un aumento térmico posterior sugiere que los días más fértiles probablemente acaban de pasar.",
      daysValue: (value: string) => `${value} d`,
      thermalShiftConfirmedHint:
        "Un aumento sostenido suele significar que la ovulación pudo ocurrir hace poco. Sigue registrando para confirmar que se mantiene elevada.",
      thermalShiftBuildingHint:
        "Sigue registrando la TCB otras 2-3 mañanas antes de tomar esto como un aumento confirmado.",
    },
    personalForecasts: {
      title: "Pronósticos personales",
      subtitle:
        "Pistas premium sobre lo que puede venir según el momento repetido de tus síntomas.",
      aroundNowValue: "Más o menos ahora",
      inDaysValue: (days: number) => (days === 1 ? "En 1 día" : `En ${days} días`),
      inDayRangeValue: (start: number, end: number) => `En ${start}-${end} días`,
      descriptionSingle: (day: number) =>
        `Suele aparecer alrededor del día ${day} del ciclo.`,
      descriptionRange: (start: number, end: number) =>
        `Suele aparecer alrededor de los días ${start}-${end} del ciclo.`,
    },
    extendedReports: {
      title: "Informes ampliados",
      subtitle: "Compara tus ciclos completos recientes lado a lado.",
      summary: (count: number, minDays: number, maxDays: number) =>
        `${count} ciclos completos. Rango ${minDays}-${maxDays} d.`,
      rowTitle: (date: string) => `Inicio ${date}`,
      cycleLengthLabel: (days: number) => `Ciclo ${days} d`,
      periodLengthLabel: (days: number) => `Período ${days} d`,
      comparisonLabels: {
        longer: "Más largo que tu patrón habitual",
        shorter: "Más corto que tu patrón habitual",
        variable: "Dentro de un patrón variable",
      },
    },
    premiumLock: {
      eyebrowLabel: "Premium",
      ctaLabel: "Abrir Ovumcy Cloud",
      advancedInsights: {
        title: "Análisis avanzados",
        description:
          "Promedios ponderados, detección de deriva, alertas de ciclos atípicos, patrones estacionales y pronósticos personales según tu historial.",
      },
      advancedFertility: {
        title: "Fertilidad avanzada",
        description:
          "Registra pruebas de LH, cambios térmicos de TCB, confirmación de la ovulación, consistencia de la fase lútea y picos de LH.",
      },
      extendedReports: {
        title: "Informes ampliados",
        description:
          "Compara cada ciclo terminado lado a lado: duración, días de regla y etiquetas de variación.",
      },
    },
    reliabilityLabels: {
      early: "Estimación temprana",
      building: "Patrón en construcción",
      stable: "Patrón más estable",
      variable: "Patrón variable",
    },
    reliabilitySample: (count: number) => `Basado en ${count} ciclos completos.`,
    reliabilitySampleRecent: (count: number) =>
      `Basado en los últimos ${count} ciclos completos.`,
    reliabilityHint:
      "Cuantos más ciclos completos haya, más estable será el rango previsto.",
    reliabilityHintVariable:
      "Las predicciones pueden variar más cuando la duración del ciclo cambia de un ciclo a otro.",
    phaseLabels: {
      unknown: "Desconocida",
      menstrual: "Menstrual",
      follicular: "Folicular",
      fertile: "Fértil",
      ovulation: "Ovulación",
      luteal: "Lútea",
    },
    phaseIcons: statsCopyEn.phaseIcons,
  },
  it: {
    title: "Analisi",
    subtitle: "Osserva come cambiano nel tempo la lunghezza del ciclo, le fasi e i fattori registrati.",
    noData: "-",
    dataNotice: "I dati sono ancora limitati. Il quadro si chiarirà man mano che registrerai più cicli.",
    emptyTitle: "Continua a registrare per sbloccare le analisi",
    emptyBodyZero:
      "Completa 3 cicli per sbloccare le analisi. Inizia inserendo il primo giorno del tuo prossimo ciclo.",
    emptyBodyOne:
      "Le analisi si sbloccano dopo 3 cicli completati. Continua a registrare il primo giorno di ogni ciclo.",
    emptyProgressHint: "Le previsioni diventano più chiare dopo almeno 3 cicli completati.",
    emptyActionLabel: "Registra oggi per sbloccare prima",
    completedCyclesProgress: (count: number) => `Ciclo ${count} di 3 completato`,
    completedCyclesCount: (count: number) =>
      count === 1 ? `${count} ciclo completato` : `${count} cicli completati`,
    irregularNotice: (minDays: number, maxDays: number) =>
      `I tuoi cicli variano da ${minDays} a ${maxDays} giorni. È un ritmo irregolare. Le previsioni sono approssimative.`,
    irregularRecommendation: "Valuta di attivare la modalità ciclo irregolare nelle impostazioni.",
    ageVariabilityHint:
      "Dopo i 45 anni, i cicli spesso diventano meno prevedibili. Se due cicli consecutivi differiscono di 7 o più giorni di durata e ciò si ripete entro i 10 cicli successivi, può essere un segno precoce di perimenopausa — considera di parlarne con un professionista sanitario.",
    dataDrivenRangeHint:
      "La previsione è mostrata come un intervallo che riflette quanto varia la lunghezza del tuo ciclo.",
    shortCycleNotice:
      "Diversi dei tuoi cicli recenti sono più corti di 24 giorni. Cicli così brevi sono meno comuni — considera di discuterne con un professionista sanitario.",
    longCycleNotice:
      "Diversi dei tuoi cicli recenti sono più lunghi di 45 giorni. Cicli così lunghi sono meno comuni e possono avere molte cause — considera di discuterne con un professionista sanitario.",
    lastCycleLength: "Ultimo ciclo",
    lastPeriodLength: "Periodo",
    currentPhase: "Fase · stima",
    currentCycleDayValue: (day: number) => `Giorno ${day} del ciclo`,
    predictionReliability: "Affidabilità della previsione",
    factsOnlyTitle: "Solo fatti",
    factsOnlyValue: "Previsioni disattivate",
    factsOnlyHint:
      "Questa modalità mantiene la pagina focalizzata sulla cronologia registrata anziché sulle stime.",
    mucusFertilityTitle: "Alta fertilità",
    mucusFertilityValue: "Segnale dal muco",
    mucusFertilityDescription: (date: string) =>
      `Muco di tipo picco registrato il ${date}.`,
    cycleLengthCard: "Lunghezza del ciclo",
    cycleRange: "Intervallo",
    averageLabel: "Media",
    medianLabel: "mediana",
    cycleRangeSummary: (minDays: number, maxDays: number) =>
      `Da ${minDays} a ${maxDays} giorni`,
    daysShort: "g",
    daysValue: (days: number) => `${days} g`,
    factorContextTitle: "Fattori recenti del ciclo",
    factorContextWindow: (days: number) => `Registrati negli ultimi ${days} giorni.`,
    factorContextHint:
      "Questi tag possono aggiungere contesto quando il ritmo è meno costante, ma non provano una causa medica.",
    factorPatternLabels: {
      longer: "Fattori osservati più spesso in cicli più lunghi",
      shorter: "Fattori osservati più spesso in cicli più corti",
      variable: "Fattori osservati in cicli variabili",
    },
    factorRecentCyclesTitle: "Contesto dei cicli recenti",
    factorCycleLength: (days: number) => `Ciclo di ${days} giorni`,
    factorCycleDates: (start: string, end: string) => `${start} a ${end}`,
    factorCycleKinds: {
      longer: "Più lungo della tua mediana abituale",
      shorter: "Più corto della tua mediana abituale",
      variable: "All'interno di un pattern variabile",
    },
    cycleTrend: "Tendenza del ciclo",
    recentCycles: "Cicli recenti",
    recentCyclesSubtitle: "I tuoi ultimi cicli completati, dal più recente.",
    noCycleData: "Ancora nessuna cronologia di cicli completati.",
    noShiftTag: "nessun rialzo",
    noShiftRowLabel:
      "La temperatura è stata registrata nella maggior parte dei giorni di questo ciclo e non mostra un rialzo confermato.",
    noShiftNote:
      "Nessun rialzo: la temperatura è stata registrata nella maggior parte dei giorni di quel ciclo e il controllo non ha trovato un rialzo sostenuto. Quel ciclo è escluso dalla stima della tua fase luteale e le sue fasi stimate non vengono disegnate. Descrive solo le tue misurazioni registrate.",
    cycleStack: {
      title: "I tuoi ultimi cicli, uno accanto all'altro",
      subtitle:
        "Una riga per ciclo completato, sulla stessa scala: una riga più lunga è un ciclo più lungo.",
      truncated:
        "Un ciclo più lungo della scala viene tagliato al bordo: leggi la durata di quella riga dal numero accanto.",
      count: (shown: number, total: number) =>
        `Mostrati ${shown} di ${total} cicli completati.`,
      hiddenNote:
        "I cicli più vecchi non sono mostrati, quindi quelli insolitamente brevi o lunghi tra loro non compaiono qui.",
      length: (days: number) => `${days} g`,
      rowSummary: (date: string, length: number, period: number, logged: number) =>
        `Ciclo iniziato il ${date}. Durata: ${length} g. Mestruazioni: ${period} g. Giorni con una registrazione: ${logged}.`,
      rowFertile: (start: number, end: number) =>
        `Finestra fertile stimata: dal giorno ${start} al giorno ${end}.`,
      rowNoShift:
        "La temperatura è stata registrata nella maggior parte dei giorni di questo ciclo e non mostra un rialzo confermato.",
      noShiftTag: "nessun rialzo",
      noShiftNote:
        "Nessun rialzo: la temperatura è stata registrata nella maggior parte dei giorni del ciclo e il controllo non ha trovato un rialzo sostenuto. Un ciclo così è escluso dalla stima della tua fase luteale e le sue fasi stimate non vengono disegnate. Descrive solo le tue misurazioni registrate.",
      legendPeriod: "Mestruazioni",
      legendFertile: "Finestra fertile stimata",
      legendOther: "Altri giorni",
      legendLogged: "Giorno con una registrazione",
      legendEstimate:
        "Le fasi e la finestra fertile sono stimate dalla durata dei cicli, non misurate.",
    },
    chartActualLabel: "Giorni del ciclo",
    chartAverageLabel: "Media",
    symptomFrequency: "Frequenza dei sintomi",
    symptomFrequencySummary: (count: number) =>
      count === 1 ? "1 giorno" : `${count} giorni`,
    noSymptomData: "Ancora nessuna cronologia di sintomi registrati.",
    lastCycleSymptomsTitle: "Sintomi dell'ultimo ciclo",
    lastCycleSymptomsSubtitle: "Cosa è comparso più spesso nel tuo ultimo ciclo completato.",
    noCycleSymptomData: "Ancora nessun dato sui sintomi nell'ultimo ciclo completato.",
    symptomPatternsTitle: "Pattern dei sintomi",
    symptomPatternsSubtitle: "Pattern derivati dal ripetersi dei sintomi nei cicli completati.",
    symptomPatternDay: (day: number) => `Di solito intorno al giorno ${day} del ciclo`,
    symptomPatternDays: (start: number, end: number) =>
      `Di solito intorno ai giorni ${start}-${end} del ciclo`,
    phaseMoodTitle: "Umore per fase",
    phaseMoodSubtitle: "Umore medio registrato nelle fasi del ciclo.",
    phaseMoodEmpty: "Ancora nessuna voce sull'umore in questa fase.",
    phaseMoodCount: (count: number) => (count === 1 ? "1 giorno registrato" : `${count} giorni registrati`),
    phaseSymptomsTitle: "Sintomi per fase",
    phaseSymptomsSubtitle: "I sintomi che hai registrato più spesso in ogni fase.",
    phaseSymptomsEmpty: "Ancora nessun pattern di sintomi ripetuto in questa fase.",
    phaseSymptomsDays: (count: number) =>
      count === 1 ? "1 giorno registrato in questa fase" : `${count} giorni registrati in questa fase`,
    sexActivityTitle: "Rapporti registrati per giorno del ciclo",
    sexActivitySubtitle:
      "Giorni in cui hai segnato un rapporto nei cicli completati, raggruppati per giorno del ciclo. Conta solo ciò che hai registrato.",
    sexActivitySummary: (count: number) =>
      count === 1 ? "1 giorno registrato nei cicli completati" : `${count} giorni registrati nei cicli completati`,
    sexActivityCycles: (count: number) => `Cicli completati: ${count}`,
    sexActivityDaysRange: (start: number, end: number) => `Giorni ${start}–${end}`,
    sexActivityDaysOpen: (start: number) => `Dal giorno ${start} in poi`,
    sexActivityBucketDays: (count: number) =>
      count === 1 ? "1 giorno" : `${count} giorni`,
    sexActivitySplit: (
      protectedLabel: string,
      protectedCount: number,
      unprotectedLabel: string,
      unprotectedCount: number,
    ) => `${protectedLabel}: ${protectedCount} · ${unprotectedLabel}: ${unprotectedCount}`,
    sexActivityNote:
      "Un conteggio delle tue registrazioni. Non stima la probabilità di gravidanza e non è un metodo contraccettivo.",
    sexActivityEmpty:
      "Dati non ancora sufficienti: questa vista richiede alcuni cicli completati con giorni di rapporto segnati.",
    historyStatementsTitle: "Cosa mostra la tua cronologia",
    historyStatementsSubtitle:
      "Affermazioni basate sui giorni che hai registrato. Descrivono i tuoi dati, non una causa.",
    statementCycleTrendShorter: (days: number) =>
      `I tuoi cicli recenti sono più corti di circa ${days} ${days === 1 ? "giorno" : "giorni"} rispetto ai precedenti.`,
    statementCycleTrendLonger: (days: number) =>
      `I tuoi cicli recenti sono più lunghi di circa ${days} ${days === 1 ? "giorno" : "giorni"} rispetto ai precedenti.`,
    statementCycleTrendSteady: (count: number) =>
      `La durata del tuo ciclo è rimasta stabile su ${count} ${count === 1 ? "ciclo completato" : "cicli completati"}.`,
    statementCycleTrendWindow: (count: number) =>
      `Confronto su ${count} ${count === 1 ? "ciclo completato" : "cicli completati"}.`,
    statementSymptomRecurrence: (count: number, total: number) =>
      `Registrato in ${count} di ${total} ${total === 1 ? "fase registrata" : "fasi registrate"}.`,
    bbtTitle: "Tendenza BBT",
    bbtTableToggle: "Rilevazioni in forma di tabella",
    cycleTableToggle: "Durate dei cicli in forma di tabella",
    bbtNeedReadings: (required: number, count: number) =>
      `Il grafico richiede almeno ${required} rilevazioni in questo ciclo; finora ne hai registrate ${count}.`,
    bbtUnitCelsius: "°C",
    bbtUnitFahrenheit: "°F",
    bbtCaption:
      "La BBT appare solo quando la registri. Le rilevazioni restano locali e sono mostrate solo per il ciclo corrente.",
    bbtCoverlineLabel: "Linea di copertura",
    bbtShiftRule: {
      standard: "Rialzo confermato dalla regola di base: tre misurazioni sopra la linea di copertura, la terza di almeno 0,2 °C (0,36 °F).",
      fourth_reading: "Rialzo confermato dall'eccezione della quarta misurazione: la terza superava la linea di copertura di meno di 0,2 °C (0,36 °F) e una quarta misurazione sopra di essa ha confermato il rialzo.",
      one_dip: "Rialzo confermato dall'eccezione di un calo: una misurazione durante il rialzo è scesa sulla linea di copertura o sotto e non è stata contata; le successive sono rimaste sopra, l'ultima di almeno 0,2 °C (0,36 °F).",
    },
    bbtProbableOvulationLabel: "Probabile ovulazione",
    bbtExcludedOutOfRange: "fuori dall'intervallo di analisi",
    bbtExcludedDisturbed: "malattia, disturbi del sonno o alcol",
    bbtExcludedManual: "esclusa da te",
    bbtExcludedNote: (low: string, high: string) =>
      `Le rilevazioni tra parentesi quadre non sono considerate per individuare un rialzo della temperatura: valori sotto ${low} o sopra ${high}, giorni segnati come «Malattia», «Disturbi del sonno» o «Alcol» e quelle che hai escluso tu. Restano nei tuoi dati.`,
    bbtOverlayToggle: "Mostra il ciclo precedente",
    bbtOverlayNote:
      "I segni punteggiati mostrano le tue misurazioni del ciclo precedente negli stessi giorni del ciclo, solo per confronto. Non sono una previsione per questo ciclo.",
    bbtOverlayPreviousLabel: "Ciclo precedente",
    bbtFarFromUsual: (time: string, usual: string) => `rilevata alle ${time}, di solito ${usual}`,
    bbtNewThermometer: "termometro nuovo",
    cycleHistory: {
      title: "Storico dei cicli",
      subtitle:
        "Ogni ciclo concluso come l’hai registrato, dal più recente. Descrive cicli passati e non prevede nulla.",
      caption:
        "Cicli conclusi: data di inizio, durata e cosa mostravano le temperature registrate.",
      start: "Inizio",
      length: "Durata",
      shift: "Rialzo termico",
      luteal: "Fase luteale (stima)",
      excluded: "Misurazioni escluse",
      details: "Note di misurazione",
      shiftStandard: "Confermato (regola standard)",
      shiftFourthReading: "Confermato (eccezione della quarta misurazione)",
      shiftOneDip: "Confermato (eccezione di un calo)",
      shiftNone: "Nessun rialzo",
      shiftNotAssessable: "Non valutabile (poche misurazioni)",
      newThermometer: (day: number) => `Nuovo termometro dal giorno ${day}`,
      farFromUsual: (count: number) =>
        count === 1
          ? "1 misurazione lontana dall’orario abituale"
          : `${count} misurazioni lontane dall’orario abituale`,
      bbtNote:
        "Il rialzo è letto con lo stesso controllo del grafico della temperatura. La fase luteale conta i giorni dopo l’ovulazione stimata, il giorno prima della prima misurazione più alta, e compare solo dove un rialzo è stato confermato. Le misurazioni escluse restano nei tuoi dati.",
    },
    advancedInsights: {
      title: "Analisi avanzate",
      subtitle: "Pattern premium calcolati solo dalla tua cronologia locale recente.",
      weightedAverageTitle: "Media ponderata",
      weightedAverageDescription: (count: number) =>
        `I cicli recenti pesano di più, in base agli ultimi ${count} cicli completati.`,
      patternDriftTitle: "Deriva del pattern",
      patternDriftStableValue: "Ritmo stabile",
      patternDriftDriftingValue: "In deriva",
      patternDriftStrongValue: "Deriva forte",
      patternDriftStableDescription: (recent: number, baseline: number) =>
        `Media recente ${recent.toFixed(1)} g rispetto alla base ${baseline.toFixed(1)} g.`,
      patternDriftDescription: (
        delta: number,
        recent: number,
        baseline: number,
      ) =>
        `Media recente ${recent.toFixed(1)} g rispetto alla base ${baseline.toFixed(1)} g (${delta > 0 ? "+" : ""}${delta.toFixed(1)} g).`,
      anomalousCycleTitle: "Ciclo anomalo",
      anomalousCycleLongerValue: "Più lungo del solito",
      anomalousCycleShorterValue: "Più corto del solito",
      anomalousCycleDescription: (
        cycleLength: number,
        baselineLength: number,
        deltaDays: number,
      ) =>
        `Ultimo ciclo completato ${cycleLength} g rispetto ai ${baselineLength.toFixed(1)} g attesi (${deltaDays > 0 ? "+" : ""}${deltaDays.toFixed(1)} g).`,
      seasonalPatternTitle: "Pattern stagionale",
      seasonalPatternDescription: (
        longestSeason: string,
        longestAverage: number,
        shortestSeason: string,
        shortestAverage: number,
        deltaDays: number,
      ) =>
        `I tuoi cicli sembrano più lunghi in ${longestSeason} (${longestAverage.toFixed(1)} g) e più corti in ${shortestSeason} (${shortestAverage.toFixed(1)} g), con una differenza di ${deltaDays.toFixed(1)} g.`,
      phaseMoodContrastTitle: "Contrasto dell'umore per fase",
      phaseMoodContrastValue: (bestPhase: string, worstPhase: string) =>
        `${bestPhase} vs ${worstPhase}`,
      phaseMoodContrastDescription: (
        bestPhase: string,
        bestAverageMood: number,
        worstPhase: string,
        worstAverageMood: number,
        deltaMood: number,
      ) =>
        `L'umore medio è più alto in ${bestPhase} (${bestAverageMood.toFixed(1)}/5) e più basso in ${worstPhase} (${worstAverageMood.toFixed(1)}/5), con una differenza di ${deltaMood.toFixed(1)} punti.`,
      phaseSymptomPeakTitle: "Picco di sintomo per fase",
      phaseSymptomPeakDescription: (
        phase: string,
        symptom: string,
        percentage: number,
        totalDays: number,
      ) =>
        `${symptom} compare più spesso nella fase ${phase}, nel ${percentage.toFixed(0)}% di ${totalDays} giorni registrati.`,
      shortLutealTitle: "Fase luteale corta",
      shortLutealValue: (averageDays: number) =>
        `Media ${averageDays.toFixed(1)} g`,
      shortLutealDescription: (count: number) =>
        `Fase luteale osservata inferiore a 10 giorni in ${count} cicli recenti. Il valore tipico è 11-14 giorni. Una fase luteale corta può influenzare il concepimento — considera di parlarne con un medico.`,
      seasonLabels: {
        winter: "inverno",
        spring: "primavera",
        summer: "estate",
        autumn: "autunno",
      },
      daysValue: (value: string) => `${value} g`,
    },
    advancedFertility: {
      title: "Fertilità avanzata",
      subtitle:
        "Segnali di fertilità premium a partire dalla tua cronologia locale di BBT e muco cervicale.",
      observedLutealTitle: "Fase luteale osservata",
      observedLutealDescription: (count: number, value: string) =>
        `Media derivata dai segnali in ${count} cicli recenti: ${value} g.`,
      lutealConsistencyTitle: "Costanza luteale",
      lutealConsistencyStableValue: "Costante",
      lutealConsistencyVariableValue: "Con qualche variazione",
      lutealConsistencyStrongValue: "Variabile",
      lutealConsistencyDescription: (
        count: number,
        minDays: number,
        maxDays: number,
        spreadDays: number,
      ) =>
        `I giorni luteali osservati variano da ${minDays} a ${maxDays} g in ${count} cicli (${spreadDays.toFixed(1)} g di scarto).`,
      signalCoverageTitle: "Copertura dei segnali",
      signalCoverageValue: (count: number, total: number) => `${count}/${total} cicli`,
      signalCoverageDescription: (count: number, total: number) =>
        `Muco di qualità fertile o un rialzo termico è comparso in ${count} dei tuoi ultimi ${total} cicli completati.`,
      thermalShiftTitle: "Rialzo termico",
      thermalShiftConfirmedValue: "Confermato",
      thermalShiftBuildingValue: "In corso",
      thermalShiftConfirmedDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `Il ciclo corrente mostra un rialzo stabile di +${rise} ${unit} su ${count} rilevazioni.`,
      thermalShiftBuildingDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `Si sta formando un possibile rialzo di +${rise} ${unit} su ${count} rilevazioni.`,
      ovulationConfirmationTitle: "Conferma dell'ovulazione",
      ovulationConfirmationConfirmedValue: "Segnali allineati",
      ovulationConfirmationBuildingValue: "Segnali in progressione",
      ovulationConfirmationDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `Il muco di tipo picco e l'ultimo rialzo termico sono stati registrati lo stesso giorno: ${date}.`
          : `Muco di tipo picco registrato il ${date}, e l'ultimo rialzo termico è seguito ${gapDays} g dopo.`,
      ovulationConfirmationConfirmedHint:
        "Di solito significa che l'ovulazione è probabilmente avvenuta di recente e che la finestra fertile potrebbe chiudersi.",
      ovulationConfirmationBuildingHint:
        "Continua a registrare la BBT nelle prossime 1-2 mattine per vedere se si trasforma in un rialzo confermato.",
      lhPeakTitle: "Picco LH",
      lhPeakLoggedValue: "Picco registrato",
      lhPeakAlignedValue: "Picco + rialzo termico",
      lhPeakLoggedDescription: (date: string) =>
        `Un test LH di picco è stato registrato il ${date}.`,
      lhPeakAlignedDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `Un test LH di picco e l'ultimo rialzo termico sono stati registrati lo stesso giorno: ${date}.`
          : `Un test LH di picco è stato registrato il ${date}, e l'ultimo rialzo termico è seguito ${gapDays} g dopo.`,
      lhPeakLoggedHint:
        "Un picco LH compare spesso vicino ai giorni più fertili. Continua a registrare la BBT nelle prossime 1-3 mattine.",
      lhPeakAlignedHint:
        "Un picco LH con un rialzo termico successivo suggerisce che i giorni più fertili sono probabilmente appena passati.",
      daysValue: (value: string) => `${value} g`,
      thermalShiftConfirmedHint:
        "Un rialzo sostenuto di solito significa che l'ovulazione potrebbe essere avvenuta di recente. Continua a registrare per confermare che resti elevata.",
      thermalShiftBuildingHint:
        "Continua a registrare la BBT per altre 2-3 mattine prima di considerarlo un rialzo confermato.",
    },
    personalForecasts: {
      title: "Previsioni personali",
      subtitle:
        "Suggerimenti premium su cosa potrebbe indicare il ripetersi dei tuoi sintomi.",
      aroundNowValue: "Intorno a ora",
      inDaysValue: (days: number) => (days === 1 ? "Tra 1 giorno" : `Tra ${days} giorni`),
      inDayRangeValue: (start: number, end: number) => `Tra ${start}-${end} giorni`,
      descriptionSingle: (day: number) =>
        `Di solito intorno al giorno ${day} del ciclo.`,
      descriptionRange: (start: number, end: number) =>
        `Di solito intorno ai giorni ${start}-${end} del ciclo.`,
    },
    extendedReports: {
      title: "Report estesi",
      subtitle: "Confronta i tuoi cicli completati recenti fianco a fianco.",
      summary: (count: number, minDays: number, maxDays: number) =>
        `${count} cicli completati. Intervallo ${minDays}-${maxDays} g.`,
      rowTitle: (date: string) => `Inizio ${date}`,
      cycleLengthLabel: (days: number) => `Ciclo ${days} g`,
      periodLengthLabel: (days: number) => `Mestruazioni ${days} g`,
      comparisonLabels: {
        longer: "Più lungo del tuo pattern abituale",
        shorter: "Più corto del tuo pattern abituale",
        variable: "All'interno di un pattern variabile",
      },
    },
    premiumLock: {
      eyebrowLabel: "Premium",
      ctaLabel: "Apri Ovumcy Cloud",
      advancedInsights: {
        title: "Analisi avanzate",
        description:
          "Medie ponderate, rilevamento della deriva, avvisi di cicli atipici, pattern stagionali e previsioni personali in base alla tua cronologia.",
      },
      advancedFertility: {
        title: "Fertilità avanzata",
        description:
          "Registra i test LH, i rialzi termici della BBT, la conferma dell'ovulazione, la costanza della fase luteale e i picchi LH.",
      },
      extendedReports: {
        title: "Report estesi",
        description:
          "Confronta ogni ciclo completato recente fianco a fianco: lunghezza, giorni di mestruazioni ed etichette di variazione.",
      },
    },
    reliabilityLabels: {
      early: "Stima iniziale",
      building: "Pattern in costruzione",
      stable: "Pattern più stabile",
      variable: "Pattern variabile",
    },
    reliabilitySample: (count: number) => `Basato su ${count} cicli completati.`,
    reliabilitySampleRecent: (count: number) =>
      `Basato sugli ultimi ${count} cicli completati.`,
    reliabilityHint:
      "Più cicli completati rendono l'intervallo previsto più stabile.",
    reliabilityHintVariable:
      "Le previsioni possono variare di più quando la lunghezza del ciclo cambia da ciclo a ciclo.",
    phaseLabels: {
      unknown: "Sconosciuta",
      menstrual: "Mestruale",
      follicular: "Follicolare",
      fertile: "Fertile",
      ovulation: "Ovulazione",
      luteal: "Luteale",
    },
    phaseIcons: statsCopyEn.phaseIcons,
  },
  da: {
    title: "Indsigt",
    subtitle: "Se, hvordan din cykluslængde, dine faser og de faktorer, du har registreret, ændrer sig over tid.",
    noData: "-",
    dataNotice: "Der er stadig kun få data. Billedet bliver skarpere, jo flere cyklusser du registrerer.",
    emptyTitle: "Bliv ved med at registrere for at få indsigt",
    emptyBodyZero:
      "Gennemfør 3 cyklusser for at få indsigt. Begynd med at registrere første dag i din næste menstruation.",
    emptyBodyOne:
      "Du får indsigt, når du har 3 afsluttede cyklusser bag dig. Bliv ved med at registrere første dag i hver menstruation.",
    emptyProgressHint: "Forudsigelserne bliver tydeligere efter mindst 3 afsluttede cyklusser.",
    emptyActionLabel: "Registrer i dag, så går det hurtigere",
    completedCyclesProgress: (count: number) => `Cyklus ${count} af 3 afsluttet`,
    completedCyclesCount: (count: number) =>
      count === 1 ? `${count} afsluttet cyklus` : `${count} afsluttede cyklusser`,
    irregularNotice: (minDays: number, maxDays: number) =>
      `Dine cyklusser varierer fra ${minDays} til ${maxDays} dage. Det er en uregelmæssig rytme. Forudsigelserne er omtrentlige.`,
    irregularRecommendation: "Overvej at slå tilstanden for uregelmæssig cyklus til under Indstillinger.",
    ageVariabilityHint:
      "Efter de 45 år bliver cyklusserne ofte mindre forudsigelige. Hvis to cyklusser i træk adskiller sig med 7 dage eller mere i længde, og det sker igen inden for de næste 10 cyklusser, kan det være et tidligt tegn på overgangsalder – overvej at tale med en sundhedsfaglig.",
    dataDrivenRangeHint:
      "Din forudsigelse vises som et interval, der afspejler, hvor meget din cykluslængde varierer.",
    shortCycleNotice:
      "Flere af dine seneste cyklusser er kortere end 24 dage. Så korte cyklusser er mindre almindelige – overvej at tale med en sundhedsfaglig om det.",
    longCycleNotice:
      "Flere af dine seneste cyklusser er længere end 45 dage. Så lange cyklusser er mindre almindelige og kan have mange årsager – overvej at tale med en sundhedsfaglig om det.",
    lastCycleLength: "Seneste cyklus",
    lastPeriodLength: "Menstruation",
    currentPhase: "Fase · estimat",
    currentCycleDayValue: (day: number) => `Cyklusdag ${day}`,
    predictionReliability: "Forudsigelsens pålidelighed",
    factsOnlyTitle: "Kun fakta",
    factsOnlyValue: "Forudsigelser slået fra",
    factsOnlyHint:
      "I denne tilstand viser siden kun din registrerede historik og ikke estimater.",
    mucusFertilityTitle: "Høj fertilitet",
    mucusFertilityValue: "Slimsignal",
    mucusFertilityDescription: (date: string) =>
      `Slim af toptypen blev registreret den ${date}.`,
    cycleLengthCard: "Cykluslængde",
    cycleRange: "Interval",
    averageLabel: "Gennemsnit",
    medianLabel: "median",
    cycleRangeSummary: (minDays: number, maxDays: number) =>
      `Fra ${minDays} til ${maxDays} dage`,
    daysShort: "d",
    daysValue: (days: number) => `${days} d`,
    factorContextTitle: "Seneste cyklusfaktorer",
    factorContextWindow: (days: number) => `Registreret inden for de seneste ${days} dage.`,
    factorContextHint:
      "Disse mærker kan give sammenhæng, når timingen virker mindre ensartet, men de beviser ikke en medicinsk årsag.",
    factorPatternLabels: {
      longer: "Faktorer, der ses oftere i længere cyklusser",
      shorter: "Faktorer, der ses oftere i kortere cyklusser",
      variable: "Faktorer, der ses i varierende cyklusser",
    },
    factorRecentCyclesTitle: "Sammenhæng i de seneste cyklusser",
    factorCycleLength: (days: number) => `Cyklus på ${days} dage`,
    factorCycleDates: (start: string, end: string) => `${start} til ${end}`,
    factorCycleKinds: {
      longer: "Længere end din normale median",
      shorter: "Kortere end din normale median",
      variable: "Inden for et varierende mønster",
    },
    cycleTrend: "Udvikling i cyklus",
    recentCycles: "Seneste cyklusser",
    recentCyclesSubtitle: "Dine seneste afsluttede cyklusser, nyeste først.",
    noCycleData: "Der er endnu ingen afsluttede cyklusser.",
    noShiftTag: "ingen stigning",
    noShiftRowLabel:
      "Temperaturen blev registreret de fleste dage i denne cyklus og viser ingen bekræftet stigning.",
    noShiftNote:
      "Ingen stigning: Temperaturen blev registreret de fleste dage i den cyklus, og kontrollen af temperaturstigningen fandt ingen vedvarende stigning. Den cyklus er udeladt fra dit estimat af lutealfasen, og dens estimerede faser tegnes ikke. Det beskriver kun dine registrerede målinger.",
    cycleStack: {
      title: "Dine seneste cyklusser side om side",
      subtitle:
        "Én række for hver afsluttet cyklus, alle på samme skala – jo længere række, jo længere cyklus.",
      truncated:
        "En cyklus, der er længere end skalaen, bliver skåret af ved kanten. Se den rigtige længde i tallet ved siden af.",
      count: (shown: number, total: number) =>
        `Viser ${shown} af ${total} afsluttede cyklusser.`,
      hiddenNote:
        "Ældre cyklusser er ikke med, så hvis der var usædvanligt korte eller lange cyklusser blandt dem, ses de ikke her.",
      length: (days: number) => `${days} d.`,
      rowSummary: (date: string, length: number, period: number, logged: number) =>
        `Cyklus, der startede ${date}. Længde: ${length} d. Menstruation: ${period} d. Dage med registreringer: ${logged}.`,
      rowFertile: (start: number, end: number) =>
        `Frugtbart vindue (estimat): dag ${start} til dag ${end}.`,
      rowNoShift:
        "Temperaturen er målt de fleste dage i denne cyklus, men der er ikke fundet en tydelig temperaturstigning.",
      noShiftTag: "intet skift",
      noShiftNote:
        "Ingen stigning: temperaturen er målt de fleste dage i cyklussen, men der er ikke fundet en vedvarende temperaturstigning. Sådan en cyklus tæller ikke med, når længden af lutealfasen estimeres, og dens faser bliver ikke vist. Det siger kun noget om dine målinger.",
      legendPeriod: "Menstruation",
      legendFertile: "Estimeret frugtbart vindue",
      legendOther: "Andre dage",
      legendLogged: "Dag med registrering",
      legendEstimate:
        "Faserne og det frugtbare vindue er estimeret ud fra cyklussernes længde – de er ikke målt.",
    },
    chartActualLabel: "Cyklusdage",
    chartAverageLabel: "Gennemsnit",
    symptomFrequency: "Symptomhyppighed",
    symptomFrequencySummary: (count: number) =>
      count === 1 ? "1 dag" : `${count} dage`,
    noSymptomData: "Der er endnu ingen registreret symptomhistorik.",
    lastCycleSymptomsTitle: "Symptomer i seneste cyklus",
    lastCycleSymptomsSubtitle: "Det, der oftest viste sig i din seneste afsluttede cyklus.",
    noCycleSymptomData: "Der er endnu ingen symptomdata fra den seneste afsluttede cyklus.",
    symptomPatternsTitle: "Symptommønstre",
    symptomPatternsSubtitle: "Mønstre ud fra symptomer, der gentager sig på samme tidspunkt i afsluttede cyklusser.",
    symptomPatternDay: (day: number) => `Typisk omkring cyklusdag ${day}`,
    symptomPatternDays: (start: number, end: number) =>
      `Typisk omkring cyklusdag ${start} til ${end}`,
    phaseMoodTitle: "Humør i faserne",
    phaseMoodSubtitle: "Gennemsnitligt registreret humør i dine registrerede cyklusfaser.",
    phaseMoodEmpty: "Der er endnu ingen humørregistreringer i denne fase.",
    phaseMoodCount: (count: number) => (count === 1 ? "1 registreret dag" : `${count} registrerede dage`),
    phaseSymptomsTitle: "Symptomer i faserne",
    phaseSymptomsSubtitle: "De symptomer, du oftest har registreret i hver fase.",
    phaseSymptomsEmpty: "Der er endnu intet gentaget symptommønster i denne fase.",
    phaseSymptomsDays: (count: number) =>
      count === 1 ? "1 registreret dag i denne fase" : `${count} registrerede dage i denne fase`,
    sexActivityTitle: "Registreret sex pr. cyklusdag",
    sexActivitySubtitle:
      "Dage, hvor du har markeret sex i afsluttede cyklusser, grupperet efter cyklusdag. Kun det, du har registreret, tælles med.",
    sexActivitySummary: (count: number) =>
      count === 1 ? "1 registreret dag i afsluttede cyklusser" : `${count} registrerede dage i afsluttede cyklusser`,
    sexActivityCycles: (count: number) => `Afsluttede cyklusser: ${count}`,
    sexActivityDaysRange: (start: number, end: number) => `Dag ${start}–${end}`,
    sexActivityDaysOpen: (start: number) => `Dag ${start} og senere`,
    sexActivityBucketDays: (count: number) =>
      count === 1 ? "1 dag" : `${count} dage`,
    sexActivitySplit: (
      protectedLabel: string,
      protectedCount: number,
      unprotectedLabel: string,
      unprotectedCount: number,
    ) => `${protectedLabel}: ${protectedCount} · ${unprotectedLabel}: ${unprotectedCount}`,
    sexActivityNote:
      "En optælling af dine egne registreringer. Den siger ikke noget om risikoen for graviditet og er ikke en præventionsmetode.",
    sexActivityEmpty:
      "Der er endnu ikke nok data: Her skal du have nogle afsluttede cyklusser, hvor du har markeret sex.",
    historyStatementsTitle: "Hvad din historik viser",
    historyStatementsSubtitle:
      "Udsagn ud fra de dage, du har registreret. De beskriver dine registreringer, ikke en årsag.",
    statementCycleTrendShorter: (days: number) =>
      `Dine seneste cyklusser er omkring ${days} ${days === 1 ? "dag" : "dage"} kortere end de tidligere.`,
    statementCycleTrendLonger: (days: number) =>
      `Dine seneste cyklusser er omkring ${days} ${days === 1 ? "dag" : "dage"} længere end de tidligere.`,
    statementCycleTrendSteady: (count: number) =>
      `Din cykluslængde har været stabil i ${count} afsluttet${count === 1 ? " cyklus" : "e cyklusser"}.`,
    statementCycleTrendWindow: (count: number) =>
      `Sammenlignet på tværs af ${count} afsluttet${count === 1 ? " cyklus" : "e cyklusser"}.`,
    statementSymptomRecurrence: (count: number, total: number) =>
      `Registreret i ${count} af ${total} registrerede ${total === 1 ? "fase" : "faser"}.`,
    bbtTitle: "BBT-udvikling",
    bbtTableToggle: "Målinger som tabel",
    cycleTableToggle: "Cykluslængder som tabel",
    bbtNeedReadings: (required: number, count: number) =>
      `Grafen kræver mindst ${required} målinger i denne cyklus; indtil videre har du registreret ${count}.`,
    bbtUnitCelsius: "°C",
    bbtUnitFahrenheit: "°F",
    bbtCaption:
      "BBT vises kun, når du registrerer den. Målingerne bliver på din enhed og vises kun for den nuværende cyklus.",
    bbtCoverlineLabel: "Dækningslinje",
    bbtShiftRule: {
      standard: "Stigningen er bekræftet efter standardreglen: tre målinger over dækningslinjen, hvor den tredje ligger mindst 0,2 °C (0,36 °F) over den.",
      fourth_reading: "Stigningen er bekræftet efter undtagelsen med fjerde måling: Den tredje måling lå mindre end 0,2 °C (0,36 °F) over dækningslinjen, og en fjerde måling over den bekræftede stigningen.",
      one_dip: "Stigningen er bekræftet efter undtagelsen med ét dyk: Én måling inde i stigningen faldt til eller under dækningslinjen og blev ikke talt med. De næste målinger blev over den, og den sidste lå mindst 0,2 °C (0,36 °F) over.",
    },
    bbtProbableOvulationLabel: "Sandsynlig ægløsning",
    bbtExcludedOutOfRange: "uden for måleområdet",
    bbtExcludedDisturbed: "sygdom, forstyrret søvn eller alkohol",
    bbtExcludedManual: "udeladt af dig",
    bbtExcludedNote: (low: string, high: string) =>
      `Målinger i parentes er udeladt fra kontrollen af temperaturstigningen: værdier under ${low} eller over ${high}, dage markeret med sygdom, forstyrret søvn eller alkohol og målinger, du selv har udeladt. De bliver i dine registreringer.`,
    bbtOverlayToggle: "Vis den forrige cyklus",
    bbtOverlayNote:
      "De prikkede markeringer viser målingerne fra din forrige cyklus på de samme cyklusdage, kun til sammenligning. De er ikke en forudsigelse for denne cyklus.",
    bbtOverlayPreviousLabel: "Forrige cyklus",
    bbtFarFromUsual: (time: string, usual: string) => `målt kl. ${time}, normalt ${usual}`,
    bbtNewThermometer: "nyt termometer",
    cycleHistory: {
      title: "Cyklushistorik",
      subtitle:
        "Hver afsluttet cyklus, som du har registreret den, nyeste først. Den beskriver tidligere cyklusser og forudsiger ikke noget.",
      caption: "Afsluttede cyklusser: startdato, længde og hvad de registrerede temperaturer viste.",
      start: "Start",
      length: "Længde",
      shift: "Temperaturstigning",
      luteal: "Lutealfase (estimat)",
      excluded: "Udeladte målinger",
      details: "Noter om målingen",
      shiftStandard: "Bekræftet (standardregel)",
      shiftFourthReading: "Bekræftet (undtagelse med fjerde måling)",
      shiftOneDip: "Bekræftet (undtagelse med ét dyk)",
      shiftNone: "Ingen stigning",
      shiftNotAssessable: "Kan ikke vurderes (for få målinger)",
      newThermometer: (day: number) => `Nyt termometer fra dag ${day}`,
      farFromUsual: (count: number) =>
        `${count} ${count === 1 ? "måling" : "målinger"} langt fra det sædvanlige tidspunkt`,
      bbtNote:
        "Stigningen aflæses med samme kontrol som temperaturgrafen. Lutealfasen tæller dagene efter den estimerede ægløsning, dagen før den første højere måling, og vises kun, hvor en stigning er bekræftet. Udeladte målinger bliver i dine registreringer.",
    },
    advancedInsights: {
      title: "Avanceret indsigt",
      subtitle: "Premium-mønstre, der kun udledes af din seneste lokale cyklushistorik.",
      weightedAverageTitle: "Vægtet gennemsnit",
      weightedAverageDescription: (count: number) =>
        `De seneste cyklusser vægtes mod dine sidste ${count} afsluttede cyklusser.`,
      patternDriftTitle: "Mønsterforskydning",
      patternDriftStableValue: "Stabil rytme",
      patternDriftDriftingValue: "Forskyder sig",
      patternDriftStrongValue: "Kraftig forskydning",
      patternDriftStableDescription: (recent: number, baseline: number) =>
        `Seneste gennemsnit ${recent.toFixed(1)} d mod udgangspunkt ${baseline.toFixed(1)} d.`,
      patternDriftDescription: (
        delta: number,
        recent: number,
        baseline: number,
      ) =>
        `Seneste gennemsnit ${recent.toFixed(1)} d mod udgangspunkt ${baseline.toFixed(1)} d (${delta > 0 ? "+" : ""}${delta.toFixed(1)} d).`,
      anomalousCycleTitle: "Usædvanlig cyklus",
      anomalousCycleLongerValue: "Længere end sædvanligt",
      anomalousCycleShorterValue: "Kortere end sædvanligt",
      anomalousCycleDescription: (
        cycleLength: number,
        baselineLength: number,
        deltaDays: number,
      ) =>
        `Seneste afsluttede cyklus ${cycleLength} d mod forventet ${baselineLength.toFixed(1)} d (${deltaDays > 0 ? "+" : ""}${deltaDays.toFixed(1)} d).`,
      seasonalPatternTitle: "Årstidsmønster",
      seasonalPatternDescription: (
        longestSeason: string,
        longestAverage: number,
        shortestSeason: string,
        shortestAverage: number,
        deltaDays: number,
      ) =>
        `Cyklusserne ser ud til at være længst i ${longestSeason} (${longestAverage.toFixed(1)} d) og kortest i ${shortestSeason} (${shortestAverage.toFixed(1)} d), et udsving på ${deltaDays.toFixed(1)} d.`,
      phaseMoodContrastTitle: "Humørforskel mellem faser",
      phaseMoodContrastValue: (bestPhase: string, worstPhase: string) =>
        `${bestPhase} mod ${worstPhase}`,
      phaseMoodContrastDescription: (
        bestPhase: string,
        bestAverageMood: number,
        worstPhase: string,
        worstAverageMood: number,
        deltaMood: number,
      ) =>
        `Det gennemsnitlige humør er højest i ${bestPhase} (${bestAverageMood.toFixed(1)}/5) og lavest i ${worstPhase} (${worstAverageMood.toFixed(1)}/5), en forskel på ${deltaMood.toFixed(1)} point.`,
      phaseSymptomPeakTitle: "Symptomtop i fasen",
      phaseSymptomPeakDescription: (
        phase: string,
        symptom: string,
        percentage: number,
        totalDays: number,
      ) =>
        `${symptom} optræder oftest i fasen ${phase}, på ${percentage.toFixed(0)} % af ${totalDays} registrerede dage.`,
      shortLutealTitle: "Kort lutealfase",
      shortLutealValue: (averageDays: number) =>
        `${averageDays.toFixed(1)} d i gennemsnit`,
      shortLutealDescription: (count: number) =>
        `Observeret lutealfase under 10 dage i ${count} af de seneste cyklusser. Typisk er 11-14 dage. En kort lutealfase kan påvirke muligheden for at blive gravid – overvej at tale med en læge om det.`,
      seasonLabels: {
        winter: "Vinter",
        spring: "Forår",
        summer: "Sommer",
        autumn: "Efterår",
      },
      daysValue: (value: string) => `${value} d`,
    },
    advancedFertility: {
      title: "Avanceret fertilitet",
      subtitle:
        "Premium-fertilitetssignaler, der udledes af din lokale BBT- og livmoderhalsslimhistorik.",
      observedLutealTitle: "Observeret lutealfase",
      observedLutealDescription: (count: number, value: string) =>
        `Gennemsnit udledt af signaler fra ${count} af de seneste ${count === 1 ? "cyklus" : "cyklusser"}: ${value} d.`,
      lutealConsistencyTitle: "Lutealfasens ensartethed",
      lutealConsistencyStableValue: "Ensartet",
      lutealConsistencyVariableValue: "Lidt variation",
      lutealConsistencyStrongValue: "Varierende",
      lutealConsistencyDescription: (
        count: number,
        minDays: number,
        maxDays: number,
        spreadDays: number,
      ) =>
        `De observerede lutealdage lå mellem ${minDays} og ${maxDays} d på tværs af ${count} cyklusser (${spreadDays.toFixed(1)} d spredning).`,
      signalCoverageTitle: "Signaldækning",
      signalCoverageValue: (count: number, total: number) => `${count}/${total} cyklusser`,
      signalCoverageDescription: (count: number, total: number) =>
        `Frugtbart slim eller en temperaturstigning viste sig i ${count} af dine sidste ${total} afsluttede cyklusser.`,
      thermalShiftTitle: "Temperaturstigning",
      thermalShiftConfirmedValue: "Bekræftet",
      thermalShiftBuildingValue: "Under opbygning",
      thermalShiftConfirmedDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `Den nuværende cyklus viser en vedvarende stigning på +${rise} ${unit} over ${count} målinger.`,
      thermalShiftBuildingDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `En mulig stigning på +${rise} ${unit} er under opbygning over ${count} målinger.`,
      ovulationConfirmationTitle: "Bekræftelse af ægløsning",
      ovulationConfirmationConfirmedValue: "Signalerne stemmer overens",
      ovulationConfirmationBuildingValue: "Signalerne er under opbygning",
      ovulationConfirmationDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `Slim af toptypen og den seneste temperaturstigning blev begge registreret den ${date}.`
          : `Slim af toptypen blev registreret den ${date}, og den seneste temperaturstigning fulgte ${gapDays} d senere.`,
      ovulationConfirmationConfirmedHint:
        "Det betyder som regel, at ægløsningen sandsynligvis er sket for nylig, og at det frugtbare vindue kan være ved at lukke.",
      ovulationConfirmationBuildingHint:
        "Bliv ved med at registrere BBT de næste 1-2 morgener for at se, om det bliver til en bekræftet stigning.",
      lhPeakTitle: "LH-top",
      lhPeakLoggedValue: "Top registreret",
      lhPeakAlignedValue: "Top + temperaturstigning",
      lhPeakLoggedDescription: (date: string) =>
        `En LH-test med top blev registreret den ${date}.`,
      lhPeakAlignedDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `En LH-test med top og den seneste temperaturstigning blev begge registreret den ${date}.`
          : `En LH-test med top blev registreret den ${date}, og den seneste temperaturstigning fulgte ${gapDays} d senere.`,
      lhPeakLoggedHint:
        "En LH-test med top falder ofte tæt på de mest frugtbare dage. Bliv ved med at registrere BBT de næste 1-3 morgener.",
      lhPeakAlignedHint:
        "LH-top og en senere stigning tyder på, at de mest frugtbare dage sandsynligvis lige er overstået.",
      daysValue: (value: string) => `${value} d`,
      thermalShiftConfirmedHint:
        "En vedvarende stigning betyder som regel, at ægløsningen kan være sket for nylig. Bliv ved med at registrere for at se, om den holder sig oppe.",
      thermalShiftBuildingHint:
        "Bliv ved med at registrere BBT i yderligere 2-3 morgener, før du regner det for en bekræftet stigning.",
    },
    personalForecasts: {
      title: "Personlige forudsigelser",
      subtitle:
        "Premium-fingerpeg om, hvad tidspunkterne for dine tilbagevendende symptomer kan tyde på næste gang.",
      aroundNowValue: "Omkring nu",
      inDaysValue: (days: number) => (days === 1 ? "Om 1 dag" : `Om ${days} dage`),
      inDayRangeValue: (start: number, end: number) => `Om ${start}-${end} dage`,
      descriptionSingle: (day: number) => `Typisk omkring cyklusdag ${day}.`,
      descriptionRange: (start: number, end: number) =>
        `Typisk omkring cyklusdag ${start}-${end}.`,
    },
    extendedReports: {
      title: "Udvidede rapporter",
      subtitle: "Sammenlign de seneste afsluttede cyklusser side om side.",
      summary: (count: number, minDays: number, maxDays: number) =>
        `Viser ${count} afsluttede cyklusser. Interval ${minDays}-${maxDays} d.`,
      rowTitle: (date: string) => `Startede ${date}`,
      cycleLengthLabel: (days: number) => `Cyklus ${days} d`,
      periodLengthLabel: (days: number) => `Menstruation ${days} d`,
      comparisonLabels: {
        longer: "Længere end dit sædvanlige mønster",
        shorter: "Kortere end dit sædvanlige mønster",
        variable: "Inden for et varierende mønster",
      },
    },
    premiumLock: {
      eyebrowLabel: "Premium",
      ctaLabel: "Åbn Ovumcy Cloud",
      advancedInsights: {
        title: "Avanceret indsigt",
        description:
          "Vægtede gennemsnit, registrering af forskydning, advarsler om usædvanlige cyklusser, årstidsmønstre og personlige forudsigelser ud fra din cyklushistorik.",
      },
      advancedFertility: {
        title: "Avanceret fertilitet",
        description:
          "Følg LH-tests, BBT-temperaturstigninger, bekræftelse af ægløsning, lutealfasens ensartethed og LH-toppe.",
      },
      extendedReports: {
        title: "Udvidede rapporter",
        description:
          "Sammenlign hver af de seneste afsluttede cyklusser side om side med længde, menstruation og variationsmærker.",
      },
    },
    reliabilityLabels: {
      early: "Tidligt estimat",
      building: "Mønster under opbygning",
      stable: "Mere stabilt mønster",
      variable: "Varierende mønster",
    },
    reliabilitySample: (count: number) => `Baseret på ${count} afsluttede cyklusser.`,
    reliabilitySampleRecent: (count: number) =>
      `Baseret på de seneste ${count} afsluttede cyklusser.`,
    reliabilityHint:
      "Jo flere afsluttede cyklusser, jo mere stabilt bliver det forudsagte interval.",
    reliabilityHintVariable:
      "Forudsigelserne kan svinge mere, når cykluslængden ændrer sig fra cyklus til cyklus.",
    phaseLabels: {
      unknown: "Ukendt",
      menstrual: "Menstruation",
      follicular: "Follikelfase",
      fertile: "Frugtbar",
      ovulation: "Ægløsning",
      luteal: "Lutealfase",
    },
    phaseIcons: statsCopyEn.phaseIcons,
  },
  ms: {
    title: "Statistik",
    subtitle: "Lihat bagaimana panjang kitaran, fasa dan faktor yang direkodkan berubah dari semasa ke semasa.",
    noData: "-",
    dataNotice: "Data masih terhad. Gambaran akan menjadi lebih jelas apabila anda merekod lebih banyak kitaran.",
    emptyTitle: "Terus merekod untuk membuka statistik",
    emptyBodyZero:
      "Lengkapkan 3 kitaran untuk membuka statistik. Mulakan dengan memasukkan hari pertama haid seterusnya anda.",
    emptyBodyOne:
      "Statistik dibuka selepas 3 kitaran selesai. Teruskan merekod hari pertama setiap haid.",
    emptyProgressHint: "Ramalan menjadi lebih jelas selepas sekurang-kurangnya 3 kitaran selesai.",
    emptyActionLabel: "Rekod hari ini untuk mempercepatkannya",
    completedCyclesProgress: (count: number) => `Kitaran ${count} daripada 3 selesai`,
    completedCyclesCount: (count: number) => `${count} kitaran selesai`,
    irregularNotice: (minDays: number, maxDays: number) =>
      `Kitaran anda berbeza daripada ${minDays} hingga ${maxDays} hari. Ini ialah rentak yang tidak teratur. Ramalan bersifat anggaran.`,
    irregularRecommendation: "Pertimbangkan untuk menghidupkan mod kitaran tidak teratur dalam tetapan.",
    ageVariabilityHint:
      "Selepas umur 45, kitaran selalunya kurang dapat diramal. Jika dua kitaran berturut-turut berbeza panjangnya 7 hari atau lebih dan ini berulang dalam 10 kitaran berikutnya, ia mungkin tanda awal perimenopaus - pertimbangkan untuk berjumpa profesional kesihatan.",
    dataDrivenRangeHint:
      "Ramalan anda memaparkan julat yang mencerminkan sejauh mana panjang kitaran anda berbeza.",
    shortCycleNotice:
      "Beberapa kitaran terkini anda lebih pendek daripada 24 hari. Kitaran sependek ini kurang lazim — pertimbangkan untuk membincangkannya dengan profesional kesihatan.",
    longCycleNotice:
      "Beberapa kitaran terkini anda lebih panjang daripada 45 hari. Kitaran sepanjang ini kurang lazim dan boleh mempunyai banyak punca — pertimbangkan untuk membincangkannya dengan profesional kesihatan.",
    lastCycleLength: "Kitaran terakhir",
    lastPeriodLength: "Haid",
    currentPhase: "Fasa · anggaran",
    currentCycleDayValue: (day: number) => `Hari kitaran ${day}`,
    predictionReliability: "Kebolehpercayaan ramalan",
    factsOnlyTitle: "Fakta sahaja",
    factsOnlyValue: "Ramalan dimatikan",
    factsOnlyHint:
      "Mod ini memastikan halaman tertumpu pada sejarah yang direkodkan dan bukan anggaran.",
    mucusFertilityTitle: "Kesuburan tinggi",
    mucusFertilityValue: "Isyarat lendir",
    mucusFertilityDescription: (date: string) =>
      `Lendir jenis puncak direkodkan pada ${date}.`,
    cycleLengthCard: "Panjang kitaran",
    cycleRange: "Julat",
    averageLabel: "Purata",
    medianLabel: "median",
    cycleRangeSummary: (minDays: number, maxDays: number) =>
      `Dari ${minDays} hingga ${maxDays} hari`,
    // Whole-day card values and the cycle-trend chart suffix. The abbreviation
    // matches the premium sections' `daysValue` so one stats screen never mixes
    // two day abbreviations.
    daysShort: "h",
    daysValue: (days: number) => `${days} h`,
    factorContextTitle: "Faktor kitaran terkini",
    factorContextWindow: (days: number) => `Direkodkan dalam ${days} hari terakhir.`,
    factorContextHint:
      "Tag ini boleh menambah konteks apabila masa kitaran terasa kurang konsisten, tetapi ia tidak membuktikan punca perubatan.",
    factorPatternLabels: {
      longer: "Faktor yang lebih kerap dilihat dalam kitaran yang lebih panjang",
      shorter: "Faktor yang lebih kerap dilihat dalam kitaran yang lebih pendek",
      variable: "Faktor yang dilihat merentas kitaran yang berubah-ubah",
    },
    factorRecentCyclesTitle: "Konteks kitaran terkini",
    factorCycleLength: (days: number) => `Kitaran ${days} hari`,
    factorCycleDates: (start: string, end: string) => `${start} hingga ${end}`,
    factorCycleKinds: {
      longer: "Lebih panjang daripada median biasa anda",
      shorter: "Lebih pendek daripada median biasa anda",
      variable: "Dalam corak yang berubah-ubah",
    },
    cycleTrend: "Trend kitaran",
    recentCycles: "Kitaran terkini",
    recentCyclesSubtitle: "Kitaran selesai terbaharu anda, yang terbaharu dahulu.",
    noCycleData: "Belum ada sejarah kitaran yang selesai.",
    noShiftTag: "tiada peralihan",
    noShiftRowLabel:
      "Suhu direkodkan pada kebanyakan hari kitaran ini dan tidak menunjukkan peralihan yang disahkan.",
    noShiftNote:
      "Tiada peralihan: suhu direkodkan pada kebanyakan hari kitaran itu dan pemeriksaan peralihan tidak menemui kenaikan berterusan. Kitaran itu dikecualikan daripada anggaran fasa luteal anda dan fasa anggarannya tidak dilukis. Ini hanya menggambarkan bacaan yang anda rekodkan.",
    cycleStack: {
      title: "Kitaran terkini anda, bersebelahan",
      subtitle:
        "Satu baris bagi setiap kitaran selesai, pada skala yang sama: baris yang lebih panjang ialah kitaran yang lebih panjang.",
      truncated:
        "Kitaran yang lebih panjang daripada skala akan dipotong pada tepi: baca panjang baris itu daripada nombor di sebelahnya.",
      count: (shown: number, total: number) =>
        `Memaparkan ${shown} daripada ${total} kitaran selesai.`,
      hiddenNote:
        "Kitaran yang lebih lama ditinggalkan, jadi kitaran yang luar biasa pendek atau panjang dalam kalangan itu tidak muncul di sini.",
      length: (days: number) => `${days} h`,
      rowSummary: (date: string, length: number, period: number, logged: number) =>
        `Kitaran bermula ${date}. Panjang: ${length} h. Haid: ${period} h. Hari dengan entri: ${logged}.`,
      rowFertile: (start: number, end: number) =>
        `Tempoh subur anggaran: hari ${start} hingga hari ${end}.`,
      rowNoShift:
        "Suhu direkodkan pada kebanyakan hari kitaran ini dan tidak menunjukkan peralihan yang disahkan.",
      noShiftTag: "tiada peralihan",
      noShiftNote:
        "Tiada peralihan: suhu direkodkan pada kebanyakan hari kitaran dan pemeriksaan peralihan tidak menemui kenaikan berterusan. Kitaran sebegini ditinggalkan daripada anggaran fasa luteal anda dan fasa anggarannya tidak dilukis. Ini hanya menggambarkan bacaan yang anda rekodkan.",
      legendPeriod: "Haid",
      legendFertile: "Tempoh subur anggaran",
      legendOther: "Hari lain",
      legendLogged: "Hari dengan entri",
      legendEstimate:
        "Fasa dan tempoh subur ialah anggaran daripada panjang kitaran, bukan ukuran.",
    },
    chartActualLabel: "Hari kitaran",
    chartAverageLabel: "Purata",
    symptomFrequency: "Kekerapan simptom",
    symptomFrequencySummary: (count: number) => `${count} hari`,
    noSymptomData: "Belum ada sejarah simptom yang direkodkan.",
    lastCycleSymptomsTitle: "Simptom kitaran terakhir",
    lastCycleSymptomsSubtitle: "Apa yang paling kerap muncul dalam kitaran selesai terakhir anda.",
    noCycleSymptomData: "Belum ada data simptom dalam kitaran selesai terakhir.",
    symptomPatternsTitle: "Corak simptom",
    symptomPatternsSubtitle: "Corak daripada masa simptom yang berulang merentas kitaran selesai.",
    symptomPatternDay: (day: number) => `Biasanya sekitar hari kitaran ${day}`,
    symptomPatternDays: (start: number, end: number) =>
      `Biasanya sekitar hari kitaran ${start} hingga ${end}`,
    phaseMoodTitle: "Mood mengikut fasa",
    phaseMoodSubtitle: "Purata mood yang direkodkan merentas fasa kitaran yang anda rekodkan.",
    phaseMoodEmpty: "Belum ada entri mood dalam fasa ini.",
    phaseMoodCount: (count: number) => `${count} hari direkodkan`,
    phaseSymptomsTitle: "Simptom mengikut fasa",
    phaseSymptomsSubtitle: "Simptom yang paling kerap anda rekodkan dalam setiap fasa.",
    phaseSymptomsEmpty: "Belum ada corak simptom berulang dalam fasa ini.",
    phaseSymptomsDays: (count: number) => `${count} hari direkodkan dalam fasa ini`,
    sexActivityTitle: "Seks direkodkan mengikut hari kitaran",
    sexActivitySubtitle:
      "Hari yang anda tandakan seks dalam kitaran selesai, dikumpulkan mengikut hari kitaran. Hanya apa yang anda rekodkan dikira.",
    sexActivitySummary: (count: number) => `${count} hari direkodkan dalam kitaran selesai`,
    sexActivityCycles: (count: number) => `Kitaran selesai: ${count}`,
    sexActivityDaysRange: (start: number, end: number) => `Hari ${start}–${end}`,
    sexActivityDaysOpen: (start: number) => `Hari ${start} dan seterusnya`,
    sexActivityBucketDays: (count: number) => `${count} hari`,
    sexActivitySplit: (
      protectedLabel: string,
      protectedCount: number,
      unprotectedLabel: string,
      unprotectedCount: number,
    ) => `${protectedLabel}: ${protectedCount} · ${unprotectedLabel}: ${unprotectedCount}`,
    sexActivityNote:
      "Bilangan entri anda sendiri. Ia tidak menganggar peluang kehamilan dan bukan kaedah pencegahan kehamilan.",
    sexActivityEmpty:
      "Belum cukup data direkodkan: paparan ini memerlukan beberapa kitaran selesai dengan hari seks ditanda.",
    historyStatementsTitle: "Apa yang ditunjukkan oleh sejarah anda",
    historyStatementsSubtitle:
      "Pernyataan yang diambil daripada hari yang anda rekodkan. Ia menggambarkan rekod anda, bukan punca.",
    statementCycleTrendShorter: (days: number) =>
      `Kitaran terkini anda kira-kira ${days} hari lebih pendek daripada kitaran terdahulu.`,
    statementCycleTrendLonger: (days: number) =>
      `Kitaran terkini anda kira-kira ${days} hari lebih panjang daripada kitaran terdahulu.`,
    statementCycleTrendSteady: (count: number) =>
      `Panjang kitaran anda kekal stabil merentas ${count} kitaran selesai.`,
    statementCycleTrendWindow: (count: number) =>
      `Dibandingkan merentas ${count} kitaran selesai.`,
    statementSymptomRecurrence: (count: number, total: number) =>
      `Direkodkan dalam ${count} daripada ${total} fasa yang direkodkan.`,
    bbtTitle: "Trend BBT",
    bbtTableToggle: "Bacaan sebagai jadual",
    cycleTableToggle: "Panjang kitaran sebagai jadual",
    bbtNeedReadings: (required: number, count: number) =>
      `Carta memerlukan sekurang-kurangnya ${required} bacaan dalam kitaran ini; setakat ini anda telah merekod ${count}.`,
    bbtUnitCelsius: "°C",
    bbtUnitFahrenheit: "°F",
    bbtCaption:
      "BBT hanya dipaparkan apabila anda menjejakinya. Bacaan kekal setempat dan hanya ditunjukkan untuk kitaran semasa.",
    bbtCoverlineLabel: "Garis rujukan",
    bbtShiftRule: {
      standard: "Peralihan disahkan oleh peraturan standard: tiga bacaan di atas garis rujukan, bacaan ketiga sekurang-kurangnya 0.2 °C (0.36 °F) di atasnya.",
      fourth_reading: "Peralihan disahkan oleh pengecualian bacaan keempat: bacaan ketiga kurang daripada 0.2 °C (0.36 °F) di atas garis rujukan, dan bacaan keempat di atasnya mengesahkan kenaikan itu.",
      one_dip: "Peralihan disahkan oleh pengecualian satu penurunan: satu bacaan dalam tempoh kenaikan jatuh hingga ke atau di bawah garis rujukan dan tidak dikira; bacaan berikutnya kekal di atasnya, bacaan terakhir sekurang-kurangnya 0.2 °C (0.36 °F) di atas.",
    },
    bbtProbableOvulationLabel: "Ovulasi berkemungkinan",
    bbtExcludedOutOfRange: "di luar julat pengesanan",
    bbtExcludedDisturbed: "penyakit, gangguan tidur atau alkohol",
    bbtExcludedManual: "dikecualikan oleh anda",
    bbtExcludedNote: (low: string, high: string) =>
      `Bacaan dalam kurungan dikecualikan daripada pemeriksaan peralihan suhu: nilai di bawah ${low} atau di atas ${high}, hari yang bertanda Penyakit, Gangguan tidur atau Alkohol, dan bacaan yang anda kecualikan sendiri. Ia kekal dalam rekod anda.`,
    bbtOverlayToggle: "Tunjukkan kitaran sebelumnya",
    bbtOverlayNote:
      "Tanda bertitik menunjukkan bacaan kitaran sebelumnya anda pada hari kitaran yang sama, untuk perbandingan sahaja. Ia bukan ramalan untuk kitaran ini.",
    bbtOverlayPreviousLabel: "Kitaran sebelumnya",
    bbtFarFromUsual: (time: string, usual: string) => `diukur pada ${time}, kebiasaan ${usual}`,
    bbtNewThermometer: "termometer baharu",
    cycleHistory: {
      title: "Sejarah kitaran",
      subtitle:
        "Setiap kitaran selesai seperti yang anda rekodkan, terbaharu dahulu. Ia menggambarkan kitaran lalu dan tidak meramal apa-apa.",
      caption: "Kitaran selesai: tarikh mula, panjang dan apa yang ditunjukkan oleh suhu yang direkodkan.",
      start: "Mula",
      length: "Panjang",
      shift: "Peralihan suhu",
      luteal: "Fasa luteal (anggaran)",
      excluded: "Bacaan dikecualikan",
      details: "Nota ukuran",
      shiftStandard: "Disahkan (peraturan standard)",
      shiftFourthReading: "Disahkan (pengecualian bacaan keempat)",
      shiftOneDip: "Disahkan (pengecualian satu penurunan)",
      shiftNone: "Tiada peralihan",
      shiftNotAssessable: "Tidak dapat dinilai (terlalu sedikit bacaan)",
      newThermometer: (day: number) => `Termometer baharu dari hari ${day}`,
      farFromUsual: (count: number) =>
        `${count} bacaan jauh daripada masa biasa`,
      bbtNote:
        "Peralihan dibaca oleh pemeriksaan yang sama seperti carta suhu. Fasa luteal mengira hari selepas ovulasi anggaran, iaitu hari sebelum bacaan lebih tinggi yang pertama, dan dipaparkan hanya apabila peralihan disahkan. Bacaan yang dikecualikan kekal dalam rekod anda.",
    },
    advancedInsights: {
      title: "Statistik lanjutan",
      subtitle: "Corak Premium yang diperoleh daripada sejarah kitaran setempat terkini anda sahaja.",
      weightedAverageTitle: "Purata berpemberat",
      weightedAverageDescription: (count: number) =>
        `Kitaran terkini diberi pemberat ke arah ${count} kitaran selesai terakhir anda.`,
      patternDriftTitle: "Anjakan corak",
      patternDriftStableValue: "Rentak stabil",
      patternDriftDriftingValue: "Beranjak",
      patternDriftStrongValue: "Anjakan kuat",
      patternDriftStableDescription: (recent: number, baseline: number) =>
        `Purata terkini ${recent.toFixed(1)} h berbanding garis dasar ${baseline.toFixed(1)} h.`,
      patternDriftDescription: (
        delta: number,
        recent: number,
        baseline: number,
      ) =>
        `Purata terkini ${recent.toFixed(1)} h berbanding garis dasar ${baseline.toFixed(1)} h (${delta > 0 ? "+" : ""}${delta.toFixed(1)} h).`,
      anomalousCycleTitle: "Kitaran luar biasa",
      anomalousCycleLongerValue: "Lebih panjang daripada biasa",
      anomalousCycleShorterValue: "Lebih pendek daripada biasa",
      anomalousCycleDescription: (
        cycleLength: number,
        baselineLength: number,
        deltaDays: number,
      ) =>
        `Kitaran selesai terakhir ${cycleLength} h berbanding dijangka ${baselineLength.toFixed(1)} h (${deltaDays > 0 ? "+" : ""}${deltaDays.toFixed(1)} h).`,
      seasonalPatternTitle: "Corak bermusim",
      seasonalPatternDescription: (
        longestSeason: string,
        longestAverage: number,
        shortestSeason: string,
        shortestAverage: number,
        deltaDays: number,
      ) =>
        `Kitaran kelihatan paling panjang pada ${longestSeason} (${longestAverage.toFixed(1)} h) dan paling pendek pada ${shortestSeason} (${shortestAverage.toFixed(1)} h), turun naik ${deltaDays.toFixed(1)} h.`,
      phaseMoodContrastTitle: "Kontras mood antara fasa",
      phaseMoodContrastValue: (bestPhase: string, worstPhase: string) =>
        `${bestPhase} berbanding ${worstPhase}`,
      phaseMoodContrastDescription: (
        bestPhase: string,
        bestAverageMood: number,
        worstPhase: string,
        worstAverageMood: number,
        deltaMood: number,
      ) =>
        `Purata mood memuncak dalam ${bestPhase} (${bestAverageMood.toFixed(1)}/5) dan menurun dalam ${worstPhase} (${worstAverageMood.toFixed(1)}/5), beza ${deltaMood.toFixed(1)} mata.`,
      phaseSymptomPeakTitle: "Puncak simptom mengikut fasa",
      phaseSymptomPeakDescription: (
        phase: string,
        symptom: string,
        percentage: number,
        totalDays: number,
      ) =>
        `${symptom} paling kerap muncul dalam fasa ${phase}, pada ${percentage.toFixed(0)}% daripada ${totalDays} hari yang dijejaki.`,
      shortLutealTitle: "Fasa luteal pendek",
      shortLutealValue: (averageDays: number) =>
        `purata ${averageDays.toFixed(1)} h`,
      shortLutealDescription: (count: number) =>
        `Fasa luteal yang diperhatikan kurang daripada 10 hari merentas ${count} kitaran terkini. Lazimnya 11-14 hari. Fasa luteal yang pendek boleh menjejaskan kehamilan — pertimbangkan untuk membincangkannya dengan doktor.`,
      seasonLabels: {
        winter: "Musim sejuk",
        spring: "Musim bunga",
        summer: "Musim panas",
        autumn: "Musim luruh",
      },
      daysValue: (value: string) => `${value} h`,
    },
    advancedFertility: {
      title: "Kesuburan lanjutan",
      subtitle:
        "Isyarat kesuburan Premium yang diperoleh daripada sejarah BBT dan lendir serviks setempat anda.",
      observedLutealTitle: "Fasa luteal yang diperhatikan",
      observedLutealDescription: (count: number, value: string) =>
        `Purata berasaskan isyarat daripada ${count} kitaran terkini: ${value} h.`,
      lutealConsistencyTitle: "Konsistensi luteal",
      lutealConsistencyStableValue: "Konsisten",
      lutealConsistencyVariableValue: "Sedikit variasi",
      lutealConsistencyStrongValue: "Berubah-ubah",
      lutealConsistencyDescription: (
        count: number,
        minDays: number,
        maxDays: number,
        spreadDays: number,
      ) =>
        `Hari luteal yang diperhatikan berjulat daripada ${minDays} hingga ${maxDays} h merentas ${count} kitaran (serakan ${spreadDays.toFixed(1)} h).`,
      signalCoverageTitle: "Liputan isyarat",
      signalCoverageValue: (count: number, total: number) => `${count}/${total} kitaran`,
      signalCoverageDescription: (count: number, total: number) =>
        `Lendir berkualiti subur atau kenaikan haba muncul dalam ${count} daripada ${total} kitaran selesai terakhir anda.`,
      thermalShiftTitle: "Peralihan haba",
      thermalShiftConfirmedValue: "Disahkan",
      thermalShiftBuildingValue: "Sedang terbentuk",
      thermalShiftConfirmedDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `Kitaran semasa menunjukkan kenaikan berterusan +${rise} ${unit} merentas ${count} bacaan.`,
      thermalShiftBuildingDescription: (
        rise: string,
        unit: string,
        count: number,
      ) => `Kenaikan +${rise} ${unit} yang mungkin sedang terbentuk merentas ${count} bacaan.`,
      ovulationConfirmationTitle: "Pengesahan ovulasi",
      ovulationConfirmationConfirmedValue: "Isyarat sejajar",
      ovulationConfirmationBuildingValue: "Isyarat sedang terbentuk",
      ovulationConfirmationDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `Lendir jenis puncak dan kenaikan suhu terkini kedua-duanya direkodkan pada ${date}.`
          : `Lendir jenis puncak direkodkan pada ${date}, dan kenaikan suhu terkini menyusul ${gapDays} h kemudian.`,
      ovulationConfirmationConfirmedHint:
        "Ini biasanya bermakna ovulasi mungkin berlaku baru-baru ini dan tempoh subur mungkin hampir berakhir.",
      ovulationConfirmationBuildingHint:
        "Teruskan merekod BBT pada 1-2 pagi berikutnya untuk melihat sama ada ini menjadi peralihan yang disahkan.",
      lhPeakTitle: "Puncak LH",
      lhPeakLoggedValue: "Puncak direkodkan",
      lhPeakAlignedValue: "Puncak + kenaikan haba",
      lhPeakLoggedDescription: (date: string) =>
        `Ujian LH puncak direkodkan pada ${date}.`,
      lhPeakAlignedDescription: (date: string, gapDays: number) =>
        gapDays === 0
          ? `Ujian LH puncak dan kenaikan suhu terkini kedua-duanya direkodkan pada ${date}.`
          : `Ujian LH puncak direkodkan pada ${date}, dan kenaikan suhu terkini menyusul ${gapDays} h kemudian.`,
      lhPeakLoggedHint:
        "Ujian LH puncak sering berlaku hampir dengan hari paling subur. Teruskan merekod BBT pada 1-3 pagi berikutnya.",
      lhPeakAlignedHint:
        "LH puncak ditambah kenaikan kemudian menunjukkan hari paling subur mungkin baru sahaja berlalu.",
      daysValue: (value: string) => `${value} h`,
      thermalShiftConfirmedHint:
        "Kenaikan berterusan biasanya bermakna ovulasi mungkin berlaku baru-baru ini. Teruskan merekod untuk mengesahkan ia kekal tinggi.",
      thermalShiftBuildingHint:
        "Teruskan merekod BBT selama 2-3 pagi lagi sebelum menganggap ini sebagai peralihan yang disahkan.",
    },
    personalForecasts: {
      title: "Ramalan peribadi",
      subtitle:
        "Petunjuk Premium tentang apa yang mungkin dicadangkan oleh masa simptom berulang anda seterusnya.",
      aroundNowValue: "Sekitar sekarang",
      inDaysValue: (days: number) => `Dalam ${days} hari`,
      inDayRangeValue: (start: number, end: number) => `Dalam ${start}-${end} hari`,
      descriptionSingle: (day: number) => `Biasanya sekitar hari kitaran ${day}.`,
      descriptionRange: (start: number, end: number) =>
        `Biasanya sekitar hari kitaran ${start}-${end}.`,
    },
    extendedReports: {
      title: "Laporan lanjutan",
      subtitle: "Bandingkan kitaran selesai terkini secara bersebelahan.",
      summary: (count: number, minDays: number, maxDays: number) =>
        `Memaparkan ${count} kitaran selesai. Julat ${minDays}-${maxDays} h.`,
      rowTitle: (date: string) => `Bermula ${date}`,
      cycleLengthLabel: (days: number) => `Kitaran ${days} h`,
      periodLengthLabel: (days: number) => `Haid ${days} h`,
      comparisonLabels: {
        longer: "Lebih panjang daripada corak biasa anda",
        shorter: "Lebih pendek daripada corak biasa anda",
        variable: "Dalam corak yang berubah-ubah",
      },
    },
    premiumLock: {
      eyebrowLabel: "Premium",
      ctaLabel: "Buka Ovumcy Cloud",
      advancedInsights: {
        title: "Statistik lanjutan",
        description:
          "Purata berpemberat, pengesanan anjakan, amaran kitaran luar biasa, corak bermusim dan ramalan peribadi berdasarkan sejarah kitaran anda.",
      },
      advancedFertility: {
        title: "Kesuburan lanjutan",
        description:
          "Jejaki ujian LH, peralihan haba BBT, pengesahan ovulasi, konsistensi fasa luteal dan isyarat puncak LH.",
      },
      extendedReports: {
        title: "Laporan lanjutan",
        description:
          "Bandingkan setiap kitaran selesai terkini secara bersebelahan dengan label panjang, haid dan variasi.",
      },
    },
    reliabilityLabels: {
      early: "Anggaran awal",
      building: "Corak sedang terbentuk",
      stable: "Corak lebih stabil",
      variable: "Corak berubah-ubah",
    },
    reliabilitySample: (count: number) => `Berdasarkan ${count} kitaran selesai.`,
    reliabilitySampleRecent: (count: number) =>
      `Berdasarkan ${count} kitaran selesai yang terakhir.`,
    reliabilityHint:
      "Lebih banyak kitaran selesai menjadikan julat ramalan lebih mantap.",
    reliabilityHintVariable:
      "Ramalan mungkin berubah lebih banyak apabila panjang kitaran berubah dari kitaran ke kitaran.",
    phaseLabels: {
      unknown: "Tidak diketahui",
      menstrual: "Haid",
      follicular: "Folikular",
      fertile: "Subur",
      ovulation: "Ovulasi",
      luteal: "Luteal",
    },
    phaseIcons: statsCopyEn.phaseIcons,
  },
  de: statsCopyDe,
  fr: statsCopyFr,
};

export function getStatsCopy(language: string | null | undefined) {
  return statsCopyCatalog[resolveCopyLanguage(language)];
}
