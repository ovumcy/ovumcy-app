import type { DayLogRecord } from "../models/day-log";
import {
  DEFAULT_REMINDER_LEAD_DAYS,
  DEFAULT_REMINDER_TIME,
  type LocalDateISO,
  type ProfileRecord,
} from "../models/profile";
import { KICK_COUNTS_START_WEEK, type PregnancyRecord } from "../models/pregnancy";
import { getReminderCopy } from "../i18n/reminder-copy";
import {
  buildCurrentCycleProjection,
  buildCycleHistorySummary,
  type PregnancySpan,
  isCycleStartSettled,
  resolveOverdueCycleLength,
} from "./cycle-history-service";
import { isAwaitingFirstCycleAfterBirth } from "./cycle-postpartum-gate";
import type {
  StatsCycleHistorySummary,
  StatsCycleProjection,
} from "../models/stats";
import { normalizeCycleDayReminders } from "./cycle-day-reminder-policy";
import { predictFertileWindow } from "./cycle-prediction-policy";
import { calcGestationalAge } from "./pregnancy-timeline-service";
import {
  addDays,
  clampReminderLeadDays,
  formatLocalDate,
  normalizeReminderTime,
  parseLocalDate,
} from "./profile-settings-policy";

export type LocalReminderKind =
  | "daily_log"
  | "upcoming_period"
  | "fertile_window"
  | "kick_count"
  | "cycle_day";

export type LocalReminderPlan =
  | {
      kind: LocalReminderKind;
      title: string;
      body: string;
      // Resolved IANA time zone the reminder's local day is anchored to; the
      // one-time trigger instant is computed in this zone.
      timeZone?: string;
      trigger: {
        type: "daily";
        hour: number;
        minute: number;
      };
    }
  | {
      kind: LocalReminderKind;
      title: string;
      body: string;
      timeZone?: string;
      trigger: {
        type: "once";
        at: Date;
      };
      // A period or fertile-window forecast: the cycle it belongs to, and
      // whether the reminder's own time has passed so that `at` is a later one.
      forecast?: { cycleStart: LocalDateISO; isLate: boolean };
      // Set by the sync service once this cycle's reminder should have come:
      // the scheduler then plans it only while one of the kind still waits.
      onlyWhileWaiting?: true;
    };

