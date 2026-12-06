import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { getStatsCopy } from "../i18n/stats-copy";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import { createDefaultSymptomRecords } from "../models/symptom";
import { addDays, formatLocalDate, parseLocalDate } from "./profile-settings-policy";
import { buildStatsCycleHistory } from "./stats-cycle-history-service";
import { buildStatsViewData } from "./stats-view-service";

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
    trackBBT: true,
    temperatureUnit: "c",
    trackCervicalMucus: false,
    hideSexChip: false,
    languageOverride: null,
    themeOverride: null,
    ...overrides,
  };
}

function shiftDate(start: string, offset: number): string {
  return formatLocalDate(addDays(parseLocalDate(start)!, offset));
}

// Readings on consecutive days from the cycle start (day 1), the first one on
// the flagged cycle-start day.
function cycle(
  start: string,
  values: readonly number[],
  extra: (record: DayLogRecord, day: number) => DayLogRecord = (record) => record,
): DayLogRecord[] {
  return values.map((bbt, index) => {
    const base = { ...createEmptyDayLogRecord(shiftDate(start, index)), bbt };
    return extra(
      index === 0 ? { ...base, isPeriod: true, cycleStart: true } : base,
      index + 1,
    );
  });
}

const low = Array<number>(6).fill(36.2);
const tail = (length: number, value: number) => Array<number>(length).fill(value);

// Five completed cycles of 28 days and a running one from 2026-03-14:
// 2025-10-25 recorded densely without a shift; 2025-11-22 with three readings
// only; 2025-12-20 the fourth-reading exception (three above, the third short
// of the margin, a fourth above); 2026-01-17 the one-dip exception;
// 2026-02-14 the standard rule on day 15, with an owner-excluded and an
// out-of-range reading and the measurement details.
const flat = cycle("2025-10-25", tail(28, 36.3));
const sparse = cycle("2025-11-22", [36.3, 36.3, 36.3]);
const fourthReading = cycle("2025-12-20", [
  ...low,
  36.3,
  36.3,
  36.3,
  36.3,
  ...tail(18, 36.5),
]);
const oneDip = cycle("2026-01-17", [...low, 36.3, 36.1, 36.3, 36.45, ...tail(18, 36.5)]);
const standard = cycle(
  "2026-02-14",
  [...tail(14, 36.2), ...tail(14, 36.6)],
  (record, day) => {
    if (day === 3) {
      return { ...record, bbtExcluded: true };
    }
    if (day === 4) {
      return { ...record, bbt: 38.5 };
    }
    if (day >= 20 && day <= 23) {
      return { ...record, bbtTime: day === 23 ? "09:00" : "06:30" };
    }
    if (day === 16) {
      return { ...record, newThermometer: true };
    }
    return record;
  },
);
const running = cycle("2026-03-14", [36.3, 36.3, 36.3]);
const records = [...flat, ...sparse, ...fourthReading, ...oneDip, ...standard, ...running];
const today = new Date(2026, 2, 21);

function view(
  overrides?: Partial<ProfileRecord>,
  extraRecords: DayLogRecord[] = [],
  options: Parameters<typeof buildStatsViewData>[6] = {},
  locale = "en",
  now = today,
) {
  return buildStatsViewData(
    profile(overrides),
    [...records, ...extraRecords],
    createDefaultSymptomRecords(),
    now,
    locale,
    undefined,
    options,
  ).cycleHistory;
}

function linesOf(row: { lines: { key: string; value: string }[] }) {
  return Object.fromEntries(row.lines.map((line) => [line.key, line.value]));
}

