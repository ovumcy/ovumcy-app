import { getDashboardCopy } from "../i18n/dashboard-copy";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createPregnancyRecord, type PregnancyRecord } from "../models/pregnancy";
import { createPostpartumRecord, type PostpartumRecord } from "../models/postpartum";
import { endedPostpartum, endedPregnancy } from "../test/birth-records";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import {
  buildCurrentCycleProjection,
  buildCycleHistorySummary,
} from "./cycle-history-service";
import { completedCycleHistory } from "./__fixtures__/completed-cycles";
import { predictCycleWindow } from "./cycle-prediction-policy";
import {
  buildDashboardViewData,
  formatPredictedPeriodDays,
  predictedPeriodDays,
  buildJournalEntrySwitchViewData,
  loadDashboardScreenState,
  resolveJournalEntryDate,
  resolveDaySaveMessage,
  resolveDaySaveMessageKey,
  resolveDaySaveTone,
} from "./dashboard-view-service";
import { addDays, formatLocalDate, parseLocalDate } from "./profile-settings-policy";

describe("dashboard-view-service", () => {
  it("switches to facts-only mode for unpredictable cycles", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-10",
      cycleLength: 29,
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
    };
    const todayEntry: DayLogRecord = {
      date: "2026-03-17",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none",
      mood: 0,
      sexActivity: "none",
      bbt: 0,
      cervicalMucus: "none",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    };
    const historyRecords = [todayEntry];

    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 17)),
      new Date(2026, 2, 17),
    );

    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "facts_only",
        title: "Day",
        value: "8",
        detail: "Predictions off",
        phaseCards: [],
        phaseSegments: [],
        currentTone: "neutral",
      }),
    );
    // Unpredictable-cycle mode keeps the day-save message neutral.
    expect(viewData.daySaveMessage).toBe("Saved.");
    expect(viewData.predictionExplanation).toBe(
      "Predictions are off in unpredictable cycle mode. Ovumcy shows recorded facts only.",
    );
  });

  it("uses a plain journal title, a page heading with the weekday date, and exposes the projected current phase", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-10",
      cycleLength: 29,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: null,
      themeOverride: null,
    };
    const todayEntry: DayLogRecord = {
      date: "2026-03-17",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none",
      mood: 0,
      sexActivity: "none",
      bbt: 0,
      cervicalMucus: "none",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    };
    // Three completed 29-day cycles closing on the stored start clear the
    // fertility floor, so the hero publishes its phases.
    const historyRecords = [
      ...completedCycleHistory({ currentStart: "2026-03-10", cycleLength: 29 }),
      todayEntry,
    ];

    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 17)),
      new Date(2026, 2, 17),
    );

    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "regular",
        title: "Day",
        value: "8",
        detail: "Cycle 29 days",
        currentTone: "follicular",
      }),
    );
    // Day 8's centre, where the ring's ticks and window dots sit.
    expect(viewData.cycleHero.progressPercent).toBeCloseTo(7.5 / 29, 3);
    expect(viewData.cycleHero.ringScale?.days).toBe(29);
    expect(viewData.cycleHero.phaseCards).toEqual([
      expect.objectContaining({ key: "period", label: "Period", rangeLabel: "Days 1-5" }),
      expect.objectContaining({
        key: "follicular",
        label: "Follicular",
        rangeLabel: "Days 6-14",
        active: true,
      }),
      expect.objectContaining({ key: "ovulation", label: "Ovulation", rangeLabel: "Day 15" }),
      expect.objectContaining({ key: "luteal", label: "Luteal", rangeLabel: "Days 16-29" }),
    ]);
    expect(viewData.journal).toEqual({ title: "Journal" });
    expect(viewData.pageTitle).toBe("Today");
    expect(viewData.pageDateLabel).toBe("Tue, March 17");
    expect(viewData.cycleHero.dayCaption).toBe("cycle day");
    expect(viewData.cycleHero.nextPeriod?.label).toBe("Next period");
    expect(viewData.cycleHero.nextPeriod?.value).toBe("≈ Apr 8 — Apr 12");
    expect(viewData.cycleHero.caption).toBe("Next period: around Apr 8 — Apr 12");

    // First to last predicted period day; a one-day period or an unreadable
    // date names the start alone.
    expect(predictedPeriodDays("2026-04-08", { projectedPeriodLength: 5 }, profile)).toEqual([
      "2026-04-08",
      "2026-04-12",
    ]);
    expect(predictedPeriodDays("2026-04-08", {}, { periodLength: 3 })).toEqual([
      "2026-04-08",
      "2026-04-10",
    ]);
    expect(predictedPeriodDays("2026-04-08", { projectedPeriodLength: 1 }, profile)).toEqual([
      "2026-04-08",
      "2026-04-08",
    ]);
    expect(predictedPeriodDays("bad", { projectedPeriodLength: 5 }, profile)).toEqual(["bad", "bad"]);
    expect(formatPredictedPeriodDays("2026-04-08", { projectedPeriodLength: 1 }, profile, "en")).toBe(
      "Apr 8",
    );

    // An irregular cycle without a reliable trend keeps one date and says why.
    const irregular = { ...profile, irregularCycle: true };
    const irregularView = buildDashboardViewData(
      irregular,
      historyRecords,
      {
        ...buildCycleHistorySummary(irregular, historyRecords, new Date(2026, 2, 17)),
        hasReliableTrend: false,
      },
      new Date(2026, 2, 17),
    );
    expect(irregularView.cycleHero.nextPeriod).toBeNull();
    expect(viewData.cycleHero.fertileSegment).not.toBeNull();
    // A single next-period date paints no start window on the ring.
    expect(viewData.cycleHero.ringScale).toEqual({ days: 29, windowDays: [] });
    // Day 8 of 29 lies before the fertile window.
    expect(viewData.cycleHero.fertileWindowLabel).toBeNull();
  });

  it("names the fertile window on the hero only while today lies inside it", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-10",
      cycleLength: 29,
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
    };
    const historyRecords = completedCycleHistory({
      currentStart: "2026-03-10",
      cycleLength: 29,
    });
    const build = (today: Date) =>
      buildDashboardViewData(
        profile,
        historyRecords,
        buildCycleHistorySummary(profile, historyRecords, today),
        today,
      ).cycleHero;

    // Cycle day 14 of 29: one day before the estimated ovulation day.
    expect(build(new Date(2026, 2, 23)).fertileWindowLabel).toBe("Fertile window");
    expect(build(new Date(2026, 2, 17)).fertileWindowLabel).toBeNull();
  });

  it("publishes no fertile chip, arc or next-period row without a cycle history", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "",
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
    };
    const today = new Date(2026, 2, 17);
    const hero = buildDashboardViewData(
      profile,
      [],
      buildCycleHistorySummary(profile, [], today),
      today,
    ).cycleHero;

    expect(hero.fertileWindowLabel).toBeNull();
    expect(hero.fertileSegment).toBeNull();
    expect(hero.nextPeriod).toBeNull();
    expect(hero.ringScale).toBeNull();
  });

  it("uses compact hero-only phase labels for narrow localized dashboard chrome", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-10",
      cycleLength: 29,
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
      languageOverride: "ru",
      themeOverride: null,
    };
    const historyRecords: DayLogRecord[] = [
      ...completedCycleHistory({ currentStart: "2026-03-10", cycleLength: 29 }),
      {
        date: "2026-03-17",
        isPeriod: false,
        cycleStart: false,
        isUncertain: false,
        flow: "none",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
    ];

    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 17)),
      new Date(2026, 2, 17),
      "ru",
    );

    expect(viewData.cycleHero.title).toBe("День");
    expect(viewData.cycleHero.phaseCards).toEqual([
      expect.objectContaining({ key: "period", label: "Месячные", rangeLabel: "д. 1-5" }),
      expect.objectContaining({
        key: "follicular",
        label: "Фолликулярная",
        rangeLabel: "д. 6-14",
      }),
      expect.objectContaining({ key: "ovulation", label: "Овуляция", rangeLabel: "д. 15" }),
      expect.objectContaining({ key: "luteal", label: "Лютеиновая", rangeLabel: "д. 16-29" }),
    ]);
  });

  it("shows approximate guidance when irregular cycle mode is enabled", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-10",
      cycleLength: 29,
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
    };
    const historyRecords: DayLogRecord[] = [
      {
        date: "2026-03-10",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
    ];

    const history = buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 17));
    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      history,
      new Date(2026, 2, 17),
    );

    // One logged start in irregular mode sits under the three-cycle history web
    // asks for (DashboardAwaitingIrregularHistory): the hero keeps the
    // approximate frame but names no date at all, next period included.
    expect(history.completedCycleCount).toBeLessThan(3);
    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "approximate",
        title: "Day",
        value: "8",
        detail: "Approximate cycle",
        caption: "Next period: 3 cycles are needed for a reliable range",
        phaseCards: [],
        phaseSegments: [],
        upcomingOvulationLabel:
          "Ovulation: 3 completed cycles are needed before an ovulation range can be shown",
      }),
    );
    expect(viewData.cycleHero.caption).not.toContain("Apr");
    expect(viewData.predictionExplanation).toBe(
      "Irregular cycle mode keeps predictions visible, but they should be read as approximate guidance rather than exact dates.",
    );
  });

  it("shows a next-period window when recent cycle history varies", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-16",
      cycleLength: 29,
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
    };
    const historyRecords: DayLogRecord[] = [
      {
        date: "2025-12-20",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
      {
        date: "2026-01-17",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
      {
        date: "2026-02-14",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
      {
        date: "2026-03-16",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
    ];

    const history = buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 26));
    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      history,
      new Date(2026, 2, 26),
    );

    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "approximate",
        caption: "Next period: around Apr 13 — Apr 15",
      }),
    );
    expect(viewData.cycleHero.nextPeriod?.value).toBe("≈ Apr 13 — Apr 15");
    // The ring's scale spans the cycle; the window days inside it are dots.
    const ringScale = viewData.cycleHero.ringScale!;
    expect(ringScale.days).toBeGreaterThan(0);
    expect(ringScale.windowDays.every((day) => day >= 1 && day <= ringScale.days)).toBe(true);

    // Russian names the month without the abbreviation's full stop.
    const ru = buildDashboardViewData(
      { ...profile, languageOverride: "ru" },
      historyRecords,
      history,
      new Date(2026, 2, 26),
      "ru",
    );
    expect(ru.cycleHero.nextPeriod?.value).toBe("≈ 13 апр — 15 апр");
    // The page date capitalises the weekday the locale writes in lower case.
    expect(ru.pageDateLabel).toMatch(/^Чт, 26 марта$/);
  });

  it("does not widen the next-period window for the 45+ age group (medical correctness)", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-16",
      cycleLength: 29,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: true,
      unpredictableCycle: false,
      ageGroup: "age_45_plus",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: null,
      themeOverride: null,
    };
    const historyRecords: DayLogRecord[] = [
      {
        date: "2025-12-20",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
      {
        date: "2026-01-17",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
      {
        date: "2026-02-14",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
      {
        date: "2026-03-16",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
    ];

    const history = buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 26));
    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      history,
      new Date(2026, 2, 26),
    );

    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "approximate",
        caption: "Next period: around Apr 13 — Apr 15",
      }),
    );
  });

  it("keeps a conservative hero naming the overdue next period while the cycle is in its late week", () => {
    // Web parity: the segmented hero is suppressed (text-first) when the data is
    // stale, but predictions are NOT blanked. Anchor 2026-02-01, len 28, today
    // 2026-03-03 is raw cycle day 31: the hero shows "~31" (web shows the raw
    // stats.CurrentCycleDay with "~" under CycleDataStale), never the rolled
    // day 3, while the next period stays the running cycle's 2026-03-01 —
    // already passed, shown in conservative ("around") wording plus a "log
    // your period" hint.
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-02-01",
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
    };

    const history = buildCycleHistorySummary(profile, [], new Date(2026, 2, 3));
    const viewData = buildDashboardViewData(
      profile,
      [],
      history,
      new Date(2026, 2, 3),
    );

    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "stale",
        title: "Day",
        value: "~31",
        detail: "Cycle day only for now — a personal range needs more completed cycles.",
        caption: "Next period: around Mar 1",
        progressPercent: null,
        phaseCards: [],
        phaseSegments: [],
      }),
    );

    // Past length + 7 (raw cycle day 53) the next period is withheld rather
    // than rolled to a date a whole cycle away, and the raw day is shown.
    const overdueHistory = buildCycleHistorySummary(profile, [], new Date(2026, 2, 25));
    const overdue = buildDashboardViewData(
      profile,
      [],
      overdueHistory,
      new Date(2026, 2, 25),
    );
    expect(overdue.cycleHero).toEqual(
      expect.objectContaining({
        value: "~53",
        state: "stale",
        caption: "Next period: unknown",
        upcomingOvulationLabel: null,
      }),
    );
  });

  it("suppresses the segmented hero for sparse irregular cycles (under 3 completed)", () => {
    // Web parity: DisplayNextPeriodNeedsData (irregular && <3 completed cycles)
    // forces the segmented ring off in favour of a text-first surface with the
    // needs-more-cycles note. A single logged cycle start is not enough history.
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: false,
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
    };
    const historyRecords: DayLogRecord[] = [
      {
        date: "2026-03-10",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
    ];

    const history = buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 17));
    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      history,
      new Date(2026, 2, 17),
    );

    expect(history.hasReliableTrend).toBe(false);
    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "approximate",
        title: "Day",
        value: "8",
        detail: "Approximate cycle",
        progressPercent: null,
        phaseCards: [],
        phaseSegments: [],
      }),
    );
  });

  it("keeps using the settings cycle length until at least two completed cycles exist", () => {
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-25",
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
    };
    const historyRecords: DayLogRecord[] = [
      {
        date: "2026-02-05",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
      {
        date: "2026-03-25",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
    ];

    const history = buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 26));
    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      history,
      new Date(2026, 2, 26),
    );

    expect(history.completedCycleCount).toBe(1);
    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "regular",
        title: "Day",
        value: "2",
        detail: "Cycle 28 days",
        // With <3 completed cycles the data-driven range is no longer emitted —
        // dashboard falls back to a single date.
        caption: "Next period: around Apr 22",
        // One completed cycle is under the fertility floor (web
        // DashboardAwaitingMoreCycles): the phases name the ovulation day, so
        // the hero drops them while the next-period line keeps its settings
        // length.
        currentTone: "neutral",
        phaseCards: [],
        phaseSegments: [],
        upcomingOvulationLabel:
          "Fertile details wait for 3 completed cycles. Until then there is too little history behind them to show them.",
      }),
    );
  });

  it("shows the upcoming ovulation date next to the next-period line", () => {
    // Same fixture as "uses a date-only journal header...": anchor 2026-03-10,
    // cycle 29, ovulation day 15 (2026-03-24) is still ahead of today
    // (2026-03-17, cycle day 8), so no forward-roll is needed.
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-03-10",
      cycleLength: 29,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: null,
      themeOverride: null,
    };
    const todayEntry: DayLogRecord = {
      date: "2026-03-17",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none",
      mood: 0,
      sexActivity: "none",
      bbt: 0,
      cervicalMucus: "none",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    };
    const historyRecords = [
      ...completedCycleHistory({ currentStart: "2026-03-10", cycleLength: 29 }),
      todayEntry,
    ];

    const viewData = buildDashboardViewData(
      profile,
      historyRecords,
      buildCycleHistorySummary(profile, historyRecords, new Date(2026, 2, 17)),
      new Date(2026, 2, 17),
    );

    expect(viewData.cycleHero.upcomingOvulationLabel).toBe("Ovulation: Mar 24");
  });

  it("hides the upcoming ovulation date once predictions pause after a positive pregnancy test", () => {
    // Medical-safety invariant (mirrors cycle-history-service.test.ts's "surfaces
    // no upcoming ovulation while predictions are paused..."): the pause blanks
    // every dashboard prediction surface, this new line included.
    const profile: ProfileRecord = {
      lastPeriodStart: "2026-01-05",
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
    };
    const historyRecords: DayLogRecord[] = [
      {
        date: "2026-01-05",
        isPeriod: true,
        cycleStart: true,
        isUncertain: false,
        flow: "medium",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
      {
        date: "2026-02-10",
        isPeriod: false,
        cycleStart: false,
        isUncertain: false,
        flow: "none",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "positive",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      },
    ];
    const now = new Date(2026, 1, 12);

    const history = buildCycleHistorySummary(profile, historyRecords, now);
    const viewData = buildDashboardViewData(profile, historyRecords, history, now);

    expect(viewData.cycleHero.state).toBe("unknown");
    expect(viewData.cycleHero.upcomingOvulationLabel).toBeNull();
  });

  describe("resolveDaySaveMessageKey (day-feedback policy port)", () => {
    const cycleStart = "2026-03-10";
    const now = new Date(2026, 2, 24);

    function makeProjection(
      profile: ProfileRecord,
      records: DayLogRecord[],
    ): ReturnType<typeof buildCurrentCycleProjection> {
      const history = buildCycleHistorySummary(profile, records, now);
      return buildCurrentCycleProjection(profile, history, records, now);
    }

    function regularProfile(
      overrides: Partial<ProfileRecord> = {},
    ): ProfileRecord {
      return {
        ...createDefaultProfileRecord(),
        lastPeriodStart: cycleStart,
        cycleLength: 28,
        periodLength: 5,
        ...overrides,
      };
    }

    const cycleStartRecords: DayLogRecord[] = [
      { ...createEmptyDayLogRecord(cycleStart), isPeriod: true, cycleStart: true },
    ];

    it("offers a self-care message on cycle days 1 to 3", () => {
      const profile = regularProfile();
      const projection = makeProjection(profile, cycleStartRecords);
      expect(resolveDaySaveMessageKey("2026-03-10", profile, projection)).toBe(
        "self_care",
      );
      expect(resolveDaySaveMessageKey("2026-03-12", profile, projection)).toBe(
        "self_care",
      );
      // Cycle day 4 is past the self-care window.
      expect(resolveDaySaveMessageKey("2026-03-13", profile, projection)).toBe(
        "neutral",
      );
    });

    it("offers a fertile message inside the predicted fertile window", () => {
      const profile = regularProfile();
      const projection = makeProjection(profile, [
        ...completedCycleHistory({ currentStart: cycleStart }),
        ...cycleStartRecords,
      ]);
      const window = predictCycleWindow(
        cycleStart,
        projection.predictionCycleLength,
        projection.lutealPhase,
      );
      expect(window.fertilityStart).not.toBeNull();
      expect(
        resolveDaySaveMessageKey(window.fertilityStart ?? "", profile, projection),
      ).toBe("fertile");
    });

    it("stays neutral in unpredictable-cycle mode even on cycle day 1", () => {
      const profile = regularProfile({ unpredictableCycle: true });
      const projection = makeProjection(profile, cycleStartRecords);
      expect(resolveDaySaveMessageKey(cycleStart, profile, projection)).toBe(
        "neutral",
      );
    });

    it("lets a positive-pregnancy pause win over every other message", () => {
      const profile = regularProfile();
      const records: DayLogRecord[] = [
        ...cycleStartRecords,
        {
          ...createEmptyDayLogRecord("2026-03-15"),
          pregnancyTest: "positive",
        },
      ];
      const projection = makeProjection(profile, records);
      expect(projection.isPregnancyPaused).toBe(true);
      // Even on cycle day 1 (which would otherwise be self-care), the pause wins.
      expect(resolveDaySaveMessageKey(cycleStart, profile, projection)).toBe(
        "pregnancy_paused",
      );
    });

    it("falls back to neutral when the projection has no cycle anchor", () => {
      const profile = regularProfile({ lastPeriodStart: null });
      const projection = makeProjection(profile, []);

      // No anchor date (and not paused / not unpredictable) exercises the
      // anchor-absent path, which yields the neutral default.
      expect(projection.cycleAnchorDate).toBeNull();
      expect(resolveDaySaveMessageKey("2026-03-10", profile, projection)).toBe(
        "neutral",
      );
    });

    it("lets an active pregnancy record win over the fertile window and the day-log pause", () => {
      const profile = regularProfile();
      const projection = makeProjection(profile, cycleStartRecords);
      const window = predictCycleWindow(
        cycleStart,
        projection.predictionCycleLength,
        projection.lutealPhase,
      );
      expect(window.fertilityStart).not.toBeNull();
      // A fertile day with no day-log pause: the record alone must suppress —
      // an LMP/ultrasound-dated pregnancy never logs a positive test, so
      // without this leg the save toast claimed a fertile window.
      expect(
        resolveDaySaveMessageKey(
          window.fertilityStart ?? "",
          profile,
          projection,
          true,
        ),
      ).toBe("pregnancy_active");

      // With the pause also present the record still wins the copy split: its
      // message names the tracked pregnancy, not the positive test.
      const paused = makeProjection(profile, [
        ...cycleStartRecords,
        {
          ...createEmptyDayLogRecord("2026-03-15"),
          pregnancyTest: "positive",
        },
      ]);
      expect(paused.isPregnancyPaused).toBe(true);
      expect(resolveDaySaveMessageKey(cycleStart, profile, paused, true)).toBe(
        "pregnancy_active",
      );
    });

    it("resolves the save message with the default English locale when none is passed", () => {
      expect(resolveDaySaveMessage("self_care")).toBe(resolveDaySaveMessage("self_care", "en"));
    });

    it.each([
      ["pregnancy_active", "info"],
      ["pregnancy_paused", "info"],
      ["pregnancy_concluded", "info"],
      ["self_care", "success"],
      ["fertile", "success"],
      ["neutral", "success"],
    ] as const)("shows %s as %s: a text on when to seek care is a note that stays", (key, tone) => {
      expect(resolveDaySaveTone(key)).toBe(tone);
      expect(/seek medical care/.test(resolveDaySaveMessage(key))).toBe(tone === "info");
    });
  });
});

