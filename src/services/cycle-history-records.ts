import type { DayLogRecord } from "../models/day-log";
import type { PostpartumRecord } from "../models/postpartum";
import type { PregnancyRecord } from "../models/pregnancy";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { resolvePregnancyPause, type PregnancySpan } from "./cycle-history-service";
import { diffLocalDays, formatLocalDate } from "./profile-settings-policy";

// Every pregnancy record, active or ended, spans [min(lmpDate, startedAt),
// endedAt ?? today]. The EDD-derived start is never used: ultrasound dating can
// reach into the previous cycle. Every postpartum record, active or ended, adds
// its birth day, which covers a birth whose pregnancy record was deleted.
export function buildPregnancySpans(
  pregnancies: readonly PregnancyRecord[],
  postpartumRecords: readonly PostpartumRecord[],
  now: Date,
): PregnancySpan[] {
  const todayValue = formatLocalDate(now);
  const spans = pregnancies.map((pregnancy) => ({
    start:
      pregnancy.lmpDate !== null && pregnancy.lmpDate < pregnancy.startedAt
        ? pregnancy.lmpDate
        : pregnancy.startedAt,
    end: pregnancy.endedAt ?? todayValue,
  }));
  for (const postpartum of postpartumRecords) {
    spans.push({ start: postpartum.startedAt, end: postpartum.startedAt });
  }
  return spans;
}

// The pregnancy spans a cycle reader drops intervals by. "always" reads the
// pregnancy and postpartum records on every load: an ended pregnancy with no
// positive test in `records` (LMP-dated, or a test outside the window) still
// holds no completed cycle. "on_evidence" reads them only on a positive test in
// `records` or an active pregnancy/postpartum record the caller already read;
// a full partner projection stays on it, since that partner must learn nothing
// pregnancy-derived beyond what that gate already lets through. Pass what the
// caller has already read (`undefined` = not read) so nothing is read twice;
// `pregnancies` hands the list back (null = not read) for the caller's own
// later use.
export async function loadPregnancySpans(
  storage: LocalAppStorage,
  records: readonly DayLogRecord[],
  now: Date,
  read: "always" | "on_evidence",
  known: {
    pregnancies?: readonly PregnancyRecord[] | undefined;
    postpartumRecords?: readonly PostpartumRecord[] | undefined;
    activePregnancy?: PregnancyRecord | null | undefined;
    activePostpartum?: PostpartumRecord | null | undefined;
  } = {},
): Promise<{
  spans: PregnancySpan[];
  pregnancies: readonly PregnancyRecord[] | null;
  postpartumRecords: readonly PostpartumRecord[] | null;
}> {
  if (read === "on_evidence" && !known.pregnancies) {
    const hasEvidence =
      Boolean(known.activePregnancy) ||
      Boolean(known.activePostpartum) ||
      records.some((record) => record.pregnancyTest === "positive");
    if (!hasEvidence) {
      return { spans: [], pregnancies: null, postpartumRecords: null };
    }
  }
  const [pregnancies, postpartumRecords] = await Promise.all([
    known.pregnancies ?? storage.listPregnancyRecords(),
    known.postpartumRecords ?? storage.listPostpartumRecords(),
  ]);
  return {
    spans: buildPregnancySpans(pregnancies, postpartumRecords, now),
    pregnancies,
    postpartumRecords,
  };
}

// The pregnancy-record list for a caller that already ran loadPregnancySpans:
// the list it read, or a read now when the spans load had no evidence.
export function readPregnancyRecordsAfterSpans(
  storage: LocalAppStorage,
  read: { pregnancies: readonly PregnancyRecord[] | null },
): Promise<readonly PregnancyRecord[]> {
  return read.pregnancies ? Promise.resolve(read.pregnancies) : storage.listPregnancyRecords();
}

export const MIN_DAY_LOG_DATE = "0001-01-01";
export const MAX_DAY_LOG_DATE = "9999-12-31";
const CYCLE_HISTORY_YEARS = 2;
// buildObservedPeriodClusters keeps two period days in one cluster while
// fewer than five clear days lie between them.
const CLUSTER_JOIN_MAX_DAYS = 5;

export function cycleHistoryStart(now: Date): string {
  return formatLocalDate(
    new Date(now.getFullYear() - CYCLE_HISTORY_YEARS, now.getMonth(), now.getDate()),
  );
}

// The day logs every cycle reader on a surface is fed (dashboard, stats,
// calendar, local reminders): the last two years up to today, widened back to
// the first day of a bleeding episode the lower bound would cut, so every
// surface reads the same cycle starts, anchor and pregnancy pause.
export async function listCycleHistoryRecords(
  storage: LocalAppStorage,
  now: Date,
): Promise<DayLogRecord[]> {
  const records = await storage.listDayLogRecordsInRange(MIN_DAY_LOG_DATE, formatLocalDate(now));
  return selectWholeClustersFrom(records, cycleHistoryStart(now));
}

// Records dated on or after `from`, plus the earlier ones back to the start of
// a period cluster that `from` cuts, and back to a positive pregnancy test
// `from` cuts while no cycle boundary follows it: the pause holds until a later
// cycle start, however old the test. `records` is sorted by date and ends today.
export function selectWholeClustersFrom(
  records: readonly DayLogRecord[],
  windowStart: string,
): DayLogRecord[] {
  // The stored start is left out: it can only lift the pause, so without it the
  // window reaches back at least as far as the pause needs.
  const pausedSince = resolvePregnancyPause({ lastPeriodStart: null }, records, MAX_DAY_LOG_DATE);
  const from = pausedSince && pausedSince < windowStart ? pausedSince : windowStart;
  const firstInWindow = records.findIndex((record) => record.date >= from);
  if (firstInWindow < 0) {
    return [];
  }
  let earliestPeriod = records.find((record) => record.isPeriod && record.date >= from)?.date;
  let lowerBound = firstInWindow;
  for (let index = firstInWindow - 1; index >= 0 && earliestPeriod; index -= 1) {
    const record = records[index];
    if (!record?.isPeriod) {
      continue;
    }
    if (diffLocalDays(record.date, earliestPeriod) > CLUSTER_JOIN_MAX_DAYS) {
      break;
    }
    earliestPeriod = record.date;
    lowerBound = index;
  }
  return records.slice(lowerBound);
}
