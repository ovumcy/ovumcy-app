import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { buildCalendarViewData } from "./calendar-view-service";
import {
  buildCurrentCycleProjection,
  buildCycleHistorySummary,
} from "./cycle-history-service";
import { resolveDaySaveMessageKey } from "./dashboard-view-service";
import { buildLocalReminderPlans } from "./local-reminder-plan-service";

// Web irregularFertilityWindow + ovulationTimingUndetermined. Completed cycles
// of 26, 32 and 28 days (median 28, luteal 14); the running cycle opened
// 2026-03-20. The widened window runs from ovulation(26) - 5 = 03-26 (day 7)
// to ovulation(32) = 04-06 (day 18); the estimate stays 04-02 (day 14).
const RECORDS: DayLogRecord[] = [
  ...periodRun("2025-12-24", 5),
  ...periodRun("2026-01-19", 5),
  ...periodRun("2026-02-20", 5),
  ...periodRun("2026-03-20", 5),
];
const IRREGULAR = profileOf({ irregularCycle: true });
const REGULAR = profileOf();

function profileOf(overrides: Partial<ProfileRecord> = {}): ProfileRecord {
  return {
    ...createDefaultProfileRecord(),
    cycleLength: 28,
    periodLength: 5,
    fertileWindowReminderEnabled: true,
    reminderTime: "20:00",
    ...overrides,
  };
}

function periodRun(start: string, days: number): DayLogRecord[] {
  return Array.from({ length: days }, (_, offset) => {
    const date = new Date(`${start}T00:00:00`);
    date.setDate(date.getDate() + offset);
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return {
      ...createEmptyDayLogRecord(value),
      isPeriod: true,
      cycleStart: offset === 0,
      flow: "medium" as const,
    };
  });
}

function at(month: number, day: number): Date {
  return new Date(2026, month - 1, day, 10, 0, 0, 0);
}

function project(profile: ProfileRecord, now: Date) {
  const history = buildCycleHistorySummary(profile, RECORDS, now);
  return buildCurrentCycleProjection(profile, history, RECORDS, now);
}

describe("irregular range mode fertile window", () => {
  it("carries the recent shortest and longest cycle on the projection", () => {
    expect(project(IRREGULAR, at(3, 25)).irregularFertilityRange).toEqual({
      maxCycleLength: 32,
      minCycleLength: 26,
    });
    expect(project(REGULAR, at(3, 25)).irregularFertilityRange ?? null).toBeNull();
  });

  it("names no phase past the estimate inside the widened window", () => {
    expect(project(IRREGULAR, at(3, 27)).currentPhase).toBe("fertile");
    expect(project(REGULAR, at(3, 27)).currentPhase).toBe("follicular");
    expect(project(IRREGULAR, at(4, 2)).currentPhase).toBe("ovulation");
    expect(project(IRREGULAR, at(4, 3)).currentPhase).toBe("unknown");
    expect(project(IRREGULAR, at(4, 6)).currentPhase).toBe("unknown");
    expect(project(REGULAR, at(4, 4)).currentPhase).toBe("luteal");
    expect(project(IRREGULAR, at(4, 7)).currentPhase).toBe("luteal");
  });

  it("names no phase when the widened window ends past 9999-12-31", () => {
    // Cycles of 26, 37 and 28 days: ovulation(37) of the 9999-12-10 cycle is 10000-01-01.
    const records = [
      ...periodRun("9999-09-10", 5),
      ...periodRun("9999-10-06", 5),
      ...periodRun("9999-11-12", 5),
      ...periodRun("9999-12-10", 5),
    ];
    const phaseOf = (profile: ProfileRecord, now: Date) =>
      buildCurrentCycleProjection(
        profile,
        buildCycleHistorySummary(profile, records, now),
        records,
        now,
      ).currentPhase;

    expect(phaseOf(IRREGULAR, new Date(9999, 11, 16, 10, 0, 0, 0))).toBe("unknown");
    expect(phaseOf(REGULAR, new Date(9999, 11, 16, 10, 0, 0, 0))).toBe("follicular");
    // A logged period day is still a fact.
    expect(phaseOf(IRREGULAR, new Date(9999, 11, 12, 10, 0, 0, 0))).toBe("menstrual");
  });

  it("shades the widened window on the calendar around the median ovulation day", () => {
    const stateKeys = (profile: ProfileRecord) => {
      const keys = new Map<string, string>();
      for (const month of [2, 3]) {
        const viewData = buildCalendarViewData(
          profile,
          RECORDS,
          at(3, 25),
          new Date(2026, month, 1),
          "2026-03-25",
        );
        for (const day of viewData.days) {
          keys.set(day.date, day.stateKey);
        }
      }
      return keys;
    };

    const irregular = stateKeys(IRREGULAR);
    expect(irregular.get("2026-03-25")).toBe("pre_fertile");
    expect(irregular.get("2026-03-26")).toBe("fertility_edge");
    expect(irregular.get("2026-03-31")).toBe("fertility_peak");
    expect(irregular.get("2026-04-02")).toBe("ovulation");
    expect(irregular.get("2026-04-03")).toBe("fertility_edge");
    expect(irregular.get("2026-04-06")).toBe("fertility_edge");
    expect(irregular.get("2026-04-07")).not.toMatch(/fertil|ovulation/);

    const regular = stateKeys(REGULAR);
    expect(regular.get("2026-03-26")).toBe("pre_fertile");
    expect(regular.get("2026-04-03")).not.toMatch(/fertil|ovulation/);
  });

  it("reads the day-save message and the fertile reminder against the widened window", () => {
    expect(resolveDaySaveMessageKey("2026-04-05", IRREGULAR, project(IRREGULAR, at(4, 5)))).toBe(
      "fertile",
    );
    expect(resolveDaySaveMessageKey("2026-04-05", REGULAR, project(REGULAR, at(4, 5)))).toBe(
      "neutral",
    );

    const fertileTrigger = (profile: ProfileRecord) => {
      const plan = buildLocalReminderPlans(profile, RECORDS, at(3, 21), "en").find(
        (candidate) => candidate.kind === "fertile_window",
      );
      if (!plan || plan.trigger.type !== "once") {
        throw new Error("expected a one-shot fertile-window plan");
      }
      return plan.trigger.at;
    };
    expect(fertileTrigger(IRREGULAR).getDate()).toBe(25);
    expect(fertileTrigger(REGULAR).getDate()).toBe(27);
  });
});