describe("dashboard upcoming-ovulation low-reliability softening", () => {
  function cycleStart(date: string): DayLogRecord {
    return { ...createEmptyDayLogRecord(date), isPeriod: true, cycleStart: true };
  }

  function heroFor(profileOverrides: Partial<ProfileRecord>, records: DayLogRecord[], now: Date) {
    const profile: ProfileRecord = {
      ...createDefaultProfileRecord(),
      ...profileOverrides,
    };
    const history = buildCycleHistorySummary(profile, records, now);
    return buildDashboardViewData(profile, records, history, now).cycleHero;
  }

  it("shows a needs-more-cycles ovulation note for a sparse irregular cycle", () => {
    const hero = heroFor(
      { irregularCycle: true, lastPeriodStart: "2026-03-10" },
      [cycleStart("2026-03-10")],
      new Date(2026, 2, 17),
    );

    expect(hero.upcomingOvulationLabel).toBe(
      "Ovulation: 3 completed cycles are needed before an ovulation range can be shown",
    );
  });

  it("shows an ovulation range once an irregular cycle has a reliable trend", () => {
    const hero = heroFor(
      { irregularCycle: true, lastPeriodStart: "2026-03-16" },
      [
        cycleStart("2025-12-20"),
        cycleStart("2026-01-17"),
        cycleStart("2026-02-14"),
        cycleStart("2026-03-16"),
      ],
      new Date(2026, 2, 26),
    );

    expect(hero.upcomingOvulationLabel).toBe("Ovulation: Mar 30 — Apr 1");
  });

  it("renders the ovulation range through each interface language's copy", () => {
    const profile: ProfileRecord = {
      ...createDefaultProfileRecord(),
      irregularCycle: true,
      lastPeriodStart: "2026-03-16",
    };
    const records = [
      cycleStart("2025-12-20"),
      cycleStart("2026-01-17"),
      cycleStart("2026-02-14"),
      cycleStart("2026-03-16"),
    ];
    const now = new Date(2026, 2, 26);
    const history = buildCycleHistorySummary(profile, records, now);

    // The active language is passed to the view builder as the locale; every
    // catalog must format the ovulation as an explicit start—end range (never a
    // single false-precision day) behind its own localized "ovulation" prefix.
    for (const locale of ["en", "ru", "de", "fr", "es", "it"] as const) {
      const hero = buildDashboardViewData(
        profile,
        records,
        history,
        now,
        locale,
      ).cycleHero;
      const copy = getDashboardCopy(locale);
      expect(hero.upcomingOvulationLabel).toContain(`${copy.ovulation}: `);
      expect(hero.upcomingOvulationLabel).toContain(" — ");
    }
  });

  it("keeps a single concrete ovulation date for a regular cycle", () => {
    const hero = heroFor(
      { lastPeriodStart: "2026-03-01" },
      completedCycleHistory({ currentStart: "2026-03-01" }),
      new Date(2026, 2, 5),
    );

    expect(hero.upcomingOvulationLabel).toBe("Ovulation: Mar 14");
  });

  it("appends the approximate qualifier when a short cycle clamps the ovulation date", () => {
    // cycleLength 17 with the default 14-day luteal phase exceeds the supported
    // luteal span, so predictCycleWindow clamps and marks the date inexact; the
    // concrete ovulation label must then carry the "(approximate)" qualifier.
    const hero = heroFor(
      { lastPeriodStart: "2026-03-10", cycleLength: 17 },
      [
        ...completedCycleHistory({ currentStart: "2026-03-10", cycleLength: 17 }),
        cycleStart("2026-03-10"),
      ],
      new Date(2026, 2, 12),
    );

    expect(hero.upcomingOvulationLabel).toContain(
      getDashboardCopy("en").ovulationApproximate,
    );
  });
});

