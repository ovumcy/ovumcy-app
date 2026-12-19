import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import type { CompletedCycleSummary } from "../models/stats";
import {
  addDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";
import {
  buildStatsCycleStack,
  type BuildStatsCycleStackInput,
} from "./stats-cycle-stack-service";
import { buildStatsViewData } from "./stats-view-service";

function cycle(
  startDate: string,
  cycleLength: number,
  periodLength = 5,
): CompletedCycleSummary {
  return {
    startDate,
    nextStartDate: formatLocalDate(
      addDays(parseLocalDate(startDate)!, cycleLength),
    ),
    cycleLength,
    periodLength,
    observedPeriodLength: periodLength,
    factorKeys: [],
    comparisonKind: "variable",
  };
}

function build(overrides: Partial<BuildStatsCycleStackInput> = {}) {
  return buildStatsCycleStack({
    completedCycles: [cycle("2026-01-01", 28), cycle("2026-01-29", 28)],
    records: [],
    locale: "en",
    lutealPhase: 14,
    showHistoricalPhases: true,
    predictionsSuppressed: false,
    noShiftStarts: new Set(),
    formatDate: (value) => `on ${value}`,
    predictionDisclaimer: "Estimates only.",
    ...overrides,
  });
}

describe("buildStatsCycleStack", () => {
  it("shows the latest four oldest first on the longest cycle's axis, noting the hidden rest", () => {
    const stack = build({
      completedCycles: [
        cycle("2025-10-01", 40),
        cycle("2025-11-10", 26),
        cycle("2025-12-06", 30),
        cycle("2026-01-05", 28),
        cycle("2026-02-02", 32),
      ],
    })!;

    expect(stack.rows.map((row) => row.key)).toEqual([
      "2025-11-10",
      "2025-12-06",
      "2026-01-05",
      "2026-02-02",
    ]);
    expect(stack.axisDays).toBe(32);
    expect(stack.countNote).toBe("Showing 4 of 5 completed cycles.");
    expect(stack.hiddenNote).toMatch(/Older cycles are left out/);
    const shortest = stack.rows[0]!;
    expect(shortest.days).toHaveLength(32);
    expect(shortest.days.filter((cell) => cell.inCycle)).toHaveLength(26);
    expect(shortest.lengthLabel).toBe("26 d");
    expect(build()!.hiddenNote).toBeUndefined();
  });

  it("paints the observed period and the located phases, with a continuous fertile run", () => {
    const row = build()!.rows[0]!;
    const phases = row.days.map((cell) => cell.phase);

    expect(phases.slice(0, 5)).toEqual(Array(5).fill("menstrual"));
    expect(phases[5]).toBe("follicular");
    // 28-day cycle, 14-day luteal phase: ovulation on day 14, fertile 9-14.
    expect(phases[13]).toBe("ovulation");
    expect(phases[14]).toBe("luteal");
    expect(
      row.days.filter((cell) => cell.isFertile).map((cell) => cell.day),
    ).toEqual([9, 10, 11, 12, 13, 14]);
    expect(row.accessibilityLabel).toBe(
      "Cycle starting on 2026-01-01. Length: 28 d. Period: 5 d. Days with an entry: 0. " +
        "Estimated fertile window: day 9 to day 14.",
    );
  });

  it("lets a fertile day overlap the period without claiming a peak there", () => {
    // A 19-day cycle ovulates on day 5, inside the 6 recorded period days.
    const row = build({
      completedCycles: [cycle("2026-01-01", 19, 6), cycle("2026-01-20", 19, 6)],
    })!.rows[0]!;

    expect(row.days[4]!.phase).toBe("menstrual");
    expect(row.days[4]!.isFertile).toBe(true);
    expect(row.days.some((cell) => cell.phase === "ovulation")).toBe(false);
  });

  it("keeps the recorded days and drops every ovulation-derived mark on a clamped cycle", () => {
    const row = build({
      completedCycles: [cycle("2026-01-01", 15), cycle("2026-01-16", 15)],
    })!.rows[0]!;

    expect(row.days.map((cell) => cell.phase).slice(0, 6)).toEqual([
      "menstrual",
      "menstrual",
      "menstrual",
      "menstrual",
      "menstrual",
      "follicular",
    ]);
    expect(
      row.days.some((cell) => cell.isFertile || cell.phase === "ovulation"),
    ).toBe(false);
    expect(row.days.some((cell) => cell.phase === "luteal")).toBe(false);
    expect(row.accessibilityLabel).not.toMatch(/fertile/);
  });

  it.each([
    ["the preference is off", { showHistoricalPhases: false }],
    ["predictions are suppressed", { predictionsSuppressed: true }],
  ])(
    "draws only the recorded period and bare length when %s",
    (_name, overrides) => {
      const stack = build(overrides)!;
      const row = stack.rows[0]!;

      expect(
        row.days
          .filter((cell) => cell.phase !== null)
          .map((cell) => cell.phase),
      ).toEqual(Array(5).fill("menstrual"));
      expect(row.days.some((cell) => cell.isFertile)).toBe(false);
      expect(stack.showPhases).toBe(false);
      expect(stack.estimateNote).toBeUndefined();
      expect(stack.legend.map((item) => item.key)).toEqual([
        "period",
        "other",
        "logged",
      ]);
    },
  );

  it("names the estimate and lists every phase in the key while phases are drawn", () => {
    const stack = build()!;

    expect(stack.legend.map((item) => item.key)).toEqual([
      "period",
      "follicular",
      "ovulation",
      "luteal",
      "fertile",
      "logged",
    ]);
    expect(stack.estimateNote).toBe(
      "Phases and the fertile window are estimated from cycle lengths, not measured. Estimates only.",
    );
  });

  it("tags a no-shift cycle, draws it without estimated phases and explains the tag once", () => {
    const stack = build({ noShiftStarts: new Set(["2026-01-01"]) })!;
    const [noShift, other] = stack.rows;

    expect(noShift!.noShiftTag).toBe("no shift");
    expect(noShift!.days.filter((cell) => cell.phase !== null)).toHaveLength(5);
    expect(noShift!.days.some((cell) => cell.isFertile)).toBe(false);
    expect(noShift!.accessibilityLabel).toMatch(/show no confirmed shift\.$/);
    expect(other!.noShiftTag).toBeUndefined();
    expect(other!.days.some((cell) => cell.isFertile)).toBe(true);
    expect(stack.noShiftNote).toMatch(/^No shift:/);
    expect(build()!.noShiftNote).toBeUndefined();
  });

  it("cuts a cycle longer than the axis cap and says so", () => {
    const stack = build({
      completedCycles: [cycle("2025-10-01", 70), cycle("2025-12-10", 28)],
    })!;

    expect(stack.axisDays).toBe(60);
    expect(stack.rows[0]!.truncated).toBe(true);
    expect(stack.rows[0]!.lengthLabel).toBe("70 d");
    expect(stack.rows[1]!.truncated).toBe(false);
    expect(stack.truncatedNote).toMatch(/cut off at the edge/);
    expect(build()!.truncatedNote).toBeUndefined();
  });

  it("marks days carrying an entry and counts them in the row's words", () => {
    const logged = { ...createEmptyDayLogRecord("2026-01-03"), isPeriod: true };
    const empty = createEmptyDayLogRecord("2026-01-04");
    const stack = build({ records: [logged, empty] })!;
    const row = stack.rows[0]!;

    expect(
      row.days.filter((cell) => cell.isLogged).map((cell) => cell.day),
    ).toEqual([3]);
    expect(row.accessibilityLabel).toContain("Days with an entry: 1.");
    expect(stack.rows[1]!.days.some((cell) => cell.isLogged)).toBe(false);
  });

  it.each(["de", "fr", "es", "it", "da", "ms", "ru"])(
    "renders every stack string in %s, none left in English",
    (locale) => {
      const completedCycles = [
        cycle("2025-10-01", 70),
        cycle("2025-12-10", 28),
        cycle("2026-01-07", 28),
        cycle("2026-02-04", 28),
        cycle("2026-03-04", 28),
      ];
      const english = build({
        completedCycles,
        noShiftStarts: new Set(["2026-01-07"]),
      })!;
      const stack = build({
        completedCycles,
        locale,
        noShiftStarts: new Set(["2026-01-07"]),
      })!;
      const strings = (view: typeof stack) => [
        view.title,
        view.subtitle,
        view.countNote,
        view.hiddenNote,
        view.noShiftNote,
        view.truncatedNote,
        view.estimateNote,
        // Phase names are shared words in some locales (luteal); the stack's own
        // legend entries are not.
        ...view.legend
          .filter(
            (item) =>
              item.key === "period" ||
              item.key === "fertile" ||
              item.key === "logged",
          )
          .map((item) => item.label),
        ...view.rows.flatMap((row) => [
          row.lengthLabel,
          row.accessibilityLabel,
          row.noShiftTag,
        ]),
      ];

      const [spoken, base] = [strings(stack), strings(english)];
      expect(spoken.filter(Boolean).length).toBeGreaterThanOrEqual(12);
      // The ranked row summary names its fertile window and the no-shift line.
      expect(stack.rows[1]!.accessibilityLabel).not.toBe(
        english.rows[1]!.accessibilityLabel,
      );
      expect(stack.rows[0]!.accessibilityLabel).not.toBe(
        english.rows[0]!.accessibilityLabel,
      );
      for (const [index, text] of spoken.entries()) {
        if (
          text !== undefined &&
          base[index] !== undefined &&
          !/^\d+ \S+$/.test(text)
        ) {
          expect(text).not.toBe(base[index]);
        }
      }
    },
  );

  it("speaks the active locale", () => {
    const stack = build({ locale: "ru" })!;

    expect(stack.title).toBe("Ваши последние циклы рядом");
    expect(stack.rows[0]!.lengthLabel).toBe("28 дн.");
    expect(stack.rows[0]!.accessibilityLabel).toContain("Месячные: 5 дн.");
  });
});

describe("buildStatsViewData cycle stack", () => {
  const starts = [
    "2026-01-01",
    "2026-01-29",
    "2026-02-26",
    "2026-03-26",
    "2026-04-23",
  ];
  const now = new Date(2026, 4, 10, 12);

  function profile(overrides: Partial<ProfileRecord> = {}): ProfileRecord {
    return {
      lastPeriodStart: "2026-04-23",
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
      showHistoricalPhases: true,
      ...overrides,
    };
  }

  function records(extra: DayLogRecord[] = []): DayLogRecord[] {
    return [
      ...starts.map((date) => ({
        ...createEmptyDayLogRecord(date),
        isPeriod: true,
        cycleStart: true,
      })),
      ...extra,
    ];
  }

  function stackOf(
    profileOverrides: Partial<ProfileRecord>,
    extra: DayLogRecord[] = [],
    options: { suppressPredictions?: boolean } = {},
  ) {
    return buildStatsViewData(
      profile(profileOverrides),
      records(extra),
      [],
      now,
      "en",
      undefined,
      options,
    ).cycleStack;
  }

  it("draws the stack with estimated phases for a regular cycle", () => {
    const stack = stackOf({})!;

    expect(stack.showPhases).toBe(true);
    expect(stack.rows).toHaveLength(4);
    expect(
      stack.rows.every((row) => row.days.some((cell) => cell.isFertile)),
    ).toBe(true);
  });

  it.each([
    ["the preference is off", () => stackOf({ showHistoricalPhases: false })],
    ["the cycle is unpredictable", () => stackOf({ unpredictableCycle: true })],
    [
      "a pregnancy record is active",
      () => stackOf({}, [], { suppressPredictions: true }),
    ],
    [
      "a positive test pauses predictions",
      () =>
        stackOf({}, [
          {
            ...createEmptyDayLogRecord("2026-05-02"),
            pregnancyTest: "positive",
          },
        ]),
    ],
  ])("keeps recorded cycles but no estimated phases when %s", (_name, make) => {
    const stack = make()!;

    expect(stack.rows).toHaveLength(4);
    expect(stack.showPhases).toBe(false);
    expect(
      stack.rows.some((row) => row.days.some((cell) => cell.isFertile)),
    ).toBe(false);
    expect(
      stack.rows.every((row) =>
        row.days.every(
          (cell) => cell.phase === null || cell.phase === "menstrual",
        ),
      ),
    ).toBe(true);
  });

  it("is absent before the insights gate", () => {
    const viewData = buildStatsViewData(
      profile({ lastPeriodStart: "2026-01-29" }),
      records().slice(0, 2),
      [],
      new Date(2026, 1, 20),
    );

    expect(viewData.cycleStack).toBeUndefined();
  });
});
