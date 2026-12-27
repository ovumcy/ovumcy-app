import { resolveEffectiveLanguage } from "../i18n/runtime";
import type { ProfileRecord } from "../models/profile";
import {
  type LocalAppStorage,
  REMINDER_MARK_KINDS,
  type ReminderMarks,
} from "../storage/local/storage-contract";
import { normalizeCycleDayReminders } from "./cycle-day-reminder-policy";
import { listCycleHistoryRecords, loadPregnancySpans } from "./cycle-history-records";
import { readLatestBirthDate } from "./cycle-postpartum-gate";
import {
  buildLocalReminderPlans,
  type LocalReminderPlan,
} from "./local-reminder-plan-service";
import type {
  LocalReminderScheduler,
  LocalReminderSchedulerSyncResult,
} from "./local-reminder-scheduler-contract";

// "disabled" means there is nothing to schedule on this device — every
// reminder toggle is off, or the enabled kinds produced no plans (pregnancy
// pause, no upcoming dates). It is NOT a premium state: the local device
// channel is a Free-tier feature and never consults the billing snapshot.
// "failed" means the plan inputs could not be read and the device schedule
// was cleared rather than left armed.
export type LocalReminderSyncResult =
  | LocalReminderSchedulerSyncResult
  | "disabled"
  | "failed";

// Reminders are local-first and account-free: plans derive purely from
// on-device profile + day-log data and go straight to the platform scheduler.
// Delivery happens on this device only — there is no server-side reminder
// channel, so this path reads no session, no billing snapshot, and no
// secret store at all (web parity — reminders ship in ovumcy-web's free
// owner flow).
//
// `now` is optional so a screen left open past midnight never plans from the
// day it was mounted: without an injected instant the clock is read here, at
// plan time. The plan service itself still takes "now" as a parameter.
export async function syncLocalReminderSchedule(
  storage: LocalAppStorage,
  scheduler: LocalReminderScheduler,
  profile: ProfileRecord,
  options: {
    locale?: string | undefined;
    now?: Date | undefined;
  },
): Promise<LocalReminderSyncResult> {
  return enqueueRebuild(() => syncSchedule(storage, scheduler, profile, options));
}

// One rebuild at a time, in call order: each reads the reminder marks, replaces
// the OS schedule and writes the marks back, and an overlapping one would leave
// a mark for a reminder the other had cancelled.
let rebuildQueue: Promise<unknown> = Promise.resolve();

function enqueueRebuild<T>(task: () => Promise<T>): Promise<T> {
  const run = rebuildQueue.then(task);
  rebuildQueue = run.catch(() => undefined);
  return run;
}

async function syncSchedule(
  storage: LocalAppStorage,
  scheduler: LocalReminderScheduler,
  profile: ProfileRecord,
  options: {
    locale?: string | undefined;
    now?: Date | undefined;
  },
): Promise<LocalReminderSyncResult> {
  const { locale = "en", now = new Date() } = options;
  const localDataEpoch = storage.readLocalDataEpoch();
  const applyPlans = (plans: readonly LocalReminderPlan[]) =>
    applyPlansOnce(storage, scheduler, plans, now, localDataEpoch);
  const hasAnyReminderEnabled =
    profile.dailyLogReminderEnabled === true ||
    profile.upcomingPeriodReminderEnabled === true ||
    profile.fertileWindowReminderEnabled === true ||
    profile.kickCountReminderEnabled === true ||
    hasCycleDayReminderRules(profile);

  // Every toggle off: clear the device schedule without touching day-log or
  // pregnancy storage at all.
  if (!hasAnyReminderEnabled) {
    await applyPlans([]);
    return "disabled";
  }

  let plans: LocalReminderPlan[];
  try {
    plans = await loadLocalReminderPlans(storage, profile, now, locale);
  } catch {
    // Fail closed: the armed schedule was planned from data this read can no
    // longer confirm (a pregnancy started since would make its period and
    // fertile reminders wrong), so it is cleared until the next rebuild.
    await applyPlans([]).catch(() => undefined);
    return "failed";
  }
  const result = await applyPlans(plans);
  return plans.length === 0 ? "disabled" : result;
}

// Rebuild from what is stored now, for a path that changed a plan input
// (profile, day logs, pregnancy record) without holding the profile it wrote:
// kick-count toggle, pregnancy start/end/re-date/delete, local-data delete,
// JSON import, app launch. Best effort: the caller's own write has already
// succeeded, so a failed rebuild resolves to "failed" instead of surfacing as
// that action's error; the next rebuild (at the latest the next launch)
// replaces the schedule. The copy language is the stored profile's effective
// interface language, the same value the app resolves at launch.
export async function rebuildLocalReminderScheduleFromStorage(
  storage: LocalAppStorage,
  scheduler: LocalReminderScheduler,
  options: {
    now?: Date | undefined;
  } = {},
): Promise<LocalReminderSyncResult> {
  try {
    return await enqueueRebuild(async () => {
      const profile = await storage.readProfileRecord();
      return syncSchedule(storage, scheduler, profile, {
        locale: resolveEffectiveLanguage(profile.languageOverride),
        now: options.now,
      });
    });
  } catch {
    return "failed";
  }
}

