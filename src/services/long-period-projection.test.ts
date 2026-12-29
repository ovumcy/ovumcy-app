import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { completedCycleHistory } from "./__fixtures__/completed-cycles";
import { buildCalendarViewData } from "./calendar-view-service";
import {
  buildCurrentCycleProjection,
  buildCycleHistorySummary,
} from "./cycle-history-service";
import { buildDashboardCycleRibbon } from "./dashboard-cycle-ribbon-service";
import { buildDashboardViewData } from "./dashboard-view-service";
import { addDays, formatLocalDate } from "./profile-settings-policy";
import { buildPhaseCycleBuckets } from "./stats-insights-service";

// Web cycles_long_period_test.go. The running cycle opens on 2026-03-02 from the
// stored start alone, so only the completed cycles' logged days make the average.
const CURRENT_START = "2026-03-02";

function dayOfCycle(day: number): Date {
  return new Date(2026, 2, 1 + day, 10);
}

function dateOfCycleDay(day: number): string {
  return formatLocalDate(addDays(new Date(2026, 2, 2), day - 1));
}

function setup(
  periodDays: number,
  cycleLength: number,
  day: number,
  options: { completed?: number; logged?: number[]; profile?: Partial<ProfileRecord> } = {},
) {
  const profile: ProfileRecord = {
    ...createDefaultProfileRecord(),
    cycleLength,
    periodLength: 5,
    lastPeriodStart: CURRENT_START,
    ...options.profile,
  };
  const records: DayLogRecord[] = [
    ...completedCycleHistory({
      currentStart: CURRENT_START,
      completed: options.completed ?? 3,
      cycleLength,
      periodLength: periodDays,
    }),
    ...(options.logged ?? []).map((loggedDay) => ({
      ...createEmptyDayLogRecord(dateOfCycleDay(loggedDay)),
      isPeriod: true,
      flow: "medium" as const,
    })),
  ];
  const now = dayOfCycle(day);
  const history = buildCycleHistorySummary(profile, records, now);
  const projection = buildCurrentCycleProjection(profile, history, records, now);
  const ribbon = buildDashboardCycleRibbon({
    profile,
    projection,
    history,
    records,
    today: new Date(2026, 2, 1 + day),
    locale: "en",
    suppressPredictions: false,
    postpartumAwaitingCycle: false,
  });
  return { history, now, profile, projection, records, ribbon };
}

function daysOfPhase(ribbon: ReturnType<typeof setup>["ribbon"], phase: string): number[] {
  return ribbon!.days.filter((day) => day.phase === phase).map((day) => day.day);
}

describe("a recorded period counts up to the settings limit", () => {
  it.each([
    [1, 1],
    [5, 5],
    [10, 10],
    [11, 11],
    [12, 12],
    [13, 13],
    [14, 14],
    [15, 14],
    [20, 14],
  ])("counts %i days in a row as %i", (logged, counted) => {
    const { history, projection, records } = setup(logged, 35, 3);

    expect(history.completedCycles.map((cycle) => cycle.periodLength)).toEqual([
      counted,
      counted,
      counted,
    ]);
    expect(projection.projectedPeriodLength).toBe(counted);
    expect(buildPhaseCycleBuckets(records).map((bucket) => bucket.context.periodLength)).toEqual([
      counted,
      counted,
    ]);
  });

  it("ends the count at a day without a period entry", () => {
    const { profile, records, now } = setup(14, 35, 3);
    const withGap = records.filter((_, index) => index % 14 !== 11);
    const history = buildCycleHistorySummary(profile, withGap, now);

    expect(history.completedCycles.map((cycle) => cycle.periodLength)).toEqual([11, 11, 11]);
    expect(
      buildCurrentCycleProjection(profile, history, withGap, now).projectedPeriodLength,
    ).toBe(11);
  });
});