describe("stats cycle history (ovumcy-web WEB-587 part 1)", () => {
  it("lists every completed cycle newest first with the shift rule, the luteal estimate and the excluded readings", () => {
    const history = view({ trackBBTDetails: true })!;

    expect(history.title).toBe("Cycle history");
    expect(history.bbtNote).toContain("Excluded readings stay in your records.");
    expect(history.rows.map((row) => row.key)).toEqual([
      "2026-02-14",
      "2026-01-17",
      "2025-12-20",
      "2025-11-22",
      "2025-10-25",
    ]);
    expect(history.rows[0]!.title).toMatch(/^Start: /);
    expect(linesOf(history.rows[0]!)).toEqual({
      length: "28 d",
      shift: "Confirmed (standard rule)",
      // First elevated reading on day 15, ovulation estimated on day 14.
      luteal: "14 d",
      excluded: "2",
      details: "New thermometer from day 16; 1 reading far from the usual time",
    });
    expect(linesOf(history.rows[1]!)).toMatchObject({
      shift: "Confirmed (one-dip exception)",
      // Shift from day 7, ovulation estimated on day 6.
      luteal: "22 d",
      excluded: "0",
      details: "—",
    });
    expect(linesOf(history.rows[2]!).shift).toBe(
      "Confirmed (fourth-reading exception)",
    );
    expect(linesOf(history.rows[3]!)).toMatchObject({
      shift: "Not assessable (too few readings)",
      luteal: "—",
    });
    expect(linesOf(history.rows[4]!).shift).toBe("No shift");
  });

  it("names no temperature verdict while BBT is not tracked", () => {
    const history = view({ trackBBT: false, trackBBTDetails: true })!;

    expect(history.bbtNote).toBeUndefined();
    expect(history.rows.map((row) => Object.keys(linesOf(row)))).toEqual(
      Array(5).fill(["length"]),
    );
  });

  it("adds the measurement notes only with the details setting on", () => {
    const keys = Object.keys(linesOf(view()!.rows[0]!));

    expect(keys).toEqual(["length", "shift", "luteal", "excluded"]);
  });

  it("reads the detector's own verdict for a cycle with no shift and one with too few readings", () => {
    const result = buildStatsCycleHistory(
      { trackBBT: true, trackBBTDetails: false },
      {
        completedCycles: [
          { startDate: "2025-10-25", nextStartDate: "2025-11-22", cycleLength: 28 },
          { startDate: "2025-11-22", nextStartDate: "2025-12-20", cycleLength: 28 },
        ] as never,
      },
      [...flat, ...sparse],
      false,
    );

    expect(result.rows.map((row) => row.shift)).toEqual([
      { status: "not_assessable" },
      { status: "no_shift" },
    ]);
    expect(result.rows.map((row) => row.lutealLength)).toEqual([null, null]);
  });

  it.each([
    [
      "the day-log pause",
      {},
      [{ ...createEmptyDayLogRecord("2026-03-18"), pregnancyTest: "positive" as const }],
      {},
      today,
    ],
    ["an active pregnancy record", {}, [], { suppressPredictions: true }, today],
    [
      "a birth with no cycle start since",
      {},
      [],
      { postpartumBirthDate: "2026-03-16" },
      today,
    ],
    ["unpredictable mode", { unpredictableCycle: true }, [], {}, today],
    ["the overdue gate", {}, [], {}, new Date(2026, 4, 10)],
  ])(
    "withholds the luteal estimate under %s and keeps the recorded verdict",
    (_, overrides, extra, options, now) => {
      const history = view(overrides, extra, options, "en", now)!;

      for (const row of history.rows) {
        expect(linesOf(row).luteal).toBeUndefined();
      }
      expect(linesOf(history.rows[0]!).shift).toBe("Confirmed (standard rule)");
    },
  );

  it.each([
    ["en", "1 reading far", "5 readings far", "2 readings far"],
    ["de", "1 Messung weit", "5 Messungen weit", "2 Messungen weit"],
    ["fr", "1 mesure loin", "5 mesures loin", "2 mesures loin"],
    ["ru", "1 измерение далеко", "5 измерений далеко", "2 измерения далеко"],
    ["es", "1 lectura lejos", "5 lecturas lejos", "2 lecturas lejos"],
    ["it", "1 misurazione lontana", "5 misurazioni lontane", "2 misurazioni lontane"],
  ])("counts readings far from the usual time in %s", (locale, one, many, few) => {
    const copy = getStatsCopy(locale).cycleHistory;

    expect(copy.farFromUsual(1)).toContain(one);
    expect(copy.farFromUsual(5)).toContain(many);
    expect(copy.farFromUsual(2)).toContain(few);
    expect(copy.newThermometer(16)).toContain("16");
  });

  it("shows no table before the stats screen has insights", () => {
    const history = buildStatsViewData(
      profile(),
      [...standard, ...running],
      createDefaultSymptomRecords(),
      today,
    ).cycleHistory;

    expect(history).toBeUndefined();
  });

  it("renders the table in all six locales", () => {
    for (const locale of ["en", "de", "fr", "ru", "es", "it"]) {
      const history = view({ trackBBTDetails: true }, [], {}, locale)!;

      expect(history.rows[0]!.lines.every((line) => line.label.length > 0)).toBe(true);
      expect(linesOf(history.rows[0]!).details).toMatch(/16/);
      expect(history.subtitle.length).toBeGreaterThan(0);
      expect(history.caption.length).toBeGreaterThan(0);
    }
  });
});

// The table is an owner-only view: nothing that leaves the device or reaches a
// reduced-trust reader (partner share, sync, export) may import it.
describe("cycle history import boundary", () => {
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

  it("is built only by the stats view service", () => {
    const pattern = /(?:from |require\(|import\()"[./]*(?:services\/)?stats-cycle-history-service"/;
    expect(
      listSourceFiles("src").filter((file) =>
        pattern.test(readFileSync(join(repoRoot, file), "utf8")),
      ),
    ).toEqual(["src/services/stats-view-service.ts"]);
  });
});
