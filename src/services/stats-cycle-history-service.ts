import type { DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import type { StatsCycleHistorySummary } from "../models/stats";
import { buildBBTMeasurementNotes } from "./bbt-measurement-details";
import { calcLutealPhase } from "./cycle-prediction-policy";
import {
  bbtDetectionExclusion,
  completedCycleWithoutTemperatureShift,
  detectSustainedThermalShift,
  ovulationDateForShift,
  type BBTShiftRule,
} from "./observed-ovulation-service";
import { diffCalendarDays, parseLocalDate } from "./profile-settings-policy";

export type StatsCycleHistoryShift =
  | { status: "confirmed"; rule: BBTShiftRule }
  | { status: "no_shift" }
  | { status: "not_assessable" };

// One completed cycle as recorded (ovumcy-web StatsCycleHistoryRow): history
// only, no window, no projection, nothing summarised across cycles. The BBT
// fields are set only while BBT is tracked, the notes only while the details
// setting is on as well.
export type StatsCycleHistoryRow = {
  startDate: string;
  cycleLength: number;
  // A statement about the recorded readings, as the "no shift" tag is, so it
  // stays under suppressed predictions.
  shift: StatsCycleHistoryShift | null;
  // Days after the estimated ovulation (the day before the first elevated
  // reading), as the luteal inference counts them. Inferred history, so it is
  // withheld wherever predictions are suppressed.
  lutealLength: number | null;
  excludedReadings: number | null;
  newThermometerDay: number | null;
  farFromUsualCount: number | null;
};

export type StatsCycleHistory = {
  rows: StatsCycleHistoryRow[];
  showBBT: boolean;
  showDetails: boolean;
  showLuteal: boolean;
};

// Web buildStatsCycleHistory: every completed cycle, newest first.
export function buildStatsCycleHistory(
  profile: Pick<ProfileRecord, "trackBBT" | "trackBBTDetails">,
  history: Pick<StatsCycleHistorySummary, "completedCycles">,
  records: readonly DayLogRecord[],
  predictionsSuppressed: boolean,
): StatsCycleHistory {
  const showBBT = profile.trackBBT;
  const showDetails = showBBT && profile.trackBBTDetails === true;
  const showLuteal = showBBT && !predictionsSuppressed;
  const rows = [...history.completedCycles].reverse().map((cycle) => {
    const row: StatsCycleHistoryRow = {
      startDate: cycle.startDate,
      cycleLength: cycle.cycleLength,
      shift: null,
      lutealLength: null,
      excludedReadings: null,
      newThermometerDay: null,
      farFromUsualCount: null,
    };
    if (!showBBT) {
      return row;
    }
    const shift = detectSustainedThermalShift(
      records,
      cycle.startDate,
      cycle.nextStartDate,
    );
    if (shift) {
      row.shift = { status: "confirmed", rule: shift.rule };
      if (showLuteal) {
        row.lutealLength = calcLutealPhase(
          cycle.cycleLength,
          cycleDayOf(cycle.startDate, ovulationDateForShift(shift)),
        );
      }
    } else {
      row.shift = completedCycleWithoutTemperatureShift(
        records,
        cycle.startDate,
        cycle.nextStartDate,
      )
        ? { status: "no_shift" }
        : { status: "not_assessable" };
    }
    const readings = records
      .filter(
        (record) =>
          record.bbt > 0 &&
          record.date >= cycle.startDate &&
          record.date < cycle.nextStartDate,
      )
      .sort((left, right) => left.date.localeCompare(right.date));
    row.excludedReadings = readings.filter(
      (record) => bbtDetectionExclusion(record) !== null,
    ).length;
    if (showDetails) {
      // The chart's own annotation over the completed cycle, so a note here is
      // the note the chart would draw for it.
      const notes = buildBBTMeasurementNotes(readings);
      const firstNew = notes.findIndex((note) => note.newThermometer);
      row.newThermometerDay =
        firstNew >= 0 ? cycleDayOf(cycle.startDate, readings[firstNew]!.date) : null;
      row.farFromUsualCount = notes.filter((note) => note.farFromUsual).length;
    }
    return row;
  });
  return { rows, showBBT, showDetails, showLuteal };
}

function cycleDayOf(cycleStartDate: string, date: string): number {
  // Both are dates of parsed cycle starts and stored day logs.
  return diffCalendarDays(parseLocalDate(cycleStartDate), parseLocalDate(date)!) + 1;
}
