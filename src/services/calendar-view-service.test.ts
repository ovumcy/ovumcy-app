import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createPostpartumRecord } from "../models/postpartum";
import { endedPostpartum, endedPregnancy } from "../test/birth-records";
import { createPregnancyRecord } from "../models/pregnancy";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { completedCycleHistory } from "./__fixtures__/completed-cycles";
import {
  buildCalendarViewData,
  loadCalendarScreenState,
} from "./calendar-view-service";

describe("calendar-view-service", () => {
  it("builds month cells with recorded period and sex markers", () => {
    const viewData = buildCalendarViewData(
      {
        lastPeriodStart: "2026-03-10",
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
        dismissedCalendarPredictionNoticeKey: null,
      },
      [
        {
          date: "2026-03-17",
          isPeriod: true,
          cycleStart: false,
          isUncertain: false,
          flow: "medium",
          mood: 4,
          sexActivity: "protected",
          bbt: 0,
          cervicalMucus: "none",
          lhTest: "none",
          pregnancyTest: "none",
          cycleFactorKeys: [],
          symptomIDs: [],
          notes: "",
        },
      ],
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-17",
    );

    expect(viewData.monthValue).toBe("2026-03");
    expect(viewData.selectedDate).toBe("2026-03-17");
    expect(viewData.predictionDisclaimer).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
    expect(viewData.days).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          date: "2026-03-17",
          isToday: true,
          isSelected: true,
          isPeriod: true,
          hasData: true,
          hasSex: true,
          openEditDirectly: false,
        }),
      ]),
    );
  });

  it("renders a saved future period day as a fact, not a prediction (injected clock)", () => {
    // Future-period invariant: a period row the owner saved for a date after
    // today is a recorded FACT, so the calendar paints it as a period cell with
    // no date guard. Uses an injected clock so it never depends on wall time.
    const now = new Date(2026, 2, 15);
    const futureDate = "2026-03-25";
    const viewData = buildCalendarViewData(
      {
        lastPeriodStart: "2026-03-10",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: false,
        ageGroup: "" as const,
        usageGoal: "health" as const,
        trackBBT: false,
        temperatureUnit: "c" as const,
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: null,
        themeOverride: null,
        dismissedCalendarPredictionNoticeKey: null,
      },
      [{ ...createEmptyDayLogRecord(futureDate), isPeriod: true }],
      now,
      new Date(2026, 2, 1),
      "2026-03-15",
    );

    const futureCell = viewData.days.find((day) => day.date === futureDate);
    expect(futureCell?.isPeriod).toBe(true);
    expect(futureCell?.hasData).toBe(true);
  });

  it("starts the calendar week on the configured first day of the week", () => {
    const profile = {
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "" as const,
      usageGoal: "health" as const,
      trackBBT: false,
      temperatureUnit: "c" as const,
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: null,
      themeOverride: null,
      dismissedCalendarPredictionNoticeKey: null,
    };
    const sunday = buildCalendarViewData(
      { ...profile, firstDayOfWeek: 0 },
      [],
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-17",
    );
    const monday = buildCalendarViewData(
      { ...profile, firstDayOfWeek: 1 },
      [],
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-17",
    );

    expect(sunday.weekdayLabels[0]).toBe("Sun");
    expect(monday.weekdayLabels[0]).toBe("Mon");
    expect(monday.weekdayLabels[6]).toBe("Sun");
    // The grid's first cell shifts to the configured week start.
    expect(sunday.days[0]?.date).not.toBe(monday.days[0]?.date);
  });

  it("paints fertile markers on past completed cycles only when showHistoricalPhases is on", () => {
    const baseProfile = {
      lastPeriodStart: "2026-02-26",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "" as const,
      usageGoal: "health" as const,
      trackBBT: false,
      temperatureUnit: "c" as const,
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: null,
      themeOverride: null,
      dismissedCalendarPredictionNoticeKey: null,
    };
    // Three cycle starts → two completed past cycles (Jan 1→29, Jan 29→Feb 26);
    // the latest start is the current anchor and is painted separately.
    const records = ["2026-01-01", "2026-01-29", "2026-02-26"].map((date) => ({
      ...createEmptyDayLogRecord(date),
      isPeriod: true,
      cycleStart: true,
      flow: "medium" as const,
    }));

    const off = buildCalendarViewData(
      { ...baseProfile, showHistoricalPhases: false },
      records,
      new Date(2026, 2, 10),
      new Date(2026, 0, 1),
      "2026-01-15",
    );
    expect(
      off.days.some(
        (day) => day.date.startsWith("2026-01") && day.hasOvulationMarker,
      ),
    ).toBe(false);

    const on = buildCalendarViewData(
      { ...baseProfile, showHistoricalPhases: true },
      records,
      new Date(2026, 2, 10),
      new Date(2026, 0, 1),
      "2026-01-15",
    );
    expect(
      on.days.some(
        (day) => day.date.startsWith("2026-01") && day.hasOvulationMarker,
      ),
    ).toBe(true);
    expect(
      on.days.some(
        (day) => day.date.startsWith("2026-01") && day.stateKey === "fertility_peak",
      ),
    ).toBe(true);
  });

  // ovumcy-web 0363bed2: the historical pass shades no window or ovulation for
  // a completed cycle whose own dense temperature record shows no shift, and
  // only while BBT is tracked.
  it("paints no historical window on a completed cycle without a temperature shift", () => {
    const profile: ProfileRecord = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-02-26",
      cycleLength: 28,
      periodLength: 5,
      showHistoricalPhases: true,
      trackBBT: true,
    };
    const starts = ["2026-01-01", "2026-01-29", "2026-02-26"].map((date) => ({
      ...createEmptyDayLogRecord(date),
      isPeriod: true,
      cycleStart: true,
      flow: "medium" as const,
    }));
    // 19 flat readings over the 28-day cycle Jan 29 → Feb 26: assessable, no shift.
    const flat = Array.from({ length: 19 }, (_, offset) => ({
      ...createEmptyDayLogRecord(
        `2026-${offset < 3 ? "01" : "02"}-${String(offset < 3 ? 29 + offset : offset - 2).padStart(2, "0")}`,
      ),
      bbt: 36.2,
    }));
    const records = [...starts, ...flat.slice(1)].map((record) =>
      record.date === "2026-01-29" ? { ...record, bbt: 36.2 } : record,
    );
    const markerOn = (owner: ProfileRecord, month: number, date: string) =>
      buildCalendarViewData(
        owner,
        records,
        new Date(2026, 2, 10),
        new Date(2026, month, 1),
        date,
      ).days.find((day) => day.date === date)?.hasOvulationMarker;

    // The first cycle has no temperatures, so it keeps its estimated day.
    expect(markerOn(profile, 0, "2026-01-14")).toBe(true);
    expect(markerOn(profile, 1, "2026-02-11")).toBe(false);
    expect(markerOn({ ...profile, trackBBT: false }, 1, "2026-02-11")).toBe(true);
  });

  it("opens empty days in direct-edit mode while keeping saved days summary-first", () => {
    const viewData = buildCalendarViewData(
      {
        lastPeriodStart: "2026-03-10",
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
        dismissedCalendarPredictionNoticeKey: null,
      },
      [
        {
          ...createEmptyDayLogRecord("2026-03-17"),
          mood: 4,
        },
      ],
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-13",
    );

    const byDate = new Map(viewData.days.map((day) => [day.date, day]));

    expect(byDate.get("2026-03-13")).toEqual(
      expect.objectContaining({
        hasData: false,
        openEditDirectly: true,
      }),
    );
    expect(byDate.get("2026-03-17")).toEqual(
      expect.objectContaining({
        hasData: true,
        openEditDirectly: false,
      }),
    );
  });

  it("builds multi-cycle fertility and prediction states from shared history", () => {
    const profile = {
      lastPeriodStart: "2026-03-14",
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
      dismissedCalendarPredictionNoticeKey: null,
    } as const;
    const createPeriodRecord = (date: string) => ({
      ...createEmptyDayLogRecord(date),
      isPeriod: true,
      cycleStart: true,
      flow: "medium" as const,
    });
    // A fourth start closes the third cycle, the floor the fertility gate asks
    // for before any window is painted.
    const records = [
      ...completedCycleHistory({ currentStart: "2026-01-17", completed: 1 }),
      createPeriodRecord("2026-01-17"),
      createPeriodRecord("2026-02-14"),
      createPeriodRecord("2026-03-14"),
    ];

    const viewData = buildCalendarViewData(
      profile,
      records,
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-17",
    );
    const aprilViewData = buildCalendarViewData(
      profile,
      records,
      new Date(2026, 2, 17),
      new Date(2026, 3, 1),
      "2026-04-11",
    );

    const byDate = new Map(viewData.days.map((day) => [day.date, day]));
    const aprilByDate = new Map(aprilViewData.days.map((day) => [day.date, day]));

    expect(byDate.get("2026-03-14")).toEqual(
      expect.objectContaining({
        stateKey: "period",
        isPeriod: true,
      }),
    );
    expect(byDate.get("2026-03-20")).toEqual(
      expect.objectContaining({
        stateKey: "pre_fertile",
      }),
    );
    expect(byDate.get("2026-03-24")).toEqual(
      expect.objectContaining({
        stateKey: "fertility_edge",
      }),
    );
    expect(byDate.get("2026-03-26")).toEqual(
      expect.objectContaining({
        stateKey: "fertility_peak",
      }),
    );
    expect(byDate.get("2026-03-27")).toEqual(
      expect.objectContaining({
        stateKey: "ovulation",
        hasOvulationMarker: true,
      }),
    );
    expect(aprilByDate.get("2026-04-11")).toEqual(
      expect.objectContaining({
        stateKey: "predicted",
      }),
    );
    expect(byDate.get("2026-03-27")?.accessibilityLabel).toContain("Ovulation");
    // The cycle after the running one (N+1, from 2026-04-11) still carries its
    // window (web chainedFertilityCycles).
    expect(aprilByDate.get("2026-04-24")).toEqual(
      expect.objectContaining({
        stateKey: "ovulation",
        hasOvulationMarker: true,
      }),
    );
    const mayViewData = buildCalendarViewData(
      profile,
      records,
      new Date(2026, 2, 17),
      new Date(2026, 4, 1),
      "2026-05-09",
    );
    const mayByDate = new Map(mayViewData.days.map((day) => [day.date, day]));
    expect(mayByDate.get("2026-05-09")).toEqual(
      expect.objectContaining({
        stateKey: "predicted",
      }),
    );
    // N+2 (from 2026-05-09) keeps its predicted period but no window: each
    // chained cycle widens the error past the window it would name.
    expect(mayByDate.get("2026-05-22")).toEqual(
      expect.objectContaining({
        stateKey: "neutral",
        hasOvulationMarker: false,
      }),
    );
    expect(
      mayViewData.days
        .filter((day) => day.date >= "2026-05-09")
        .filter((day) =>
          ["pre_fertile", "fertility_edge", "fertility_peak", "ovulation", "ovulation_tentative"].includes(
            day.stateKey,
          ),
        ),
    ).toEqual([]);
    expect(aprilViewData.legend).toEqual(
      expect.objectContaining({
        guide: expect.any(String),
        meaningTitle: expect.any(String),
        markersTitle: expect.any(String),
      }),
    );
  });

  it("keeps a single settings-backed ovulation marker after nearby period logs", () => {
    const profile = {
      lastPeriodStart: "2026-03-24",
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
      dismissedCalendarPredictionNoticeKey: null,
    } as const;
    const records = [
      ...completedCycleHistory({ currentStart: "2026-03-01", completed: 3 }),
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        isPeriod: true,
      },
      {
        ...createEmptyDayLogRecord("2026-03-02"),
        isPeriod: true,
      },
      {
        ...createEmptyDayLogRecord("2026-03-03"),
        isPeriod: true,
      },
      {
        ...createEmptyDayLogRecord("2026-03-24"),
        isPeriod: true,
      },
    ];

    const aprilViewData = buildCalendarViewData(
      profile,
      records,
      new Date(2026, 2, 24),
      new Date(2026, 3, 1),
      "2026-04-01",
    );

    expect(
      aprilViewData.days.filter((day) => day.hasOvulationMarker).map((day) => day.date),
    ).toEqual(["2026-04-06"]);
  });

  it("marks the predicted ovulation day as tentative when BBT shows no thermal shift", () => {
    const profile = {
      lastPeriodStart: "2026-03-10",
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
      dismissedCalendarPredictionNoticeKey: null,
    } as const;
    const flatBBTRecords = Array.from({ length: 14 }, (_, offset) => ({
      ...createEmptyDayLogRecord(
        `2026-03-${String(10 + offset).padStart(2, "0")}`,
      ),
      bbt: 36.4,
    }));
    const records = [
      ...completedCycleHistory({ currentStart: "2026-03-10" }),
      { ...flatBBTRecords[0]!, isPeriod: true, cycleStart: true, flow: "medium" as const },
      ...flatBBTRecords.slice(1),
    ];

    const viewData = buildCalendarViewData(
      profile,
      records,
      new Date(2026, 2, 25),
      new Date(2026, 2, 1),
      "2026-03-25",
    );

    const ovulationDay = viewData.days.find(
      (day) => day.date === "2026-03-23",
    );
    expect(ovulationDay).toEqual(
      expect.objectContaining({
        stateKey: "ovulation_tentative",
        hasTentativeOvulationMarker: true,
        hasOvulationMarker: false,
      }),
    );
  });

  it("moves the current ovulation day and fertile window onto a sustained thermal shift", () => {
    const profile = {
      lastPeriodStart: "2026-03-10",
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
      dismissedCalendarPredictionNoticeKey: null,
    } as const;
    // A canonical "3-over-6" shift: six coverline days at 36.4 then a 3-day
    // elevated streak 03-16..03-18, so the shift confirms ovulation on 03-15.
    // The solid marker and the window follow it (ovumcy-web
    // ResolveConfirmedCycleStats): [03-10, 03-15] clamped to the cycle start,
    // and the projected 03-23 keeps neither a solid nor a tentative marker.
    const records = [
      ...completedCycleHistory({ currentStart: "2026-03-10" }),
      {
        ...createEmptyDayLogRecord("2026-03-10"),
        isPeriod: true,
        cycleStart: true,
        flow: "medium" as const,
        bbt: 36.4,
      },
      { ...createEmptyDayLogRecord("2026-03-11"), bbt: 36.4 },
      { ...createEmptyDayLogRecord("2026-03-12"), bbt: 36.4 },
      { ...createEmptyDayLogRecord("2026-03-13"), bbt: 36.4 },
      { ...createEmptyDayLogRecord("2026-03-14"), bbt: 36.4 },
      { ...createEmptyDayLogRecord("2026-03-15"), bbt: 36.4 },
      { ...createEmptyDayLogRecord("2026-03-16"), bbt: 36.7 },
      { ...createEmptyDayLogRecord("2026-03-17"), bbt: 36.7 },
      { ...createEmptyDayLogRecord("2026-03-18"), bbt: 36.7 },
    ];

    const viewData = buildCalendarViewData(
      profile,
      records,
      new Date(2026, 2, 18),
      new Date(2026, 2, 1),
      "2026-03-18",
    );

    const stateOf = (date: string) =>
      viewData.days.find((day) => day.date === date)?.stateKey;
    const currentCycle = Array.from({ length: 19 }, (_, offset) =>
      `2026-03-${String(10 + offset).padStart(2, "0")}`,
    );
    expect(currentCycle.map((date) => [date, stateOf(date)])).toEqual([
      ["2026-03-10", "period"],
      ["2026-03-11", "fertility_edge"],
      ["2026-03-12", "fertility_edge"],
      ["2026-03-13", "fertility_peak"],
      ["2026-03-14", "fertility_peak"],
      ["2026-03-15", "ovulation"],
      ...currentCycle.slice(6).map((date) => [date, "neutral"]),
    ]);
    expect(viewData.days.find((day) => day.date === "2026-03-23")).toEqual(
      expect.objectContaining({
        hasOvulationMarker: false,
        hasTentativeOvulationMarker: false,
      }),
    );
  });

  it("adds an approximate prediction notice when irregular cycle mode is enabled", () => {
    const viewData = buildCalendarViewData(
      {
        lastPeriodStart: "2026-03-14",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: true,
        unpredictableCycle: false,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: false,
        temperatureUnit: "c",
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: null,
        themeOverride: null,
        dismissedCalendarPredictionNoticeKey: null,
      },
      [],
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-17",
    );

    expect(viewData.isPredictionDisabled).toBe(false);
    expect(viewData.predictionNotice).toEqual({
      dismissalScope: "persistent",
      dismissLabel: "Dismiss notice",
      key: "calendar_irregular_prediction_notice_v1",
      message:
        "Irregular cycle mode is on. Ovumcy still shows predictions here, but they should be read as approximate guidance rather than exact dates.",
    });
  });

  it("shows a facts-only notice when unpredictable cycle mode disables calendar predictions", () => {
    const viewData = buildCalendarViewData(
      {
        lastPeriodStart: "2026-03-14",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: true,
        unpredictableCycle: true,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: false,
        temperatureUnit: "c",
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: null,
        themeOverride: null,
        dismissedCalendarPredictionNoticeKey: null,
      },
      [],
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-17",
    );

    expect(viewData.isPredictionDisabled).toBe(true);
    expect(viewData.predictionNotice).toEqual({
      dismissalScope: "persistent",
      dismissLabel: "Dismiss notice",
      key: "calendar_unpredictable_prediction_notice_v1",
      message:
        "Facts-only mode is on. Calendar predictions are off, so this screen shows recorded facts and saved markers only.",
    });
  });

  it("hides a prediction notice after the matching mode notice was dismissed", () => {
    const viewData = buildCalendarViewData(
      {
        lastPeriodStart: "2026-03-14",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: true,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: false,
        temperatureUnit: "c",
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: null,
        themeOverride: null,
        dismissedCalendarPredictionNoticeKey:
          "calendar_unpredictable_prediction_notice_v1",
      },
      [],
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-17",
    );

    expect(viewData.predictionNotice).toBeNull();
  });

  it("keeps the last recorded period start visible in calendar history even without a stored day-log row", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-02-08",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: false,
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
      dismissedCalendarPredictionNoticeKey: null,
    });
    for (const record of completedCycleHistory({ currentStart: "2026-02-08" })) {
      await storage.writeDayLogRecord(record);
    }

    // Cycle day 22 of the logged cycle: inside its length, so the projected
    // ovulation still paints (past length + 7 every prediction cell is withheld).
    const state = await loadCalendarScreenState(
      storage,
      new Date(2026, 2, 1),
      "2026-02",
      "2026-02-08",
    );
    const byDate = new Map(state.viewData.days.map((day) => [day.date, day]));

    expect(byDate.get("2026-02-08")).toEqual(
      expect.objectContaining({
        stateKey: "period",
        isPeriod: true,
        hasData: true,
      }),
    );
    expect(byDate.get("2026-02-21")).toEqual(
      expect.objectContaining({
        stateKey: "ovulation",
        hasOvulationMarker: true,
      }),
    );
    expect(state.selectedRecord).toEqual(
      expect.objectContaining({
        date: "2026-02-08",
        cycleStart: true,
        isPeriod: true,
      }),
    );
  });

  it("paints the missed period in the late week and no prediction past the overdue gate", () => {
    // Anchor 2026-02-01, len 28: the running cycle's period was due
    // 2026-03-01. On raw cycle day 33 (2026-03-05, <= 28 + 7) the grid still
    // paints that missed period (web appendPredictedCycles from
    // stats.NextPeriodStart). On raw day 53 (2026-03-25, > 28 + 7) web's grid
    // returns empty prediction maps (calendar_days.go, PredictionsSuppressed /
    // DashboardCycleOverdue): no predicted, fertile or ovulation cell remains,
    // while a logged period day keeps its recorded state. The logged bleeding
    // is marked uncertain so it opens no new cycle start.
    const profile = {
      lastPeriodStart: "2026-02-01",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: false,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "" as const,
      usageGoal: "health" as const,
      trackBBT: false,
      temperatureUnit: "c" as const,
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: null,
      themeOverride: null,
      dismissedCalendarPredictionNoticeKey: null,
    };
    const records: DayLogRecord[] = [
      {
        ...createEmptyDayLogRecord("2026-03-20"),
        isPeriod: true,
        cycleStart: true,
        isUncertain: true,
      },
    ];

    const lateWeek = buildCalendarViewData(
      profile,
      [],
      new Date(2026, 2, 5),
      new Date(2026, 2, 1),
      "2026-03-05",
    );
    expect(lateWeek.days.find((day) => day.date === "2026-03-01")).toEqual(
      expect.objectContaining({ stateKey: "predicted" }),
    );
    // Web ProjectionChainSuppressed: past the cycle length only the running
    // cycle's own period is drawn — no cycle chained from the missed start
    // (2026-03-29) and no fertile window or ovulation day.
    expect(
      lateWeek.days
        .filter((day) => day.stateKey === "predicted")
        .map((day) => day.date),
    ).toEqual(["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05"]);
    expect(
      lateWeek.days.filter((day) =>
        ["pre_fertile", "fertility_edge", "fertility_peak", "ovulation", "ovulation_tentative"].includes(
          day.stateKey,
        ),
      ),
    ).toEqual([]);
    expect(lateWeek.days.some((day) => day.hasOvulationMarker === true)).toBe(false);
    // With historical phases on, the running cycle still carries no window.
    const lateWeekHistorical = buildCalendarViewData(
      { ...profile, showHistoricalPhases: true, trackBBT: true },
      [],
      new Date(2026, 2, 5),
      new Date(2026, 2, 1),
      "2026-03-05",
    );
    expect(
      lateWeekHistorical.days
        .filter((day) => day.stateKey !== "neutral" && day.stateKey !== "predicted")
        .map((day) => day.stateKey),
    ).toEqual([]);

    const overdue = buildCalendarViewData(
      profile,
      records,
      new Date(2026, 2, 25),
      new Date(2026, 2, 1),
      "2026-03-25",
    );
    const predictionStates: string[] = [
      "predicted",
      "pre_fertile",
      "fertility_edge",
      "fertility_peak",
      "ovulation",
      "ovulation_tentative",
    ];
    const predictedDays = overdue.days
      .filter((day) => predictionStates.includes(day.stateKey))
      .map((day) => day.date);
    expect(predictedDays).toEqual([]);
    expect(overdue.days.some((day) => day.hasOvulationMarker === true)).toBe(false);
    expect(
      overdue.days.some((day) => day.hasTentativeOvulationMarker === true),
    ).toBe(false);
    expect(overdue.days.find((day) => day.date === "2026-03-20")).toEqual(
      expect.objectContaining({ stateKey: "period" }),
    );
  });

  it("keeps a BBT-confirmed ovulation day past the overdue gate and no other prediction", () => {
    // Web calendar_days.go ConfirmedCurrentCycleOvulation: the day before a
    // sustained thermal shift is an observation, so it stays on the grid when
    // the overdue gate (raw cycle day 40 > 28 + 7) withholds every projection.
    // It needs one completed cycle behind it (web ConfirmedOvulationWithheld);
    // the history here gives the running cycle three.
    const profile = {
      lastPeriodStart: "2026-02-01",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: false,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "" as const,
      usageGoal: "health" as const,
      trackBBT: true,
      temperatureUnit: "c" as const,
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: null,
      themeOverride: null,
      dismissedCalendarPredictionNoticeKey: null,
    };
    const history = completedCycleHistory({ currentStart: "2026-02-01" });
    const cycleRecords: DayLogRecord[] = [
      {
        ...createEmptyDayLogRecord("2026-02-01"),
        isPeriod: true,
        cycleStart: true,
        flow: "medium",
      },
      ...["08", "09", "10", "11", "12", "13"].map((day) => ({
        ...createEmptyDayLogRecord(`2026-02-${day}`),
        bbt: 36.4,
      })),
      ...["14", "15", "16"].map((day) => ({
        ...createEmptyDayLogRecord(`2026-02-${day}`),
        bbt: 36.7,
      })),
    ];
    const records = [...history, ...cycleRecords];

    const viewData = buildCalendarViewData(
      profile,
      records,
      new Date(2026, 2, 12),
      new Date(2026, 1, 1),
      "2026-03-12",
    );

    expect(
      viewData.days.filter((day) => day.hasOvulationMarker === true).map((day) => day.date),
    ).toEqual(["2026-02-13"]);
    expect(
      viewData.days.filter((day) =>
        ["predicted", "pre_fertile", "fertility_edge", "fertility_peak", "ovulation_tentative"].includes(
          day.stateKey,
        ),
      ),
    ).toEqual([]);

    // The gate's other suppression signals still withhold the marker.
    const unpredictable = buildCalendarViewData(
      { ...profile, unpredictableCycle: true },
      records,
      new Date(2026, 2, 12),
      new Date(2026, 1, 1),
      "2026-03-12",
    );
    expect(unpredictable.days.some((day) => day.hasOvulationMarker === true)).toBe(false);

    // Without a sustained thermal shift no marker is named.
    const noShift = buildCalendarViewData(
      profile,
      [...history, ...cycleRecords.slice(0, 7)],
      new Date(2026, 2, 12),
      new Date(2026, 1, 1),
      "2026-03-12",
    );
    expect(noShift.days.some((day) => day.hasOvulationMarker === true)).toBe(false);
  });

  it("lists every logged field as a day-card row in the web summary order", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-14",
      temperatureUnit: "f",
      trackLHTest: true,
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-17"),
      isPeriod: true,
      flow: "medium",
      sexActivity: "protected",
      bbt: 36.5,
      cervicalMucus: "creamy",
      lhTest: "peak",
      pregnancyTest: "negative",
      cycleFactorKeys: ["stress"],
      symptomIDs: [],
      notes: "  a note  ",
    });

    const today = await loadCalendarScreenState(
      storage,
      new Date(2026, 2, 17),
      "2026-03",
      "2026-03-17",
    );
    const summary = today.selectedDaySummary;

    expect(summary.kicker).toBe("Today · Daily log");
    expect(summary.stateTone).toBe("period");
    expect(summary.dateLabel).toBe("Tuesday, March 17");
    expect(summary.summaryRows.map((row) => row.key)).toEqual([
      "period",
      "flow",
      "mood",
      "symptoms",
      "cycleFactors",
      "sex",
      "bbt",
      "mucusAppearance",
      "lhTest",
      "pregnancyTest",
      "notes",
    ]);
    const byKey = new Map(summary.summaryRows.map((row) => [row.key, row]));
    expect(byKey.get("bbt")?.value).toBe("97.7 °F");
    expect(byKey.get("notes")?.value).toBe("a note");
    expect(byKey.get("mood")?.moodLevel).toBeUndefined();
    expect(byKey.get("cycleFactors")?.items).toEqual([
      expect.objectContaining({ key: "stress" }),
    ]);

    const predicted = await loadCalendarScreenState(
      storage,
      new Date(2026, 2, 17),
      "2026-04",
      "2026-04-12",
    );
    expect(predicted.selectedDaySummary.stateTone).toBe("predicted");
    expect(predicted.selectedDaySummary.kicker).toBe("Daily log");

    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-18"),
      mucusSensation: "moist",
      mucusAppearance: "stretchy",
      pregnancyTest: "unknown-value" as never,
    });
    const mucus = await loadCalendarScreenState(
      storage,
      new Date(2026, 2, 18),
      "2026-03",
      "2026-03-18",
    );
    const mucusRows = new Map(
      mucus.selectedDaySummary.summaryRows.map((row) => [row.key, row.value]),
    );
    expect(mucusRows.has("mucusSensation")).toBe(true);
    expect(mucusRows.has("mucusAppearance")).toBe(true);
  });

  it("explains saved markers separately from the selected day meaning", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-14",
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
      dismissedCalendarPredictionNoticeKey: null,
    });
    await storage.writeDayLogRecord({
      date: "2026-03-20",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none",
      mood: 4,
      sexActivity: "protected",
      bbt: 0,
      cervicalMucus: "none",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    });
    for (const record of completedCycleHistory({ currentStart: "2026-03-14" })) {
      await storage.writeDayLogRecord(record);
    }

    const state = await loadCalendarScreenState(
      storage,
      new Date(2026, 2, 17),
      "2026-03",
      "2026-03-20",
    );

    expect(state.selectedDaySummary.stateSummary.value).toBe(
      "Before the fertile window (estimate)",
    );
    expect(state.selectedDaySummary.stateTone).toBe("neutral");
    expect(state.selectedDaySummary.kicker).toBe("Daily log");
    expect(state.selectedDaySummary.summaryRows.map((row) => row.key)).toEqual([
      "period",
      "mood",
      "symptoms",
      "sex",
    ]);
    expect(state.selectedDaySummary.summaryRows[1]).toEqual(
      expect.objectContaining({ moodLevel: 4 }),
    );
  });

  it("hides predicted period and fertility cells when pregnancy predictions are paused", () => {
    const viewData = buildCalendarViewData(
      {
        lastPeriodStart: "2026-03-01",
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
        dismissedCalendarPredictionNoticeKey: null,
      },
      [
        {
          ...createEmptyDayLogRecord("2026-03-01"),
          isPeriod: true,
          cycleStart: true,
          flow: "medium",
        },
        {
          ...createEmptyDayLogRecord("2026-04-05"),
          pregnancyTest: "positive",
        },
      ],
      new Date(2026, 3, 10),
      new Date(2026, 3, 1),
      "2026-04-10",
    );

    const predictionStates: string[] = [
      "predicted",
      "pre_fertile",
      "fertility_edge",
      "fertility_peak",
      "ovulation",
      "ovulation_tentative",
    ];
    const predictedDay = viewData.days.find((day) =>
      predictionStates.includes(day.stateKey),
    );
    const tentativeDay = viewData.days.find(
      (day) => day.hasTentativeOvulationMarker === true,
    );
    expect(predictedDay).toBeUndefined();
    expect(tentativeDay).toBeUndefined();
  });

  // Shared literal for the storage-backed (loadCalendarScreenState) tests below,
  // mirroring the inline profile objects used throughout this file but factored
  // out because this block exercises many small variations of it.
  function baseStorageProfile(overrides: Record<string, unknown> = {}) {
    return {
      lastPeriodStart: null as string | null,
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "" as const,
      usageGoal: "health" as const,
      trackBBT: false,
      temperatureUnit: "c" as const,
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: null,
      themeOverride: null,
      dismissedCalendarPredictionNoticeKey: null,
      ...overrides,
    };
  }

  describe("selected-day summary hints per state key (loadCalendarScreenState, previously only asserted via day cells)", () => {
    it("surfaces the fertility-edge, fertility-peak, and ovulation hints on the selected day summary", async () => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(
        baseStorageProfile({ lastPeriodStart: "2026-03-14" }),
      );
      for (const date of ["2026-01-17", "2026-02-14", "2026-03-14"]) {
        await storage.writeDayLogRecord({
          ...createEmptyDayLogRecord(date),
          isPeriod: true,
          cycleStart: true,
          flow: "medium",
        });
      }
      for (const record of completedCycleHistory({ currentStart: "2026-01-17", completed: 1 })) {
        await storage.writeDayLogRecord(record);
      }

      const edge = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 17),
        "2026-03",
        "2026-03-24",
      );
      expect(edge.selectedDaySummary.stateSummary).toEqual({
        hint: "This day falls within the estimated fertile window.",
        label: "What this day means",
        value: "Fertile window (estimate)",
      });

      const peak = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 17),
        "2026-03",
        "2026-03-26",
      );
      expect(peak.selectedDaySummary.stateSummary).toEqual({
        hint: "This day is one of the days just before the estimated ovulation day.",
        label: "What this day means",
        value: "Days before ovulation (estimate)",
      });

      const ovulation = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 17),
        "2026-03",
        "2026-03-27",
      );
      expect(ovulation.selectedDaySummary.stateSummary).toEqual({
        hint: "This is the predicted ovulation day based on the current cycle model.",
        label: "What this day means",
        value: "Ovulation day (estimate)",
      });
      expect(edge.selectedDaySummary.stateTone).toBe("fertile");
      expect(peak.selectedDaySummary.stateTone).toBe("fertile");
      expect(ovulation.selectedDaySummary.stateTone).toBe("fertile");
    });

    it("surfaces the tentative-ovulation hint when BBT shows no thermal shift", async () => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(
        baseStorageProfile({ lastPeriodStart: "2026-03-10", trackBBT: true }),
      );
      for (let offset = 0; offset < 14; offset += 1) {
        const date = `2026-03-${String(10 + offset).padStart(2, "0")}`;
        await storage.writeDayLogRecord({
          ...createEmptyDayLogRecord(date),
          bbt: 36.4,
          ...(offset === 0
            ? { isPeriod: true, cycleStart: true, flow: "medium" as const }
            : {}),
        });
      }
      for (const record of completedCycleHistory({ currentStart: "2026-03-10" })) {
        await storage.writeDayLogRecord(record);
      }

      const state = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 25),
        "2026-03",
        "2026-03-23",
      );
      expect(state.selectedDaySummary.stateSummary).toEqual({
        hint: "This is a possible ovulation day without temperature confirmation.",
        label: "What this day means",
        value: "Possible ovulation day",
      });
    });

    it("falls back to the logged-entry hint for a plain data day with no special prediction state", async () => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(
        baseStorageProfile({ lastPeriodStart: "2026-03-14" }),
      );
      // 2026-04-05 sits in the luteal gap after ovulation (03-27) and before the
      // next predicted period (04-11 = anchor + 28) -- no period/fertile/
      // ovulation markers apply, but the day still has logged data (a mood entry).
      await storage.writeDayLogRecord({
        ...createEmptyDayLogRecord("2026-04-05"),
        mood: 3,
      });

      const state = await loadCalendarScreenState(
        storage,
        new Date(2026, 3, 5),
        "2026-04",
        "2026-04-05",
      );
      expect(state.selectedDaySummary.stateSummary).toEqual({
        hint: "You already saved a local entry for this day.",
        label: "What this day means",
        value: "Logged entry",
      });
    });

    it("returns a neutral, no-data summary and an empty synthetic record when the selected date is outside the rendered grid", async () => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(
        baseStorageProfile({ lastPeriodStart: "2026-03-14" }),
      );

      const state = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 17),
        "2026-03",
        "2026-09-15",
      );
      expect(state.selectedDaySummary.stateTone).toBe("none");
      expect(state.selectedDaySummary.stateSummary).toEqual({
        hint: "No recorded or predicted event is attached to this day yet.",
        label: "What this day means",
        value: "-",
      });
      // resolveCalendarVisibleRecord falls back to an empty synthetic record
      // (no stored day-log row for a date this far outside the loaded range).
      expect(state.selectedRecord).toEqual(
        expect.objectContaining({ date: "2026-09-15", isPeriod: false, mood: 0 }),
      );
    });

    it("falls back to the raw string as the date label when selectedDate is not a valid calendar date", async () => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(
        baseStorageProfile({ lastPeriodStart: "2026-03-14" }),
      );

      const state = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 17),
        "2026-03",
        "not-a-real-date",
      );
      expect(state.selectedDaySummary.dateLabel).toBe("not-a-real-date");
    });

    it("adds the year to the day heading only for a day outside today's year", async () => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(
        baseStorageProfile({ lastPeriodStart: "2026-03-14" }),
      );

      const state = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 17),
        "2025-12",
        "2025-12-18",
      );
      expect(state.selectedDaySummary.dateLabel).toBe("Thursday, December 18, 2025");
    });
  });

  describe("loadCalendarScreenState defaults when monthValue/selectedDate are omitted or malformed", () => {
    it("falls back to the current month and today's date when monthValue/selectedDate are omitted", async () => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(baseStorageProfile());

      const state = await loadCalendarScreenState(storage, new Date(2026, 5, 15));
      expect(state.viewData.monthValue).toBe("2026-06");
      expect(state.viewData.selectedDate).toBe("2026-06-15");
    });

    it("falls back to the current month for a syntactically malformed or a semantically invalid monthValue", async () => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord(baseStorageProfile());
      const now = new Date(2026, 5, 15);

      const malformed = await loadCalendarScreenState(storage, now, "not-a-month");
      expect(malformed.viewData.monthValue).toBe("2026-06");

      // "2026-13" matches the YYYY-MM shape but month 13 does not exist; the
      // rolled-over Date disagrees with the requested year/month and is rejected.
      const invalidMonth = await loadCalendarScreenState(storage, now, "2026-13");
      expect(invalidMonth.viewData.monthValue).toBe("2026-06");
    });
  });

  describe("empty/degenerate cycle-math edge cases in calendar prediction painting", () => {
    it("shows no predicted, fertile, or ovulation markers for a brand-new profile with no logged periods", () => {
      const viewData = buildCalendarViewData(
        baseStorageProfile({ lastPeriodStart: null }),
        [],
        new Date(2026, 2, 17),
        new Date(2026, 2, 1),
        "2026-03-17",
      );

      const predictionStates: string[] = [
        "predicted",
        "pre_fertile",
        "fertility_edge",
        "fertility_peak",
        "ovulation",
        "ovulation_tentative",
      ];
      expect(viewData.days.every((day) => !predictionStates.includes(day.stateKey))).toBe(
        true,
      );
      expect(
        viewData.days.every(
          (day) => !day.hasOvulationMarker && !day.hasTentativeOvulationMarker,
        ),
      ).toBe(true);
    });

    it("paints only the recorded period -- no fertility or ovulation markers -- when the cycle length is too short to place ovulation", () => {
      const profile = baseStorageProfile({
        lastPeriodStart: "2026-01-21",
        cycleLength: 10,
      });
      const records = [
        {
          ...createEmptyDayLogRecord("2026-01-21"),
          isPeriod: true,
          cycleStart: true,
          flow: "medium" as const,
        },
      ];

      const viewData = buildCalendarViewData(
        profile,
        records,
        new Date(2026, 0, 25),
        new Date(2026, 0, 1),
        "2026-01-25",
      );

      const fertilityStates: string[] = [
        "pre_fertile",
        "fertility_edge",
        "fertility_peak",
        "ovulation",
        "ovulation_tentative",
      ];
      expect(viewData.days.some((day) => fertilityStates.includes(day.stateKey))).toBe(
        false,
      );
      expect(viewData.days.find((day) => day.date === "2026-01-21")).toEqual(
        expect.objectContaining({ stateKey: "period", isPeriod: true }),
      );
    });

    it("paints no pre-fertile gap when the logged period consumes every day before the fertility window opens", () => {
      const profile = baseStorageProfile({
        lastPeriodStart: "2026-01-01",
        cycleLength: 20,
        periodLength: 10,
      });
      const records = [
        {
          ...createEmptyDayLogRecord("2026-01-01"),
          isPeriod: true,
          cycleStart: true,
          flow: "medium" as const,
        },
      ];

      const viewData = buildCalendarViewData(
        profile,
        records,
        new Date(2026, 0, 5),
        new Date(2026, 0, 1),
        "2026-01-05",
      );

      expect(viewData.days.some((day) => day.stateKey === "pre_fertile")).toBe(false);
    });
  });

  // A period logged AFTER the latest positive test lifts
  // resolvePregnancyPause's own pause (cycle-history-service, untouched) --
  // during an ACTIVE pregnancy that lift is medically wrong. This fixture is
  // the same shape as the "hides predicted period..." test above, plus one
  // more logged period (2026-04-08) dated after the positive test.
  const liftedPauseProfile: ProfileRecord = {
    lastPeriodStart: "2026-03-01",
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
    dismissedCalendarPredictionNoticeKey: null,
  };
  // Two cycles before 2026-03-01 plus the one the 04-08 period closes give the
  // three the fertility gate asks for, so the lifted-pause grid has a window to
  // paint and the active-pregnancy suppression below is not vacuous.
  const liftedPauseRecords: DayLogRecord[] = [
    ...completedCycleHistory({ currentStart: "2026-03-01", completed: 2 }),
    {
      ...createEmptyDayLogRecord("2026-03-01"),
      isPeriod: true,
      cycleStart: true,
    },
    { ...createEmptyDayLogRecord("2026-04-05"), pregnancyTest: "positive" },
    {
      ...createEmptyDayLogRecord("2026-04-08"),
      isPeriod: true,
      cycleStart: true,
    },
  ];
  const predictionStateKeys = [
    "predicted",
    "pre_fertile",
    "fertility_edge",
    "fertility_peak",
    "ovulation",
    "ovulation_tentative",
  ];

  it("paints predictions normally once the pause lifts and no suppression flag is set (regression guard -- e.g. no active pregnancy)", () => {
    const viewData = buildCalendarViewData(
      liftedPauseProfile,
      liftedPauseRecords,
      new Date(2026, 3, 10),
      new Date(2026, 3, 1),
      "2026-04-10",
    );

    expect(
      viewData.days.some((day) => predictionStateKeys.includes(day.stateKey)),
    ).toBe(true);
  });

  it("suppresses prediction cells for an active pregnancy even after the pause lifts, while still painting the logged period", () => {
    const viewData = buildCalendarViewData(
      liftedPauseProfile,
      liftedPauseRecords,
      new Date(2026, 3, 10),
      new Date(2026, 3, 1),
      "2026-04-10",
      "en",
      { suppressPredictions: true },
    );

    expect(
      viewData.days.some((day) => predictionStateKeys.includes(day.stateKey)),
    ).toBe(false);
    const loggedPeriodDay = viewData.days.find(
      (day) => day.date === "2026-04-08",
    );
    expect(loggedPeriodDay?.stateKey).toBe("period");
    expect(loggedPeriodDay?.isPeriod).toBe(true);
  });

  it("suppresses predictions end-to-end via loadCalendarScreenState when a pregnancy is active and the pause has lifted", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writePregnancyRecord(
      createPregnancyRecord({
        edd: "2027-01-15",
        eddBasis: "lmp",
        lmpDate: "2026-04-01",
        startedAt: "2026-04-01",
      }),
    );
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-04-05"),
      pregnancyTest: "positive",
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-04-08"),
      isPeriod: true,
      cycleStart: true,
    });

    const state = await loadCalendarScreenState(
      storage,
      new Date(2026, 3, 10),
      "2026-04",
      "2026-04-10",
    );

    expect(
      state.viewData.days.some((day) =>
        predictionStateKeys.includes(day.stateKey),
      ),
    ).toBe(false);
  });

  it("shows a session-scoped pregnancy-paused notice when an active pregnancy suppresses predictions", () => {
    const viewData = buildCalendarViewData(
      liftedPauseProfile,
      liftedPauseRecords,
      new Date(2026, 3, 10),
      new Date(2026, 3, 1),
      "2026-04-10",
      "en",
      { suppressPredictions: true },
    );

    expect(viewData.predictionNotice).toEqual({
      dismissalScope: "session",
      dismissLabel: "Dismiss notice",
      key: "calendar_pregnancy_paused_prediction_notice_v1",
      message:
        "Pregnancy tracking is active. Calendar predictions are paused, so this screen shows recorded facts and saved markers only.",
    });
  });

  it("keeps the pregnancy-paused notice off when predictions are not suppressed, even with pregnancy facts logged", () => {
    const viewData = buildCalendarViewData(
      liftedPauseProfile,
      liftedPauseRecords,
      new Date(2026, 3, 10),
      new Date(2026, 3, 1),
      "2026-04-10",
    );

    expect(viewData.predictionNotice).toBeNull();
  });

  it("prefers the pregnancy-paused notice over the mode notices while predictions are suppressed", () => {
    const viewData = buildCalendarViewData(
      {
        ...liftedPauseProfile,
        irregularCycle: true,
        unpredictableCycle: true,
      },
      liftedPauseRecords,
      new Date(2026, 3, 10),
      new Date(2026, 3, 1),
      "2026-04-10",
      "en",
      { suppressPredictions: true },
    );

    expect(viewData.predictionNotice?.key).toBe(
      "calendar_pregnancy_paused_prediction_notice_v1",
    );
  });

  it("explains the day-log pause instead of claiming irregular-mode predictions are shown", () => {
    const viewData = buildCalendarViewData(
      { ...liftedPauseProfile, irregularCycle: true },
      liftedPauseRecords.filter((record) => record.date !== "2026-04-08"),
      new Date(2026, 3, 10),
      new Date(2026, 3, 1),
      "2026-04-10",
      "en",
    );

    expect(viewData.predictionNotice).toEqual(
      expect.objectContaining({
        dismissalScope: "session",
        key: "calendar_test_paused_prediction_notice_v1",
        message:
          "Cycle predictions are paused after a positive pregnancy test. Log a new period to resume them.",
      }),
    );
  });

  it("shows the pregnancy-paused notice even after a mode notice was dismissed and persisted", () => {
    const viewData = buildCalendarViewData(
      {
        ...liftedPauseProfile,
        unpredictableCycle: true,
        dismissedCalendarPredictionNoticeKey:
          "calendar_unpredictable_prediction_notice_v1",
      },
      liftedPauseRecords,
      new Date(2026, 3, 10),
      new Date(2026, 3, 1),
      "2026-04-10",
      "en",
      { suppressPredictions: true },
    );

    expect(viewData.predictionNotice).toEqual(
      expect.objectContaining({
        dismissalScope: "session",
        key: "calendar_pregnancy_paused_prediction_notice_v1",
      }),
    );
  });

  it("surfaces the pregnancy-paused notice end-to-end via loadCalendarScreenState for an active pregnancy", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writePregnancyRecord(
      createPregnancyRecord({
        edd: "2027-01-15",
        eddBasis: "lmp",
        lmpDate: "2026-04-01",
        startedAt: "2026-04-01",
      }),
    );
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-04-05"),
      pregnancyTest: "positive",
    });

    const state = await loadCalendarScreenState(
      storage,
      new Date(2026, 3, 10),
      "2026-04",
      "2026-04-10",
    );

    expect(state.viewData.predictionNotice).toEqual(
      expect.objectContaining({
        dismissalScope: "session",
        key: "calendar_pregnancy_paused_prediction_notice_v1",
      }),
    );
  });

  it("shows pregnancy metrics in the calendar day editor while a pregnancy is active", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writePregnancyRecord(
      createPregnancyRecord({
        edd: "2027-04-18",
        eddBasis: "lmp",
        lmpDate: "2026-07-12",
        startedAt: "2026-07-12",
      }),
    );

    const state = await loadCalendarScreenState(
      storage,
      new Date(2026, 6, 12),
      "2026-07",
      "2026-07-12",
    );

    expect(state.editorViewData.visibility.showPregnancyMetrics).toBe(true);
  });

  it("shows pregnancy metrics in the calendar day editor while a postpartum record is active", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writePostpartumRecord(createPostpartumRecord({ startedAt: "2026-07-01" }));

    const state = await loadCalendarScreenState(
      storage,
      new Date(2026, 6, 12),
      "2026-07",
      "2026-07-12",
    );

    expect(state.editorViewData.visibility.showPregnancyMetrics).toBe(true);
  });

  it("hides pregnancy metrics again once the postpartum record has ended", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writePostpartumRecord({
      ...createPostpartumRecord({ startedAt: "2026-05-01" }),
      status: "ended",
      endedAt: "2026-07-01",
      endReason: "manual",
    });

    const state = await loadCalendarScreenState(
      storage,
      new Date(2026, 6, 12),
      "2026-07",
      "2026-07-12",
    );

    expect(state.editorViewData.visibility.showPregnancyMetrics).toBe(false);
  });

  it("keeps pregnancy metrics out of the calendar day editor without an active pregnancy", async () => {
    const storage = createVolatileWebAppStorage();

    const state = await loadCalendarScreenState(
      storage,
      new Date(2026, 6, 12),
      "2026-07",
      "2026-07-12",
    );

    expect(state.editorViewData.visibility.showPregnancyMetrics).toBe(false);
  });
});

