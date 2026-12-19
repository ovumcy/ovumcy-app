import { getDashboardCopy } from "../i18n/dashboard-copy";
import { getStatsCopy } from "../i18n/stats-copy";
import { hasDayLogData, type DayLogRecord } from "../models/day-log";
import type { CompletedCycleSummary } from "../models/stats";
import { predictCycleWindow } from "./cycle-prediction-policy";
import { addDays, diffLocalDays, formatLocalDate, parseLocalDate } from "./profile-settings-policy";

// ovumcy-web stats_cycle_ribbon.go: the last few completed cycles drawn one
// under another on a shared axis, so their lengths compare by eye. Everything
// drawn is RECORDED history (observed length, observed period days); the one
// inferred layer (phases, fertile window) rides the owner's
// showHistoricalPhases preference AND the prediction suppression gates.
export const STATS_CYCLE_STACK_ROWS = 4;
export const STATS_CYCLE_STACK_MIN_CYCLES = 2;
export const STATS_CYCLE_STACK_MAX_AXIS_DAYS = 60;

export type StatsCycleStackPhase = "menstrual" | "follicular" | "ovulation" | "luteal";

export type StatsCycleStackCell = {
  day: number;
  // False for the axis days past the row's own length: the cell only holds the
  // columns in line and paints nothing.
  inCycle: boolean;
  // Null: an in-cycle day with no phase claim (the bare cycle length).
  phase: StatsCycleStackPhase | null;
  isFertile: boolean;
  isLogged: boolean;
};

export type StatsCycleStackRow = {
  key: string;
  dateLabel: string;
  lengthLabel: string;
  noShiftTag?: string;
  // The row in words; the band and the visible date and length beside it are
  // decoration for the eye.
  accessibilityLabel: string;
  // The cycle outran the axis: its band stops at the cap, so its length may be
  // read only off lengthLabel.
  truncated: boolean;
  days: StatsCycleStackCell[];
};

export type StatsCycleStackLegendItem = {
  key: "period" | "follicular" | "ovulation" | "luteal" | "fertile" | "other" | "logged";
  label: string;
  // The swatch is a day cell at key size.
  phase: StatsCycleStackPhase | null;
  isFertile: boolean;
  isLogged: boolean;
};

export type StatsCycleStackViewData = {
  title: string;
  subtitle: string;
  countNote: string;
  hiddenNote?: string;
  axisDays: number;
  showPhases: boolean;
  rows: StatsCycleStackRow[];
  legend: StatsCycleStackLegendItem[];
  // Present only while phases are drawn: they are estimates.
  estimateNote?: string;
  noShiftNote?: string;
  truncatedNote?: string;
};

export type BuildStatsCycleStackInput = {
  completedCycles: readonly CompletedCycleSummary[];
  records: readonly DayLogRecord[];
  locale: string;
  lutealPhase: number;
  // Owner's showHistoricalPhases preference.
  showHistoricalPhases: boolean;
  // Web PredictionsSuppressed ORed with the pregnancy and postpartum signals:
  // inferred phases are PredictCycleWindow applied to a past cycle, the same
  // cycle math the account has told the product not to trust.
  predictionsSuppressed: boolean;
  // Completed cycles tagged "no shift" (BBT tracked, dense readings, no rise),
  // keyed by start date. Their estimated phases are not drawn.
  noShiftStarts: ReadonlySet<string>;
  formatDate: (value: string) => string;
  predictionDisclaimer: string;
};