export function buildLocalReminderPlans(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  now: Date,
  locale = "en",
  timeZone?: string,
  // Null means no active pregnancy record: no kick_count plan is produced and
  // no record-based suppression applies.
  activePregnancy: PregnancyRecord | null = null,
  // The latest recorded birth (resolveLatestBirthDate), or null.
  latestBirthDate: string | null = null,
  // Intervals overlapping a pregnancy are no completed cycles.
  pregnancySpans: readonly PregnancySpan[] = [],
): LocalReminderPlan[] {
  // One resolved zone, stamped on every plan and used to turn calendar days
  // into concrete instants. Defaults to the device zone.
  const resolvedTimeZone = resolveReminderTimeZone(timeZone);
  const reminderTime = normalizeReminderTime(
    profile.reminderTime ?? DEFAULT_REMINDER_TIME,
  );
  const [parsedHour, parsedMinute] = reminderTime
    .split(":")
    .map((value) => Number(value));
  const hour =
    typeof parsedHour === "number" && Number.isInteger(parsedHour)
      ? parsedHour
      : 20;
  const minute =
    typeof parsedMinute === "number" && Number.isInteger(parsedMinute)
      ? parsedMinute
      : 0;
  const copy = getReminderCopy(locale);
  const plans: LocalReminderPlan[] = [];

  if (profile.dailyLogReminderEnabled === true) {
    plans.push({
      kind: "daily_log",
      title: copy.notificationTitle,
      body: copy.dailyLogBody,
      timeZone: resolvedTimeZone,
      trigger: {
        type: "daily",
        hour,
        minute,
      },
    });
  }

  // Kick-count reminder: gated purely by pregnancy state (an active
  // record at/after KICK_COUNTS_START_WEEK), never by cycle
  // predictability/pause -- evaluated before the unpredictableCycle early
  // return below, which only concerns period/fertile-window predictions.
  // Notification copy deliberately reuses the existing generic daily_log
  // title/body: no "kick" or "pregnancy" wording reaches the notification,
  // matching the privacy posture of every other local reminder kind.
  if (
    profile.kickCountReminderEnabled === true &&
    activePregnancy &&
    activePregnancy.status === "active"
  ) {
    const gestationalAge = calcGestationalAge(
      activePregnancy.edd,
      formatLocalDate(now),
    );
    if (gestationalAge && gestationalAge.weeks >= KICK_COUNTS_START_WEEK) {
      plans.push({
        kind: "kick_count",
        title: copy.notificationTitle,
        body: copy.dailyLogBody,
        timeZone: resolvedTimeZone,
        trigger: {
          type: "daily",
          hour,
          minute,
        },
      });
    }
  }

  if (profile.unpredictableCycle) {
    return plans;
  }

  const mutableRecords = [...records];
  const history = buildCycleHistorySummary(profile, mutableRecords, now, pregnancySpans);
  const projection = buildCurrentCycleProjection(profile, history, mutableRecords, now);

  // After a positive pregnancy test (with no later period), cycle predictions
  // are paused — the calendar already hides predicted period/fertile cells, so
  // the matching reminders must stay silent too. The upcoming-period reminder
  // is suppressed implicitly (null next-period dates), but the fertile-window
  // reminder recomputes its window from the still-set cycle anchor, so it would
  // otherwise fire at a pregnant user. Suppress both here.
  // An ACTIVE pregnancy record suppresses them independently of that pause, so
  // the two signals are ORed: a period logged mid-pregnancy lifts the day-log
  // pause (resolvePregnancyPause, untouched) and an LMP/ultrasound-dated
  // pregnancy never sets it at all. Status is checked so an ENDED record
  // correctly resumes predictions.
  // The overdue gate (projection.cycleDayLooksLong, web PredictionsSuppressed)
  // silences both as well: past it the projection names no date, and the
  // fertile window recomputed from the anchor must not outlive that. The gate
  // is read from the projection, never recomputed here, so a change to its
  // length reaches this surface unchanged.
  // A recorded birth with no cycle start after it silences them the same way:
  // the projection may still be anchored before the pregnancy.
  if (
    projection.isPregnancyPaused ||
    projection.cycleDayLooksLong ||
    activePregnancy?.status === "active" ||
    isAwaitingFirstCycleAfterBirth(
      profile,
      mutableRecords,
      formatLocalDate(now),
      latestBirthDate,
    )
  ) {
    return plans;
  }

  // An irregular cycle with fewer than three completed cycles names no date at
  // all (web PredictionsSuppressed): its projection carries no next period and
  // a set fertility verdict, so neither reminder below is planned. Cycle-day
  // reminders count from the recorded start and stay, as web's cycle-day
  // decision only consults the pregnancy pause.
  const cycleStart = projection.cycleAnchorDate;
  if (profile.upcomingPeriodReminderEnabled === true && cycleStart) {
    const targetDate =
      projection.nextPeriodWindowStartDate ?? projection.nextPeriodDate;
    // The owner's lead-days preference (web parity: reminder_lead_days) sets
    // how far ahead of the predicted period window the reminder fires; 0
    // means on the day itself. Re-clamped here defensively in case a value
    // reaches the profile through a path that skipped the settings sanitize.
    const upcoming = resolveUpcomingTrigger(
      targetDate,
      clampReminderLeadDays(profile.reminderLeadDays ?? DEFAULT_REMINDER_LEAD_DAYS),
      now,
      hour,
      minute,
      resolvedTimeZone,
    );
    if (upcoming) {
      plans.push({
        kind: "upcoming_period",
        title: copy.notificationTitle,
        body: copy.cycleBody,
        timeZone: resolvedTimeZone,
        trigger: {
          type: "once",
          at: upcoming.at,
        },
        forecast: { cycleStart, isLate: upcoming.isLate },
      });
    }
  }

  // The fertile reminder recomputes its window from the anchor, so it reads the
  // projection's fertility verdict (web FertilityProjectionSuppressed: the
  // completed-cycle floor, the stale band, bleeding outside the cycle start)
  // rather than the nulls the projection already carries. The period reminder
  // above keeps its recorded-start estimate in those tiers.
  if (
    profile.fertileWindowReminderEnabled === true &&
    cycleStart &&
    !projection.fertilitySuppressed
  ) {
    const window = predictFertileWindow(
      cycleStart,
      projection.predictionCycleLength,
      projection.lutealPhase,
      projection.irregularFertilityRange ?? null,
    );
    // Deliberately NOT governed by reminderLeadDays: web's ovulation lead
    // anchors on the ovulation date, while this reminder anchors on the
    // fertile-window START, which already precedes ovulation by several
    // days — applying the shared lead here would double-count the head
    // start. A fixed 1-day heads-up before the window keeps prior behavior.
    const upcoming = resolveUpcomingTrigger(
      window.fertilityStart,
      1,
      now,
      hour,
      minute,
      resolvedTimeZone,
    );
    if (window.calculable && upcoming) {
      plans.push({
        kind: "fertile_window",
        title: copy.notificationTitle,
        body: copy.cycleBody,
        timeZone: resolvedTimeZone,
        trigger: {
          type: "once",
          at: upcoming.at,
        },
        forecast: { cycleStart, isLate: upcoming.isLate },
      });
    }
  }

  plans.push(
    ...buildCycleDayReminderPlans(
      profile,
      history,
      projection,
      mutableRecords,
      now,
      copy,
      resolvedTimeZone,
    ),
  );

  return plans;
}

