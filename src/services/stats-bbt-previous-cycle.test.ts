import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import type { StatsCycleHistorySummary, StatsCycleProjection } from "../models/stats";
import { createDefaultSymptomRecords } from "../models/symptom";
import { buildStatsBBTPreviousCycleValues } from "./stats-insights-service";
import { buildStatsViewData } from "./stats-view-service";

function profile(overrides?: Partial<ProfileRecord>): ProfileRecord {
  return {
    lastPeriodStart: "2026-01-17",
    cycleLength: 28,
    periodLength: 5,
    autoPeriodFill: true,
    irregularCycle: false,
    unpredictableCycle: false,
    ageGroup: "",
    usageGoal: "health",
    trackBBT: true,
    temperatureUnit: "c",
    trackCervicalMucus: false,
    hideSexChip: false,
    languageOverride: null,
    themeOverride: null,
    ...overrides,
  };
}

function period(date: string, bbt = 0): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), isPeriod: true, cycleStart: true, bbt };
}

function reading(date: string, bbt: number): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), bbt };
}

// Current cycle starts 2026-03-14 and has charted days 1-7 by 2026-03-21; the
// previous completed cycle starts 2026-02-14.
const currentCycle = [
  period("2026-03-14", 36.3),
  reading("2026-03-15", 36.35),
  reading("2026-03-16", 36.3),
  reading("2026-03-17", 36.4),
  reading("2026-03-18", 36.3),
  reading("2026-03-19", 36.35),
  reading("2026-03-20", 36.6),
];
const earlierStarts = [period("2025-12-20"), period("2026-01-17")];
const today = new Date(2026, 2, 21);

function view(previous: DayLogRecord[], overrides?: Partial<ProfileRecord>) {
  return buildStatsViewData(
    profile(overrides),
    [...earlierStarts, ...previous, ...currentCycle],
    createDefaultSymptomRecords(),
    today,
  );
}

describe("BBT previous-cycle overlay (ovumcy-web WEB-578 unit 6)", () => {
  it("lays the previous cycle's readings on the current chart by cycle day and stops at the days this cycle has charted", () => {
    const viewData = view([
      period("2026-02-14", 36.2),
      reading("2026-02-15", 36.25),
      reading("2026-02-17", 36.1),
      reading("2026-02-19", 36.15),
      reading("2026-02-20", 36.55),
      // Cycle day 25: past this cycle's last charted day, never drawn.
      reading("2026-03-10", 36.8),
    ]);

    const trend = viewData.bbtTrend!;
    expect(trend.points.map((point) => point.previousValue)).toEqual([
      36.2,
      36.25,
      null,
      36.1,
      null,
      36.15,
      36.55,
    ]);
    expect(trend.previousCycle).toEqual({
      toggleLabel: "Show the previous cycle",
      note: expect.stringContaining("not a forecast"),
      label: "Previous cycle",
    });
    // A comparison only: the overlay brings no coverline or marker of its own.
    expect(trend.coverlineValue).toBeNull();
    expect(trend.probableOvulationLabel).toBeNull();
  });

  it("ignores readings from cycles before the previous one", () => {
    // Four previous-cycle readings: counting the earlier cycle's five would
    // wrongly clear the minimum.
    const viewData = view([
      reading("2026-01-18", 36.9),
      reading("2026-01-19", 36.9),
      reading("2026-01-20", 36.9),
      reading("2026-01-21", 36.9),
      reading("2026-01-22", 36.9),
      period("2026-02-14", 36.2),
      reading("2026-02-15", 36.25),
      reading("2026-02-16", 36.1),
      reading("2026-02-17", 36.15),
    ]);

    expect(viewData.bbtTrend?.previousCycle).toBeNull();
    expect(viewData.bbtTrend?.points.every((point) => point.previousValue === null)).toBe(true);
  });

  it("needs five readings in the previous cycle", () => {
    const viewData = view([
      period("2026-02-14", 36.2),
      reading("2026-02-15", 36.25),
      reading("2026-02-16", 36.1),
      reading("2026-02-17", 36.15),
    ]);

    expect(viewData.bbtTrend?.previousCycle).toBeNull();
  });

  it("offers no overlay when no previous reading lands on a charted day", () => {
    const viewData = view([
      reading("2026-03-01", 36.5),
      reading("2026-03-02", 36.5),
      reading("2026-03-03", 36.6),
      reading("2026-03-04", 36.6),
      reading("2026-03-05", 36.7),
      period("2026-02-14"),
    ]);

    expect(viewData.bbtTrend?.previousCycle).toBeNull();
  });

  it("prints °F to the hundredth with trailing zeros trimmed, overlay included; Celsius keeps both decimals", () => {
    const previous = [
      period("2026-02-14", 36.2),
      reading("2026-02-15", 36.25),
      reading("2026-02-16", 36.1),
      reading("2026-02-17", 36.15),
      reading("2026-02-18", 36.55),
    ];
    const fahrenheit = view(previous, { temperatureUnit: "f" }).bbtTrend!;
    const celsius = view(previous).bbtTrend!;

    expect(fahrenheit.trimTrailingZeros).toBe(true);
    expect(celsius.trimTrailingZeros).toBe(false);
    expect(fahrenheit.points[0]?.value).toBeCloseTo(97.34, 5);
    expect(fahrenheit.points[0]?.previousValue).toBeCloseTo(97.16, 5);
    expect(fahrenheit.points[1]?.previousValue).toBeCloseTo(97.25, 5);
  });

  it("returns nothing without a cycle anchor or a completed cycle before it", () => {
    const history = {
      completedCycles: [{ startDate: "2026-03-14" }],
    } as unknown as StatsCycleHistorySummary;

    expect(
      buildStatsBBTPreviousCycleValues(
        history,
        { cycleAnchorDate: null } as unknown as StatsCycleProjection,
        [],
        [],
      ),
    ).toBeNull();
    expect(
      buildStatsBBTPreviousCycleValues(
        history,
        { cycleAnchorDate: "2026-03-14" } as unknown as StatsCycleProjection,
        [],
        [],
      ),
    ).toBeNull();
  });
});