describe("a long period beside the predicted ovulation", () => {
  it.each([
    [11, 26, null],
    [11, 27, 11],
    [12, 26, null],
    [12, 27, 12],
    [13, 27, 12],
    [13, 28, 13],
    [14, 26, null],
    [14, 28, 13],
    [14, 29, 14],
    [14, 35, 14],
  ])("draws the ribbon of period %i, cycle %i up to period day %s", (period, cycle, lastDay) => {
    const { projection, ribbon } = setup(period, cycle, 20);

    expect(projection.fertilitySuppressed).toBe(false);
    if (lastDay === null) {
      expect(ribbon).toBeNull();
      return;
    }
    expect(daysOfPhase(ribbon, "menstrual")).toHaveLength(lastDay);
    expect(daysOfPhase(ribbon, "ovulation")).toEqual([cycle - 14]);
  });

  it.each(["recorded", "configured"])("ends the hero's %s period card before the ovulation card", (source) => {
    const { profile, records, history, now, projection } = setup(14, 26, 20, {
      profile: { periodLength: 14 },
    });
    // Without a projected length of its own the card falls back to the setting.
    const { projectedPeriodLength: _projected, ...withoutPeriodLength } = projection;
    const { cycleHero } = buildDashboardViewData(profile, records, history, now, "en", {
      projection: source === "recorded" ? projection : withoutPeriodLength,
    });

    expect(
      cycleHero.phaseSegments.map(({ key, startPercent, endPercent }) => [
        key,
        Math.round(startPercent * 26) + 1,
        Math.round(endPercent * 26),
      ]),
    ).toEqual([
      ["period", 1, 11],
      ["ovulation", 12, 12],
      ["luteal", 13, 26],
    ]);
  });

  // The ovulation is cycle length - 14, but never before day 5 (web CalcOvulationDay).
  it.each([
    [11, 24, [["period", 1, 9], ["ovulation", 10, 10], ["luteal", 11, 24]]],
    [7, 20, [["period", 1, 5], ["ovulation", 6, 6], ["luteal", 7, 20]]],
    [5, 20, [["period", 1, 5], ["ovulation", 6, 6], ["luteal", 7, 20]]],
    [4, 20, [["period", 1, 4], ["follicular", 5, 5], ["ovulation", 6, 6], ["luteal", 7, 20]]],
    [7, 15, [["period", 1, 4], ["ovulation", 5, 5], ["luteal", 6, 15]]],
  ])("keeps the cards of period %i in a %i-day cycle apart and never empty", (period, cycle, cards) => {
    const { profile, records, history, now, projection } = setup(period, cycle, 2);
    const { cycleHero } = buildDashboardViewData(profile, records, history, now, "en", { projection });

    expect(
      cycleHero.phaseSegments.map(({ key, startPercent, endPercent }) => [
        key,
        Math.round(startPercent * cycle) + 1,
        Math.round(endPercent * cycle),
      ]),
    ).toEqual(cards);
  });

  it.each([
    [14, 28, 13, false, "menstrual", "period"],
    [14, 28, 14, false, "ovulation", "ovulation"],
    [14, 28, 14, true, "menstrual", "period"],
    [14, 26, 13, false, "luteal", "luteal"],
    [11, 24, 9, false, "menstrual", "period"],
    [11, 24, 10, false, "ovulation", "ovulation"],
    [11, 24, 11, false, "luteal", "luteal"],
    [11, 24, 10, true, "menstrual", "period"],
    [11, 24, 11, true, "menstrual", "period"],
    [7, 20, 6, false, "ovulation", "ovulation"],
    [7, 20, 7, false, "luteal", "luteal"],
    [7, 20, 7, true, "menstrual", "period"],
  ])(
    "period %i, cycle %i, day %i (logged: %s) reads %s on every surface",
    (period, cycle, day, isLogged, phase, card) => {
      const logged = isLogged ? Array.from({ length: day }, (_, index) => index + 1) : [];
      const { profile, records, history, now, projection, ribbon } = setup(period, cycle, day, {
        logged,
      });
      const { cycleHero } = buildDashboardViewData(profile, records, history, now, "en", { projection });
      const cell = buildCalendarViewData(
        profile,
        records,
        now,
        new Date(2026, 2, 1),
        CURRENT_START,
      ).days.find(({ date }) => date === dateOfCycleDay(day))!;

      expect(projection.currentPhase).toBe(phase);
      expect(cycleHero.currentTone).toBe(card);
      expect(cycleHero.phaseCards.filter(({ active }) => active).map(({ key }) => key)).toEqual([card]);
      expect(cell.stateKey === "period").toBe(isLogged);
      expect(cell.stateKey === "ovulation").toBe(phase === "ovulation");
      // The ribbon is refused in the shorter cycles, as on web.
      expect(ribbon !== null).toBe(cycle === 28);
      if (ribbon) {
        expect(ribbon.accessibilityLabel).toContain(
          `Phase: ${phase === "menstrual" ? "Menstrual" : "Ovulation (estimate)"}.`,
        );
        expect(ribbon.days.find((cellDay) => cellDay.day === 14)!.phase).toBe("ovulation");
      }
    },
  );

  it("ends the running cycle's calendar band before the ovulation", () => {
    const statesOf = (period: number, cycle: number, completed: number) => {
      const { profile, records } = setup(period, cycle, 2, { completed });
      const view = buildCalendarViewData(
        profile,
        records,
        dayOfCycle(2),
        new Date(2026, 2, 1),
        CURRENT_START,
      );
      const states = new Map(view.days.map((day) => [day.date, day.stateKey]));
      return [11, 12, 13, 14].map((day) => states.get(dateOfCycleDay(day)));
    };

    expect(statesOf(14, 26, 3).slice(1)).toEqual(["ovulation", "neutral", "neutral"]);
    // Withheld fertility: the band stays whole and points at no day.
    expect(statesOf(14, 26, 2)).toEqual(["predicted", "predicted", "predicted", "predicted"]);
    // Day 11 follows the ovulation of day 10; the withheld band still covers it.
    expect(statesOf(11, 24, 3).slice(0, 2)).toEqual(["neutral", "neutral"]);
    expect(statesOf(11, 24, 2).slice(0, 2)).toEqual(["predicted", "neutral"]);
  });
});

