import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { getStatsCopy } from "../i18n/stats-copy";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import type { CompletedCycleSummary } from "../models/stats";
import { createDefaultSymptomRecords } from "../models/symptom";
import { buildStatsSexActivityInsight } from "./stats-sex-activity-insights-service";
import { buildStatsViewData } from "./stats-view-service";

function cycle(startDate: string, nextStartDate: string, cycleLength: number): CompletedCycleSummary {
  return {
    startDate,
    nextStartDate,
    cycleLength,
    periodLength: 5,
    observedPeriodLength: 5,
    factorKeys: [],
    comparisonKind: "variable",
  };
}

function sexOn(date: string, sexActivity: string): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), sexActivity } as DayLogRecord;
}

const THREE_28_DAY_CYCLES = {
  completedCycles: [
    cycle("2026-01-01", "2026-01-29", 28),
    cycle("2026-01-29", "2026-02-26", 28),
    cycle("2026-02-26", "2026-03-26", 28),
  ],
};

describe("buildStatsSexActivityInsight", () => {
  it("stays empty below three completed cycles", () => {
    const insight = buildStatsSexActivityInsight(
      { completedCycles: THREE_28_DAY_CYCLES.completedCycles.slice(0, 2) },
      [sexOn("2026-01-02", "protected"), sexOn("2026-01-03", "protected"), sexOn("2026-01-30", "unprotected")],
    );

    expect(insight).toBeNull();
  });

  it("stays empty below three counted days, skipping none and days outside completed cycles", () => {
    const insight = buildStatsSexActivityInsight(THREE_28_DAY_CYCLES, [
      sexOn("2025-12-31", "protected"),
      sexOn("2026-01-02", "protected"),
      sexOn("2026-01-03", "none"),
      sexOn("2026-02-27", "unprotected"),
      sexOn("2026-03-26", "protected"),
    ]);

    expect(insight).toBeNull();
  });

  it("counts protected and unprotected days into weekly cycle-day buckets", () => {
    const insight = buildStatsSexActivityInsight(THREE_28_DAY_CYCLES, [
      sexOn("2026-01-01", "protected"),
      sexOn("2026-01-07", "unprotected"),
      sexOn("2026-02-05", "protected"),
      sexOn("2026-03-25", "unprotected"),
      sexOn("2026-03-26", "unprotected"),
    ]);

    expect(insight).toEqual({
      buckets: [
        { dayStart: 1, dayEnd: 7, protected: 1, unprotected: 1, total: 2, percentage: 50 },
        { dayStart: 8, dayEnd: 14, protected: 1, unprotected: 0, total: 1, percentage: 25 },
        { dayStart: 15, dayEnd: 21, protected: 0, unprotected: 0, total: 0, percentage: 0 },
        { dayStart: 22, dayEnd: 28, protected: 0, unprotected: 1, total: 1, percentage: 25 },
      ],
      totalDays: 4,
      protectedDays: 2,
      unprotectedDays: 2,
      cycleCount: 3,
    });
  });

  it("lists buckets only up to the longest completed cycle, with an open 29+ bucket", () => {
    const short = buildStatsSexActivityInsight(
      {
        completedCycles: [
          cycle("2026-01-01", "2026-01-21", 20),
          cycle("2026-01-21", "2026-02-10", 20),
          cycle("2026-02-10", "2026-03-02", 20),
        ],
      },
      [sexOn("2026-01-01", "protected"), sexOn("2026-01-20", "protected"), sexOn("2026-02-10", "protected")],
    );
    expect(short?.buckets.map((bucket) => [bucket.dayStart, bucket.dayEnd])).toEqual([
      [1, 7],
      [8, 14],
      [15, 21],
    ]);

    const long = buildStatsSexActivityInsight(
      {
        completedCycles: [
          cycle("2026-01-01", "2026-02-05", 35),
          cycle("2026-02-05", "2026-03-05", 28),
          cycle("2026-03-05", "2026-04-02", 28),
        ],
      },
      [sexOn("2026-01-29", "unprotected"), sexOn("2026-02-04", "protected"), sexOn("2026-02-05", "protected")],
    );
    expect(long?.buckets.map((bucket) => [bucket.dayStart, bucket.dayEnd])).toEqual([
      [1, 7],
      [8, 14],
      [15, 21],
      [22, 28],
      [29, null],
    ]);
    expect(long?.buckets[4]).toMatchObject({ protected: 1, unprotected: 1, total: 2 });
    expect(long?.buckets[0]).toMatchObject({ protected: 1, total: 1 });
  });

  it("compares the stored value trimmed and lower-cased", () => {
    const insight = buildStatsSexActivityInsight(THREE_28_DAY_CYCLES, [
      sexOn("2026-01-02", " Protected "),
      sexOn("2026-01-30", "UNPROTECTED"),
      sexOn("2026-02-27", "protected\n"),
      sexOn("2026-02-28", " None "),
    ]);

    expect(insight).toMatchObject({ totalDays: 3, protectedDays: 2, unprotectedDays: 1 });
  });
});

