import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createPostpartumRecord } from "../models/postpartum";
import { endedPostpartum, endedPregnancy } from "../test/birth-records";
import { createPregnancyRecord } from "../models/pregnancy";
import type { ProfileRecord } from "../models/profile";
import { createDefaultSymptomRecords } from "../models/symptom";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  buildCurrentCycleProjection,
  buildCycleHistorySummary,
} from "./cycle-history-service";
import {
  addDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";
import { getStatsCopy } from "../i18n/stats-copy";
import {
  buildAverageChartLabel,
  buildCycleLengthSummary,
  buildStatsViewData,
  loadStatsScreenState,
} from "./stats-view-service";

function createProfileRecord(
  overrides?: Partial<ProfileRecord>,
): ProfileRecord {
  return {
    lastPeriodStart: "2026-01-17",
    cycleLength: 28,
    periodLength: 5,
    autoPeriodFill: true,
    irregularCycle: false,
    unpredictableCycle: false,
    ageGroup: "",
    usageGoal: "health",
    trackBBT: false,
    temperatureUnit: "c",
    trackCervicalMucus: false,
    hideSexChip: false,
    languageOverride: null,
    themeOverride: null,
    ...overrides,
  };
}

function createPeriodRecord(
  date: string,
  overrides?: Partial<ReturnType<typeof createEmptyDayLogRecord>>,
) {
  return {
    ...createEmptyDayLogRecord(date),
    isPeriod: true,
    cycleStart: true,
    ...overrides,
  };
}

describe("buildStatsViewData", () => {
  it("keeps stats in the empty state until two completed cycles exist", () => {
    const viewData = buildStatsViewData(
      createProfileRecord(),
      [],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 17),
    );

    expect(viewData.hasInsights).toBe(false);
    expect(viewData.predictionDisclaimer).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
    expect(viewData.emptyState?.title).toBe("Keep logging to unlock insights");
    expect(viewData.emptyState?.progressLabel).toBe("Cycle 0 of 3 completed");
    expect(viewData.emptyState?.lockedSections).toContain("Cycle length");
    expect(viewData.emptyState?.action).toEqual({
      kind: "open_logging",
      label: "Log today to speed this up",
    });
  });

  it("falls back to the no-data label for each missing cycle-length figure", () => {
    const statsCopy = getStatsCopy("en");

    expect(
      buildCycleLengthSummary(
        { averageCycleLength: 0, maxCycleLength: 0, medianCycleLength: 0, minCycleLength: 0 },
        statsCopy,
      ),
    ).toEqual({
      averageValue: statsCopy.noData,
      legendAverageLabel: "Average",
      medianValue: statsCopy.noData,
      subtitle: statsCopy.noData,
    });
    expect(
      buildCycleLengthSummary(
        { averageCycleLength: 27.6, maxCycleLength: 30, medianCycleLength: 0, minCycleLength: 26 },
        statsCopy,
      ).subtitle,
    ).toBe("From 26 to 30 days");
    expect(statsCopy.completedCyclesCount(1)).toBe("1 completed cycle");
  });

  it("summarizes uneven cycle lengths as a range with the median", () => {
    const viewData = buildStatsViewData(
      createProfileRecord(),
      [
        createPeriodRecord("2025-12-20"),
        createPeriodRecord("2026-01-15"),
        createPeriodRecord("2026-02-14"),
        createPeriodRecord("2026-03-14"),
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );

    expect(viewData.trendChart?.subtitle).toBe(
      "From 26 to 30 days · median 28 d",
    );
    expect(viewData.trendChart?.baselineChartLabel).toBe("Average 28 d");
  });

  it("puts the average on the chart with one decimal, and nothing before a completed cycle", () => {
    const withCycles = buildStatsViewData(
      createProfileRecord(),
      [
        createPeriodRecord("2025-12-20"),
        createPeriodRecord("2026-01-15"),
        createPeriodRecord("2026-02-14"),
        createPeriodRecord("2026-03-15"),
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
      "ru",
    );
    const withoutCycles = buildStatsViewData(
      createProfileRecord(),
      [createPeriodRecord("2026-03-14")],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );

    expect(withCycles.trendChart?.baselineChartLabel).toBe("Среднее 28,3 д.");
    expect(withoutCycles.trendChart).toBeUndefined();
    expect(buildAverageChartLabel(0, getStatsCopy("en"), "en")).toBeNull();
  });

  it("builds trend, symptom, phase, and bbt insight sections after local history unlocks stats", () => {
    const viewData = buildStatsViewData(
      createProfileRecord({
        trackBBT: true,
      }),
      [
        createPeriodRecord("2025-12-20"),
        {
          ...createEmptyDayLogRecord("2025-12-21"),
          flow: "medium",
          mood: 3,
          symptomIDs: ["cramps"],
        },
        createPeriodRecord("2026-01-17"),
        {
          ...createEmptyDayLogRecord("2026-01-18"),
          flow: "medium",
          mood: 2,
          symptomIDs: ["cramps"],
        },
        createPeriodRecord("2026-02-14"),
        {
          ...createEmptyDayLogRecord("2026-02-15"),
          flow: "light",
          mood: 4,
          symptomIDs: ["cramps"],
        },
        createPeriodRecord("2026-03-14"),
        {
          ...createEmptyDayLogRecord("2026-03-15"),
          bbt: 36.45,
        },
        {
          ...createEmptyDayLogRecord("2026-03-16"),
          bbt: 36.62,
          symptomIDs: ["headache"],
        },
        {
          ...createEmptyDayLogRecord("2026-03-17"),
          bbt: 36.55,
        },
        {
          ...createEmptyDayLogRecord("2026-03-18"),
          bbt: 36.7,
        },
        {
          ...createEmptyDayLogRecord("2026-03-19"),
          bbt: 36.65,
        },
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );

    expect(viewData.hasInsights).toBe(true);
    expect(viewData.predictionDisclaimer).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
    expect(viewData.topCards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "Prediction reliability",
          value: "Building pattern",
        }),
      ]),
    );
    expect(viewData.trendChart?.title).toBe("Cycle length");
    expect(viewData.trendChart?.points).toHaveLength(3);
    expect(viewData.completedCyclesLabel).toBe("3 completed cycles");
    expect(viewData.trendChart?.subtitle).toBe("28 d · median 28 d");
    expect(viewData.trendChart?.legendAverageLabel).toBe("Average · 28 d");
    expect(viewData.bbtTrend?.tableLabel).toBe("Readings as a table");
    expect(viewData.bbtTrend?.points[0]?.displayValue).toBe("36.45 °C");
    expect(viewData.symptomFrequency?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "cramps" }),
      ]),
    );
    expect(viewData.lastCycleSymptoms?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "cramps" }),
      ]),
    );
    expect(viewData.symptomPatterns?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "cramps" }),
      ]),
    );
    expect(viewData.phaseMoodInsights?.items.some((item) => item.hasData)).toBe(true);
    expect(viewData.phaseSymptomInsights?.items.some((item) => item.hasData)).toBe(
      true,
    );
    expect(viewData.bbtTrend?.points).toHaveLength(5);
    expect(viewData.bbtReadingsHint).toBeUndefined();
  });

  it("explains the reading floor instead of charting fewer than five readings (web parity)", () => {
    const records = [
      createPeriodRecord("2025-12-20"),
      createPeriodRecord("2026-01-17"),
      createPeriodRecord("2026-02-14"),
      createPeriodRecord("2026-03-14"),
      { ...createEmptyDayLogRecord("2026-03-15"), bbt: 36.45 },
      { ...createEmptyDayLogRecord("2026-03-16"), bbt: 36.62 },
    ];
    const viewData = buildStatsViewData(
      createProfileRecord({ trackBBT: true }),
      records,
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );

    expect(viewData.bbtTrend).toBeUndefined();
    expect(viewData.bbtReadingsHint).toEqual({
      title: "BBT trend",
      message:
        "The chart needs at least 5 readings in this cycle; you have recorded 2 so far.",
    });

    const untracked = buildStatsViewData(
      createProfileRecord({ trackBBT: false }),
      records,
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );
    expect(untracked.bbtReadingsHint).toBeUndefined();
  });

  it("surfaces the free-tier BBT coverline and probable-ovulation caption once a shift is confirmed (no premium entitlement)", () => {
    // A canonical "3-over-6" shift in the current cycle (start 2026-03-14): six
    // coverline days then a 3-day streak 03-20..03-22, so the coverline (36.4 C)
    // and probable ovulation (day before the first elevated day, 2026-03-19) are
    // exposed for FREE — no premiumFeatures arg.
    const viewData = buildStatsViewData(
      createProfileRecord({ trackBBT: true }),
      [
        createPeriodRecord("2025-12-20"),
        createPeriodRecord("2026-01-17"),
        createPeriodRecord("2026-02-14"),
        createPeriodRecord("2026-03-14", { bbt: 36.3 }),
        { ...createEmptyDayLogRecord("2026-03-15"), bbt: 36.35 },
        { ...createEmptyDayLogRecord("2026-03-16"), bbt: 36.3 },
        { ...createEmptyDayLogRecord("2026-03-17"), bbt: 36.4 },
        { ...createEmptyDayLogRecord("2026-03-18"), bbt: 36.3 },
        { ...createEmptyDayLogRecord("2026-03-19"), bbt: 36.35 },
        { ...createEmptyDayLogRecord("2026-03-20"), bbt: 36.6 },
        { ...createEmptyDayLogRecord("2026-03-21"), bbt: 36.65 },
        { ...createEmptyDayLogRecord("2026-03-22"), bbt: 36.7 },
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 23),
    );

    expect(viewData.bbtTrend?.coverlineValue).toBeCloseTo(36.4, 5);
    expect(viewData.bbtTrend?.coverlineLabel).toBe("Coverline");
    expect(viewData.bbtTrend?.probableOvulationLabel).toContain(
      "Probable ovulation",
    );
    expect(viewData.bbtTrend?.shiftRuleNote).toContain(
      "Shift confirmed by the standard rule",
    );
    // The advanced-fertility premium section stays absent without the entitlement.
    expect(viewData.advancedFertility).toBeUndefined();
  });

  it("withholds the BBT coverline, probable ovulation, thermal shift and reliability card in unpredictable mode, keeping the readings", () => {
    const records = [
      createPeriodRecord("2025-12-20"),
      createPeriodRecord("2026-01-17"),
      createPeriodRecord("2026-02-14"),
      createPeriodRecord("2026-03-14", { bbt: 36.3 }),
      { ...createEmptyDayLogRecord("2026-03-15"), bbt: 36.35 },
      { ...createEmptyDayLogRecord("2026-03-16"), bbt: 36.3 },
      { ...createEmptyDayLogRecord("2026-03-17"), bbt: 36.4 },
      { ...createEmptyDayLogRecord("2026-03-18"), bbt: 36.3 },
      { ...createEmptyDayLogRecord("2026-03-19"), bbt: 36.35 },
      { ...createEmptyDayLogRecord("2026-03-20"), bbt: 36.6 },
      { ...createEmptyDayLogRecord("2026-03-21"), bbt: 36.65 },
      { ...createEmptyDayLogRecord("2026-03-22"), bbt: 36.7 },
    ];
    const premium = {
      advancedFertility: true,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    };
    const build = (unpredictableCycle: boolean) =>
      buildStatsViewData(
        createProfileRecord({ trackBBT: true, unpredictableCycle }),
        records,
        createDefaultSymptomRecords(),
        new Date(2026, 2, 23),
        "en",
        premium,
      );
    const hasCard = (
      viewData: ReturnType<typeof buildStatsViewData>,
      key: string,
    ) => viewData.topCards.some((card) => card.key === key);
    const hasThermalShift = (viewData: ReturnType<typeof buildStatsViewData>) =>
      (viewData.advancedFertility?.items ?? []).some(
        (item) => item.key === "thermal-shift",
      );

    // Control: the same records outside unpredictable mode publish every one.
    const predicted = build(false);
    expect(predicted.bbtTrend?.coverlineValue).toBeCloseTo(36.4, 5);
    expect(predicted.bbtTrend?.probableOvulationLabel).toContain(
      "Probable ovulation",
    );
    expect(predicted.bbtTrend?.shiftRuleNote).not.toBeNull();
    expect(hasCard(predicted, "prediction-reliability")).toBe(true);
    expect(hasThermalShift(predicted)).toBe(true);

    const factsOnly = build(true);
    // Recorded readings stay: they are facts, not an interpretation.
    expect(factsOnly.bbtTrend?.points).toHaveLength(9);
    expect(factsOnly.bbtTrend?.coverlineValue).toBeNull();
    expect(factsOnly.bbtTrend?.probableOvulationLabel).toBeNull();
    expect(factsOnly.bbtTrend?.shiftRuleNote).toBeNull();
    expect(hasCard(factsOnly, "prediction-reliability")).toBe(false);
    expect(hasThermalShift(factsOnly)).toBe(false);
    expect(hasCard(factsOnly, "facts-only")).toBe(true);
  });

  it("brackets every BBT reading the shift detector skips and names the range in the chart unit", () => {
    // Mirrors ovumcy-web TestStatsBBTChartBracketsEveryReadingTheDetectorSkips.
    const records = [
      createPeriodRecord("2025-12-20"),
      createPeriodRecord("2026-01-17"),
      createPeriodRecord("2026-02-14"),
      createPeriodRecord("2026-03-14", { bbt: 36.2 }),
      { ...createEmptyDayLogRecord("2026-03-15"), bbt: 34.6 },
      { ...createEmptyDayLogRecord("2026-03-16"), bbt: 36.25 },
      {
        ...createEmptyDayLogRecord("2026-03-17"),
        bbt: 36.6,
        cycleFactorKeys: ["sleep_disruption" as const],
      },
      { ...createEmptyDayLogRecord("2026-03-18"), bbt: 38.1 },
      { ...createEmptyDayLogRecord("2026-03-19"), bbt: 36.3 },
      // Owner exclusion (web WEB-578 unit 7) outranks a factor tag.
      {
        ...createEmptyDayLogRecord("2026-03-20"),
        bbt: 36.4,
        bbtExcluded: true,
        cycleFactorKeys: ["alcohol" as const],
      },
    ];
    const viewData = buildStatsViewData(
      createProfileRecord({ trackBBT: true }),
      records,
      createDefaultSymptomRecords(),
      new Date(2026, 2, 20),
    );

    expect(
      viewData.bbtTrend?.points.map((point) => [point.key, point.excludedReason]),
    ).toEqual([
      ["2026-03-14", null],
      ["2026-03-15", "outside the detection range"],
      ["2026-03-16", null],
      ["2026-03-17", "illness, sleep disruption or alcohol"],
      ["2026-03-18", "outside the detection range"],
      ["2026-03-19", null],
      ["2026-03-20", "excluded by you"],
    ]);
    // An excluded reading keeps its value on the chart.
    expect(viewData.bbtTrend?.points[4]?.value).toBeCloseTo(38.1, 5);
    expect(viewData.bbtTrend?.points[6]?.value).toBeCloseTo(36.4, 5);
    expect(viewData.bbtTrend?.excludedNote).toContain("below 35 °C or above 37.8 °C");
    expect(viewData.bbtTrend?.excludedNote).toContain("readings you excluded yourself");

    const fahrenheit = buildStatsViewData(
      createProfileRecord({ trackBBT: true, temperatureUnit: "f" }),
      records,
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );
    expect(fahrenheit.bbtTrend?.excludedNote).toContain(
      "below 95 °F or above 100.04 °F",
    );
    expect(fahrenheit.bbtTrend?.points[4]?.displayValue).toMatch(/^\[100\.\d\d °F\]$/);

    const clean = buildStatsViewData(
      createProfileRecord({ trackBBT: true }),
      records.filter(
        (record) =>
          !["2026-03-15", "2026-03-17", "2026-03-18", "2026-03-20"].includes(record.date),
      ).concat([
        { ...createEmptyDayLogRecord("2026-03-17"), bbt: 36.3 },
        { ...createEmptyDayLogRecord("2026-03-18"), bbt: 36.3 },
      ]),
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );
    expect(clean.bbtTrend?.points.every((point) => point.excludedReason === null)).toBe(
      true,
    );
    expect(clean.bbtTrend?.excludedNote).toBeNull();
  });

  // Mirrors ovumcy-web TestStatsPageNotesAReadingFarFromTheUsualTimeAndANewThermometer
  // and TestOwnerBBTChartAnnotatesOnlyWhileTheDetailsAreRecorded: the notes
  // follow the setting, and the series and exclusions are the same either way.
  it("notes a reading far from the usual time and a new thermometer only while the details are recorded", () => {
    const timed = (date: string, bbt: number, bbtTime: string) => ({
      ...createEmptyDayLogRecord(date),
      bbt,
      bbtTime,
    });
    const records = [
      createPeriodRecord("2025-12-20"),
      createPeriodRecord("2026-01-17"),
      createPeriodRecord("2026-02-14"),
      createPeriodRecord("2026-03-14", { bbt: 36.2, bbtTime: "06:00" }),
      timed("2026-03-15", 36.25, "06:10"),
      timed("2026-03-16", 36.2, "06:05"),
      { ...timed("2026-03-17", 36.3, "08:30"), bbtExcluded: true },
      { ...createEmptyDayLogRecord("2026-03-18"), bbt: 36.3, newThermometer: true },
      timed("2026-03-19", 36.25, "06:00"),
    ];
    const build = (trackBBTDetails: boolean) =>
      buildStatsViewData(
        createProfileRecord({ trackBBT: true, trackBBTDetails }),
        records,
        createDefaultSymptomRecords(),
        new Date(2026, 2, 19),
      );

    const recorded = build(true);
    expect(
      recorded.bbtTrend?.points.map((point) => [point.key, point.measurementNote]),
    ).toEqual([
      ["2026-03-14", null],
      ["2026-03-15", null],
      ["2026-03-16", null],
      // Others 06:00, 06:10, 06:05, 06:00: the middle two average to 06:02
      // (web truncates the half minute).
      ["2026-03-17", "measured at 08:30, usual 06:02"],
      ["2026-03-18", "new thermometer"],
      ["2026-03-19", null],
    ]);
    expect(recorded.bbtTrend?.points[3]?.excludedReason).toBe("excluded by you");

    const hidden = build(false);
    expect(hidden.bbtTrend?.points.every((point) => point.measurementNote === null)).toBe(true);
    expect(hidden.bbtTrend?.points.map((point) => [point.value, point.excludedReason])).toEqual(
      recorded.bbtTrend?.points.map((point) => [point.value, point.excludedReason]),
    );
    expect(hidden.bbtTrend?.coverlineValue).toBe(recorded.bbtTrend?.coverlineValue);
  });

  it("omits the BBT coverline and probable-ovulation caption when no shift is confirmed", () => {
    const viewData = buildStatsViewData(
      createProfileRecord({ trackBBT: true }),
      [
        createPeriodRecord("2025-12-20"),
        createPeriodRecord("2026-01-17"),
        createPeriodRecord("2026-02-14"),
        createPeriodRecord("2026-03-14", { bbt: 36.3 }),
        { ...createEmptyDayLogRecord("2026-03-15"), bbt: 36.3 },
        { ...createEmptyDayLogRecord("2026-03-16"), bbt: 36.31 },
        { ...createEmptyDayLogRecord("2026-03-17"), bbt: 36.3 },
        { ...createEmptyDayLogRecord("2026-03-18"), bbt: 36.29 },
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );

    expect(viewData.bbtTrend?.points.length).toBeGreaterThan(0);
    expect(viewData.bbtTrend?.coverlineValue).toBeNull();
    expect(viewData.bbtTrend?.probableOvulationLabel).toBeNull();
    expect(viewData.bbtTrend?.shiftRuleNote).toBeNull();
  });

  // ovumcy-web TestStatsPageNamesTheExceptionThatConfirmedTheShift (WEB-578).
  it.each([
    ["en", "Shift confirmed by the fourth-reading exception"],
    ["ru", "Подъём подтверждён исключением «четвёртое значение»"],
  ] as const)("names the fourth-reading exception that confirmed the drawn shift (%s)", (language, expected) => {
    const flat = ["15", "16", "17", "18", "19"].map((day) => ({
      ...createEmptyDayLogRecord(`2026-03-${day}`),
      bbt: 36.2,
    }));
    const rise = (values: readonly number[]) =>
      values.map((bbt, offset) => ({
        ...createEmptyDayLogRecord(`2026-03-${20 + offset}`),
        bbt,
      }));
    const build = (values: readonly number[], now: Date) =>
      buildStatsViewData(
        createProfileRecord({ trackBBT: true }),
        [
          createPeriodRecord("2025-12-20"),
          createPeriodRecord("2026-01-17"),
          createPeriodRecord("2026-02-14"),
          createPeriodRecord("2026-03-14", { bbt: 36.2 }),
          ...flat,
          ...rise(values),
        ],
        createDefaultSymptomRecords(),
        now,
        language,
      );

    const confirmed = build([36.3, 36.3, 36.3, 36.25], new Date(2026, 2, 24));
    expect(confirmed.bbtTrend?.shiftRuleNote).toContain(expected);
    expect(confirmed.bbtTrend?.coverlineValue).toBeCloseTo(36.2, 5);

    const unconfirmed = build([36.3, 36.3, 36.3], new Date(2026, 2, 23));
    expect(unconfirmed.bbtTrend?.shiftRuleNote).toBeNull();
  });

  it("adds a mucus-based fertility insight when egg-white mucus is logged in the current cycle", () => {
    const viewData = buildStatsViewData(
      createProfileRecord({
        trackCervicalMucus: true,
      }),
      [
        createPeriodRecord("2025-12-20"),
        createPeriodRecord("2026-01-17"),
        createPeriodRecord("2026-02-14"),
        createPeriodRecord("2026-03-14"),
        {
          ...createEmptyDayLogRecord("2026-03-16"),
          cervicalMucus: "eggwhite",
        },
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 17),
    );

    expect(viewData.topCards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "High fertility",
          value: "Mucus signal",
          description: "Peak-type mucus was logged on Mar 16.",
        }),
      ]),
    );
    // A wet sensation with nothing seen is a peak day too (APP-71): the card
    // names the peak type, never egg-white mucus the owner did not record.
    const wetOnly = buildStatsViewData(
      createProfileRecord({ trackCervicalMucus: true }),
      [
        createPeriodRecord("2025-12-20"),
        createPeriodRecord("2026-01-17"),
        createPeriodRecord("2026-02-14"),
        createPeriodRecord("2026-03-14"),
        {
          ...createEmptyDayLogRecord("2026-03-16"),
          cervicalMucus: "eggwhite",
          mucusSensation: "wet",
          mucusAppearance: "none",
        },
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 17),
    );
    const wetOnlyCard = wetOnly.topCards.find((card) => card.title === "High fertility");
    expect(wetOnlyCard?.description).toBe("Peak-type mucus was logged on Mar 16.");
    expect(wetOnlyCard?.description).not.toMatch(/egg-white/i);
    expect(viewData.topCards).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "current-phase",
        }),
      ]),
    );
    expect(viewData.topCards.length).toBeLessThanOrEqual(4);
  });

  it("drops the mucus fertility card once the current cycle shows a confirmed thermal shift (APP-90)", () => {
    const records: DayLogRecord[] = [
      createPeriodRecord("2025-12-20"),
      createPeriodRecord("2026-01-17"),
      createPeriodRecord("2026-02-14"),
      createPeriodRecord("2026-03-14", { bbt: 36.3 }),
      { ...createEmptyDayLogRecord("2026-03-15"), bbt: 36.35 },
      { ...createEmptyDayLogRecord("2026-03-16"), bbt: 36.3 },
      { ...createEmptyDayLogRecord("2026-03-17"), bbt: 36.4 },
      { ...createEmptyDayLogRecord("2026-03-18"), bbt: 36.3, cervicalMucus: "eggwhite" },
      { ...createEmptyDayLogRecord("2026-03-19"), bbt: 36.35, cervicalMucus: "eggwhite" },
      { ...createEmptyDayLogRecord("2026-03-20"), bbt: 36.6 },
      { ...createEmptyDayLogRecord("2026-03-21"), bbt: 36.65 },
      { ...createEmptyDayLogRecord("2026-03-22"), bbt: 36.7 },
    ];
    const profile = createProfileRecord({ trackBBT: true, trackCervicalMucus: true });

    const beforeShift = buildStatsViewData(
      profile,
      records.filter((record) => record.date <= "2026-03-19"),
      createDefaultSymptomRecords(),
      new Date(2026, 2, 19),
    );
    expect(beforeShift.topCards.map((card) => card.key)).toContain("mucus-fertility");

    const afterShift = buildStatsViewData(
      profile,
      records,
      createDefaultSymptomRecords(),
      new Date(2026, 2, 23),
    );
    expect(afterShift.bbtTrend?.coverlineValue).toBeCloseTo(36.4, 5);
    const keys = afterShift.topCards.map((card) => card.key);
    expect(keys).not.toContain("mucus-fertility");
    expect(keys).toContain("current-phase");
  });

  it("drops the mucus fertility card while the shared fertility gate withholds the window (APP-90)", () => {
    // Day 48 of a 28-day pattern: the overdue gate withholds the fertility half.
    const profile = createProfileRecord({ trackCervicalMucus: true });
    const records: DayLogRecord[] = [
      createPeriodRecord("2025-12-20"),
      createPeriodRecord("2026-01-17"),
      createPeriodRecord("2026-02-14"),
      createPeriodRecord("2026-03-14"),
      { ...createEmptyDayLogRecord("2026-04-28"), cervicalMucus: "eggwhite" },
    ];
    const now = new Date(2026, 4, 1);
    const projection = buildCurrentCycleProjection(
      profile,
      buildCycleHistorySummary(profile, records, now),
      records,
      now,
    );
    expect(projection.fertilitySuppressed).toBe(true);

    const viewData = buildStatsViewData(
      profile,
      records,
      createDefaultSymptomRecords(),
      now,
    );

    expect(viewData.hasInsights).toBe(true);
    expect(viewData.topCards.map((card) => card.key)).not.toContain("mucus-fertility");
  });

  it("localizes built-in symptom labels in insight sections", () => {
    const viewData = buildStatsViewData(
      createProfileRecord(),
      [
        createPeriodRecord("2025-12-20"),
        createPeriodRecord("2026-01-17"),
        {
          ...createEmptyDayLogRecord("2026-01-18"),
          symptomIDs: ["cramps"],
        },
        createPeriodRecord("2026-02-14"),
        {
          ...createEmptyDayLogRecord("2026-02-15"),
          symptomIDs: ["cramps"],
        },
        createPeriodRecord("2026-03-14"),
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 17),
      "ru",
    );

    expect(viewData.symptomFrequency?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "cramps", label: "Спазмы" }),
      ]),
    );
    expect(viewData.lastCycleSymptoms?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "cramps", label: "Спазмы" }),
      ]),
    );
  });

  // Day counts, the cycle-day card description, the trend-chart unit suffix and
  // the symptom-frequency summary are assembled here, so they must resolve
  // through the stats catalog rather than a literal built into the builder.
  describe("day-count and cycle-day copy follow the active locale", () => {
    function buildLocalizedStats(locale: string) {
      return buildStatsViewData(
        createProfileRecord(),
        [
          createPeriodRecord("2025-12-20"),
          createPeriodRecord("2026-01-17"),
          {
            ...createEmptyDayLogRecord("2026-01-18"),
            symptomIDs: ["cramps"],
          },
          createPeriodRecord("2026-02-14"),
          {
            ...createEmptyDayLogRecord("2026-02-15"),
            symptomIDs: ["cramps"],
          },
          createPeriodRecord("2026-03-14"),
        ],
        createDefaultSymptomRecords(),
        new Date(2026, 2, 19),
        locale,
      );
    }

    function cardValue(
      viewData: ReturnType<typeof buildStatsViewData>,
      key: string,
    ): string | undefined {
      return viewData.topCards.find((card) => card.key === key)?.value;
    }

    it("renders English day counts, chart suffix and cycle day", () => {
      const viewData = buildLocalizedStats("en");

      expect(viewData.trendChart?.averageValue).toBe("28 d");
      expect(viewData.trendChart?.medianValue).toBe("28 d");
      expect(cardValue(viewData, "last-cycle-length")).toBe("28 d");
      expect(viewData.trendChart?.valueSuffix).toBe("d");
      expect(
        viewData.topCards.find((card) => card.key === "current-phase")
          ?.description,
      ).toBe("Cycle day 6");
      expect(viewData.symptomFrequency?.items[0]?.frequencySummary).toBe(
        "2 days",
      );
    });

    it("renders Russian day counts, chart suffix and cycle day", () => {
      const viewData = buildLocalizedStats("ru");

      expect(viewData.trendChart?.averageValue).toBe("28 д.");
      expect(viewData.trendChart?.medianValue).toBe("28 д.");
      expect(cardValue(viewData, "last-cycle-length")).toBe("28 д.");
      expect(viewData.trendChart?.valueSuffix).toBe("д.");
      expect(
        viewData.topCards.find((card) => card.key === "current-phase")
          ?.description,
      ).toBe("6-й день цикла");
      expect(viewData.symptomFrequency?.items[0]?.frequencySummary).toBe(
        "2 дня",
      );
    });

    it("renders German, French, Spanish and Italian day counts and cycle day", () => {
      expect(buildLocalizedStats("de").trendChart?.averageValue).toBe(
        "28 T.",
      );
      expect(buildLocalizedStats("de").trendChart?.valueSuffix).toBe("T.");
      expect(
        buildLocalizedStats("de").topCards.find(
          (card) => card.key === "current-phase",
        )?.description,
      ).toBe("Zyklustag 6");

      expect(buildLocalizedStats("fr").trendChart?.averageValue).toBe("28 j");
      expect(
        buildLocalizedStats("fr").topCards.find(
          (card) => card.key === "current-phase",
        )?.description,
      ).toBe("Jour 6 du cycle");

      expect(buildLocalizedStats("es").trendChart?.averageValue).toBe("28 d");
      expect(
        buildLocalizedStats("es").topCards.find(
          (card) => card.key === "current-phase",
        )?.description,
      ).toBe("Día 6 del ciclo");

      expect(buildLocalizedStats("it").trendChart?.averageValue).toBe("28 g");
      expect(buildLocalizedStats("it").trendChart?.valueSuffix).toBe("g");
      expect(
        buildLocalizedStats("it").topCards.find(
          (card) => card.key === "current-phase",
        )?.description,
      ).toBe("Giorno 6 del ciclo");
    });
  });

  it("switches to facts-only copy when unpredictable mode is enabled", () => {
    const viewData = buildStatsViewData(
      createProfileRecord({
        unpredictableCycle: true,
      }),
      [
        createPeriodRecord("2025-12-20"),
        createPeriodRecord("2026-01-17"),
        createPeriodRecord("2026-02-14"),
        createPeriodRecord("2026-03-14"),
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 17),
    );

    expect(viewData.topCards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "Facts only",
          value: "Predictions off",
        }),
      ]),
    );
    expect(viewData.predictionExplanation).toBe(
      "Predictions are off in unpredictable cycle mode. Ovumcy shows recorded facts only.",
    );
    expect(
      viewData.topCards.find((card) => card.title === "Prediction reliability"),
    ).toBeUndefined();
  });

  it("shows factor context and the perimenopause hint for 45+ irregular users", () => {
    const viewData = buildStatsViewData(
      createProfileRecord({
        irregularCycle: true,
        ageGroup: "age_45_plus",
      }),
      [
        createPeriodRecord("2026-01-04"),
        createPeriodRecord("2026-02-08", {
          cycleFactorKeys: ["stress"],
        }),
        createPeriodRecord("2026-03-15", {
          cycleFactorKeys: ["stress", "travel"],
        }),
        {
          ...createEmptyDayLogRecord("2026-03-16"),
          cycleFactorKeys: ["travel"],
        },
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 17),
    );

    expect(viewData.factorContext?.recentFactors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "stress" }),
        expect.objectContaining({ key: "travel" }),
      ]),
    );
    expect(
      viewData.notices.some((notice) =>
        notice.includes("After 45") && notice.includes("perimenopause"),
      ),
    ).toBe(true);
  });

  it("surfaces the perimenopause hint even before insights unlock for 45+ users", () => {
    const viewData = buildStatsViewData(
      createProfileRecord({
        ageGroup: "age_45_plus",
      }),
      [],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 17),
    );

    expect(viewData.hasInsights).toBe(false);
    expect(
      viewData.notices.some((notice) =>
        notice.includes("After 45") && notice.includes("perimenopause"),
      ),
    ).toBe(true);
  });

  it("adds the data-driven range explainer when prediction span is computed from history", () => {
    const viewData = buildStatsViewData(
      createProfileRecord(),
      [
        createPeriodRecord("2026-01-01"),
        createPeriodRecord("2026-01-30"),
        createPeriodRecord("2026-02-25"),
        createPeriodRecord("2026-03-26"),
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 28),
    );

    expect(viewData.hasInsights).toBe(true);
    expect(viewData.notices).toContain(
      "Your prediction shows a range that reflects how much your cycle length varies.",
    );
  });

  it("adds advanced insights when the managed premium entitlement is active", () => {
    const viewData = buildStatsViewData(
      createProfileRecord({
        trackBBT: true,
        trackCervicalMucus: true,
      }),
      [
        createPeriodRecord("2025-10-01"),
        {
          ...createEmptyDayLogRecord("2025-10-14"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2025-10-11"),
          symptomIDs: ["headache"],
        },
        createPeriodRecord("2025-10-29"),
        {
          ...createEmptyDayLogRecord("2025-11-12"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2025-11-08"),
          symptomIDs: ["headache"],
        },
        createPeriodRecord("2025-11-26"),
        {
          ...createEmptyDayLogRecord("2025-12-10"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2025-12-06"),
          symptomIDs: ["headache"],
        },
        createPeriodRecord("2025-12-24"),
        {
          ...createEmptyDayLogRecord("2026-01-08"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        createPeriodRecord("2026-01-21"),
        {
          ...createEmptyDayLogRecord("2026-02-04"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        createPeriodRecord("2026-02-18"),
        {
          ...createEmptyDayLogRecord("2026-03-12"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        // Current cycle: six flat coverline BBT days, then a 3-day sustained
        // "3-over-6" streak so the canonical detector anchors the shift on
        // 2026-04-03 (ovulation 2026-04-02).
        createPeriodRecord("2026-03-28", { bbt: 36.3 }),
        {
          ...createEmptyDayLogRecord("2026-03-29"),
          bbt: 36.31,
        },
        {
          ...createEmptyDayLogRecord("2026-03-30"),
          bbt: 36.29,
          cervicalMucus: "eggwhite",
          lhTest: "peak",
          pregnancyTest: "none",
        },
        {
          ...createEmptyDayLogRecord("2026-03-31"),
          bbt: 36.3,
        },
        {
          ...createEmptyDayLogRecord("2026-04-01"),
          bbt: 36.3,
        },
        {
          ...createEmptyDayLogRecord("2026-04-02"),
          bbt: 36.3,
        },
        {
          ...createEmptyDayLogRecord("2026-04-03"),
          bbt: 36.55,
        },
        {
          ...createEmptyDayLogRecord("2026-04-04"),
          bbt: 36.56,
        },
        {
          ...createEmptyDayLogRecord("2026-04-05"),
          bbt: 36.57,
        },
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 3, 6),
      "en",
      {
        advancedFertility: true,
        advancedInsights: true,
        doctorPDF: false,
        extendedReports: true,
        partnerAccess: false,
        reminders: false,
      },
    );

    expect(viewData.advancedInsights?.title).toBe("Advanced insights");
    expect(viewData.advancedInsights?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "weighted-average",
          title: "Weighted average",
        }),
        expect.objectContaining({
          key: "pattern-drift",
          title: "Pattern drift",
        }),
        expect.objectContaining({
          key: "anomalous-cycle",
          title: "Anomalous cycle",
        }),
        expect.objectContaining({
          key: "seasonal-pattern",
          title: "Seasonal pattern",
          value: "Winter",
        }),
        expect.objectContaining({
          key: "phase-symptom-peak",
          title: "Phase symptom peak",
        }),
      ]),
    );
    expect(viewData.advancedFertility?.title).toBe("Advanced fertility");
    expect(viewData.advancedFertility?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "observed-luteal",
          title: "Observed luteal phase",
        }),
        expect.objectContaining({
          key: "signal-coverage",
          title: "Signal coverage",
        }),
        expect.objectContaining({
          key: "luteal-consistency",
          title: "Luteal consistency",
        }),
        expect.objectContaining({
          key: "thermal-shift",
          title: "Thermal shift",
        }),
        expect.objectContaining({
          key: "ovulation-confirmation",
          title: "Ovulation confirmation",
        }),
        expect.objectContaining({
          key: "lh-peak",
          title: "LH peak",
        }),
      ]),
    );
    expect(viewData.personalForecasts?.title).toBe("Personal forecasts");
    expect(viewData.personalForecasts?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "Headache",
          value: "In 1 day",
        }),
      ]),
    );
    expect(viewData.extendedReports?.title).toBe("Extended reports");
    expect(viewData.extendedReports?.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          cycleLengthLabel: expect.stringContaining("Cycle"),
          periodLengthLabel: expect.stringContaining("Period"),
        }),
      ]),
    );
    expect(viewData.premiumLocks).toBeUndefined();
  });

  it("returns premium lock placeholders when entitlements are missing", () => {
    const viewData = buildStatsViewData(
      createProfileRecord(),
      [
        createPeriodRecord("2025-12-01"),
        createPeriodRecord("2025-12-29"),
        createPeriodRecord("2026-01-26"),
        createPeriodRecord("2026-02-23"),
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 17),
    );

    expect(viewData.hasInsights).toBe(true);
    expect(viewData.advancedInsights).toBeUndefined();
    expect(viewData.advancedFertility).toBeUndefined();
    expect(viewData.extendedReports).toBeUndefined();
    expect(viewData.premiumLocks?.advancedInsights?.title).toBe(
      "Advanced insights",
    );
    expect(viewData.premiumLocks?.advancedInsights?.ctaLabel).toBe(
      "Open Ovumcy Cloud",
    );
    expect(viewData.premiumLocks?.advancedFertility?.title).toBe(
      "Advanced fertility",
    );
    expect(viewData.premiumLocks?.extendedReports?.title).toBe(
      "Extended reports",
    );
  });

  describe("free completed-cycle list", () => {
    const starts = [
      "2025-12-01",
      "2025-12-29",
      "2026-01-26",
      "2026-02-23",
      "2026-03-23",
      "2026-04-20",
      "2026-05-18",
    ];
    const noPremium = {
      advancedFertility: false,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    };
    const build = (
      periodStarts: string[],
      features = noPremium,
      options?: { suppressPredictions: boolean },
    ) =>
      buildStatsViewData(
        createProfileRecord(),
        periodStarts.map((date) => createPeriodRecord(date)),
        createDefaultSymptomRecords(),
        new Date(2026, 5, 20),
        "en",
        features,
        options,
      );

    it("lists the latest four completed cycles newest first without premium or comparison wording", () => {
      const viewData = build(starts);

      expect(viewData.extendedReports).toBeUndefined();
      expect(viewData.completedCycleList?.title).toBe("Recent cycles");
      expect(viewData.completedCycleList?.rows.map((row) => row.key)).toEqual([
        "2026-04-20",
        "2026-03-23",
        "2026-02-23",
        "2026-01-26",
      ]);
      expect(viewData.completedCycleList?.rows[0]).toEqual(
        expect.objectContaining({
          cycleLengthLabel: "Cycle 28 d",
          periodLengthLabel: expect.stringMatching(/^Period \d+ d$/),
        }),
      );
      expect(JSON.stringify(viewData.completedCycleList)).not.toMatch(
        /usual pattern|variable pattern/,
      );
    });

    it("yields to the extended reports when they are unlocked", () => {
      const premium = build(starts, { ...noPremium, extendedReports: true });

      expect(premium.extendedReports?.rows[0]?.comparisonLabel).toBeTruthy();
      expect(premium.completedCycleList).toBeUndefined();
    });

    it("is absent below two completed cycles", () => {
      expect(build(starts.slice(0, 1)).completedCycleList).toBeUndefined();
    });

    it("opens at two completed cycles, before the insights gate, as on web", () => {
      const viewData = build(starts.slice(0, 2));

      expect(viewData.hasInsights).toBe(false);
      expect(viewData.emptyState).toBeDefined();
      expect(viewData.completedCycleList?.rows.map((row) => row.key)).toEqual([
        "2025-12-29",
        "2025-12-01",
      ]);
    });

    it("stays visible while predictions are suppressed", () => {
      const viewData = build(starts, noPremium, { suppressPredictions: true });

      expect(viewData.predictionExplanation).toBe("");
      expect(viewData.completedCycleList?.rows).toHaveLength(4);
    });

    // ovumcy-web stats cycle stack "no shift" tag: the cycle 03-23 → 04-20
    // carries 19 flat readings over its 28 days (assessable, no shift).
    describe("no-shift tag", () => {
      const records = [
        ...starts.map((date) => createPeriodRecord(date)),
        ...Array.from({ length: 18 }, (_, offset) => ({
          ...createEmptyDayLogRecord(
            formatLocalDate(addDays(new Date(2026, 2, 24), offset)),
          ),
          bbt: 36.2,
        })),
      ].map((record) =>
        record.date === "2026-03-23" ? { ...record, bbt: 36.2 } : record,
      );
      const view = (trackBBT: boolean, locale = "en", features = noPremium) =>
        buildStatsViewData(
          createProfileRecord({ trackBBT }),
          records,
          createDefaultSymptomRecords(),
          new Date(2026, 5, 20),
          locale,
          features,
        );

      it.each(["en", "de", "fr", "es", "it", "ru"])(
        "tags only the no-shift row and explains it once (%s)",
        (locale) => {
          const list = view(true, locale).completedCycleList;
          const tagged = list?.rows.filter((row) => row.noShiftTag);
          expect(tagged?.map((row) => row.key)).toEqual(["2026-03-23"]);
          expect(tagged?.[0]?.noShiftTag).toBeTruthy();
          expect(tagged?.[0]?.noShiftLabel).toBeTruthy();
          expect(list?.noShiftNote).toBeTruthy();
          if (locale !== "en") {
            expect(list?.noShiftNote).not.toBe(view(true).completedCycleList?.noShiftNote);
          }
        },
      );

      it("pins the English copy and the Russian capitalised address", () => {
        expect(view(true).completedCycleList?.rows[1]?.noShiftTag).toBe("no shift");
        expect(view(true, "ru").completedCycleList?.noShiftNote).toMatch(/Вашей/);
      });

      it("names no temperature verdict while BBT is not tracked", () => {
        const list = view(false).completedCycleList;
        expect(list?.noShiftNote).toBeUndefined();
        expect(list?.rows.some((row) => row.noShiftTag)).toBe(false);
      });

      it("tags the extended reports row too", () => {
        const reports = view(true, "en", { ...noPremium, extendedReports: true })
          .extendedReports;
        expect(
          reports?.rows.filter((row) => row.noShiftTag).map((row) => row.key),
        ).toEqual(["2026-03-23"]);
        expect(reports?.noShiftNote).toBeTruthy();
        expect(view(false, "en", { ...noPremium, extendedReports: true })
          .extendedReports?.noShiftNote).toBeUndefined();
      });
    });
  });

  describe("free history statements", () => {
    const noPremium = {
      advancedFertility: false,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    };
    const startsFor = (lengths: number[]) => {
      const starts = ["2026-01-01"];
      for (const length of lengths) {
        starts.push(
          formatLocalDate(addDays(parseLocalDate(starts.at(-1)!)!, length)),
        );
      }
      return starts;
    };
    const build = (
      lengths: number[],
      extra: DayLogRecord[] = [],
      options?: { suppressPredictions: boolean },
    ) => {
      const starts = startsFor(lengths);
      return buildStatsViewData(
        createProfileRecord({ lastPeriodStart: starts.at(-1)! }),
        [...starts.map((date) => createPeriodRecord(date)), ...extra],
        createDefaultSymptomRecords(),
        new Date(2026, 6, 20),
        "en",
        noPremium,
        options,
      );
    };

    it("states a steady trend and a phase recurrence without premium, also while predictions are suppressed", () => {
      const starts = startsFor([28, 28, 28, 28]);
      const headache = starts.slice(0, 4).map((start, index) => ({
        ...createEmptyDayLogRecord(
          formatLocalDate(addDays(parseLocalDate(start)!, 19)),
        ),
        mood: 3,
        symptomIDs: index < 3 ? ["headache"] : [],
      }));

      for (const options of [undefined, { suppressPredictions: true }]) {
        const viewData = build([28, 28, 28, 28], headache, options);
        expect(viewData.historyStatements?.title).toBe(
          "What your history shows",
        );
        expect(viewData.historyStatements?.items).toEqual([
          {
            key: "cycle_length_trend",
            title:
              "Your cycle length has stayed steady across 4 completed cycles.",
          },
          {
            key: "headache:luteal",
            icon: "🤕",
            title: expect.stringContaining("Headache"),
            detail: "Logged in 3 of 4 recorded phases.",
          },
        ]);
      }
    });

    it("states a shorter trend with its comparison window", () => {
      expect(build([30, 30, 30, 26, 26, 26]).historyStatements?.items).toEqual([
        {
          key: "cycle_length_trend",
          title:
            "Your recent cycles are about 4 days shorter than the earlier ones.",
          detail: "Compared across 6 completed cycles.",
        },
      ]);
    });

    it("states a longer trend", () => {
      expect(build([26, 26, 30, 30]).historyStatements?.items[0]).toEqual({
        key: "cycle_length_trend",
        title: "Your recent cycles are about 4 days longer than the earlier ones.",
        detail: "Compared across 4 completed cycles.",
      });
    });

    it("is absent below three completed cycles", () => {
      expect(build([28, 28]).historyStatements).toBeUndefined();
    });
  });

  it("surfaces the short luteal phase warning in advanced insights when 3+ recent cycles show luteal <10 days", () => {
    const viewData = buildStatsViewData(
      createProfileRecord({ trackCervicalMucus: true }),
      [
        createPeriodRecord("2025-12-01"),
        {
          ...createEmptyDayLogRecord("2025-12-20"),
          lhTest: "peak",
        },
        createPeriodRecord("2025-12-26"),
        {
          ...createEmptyDayLogRecord("2026-01-15"),
          lhTest: "peak",
        },
        createPeriodRecord("2026-01-20"),
        {
          ...createEmptyDayLogRecord("2026-02-09"),
          lhTest: "peak",
        },
        createPeriodRecord("2026-02-14"),
      ],
      createDefaultSymptomRecords(),
      new Date(2026, 2, 4),
      "en",
      {
        advancedFertility: false,
        advancedInsights: true,
        doctorPDF: false,
        extendedReports: false,
        partnerAccess: false,
        reminders: false,
      },
    );

    expect(viewData.advancedInsights?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "short-luteal-warning",
          title: "Short luteal phase",
          tone: "warning",
        }),
      ]),
    );
  });
});