const PREGNANCY_EDD = "2026-10-08";

// `now` (Date) that makes calcGestationalAge(PREGNANCY_EDD, formatLocalDate(now))
// report `gaDays`, mirroring the pregnancy-timeline suites.
function pregnancyNowForGaDays(gaDays: number): Date {
  return addDays(parseLocalDate(PREGNANCY_EDD)!, gaDays - 280);
}

function pregnancyActiveRecord() {
  return createPregnancyRecord({
    edd: PREGNANCY_EDD,
    eddBasis: "lmp",
    lmpDate: "2026-01-01",
    startedAt: "2026-03-01",
  });
}

function positivePregnancyTestRecords(date: string): DayLogRecord[] {
  return [{ ...createEmptyDayLogRecord(date), pregnancyTest: "positive" }];
}

function endedPregnancyRecord(endedAt: string, reason: "birth" | "loss" | "other") {
  return {
    ...pregnancyActiveRecord(),
    status: "ended" as const,
    endedAt,
    endReason: reason,
    modeOfDelivery: null,
  };
}

describe("dashboard-view-service pregnancy mode", () => {
  const pausedProfile: ProfileRecord = {
    ...createDefaultProfileRecord(),
    lastPeriodStart: "2026-05-01",
    languageOverride: "en",
  };
  const pausedNow = new Date(2026, 5, 1);
  const pausedRecords = positivePregnancyTestRecords("2026-06-01");

  it("stays in plain cycle mode with no entry card when nothing is pregnant", () => {
    const profile: ProfileRecord = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-10",
    };
    const now = new Date(2026, 2, 17);
    const viewData = buildDashboardViewData(
      profile,
      [],
      buildCycleHistorySummary(profile, [], now),
      now,
    );

    expect(viewData.mode).toBe("cycle");
    expect(viewData.pregnancyEntryCard).toBeUndefined();
    expect(viewData.pregnancyDashboard).toBeUndefined();
  });

  it("renders a premium-locked entry card while the pause is active and locked", () => {
    const viewData = buildDashboardViewData(
      pausedProfile,
      pausedRecords,
      buildCycleHistorySummary(pausedProfile, pausedRecords, pausedNow),
      pausedNow,
      "en",
      { activePregnancy: null, pregnancyModeUnlocked: false },
    );

    expect(viewData.mode).toBe("cycle");
    expect(viewData.pregnancyEntryCard).toEqual(
      expect.objectContaining({ variant: "premium_locked" }),
    );
    expect(viewData.pregnancyDashboard).toBeUndefined();
  });

  it("renders a start entry card while the pause is active and unlocked", () => {
    const viewData = buildDashboardViewData(
      pausedProfile,
      pausedRecords,
      buildCycleHistorySummary(pausedProfile, pausedRecords, pausedNow),
      pausedNow,
      "en",
      { activePregnancy: null, pregnancyModeUnlocked: true },
    );

    expect(viewData.pregnancyEntryCard).toEqual(
      expect.objectContaining({ variant: "start_pregnancy" }),
    );
  });

  it("switches to pregnancy dashboard view-data for an active record", () => {
    const now = pregnancyNowForGaDays(171);
    const profile = createDefaultProfileRecord();
    const viewData = buildDashboardViewData(
      profile,
      [],
      buildCycleHistorySummary(profile, [], now),
      now,
      "en",
      { activePregnancy: pregnancyActiveRecord() },
    );

    expect(viewData.mode).toBe("pregnancy");
    expect(viewData.pregnancyEntryCard).toBeUndefined();
    expect(viewData.pregnancyDashboard?.hero.weekValueLabel).toBe("24+3");
    expect(viewData.pregnancyDashboard?.kickTeaser.visible).toBe(false);
  });

  it("shows plain cycle mode with no entry card after a birth end (positive still paused)", () => {
    const viewData = buildDashboardViewData(
      pausedProfile,
      pausedRecords,
      buildCycleHistorySummary(pausedProfile, pausedRecords, pausedNow),
      pausedNow,
      "en",
      {
        activePregnancy: null,
        pregnancyModeUnlocked: true,
        endedPregnancyRecords: [endedPregnancyRecord("2026-06-05", "birth")],
      },
    );

    expect(viewData.mode).toBe("cycle");
    expect(viewData.pregnancyEntryCard).toBeUndefined();
    expect(viewData.pregnancyDashboard).toBeUndefined();
  });

  it("shows plain cycle mode with no entry card after a loss end (no re-engagement)", () => {
    // Boundary: the loss is recorded on the same day as the paused positive
    // test, so endedAt === pregnancyTestDate must still count as "on/after".
    const viewData = buildDashboardViewData(
      pausedProfile,
      pausedRecords,
      buildCycleHistorySummary(pausedProfile, pausedRecords, pausedNow),
      pausedNow,
      "en",
      {
        activePregnancy: null,
        pregnancyModeUnlocked: true,
        endedPregnancyRecords: [endedPregnancyRecord("2026-06-01", "loss")],
      },
    );

    expect(viewData.mode).toBe("cycle");
    expect(viewData.pregnancyEntryCard).toBeUndefined();
    expect(viewData.pregnancyDashboard).toBeUndefined();
  });

  it("words the still-held pause without the positive test once its pregnancy ended", () => {
    const copy = getDashboardCopy("en");
    for (const endReason of ["loss", "birth"] as const) {
      const viewData = buildDashboardViewData(
        pausedProfile,
        pausedRecords,
        buildCycleHistorySummary(pausedProfile, pausedRecords, pausedNow),
        pausedNow,
        "en",
        {
          activePregnancy: null,
          endedPregnancyRecords: [endedPregnancyRecord("2026-06-01", endReason)],
        },
      );

      expect(viewData.predictionExplanation).toBe(copy.pregnancyConcludedPausedHint);
      expect(viewData.daySaveMessage).toBe(copy.saveMessagePregnancyConcluded);
      expect(viewData.cycleHero).toEqual(
        expect.objectContaining({
          state: "unknown",
          detail: copy.cycleHeroPaused,
          caption: "",
          progressPercent: null,
          phaseSegments: [],
        }),
      );
    }
  });

  it("frames the pause around the first period after birth while postpartum tracking is active", () => {
    const copy = getDashboardCopy("en");
    const viewData = buildDashboardViewData(
      pausedProfile,
      pausedRecords,
      buildCycleHistorySummary(pausedProfile, pausedRecords, pausedNow),
      pausedNow,
      "en",
      {
        activePregnancy: null,
        activePostpartum: createPostpartumRecord({ startedAt: "2026-06-05" }),
      },
    );

    expect(viewData.predictionExplanation).toBe(copy.postpartumCycleHint);
    expect(viewData.predictionExplanation).not.toMatch(/positive pregnancy test/);
    expect(viewData.cycleHero.detail).toBe(copy.cycleHeroPostpartum);
    expect(viewData.daySaveMessage).toBe(copy.saveMessagePregnancyConcluded);
  });

  it("keeps the positive-test wording for a positive test logged after the postpartum birth date", () => {
    const copy = getDashboardCopy("en");
    const newPositive = positivePregnancyTestRecords("2026-07-01");
    const now = new Date(2026, 6, 2);
    const viewData = buildDashboardViewData(
      pausedProfile,
      newPositive,
      buildCycleHistorySummary(pausedProfile, newPositive, now),
      now,
      "en",
      {
        activePregnancy: null,
        activePostpartum: createPostpartumRecord({ startedAt: "2026-06-05" }),
      },
    );

    expect(viewData.predictionExplanation).toBe(copy.pregnancyPausedHint);
    expect(viewData.daySaveMessage).toBe(copy.saveMessagePregnancyPaused);
  });

  it("keeps the positive-test wording when no ended pregnancy covers the paused test", () => {
    const copy = getDashboardCopy("en");
    const newPositive = positivePregnancyTestRecords("2026-07-01");
    const now = new Date(2026, 6, 2);
    const viewData = buildDashboardViewData(
      pausedProfile,
      newPositive,
      buildCycleHistorySummary(pausedProfile, newPositive, now),
      now,
      "en",
      {
        activePregnancy: null,
        endedPregnancyRecords: [endedPregnancyRecord("2026-06-05", "loss")],
      },
    );

    expect(viewData.predictionExplanation).toBe(copy.pregnancyPausedHint);
    expect(viewData.daySaveMessage).toBe(copy.saveMessagePregnancyPaused);
    expect(viewData.cycleHero.detail).toBe(copy.cycleHeroPaused);
  });

  it("re-shows the entry card for a new positive test dated after the latest end", () => {
    const newPositive = positivePregnancyTestRecords("2026-07-01");
    const now = new Date(2026, 6, 2);
    const viewData = buildDashboardViewData(
      pausedProfile,
      newPositive,
      buildCycleHistorySummary(pausedProfile, newPositive, now),
      now,
      "en",
      {
        activePregnancy: null,
        pregnancyModeUnlocked: true,
        endedPregnancyRecords: [endedPregnancyRecord("2026-06-05", "birth")],
      },
    );

    expect(viewData.pregnancyEntryCard).toEqual(
      expect.objectContaining({ variant: "start_pregnancy" }),
    );
  });

  it("shows the kick teaser from week 28 in the pregnancy dashboard", () => {
    const now = pregnancyNowForGaDays(28 * 7);
    const profile = createDefaultProfileRecord();
    const viewData = buildDashboardViewData(
      profile,
      [],
      buildCycleHistorySummary(profile, [], now),
      now,
      "en",
      { activePregnancy: pregnancyActiveRecord() },
    );

    expect(viewData.pregnancyDashboard?.kickTeaser.visible).toBe(true);
  });

  it("surfaces today's logged metrics into the pregnancy dashboard view-data", () => {
    const now = pregnancyNowForGaDays(196);
    const todayValue = formatLocalDate(now);
    const profile = createDefaultProfileRecord();
    const todayLog: DayLogRecord = {
      ...createEmptyDayLogRecord(todayValue),
      weightKg: 70,
    };
    const viewData = buildDashboardViewData(
      profile,
      [todayLog],
      buildCycleHistorySummary(profile, [todayLog], now),
      now,
      "en",
      { activePregnancy: pregnancyActiveRecord() },
    );

    expect(viewData.pregnancyDashboard?.todayMetrics.weight?.value).toBe("70 kg");
  });

  it("emits a stale card instead of the pregnancy dashboard for an active record whose EDD passed well beyond the trackable window", () => {
    const now = pregnancyNowForGaDays(630); // ~50 weeks past the due date
    const profile = createDefaultProfileRecord();
    const viewData = buildDashboardViewData(
      profile,
      [],
      buildCycleHistorySummary(profile, [], now),
      now,
      "en",
      { activePregnancy: pregnancyActiveRecord() },
    );

    expect(viewData.mode).toBe("cycle");
    expect(viewData.pregnancyDashboard).toBeUndefined();
    expect(viewData.pregnancyEntryCard).toBeUndefined();
    expect(viewData.staleCard).toEqual(
      expect.objectContaining({
        ctaLabel: "Manage pregnancy tracking",
      }),
    );
    expect(viewData.staleCard?.body).toContain("estimated due date has passed");
  });

  it("keeps the silent cycle fallback (no stale card, no entry card) for a malformed/future EDD", () => {
    const now = pregnancyNowForGaDays(-1); // before conception -- malformed/future relative to "today"
    const profile = createDefaultProfileRecord();
    const viewData = buildDashboardViewData(
      profile,
      [],
      buildCycleHistorySummary(profile, [], now),
      now,
      "en",
      { activePregnancy: pregnancyActiveRecord() },
    );

    expect(viewData.mode).toBe("cycle");
    expect(viewData.pregnancyDashboard).toBeUndefined();
    expect(viewData.pregnancyEntryCard).toBeUndefined();
    expect(viewData.staleCard).toBeUndefined();
  });

  it("does not emit a stale card for a normal in-window active pregnancy", () => {
    const now = pregnancyNowForGaDays(171);
    const profile = createDefaultProfileRecord();
    const viewData = buildDashboardViewData(
      profile,
      [],
      buildCycleHistorySummary(profile, [], now),
      now,
      "en",
      { activePregnancy: pregnancyActiveRecord() },
    );

    expect(viewData.mode).toBe("pregnancy");
    expect(viewData.staleCard).toBeUndefined();
  });

  // Regression guard. The hole: resolvePregnancyPause (cycle-history-
  // service, untouched) lifts its pause once a period is logged after the
  // latest positive test -- correct when the pregnancy actually ended and a
  // real new cycle starts, wrong while the pregnancy is still active (e.g.
  // bleeding logged as a period day). Pins that the dashboard was never
  // exposed to this hole in the first place: buildPregnancySection checks
  // `activePregnancy` FIRST, before ever consulting projection.isPregnancyPaused,
  // so cycle predictions can never leak into pregnancy mode regardless of the
  // day-log records' own pause state.
  it("stays in pregnancy dashboard mode even after a period logged post-positive-test lifts cycle-history's own pause", () => {
    const now = pregnancyNowForGaDays(171);
    const profile = createDefaultProfileRecord();
    const records: DayLogRecord[] = [
      { ...createEmptyDayLogRecord("2026-05-01"), pregnancyTest: "positive" },
      {
        ...createEmptyDayLogRecord("2026-05-20"),
        isPeriod: true,
        cycleStart: true,
      },
    ];
    const history = buildCycleHistorySummary(profile, records, now);

    // Sanity check on the fixture itself: cycle-history-service's own pause
    // IS lifted here (this is the exact hole FIX B closes downstream).
    const projection = buildCurrentCycleProjection(profile, history, records, now);
    expect(projection.isPregnancyPaused).toBe(false);

    const viewData = buildDashboardViewData(
      profile,
      records,
      history,
      now,
      "en",
      { activePregnancy: pregnancyActiveRecord() },
    );

    expect(viewData.mode).toBe("pregnancy");
    expect(viewData.pregnancyDashboard).toBeDefined();
    expect(viewData.pregnancyEntryCard).toBeUndefined();
  });

  it("shows no current-cycle fertility summary in unpredictable (facts-only) mode", () => {
    const now = new Date(2026, 2, 17);
    const profile = { ...createDefaultProfileRecord(), lastPeriodStart: "2026-03-01" };
    const records: DayLogRecord[] = [
      { ...createEmptyDayLogRecord("2026-03-14"), lhTest: "peak" },
    ];
    const summaryFor = (unpredictableCycle: boolean) => {
      const shown = { ...profile, unpredictableCycle };
      return buildDashboardViewData(
        shown,
        records,
        buildCycleHistorySummary(shown, records, now),
        now,
        "en",
        { showAdvancedFertilitySummary: true },
      ).advancedFertilitySummary;
    };

    expect(summaryFor(false)).toBeDefined();
    expect(summaryFor(true)).toBeUndefined();
  });

  // Regression guard (medical safety). An active record whose GA left the
  // trackable window renders in CYCLE mode beside the stale card, so the cycle
  // hero, the current-cycle fertility summary and the prediction hint are all
  // still on screen. The day-log pause cannot carry suppression there: a
  // pregnancy started from an LMP/ultrasound date logs no positive test, so
  // resolvePregnancyPause never pauses and the hero rolled its predictions
  // forward as if the owner were cycling.
  it("suppresses hero, fertility summary and prediction hint for a stale active pregnancy that never logged a positive test", () => {
    const now = pregnancyNowForGaDays(630); // ~50 weeks past the due date
    // The running cycle sits in its late week (raw cycle day 31 of 28): the
    // cycling baseline still names the overdue next-period date, which a cycle
    // more than a week past its length would withhold on its own.
    const profile: ProfileRecord = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: formatLocalDate(addDays(now, -30)),
    };
    const records: DayLogRecord[] = [
      { ...createEmptyDayLogRecord(formatLocalDate(addDays(now, -16))), lhTest: "peak" },
    ];
    const history = buildCycleHistorySummary(profile, records, now);

    // Fixture sanity: no positive test anywhere, so cycle-history-service's own
    // pause never engages and it keeps projecting a next period.
    const projection = buildCurrentCycleProjection(profile, history, records, now);
    expect(projection.isPregnancyPaused).toBe(false);
    expect(projection.nextPeriodDate).not.toBeNull();

    // Baseline: the same data without the pregnancy record populates every one
    // of these surfaces, so the suppression below is meaningful.
    const cycling = buildDashboardViewData(profile, records, history, now, "en", {
      showAdvancedFertilitySummary: true,
    });
    expect(cycling.cycleHero.state).toBe("stale");
    expect(cycling.cycleHero.caption).toContain(
      getDashboardCopy("en").approximateDatePrefix,
    );
    expect(cycling.advancedFertilitySummary).toBeDefined();

    const viewData = buildDashboardViewData(profile, records, history, now, "en", {
      activePregnancy: pregnancyActiveRecord(),
      showAdvancedFertilitySummary: true,
    });

    expect(viewData.mode).toBe("cycle");
    expect(viewData.staleCard).toBeDefined();
    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "unknown",
        detail: getDashboardCopy("en").cycleHeroPaused,
        caption: "",
        upcomingOvulationLabel: null,
        progressPercent: null,
        phaseSegments: [],
        phaseCards: [],
      }),
    );
    expect(viewData.advancedFertilitySummary).toBeUndefined();
    expect(viewData.predictionExplanation).toBe("");
  });

  it("suppresses the cycle hero for a stale active pregnancy after a period logged post-positive-test lifts the day-log pause", () => {
    const now = pregnancyNowForGaDays(630);
    const profile: ProfileRecord = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-01-01",
    };
    const records: DayLogRecord[] = [
      { ...createEmptyDayLogRecord("2027-05-01"), pregnancyTest: "positive" },
      {
        ...createEmptyDayLogRecord("2027-05-20"),
        isPeriod: true,
        cycleStart: true,
      },
    ];
    const history = buildCycleHistorySummary(profile, records, now);

    // Fixture sanity: the period lifted cycle-history-service's own pause.
    const projection = buildCurrentCycleProjection(profile, history, records, now);
    expect(projection.isPregnancyPaused).toBe(false);

    const viewData = buildDashboardViewData(profile, records, history, now, "en", {
      activePregnancy: pregnancyActiveRecord(),
    });

    expect(viewData.mode).toBe("cycle");
    expect(viewData.cycleHero.state).toBe("unknown");
    expect(viewData.cycleHero.detail).toBe(getDashboardCopy("en").cycleHeroPaused);
    expect(viewData.cycleHero.caption).toBe("");
    expect(viewData.cycleHero.upcomingOvulationLabel).toBeNull();
  });

  it("never claims a fertile window in the day-save message while a pregnancy record is active", () => {
    const now = new Date(2026, 2, 24);
    const profile: ProfileRecord = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-10",
    };
    const records: DayLogRecord[] = [
      ...completedCycleHistory({ currentStart: "2026-03-10" }),
      {
        ...createEmptyDayLogRecord("2026-03-10"),
        isPeriod: true,
        cycleStart: true,
      },
    ];
    const history = buildCycleHistorySummary(profile, records, now);
    const projection = buildCurrentCycleProjection(profile, history, records, now);
    const fertileDay = predictCycleWindow(
      "2026-03-10",
      projection.predictionCycleLength,
      projection.lutealPhase,
    ).fertilityStart;
    expect(fertileDay).not.toBeNull();
    const fertileNow = parseLocalDate(fertileDay ?? "");
    expect(fertileNow).not.toBeNull();

    // Baseline guard: without the record this exact day announces the fertile
    // window, so the record-driven rewrite below is meaningful.
    const cycling = buildDashboardViewData(
      profile,
      records,
      history,
      fertileNow!,
      "en",
    );
    expect(cycling.daySaveMessage).toBe(
      getDashboardCopy("en").saveMessageFertile,
    );

    const viewData = buildDashboardViewData(
      profile,
      records,
      history,
      fertileNow!,
      "en",
      { activePregnancy: pregnancyActiveRecord() },
    );
    expect(viewData.daySaveMessage).toBe(
      getDashboardCopy("en").saveMessagePregnancyActive,
    );
  });

  it("keeps the pregnancy-paused hint (not a blank one) while only the day-log pause suppresses predictions", () => {
    const viewData = buildDashboardViewData(
      pausedProfile,
      pausedRecords,
      buildCycleHistorySummary(pausedProfile, pausedRecords, pausedNow),
      pausedNow,
      "en",
      { activePregnancy: null },
    );

    expect(viewData.cycleHero.state).toBe("unknown");
    expect(viewData.predictionExplanation).toBe(
      getDashboardCopy("en").pregnancyPausedHint,
    );
  });
});