// Rules are re-validated here, not trusted from the stored payload: a profile
// written by a sync snapshot or an older/foreign client may carry anything.
function hasCycleDayReminderRules(profile: ProfileRecord): boolean {
  return normalizeCycleDayReminders(profile.cycleDayReminders).length > 0;
}

async function loadLocalReminderPlans(
  storage: LocalAppStorage,
  profile: ProfileRecord,
  now: Date,
  locale: string,
) {
  const records = await listCycleHistoryRecords(storage, now);
  // Pregnancy state gates two things: the kick-count plan (an active record at
  // gaWeeks >= 28) and prediction suppression for the period/fertile-window
  // plans (an ACTIVE record suppresses them even when the day-log pause is
  // lifted or was never set), which also covers cycle-day rules. Reading it
  // only when one of those flags is on or a rule exists keeps a profile with
  // none of them free of the extra storage call.
  // Kind-level gating stays in buildLocalReminderPlans.
  const needsPregnancyState =
    profile.kickCountReminderEnabled === true ||
    profile.upcomingPeriodReminderEnabled === true ||
    profile.fertileWindowReminderEnabled === true ||
    hasCycleDayReminderRules(profile);
  const [activePregnancy, activePostpartum] = needsPregnancyState
    ? await Promise.all([
        storage.readActivePregnancy(),
        storage.readActivePostpartum(),
      ])
    : [null, null];
  // Only the plans gated above read cycle history, so the spans ride the same
  // flag.
  const pregnancyRead = needsPregnancyState
    ? await loadPregnancySpans(storage, records, now, "always", {
        activePregnancy,
        activePostpartum,
      })
    : null;
  const latestBirthDate = pregnancyRead
    ? await readLatestBirthDate(storage, pregnancyRead)
    : null;
  return buildLocalReminderPlans(
    profile,
    records,
    now,
    locale,
    undefined,
    activePregnancy,
    latestBirthDate,
    pregnancyRead?.spans ?? [],
  );
}

// A period or fertile-window reminder comes once per cycle. The mark names the
// last one planned; it was shown once its time has passed and the OS no longer
// holds it. A late plan for the same cycle is then a repeat. Any doubt (no mark,
// an unreadable one, another cycle) plans the reminder, and no mark failure
// keeps one from being planned.
async function applyPlansOnce(
  storage: LocalAppStorage,
  scheduler: LocalReminderScheduler,
  plans: readonly LocalReminderPlan[],
  now: Date,
  localDataEpoch: number,
): Promise<LocalReminderSchedulerSyncResult> {
  const marks = await storage.readReminderMarks().catch((): ReminderMarks | null => null);
  const passedKinds = REMINDER_MARK_KINDS.filter((kind) => {
    const mark = marks?.[kind];
    return mark !== undefined && Date.parse(mark.plannedAt) <= now.getTime();
  });
  // Android may show an alarm late, so a passed time alone is no proof. A
  // schedule that cannot be read is a doubt like any other.
  const waitingKinds =
    passedKinds.length > 0 && scheduler.listWaitingKinds
      ? await scheduler.listWaitingKinds().catch(() => new Set(REMINDER_MARK_KINDS))
      : new Set();
  const wasShown = (kind: (typeof REMINDER_MARK_KINDS)[number]) =>
    passedKinds.includes(kind) && !waitingKinds.has(kind);
  const forget = async (kinds: readonly (typeof REMINDER_MARK_KINDS)[number][]) => {
    for (const kind of kinds) {
      if (marks === null || marks[kind]) {
        await storage.writeReminderMark(kind, null, localDataEpoch).catch(() => undefined);
      }
    }
  };

  // A reminder not shown yet is about to be cancelled. Its mark goes first: if
  // the rebuild stops half way, or plans nothing, it must not pass for shown.
  await forget(REMINDER_MARK_KINDS.filter((kind) => !wasShown(kind)));

  const isRepeat = (plan: LocalReminderPlan) =>
    REMINDER_MARK_KINDS.some(
      (kind) =>
        plan.kind === kind &&
        "forecast" in plan &&
        plan.forecast?.isLate === true &&
        wasShown(kind) &&
        marks?.[kind]?.cycleStart === plan.forecast.cycleStart,
    );
  const result = await scheduler.sync(
    plans.map((plan) =>
      isRepeat(plan) ? { ...plan, alreadyShown: true as const } : plan,
    ),
  );
  if (result !== "scheduled") {
    // Nothing can be shown now, so what the marks say no longer holds.
    await forget(REMINDER_MARK_KINDS);
    return result;
  }
  for (const kind of REMINDER_MARK_KINDS) {
    const plan = plans.find((candidate) => candidate.kind === kind);
    if (plan?.trigger.type === "once" && "forecast" in plan && plan.forecast && !isRepeat(plan)) {
      await storage
        .writeReminderMark(
          kind,
          {
            cycleStart: plan.forecast.cycleStart,
            plannedAt: plan.trigger.at.toISOString(),
          },
          localDataEpoch,
        )
        .catch(() => undefined);
    }
  }
  return result;
}