describe("buildStatsViewData short/long completed-cycle notices", () => {
  const SHORT_NOTICE =
    "Several of your recent cycles are shorter than 24 days. Cycles this short are less common — consider discussing them with a health professional.";
  const LONG_NOTICE =
    "Several of your recent cycles are longer than 45 days. Cycles this long are less common and can have many causes — consider discussing them with a health professional.";

  // Builds completed cycles of the given lengths by placing cycle starts that
  // many days apart, beginning at startDate. N lengths => N+1 starts => N
  // completed cycles. lastPeriodStart is pinned to the first start so the
  // profile does not inject a stray cluster start.
  function buildNoticeViewData(
    cycleLengths: number[],
    startDate = "2026-01-01",
  ) {
    const records = [createPeriodRecord(startDate)];
    // UTC-based day stepping so the generated cycle lengths are exact calendar
    // gaps regardless of any DST transition the span happens to cross.
    const [year, month, day] = startDate.split("-").map(Number);
    let cursorMs = Date.UTC(year!, month! - 1, day!);
    for (const length of cycleLengths) {
      cursorMs += length * 24 * 60 * 60 * 1000;
      const iso = new Date(cursorMs).toISOString().slice(0, 10);
      records.push(createPeriodRecord(iso));
    }

    return buildStatsViewData(
      createProfileRecord({ lastPeriodStart: startDate }),
      records,
      createDefaultSymptomRecords(),
      // Late in the year so every generated start is strictly in the past.
      new Date(2026, 11, 31),
    );
  }

  it("shows the short-cycle notice when exactly 3 completed cycles are below 24 days", () => {
    const viewData = buildNoticeViewData([23, 23, 23]);

    expect(viewData.hasInsights).toBe(true);
    expect(viewData.notices).toContain(SHORT_NOTICE);
    expect(viewData.notices).not.toContain(LONG_NOTICE);
  });

  it("does not show the short-cycle notice with only 2 short cycles", () => {
    const viewData = buildNoticeViewData([23, 23]);

    expect(viewData.hasInsights).toBe(false);
    expect(viewData.notices).not.toContain(SHORT_NOTICE);
  });

  it("does not treat a cycle of exactly 24 days as short (strict < threshold)", () => {
    const viewData = buildNoticeViewData([24, 24, 24]);

    expect(viewData.notices).not.toContain(SHORT_NOTICE);
  });

  it("shows the long-cycle notice when 3 completed cycles are above 45 days", () => {
    const viewData = buildNoticeViewData([46, 46, 46]);

    expect(viewData.notices).toContain(LONG_NOTICE);
    expect(viewData.notices).not.toContain(SHORT_NOTICE);
  });

  it("does not treat a cycle of exactly 45 days as long (strict > threshold)", () => {
    const viewData = buildNoticeViewData([45, 45, 45]);

    expect(viewData.notices).not.toContain(LONG_NOTICE);
  });

  it("does not show either notice for a single short cycle among normal cycles", () => {
    // 23-day short cycle followed by three ~28-day cycles: only one short.
    const viewData = buildNoticeViewData([23, 28, 28, 28]);

    expect(viewData.notices).not.toContain(SHORT_NOTICE);
    expect(viewData.notices).not.toContain(LONG_NOTICE);
  });
});