describe("loadDashboardScreenState pregnancy mode", () => {

  it("reads the active pregnancy and renders pregnancy dashboard view-data", async () => {
    const now = pregnancyNowForGaDays(171);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(pregnancyActiveRecord()),
    });
    const loadPregnancyModuleOwned = jest.fn().mockResolvedValue(false);

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
      loadPregnancyModuleOwned,
    });

    expect(storage.readActivePregnancy).toHaveBeenCalled();
    expect(state.viewData.mode).toBe("pregnancy");
    // An existing record renders from local data — the managed unlock gate is
    // never consulted.
    expect(loadPregnancyModuleOwned).not.toHaveBeenCalled();
  });

  it("reuses the already-loaded active pregnancy to show pregnancy metrics in the day-log editor", async () => {
    const now = pregnancyNowForGaDays(171);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(pregnancyActiveRecord()),
    });

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
      loadPregnancyModuleOwned: jest.fn().mockResolvedValue(false),
    });

    expect(state.editorViewData.visibility.showPregnancyMetrics).toBe(true);
    // No second pregnancy read for the editor's own visibility gate.
    expect(storage.readActivePregnancy).toHaveBeenCalledTimes(1);
  });

  it("shows pregnancy metrics in the day-log editor while a postpartum record is active", async () => {
    const now = new Date(2026, 6, 12);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      readActivePostpartum: jest
        .fn()
        .mockResolvedValue(createPostpartumRecord({ startedAt: "2026-07-01" })),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
    });

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
      loadPregnancyModuleOwned: jest.fn().mockResolvedValue(false),
    });

    expect(state.editorViewData.visibility.showPregnancyMetrics).toBe(true);
    expect(storage.readActivePostpartum).toHaveBeenCalledTimes(1);
  });

  it("hides pregnancy metrics in the day-log editor with no active pregnancy", async () => {
    const now = new Date(2026, 2, 17);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
    });

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
      loadPregnancyModuleOwned: jest.fn().mockResolvedValue(false),
    });

    expect(state.editorViewData.visibility.showPregnancyMetrics).toBe(false);
  });

  it("consults the unlock gate exactly once when paused with no record (locked)", async () => {
    const now = new Date(2026, 5, 1);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listDayLogRecordsInRange: jest
        .fn()
        .mockResolvedValue(positivePregnancyTestRecords("2026-06-01")),
    });
    const loadPregnancyModuleOwned = jest.fn().mockResolvedValue(false);

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
      loadPregnancyModuleOwned,
    });

    expect(loadPregnancyModuleOwned).toHaveBeenCalledTimes(1);
    expect(state.viewData.pregnancyEntryCard).toEqual(
      expect.objectContaining({ variant: "premium_locked" }),
    );
  });

  it("produces the start entry card when paused, no record, and unlocked", async () => {
    const now = new Date(2026, 5, 1);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listDayLogRecordsInRange: jest
        .fn()
        .mockResolvedValue(positivePregnancyTestRecords("2026-06-01")),
    });
    const loadPregnancyModuleOwned = jest.fn().mockResolvedValue(true);

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
      loadPregnancyModuleOwned,
    });

    expect(state.viewData.pregnancyEntryCard).toEqual(
      expect.objectContaining({ variant: "start_pregnancy" }),
    );
  });

  it("never consults the unlock gate on a plain cycle-mode load", async () => {
    const now = new Date(2026, 2, 17);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
    });
    const loadPregnancyModuleOwned = jest.fn().mockResolvedValue(false);

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
      loadPregnancyModuleOwned,
    });

    expect(loadPregnancyModuleOwned).not.toHaveBeenCalled();
    expect(state.viewData.mode).toBe("cycle");
    expect(state.viewData.pregnancyEntryCard).toBeUndefined();
    // The pregnancy-record list is read once for the cycle spans (GOV-407).
    expect(storage.listPregnancyRecords).toHaveBeenCalledTimes(1);
  });

  it("suppresses the entry card when an ended record covers the paused positive test", async () => {
    const now = new Date(2026, 5, 1);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listDayLogRecordsInRange: jest
        .fn()
        .mockResolvedValue(positivePregnancyTestRecords("2026-06-01")),
      listPregnancyRecords: jest
        .fn()
        .mockResolvedValue([endedPregnancyRecord("2026-06-05", "loss")]),
    });
    const loadPregnancyModuleOwned = jest.fn().mockResolvedValue(true);

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
      loadPregnancyModuleOwned,
    });

    expect(storage.listPregnancyRecords).toHaveBeenCalledTimes(1);
    expect(state.viewData.mode).toBe("cycle");
    expect(state.viewData.pregnancyEntryCard).toBeUndefined();
  });
});