describe("selected-day advanced fertility summary suppression (loadCalendarScreenState)", () => {
  // The calendar passes suppressPredictions into its cell painters a few lines
  // above this summary, but the summary itself anchored on
  // projection.cycleAnchorDate unconditionally — and the paused projection
  // deliberately KEEPS that anchor, so neither suppression leg reached it:
  // an active record (pause never set, e.g. LMP-dated pregnancy) and the
  // un-lifted day-log pause both kept rendering current-cycle fertility
  // signals in the selected-day panel.
  const summaryProfile: ProfileRecord = {
    lastPeriodStart: "2026-03-01",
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
    dismissedCalendarPredictionNoticeKey: null,
  };
  const summaryNow = new Date(2026, 2, 17);

  async function seedFertilitySignalStorage() {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord(summaryProfile);
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-01"),
      isPeriod: true,
      cycleStart: true,
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-14"),
      lhTest: "peak",
    });
    return storage;
  }

  it("keeps the summary when neither suppression signal is present (baseline guard)", async () => {
    const state = await loadCalendarScreenState(
      await seedFertilitySignalStorage(),
      summaryNow,
      "2026-03",
      "2026-03-16",
      "en",
      { showAdvancedFertility: true },
    );

    expect(state.selectedDaySummary.advancedFertilitySummary).not.toBeNull();
  });

  it("drops the summary while a pregnancy record is active (day-log pause never set)", async () => {
    const storage = await seedFertilitySignalStorage();
    await storage.writePregnancyRecord(
      createPregnancyRecord({
        edd: "2026-12-06",
        eddBasis: "lmp",
        lmpDate: "2026-03-01",
        startedAt: "2026-03-10",
      }),
    );

    const state = await loadCalendarScreenState(
      storage,
      summaryNow,
      "2026-03",
      "2026-03-16",
      "en",
      { showAdvancedFertility: true },
    );

    expect(state.selectedDaySummary.advancedFertilitySummary).toBeNull();
  });

  it("drops the summary while the day-log pause is active (no pregnancy record)", async () => {
    const storage = await seedFertilitySignalStorage();
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-15"),
      pregnancyTest: "positive",
    });

    const state = await loadCalendarScreenState(
      storage,
      summaryNow,
      "2026-03",
      "2026-03-16",
      "en",
      { showAdvancedFertility: true },
    );

    expect(state.selectedDaySummary.advancedFertilitySummary).toBeNull();
  });

  it("drops the summary in unpredictable (facts-only) mode", async () => {
    const storage = await seedFertilitySignalStorage();
    await storage.writeProfileRecord({ ...summaryProfile, unpredictableCycle: true });

    const state = await loadCalendarScreenState(
      storage,
      summaryNow,
      "2026-03",
      "2026-03-16",
      "en",
      { showAdvancedFertility: true },
    );

    expect(state.selectedDaySummary.advancedFertilitySummary).toBeNull();
  });

  it("shows the LH field from the free setting while the derived summary stays premium", async () => {
    const storage = await seedFertilitySignalStorage();
    await storage.writeProfileRecord({ ...summaryProfile, trackLHTest: true });

    const state = await loadCalendarScreenState(
      storage,
      summaryNow,
      "2026-03",
      "2026-03-16",
      "en",
    );

    expect(state.editorViewData.visibility.showLHTest).toBe(true);
    expect(state.selectedDaySummary.advancedFertilitySummary).toBeNull();
  });

  it("hides the LH field with the setting off even under the premium unlock", async () => {
    const state = await loadCalendarScreenState(
      await seedFertilitySignalStorage(),
      summaryNow,
      "2026-03",
      "2026-03-16",
      "en",
      { showAdvancedFertility: true },
    );

    expect(state.editorViewData.visibility.showLHTest).toBe(false);
    expect(state.selectedDaySummary.advancedFertilitySummary).not.toBeNull();
  });
});