describe("buildStatsViewData active-pregnancy prediction suppression", () => {
  // A period logged AFTER the latest positive test lifts
  // resolvePregnancyPause's own pause (cycle-history-service, untouched) --
  // during an ACTIVE pregnancy that lift is medically wrong, and stats has no
  // dashboard-style mode switch to hide the leak. Mirrors the calendar's
  // lifted-pause fixture: three completed cycles unlock insights, then a
  // positive test (2026-03-20) followed by a logged period (2026-03-25) that
  // re-anchors the projection mid-pregnancy. The varied cycle lengths
  // (26/30/28) force a multi-day next-period window so the unsuppressed
  // prediction explanation is deterministically non-empty; the day-10
  // headache pattern plus BBT/mucus/LH records after the phantom anchor make
  // every gated section render in the unsuppressed regression guard.
  const liftedPauseProfile = createProfileRecord({
    lastPeriodStart: "2025-12-20",
    trackBBT: true,
  });
  const liftedPauseRecords: DayLogRecord[] = [
    createPeriodRecord("2025-12-20"),
    { ...createEmptyDayLogRecord("2025-12-29"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-01-15"),
    { ...createEmptyDayLogRecord("2026-01-24"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-02-14"),
    { ...createEmptyDayLogRecord("2026-02-23"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-03-14"),
    { ...createEmptyDayLogRecord("2026-03-20"), pregnancyTest: "positive" },
    {
      ...createEmptyDayLogRecord("2026-03-25"),
      isPeriod: true,
      cycleStart: true,
      bbt: 36.4,
    },
    { ...createEmptyDayLogRecord("2026-03-26"), bbt: 36.5 },
    {
      ...createEmptyDayLogRecord("2026-03-27"),
      bbt: 36.45,
      cervicalMucus: "eggwhite",
    },
    { ...createEmptyDayLogRecord("2026-03-28"), bbt: 36.6, lhTest: "peak" },
    { ...createEmptyDayLogRecord("2026-03-29"), bbt: 36.55 },
  ];
  const liftedPauseNow = new Date(2026, 2, 29);
  const premiumFeatures = {
    advancedFertility: true,
    advancedInsights: true,
    doctorPDF: false,
    extendedReports: false,
    partnerAccess: false,
    reminders: false,
  };

  it("still renders prediction-bearing sections once the pause lifts and no suppression flag is set (regression guard -- e.g. no active pregnancy)", () => {
    const viewData = buildStatsViewData(
      liftedPauseProfile,
      liftedPauseRecords,
      createDefaultSymptomRecords(),
      liftedPauseNow,
      "en",
      premiumFeatures,
    );

    expect(viewData.hasInsights).toBe(true);
    expect(viewData.bbtTrend?.points).toHaveLength(5);
    expect(viewData.predictionExplanation).toBe(
      "Your cycle length varies, so the next period is shown as a range rather than a single day.",
    );
    expect(viewData.topCards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "mucus-fertility" }),
      ]),
    );
    expect(viewData.personalForecasts?.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "headache" })]),
    );
    expect(viewData.advancedFertility?.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
    );
  });

  it("suppresses prediction-bearing sections for an active pregnancy even after the pause lifts, keeping completed-cycle facts", () => {
    // Sanity check on the fixture itself: cycle-history-service's own pause
    // IS lifted here (this is the exact hole the flag closes on this surface).
    const history = buildCycleHistorySummary(
      liftedPauseProfile,
      liftedPauseRecords,
      liftedPauseNow,
    );
    const projection = buildCurrentCycleProjection(
      liftedPauseProfile,
      history,
      liftedPauseRecords,
      liftedPauseNow,
    );
    expect(projection.isPregnancyPaused).toBe(false);

    const viewData = buildStatsViewData(
      liftedPauseProfile,
      liftedPauseRecords,
      createDefaultSymptomRecords(),
      liftedPauseNow,
      "en",
      premiumFeatures,
      { suppressPredictions: true },
    );

    expect(viewData.bbtTrend).toBeUndefined();
    expect(viewData.predictionExplanation).toBe("");
    expect(viewData.personalForecasts).toBeUndefined();
    expect(viewData.topCards).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "mucus-fertility" }),
      ]),
    );
    const phaseCard = viewData.topCards.find(
      (card) => card.key === "current-phase",
    );
    expect(phaseCard?.value).toContain("Unknown");
    expect(phaseCard?.description).toBeUndefined();
    // Current-cycle fertility signals drop; completed-cycle facts stay.
    expect(viewData.advancedFertility?.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
    );
    expect(viewData.advancedFertility?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "signal-coverage" }),
      ]),
    );
    // Historical facts untouched by suppression -- including the 11-day
    // "cycle" the phantom period closed: logged data stays a fact, only
    // prediction framing is suppressed.
    expect(viewData.hasInsights).toBe(true);
    expect(viewData.trendChart?.points).toHaveLength(4);
    expect(viewData.historyStatements?.items[0]?.key).toBe(
      "cycle_length_trend",
    );
    expect(viewData.predictionDisclaimer).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
  });

  it("suppresses predictions end-to-end via loadStatsScreenState when a pregnancy is active and the pause has lifted", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord(liftedPauseProfile);
    for (const record of liftedPauseRecords) {
      await storage.writeDayLogRecord(record);
    }
    await storage.writePregnancyRecord(
      createPregnancyRecord({
        edd: "2026-12-19",
        eddBasis: "lmp",
        lmpDate: "2026-03-14",
        startedAt: "2026-03-14",
      }),
    );

    const state = await loadStatsScreenState(storage, liftedPauseNow);

    expect(state.viewData.hasInsights).toBe(true);
    expect(state.viewData.bbtTrend).toBeUndefined();
    expect(state.viewData.predictionExplanation).toBe("");
    expect(state.viewData.topCards).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "mucus-fertility" }),
      ]),
    );
    const phaseCard = state.viewData.topCards.find(
      (card) => card.key === "current-phase",
    );
    expect(phaseCard?.description).toBeUndefined();
  });
});

