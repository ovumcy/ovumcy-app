import type { DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import type { StatsCycleHistorySummary } from "../models/stats";
import { calcLutealPhase } from "./cycle-prediction-policy";
import {
  describeCycleTemperatures,
  type CycleTemperatureShift,
} from "./cycle-temperature-description";

export type StatsCycleHistoryShift = CycleTemperatureShift;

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
    const described = describeCycleTemperatures(records, cycle);
    row.shift = described.shift;
    if (showLuteal && described.firstHighDay !== null) {
      // Ovulation is estimated as the day before the first higher reading.
      row.lutealLength = calcLutealPhase(cycle.cycleLength, described.firstHighDay - 1);
    }
    row.excludedReadings = described.excludedReadings;
    if (showDetails) {
      row.newThermometerDay = described.newThermometerDay;
      row.farFromUsualCount = described.farFromUsualCount;
    }
    return row;
  });
  return { rows, showBBT, showDetails, showLuteal };
}
