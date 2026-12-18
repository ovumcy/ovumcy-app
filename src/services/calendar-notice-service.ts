import { getCalendarCopy } from "../i18n/calendar-copy";
import { getDashboardCopy } from "../i18n/dashboard-copy";
import type {
  CalendarPredictionNoticeKey,
  DismissibleCalendarPredictionNoticeKey,
  ProfileRecord,
  SessionCalendarPredictionNoticeKey,
} from "../models/profile";
import type { LocalAppStorage } from "../storage/local/storage-contract";

// Discriminated on dismissalScope: dismissing a "persistent" notice writes its
// key into profile.dismissedCalendarPredictionNoticeKey and it never returns;
// the pregnancy-paused notice is "session" -- its dismissal is held in screen
// state only, so it reappears on the next screen mount and for any future
// pregnancy that suppresses predictions again.
export type CalendarPredictionNoticeViewData =
  | {
      dismissalScope: "persistent";
      dismissLabel: string;
      key: DismissibleCalendarPredictionNoticeKey;
      message: string;
    }
  | {
      dismissalScope: "session";
      dismissLabel: string;
      key: SessionCalendarPredictionNoticeKey;
      message: string;
    };

export function resolveCalendarPredictionNoticeKey(
  profile: Pick<ProfileRecord, "irregularCycle" | "unpredictableCycle">,
  options: {
    pregnancyActive?: boolean;
    testPaused?: boolean;
    awaitingCycleStart?: boolean;
    postpartumAwaitingCycle?: boolean;
  } = {},
): CalendarPredictionNoticeKey | null {
  // An active pregnancy outranks both mode notices: while it suppresses the
  // calendar's prediction cells, the irregular-mode copy ("Ovumcy still shows
  // predictions here") would be plainly false.
  if (options.pregnancyActive) {
    return "calendar_pregnancy_paused_prediction_notice_v1";
  }

  // The day-log pause (positive test, no record) empties the prediction cells
  // too; without its own notice the irregular-mode copy would claim
  // predictions are still shown.
  if (options.testPaused) {
    return "calendar_test_paused_prediction_notice_v1";
  }

  // After a birth with no cycle start logged since, the calendar paints no
  // prediction; the notice names the first period as the expected next event.
  if (options.postpartumAwaitingCycle) {
    return "calendar_postpartum_awaiting_cycle_notice_v1";
  }

  if (profile.unpredictableCycle) {
    return "calendar_unpredictable_prediction_notice_v1";
  }

  // No cycle start yet (onboarding date skipped): nothing is predicted, so
  // the irregular-mode copy would be false here too.
  if (options.awaitingCycleStart) {
    return "calendar_awaiting_cycle_start_notice_v1";
  }

  if (profile.irregularCycle) {
    return "calendar_irregular_prediction_notice_v1";
  }

  return null;
}

export function buildCalendarPredictionNotice(
  profile: Pick<
    ProfileRecord,
    | "dismissedCalendarPredictionNoticeKey"
    | "irregularCycle"
    | "unpredictableCycle"
  >,
  locale: string,
  options: {
    pregnancyActive?: boolean;
    testPaused?: boolean;
    awaitingCycleStart?: boolean;
    postpartumAwaitingCycle?: boolean;
  } = {},
): CalendarPredictionNoticeViewData | null {
  const key = resolveCalendarPredictionNoticeKey(profile, options);
  if (!key) {
    return null;
  }

  if (
    key === "calendar_pregnancy_paused_prediction_notice_v1" ||
    key === "calendar_test_paused_prediction_notice_v1" ||
    key === "calendar_postpartum_awaiting_cycle_notice_v1" ||
    key === "calendar_awaiting_cycle_start_notice_v1"
  ) {
    const copy = getCalendarCopy(locale);
    return {
      dismissalScope: "session",
      dismissLabel: copy.dismissNotice,
      key,
      message:
        key === "calendar_awaiting_cycle_start_notice_v1"
          ? copy.predictionAwaitingCycleStart
          : key === "calendar_postpartum_awaiting_cycle_notice_v1"
            ? getDashboardCopy(locale).cycleHeroPostpartum
            : key === "calendar_test_paused_prediction_notice_v1"
              ? getDashboardCopy(locale).pregnancyPausedHint
              : copy.predictionPregnancyPaused,
    };
  }

  if (profile.dismissedCalendarPredictionNoticeKey === key) {
    return null;
  }

  const copy = getCalendarCopy(locale);
  return {
    dismissalScope: "persistent",
    dismissLabel: copy.dismissNotice,
    key,
    message:
      key === "calendar_unpredictable_prediction_notice_v1"
        ? copy.predictionModeUnpredictable
        : copy.predictionModeIrregular,
  };
}

export async function dismissCalendarPredictionNotice(
  storage: LocalAppStorage,
  profile: ProfileRecord,
  key: DismissibleCalendarPredictionNoticeKey,
): Promise<ProfileRecord> {
  if (profile.dismissedCalendarPredictionNoticeKey === key) {
    return profile;
  }

  // The screen's copy can predate an app-lock change made in Settings.
  const stored = await storage.readProfileRecord();
  const nextProfile: ProfileRecord = {
    ...profile,
    appLockEnabled: stored.appLockEnabled === true,
    dismissedCalendarPredictionNoticeKey: key,
  };
  await storage.writeProfileRecord(nextProfile);
  return nextProfile;
}

export function resetDismissedCalendarPredictionNotice(
  previousProfile: Pick<
    ProfileRecord,
    | "dismissedCalendarPredictionNoticeKey"
    | "irregularCycle"
    | "unpredictableCycle"
  >,
  nextProfile: ProfileRecord,
): ProfileRecord {
  const previousKey = resolveCalendarPredictionNoticeKey(previousProfile);
  const nextKey = resolveCalendarPredictionNoticeKey(nextProfile);

  if (previousKey === nextKey) {
    return nextProfile;
  }

  return {
    ...nextProfile,
    dismissedCalendarPredictionNoticeKey: null,
  };
}