describe("buildStatsViewData day-log pause prediction suppression", () => {
  // The un-lifted counterpart of the fixture above: the same three completed
  // cycles and post-anchor BBT/mucus/LH signals, but the positive test
  // (2026-03-20) is never followed by a logged period, so
  // resolvePregnancyPause's own pause HOLDS. The paused projection
  // deliberately keeps cycleAnchorDate (2026-03-14), which is exactly why the
  // builder must OR the pause into suppression itself: without it the BBT
  // trend/coverline, the mucus peak-fertility card, and the current-cycle
  // fertility signals all kept rendering for a paused owner — e.g. one who
  // logged a positive test but never started (or cannot start) the pregnancy
  // module, so no active record ever covers the gap.
  const activePauseProfile = createProfileRecord({
    lastPeriodStart: "2025-12-20",
    trackBBT: true,
  });
  const activePauseRecords: DayLogRecord[] = [
    createPeriodRecord("2025-12-20"),
    { ...createEmptyDayLogRecord("2025-12-29"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-01-15"),
    { ...createEmptyDayLogRecord("2026-01-24"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-02-14"),
    { ...createEmptyDayLogRecord("2026-02-23"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-03-14"),
    { ...createEmptyDayLogRecord("2026-03-20"), pregnancyTest: "positive" },
    { ...createEmptyDayLogRecord("2026-03-25"), bbt: 36.4 },
    { ...createEmptyDayLogRecord("2026-03-26"), bbt: 36.5 },
    {
      ...createEmptyDayLogRecord("2026-03-27"),
      bbt: 36.45,
      cervicalMucus: "eggwhite",
    },
    { ...createEmptyDayLogRecord("2026-03-28"), bbt: 36.6, lhTest: "peak" },
    { ...createEmptyDayLogRecord("2026-03-29"), bbt: 36.55 },
  ];
  const activePauseNow = new Date(2026, 2, 29);
  const premiumFeatures = {
    advancedFertility: true,
    advancedInsights: true,
    doctorPDF: false,
    extendedReports: false,
    partnerAccess: false,
    reminders: false,
  };

  it("hides BBT trend, the peak-fertility card, and current-cycle fertility signals while the day-log pause is active (no pregnancy record)", () => {
    const history = buildCycleHistorySummary(
      activePauseProfile,
      activePauseRecords,
      activePauseNow,
    );
    const projection = buildCurrentCycleProjection(
      activePauseProfile,
      history,
      activePauseRecords,
      activePauseNow,
    );
    // Fixture sanity: the pause HOLDS and still carries the anchor the gated
    // sections would otherwise render from.
    expect(projection.isPregnancyPaused).toBe(true);
    expect(projection.cycleAnchorDate).toBe("2026-03-14");

    const viewData = buildStatsViewData(
      activePauseProfile,
      activePauseRecords,
      createDefaultSymptomRecords(),
      activePauseNow,
      "en",
      premiumFeatures,
    );

    expect(viewData.hasInsights).toBe(true);
    expect(viewData.bbtTrend).toBeUndefined();
    expect(viewData.topCards).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "mucus-fertility" }),
      ]),
    );
    const phaseCard = viewData.topCards.find(
      (card) => card.key === "current-phase",
    );
    expect(phaseCard?.value).toContain("Unknown");
    expect(phaseCard?.description).toBeUndefined();
    // Current-cycle fertility signals drop; completed-cycle facts stay.
    expect(viewData.advancedFertility?.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
    );
    expect(viewData.advancedFertility?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "signal-coverage" }),
      ]),
    );
    expect(viewData.personalForecasts).toBeUndefined();
    // No predictions to grade while paused (ovumcy-web
    // buildStatsPredictionReliability withholds the card under the pause).
    expect(viewData.topCards).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "prediction-reliability" }),
      ]),
    );
    // The copy split stays: a plain day-log pause keeps its own hint (an
    // active record blanks it — pinned by the suppression describe above).
    expect(viewData.predictionExplanation).toBe(
      "Cycle predictions are paused after a positive pregnancy test. Log a new period to resume them.",
    );
    // Historical facts untouched by suppression.
    expect(viewData.trendChart?.points).toHaveLength(3);
  });

  const positiveTestHint =
    "Cycle predictions are paused after a positive pregnancy test. Log a new period to resume them.";
  const concludedHint =
    "Cycle predictions stay paused until your next period. Log it when it starts to resume them.";

  function buildPaused(endedPregnancies: { endedAt: string | null }[]) {
    return buildStatsViewData(
      activePauseProfile,
      activePauseRecords,
      createDefaultSymptomRecords(),
      activePauseNow,
      "en",
      premiumFeatures,
      { endedPregnancies },
    );
  }

  function createEndedPregnancy(endedAt: string) {
    return {
      ...createPregnancyRecord({
        edd: "2026-11-25",
        eddBasis: "lmp",
        // The last logged cycle start: an earlier LMP would put the logged
        // 2026-02-14 cycle inside the pregnancy.
        lmpDate: "2026-03-14",
        startedAt: "2026-03-20",
      }),
      status: "ended" as const,
      endedAt,
      endReason: "loss" as const,
    };
  }

  async function seedPausedStorage() {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord(activePauseProfile);
    for (const record of activePauseRecords) {
      await storage.writeDayLogRecord(record);
    }
    return storage;
  }

  it("rewords the pause hint when an ended pregnancy concludes the positive test, keeping every suppression", () => {
    const viewData = buildPaused([{ endedAt: "2026-03-28" }]);

    expect(viewData.predictionExplanation).toBe(concludedHint);
    expect(viewData.bbtTrend).toBeUndefined();
    expect(viewData.personalForecasts).toBeUndefined();
    expect(viewData.topCards).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "mucus-fertility" }),
      ]),
    );
    expect(viewData.advancedFertility?.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
    );
  });

  it("keeps the positive-test hint when the test postdates every ended pregnancy", () => {
    expect(buildPaused([{ endedAt: "2026-03-10" }]).predictionExplanation).toBe(
      positiveTestHint,
    );
    expect(buildPaused([{ endedAt: null }]).predictionExplanation).toBe(
      positiveTestHint,
    );
  });

  it("shows the neutral pause hint via loadStatsScreenState after a pregnancy loss", async () => {
    const storage = await seedPausedStorage();
    await storage.writePregnancyRecord(createEndedPregnancy("2026-03-27"));

    const state = await loadStatsScreenState(storage, activePauseNow);

    expect(state.viewData.predictionExplanation).toBe(concludedHint);
    expect(state.viewData.bbtTrend).toBeUndefined();
  });

  it("frames the pause around the first period after birth via loadStatsScreenState while postpartum after the test", async () => {
    const storage = await seedPausedStorage();
    await storage.writePostpartumRecord(
      createPostpartumRecord({ startedAt: "2026-03-28" }),
    );
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    const state = await loadStatsScreenState(storage, activePauseNow);

    expect(state.viewData.predictionExplanation).toBe(postpartumCycleHint);
    expect(state.viewData.bbtTrend).toBeUndefined();
    // Read once, for the pregnancy spans the cycles are filtered by; the hint
    // takes the postpartum birth date and reads no list of its own.
    expect(listPregnancyRecords).toHaveBeenCalledTimes(1);
  });

  it("keeps the positive-test hint via loadStatsScreenState when a postpartum birth predates the test", async () => {
    const storage = await seedPausedStorage();
    // The birth falls on the last cycle start, so no completed cycle holds it.
    await storage.writePostpartumRecord(
      createPostpartumRecord({ startedAt: "2026-03-14" }),
    );

    const state = await loadStatsScreenState(storage, activePauseNow);

    expect(state.viewData.predictionExplanation).toBe(positiveTestHint);
  });

  it("reads the pregnancy records once via loadStatsScreenState when the pause is not active, without the concluded hint", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord(activePauseProfile);
    for (const record of activePauseRecords.filter(
      (record) => record.pregnancyTest !== "positive",
    )) {
      await storage.writeDayLogRecord(record);
    }
    await storage.writePregnancyRecord(createEndedPregnancy("2026-03-27"));
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    const state = await loadStatsScreenState(storage, activePauseNow);

    // Read for the cycle spans on every load (APP-96); the ended record still
    // rewords no hint while nothing is paused.
    expect(listPregnancyRecords).toHaveBeenCalledTimes(1);
    expect(state.viewData.predictionExplanation).not.toBe(concludedHint);
  });
});