// Cycle-return offer detection: buildDashboardViewData's
// postpartum branch computes `hasNewCycleStart` from the SAME
// profile/historyRecords it already has (no new storage read) via
// cycle-history-service.collectCycleStartDates, and threads it into
// buildPostpartumDashboardViewData.
describe("dashboard-view-service postpartum cycle-return offer", () => {
  function periodStartRecord(date: string): DayLogRecord {
    return {
      ...createEmptyDayLogRecord(date),
      isPeriod: true,
      cycleStart: true,
    };
  }

  it("shows the offer and hides the LAM card: active postpartum + a cycle start logged AFTER the birth", () => {
    const profile = createDefaultProfileRecord();
    const now = new Date(2026, 5, 20); // 2026-06-20
    const activePostpartum = createPostpartumRecord({
      startedAt: "2026-06-01",
      modeOfDelivery: "vaginal",
    });
    const records = [periodStartRecord("2026-06-15")];
    const history = buildCycleHistorySummary(profile, records, now);

    const viewData = buildDashboardViewData(profile, records, history, now, "en", {
      activePostpartum,
    });

    expect(viewData.mode).toBe("postpartum");
    expect(viewData.postpartumDashboard?.cycleReturnOffer.visible).toBe(true);
    expect(viewData.postpartumDashboard?.lamCard).toBeNull();
  });

  it("hides the offer and keeps the LAM card: the only logged cycle start is BEFORE the birth", () => {
    const profile = createDefaultProfileRecord();
    const now = new Date(2026, 5, 20);
    const activePostpartum = createPostpartumRecord({
      startedAt: "2026-06-01",
      modeOfDelivery: "vaginal",
    });
    // A pre-pregnancy period, well before the birth -- must not read as a
    // "new" (returning) cycle start.
    const records = [periodStartRecord("2026-01-10")];
    const history = buildCycleHistorySummary(profile, records, now);

    const viewData = buildDashboardViewData(profile, records, history, now, "en", {
      activePostpartum,
    });

    expect(viewData.mode).toBe("postpartum");
    expect(viewData.postpartumDashboard?.cycleReturnOffer.visible).toBe(false);
    expect(viewData.postpartumDashboard?.lamCard).not.toBeNull();
  });

  it("shows the postpartum cycle block, not a projection from the pre-pregnancy start, when no day-log pause exists", () => {
    // An LMP-dated pregnancy sets no day-log pause, so the projection still
    // runs from the pre-pregnancy start.
    const copy = getDashboardCopy("en");
    const profile = { ...createDefaultProfileRecord(), lastPeriodStart: "2025-09-01" };
    const now = new Date(2026, 5, 20);
    const records = [periodStartRecord("2025-09-01")];
    const history = buildCycleHistorySummary(profile, records, now);

    const viewData = buildDashboardViewData(profile, records, history, now, "en", {
      activePostpartum: createPostpartumRecord({ startedAt: "2026-06-01" }),
      showAdvancedFertilitySummary: true,
    });

    expect(viewData.cycleHero).toEqual(
      expect.objectContaining({
        state: "unknown",
        detail: copy.cycleHeroPostpartum,
        caption: "",
        upcomingOvulationLabel: null,
        progressPercent: null,
        phaseSegments: [],
        phaseCards: [],
      }),
    );
    expect(viewData.predictionExplanation).toBe(copy.postpartumCycleHint);
    expect(viewData.daySaveMessage).toBe(copy.saveMessagePregnancyConcluded);
  });

  it("drops the postpartum cycle block once a cycle start is logged after the birth", () => {
    const copy = getDashboardCopy("en");
    const profile = createDefaultProfileRecord();
    const now = new Date(2026, 5, 20);
    const records = [periodStartRecord("2026-06-15")];
    const history = buildCycleHistorySummary(profile, records, now);

    const viewData = buildDashboardViewData(profile, records, history, now, "en", {
      activePostpartum: createPostpartumRecord({ startedAt: "2026-06-01" }),
    });

    expect(viewData.cycleHero.detail).not.toBe(copy.cycleHeroPostpartum);
    expect(viewData.predictionExplanation).not.toBe(copy.postpartumCycleHint);
  });

  it("never builds a postpartum section (offer or LAM card) with no active postpartum record", () => {
    const profile = createDefaultProfileRecord();
    const now = new Date(2026, 5, 20);
    const records = [periodStartRecord("2026-06-15")];
    const history = buildCycleHistorySummary(profile, records, now);

    const viewData = buildDashboardViewData(profile, records, history, now, "en", {
      activePostpartum: null,
    });

    expect(viewData.mode).toBe("cycle");
    expect(viewData.postpartumDashboard).toBeUndefined();
  });
});