describe("loadCalendarScreenState predictionsSuppressed", () => {
  async function storageWithCycleStart() {
    const storage = createVolatileWebAppStorage();
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-01"),
      isPeriod: true,
      cycleStart: true,
    });
    return storage;
  }

  it("is set by an active pregnancy record with no day-log pause", async () => {
    const storage = await storageWithCycleStart();
    await storage.writePregnancyRecord(
      createPregnancyRecord({
        edd: "2026-12-06",
        eddBasis: "lmp",
        lmpDate: "2026-03-01",
        startedAt: "2026-03-25",
      }),
    );

    const state = await loadCalendarScreenState(storage, new Date(2026, 2, 25), "2026-03", "2026-03-25");

    expect(state.predictionsSuppressed).toBe(true);
  });

  it("is set by the day-log pause with no pregnancy record", async () => {
    const storage = await storageWithCycleStart();
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-20"),
      pregnancyTest: "positive",
    });

    const state = await loadCalendarScreenState(storage, new Date(2026, 2, 25), "2026-03", "2026-03-25");

    expect(state.predictionsSuppressed).toBe(true);
  });

  it("is set, and paints no prediction, while postpartum awaits a cycle start after the birth, and lifts once one follows it", async () => {
    const load = async (birthDate: string) => {
      const storage = await storageWithCycleStart();
      await storage.writePostpartumRecord(createPostpartumRecord({ startedAt: birthDate }));
      const state = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 25),
        "2026-03",
        "2026-03-25",
      );
      const painted = state.viewData.days
        .filter((day) => day.stateKey !== "neutral" && day.stateKey !== "period")
        .map((day) => day.date);
      return {
        suppressed: state.predictionsSuppressed,
        painted,
        noticeKey: state.viewData.predictionNotice?.key,
        noticeMessage: state.viewData.predictionNotice?.message,
      };
    };

    // The running cycle opens on the birth date itself: no start after it.
    expect(await load("2026-03-01")).toEqual({
      suppressed: true,
      painted: [],
      noticeKey: "calendar_postpartum_awaiting_cycle_notice_v1",
      noticeMessage: "Waiting for your first period after birth",
    });

    const lifted = await load("2026-02-20");
    expect(lifted.suppressed).toBe(false);
    expect(lifted.noticeKey).toBeUndefined();
    expect(lifted.painted.length).toBeGreaterThan(0);
  });

  it.each([
    ["postpartum never started", [endedPregnancy("birth", "2026-03-01")], []],
    [
      "postpartum ended manually",
      [endedPregnancy("birth", "2026-03-01")],
      [endedPostpartum("2026-03-01")],
    ],
    ["postpartum from a birth date, ended", [], [endedPostpartum("2026-03-01")]],
  ])(
    "stays set, painting no prediction, after a birth with no active postpartum (%s)",
    async (_label, pregnancies, postpartumRecords) => {
      const storage = await storageWithCycleStart();
      for (const record of pregnancies) {
        await storage.writePregnancyRecord(record);
      }
      for (const record of postpartumRecords) {
        await storage.writePostpartumRecord(record);
      }

      const state = await loadCalendarScreenState(
        storage,
        new Date(2026, 2, 25),
        "2026-03",
        "2026-03-25",
      );

      expect(state.predictionsSuppressed).toBe(true);
      expect(
        state.viewData.days.filter(
          (day) => day.stateKey !== "neutral" && day.stateKey !== "period",
        ),
      ).toEqual([]);
    },
  );

  it("is clear after a pregnancy loss with no cycle start since", async () => {
    const storage = await storageWithCycleStart();
    await storage.writePregnancyRecord(endedPregnancy("loss", "2026-03-01"));

    const state = await loadCalendarScreenState(storage, new Date(2026, 2, 25), "2026-03", "2026-03-25");

    expect(state.predictionsSuppressed).toBe(false);
  });

  it("is clear with neither signal", async () => {
    const storage = await storageWithCycleStart();

    const state = await loadCalendarScreenState(storage, new Date(2026, 2, 25), "2026-03", "2026-03-25");

    expect(state.predictionsSuppressed).toBe(false);
  });
});

describe("calendar with no cycle start (onboarding date skipped)", () => {
  it("predicts nothing and shows the awaiting-cycle-start notice", () => {
    const viewData = buildCalendarViewData(
      { ...createDefaultProfileRecord(), lastPeriodStart: null },
      [],
      new Date(2026, 2, 17),
      new Date(2026, 2, 1),
      "2026-03-17",
    );

    expect(viewData.predictionNotice?.key).toBe(
      "calendar_awaiting_cycle_start_notice_v1",
    );
    expect(viewData.days.every((day) => day.stateKey === "neutral")).toBe(true);
  });
});
