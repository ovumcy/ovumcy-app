import type {
  OnboardingRecord,
  OnboardingStep,
  OnboardingStepTwoValues,
} from "../models/onboarding";
import {
  createDefaultProfileRecord,
  DEFAULT_WEEK_START_DAY,
  defaultWeekStartForLanguage,
  type ProfileRecord,
} from "../models/profile";
import { resolveEffectiveLanguage } from "../i18n/runtime";
import { resolvePredictionModeFlags } from "../models/profile";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type {
  DayLogUpdateReader,
  LocalAppStorage,
} from "../storage/local/storage-contract";
import { buildInitialBootstrapState } from "./app-bootstrap-service";
import {
  applyOnboardingRecordToProfile,
  createStepTwoDefaults,
  buildCycleGuidanceState,
  sanitizeStepTwoValues,
  validateStepOneStartDate,
  addDays,
  formatLocalDate,
  parseLocalDate,
} from "./onboarding-policy";
import { sanitizeDayLogRecord } from "./day-log-policy";

export type LoadedOnboardingState = {
  record: OnboardingRecord;
  step: OnboardingStep;
  selectedDate: string;
  stepTwoValues: OnboardingStepTwoValues;
};

export type LoadOnboardingScreenResult =
  | {
      kind: "completed";
    }
  | {
      kind: "ready";
      profile: ProfileRecord;
      state: LoadedOnboardingState;
    };

function buildLoadedOnboardingState(
  record: OnboardingRecord,
  step: OnboardingStep,
): LoadedOnboardingState {

  return {
    record,
    step,
    selectedDate: record.lastPeriodStart ?? "",
    stepTwoValues: createStepTwoDefaults(record),
  };
}

export function createFreshOnboardingScreenState(): {
  profile: ProfileRecord;
  state: LoadedOnboardingState;
} {
  const profile = createDefaultProfileRecord();

  return {
    profile,
    state: buildLoadedOnboardingState({
      lastPeriodStart: profile.lastPeriodStart,
      cycleLength: profile.cycleLength,
      periodLength: profile.periodLength,
      autoPeriodFill: profile.autoPeriodFill,
      irregularCycle: profile.irregularCycle,
      unpredictableCycle: profile.unpredictableCycle,
      ageGroup: profile.ageGroup,
      usageGoal: profile.usageGoal,
    }, buildInitialBootstrapState().incompleteOnboardingStep ?? 1),
  };
}

type SaveStepOneErrorCode =
  | "date_required"
  | "invalid_last_period_start"
  | "last_period_range"
  | "generic";

type FinishOnboardingErrorCode =
  | "invalid_cycle_settings"
  | "generic";

export async function loadOnboardingScreenState(
  storage: LocalAppStorage,
): Promise<LoadOnboardingScreenResult> {
  const [bootstrapState, onboardingRecord, profile] = await Promise.all([
    storage.readBootstrapState(),
    storage.readOnboardingRecord(),
    storage.readProfileRecord(),
  ]);

  if (bootstrapState.hasCompletedOnboarding) {
    return { kind: "completed" };
  }

  return {
    kind: "ready",
    profile,
    state: buildLoadedOnboardingState(
      onboardingRecord,
      bootstrapState.incompleteOnboardingStep ?? 1,
    ),
  };
}

// Step 1 is optional (owner decision for both repos, APP-61 / WEB-544):
// skipping leaves lastPeriodStart null, and Today/calendar stay in their
// no-anchor state until a cycle start is logged.
export async function skipOnboardingStepOne(
  storage: LocalAppStorage,
  state: LoadedOnboardingState,
): Promise<
  | {
      ok: true;
      state: LoadedOnboardingState;
    }
  | {
      ok: false;
      errorCode: "generic";
    }
> {
  return advanceToStepTwo(storage, state, null);
}

export async function saveOnboardingStepOne(
  storage: LocalAppStorage,
  state: LoadedOnboardingState,
  now: Date,
): Promise<
  | {
      ok: true;
      state: LoadedOnboardingState;
    }
  | {
      ok: false;
      errorCode: SaveStepOneErrorCode;
    }
> {
  const errorCode = validateStepOneStartDate(state.selectedDate, now);
  if (errorCode) {
    return {
      ok: false,
      errorCode,
    };
  }

  return advanceToStepTwo(storage, state, state.selectedDate);
}

async function advanceToStepTwo(
  storage: LocalAppStorage,
  state: LoadedOnboardingState,
  lastPeriodStart: string | null,
): Promise<
  | {
      ok: true;
      state: LoadedOnboardingState;
    }
  | {
      ok: false;
      errorCode: "generic";
    }
> {
  const nextRecord: OnboardingRecord = {
    ...state.record,
    lastPeriodStart,
  };

  try {
    const bootstrapState = await storage.readBootstrapState();
    await Promise.all([
      storage.writeOnboardingRecord(nextRecord),
      storage.writeBootstrapState({
        ...bootstrapState,
        hasCompletedOnboarding: false,
        incompleteOnboardingStep: 2,
      }),
    ]);
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      record: nextRecord,
      selectedDate: lastPeriodStart ?? "",
      step: 2,
    },
  };
}

