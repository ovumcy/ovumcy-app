import type { DayCycleFactorKey, DayLogRecord } from "../models/day-log";
import type { LocalDateISO } from "../models/profile";
import type { BBTDetectionExclusion } from "../models/stats";
import {
  addDays,
  diffCalendarDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";

// "3-over-6" coverline rule ported from ovumcy-web
// (internal/services/cycle_signals.go): the sliding coverline is the MAX of the
// 6 immediately preceding undisturbed recorded temperatures; a shift is 3
// calendar-consecutive recorded days, the first two strictly above the
// coverline and the third at least the third-day margin above it, or one of
// the two four-day exceptions (detectSustainedThermalShift). Max, not mean, so
// ordinary follicular noise cannot slip past. See docs/cycle-prediction.md.
const BBT_COVERLINE_WINDOW = 6;
const BBT_ELEVATED_STREAK_DAYS = 3;
const BBT_THIRD_DAY_MARGIN_CELSIUS = 0.2;

// Which rule confirmed a shift (ovumcy-web WEB-578 BBTShiftRule*). The two
// exceptions are the published symptothermal ones and never combine; each needs
// a fourth calendar-consecutive recorded day after the first elevated one.
//   standard: days 1–3 above the coverline, day 3 at least the margin above.
//   fourth_reading: days 1–3 above, day 3 short of the margin, day 4 above.
//   one_dip: day 1 above; exactly one of days 2–3 at or below the coverline
//     (not counted), the other above; day 4 at least the margin above.
export type BBTShiftRule = "standard" | "fourth_reading" | "one_dip";
const BBT_EXCEPTION_STREAK_DAYS = BBT_ELEVATED_STREAK_DAYS + 1;

// Cycle factors that distort basal temperature independently of ovulation and
// remove a day from the detection series entirely: a fever, short-sleep or
// alcohol reading must neither inflate the coverline (masking a real shift) nor
// confirm an elevated streak (faking one). This is the only case where daily
// cycle factors influence a computation. alcohol joined with ovumcy-web WEB-578.
const BBT_DISTURBANCE_FACTORS: readonly DayCycleFactorKey[] = [
  "illness",
  "sleep_disruption",
  "alcohol",
];

// Detection range (ovumcy-web WEB-578): a stored reading outside it stays on
// the chart but never enters the detection series. Narrower than the input
// range (34.0–43.0 °C, day-log-policy), which only rejects typing errors:
// below 35.0 °C is a measurement problem, above 37.8 °C is fever-range and
// would lift the coverline or fake an elevated day. Bounds are inclusive.
export const MIN_DETECTION_BBT_CELSIUS = 35.0;
export const MAX_DETECTION_BBT_CELSIUS = 37.8;

// Readings are stored on a hundredth-of-a-degree Celsius grid
// (normalizeDayBBT); comparing in those integer units keeps a °F entry on the
// same side of a bound as its Celsius value.
const BBT_STORED_SCALE = 100;

function bbtStoredUnits(celsius: number): number {
  return Math.round(celsius * BBT_STORED_SCALE);
}

// The one decision of which readings the detector skips: the detection series
// drops them and the stats chart brackets them, so the two cannot disagree.
// Range first: an out-of-range reading on a tagged day is out of range. The
// owner's own exclusion (DayLogRecord.bbtExcluded) comes next and outranks a
// factor tag, as the more direct statement about that reading (web
// TestBBTOwnerExclusionReasonOrder).
export function bbtDetectionExclusion(
  record: DayLogRecord,
): BBTDetectionExclusion | null {
  if (record.bbt <= 0) {
    return null;
  }
  const units = bbtStoredUnits(record.bbt);
  if (
    units < bbtStoredUnits(MIN_DETECTION_BBT_CELSIUS) ||
    units > bbtStoredUnits(MAX_DETECTION_BBT_CELSIUS)
  ) {
    return "out_of_range";
  }
  if (record.bbtExcluded === true) {
    return "manual";
  }
  if (isBBTDisturbed(record)) {
    return "disturbed";
  }
  return null;
}

export type SustainedThermalShift = {
  // First elevated cycle day of the sustained shift (the streak start), i.e. the
  // thermal-shift day. inferBBTOvulationDate subtracts one day from this to
  // estimate ovulation (temperature rises the day after ovulation).
  shiftStartDate: LocalDateISO;
  // Sliding coverline in effect for the detected shift: the MAX of the 6
  // immediately preceding undisturbed recorded temperatures (Celsius).
  coverline: number;
  // Average rise above the coverline of the readings the confirming rule
  // counted (Celsius): days 1–3 (standard), 1–4 (fourth_reading), or day 1, the
  // undipped one of days 2–3 and day 4 (one_dip).
  rise: number;
  rule: BBTShiftRule;
  // Detection readings from the first elevated day on strictly above the
  // coverline (ovumcy-web ConfirmedTemperatureShift.ReadingsAboveCoverline): a
  // dip at or below it is not counted.
  readingsAboveCoverline: number;
  // Total undisturbed in-cycle BBT points considered.
  sampleCount: number;
};

type BBTPoint = { date: LocalDateISO; bbt: number };

function isBBTDisturbed(record: DayLogRecord): boolean {
  return record.cycleFactorKeys.some((key) =>
    BBT_DISTURBANCE_FACTORS.includes(key),
  );
}

// Detection series: one reading per calendar day within the cycle, excluding
// every reading bbtDetectionExclusion names (outside 35.0–37.8 °C, excluded by
// the owner, or on an illness / sleep_disruption / alcohol day) entirely. The latest same-day
// reading wins (matching the chart series). cycleEndDate is exclusive; omit it
// for the open-ended current, in-progress cycle.
function collectCycleBBTPoints(
  records: readonly DayLogRecord[],
  cycleStartDate: LocalDateISO,
  cycleEndDate?: LocalDateISO,
): BBTPoint[] {
  const bbtByDay = new Map<LocalDateISO, number>();
  const sorted = [...records].sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  for (const record of sorted) {
    if (
      record.bbt <= 0 ||
      record.date < cycleStartDate ||
      (cycleEndDate !== undefined && record.date >= cycleEndDate) ||
      bbtDetectionExclusion(record) !== null
    ) {
      continue;
    }
    bbtByDay.set(record.date, record.bbt);
  }
  return [...bbtByDay.entries()]
    .map(([date, bbt]) => ({ date, bbt }))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function calendarDaysApart(from: LocalDateISO, to: LocalDateISO): number {
  const start = parseLocalDate(from);
  const end = parseLocalDate(to);
  if (!start || !end) {
    return 0;
  }
  return diffCalendarDays(start, end);
}

// Canonical "3-over-6" thermal-shift detector — the single source of truth for
// the calendar's observed-ovulation marker (via inferBBTOvulationDate), the
// premium advanced-fertility thermal-shift panel, the stats chart, and the
// doctor PDF. Returns the first elevated cycle day, the coverline in effect and
// the rule that confirmed the shift; ovulation itself is the day before
// (inferBBTOvulationDate).
//
// The first candidate first-elevated day is the 7th recorded day: a full
// 6-value coverline window must precede it, and a 3-day elevated streak must
// follow, so at least 9 undisturbed recorded days are required for any shift.
// Candidates run in cycle-day order and the first that any rule confirms wins,
// standard rule first at the same candidate, so an exception at an earlier
// candidate moves the shift earlier (ovumcy-web detectBBTShift).
export function detectSustainedThermalShift(
  records: readonly DayLogRecord[],
  cycleStartDate: LocalDateISO,
  cycleEndDate?: LocalDateISO,
): SustainedThermalShift | null {
  const points = collectCycleBBTPoints(records, cycleStartDate, cycleEndDate);
  const cycleDays = points.map((point) =>
    calendarDaysApart(cycleStartDate, point.date),
  );
  // Threshold checks run in stored units, where adding the margin is exact (in
  // floats 36.2 + 0.2 lands above 36.4).
  const units = points.map((point) => bbtStoredUnits(point.bbt));
  const marginUnits = bbtStoredUnits(BBT_THIRD_DAY_MARGIN_CELSIUS);

  for (
    let index = BBT_COVERLINE_WINDOW;
    index + BBT_ELEVATED_STREAK_DAYS - 1 < points.length;
    index += 1
  ) {
    // Every counted day must fall on a strictly consecutive calendar day, so
    // sparse logging cannot fabricate a shift from an isolated spike.
    let run = 1;
    while (
      run < BBT_EXCEPTION_STREAK_DAYS &&
      index + run < points.length &&
      valueAt(cycleDays, index + run) === valueAt(cycleDays, index) + run
    ) {
      run += 1;
    }
    if (run < BBT_ELEVATED_STREAK_DAYS) {
      continue;
    }

    // Sliding coverline = MAX of the 6 immediately preceding recorded temps.
    let coverlineIndex = index - BBT_COVERLINE_WINDOW;
    for (
      let windowIndex = coverlineIndex + 1;
      windowIndex < index;
      windowIndex += 1
    ) {
      if (valueAt(units, windowIndex) > valueAt(units, coverlineIndex)) {
        coverlineIndex = windowIndex;
      }
    }
    const coverlineUnits = valueAt(units, coverlineIndex);
    const above = (offset: number): boolean =>
      valueAt(units, index + offset) > coverlineUnits;
    const clears = (offset: number): boolean =>
      valueAt(units, index + offset) >= coverlineUnits + marginUnits;

    if (!above(0)) {
      continue;
    }
    let counted: readonly number[];
    let rule: BBTShiftRule;
    if (above(1) && clears(2)) {
      rule = "standard";
      counted = [0, 1, 2];
    } else if (run < BBT_EXCEPTION_STREAK_DAYS) {
      continue;
    } else if (above(1) && above(2) && above(3)) {
      rule = "fourth_reading";
      counted = [0, 1, 2, 3];
    } else if (above(1) !== above(2) && clears(3)) {
      rule = "one_dip";
      counted = [0, above(1) ? 1 : 2, 3];
    } else {
      continue;
    }

    const coverline = coverlineUnits / BBT_STORED_SCALE;
    const countedTotal = counted.reduce(
      (total, offset) => total + valueAt(units, index + offset),
      0,
    );
    /* istanbul ignore next -- index is inside the loop bound, so the ?./??
       fallbacks never fire (compiler-only, noUncheckedIndexedAccess). */
    const shiftStartDate = points[index]?.date ?? cycleStartDate;
    return {
      shiftStartDate,
      coverline,
      rise: countedTotal / counted.length / BBT_STORED_SCALE - coverline,
      rule,
      readingsAboveCoverline: units
        .slice(index)
        .filter((value) => value > coverlineUnits).length,
      sampleCount: points.length,
    };
  }

  return null;
}

// noUncheckedIndexedAccess: the detector only indexes inside its loop bounds.
// A missing value is NaN, which fails every comparison, so the fallback could
// only ever withhold a shift, never confirm one.
function valueAt(values: readonly number[], index: number): number {
  /* istanbul ignore next -- compiler-only fallback; every caller is in range */
  return values[index] ?? Number.NaN;
}

export function inferBBTOvulationDate(
  records: readonly DayLogRecord[],
  cycleStartDate: LocalDateISO,
  cycleEndDate: LocalDateISO,
): LocalDateISO | null {
  const shift = detectSustainedThermalShift(
    records,
    cycleStartDate,
    cycleEndDate,
  );
  return shift ? ovulationDateForShift(shift) : null;
}

export function ovulationDateForShift(
  shift: Pick<SustainedThermalShift, "shiftStartDate">,
): LocalDateISO {
  // Ovulation precedes the sustained thermal shift: basal temperature rises the
  // day after ovulation, so the estimate is the calendar day before the first
  // elevated day. The detector requires a full 6-value coverline window, so the
  // first elevated day is always well after the cycle start and this stays
  // inside the cycle.
  const shiftStart = parseLocalDate(shift.shiftStartDate);
  /* istanbul ignore next -- unreachable: detectSustainedThermalShift only
     returns a shift once calendarDaysApart(shiftStartDate, …) === 1, which is
     impossible unless shiftStartDate parses; kept as a defensive fallback. */
  if (!shiftStart) {
    return shift.shiftStartDate;
  }
  return formatLocalDate(addDays(shiftStart, -1));
}

export function inferEggWhiteOvulationDate(
  records: readonly DayLogRecord[],
  cycleStartDate: LocalDateISO,
  cycleEndDate: LocalDateISO,
): LocalDateISO | null {
  const eggwhite = records
    .filter(
      (record) =>
        record.cervicalMucus === "eggwhite" &&
        record.date >= cycleStartDate &&
        record.date < cycleEndDate,
    )
    .sort((left, right) => left.date.localeCompare(right.date));

  const lastEggWhite = eggwhite[eggwhite.length - 1]?.date ?? null;
  if (!lastEggWhite) {
    return null;
  }

  // Peak-day rule ported from ovumcy-web (inferEggWhiteOvulationDate): the last
  // fertile-quality (egg-white) day is the peak signal and ovulation most
  // commonly follows it by about a day. Estimate ovulation as the day after the
  // peak, clamped to stay before the next cycle start (a peak on the final
  // cycle day keeps the peak day itself).
  const parsed = parseLocalDate(lastEggWhite);
  if (!parsed) {
    return lastEggWhite;
  }
  const estimated = formatLocalDate(addDays(parsed, 1));
  if (estimated >= cycleEndDate) {
    return lastEggWhite;
  }
  return estimated;
}

// A completed cycle's detection series is assessable (ovumcy-web
// bbtSeriesAssessable) when "the detector found no shift" is an answer about
// the cycle rather than about gaps in the record: at least the detector's own
// coverline window plus streak in readings, AND readings on at least two thirds
// of the cycle's days. An engineering heuristic, not a clinical criterion.
const BBT_ASSESSABLE_MIN_READINGS =
  BBT_COVERLINE_WINDOW + BBT_ELEVATED_STREAK_DAYS;

export function bbtSeriesAssessable(
  readings: number,
  cycleLength: number,
): boolean {
  return (
    readings >= BBT_ASSESSABLE_MIN_READINGS && readings * 3 >= cycleLength * 2
  );
}

function completedCycleSeriesAssessable(
  records: readonly DayLogRecord[],
  cycleStartDate: LocalDateISO,
  cycleEndDate: LocalDateISO,
): boolean {
  return bbtSeriesAssessable(
    collectCycleBBTPoints(records, cycleStartDate, cycleEndDate).length,
    calendarDaysApart(cycleStartDate, cycleEndDate),
  );
}

// A completed cycle [cycleStartDate, cycleEndDate) whose assessable detection
// series shows no confirmed shift. A statement about the recorded
// temperatures, never a diagnosis: such a cycle contributes no luteal sample
// and gets no inferred window on the calendar's historical pass.
export function completedCycleWithoutTemperatureShift(
  records: readonly DayLogRecord[],
  cycleStartDate: LocalDateISO,
  cycleEndDate: LocalDateISO,
): boolean {
  return (
    completedCycleSeriesAssessable(records, cycleStartDate, cycleEndDate) &&
    detectSustainedThermalShift(records, cycleStartDate, cycleEndDate) === null
  );
}

// The detector's day, else the egg-white peak — unless the temperatures were
// recorded densely enough to answer and answered "no shift": the mucus
// fallback would then name an ovulation the cycle's own thermal record does
// not show.
export function inferObservedOvulationDate(
  records: readonly DayLogRecord[],
  cycleStartDate: LocalDateISO,
  cycleEndDate: LocalDateISO,
): LocalDateISO | null {
  const bbtDate = inferBBTOvulationDate(records, cycleStartDate, cycleEndDate);
  if (bbtDate) {
    return bbtDate;
  }
  if (completedCycleSeriesAssessable(records, cycleStartDate, cycleEndDate)) {
    return null;
  }
  return inferEggWhiteOvulationDate(records, cycleStartDate, cycleEndDate);
}