export function buildStatsCycleStack({
  completedCycles,
  records,
  locale,
  lutealPhase,
  showHistoricalPhases,
  predictionsSuppressed,
  noShiftStarts,
  formatDate,
  predictionDisclaimer,
}: BuildStatsCycleStackInput): StatsCycleStackViewData | null {
  if (completedCycles.length < STATS_CYCLE_STACK_MIN_CYCLES) {
    return null;
  }
  const shown = completedCycles.slice(-STATS_CYCLE_STACK_ROWS);
  const axisDays = Math.min(
    Math.max(...shown.map((cycle) => cycle.cycleLength)),
    STATS_CYCLE_STACK_MAX_AXIS_DAYS,
  );
  if (!(axisDays > 0)) {
    return null;
  }

  const copy = getStatsCopy(locale).cycleStack;
  const phaseLabels = getDashboardCopy(locale).cycleRibbon.phases;
  const showPhases = showHistoricalPhases && !predictionsSuppressed;
  const loggedDates = new Set(
    records.filter((record) => hasDayLogData(record)).map((record) => record.date),
  );

  const rows = shown.map((cycle): StatsCycleStackRow => {
    const noShift = noShiftStarts.has(cycle.startDate);
    const days = buildRowDays(
      cycle,
      axisDays,
      lutealPhase,
      showPhases && !noShift,
      loggedDates,
    );
    const inCycle = days.filter((cell) => cell.inCycle);
    const loggedDays = inCycle.filter((cell) => cell.isLogged).length;
    const fertile = inCycle.filter((cell) => cell.isFertile);
    const dateLabel = formatDate(cycle.startDate);
    const parts = [
      copy.rowSummary(dateLabel, cycle.cycleLength, cycle.periodLength, loggedDays),
    ];
    const firstFertile = fertile[0];
    const lastFertile = fertile[fertile.length - 1];
    if (firstFertile && lastFertile) {
      parts.push(copy.rowFertile(firstFertile.day, lastFertile.day));
    }
    if (noShift) {
      parts.push(copy.rowNoShift);
    }
    return {
      key: cycle.startDate,
      dateLabel,
      lengthLabel: copy.length(cycle.cycleLength),
      ...(noShift ? { noShiftTag: copy.noShiftTag } : {}),
      accessibilityLabel: parts.join(" "),
      truncated: cycle.cycleLength > axisDays,
      days,
    };
  });

  const legend: StatsCycleStackLegendItem[] = [
    { key: "period", label: copy.legendPeriod, phase: "menstrual", isFertile: false, isLogged: false },
  ];
  if (showPhases) {
    legend.push(
      { key: "follicular", label: phaseLabels.follicular, phase: "follicular", isFertile: false, isLogged: false },
      { key: "ovulation", label: phaseLabels.ovulation, phase: "ovulation", isFertile: false, isLogged: false },
      { key: "luteal", label: phaseLabels.luteal, phase: "luteal", isFertile: false, isLogged: false },
      { key: "fertile", label: copy.legendFertile, phase: "follicular", isFertile: true, isLogged: false },
    );
  } else {
    legend.push({
      key: "other",
      label: copy.legendOther,
      phase: null,
      isFertile: false,
      isLogged: false,
    });
  }
  legend.push({
    key: "logged",
    label: copy.legendLogged,
    phase: null,
    isFertile: false,
    isLogged: true,
  });

  return {
    title: copy.title,
    subtitle: copy.subtitle,
    countNote: copy.count(rows.length, completedCycles.length),
    ...(completedCycles.length > rows.length ? { hiddenNote: copy.hiddenNote } : {}),
    axisDays,
    showPhases,
    rows,
    legend,
    ...(showPhases ? { estimateNote: `${copy.legendEstimate} ${predictionDisclaimer}` } : {}),
    ...(rows.some((row) => row.noShiftTag) ? { noShiftNote: copy.noShiftNote } : {}),
    ...(rows.some((row) => row.truncated) ? { truncatedNote: copy.truncated } : {}),
  };
}

function buildRowDays(
  cycle: CompletedCycleSummary,
  axisDays: number,
  lutealPhase: number,
  showPhases: boolean,
  loggedDates: ReadonlySet<string>,
): StatsCycleStackCell[] {
  const start = parseLocalDate(cycle.startDate);
  const window = predictCycleWindow(cycle.startDate, cycle.cycleLength, lutealPhase);
  // A clamped window is not an estimate of the ovulation day but the absence of
  // one (the luteal phase had to be shortened to fit): every ovulation-derived
  // mark comes off the row; the recorded length and period days stay.
  const located = window.calculable && window.isExact;
  const ovulationDay =
    located && window.ovulationDate ? diffLocalDays(cycle.startDate, window.ovulationDate) + 1 : 0;

  const days: StatsCycleStackCell[] = [];
  for (let day = 1; day <= axisDays; day += 1) {
    if (day > cycle.cycleLength || !start) {
      days.push({ day, inCycle: false, phase: null, isFertile: false, isLogged: false });
      continue;
    }
    const date = formatLocalDate(addDays(start, day - 1));
    const isPeriod = day <= cycle.periodLength;
    let phase: StatsCycleStackPhase | null = null;
    let isFertile = false;
    if (showPhases) {
      phase = isPeriod
        ? "menstrual"
        : !located
          ? "follicular"
          : day === ovulationDay
            ? "ovulation"
            : day > ovulationDay
              ? "luteal"
              : "follicular";
      // A fertile day may overlap the period: the two axes are orthogonal.
      isFertile =
        located &&
        window.fertilityStart !== null &&
        window.fertilityEnd !== null &&
        date >= window.fertilityStart &&
        date <= window.fertilityEnd;
    } else if (isPeriod) {
      // The observed period days are a recorded fact and keep their colour.
      phase = "menstrual";
    }
    days.push({ day, inCycle: true, phase, isFertile, isLogged: loggedDates.has(date) });
  }
  return days;
}