describe("loadDashboardScreenState postpartum cycle-return offer", () => {

  it("threads a day-log cycle start after the birth, read via listDayLogRecordsInRange, into the offer's visibility", async () => {
    const now = new Date(2026, 5, 20);
    const storage = createLocalAppStorageMock({
      readActivePostpartum: jest
        .fn()
        .mockResolvedValue(createPostpartumRecord({ startedAt: "2026-06-01" })),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        {
          ...createEmptyDayLogRecord("2026-06-15"),
          isPeriod: true,
          cycleStart: true,
        },
      ]),
    });

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
    });

    expect(state.viewData.mode).toBe("postpartum");
    expect(state.viewData.postpartumDashboard?.cycleReturnOffer.visible).toBe(
      true,
    );
  });

  it("keeps the offer hidden when no day-log cycle start exists after the birth", async () => {
    const now = new Date(2026, 5, 20);
    const storage = createLocalAppStorageMock({
      readActivePostpartum: jest
        .fn()
        .mockResolvedValue(createPostpartumRecord({ startedAt: "2026-06-01" })),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
    });

    const state = await loadDashboardScreenState(storage, now, "en", {}, {
    });

    expect(state.viewData.postpartumDashboard?.cycleReturnOffer.visible).toBe(
      false,
    );
    expect(state.viewData.postpartumDashboard?.lamCard).not.toBeNull();
  });
});