// One-time plans for the owner's cycle-day rules: the instant the running
// cycle reaches day N, at the rule's hour. Mirrors web's cycle-day decision,
// which counts the day from the logged cycle start (never a forward-rolled
// anchor) and sends only ON day N: a day or hour already passed is missed, not
// delivered late. A rule is withheld, as web withholds it, when the cycle has
// already run past the owner's usual length (the count then cannot tell a late
// period from an unlogged one) or when day N lies beyond that length. Every
// rule is withheld while the start is unsettled (a lone bleeding day logged
// today or yesterday is provisional): web holds only day 1-2, since it decides
// on the day itself, but a schedule built ahead from a start withdrawn the day
// after would fire on a day the cycle never reaches. The caller's suppression
// returns (pause, active pregnancy, overdue gate, unpredictable mode) have
// already run.
// The body is generic unless THIS rule opted into showing its label; the
// label never reaches anything else on the plan.
function buildCycleDayReminderPlans(
  profile: ProfileRecord,
  history: StatsCycleHistorySummary,
  projection: StatsCycleProjection,
  records: DayLogRecord[],
  now: Date,
  copy: ReturnType<typeof getReminderCopy>,
  timeZone: string,
): LocalReminderPlan[] {
  const rules = normalizeCycleDayReminders(profile.cycleDayReminders);
  const anchorValue = projection.cycleAnchorDate;
  if (rules.length === 0 || !anchorValue || projection.isPredictionStale) {
    return [];
  }
  const anchor = parseLocalDate(anchorValue);
  /* istanbul ignore next -- unreachable: the projection anchor is a formatted
     local date */
  if (!anchor) {
    return [];
  }

  const referenceLength = resolveOverdueCycleLength(
    profile,
    history,
    projection.predictionCycleLength,
  );
  const todayValue = formatLocalDate(zonedCalendarDay(now, timeZone));
  if (!isCycleStartSettled(profile, records, todayValue, anchorValue)) {
    return [];
  }
  const plans: LocalReminderPlan[] = [];
  for (const rule of rules) {
    if (rule.cycleDay > referenceLength) {
      continue;
    }
    const at = atZonedTime(
      addDays(anchor, rule.cycleDay - 1),
      rule.remindAtHour,
      0,
      timeZone,
    );
    if (at <= now) {
      continue;
    }
    plans.push({
      kind: "cycle_day",
      title: copy.notificationTitle,
      body: rule.showLabel && rule.label !== "" ? rule.label : copy.cycleDayBody,
      timeZone,
      trigger: { type: "once", at },
    });
  }
  return plans;
}

