import type { LocalReminderKind, LocalReminderPlan } from "./local-reminder-plan-service";

export type LocalReminderSchedulerSyncResult =
  | "scheduled"
  | "permission_denied"
  | "unavailable";

export type LocalReminderScheduler = {
  sync(plans: readonly LocalReminderPlan[]): Promise<LocalReminderSchedulerSyncResult>;
  // The kinds the OS still holds and has not shown. Left out by a platform that
  // schedules nothing.
  listWaitingKinds?(): Promise<ReadonlySet<LocalReminderKind>>;
};

