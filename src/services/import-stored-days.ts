import { hasDayLogData, isBarePeriodDay, type DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import { isSpottingRecord, savedRowWithdrawsStoredCycleStart } from "./cycle-history-service";
import { addDays, formatLocalDate, parseLocalDate } from "./profile-settings-policy";

// Which stored days give their place to a day of a backup. The setup comes before
// the first restore on a new phone and writes the days of the last period; kept,
// they would shut out everything the file knows about them.

type StoredStartProfile = Pick<ProfileRecord, "autoPeriodFill" | "lastPeriodStart">;

// The stored days that say only "period" and that the app wrote: every day an
// automatic fill marked and nobody saved since, and the day of the stored start.
// That one carries no mark, being the person's own answer. The setup writes it
// only under automatic fill, together with the days after it up to today, so it is
// known by a day filled from it, or under the fill by no day stored after it yet.
// Any other was ticked by hand and stays. A start ticked by hand under the fill
// reads the same as the setup's; fileDayTakesPlace lets a file only add to it.
export function collectUnwrittenDays(
  profile: StoredStartProfile,
  records: readonly DayLogRecord[],
): DayLogRecord[] {
  const filledFrom = new Set(records.map((record) => record.autoFilledFrom));
  const start = profile.lastPeriodStart === null ? null : parseLocalDate(profile.lastPeriodStart);
  const dayAfterStart = start && formatLocalDate(addDays(start, 1));
  const startIsTheSetups =
    filledFrom.has(profile.lastPeriodStart ?? undefined) ||
    (profile.autoPeriodFill && !records.some((record) => record.date === dayAfterStart));
  return records.filter(
    (record) =>
      isBarePeriodDay(record) &&
      (record.autoFilledFrom !== undefined ||
        (record.date === profile.lastPeriodStart && startIsTheSetups)),
  );
}

// Whether the file's day goes in the place of such a day. One that says no more
// does not: the row would lose the mark by which an un-tick of the period start
// takes it back. On the stored start the person's answer stands: a file that has
// no period there, spotting or an uncertain start contradicts it.
export function fileDayTakesPlace(
  profile: StoredStartProfile,
  row: DayLogRecord,
  fileDay: DayLogRecord,
): boolean {
  if (row.date === profile.lastPeriodStart) {
    return (
      !savedRowWithdrawsStoredCycleStart(fileDay, row) &&
      !isBarePeriodDay({ ...fileDay, cycleStart: false })
    );
  }
  if (!hasDayLogData(fileDay) || isBarePeriodDay(fileDay)) {
    return false;
  }
  // The stored start opens its cycle by itself. Any other ticked start may do so
  // only through the plain period day after it, and must not move with the file's.
  return (
    row.autoFilledFrom === profile.lastPeriodStart ||
    (fileDay.isPeriod && !fileDay.cycleStart && !isSpottingRecord(fileDay))
  );
}