const postpartumCycleHint =
  "Your first period after birth may take weeks or months to return, often longer while breastfeeding. Log it when it starts to resume cycle predictions.";

describe("buildStatsViewData postpartum awaiting-cycle suppression", () => {
  // No positive test, so no day-log pause: an LMP-dated pregnancy never sets
  // one. The latest cycle start (2026-03-14) predates the birth, so every
  // current-cycle surface would read the pre-pregnancy anchor.
  const profile = createProfileRecord({
    lastPeriodStart: "2025-12-20",
    trackBBT: true,
  });
  const records: DayLogRecord[] = [
    createPeriodRecord("2025-12-20"),
    { ...createEmptyDayLogRecord("2025-12-29"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-01-15"),
    { ...createEmptyDayLogRecord("2026-01-24"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-02-14"),
    { ...createEmptyDayLogRecord("2026-02-23"), symptomIDs: ["headache"] },
    createPeriodRecord("2026-03-14"),
    { ...createEmptyDayLogRecord("2026-03-25"), bbt: 36.4 },
    { ...createEmptyDayLogRecord("2026-03-26"), bbt: 36.5 },
    {
      ...createEmptyDayLogRecord("2026-03-27"),
      bbt: 36.45,
      cervicalMucus: "eggwhite",
    },
    { ...createEmptyDayLogRecord("2026-03-28"), bbt: 36.6, lhTest: "peak" },
    { ...createEmptyDayLogRecord("2026-03-29"), bbt: 36.55 },
  ];
  const now = new Date(2026, 2, 29);
  const premiumFeatures = {
    advancedFertility: true,
    advancedInsights: true,
    doctorPDF: false,
    extendedReports: false,
    partnerAccess: false,
    reminders: false,
  };

  function build(
    options: Parameters<typeof buildStatsViewData>[6],
    dayLogs: DayLogRecord[] = records,
  ) {
    return buildStatsViewData(
      profile,
      dayLogs,
      createDefaultSymptomRecords(),
      now,
      "en",
      premiumFeatures,
      options,
    );
  }

  function expectCurrentCycleSuppressed(
    viewData: ReturnType<typeof buildStatsViewData>,
  ) {
    expect(viewData.bbtTrend).toBeUndefined();
    expect(viewData.personalForecasts).toBeUndefined();
    expect(viewData.topCards).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "mucus-fertility" }),
      ]),
    );
    expect(
      viewData.topCards.find((card) => card.key === "current-phase")?.value,
    ).toContain("Unknown");
    expect(viewData.advancedFertility?.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
    );
  }

  it("renders the current-cycle sections from this fixture without a postpartum record (regression guard)", () => {
    const viewData = build({});

    expect(viewData.bbtTrend?.points).toHaveLength(5);
    expect(viewData.advancedFertility?.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
    );
    expect(viewData.predictionExplanation).not.toBe(postpartumCycleHint);
  });

  it("suppresses current-cycle sections and shows the first-period-after-birth hint while no cycle start follows the birth", () => {
    const viewData = build({ latestBirthDate: "2026-03-20" });

    expectCurrentCycleSuppressed(viewData);
    expect(viewData.predictionExplanation).toBe(postpartumCycleHint);
    // Completed-cycle facts stay.
    expect(viewData.hasInsights).toBe(true);
    expect(viewData.trendChart?.points).toHaveLength(3);
    expect(viewData.advancedFertility?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "signal-coverage" }),
      ]),
    );
  });

  it("lifts the postpartum gate once a cycle start is logged after the birth", () => {
    const viewData = build({ latestBirthDate: "2026-03-01" });

    expect(viewData.bbtTrend?.points).toHaveLength(5);
    expect(viewData.predictionExplanation).not.toBe(postpartumCycleHint);
  });

  it("keeps the positive-test wording, and the pause, for a positive test logged after the birth", () => {
    const viewData = build({ latestBirthDate: "2026-03-16" }, [
      ...records,
      { ...createEmptyDayLogRecord("2026-03-20"), pregnancyTest: "positive" },
    ]);

    expectCurrentCycleSuppressed(viewData);
    expect(viewData.predictionExplanation).toBe(
      "Cycle predictions are paused after a positive pregnancy test. Log a new period to resume them.",
    );
  });

  it("blanks the hint for an active pregnancy even while postpartum", () => {
    const viewData = build({
      latestBirthDate: "2026-03-20",
      suppressPredictions: true,
    });

    expectCurrentCycleSuppressed(viewData);
    expect(viewData.predictionExplanation).toBe("");
  });

  it("applies the gate end-to-end via loadStatsScreenState for an active postpartum record", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord(profile);
    for (const record of records) {
      await storage.writeDayLogRecord(record);
    }
    await storage.writePostpartumRecord(
      createPostpartumRecord({ startedAt: "2026-03-20" }),
    );

    const state = await loadStatsScreenState(storage, now, "en", premiumFeatures);

    expectCurrentCycleSuppressed(state.viewData);
    expect(state.viewData.predictionExplanation).toBe(postpartumCycleHint);
  });

  it.each([
    ["postpartum never started", [endedPregnancy("birth", "2026-03-20")], []],
    [
      "postpartum ended manually",
      [endedPregnancy("birth", "2026-03-20")],
      [endedPostpartum("2026-03-20")],
    ],
    ["postpartum from a birth date, ended", [], [endedPostpartum("2026-03-20")]],
  ])(
    "keeps the gate end-to-end after a birth with no active postpartum (%s)",
    async (_label, pregnancies, postpartumRecords) => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(profile);
      for (const record of records) {
        await storage.writeDayLogRecord(record);
      }
      for (const record of pregnancies) {
        await storage.writePregnancyRecord(record);
      }
      for (const record of postpartumRecords) {
        await storage.writePostpartumRecord(record);
      }

      const state = await loadStatsScreenState(storage, now, "en", premiumFeatures);

      expectCurrentCycleSuppressed(state.viewData);
      expect(state.viewData.predictionExplanation).toBe(postpartumCycleHint);
    },
  );

  it("leaves stats predictions on after a pregnancy loss", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord(profile);
    for (const record of records) {
      await storage.writeDayLogRecord(record);
    }
    await storage.writePregnancyRecord(endedPregnancy("loss", "2026-03-20"));

    const state = await loadStatsScreenState(storage, now, "en", premiumFeatures);

    expect(state.viewData.predictionExplanation).not.toBe(postpartumCycleHint);
  });
});
