import { getDashboardCopy } from "../i18n/dashboard-copy";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import { FERTILITY_MINIMUM_CYCLES } from "../models/stats";
import type {
  DayLogChangeSet,
  DayLogUpdateReader,
  LocalAppStorage,
} from "../storage/local/storage-contract";
import { resetDismissedCalendarPredictionNotice } from "./calendar-notice-service";
import {
  buildCycleHistorySummary,
  inferUserLutealPhase,
  collectCycleStartDates,
  isSpottingRecord,
  repointStoredCycleStart,
  resolveLatestCycleStartAnchorBeforeOrOn,
  savedRowWithdrawsStoredCycleStart,
  type PregnancySpan,
} from "./cycle-history-service";
import { buildPregnancySpans } from "./cycle-history-records";
import { calcOvulationDay, resolveLutealPhase } from "./cycle-prediction-policy";
import { sanitizeDayLogRecord } from "./day-log-policy";
import { appendAutoFilledPeriodDays } from "./period-auto-fill-service";
import {
  addDays,
  atLocalDay,
  diffCalendarDays,
  diffLocalDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";

const MIN_DAY_LOG_DATE = "0001-01-01";
const MAX_DAY_LOG_DATE = "9999-12-31";
// Also the last day a period day or a pregnancy test can be entered ahead.
const MANUAL_CYCLE_START_FUTURE_DAYS = 2;
const MANUAL_CYCLE_START_SUGGESTION_GAP_DAYS = 15;

export type ManualCycleStartPrompt = { acceptLabel: string; message: string } & (
  | { kind: "replace_existing"; replaces: readonly ReplacedCycleStart[] }
  | { kind: "short_gap" }
);

export type ManualCycleStartViewData = {
  buttonLabel: string;
  isActive: boolean;
  isBlocked: boolean;
  prompts: ManualCycleStartPrompt[];
  notices: {
    future?: string;
    implantation?: string;
    spotting?: string;
    suggestion?: string;
  };
};

// A marked start that a mark on the target day takes the place of.
export type ReplacedCycleStart = Pick<DayLogRecord, "date" | "isUncertain">;

type ManualCycleStartPolicy = {
  // Where the short-gap count is measured from: the previous cycle start, or
  // a pregnancy end that came after it.
  gapSource: "cycle" | "pregnancy_end";
  implantationGapDays: number;
  markUncertainRequired: boolean;
  potentialImplantation: boolean;
  previousDateLabel: string;
  previousStartValue: string | null;
  replaces: ReplacedCycleStart[];
  shortGapDays: number;
  targetDateLabel: string;
};

type ManualCycleStartResult =
  | { ok: true; record: DayLogRecord }
  // "needsAnswer": the stored days ask a question the given answer does not
  // cover, so nothing was written.
  | { errorMessage: string; needsAnswer?: true; ok: false };

export function buildManualCycleStartViewData(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  record: DayLogRecord,
  now: Date,
  locale = "en",
  options: {
    // Either medical-safety suppression signal (SECURITY.md): an ACTIVE
    // pregnancy record or the day-log pregnancy pause, as the screen loader
    // resolved them from the shared cycle history.
    predictionsSuppressed?: boolean;
    pregnancyEndDates?: readonly string[];
    pregnancySpans?: readonly PregnancySpan[];
    // Today's journal card can hold yesterday; its action then says so.
    namesYesterday?: boolean;
  } = {},
): ManualCycleStartViewData | null {
  const dashboardCopy = getDashboardCopy(locale);
  const buttonLabel =
    options.namesYesterday === true &&
    record.date === formatLocalDate(addDays(atLocalDay(now), -1))
      ? dashboardCopy.manualCycleStartYesterday
      : dashboardCopy.manualCycleStart;

  if (!isAllowedManualCycleStartDate(record.date, now)) {
    return null;
  }

  // Spotting never opens a cycle (resolveClusterBoundary): a mark on it would
  // change nothing visible, so the action is shown blocked with the reason.
  if (isSpottingRecord(record)) {
    return {
      buttonLabel,
      isActive: record.cycleStart,
      isBlocked: true,
      prompts: [],
      notices: { spotting: dashboardCopy.spottingCycleStartNotice },
    };
  }

  const mergedRecords = mergeDraftRecord(records, record);
  const policy = resolveManualCycleStartPolicy(
    profile,
    mergedRecords,
    record.date,
    now,
    locale,
    options.pregnancyEndDates ?? [],
    options.pregnancySpans ?? [],
  );
  if (wouldReplaceStoredStartAhead(profile, policy, record.date, now)) {
    return {
      buttonLabel,
      isActive: record.cycleStart,
      isBlocked: true,
      prompts: [],
      notices: { future: dashboardCopy.cycleStartMarkOnTheDay },
    };
  }

  const prompts: ManualCycleStartPrompt[] = [];
  // The implantation notice is a prediction: it places the bleed against an
  // estimated ovulation, so it obeys the same suppression as every other
  // prediction surface, and unpredictable mode publishes no ovulation at all.
  const showsImplantationNotice =
    policy.potentialImplantation &&
    options.predictionsSuppressed !== true &&
    !profile.unpredictableCycle;

  if (policy.replaces.length > 0) {
    prompts.push({
      acceptLabel: dashboardCopy.cycleStartReplaceAccept,
      kind: "replace_existing",
      message: formatPromptMessage(
        policy.replaces.length > 1
          ? dashboardCopy.cycleStartReplaceAllMessage
          : dashboardCopy.cycleStartReplaceMessage,
        [
          policy.replaces
            .map(({ date, isUncertain }) => {
              const label = formatDisplayDate(date, locale);
              return isUncertain
                ? `${label} (${dashboardCopy.cycleStartUncertain})`
                : label;
            })
            .join("; "),
          policy.targetDateLabel,
        ],
      ),
      replaces: policy.replaces,
    });
  }

  if (policy.markUncertainRequired) {
    prompts.push({
      acceptLabel: dashboardCopy.cycleStartShortGapAccept,
      kind: "short_gap",
      message: formatPromptMessage(
        policy.gapSource === "pregnancy_end"
          ? dashboardCopy.cycleStartPregnancyEndGapMessage
          : dashboardCopy.cycleStartShortGapMessage,
        [String(policy.shortGapDays), policy.previousDateLabel],
      ),
    });
  }

  return {
    buttonLabel,
    isActive: record.cycleStart,
    isBlocked: false,
    prompts,
    notices: {
      ...(isFutureManualCycleStartDate(record.date, now)
        ? { future: dashboardCopy.futureCycleStartNotice }
        : {}),
      ...(showsImplantationNotice
        ? { implantation: dashboardCopy.implantationWarning }
        : {}),
      ...(shouldSuggestManualCycleStart(profile, mergedRecords, record, now)
        ? { suggestion: dashboardCopy.cycleStartSuggestion }
        : {}),
    },
  };
}

type ApplyManualCycleStartOptions = {
  markUncertain: boolean;
  pregnancyEndDates?: readonly string[];
  pregnancySpans?: readonly PregnancySpan[];
  // The starts the replace question named: the answer covers these and no others.
  replaces: readonly ReplacedCycleStart[];
};

export type ManualCycleStartSource = {
  profile: ProfileRecord;
  record: DayLogRecord;
  records: DayLogRecord[];
};

// Everything the mark is judged by, as stored now.
export async function readManualCycleStartSource(
  storage: Pick<DayLogUpdateReader, "listDayLogRecordsInRange" | "readProfileRecord">,
  date: DayLogRecord["date"],
): Promise<ManualCycleStartSource> {
  const [profile, records] = await Promise.all([
    storage.readProfileRecord(),
    storage.listDayLogRecordsInRange(MIN_DAY_LOG_DATE, MAX_DAY_LOG_DATE),
  ]);
  return {
    profile,
    record:
      records.find((current) => current.date === date) ?? createEmptyDayLogRecord(date),
    records,
  };
}

// Judges and writes the mark on the stored day and profile, read and written in
// one storage step: a screen's older copy of either never lands on a newer one.
export async function applyManualCycleStart(
  storage: LocalAppStorage,
  date: DayLogRecord["date"],
  now: Date,
  locale = "en",
  options: ApplyManualCycleStartOptions,
): Promise<ManualCycleStartResult> {
  const failed: ManualCycleStartResult = {
    ok: false,
    errorMessage: getDashboardCopy(locale).manualCycleStartFailed,
  };
  const outcome: { result: ManualCycleStartResult } = { result: failed };
  try {
    await storage.updateDayLogs(async (stored) => {
      const plan = planManualCycleStart(
        await readManualCycleStartSource(stored, date),
        now,
        locale,
        options,
      );
      outcome.result = plan.ok ? { ok: true, record: plan.record } : plan;
      return plan.ok ? plan.change : null;
    });
  } catch {
    return failed;
  }
  return outcome.result;
}

type ManualCycleStartPlan =
  | { ok: true; change: DayLogChangeSet; record: DayLogRecord }
  | { ok: false; errorMessage: string; needsAnswer?: true };

function planManualCycleStart(
  { profile, record, records }: ManualCycleStartSource,
  now: Date,
  locale: string,
  options: ApplyManualCycleStartOptions,
): ManualCycleStartPlan {
  const dashboardCopy = getDashboardCopy(locale);

  if (!isAllowedManualCycleStartDate(record.date, now)) {
    return {
      ok: false,
      errorMessage: dashboardCopy.invalidCycleStartDate,
    };
  }

  // Without this refusal the mark would overwrite profile.lastPeriodStart with
  // a date the read side withdraws, dropping the previous stored start.
  if (isSpottingRecord(record)) {
    return {
      ok: false,
      errorMessage: dashboardCopy.spottingCycleStartNotice,
    };
  }

  const mergedRecords = mergeDraftRecord(records, record);
  const policy = resolveManualCycleStartPolicy(
    profile,
    mergedRecords,
    record.date,
    now,
    locale,
    options.pregnancyEndDates ?? [],
    options.pregnancySpans ?? [],
  );

  if (wouldReplaceStoredStartAhead(profile, policy, record.date, now)) {
    return { ok: false, errorMessage: dashboardCopy.cycleStartMarkOnTheDay };
  }

  if (!isSameReplacedList(policy.replaces, options.replaces)) {
    return {
      ok: false,
      errorMessage: dashboardCopy.cycleStartReplaceRequired,
      needsAnswer: true,
    };
  }

  if (policy.markUncertainRequired && !options.markUncertain) {
    return {
      ok: false,
      errorMessage: dashboardCopy.cycleStartConfirmationRequired,
      needsAnswer: true,
    };
  }

  const nextSelectedRecord = sanitizeDayLogRecord({
    ...record,
    cycleStart: true,
    date: record.date,
    isPeriod: true,
    isUncertain: options.markUncertain && policy.markUncertainRequired,
  });

  const [clusterStart, clusterEnd] = resolvePeriodClusterBounds(
    mergeDraftRecord(records, nextSelectedRecord),
    record.date,
  );

  const recordsToWrite = new Map<string, DayLogRecord>();
  recordsToWrite.set(nextSelectedRecord.date, nextSelectedRecord);

  if (profile.autoPeriodFill && !nextSelectedRecord.isUncertain) {
    appendAutoFilledPeriodDays(recordsToWrite, records, nextSelectedRecord, profile, now);
  }

  const replacedDates = new Set<string>(policy.replaces.map(({ date }) => date));
  for (const currentRecord of records) {
    if (replacedDates.has(currentRecord.date)) {
      recordsToWrite.set(
        currentRecord.date,
        sanitizeDayLogRecord({ ...currentRecord, cycleStart: false, isUncertain: false }),
      );
    }
  }

  return {
    ok: true,
    change: {
      writes: [...recordsToWrite.values()],
      deletes: [],
      profile: resetDismissedCalendarPredictionNotice(profile, {
        ...profile,
        lastPeriodStart: resolveStoredStartAfterManualMark(
          profile,
          records,
          recordsToWrite,
          nextSelectedRecord,
          [clusterStart, clusterEnd],
          now,
        ),
      }),
    },
    record: nextSelectedRecord,
  };
}

// A confirmed mark becomes profile.lastPeriodStart, unless that would lose the
// period the stored start opens. An uncertain mark is not mirrored: the stored
// start stays, unless it sits inside the marked cluster, where it is repointed
// to the boundary the rows still give.
function resolveStoredStartAfterManualMark(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  recordsToWrite: ReadonlyMap<string, DayLogRecord>,
  markedRecord: DayLogRecord,
  [clusterStart, clusterEnd]: readonly [string, string],
  now: Date,
): ProfileRecord["lastPeriodStart"] {
  const storedStart = profile.lastPeriodStart;
  const mergedRecords = [
    ...records.filter((current) => !recordsToWrite.has(current.date)),
    ...recordsToWrite.values(),
  ];
  if (!markedRecord.isUncertain) {
    return storedStart &&
      storedStartOpensAnotherPeriod(profile, storedStart, mergedRecords, markedRecord.date, now)
      ? storedStart
      : markedRecord.date;
  }
  if (!storedStart || storedStart < clusterStart || storedStart > clusterEnd) {
    return storedStart;
  }
  return repointStoredCycleStart(profile, mergedRecords, formatLocalDate(now));
}

// Whether the stored start has to stay beside the mark: it opens a period of its
// own that is later than the marked one, or an earlier one that no logged day
// opens (a start given at setup has no day), so nothing else would keep it.
function storedStartOpensAnotherPeriod(
  profile: ProfileRecord,
  storedStart: string,
  records: DayLogRecord[],
  markedDate: string,
  now: Date,
): boolean {
  const storedRow = records.find((record) => record.date === storedStart);
  if (storedRow && savedRowWithdrawsStoredCycleStart(storedRow, null)) {
    return false;
  }
  const horizon = [formatLocalDate(now), storedStart, markedDate].reduce((latest, date) =>
    date > latest ? date : latest,
  );
  const starts = collectCycleStartDates(profile, records, horizon);
  if (!starts.includes(storedStart)) {
    return false;
  }
  if (storedStart > markedDate) {
    return true;
  }
  return (
    starts.includes(markedDate) &&
    !collectCycleStartDates({ ...profile, lastPeriodStart: null }, records, horizon).includes(
      storedStart,
    )
  );
}

function resolveManualCycleStartPolicy(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  date: string,
  now: Date,
  locale: string,
  pregnancyEndDates: readonly string[],
  pregnancySpans: readonly PregnancySpan[],
): ManualCycleStartPolicy {
  const targetDate = parseLocalDate(date);
  if (!targetDate) {
    return {
      gapSource: "cycle",
      implantationGapDays: 0,
      markUncertainRequired: false,
      potentialImplantation: false,
      previousDateLabel: "",
      previousStartValue: null,
      replaces: [],
      shortGapDays: 0,
      targetDateLabel: date,
    };
  }

  const previousAnchorValue = resolveLatestCycleStartAnchorBeforeOrOn(
    profile,
    [...records],
    formatLocalDate(addDays(targetDate, -1)),
  );
  // A pregnancy that ended after the previous cycle start replaces it as the
  // gap reference: bleeding soon after a birth or loss is rarely a new cycle,
  // and a gap counted from a pre-pregnancy start says nothing.
  const pregnancyEndValue = resolveLatestPregnancyEndOnOrBefore(pregnancyEndDates, date);
  const measuresFromPregnancyEnd =
    pregnancyEndValue !== null &&
    (previousAnchorValue === null || pregnancyEndValue > previousAnchorValue);
  const gapReferenceValue = measuresFromPregnancyEnd ? pregnancyEndValue : previousAnchorValue;
  const shortGapDays = gapReferenceValue
    ? diffCalendarDays(parseLocalDate(gapReferenceValue), targetDate)
    : 0;
  // The implantation window sits against the previous start's ovulation,
  // which a later pregnancy end makes irrelevant.
  const [implantationGapDays, potentialImplantation] = measuresFromPregnancyEnd
    ? [0, false]
    : resolvePotentialImplantationGapDays(
        profile,
        records,
        targetDate,
        previousAnchorValue,
        pregnancySpans,
      );

  return {
    gapSource: measuresFromPregnancyEnd ? "pregnancy_end" : "cycle",
    implantationGapDays,
    // A mark on the pregnancy-end day itself (gap 0) still counts as short;
    // a previous cycle start is always at least a day back.
    markUncertainRequired:
      gapReferenceValue !== null &&
      shortGapDays >= (measuresFromPregnancyEnd ? 0 : 1) &&
      shortGapDays < MANUAL_CYCLE_START_SUGGESTION_GAP_DAYS,
    potentialImplantation,
    previousDateLabel: gapReferenceValue
      ? formatDisplayDate(gapReferenceValue, locale)
      : "",
    previousStartValue: previousAnchorValue,
    replaces: cycleStartsReplacedBy(records, date),
    shortGapDays,
    targetDateLabel: formatDisplayDate(date, locale),
  };
}

function resolveLatestPregnancyEndOnOrBefore(
  pregnancyEndDates: readonly string[],
  date: string,
): string | null {
  let latest: string | null = null;
  for (const endDate of pregnancyEndDates) {
    if (parseLocalDate(endDate) && endDate <= date && (latest === null || endDate > latest)) {
      latest = endDate;
    }
  }
  return latest;
}

// The dates the short-gap check measures from: every ended pregnancy's end,
// plus every postpartum record's birth date (it outlives a deleted pregnancy
// record). Read on the mark action only, so a screen load never touches the
// pregnancy tables. A failed read falls back to the cycle-start reference
// rather than blocking the mark. The same read yields the pregnancy spans the
// implantation estimate's cycle history drops intervals by.
export async function loadManualCycleStartPregnancyContext(
  storage: LocalAppStorage,
  now: Date,
): Promise<{ pregnancyEndDates: string[]; pregnancySpans: PregnancySpan[] }> {
  try {
    const [pregnancyRecords, postpartumRecords] = await Promise.all([
      storage.listPregnancyRecords(),
      storage.listPostpartumRecords(),
    ]);
    const endDates = pregnancyRecords.flatMap((pregnancy) =>
      pregnancy.status === "ended" && pregnancy.endedAt ? [pregnancy.endedAt] : [],
    );
    return {
      pregnancyEndDates: [
        ...endDates,
        ...postpartumRecords.map((postpartum) => postpartum.startedAt),
      ],
      pregnancySpans: buildPregnancySpans(pregnancyRecords, postpartumRecords, now),
    };
  } catch {
    return { pregnancyEndDates: [], pregnancySpans: [] };
  }
}

function resolvePotentialImplantationGapDays(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  targetDate: Date,
  previousStartValue: string | null,
  pregnancySpans: readonly PregnancySpan[],
): [number, boolean] {
  if (!previousStartValue) {
    return [0, false];
  }

  const previousStart = parseLocalDate(previousStartValue);
  if (!previousStart) {
    return [0, false];
  }

  const filteredRecords = records.filter((record) => record.date < formatLocalDate(targetDate));
  const history = buildCycleHistorySummary(
    profile,
    [...filteredRecords],
    addDays(targetDate, -1),
    pregnancySpans,
  );
  const predictionCycleLength =
    history.medianCycleLength > 0
      ? history.medianCycleLength
      : history.averageCycleLength > 0
        ? Math.round(history.averageCycleLength)
        : profile.cycleLength;
  const lutealPhase = resolveLutealPhase(
    inferUserLutealPhase(
      profile,
      [...filteredRecords],
      formatLocalDate(addDays(targetDate, -1)),
    ) ?? 0,
  );
  // Route through the shared arithmetic rather than repeating it: calcOvulationDay
  // returns a ONE-BASED cycle day, so the date is the start plus day - 1. Adding
  // the day itself put this estimate a day later than every other surface reads
  // it, which moved the whole suggestion window with it.
  const { day: ovulationCycleDay } = calcOvulationDay(
    predictionCycleLength,
    lutealPhase,
  );
  // The notice places the bleed against an estimated ovulation, so it obeys the
  // fertility gate as it stood on the bled day (web cycle_start_policy: the
  // gate reads stats whose current cycle day is the target day): fewer than
  // FERTILITY_MINIMUM_CYCLES completed cycles before it leave the estimate
  // with nothing to stand on. (Web's stale-band signal also applies on the
  // target day; it can only coincide with this window under a luteal phase near
  // its 10-day floor, and is left to the dashboard and calendar gates.)
  if (history.completedCycleCount < FERTILITY_MINIMUM_CYCLES) {
    return [0, false];
  }
  if (ovulationCycleDay === null) {
    // The cycle is shorter than the model can place an ovulation in, so there
    // is no window to judge this bleed against. Stay silent rather than guess:
    // a hedged notice on an invented estimate is worse than none.
    return [0, false];
  }
  const ovulationDate = addDays(previousStart, ovulationCycleDay - 1);
  const gapDays = diffCalendarDays(ovulationDate, targetDate);

  return [gapDays, gapDays >= 6 && gapDays <= 12];
}

function shouldSuggestManualCycleStart(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  record: DayLogRecord,
  now: Date,
): boolean {
  if (!record.isPeriod || record.cycleStart || !isAllowedManualCycleStartDate(record.date, now)) {
    return false;
  }

  const targetDate = parseLocalDate(record.date);
  if (!targetDate) {
    return false;
  }

  const previousAnchorValue = resolveLatestCycleStartAnchorBeforeOrOn(
    profile,
    [...records],
    formatLocalDate(addDays(targetDate, -1)),
  );
  const previousAnchorDate = previousAnchorValue
    ? parseLocalDate(previousAnchorValue)
    : null;

  if (!previousAnchorDate) {
    return false;
  }

  return (
    diffCalendarDays(previousAnchorDate, targetDate) >=
    MANUAL_CYCLE_START_SUGGESTION_GAP_DAYS
  );
}

// Every other marked day of the target day's period, in date order: the starts a
// mark on the target day takes the place of. The replace question, the answer and
// the write all read this one list (ovumcy-web cycleStartsReplacedBy).
//
// It is empty unless one of them opens a cycle: a spotting or uncertain mark does
// not, so on its own it is nothing to replace, no question is asked and it stays.
function cycleStartsReplacedBy(
  records: readonly DayLogRecord[],
  targetDateValue: string,
): ReplacedCycleStart[] {
  const [clusterStart, clusterEnd] = resolvePeriodClusterBounds(records, targetDateValue);
  const marked = records.filter(
    (record) =>
      record.cycleStart &&
      record.date !== targetDateValue &&
      record.date >= clusterStart &&
      record.date <= clusterEnd,
  );
  if (!marked.some((record) => !record.isUncertain && !isSpottingRecord(record))) {
    return [];
  }
  return marked
    .map(({ date, isUncertain }) => ({ date, isUncertain }))
    .sort((left, right) => left.date.localeCompare(right.date));
}

// A mark on a day still to come may not take the stored start's place: until that
// day the running cycle would have no start (ovumcy-web MarkOnTheDay).
function wouldReplaceStoredStartAhead(
  profile: ProfileRecord,
  policy: ManualCycleStartPolicy,
  date: string,
  now: Date,
): boolean {
  return (
    isFutureManualCycleStartDate(date, now) &&
    policy.replaces.some((replaced) => replaced.date === profile.lastPeriodStart)
  );
}

function isSameReplacedList(
  stored: readonly ReplacedCycleStart[],
  agreed: readonly ReplacedCycleStart[],
): boolean {
  return (
    stored.length === agreed.length &&
    stored.every(
      (start, index) =>
        start.date === agreed[index]?.date &&
        start.isUncertain === agreed[index]?.isUncertain,
    )
  );
}

export function resolvePeriodClusterBounds(
  records: readonly DayLogRecord[],
  targetDateValue: string,
): [string, string] {
  const periodDates = new Set(
    records.filter((record) => record.isPeriod).map((record) => record.date),
  );
  periodDates.add(targetDateValue);
  const sortedDates = [...periodDates].sort((left, right) => left.localeCompare(right));

  let clusterStart = targetDateValue;
  let clusterEnd = targetDateValue;

  for (let index = 0; index < sortedDates.length; index += 1) {
    const currentDate = sortedDates[index];
    if (!currentDate) {
      continue;
    }

    const previousDate = index > 0 ? sortedDates[index - 1] : null;
    const nextDate = index + 1 < sortedDates.length ? sortedDates[index + 1] : null;

    if (currentDate !== targetDateValue) {
      continue;
    }

    clusterStart = currentDate;
    clusterEnd = currentDate;

    let pointer = previousDate;
    while (pointer && diffLocalDays(pointer, clusterStart) === 1) {
      clusterStart = pointer;
      const currentIndex = sortedDates.indexOf(pointer);
      pointer = currentIndex > 0 ? (sortedDates[currentIndex - 1] ?? null) : null;
    }

    pointer = nextDate;
    while (pointer && diffLocalDays(clusterEnd, pointer) === 1) {
      clusterEnd = pointer;
      const currentIndex = sortedDates.indexOf(pointer);
      pointer =
        currentIndex + 1 < sortedDates.length
          ? (sortedDates[currentIndex + 1] ?? null)
          : null;
    }
    break;
  }

  return [clusterStart, clusterEnd];
}

export function isAllowedManualCycleStartDate(dateValue: string, now: Date): boolean {
  const targetDate = parseLocalDate(dateValue);
  if (!targetDate) {
    return false;
  }

  const maxDate = addDays(atLocalDay(now), MANUAL_CYCLE_START_FUTURE_DAYS);
  return targetDate <= maxDate;
}

function isFutureManualCycleStartDate(dateValue: string, now: Date): boolean {
  const targetDate = parseLocalDate(dateValue);
  if (!targetDate) {
    return false;
  }

  return targetDate > atLocalDay(now);
}

function mergeDraftRecord(
  records: readonly DayLogRecord[],
  draftRecord: DayLogRecord,
): DayLogRecord[] {
  const merged = new Map(records.map((record) => [record.date, record]));
  merged.set(draftRecord.date, draftRecord);
  return [...merged.values()].sort((left, right) => left.date.localeCompare(right.date));
}

function formatPromptMessage(template: string, values: (string | number)[]): string {
  let formatted = template;

  for (const value of values) {
    formatted = formatted.replace("%s", String(value));
  }

  return formatted;
}

function formatDisplayDate(dateValue: string, locale: string): string {
  const parsed = parseLocalDate(dateValue);
  if (!parsed) {
    return dateValue;
  }

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}


