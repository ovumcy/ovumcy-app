import {
  createEmptyDayLogRecord,
  hasDayLogData,
  isBarePeriodDay,
  type DayLogRecord,
} from "../models/day-log";
import { MAX_PERIOD_LENGTH, type ProfileRecord } from "../models/profile";
import { sanitizeDayLogRecord } from "./day-log-policy";
import { addDays, formatLocalDate, parseLocalDate } from "./profile-settings-policy";

// The days directly after a ticked day that its own fill wrote and nobody has
// edited since. The first other day ends the walk. The fill mark says how far it
// went: the period length may have been shortened after it.
export function collectAutoFilledPeriodDaysToClear(
  records: readonly DayLogRecord[],
  anchorDate: DayLogRecord["date"],
): DayLogRecord[] {
  const anchor = parseLocalDate(anchorDate);
  if (!anchor) {
    return [];
  }

  const recordsByDate = new Map(records.map((record) => [record.date, record]));
  const cleared: DayLogRecord[] = [];

  for (let offset = 1; offset < MAX_PERIOD_LENGTH; offset += 1) {
    const date = formatLocalDate(addDays(anchor, offset));
    const record = recordsByDate.get(date);
    if (!record || record.autoFilledFrom !== anchorDate || !isBarePeriodDay(record)) {
      break;
    }
    cleared.push(record);
  }

  return cleared;
}

// Fills the days after a period start and returns every date of the window it
// covers, filled now or a period day before. A day that is already a period day
// keeps all it holds, a start mark included; a day that holds data and no period
// ends the fill (ovumcy-web autoFillFollowingPeriodDays).
export function appendAutoFilledPeriodDays(
  recordsToWrite: Map<string, DayLogRecord>,
  records: readonly DayLogRecord[],
  periodStartRecord: DayLogRecord,
  profile: ProfileRecord,
  now: Date,
): string[] {
  const periodStartDate = parseLocalDate(periodStartRecord.date);
  if (!periodStartDate) {
    return [];
  }

  const today = formatLocalDate(now);
  const recordsByDate = new Map(records.map((record) => [record.date, record]));
  const coveredDates: string[] = [];

  for (let offset = 1; offset < profile.periodLength; offset += 1) {
    const currentDate = formatLocalDate(addDays(periodStartDate, offset));
    if (currentDate > today) {
      // Only auto-fill observed days; future period days remain predictions.
      break;
    }
    const existingRecord =
      recordsByDate.get(currentDate) ?? createEmptyDayLogRecord(currentDate);
    if (!existingRecord.isPeriod) {
      if (hasDayLogData(existingRecord)) {
        break;
      }
      recordsToWrite.set(
        currentDate,
        sanitizeDayLogRecord({
          ...existingRecord,
          isPeriod: true,
          autoFilledFrom: periodStartRecord.date,
        }),
      );
    }
    coveredDates.push(currentDate);
  }

  return coveredDates;
}

export function shouldAutoFillPeriodWindowFromSave(
  profile: ProfileRecord,
  existingRecords: readonly DayLogRecord[],
  nextRecord: DayLogRecord,
) {
  if (!profile.autoPeriodFill || !nextRecord.isPeriod || nextRecord.isUncertain) {
    return false;
  }

  const existingCurrentRecord = existingRecords.find(
    (record) => record.date === nextRecord.date,
  );
  if (existingCurrentRecord?.isPeriod) {
    return false;
  }

  const currentDate = parseLocalDate(nextRecord.date);
  if (!currentDate) {
    return false;
  }

  const previousDate = formatLocalDate(addDays(currentDate, -1));
  return !existingRecords.some(
    (record) => record.date === previousDate && record.isPeriod,
  );
}