describe("loadDashboardScreenState postpartum stale window", () => {
  const locale = "en";

  function storageWithPostpartum(startedAt: string) {
    return createLocalAppStorageMock({
      readActivePostpartum: jest.fn().mockResolvedValue(
        createPostpartumRecord({ startedAt }),
      ),
    });
  }

  it("falls back to cycle mode with a stale card once postpartum leaves the 26-week window", async () => {
    // Started ~30 weeks before "today": outside POSTPARTUM_TRACKABLE_WEEKS_MAX.
    const state = await loadDashboardScreenState(
      storageWithPostpartum("2026-01-01"),
      parseLocalDate("2026-08-01")!,
      locale,
    );

    expect(state.viewData.mode).toBe("cycle");
    expect(state.viewData.postpartumStaleCard).toBeDefined();
    expect(state.viewData.postpartumDashboard).toBeUndefined();
  });

  it("falls back to plain cycle mode for a degenerate future-dated postpartum record", async () => {
    // startedAt after "today" resolves no weeks-since-birth at all: neither
    // the postpartum dashboard nor the stale card renders, never a crash.
    const state = await loadDashboardScreenState(
      storageWithPostpartum("2026-12-01"),
      parseLocalDate("2026-08-01")!,
      locale,
    );

    expect(state.viewData.mode).toBe("cycle");
    expect(state.viewData.postpartumStaleCard).toBeUndefined();
    expect(state.viewData.postpartumDashboard).toBeUndefined();
  });

  it("renders the postpartum dashboard while inside the window", async () => {
    const state = await loadDashboardScreenState(
      storageWithPostpartum("2026-07-01"),
      parseLocalDate("2026-08-01")!,
      locale,
    );

    expect(state.viewData.mode).toBe("postpartum");
    expect(state.viewData.postpartumDashboard).toBeDefined();
  });
});

