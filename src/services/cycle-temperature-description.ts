import type { DayLogRecord } from "../models/day-log";
import type { LocalDateISO } from "../models/profile";
import { buildBBTMeasurementNotes } from "./bbt-measurement-details";
import {
  bbtDetectionExclusion,
  completedCycleWithoutTemperatureShift,
  detectSustainedThermalShift,
  type BBTShiftRule,
} from "./observed-ovulation-service";
import { diffCalendarDays, parseLocalDate } from "./profile-settings-policy";

export type CycleTemperatureShift =
  | { status: "confirmed"; rule: BBTShiftRule }
  | { status: "no_shift" }
  | { status: "not_assessable" };

// What a completed cycle's recorded readings say (web
// describeCycleHistoryTemperatures without the luteal length): statements about
// the records only, nothing inferred, so it stays under suppressed predictions.
export type CycleTemperatureDescription = {
  shift: CycleTemperatureShift;
  // Cycle day of the shift's first higher reading.
  firstHighDay: number | null;
  excludedReadings: number;
  newThermometerDay: number | null;
  farFromUsualCount: number;
};

export function describeCycleTemperatures(
  records: readonly DayLogRecord[],
  cycle: { startDate: LocalDateISO; nextStartDate: LocalDateISO },
): CycleTemperatureDescription {
  const detected = detectSustainedThermalShift(
    records,
    cycle.startDate,
    cycle.nextStartDate,
  );
  const readings = records
    .filter(
      (record) =>
        record.bbt > 0 &&
        record.date >= cycle.startDate &&
        record.date < cycle.nextStartDate,
    )
    .sort((left, right) => left.date.localeCompare(right.date));
  // The chart's own annotation over the completed cycle, so a note here is the
  // note the chart would draw for it.
  const notes = buildBBTMeasurementNotes(readings);
  const firstNew = notes.findIndex((note) => note.newThermometer);
  return {
    shift: detected
      ? { status: "confirmed", rule: detected.rule }
      : completedCycleWithoutTemperatureShift(records, cycle.startDate, cycle.nextStartDate)
        ? { status: "no_shift" }
        : { status: "not_assessable" },
    firstHighDay: detected ? cycleDayOf(cycle.startDate, detected.shiftStartDate) : null,
    excludedReadings: readings.filter((record) => bbtDetectionExclusion(record) !== null)
      .length,
    newThermometerDay:
      firstNew >= 0 ? cycleDayOf(cycle.startDate, readings[firstNew]!.date) : null,
    farFromUsualCount: notes.filter((note) => note.farFromUsual).length,
  };
}

export function cycleDayOf(cycleStartDate: LocalDateISO, date: LocalDateISO): number {
  // Both are dates of parsed cycle starts and stored day logs.
  return diffCalendarDays(parseLocalDate(cycleStartDate)!, parseLocalDate(date)!) + 1;
}
