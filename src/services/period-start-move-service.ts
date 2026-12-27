import {
  createEmptyDayLogRecord,
  isBarePeriodDay,
  type DayLogRecord,
} from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import type { DayLogChangeSet } from "../storage/local/storage-contract";
import {
  repointStoredCycleStart,
  resolveLatestCycleStartAnchorBeforeOrOn,
  savedRowWithdrawsStoredCycleStart,
} from "./cycle-history-service";
import { sanitizeDayLogRecord } from "./day-log-policy";
import { resolvePeriodClusterBounds } from "./manual-cycle-start-service";
import {
  appendAutoFilledPeriodDays,
  collectAutoFilledPeriodDaysToClear,
} from "./period-auto-fill-service";
import {
  diffCalendarDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";

// A start moved a full shortest cycle later (or more) is a new period, not a
// correction: the old start stays recorded.
const MIN_CORRECTION_CYCLE_GAP_DAYS = 15;

// Settings only moves a start that is a plain date: clearing it moves nothing,
// and an unchanged date has nothing to move.
export function isPeriodStartMove(
  profile: ProfileRecord,
  nextProfile: ProfileRecord,
): nextProfile is ProfileRecord & { lastPeriodStart: string } {
  return (
    nextProfile.lastPeriodStart !== null &&
    nextProfile.lastPeriodStart !== profile.lastPeriodStart
  );
}

// A row that carries nothing beyond the start itself once its mark is off: the
// period day, with no flow, symptom, note, mood, BBT, mucus, test, sex activity
// or cycle factor. Only such a row is ever removed by a move.
function isBareStartRow(record: DayLogRecord): boolean {
  return isBarePeriodDay({
    ...record,
    cycleStart: false,
    isUncertain: false,
  });
}

// The old start's days may be removed only while it is still the date being
// corrected: it opens the newest cycle, and the new date is earlier or less
// than a shortest cycle later.
function oldStartIsCorrected(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  oldStart: string,
  newStart: string,
  todayValue: string,
): boolean {
  const oldDate = parseLocalDate(oldStart);
  const newDate = parseLocalDate(newStart);
  /* istanbul ignore next -- unreachable: both dates passed isValidCycleStartDate
     or were stored through the same validated profile write */
  if (!oldDate || !newDate) {
    return false;
  }
  if (
    newStart >= oldStart &&
    diffCalendarDays(oldDate, newDate) >= MIN_CORRECTION_CYCLE_GAP_DAYS
  ) {
    return false;
  }
  const [, oldPeriodEnd] = resolvePeriodClusterBounds(records, oldStart);
  if (records.some((record) => record.cycleStart && record.date > oldPeriodEnd)) {
    return false;
  }
  return (
    resolveLatestCycleStartAnchorBeforeOrOn(profile, [...records], todayValue) ===
    oldStart
  );
}

// What the day logs need when the stored cycle start moves in Settings, in one
// change set with the profile:
//   - the new start is marked as the cycle start (an existing row keeps all its
//     data) and, under the new auto-fill setting and period length, its period
//     days up to today are filled;
//   - when the old start is being corrected, its mark is released (the row is
//     removed only when it holds nothing else) and, under the stored auto-fill
//     setting, the days its own fill wrote after it are removed, so the old
//     run does not stay behind as a cycle of its own. A day of the old run the
//     new one covers, a bare old start included, is filled again from the new
//     start, so the next move or un-tick finds one whole run. The date corrected is
//     `shownStart`, the one the screen showed: a start stored since, by a
//     restore or a sync, was never seen there and keeps its days;
//   - any other start marked in the new start's period stays, as on the site: the
//     form asks nothing about it.
// A row holding any user data is never removed or rewritten beyond its marks.
export function planPeriodStartMove(
  profile: ProfileRecord,
  nextProfile: ProfileRecord,
  records: readonly DayLogRecord[],
  now: Date,
  shownStart: string | null,
): DayLogChangeSet & { profile: ProfileRecord } {
  const newStart = nextProfile.lastPeriodStart;
  if (newStart === null) {
    return { writes: [], deletes: [], profile: nextProfile };
  }

  const todayValue = formatLocalDate(now);
  const byDate = new Map(records.map((record) => [record.date, record]));
  const writes = new Map<string, DayLogRecord>();
  const deletes = new Set<string>();

  const startRecord = sanitizeDayLogRecord({
    ...(byDate.get(newStart) ?? createEmptyDayLogRecord(newStart)),
    date: newStart,
    isPeriod: true,
    cycleStart: true,
    isUncertain: false,
  });
  writes.set(newStart, startRecord);

  const oldStart = profile.lastPeriodStart;
  const oldRecord = oldStart ? byDate.get(oldStart) : undefined;
  const correctedRecord =
    oldStart &&
    oldStart === shownStart &&
    oldRecord &&
    oldStartIsCorrected(profile, records, oldStart, newStart, todayValue)
      ? oldRecord
      : null;
  const isMarkedStart =
    correctedRecord !== null && (correctedRecord.cycleStart || correctedRecord.isUncertain);
  const oldRun = new Set<string>();
  if (correctedRecord && isBareStartRow(correctedRecord)) {
    oldRun.add(correctedRecord.date);
    if (profile.autoPeriodFill) {
      collectAutoFilledPeriodDaysToClear(records, correctedRecord.date).forEach((record) =>
        oldRun.add(record.date),
      );
    }
  }
  // The days of the new period: none of them is removed with the old run.
  const newRun = new Set([
    newStart,
    ...(nextProfile.autoPeriodFill
      ? appendAutoFilledPeriodDays(
          writes,
          records.filter((record) => !oldRun.has(record.date)),
          startRecord,
          nextProfile,
          now,
        )
      : []),
  ]);

  if (
    correctedRecord &&
    isMarkedStart &&
    !oldRun.has(correctedRecord.date) &&
    !newRun.has(correctedRecord.date)
  ) {
    writes.set(
      correctedRecord.date,
      sanitizeDayLogRecord({ ...correctedRecord, cycleStart: false, isUncertain: false }),
    );
  }
  for (const date of oldRun) {
    // An old start without a mark is a plain ticked day: outside the new run it stays.
    if (!newRun.has(date) && (isMarkedStart || date !== oldStart)) {
      deletes.add(date);
    }
  }

  return {
    writes: [...writes.values()],
    deletes: [...deletes],
    profile: repointToAnchorAfterMove(
      nextProfile,
      mergeChanges(records, writes, deletes),
      newStart,
      todayValue,
    ),
  };
}

// The stored start ends where the rows put the anchor, as every other write path
// leaves it: a start moved earlier can leave a later period behind (rows the move
// may not remove, e.g. days ticked after the old start with auto-fill off), an
// earlier mark in the typed date's period opens that period, and a typed date on a
// spotting row opens no cycle, so it is withdrawn as a spotting save on the stored
// start is.
function repointToAnchorAfterMove(
  nextProfile: ProfileRecord,
  merged: DayLogRecord[],
  newStart: string,
  todayValue: string,
): ProfileRecord {
  const startRow = merged.find((record) => record.date === newStart);
  const anchor =
    startRow && savedRowWithdrawsStoredCycleStart(startRow, null)
      ? repointStoredCycleStart(nextProfile, merged, todayValue)
      : resolveLatestCycleStartAnchorBeforeOrOn(nextProfile, merged, todayValue);
  return anchor === newStart ? nextProfile : { ...nextProfile, lastPeriodStart: anchor };
}

function mergeChanges(
  records: readonly DayLogRecord[],
  writes: ReadonlyMap<string, DayLogRecord>,
  deletes: ReadonlySet<string>,
): DayLogRecord[] {
  return [
    ...records.filter((record) => !writes.has(record.date) && !deletes.has(record.date)),
    ...writes.values(),
  ];
}