function resolveUpcomingTrigger(
  targetDateValue: string | null | undefined,
  leadDays: number,
  now: Date,
  hour: number,
  minute: number,
  timeZone: string,
): { at: Date; isLate: boolean } | null {
  if (!targetDateValue) {
    return null;
  }

  const targetDate = parseLocalDate(targetDateValue);
  if (!targetDate) {
    return null;
  }

  const candidateDate = addDays(targetDate, -leadDays);
  const ownTime = atZonedTime(candidateDate, hour, minute, timeZone);
  if (ownTime > now) {
    return { at: ownTime, isLate: false };
  }

  // "Today" is the calendar day in the reminder's resolved zone — not the
  // device zone — so the lead-day floor matches the day the email channel
  // delivers on when the two zones differ.
  const today = zonedCalendarDay(now, timeZone);
  const baseDate = candidateDate < today ? today : candidateDate;
  let triggerAt = atZonedTime(baseDate, hour, minute, timeZone);
  if (triggerAt <= now) {
    triggerAt = atZonedTime(addDays(baseDate, 1), hour, minute, timeZone);
  }

  const lastAllowed = atZonedTime(targetDate, 23, 59, timeZone);
  return triggerAt <= lastAllowed ? { at: triggerAt, isLate: true } : null;
}

// Resolve the requested zone, falling back to the device zone and finally UTC.
export function resolveReminderTimeZone(timeZone: string | undefined): string {
  const normalized = String(timeZone ?? "").trim();
  if (normalized.length > 0) {
    return normalized;
  }

  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return resolved?.trim() ? resolved : "UTC";
  } catch {
    return "UTC";
  }
}

// The calendar day (as a device-local Date carrying y/m/d) that `instant`
// falls on when viewed in `timeZone`.
function zonedCalendarDay(instant: Date, timeZone: string): Date {
  const parts = zonedParts(instant, timeZone);
  return new Date(parts.year, parts.month - 1, parts.day);
}

// Turn a (calendar day, wall-clock hour:minute) in `timeZone` into the UTC
// instant it denotes. When `timeZone` equals the device zone this returns the
// same instant as `new Date(y, m, d, hour, minute)`, preserving prior behavior.
function atZonedTime(
  value: Date,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  return zonedWallTimeToUTC(
    timeZone,
    value.getFullYear(),
    value.getMonth() + 1,
    value.getDate(),
    hour,
    minute,
  );
}

export function zonedWallTimeToUTC(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const approximate = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const zoned = zonedParts(approximate, timeZone);
  const zonedAsUTC = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second,
    0,
  );
  const targetAsUTC = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  return new Date(approximate.getTime() - (zonedAsUTC - targetAsUTC));
}

function zonedParts(
  instant: Date,
  timeZone: string,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(instant);
  const pick = (type: string, fallback: number) =>
    Number(parts.find((part) => part.type === type)?.value ?? fallback);
  return {
    year: pick("year", 0),
    month: pick("month", 1),
    day: pick("day", 1),
    // Intl renders midnight as "24" in some zones/runtimes; normalize to 0.
    hour: pick("hour", 0) % 24,
    minute: pick("minute", 0),
    second: pick("second", 0),
  };
}
