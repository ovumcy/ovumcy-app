import {
  createEmptyDayLogRecord,
  isBarePeriodDay,
  type DayLogRecord,
} from "../models/day-log";
import { createDefaultProfileRecord } from "../models/profile";
import {
  appendAutoFilledPeriodDays,
  collectAutoFilledPeriodDaysToClear,
} from "./period-auto-fill-service";

function periodDay(date: string, overrides: Partial<DayLogRecord> = {}): DayLogRecord {
  return {
    ...createEmptyDayLogRecord(date),
    isPeriod: true,
    ...overrides,
  };
}

function filledDay(date: string, overrides: Partial<DayLogRecord> = {}): DayLogRecord {
  return periodDay(date, { autoFilledFrom: "2026-05-05", ...overrides });
}

describe("isBarePeriodDay", () => {
  it("returns true for a bare period-only day", () => {
    expect(isBarePeriodDay(periodDay("2026-05-06"))).toBe(true);
  });

  it("returns false when the day was explicitly marked as a cycle start", () => {
    expect(
      isBarePeriodDay(periodDay("2026-05-06", { cycleStart: true })),
    ).toBe(false);
  });

  it("returns false when the user added any extra signal to the day", () => {
    expect(
      isBarePeriodDay(periodDay("2026-05-06", { flow: "light" })),
    ).toBe(false);
    expect(
      isBarePeriodDay(periodDay("2026-05-06", { mood: 4 })),
    ).toBe(false);
    expect(
      isBarePeriodDay(
        periodDay("2026-05-06", { symptomIDs: ["cramps"] }),
      ),
    ).toBe(false);
    expect(
      isBarePeriodDay(periodDay("2026-05-06", { notes: "  noted  " })),
    ).toBe(false);
  });

  it.each([
    ["a pregnancy test", { pregnancyTest: "negative" as const }],
    ["a weight", { weightKg: 61 }],
    ["a blood pressure reading", { bpSystolic: 118, bpDiastolic: 76 }],
  ])("returns false for a day that holds %s", (_label, overrides) => {
    expect(isBarePeriodDay(periodDay("2026-05-06", overrides))).toBe(false);
  });
});

describe("collectAutoFilledPeriodDaysToClear", () => {
  it("collects every day the tick filled", () => {
    const records = [
      filledDay("2026-05-06"),
      filledDay("2026-05-07"),
      filledDay("2026-05-08"),
      filledDay("2026-05-09"),
    ];
    const cleared = collectAutoFilledPeriodDaysToClear(records, "2026-05-05", 5);
    expect(cleared.map((record) => record.date)).toEqual([
      "2026-05-06",
      "2026-05-07",
      "2026-05-08",
      "2026-05-09",
    ]);
  });

  it.each([
    ["has no mark", { autoFilledFrom: undefined }],
    ["names another day", { autoFilledFrom: "2026-05-04" }],
    ["carries manual data beside the mark", { flow: "heavy" as const }],
  ])("stops at the first day that %s", (_name, overrides) => {
    const records = [
      filledDay("2026-05-06"),
      { ...filledDay("2026-05-07"), ...overrides } as DayLogRecord,
      filledDay("2026-05-08"),
    ];
    const cleared = collectAutoFilledPeriodDaysToClear(records, "2026-05-05", 5);
    expect(cleared.map((record) => record.date)).toEqual(["2026-05-06"]);
  });

  it("returns an empty list when the anchor has no auto-filled neighbors", () => {
    const records = [periodDay("2026-05-06", { symptomIDs: ["cramps"] })];
    expect(
      collectAutoFilledPeriodDaysToClear(records, "2026-05-05", 5),
    ).toEqual([]);
  });

  it("returns an empty list when the anchor date is malformed", () => {
    expect(
      collectAutoFilledPeriodDaysToClear([filledDay("2026-05-06")], "not-a-date", 5),
    ).toEqual([]);
  });
});

describe("appendAutoFilledPeriodDays", () => {
  it("does not write period days after today", () => {
    const recordsToWrite = new Map<string, DayLogRecord>();

    appendAutoFilledPeriodDays(
      recordsToWrite,
      [],
      periodDay("2026-05-31"),
      { ...createDefaultProfileRecord(), periodLength: 5 },
      new Date(2026, 4, 31),
    );

    expect([...recordsToWrite.keys()]).toEqual([]);
  });

  it("still writes period days up to and including today", () => {
    const recordsToWrite = new Map<string, DayLogRecord>();

    appendAutoFilledPeriodDays(
      recordsToWrite,
      [],
      periodDay("2026-05-28"),
      { ...createDefaultProfileRecord(), periodLength: 5 },
      new Date(2026, 4, 31),
    );

    expect([...recordsToWrite.keys()].sort()).toEqual([
      "2026-05-29",
      "2026-05-30",
      "2026-05-31",
    ]);
    for (const record of recordsToWrite.values()) {
      expect(record).toEqual(periodDay(record.date, { autoFilledFrom: "2026-05-28" }));
    }
  });

  function fillFrom(start: string, records: DayLogRecord[]) {
    const recordsToWrite = new Map<string, DayLogRecord>();
    const covered = appendAutoFilledPeriodDays(
      recordsToWrite,
      records,
      periodDay(start),
      { ...createDefaultProfileRecord(), periodLength: 5 },
      new Date(2026, 4, 31),
    );
    return { covered, written: [...recordsToWrite.keys()] };
  }

  it("leaves a day that is already a period day as it is, its start mark included", () => {
    const { covered, written } = fillFrom("2026-05-05", [
      periodDay("2026-05-07", { cycleStart: true, isUncertain: true }),
    ]);

    expect(written).toEqual(["2026-05-06", "2026-05-08", "2026-05-09"]);
    expect(covered).toEqual(["2026-05-06", "2026-05-07", "2026-05-08", "2026-05-09"]);
  });

  it("stops at a day that holds data and no period", () => {
    const { covered, written } = fillFrom("2026-05-05", [
      { ...createEmptyDayLogRecord("2026-05-07"), notes: "no bleeding" },
    ]);

    expect(written).toEqual(["2026-05-06"]);
    expect(covered).toEqual(["2026-05-06"]);
  });

  it("fills a stored day that holds nothing", () => {
    const { written } = fillFrom("2026-05-05", [createEmptyDayLogRecord("2026-05-06")]);

    expect(written).toContain("2026-05-06");
  });

  it("fills nothing from a malformed start", () => {
    expect(fillFrom("not-a-date", [])).toEqual({ covered: [], written: [] });
  });
});