describe("loadDashboardScreenState predictionsSuppressed", () => {
  const profile: ProfileRecord = {
    ...createDefaultProfileRecord(),
    lastPeriodStart: "2026-03-01",
    cycleLength: 28,
    periodLength: 5,
  };
  const cycleStart: DayLogRecord = {
    ...createEmptyDayLogRecord("2026-03-01"),
    isPeriod: true,
    cycleStart: true,
  };
  const deps = { loadPregnancyModuleOwned: jest.fn().mockResolvedValue(false) };

  it("is set by an active pregnancy record with no day-log pause", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profile),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([cycleStart]),
      readActivePregnancy: jest.fn().mockResolvedValue(pregnancyActiveRecord()),
    });

    const state = await loadDashboardScreenState(storage, new Date(2026, 2, 25), "en", {}, deps);

    expect(state.predictionsSuppressed).toBe(true);
  });

  it("is set by the day-log pause with no pregnancy record", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profile),
      listDayLogRecordsInRange: jest
        .fn()
        .mockResolvedValue([cycleStart, ...positivePregnancyTestRecords("2026-03-20")]),
    });

    const state = await loadDashboardScreenState(storage, new Date(2026, 2, 25), "en", {}, deps);

    expect(state.predictionsSuppressed).toBe(true);
  });

  it("is set while postpartum awaits a cycle start after the birth, and lifts once one follows it", async () => {
    const load = async (birthDate: string) =>
      (
        await loadDashboardScreenState(
          createLocalAppStorageMock({
            readProfileRecord: jest.fn().mockResolvedValue(profile),
            listDayLogRecordsInRange: jest.fn().mockResolvedValue([cycleStart]),
            readActivePostpartum: jest
              .fn()
              .mockResolvedValue(createPostpartumRecord({ startedAt: birthDate })),
            listPostpartumRecords: jest
              .fn()
              .mockResolvedValue([createPostpartumRecord({ startedAt: birthDate })]),
          }),
          new Date(2026, 2, 25),
          "en",
          {},
          deps,
        )
      ).predictionsSuppressed;

    expect(await load("2026-03-01")).toBe(true);
    expect(await load("2026-02-20")).toBe(false);
  });

  it.each([
    ["postpartum never started", { pregnancies: [endedPregnancy("birth", "2026-03-01")] }],
    [
      "postpartum ended manually",
      {
        pregnancies: [endedPregnancy("birth", "2026-03-01")],
        postpartumRecords: [endedPostpartum("2026-03-01")],
      },
    ],
    ["postpartum from a birth date, ended", { postpartumRecords: [endedPostpartum("2026-03-01")] }],
  ])(
    "stays set after a birth with no active postpartum (%s), without reading ownership",
    async (
      _label,
      birth: { pregnancies?: PregnancyRecord[]; postpartumRecords?: PostpartumRecord[] },
    ) => {
      const loadPregnancyModuleOwned = jest.fn().mockResolvedValue(false);
      const state = await loadDashboardScreenState(
        createLocalAppStorageMock({
          readProfileRecord: jest.fn().mockResolvedValue(profile),
          listDayLogRecordsInRange: jest.fn().mockResolvedValue([cycleStart]),
          listPregnancyRecords: jest.fn().mockResolvedValue(birth.pregnancies ?? []),
          listPostpartumRecords: jest.fn().mockResolvedValue(birth.postpartumRecords ?? []),
        }),
        new Date(2026, 2, 25),
        "en",
        {},
        { loadPregnancyModuleOwned },
      );

      expect(state.predictionsSuppressed).toBe(true);
      expect(state.viewData.predictionExplanation).toBe(
        getDashboardCopy("en").postpartumCycleHint,
      );
      expect(loadPregnancyModuleOwned).not.toHaveBeenCalled();
    },
  );

  it("lifts after a birth once a cycle start follows it, and ignores a loss", async () => {
    const load = async (pregnancies: PregnancyRecord[]) =>
      (
        await loadDashboardScreenState(
          createLocalAppStorageMock({
            readProfileRecord: jest.fn().mockResolvedValue(profile),
            listDayLogRecordsInRange: jest.fn().mockResolvedValue([cycleStart]),
            listPregnancyRecords: jest.fn().mockResolvedValue(pregnancies),
          }),
          new Date(2026, 2, 25),
          "en",
          {},
          deps,
        )
      ).predictionsSuppressed;

    expect(await load([endedPregnancy("birth", "2026-02-20")])).toBe(false);
    expect(await load([endedPregnancy("loss", "2026-03-01")])).toBe(false);
  });

  it("is clear with neither signal", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profile),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([cycleStart]),
    });

    const state = await loadDashboardScreenState(storage, new Date(2026, 2, 25), "en", {}, deps);

    expect(state.predictionsSuppressed).toBe(false);
  });
});

describe("journal entry day", () => {
  it("resolves yesterday as the previous local civil date across month, year and clock changes", () => {
    expect(resolveJournalEntryDate(new Date(2026, 2, 1, 0, 5), "yesterday")).toBe("2026-02-28");
    expect(resolveJournalEntryDate(new Date(2027, 0, 1, 0, 5), "yesterday")).toBe("2026-12-31");
    // The days after the EU and US daylight-saving changes, near midnight.
    expect(resolveJournalEntryDate(new Date(2026, 2, 30, 0, 30), "yesterday")).toBe("2026-03-29");
    expect(resolveJournalEntryDate(new Date(2026, 10, 2, 23, 30), "yesterday")).toBe("2026-11-01");
    expect(resolveJournalEntryDate(new Date(2026, 10, 2, 23, 30), "today")).toBe("2026-11-02");
  });

  it("names the edited day only while it is not today", () => {
    const now = new Date(2026, 5, 3, 9, 0);
    const today = buildJournalEntrySwitchViewData(now, "today", "ru");
    const yesterday = buildJournalEntrySwitchViewData(now, "yesterday", "ru");

    expect(today.entryDateLabel).toBeNull();
    expect(today.groupLabel).toBe("Изменить дату записи");
    expect(today.options.map((option) => [option.day, option.date, option.label])).toEqual([
      ["yesterday", "2026-06-02", "Вчера"],
      ["today", "2026-06-03", "Сегодня"],
    ]);
    expect(yesterday.selected).toBe("yesterday");
    expect(yesterday.entryDateLabel).toMatch(/2 июня/);
  });

  it("loads yesterday's record and editor for the chosen day, with the plain save message", async () => {
    const yesterdayRecord: DayLogRecord = {
      ...createEmptyDayLogRecord("2026-06-02"),
      mood: 4,
    };
    const readDayLogRecord = jest.fn(async (date: string) =>
      date === "2026-06-02" ? yesterdayRecord : createEmptyDayLogRecord(date),
    );
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-05-25",
      }),
      readDayLogRecord,
    });
    const now = new Date(2026, 5, 3, 9, 0);

    const state = await loadDashboardScreenState(storage, now, "en", {
      entryDay: "yesterday",
    });
    const todayState = await loadDashboardScreenState(storage, now, "en");

    expect(readDayLogRecord).toHaveBeenCalledWith("2026-06-02");
    expect(state.entry).toEqual(expect.objectContaining({ date: "2026-06-02", mood: 4 }));
    expect(state.entrySwitch.selected).toBe("yesterday");
    expect(state.editorViewData.dateLabel).not.toBe(todayState.editorViewData.dateLabel);
    expect(state.viewData.daySaveMessage).toBe(state.editorViewData.actions.savedLabel);
    expect(todayState.entry.date).toBe("2026-06-03");
    expect(todayState.entrySwitch.selected).toBe("today");
    expect(todayState.viewData.daySaveMessage).not.toBe(
      todayState.editorViewData.actions.savedLabel,
    );
  });
});
