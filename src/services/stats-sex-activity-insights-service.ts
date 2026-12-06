import type { DayLogRecord } from "../models/day-log";
import {
  STATS_MINIMUM_PHASE_INSIGHTS_CYCLES,
  type StatsCycleHistorySummary,
} from "../models/stats";
import { normalizeDaySexActivity } from "./day-log-policy";
import { diffCalendarDays, parseLocalDate } from "./profile-settings-policy";

// Web parity: ovumcy-web stats_sex_activity_insights.go (WEB-599).
export const STATS_MINIMUM_SEX_ACTIVITY_LOGGED_DAYS = 3;

// Fixed weekly ranges of the owner's own cycle day, never a phase: a phase
// split needs an estimated ovulation day, and this panel may carry no
// fertile-window or ovulation overlay (medical safety).
const SEX_ACTIVITY_BUCKET_WIDTH = 7;
const SEX_ACTIVITY_OPEN_BUCKET_START = 29;

export type StatsSexActivityBucket = {
  dayStart: number;
  // null for the open-ended last bucket.
  dayEnd: number | null;
  protected: number;
  unprotected: number;
  total: number;
  percentage: number;
};

export type StatsSexActivityInsight = {
  buckets: StatsSexActivityBucket[];
  totalDays: number;
  protectedDays: number;
  unprotectedDays: number;
  cycleCount: number;
};

// Counts logged sex days by cycle day over completed cycles only; the running
// cycle and days before the first start are not counted. Returns null below
// the minimum-data gate.
export function buildStatsSexActivityInsight(
  history: Pick<StatsCycleHistorySummary, "completedCycles">,
  records: readonly DayLogRecord[],
): StatsSexActivityInsight | null {
  const cycles = history.completedCycles;
  if (cycles.length < STATS_MINIMUM_PHASE_INSIGHTS_CYCLES) {
    return null;
  }

  const longestCycle = Math.max(...cycles.map((cycle) => cycle.cycleLength));
  const buckets = createSexActivityBuckets(longestCycle);
  let protectedDays = 0;
  let unprotectedDays = 0;

  for (const record of records) {
    const activity = normalizeDaySexActivity(record.sexActivity);
    if (activity !== "protected" && activity !== "unprotected") {
      continue;
    }
    const cycle = cycles.find(
      (candidate) =>
        record.date >= candidate.startDate && record.date < candidate.nextStartDate,
    );
    const start = cycle ? parseLocalDate(cycle.startDate) : null;
    const day = parseLocalDate(record.date);
    if (!start || !day) {
      continue;
    }
    // Buckets reach the longest completed cycle, so every counted day has one.
    const bucket = buckets[sexActivityBucketIndex(diffCalendarDays(start, day) + 1)]!;
    if (activity === "protected") {
      bucket.protected += 1;
      protectedDays += 1;
    } else {
      bucket.unprotected += 1;
      unprotectedDays += 1;
    }
    bucket.total += 1;
  }

  const totalDays = protectedDays + unprotectedDays;
  if (totalDays < STATS_MINIMUM_SEX_ACTIVITY_LOGGED_DAYS) {
    return null;
  }
  for (const bucket of buckets) {
    bucket.percentage = (bucket.total * 100) / totalDays;
  }

  return {
    buckets,
    totalDays,
    protectedDays,
    unprotectedDays,
    cycleCount: cycles.length,
  };
}

// Buckets stop at the longest completed cycle: a range no completed cycle
// reached could only ever read zero.
function createSexActivityBuckets(longestCycle: number): StatsSexActivityBucket[] {
  const buckets: StatsSexActivityBucket[] = [];
  for (
    let start = 1;
    start < SEX_ACTIVITY_OPEN_BUCKET_START && start <= longestCycle;
    start += SEX_ACTIVITY_BUCKET_WIDTH
  ) {
    buckets.push(emptyBucket(start, start + SEX_ACTIVITY_BUCKET_WIDTH - 1));
  }
  if (longestCycle >= SEX_ACTIVITY_OPEN_BUCKET_START) {
    buckets.push(emptyBucket(SEX_ACTIVITY_OPEN_BUCKET_START, null));
  }
  return buckets;
}

function emptyBucket(dayStart: number, dayEnd: number | null): StatsSexActivityBucket {
  return { dayStart, dayEnd, protected: 0, unprotected: 0, total: 0, percentage: 0 };
}

function sexActivityBucketIndex(cycleDay: number): number {
  if (cycleDay >= SEX_ACTIVITY_OPEN_BUCKET_START) {
    return Math.floor(SEX_ACTIVITY_OPEN_BUCKET_START / SEX_ACTIVITY_BUCKET_WIDTH);
  }
  return Math.floor((cycleDay - 1) / SEX_ACTIVITY_BUCKET_WIDTH);
}