function profile(overrides?: Partial<ProfileRecord>): ProfileRecord {
  return {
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
    dismissedOnboardingHelperNoticeKey: null,
    ...overrides,
  };
}

function periodStart(date: string): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), isPeriod: true, cycleStart: true };
}

const HISTORY = [
  periodStart("2025-12-20"),
  periodStart("2026-01-17"),
  periodStart("2026-02-14"),
  periodStart("2026-03-14"),
];
const NOW = new Date(2026, 2, 20);

describe("buildStatsViewData sex activity section", () => {
  it("is absent while the owner hides sex tracking", () => {
    const viewData = buildStatsViewData(
      profile({ hideSexChip: true }),
      [...HISTORY, sexOn("2025-12-22", "protected"), sexOn("2025-12-23", "protected"), sexOn("2026-01-20", "protected")],
      createDefaultSymptomRecords(),
      NOW,
    );

    expect(viewData.hasInsights).toBe(true);
    expect(viewData.sexActivity).toBeUndefined();
  });

  it("shows the empty state below the minimum logged days", () => {
    const viewData = buildStatsViewData(
      profile(),
      [...HISTORY, sexOn("2025-12-22", "protected"), sexOn("2026-03-15", "protected")],
      createDefaultSymptomRecords(),
      NOW,
    );

    expect(viewData.sexActivity).toEqual({
      title: "Logged sex by cycle day",
      subtitle:
        "Days you marked sex in completed cycles, grouped by cycle day. Only what you logged is counted.",
      emptyLabel:
        "Not enough logged data yet: this view needs a few completed cycles with sex days marked.",
      insight: null,
    });
  });

  it("labels buckets from completed cycles only, in the owner's language", () => {
    const records = [
      ...HISTORY,
      sexOn("2025-12-01", "protected"),
      sexOn("2025-12-22", "protected"),
      sexOn("2026-01-25", "unprotected"),
      sexOn("2026-02-16", "protected"),
      sexOn("2026-02-20", "unprotected"),
      sexOn("2026-03-15", "unprotected"),
    ];

    const en = buildStatsViewData(profile(), records, createDefaultSymptomRecords(), NOW).sexActivity?.insight;
    expect(en?.summaryLabel).toBe("4 logged days in completed cycles");
    expect(en?.cyclesLabel).toBe("Completed cycles: 3");
    expect(en?.note).toBe(
      "A count of your own entries. It does not estimate the chance of pregnancy and is not a method of contraception.",
    );
    expect(en?.buckets.map((bucket) => [bucket.rangeLabel, bucket.totalLabel, bucket.splitLabel])).toEqual([
      ["Days 1–7", "3 days", "Protected: 2 · Unprotected: 1"],
      ["Days 8–14", "1 day", "Protected: 0 · Unprotected: 1"],
      ["Days 15–21", "0 days", "Protected: 0 · Unprotected: 0"],
      ["Days 22–28", "0 days", "Protected: 0 · Unprotected: 0"],
    ]);
    expect(en?.buckets[0]?.percentage).toBe(75);

    const ru = buildStatsViewData(profile(), records, createDefaultSymptomRecords(), NOW, "ru").sexActivity?.insight;
    expect(ru?.summaryLabel).toBe("4 отмеченных дня в завершённых циклах");
    expect(ru?.buckets[0]?.totalLabel).toBe("3 дня");
    expect(ru?.buckets[2]?.totalLabel).toBe("0 дней");

    const fr = buildStatsViewData(profile(), records, createDefaultSymptomRecords(), NOW, "fr").sexActivity?.insight;
    expect(fr?.buckets[0]?.splitLabel).toBe("Protégé : 2 · Non protégé : 1");
  });

  it("labels the open 29+ bucket once a completed cycle reaches it", () => {
    const records = [
      periodStart("2025-12-10"),
      periodStart("2026-01-14"),
      periodStart("2026-02-11"),
      periodStart("2026-03-11"),
      sexOn("2026-01-09", "protected"),
      sexOn("2026-01-15", "unprotected"),
      sexOn("2026-02-12", "protected"),
    ];

    const insight = buildStatsViewData(profile({ lastPeriodStart: "2026-03-11" }), records, createDefaultSymptomRecords(), NOW)
      .sexActivity?.insight;
    expect(insight?.buckets.map((bucket) => bucket.rangeLabel)).toEqual([
      "Days 1–7",
      "Days 8–14",
      "Days 15–21",
      "Days 22–28",
      "Day 29 and later",
    ]);
    expect(insight?.buckets[4]?.splitLabel).toBe("Protected: 1 · Unprotected: 0");
  });

  it("words singular and plural counts and the open bucket in every interface language", () => {
    for (const locale of ["en", "de", "es", "fr", "it", "ru"]) {
      const copy = getStatsCopy(locale);
      expect(copy.sexActivitySummary(1)).toMatch(/^1 /);
      expect(copy.sexActivitySummary(5)).toMatch(/^5 /);
      expect(copy.sexActivitySummary(1)).not.toBe(copy.sexActivitySummary(5).replace(/^5/, "1"));
      expect(copy.sexActivityBucketDays(1)).toMatch(/^1 /);
      expect(copy.sexActivityBucketDays(5)).toMatch(/^5 /);
      expect(copy.sexActivityDaysOpen(29)).toContain("29");
      expect(copy.sexActivityDaysRange(1, 7)).toMatch(/1–7/);
      expect(copy.sexActivityCycles(3)).toContain("3");
      expect(copy.sexActivitySplit("P", 2, "U", 1)).toMatch(/^P ?: 2 · U ?: 1$/);
      expect(copy.sexActivityNote.length).toBeGreaterThan(0);
    }
    expect(getStatsCopy("ru").sexActivityBucketDays(2)).toBe("2 дня");
    // French takes the singular for 0 and 1, and still prints the real count.
    const fr = getStatsCopy("fr");
    expect(fr.sexActivityBucketDays(0)).toBe("0 jour");
    expect(fr.sexActivitySummary(0)).toMatch(/^0 jour enregistré /);
    expect(fr.symptomFrequencySummary(0)).toBe("0 jour");
    expect(fr.phaseMoodCount(0)).toBe("0 jour enregistré");
    expect(fr.phaseSymptomsDays(0)).toBe("0 jour enregistré dans cette phase");
    expect(getStatsCopy("de").sexActivityDaysOpen(29)).toBe("Ab Tag 29");
  });

  it("has copy in every interface language", () => {
    for (const locale of ["en", "de", "es", "fr", "it", "ru"]) {
      const section = buildStatsViewData(profile(), HISTORY, createDefaultSymptomRecords(), NOW, locale).sexActivity;
      expect(section?.title).toBeTruthy();
      expect(section?.emptyLabel).toBeTruthy();
      if (locale !== "en") {
        expect(section?.title).not.toBe("Logged sex by cycle day");
      }
    }
  });
});

// The aggregate is an owner-only view: nothing that leaves the device or
// reaches a reduced-trust reader (partner share, sync, export) may import it.
describe("sex activity aggregate import boundary", () => {
  const repoRoot = join(__dirname, "..", "..");

  function listSourceFiles(directory: string): string[] {
    return readdirSync(join(repoRoot, directory), { withFileTypes: true }).flatMap((entry) => {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) {
        return listSourceFiles(path);
      }
      return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
  }

  function importers(moduleName: string): string[] {
    const pattern = new RegExp(
      `(?:from |require\\(|import\\()"[./]*(?:services/)?${moduleName}"`,
    );
    return listSourceFiles("src").filter((file) =>
      pattern.test(readFileSync(join(repoRoot, file), "utf8")),
    );
  }

  it("is built only by the stats view service", () => {
    expect(importers("stats-sex-activity-insights-service")).toEqual([
      "src/services/stats-view-service.ts",
    ]);
  });

  it("reaches only the owner stats screens through the stats view service", () => {
    for (const file of importers("stats-view-service")) {
      expect(file).toMatch(/^src\/ui\/screens\/(Stats[A-Za-z]*\.tsx|stats\/)/);
    }
  });
});