describe("a long period while fertility is withheld", () => {
  it("keeps the period whole on the ribbon", () => {
    const { ribbon } = setup(14, 28, 20, { completed: 2 });

    expect(daysOfPhase(ribbon, "menstrual")).toHaveLength(14);
    expect(daysOfPhase(ribbon, "withheld")[0]).toBe(15);
  });

  it.each([
    [13, "menstrual", "Phase: Menstrual."],
    [14, "menstrual", "Phase: Menstrual."],
    [15, "unknown", "Phase: Fertile details held back."],
  ])("does not single out the ovulation on cycle day %i", (day, phase, spoken) => {
    const { projection, ribbon } = setup(14, 28, day, { completed: 2 });

    expect(projection.fertilitySuppressed).toBe(true);
    expect(projection.currentPhase).toBe(phase);
    expect(ribbon!.accessibilityLabel).toContain(spoken);
  });

  it.each([
    [9, false],
    [10, false],
    [11, false],
    [10, true],
    [11, true],
  ])("points at no ovulation in a short cycle on day %i (logged: %s)", (day, isLogged) => {
    const logged = isLogged ? Array.from({ length: day }, (_, index) => index + 1) : [];
    const { profile, records, history, now, projection, ribbon } = setup(11, 24, day, {
      completed: 2,
      logged,
    });
    const { cycleHero } = buildDashboardViewData(profile, records, history, now, "en", { projection });

    expect(projection.fertilitySuppressed).toBe(true);
    expect(projection.currentPhase).toBe("menstrual");
    expect(cycleHero.phaseCards).toEqual([]);
    expect(ribbon).toBeNull();
  });
});