export async function finishOnboarding(
  storage: LocalAppStorage,
  state: LoadedOnboardingState,
  now: Date = new Date(),
): Promise<
  | {
      ok: true;
      state: LoadedOnboardingState;
    }
  | {
      ok: false;
      errorCode: FinishOnboardingErrorCode;
    }
> {
  const completedLastPeriodStart =
    state.selectedDate.trim().length > 0
      ? state.selectedDate.trim()
      : state.record.lastPeriodStart;

  const sanitizedValues = sanitizeStepTwoValues(state.stepTwoValues);
  if (
    buildCycleGuidanceState(
      sanitizedValues.cycleLength,
      sanitizedValues.periodLength,
    ).invalid
  ) {
    return {
      ok: false,
      errorCode: "invalid_cycle_settings",
    };
  }
  const predictionModeFlags = resolvePredictionModeFlags(
    sanitizedValues.predictionMode,
  );
  const completedRecord: OnboardingRecord = {
    ...state.record,
    lastPeriodStart: completedLastPeriodStart,
    cycleLength: sanitizedValues.cycleLength,
    periodLength: sanitizedValues.periodLength,
    autoPeriodFill: sanitizedValues.autoPeriodFill,
    ...predictionModeFlags,
    usageGoal: sanitizedValues.usageGoal,
  };

  try {
    await storage.updateDayLogs(async (stored) => {
      const currentProfile = await stored.readProfileRecord();
      const completedProfile = applyOnboardingRecordToProfile(
        currentProfile,
        completedRecord,
      );
      if (currentProfile.firstDayOfWeek === DEFAULT_WEEK_START_DAY) {
        completedProfile.firstDayOfWeek = defaultWeekStartForLanguage(
          resolveEffectiveLanguage(currentProfile.languageOverride),
        );
      }
      return {
        writes:
          completedRecord.autoPeriodFill && completedRecord.lastPeriodStart
            ? await seedOnboardingPeriodDays(
                stored,
                completedRecord.lastPeriodStart,
                completedRecord.periodLength,
                now,
              )
            : [],
        deletes: [],
        profile: completedProfile,
      };
    });
    // Last: a launch after a failure above resumes onboarding instead of
    // opening the app on a profile without its days.
    await storage.writeBootstrapState({
      ...buildInitialBootstrapState(),
      hasCompletedOnboarding: true,
      incompleteOnboardingStep: null,
    });
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      record: completedRecord,
      selectedDate: completedLastPeriodStart ?? "",
      stepTwoValues: sanitizedValues,
    },
  };
}

/**
 * The period day-log records to write for the onboarding window.
 *
 * Mirrors web's CompleteOnboarding upsert semantics: existing records are merged
 * (isPeriod=true, flow preserved as "none") rather than skipped.
 *
 * Deliberate deviation from web: days after today are NOT seeded. Web seeds the
 * full periodLength window unconditionally, but the app invariant ("future period
 * days remain predictions") takes priority.
 *
 * cycleStart is NOT set on any seeded day, the anchor included; a day that
 * already carries a start mark keeps it.
 */
async function seedOnboardingPeriodDays(
  stored: DayLogUpdateReader,
  lastPeriodStart: string,
  periodLength: number,
  now: Date,
): Promise<DayLogRecord[]> {
  const anchor = parseLocalDate(lastPeriodStart);
  if (!anchor) {
    return [];
  }

  const today = formatLocalDate(now);
  const anchorDate = formatLocalDate(anchor);
  const existingByDate = new Map(
    (
      await stored.listDayLogRecordsInRange(
        formatLocalDate(anchor),
        formatLocalDate(addDays(anchor, periodLength - 1)),
      )
    ).map((record) => [record.date, record]),
  );
  const seeded: DayLogRecord[] = [];

  for (let offset = 0; offset < periodLength; offset += 1) {
    const date = formatLocalDate(addDays(anchor, offset));
    if (date > today) {
      // App invariant: future period days remain predictions, not observations.
      break;
    }

    const { autoFilledFrom, ...existing } =
      existingByDate.get(date) ?? createEmptyDayLogRecord(date);
    // The anchor is the person's own answer; the days after it are filled.
    const filledFrom = existing.isPeriod ? autoFilledFrom : anchorDate;
    seeded.push(
      sanitizeDayLogRecord({
        ...existing,
        isPeriod: true,
        ...(offset > 0 && filledFrom !== undefined ? { autoFilledFrom: filledFrom } : {}),
      }),
    );
  }
  return seeded;
}

export async function persistIncompleteOnboardingStep(
  storage: LocalAppStorage,
  step: OnboardingStep,
): Promise<
  | {
      ok: true;
    }
  | {
      ok: false;
    }
> {
  try {
    const bootstrapState = await storage.readBootstrapState();
    await storage.writeBootstrapState({
      ...bootstrapState,
      hasCompletedOnboarding: false,
      incompleteOnboardingStep: step,
    });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export function patchOnboardingStepTwoValues(
  state: LoadedOnboardingState,
  patch: Partial<OnboardingStepTwoValues>,
): LoadedOnboardingState {
  return {
    ...state,
    stepTwoValues: sanitizeStepTwoValues({
      ...state.stepTwoValues,
      ...patch,
    }),
  };
}
