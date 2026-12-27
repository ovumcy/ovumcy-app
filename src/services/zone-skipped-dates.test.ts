import { createEmptyDayLogRecord } from "../models/day-log";
import type { ExportBackupEnvelope } from "../models/export";
import { createDefaultProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { cycleDayOf } from "./cycle-temperature-description";
import { clampDateToBounds, validateExportRangeValues } from "./export-policy";
import { resolveExportCyclePosition } from "./export-service";
import { importBackupEnvelope } from "./import-service";
import { buildManualCycleStartViewData } from "./manual-cycle-start-service";
import { diffLocalDays, isCalendarDate, parseLocalDate } from "./profile-settings-policy";

// Pacific/Apia had no 2011-12-30: its local midnight reads as the 31st. The
// runner's zone cannot change inside a test, so the constructor stands in.
const SKIPPED = "2011-12-30";
const RealDate = Date;

class ApiaDate extends RealDate {
  constructor(...args: number[]) {
    if (args.length >= 3 && args[0] === 2011 && args[1] === 11 && args[2] === 30) {
      super(2011, 11, 31);
      return;
    }
    super(...(args as [number]));
  }
}

describe("a date the device's zone skipped", () => {
  beforeEach(() => {
    globalThis.Date = ApiaDate as unknown as DateConstructor;
  });
  afterEach(() => {
    globalThis.Date = RealDate;
  });

  it("has no local midnight and is still a calendar date", () => {
    expect(parseLocalDate(SKIPPED)).toBeNull();
    expect(isCalendarDate(SKIPPED)).toBe(true);
    expect(diffLocalDays("2011-12-29", SKIPPED)).toBe(1);
    expect(diffLocalDays(SKIPPED, "2012-01-01")).toBe(2);
  });

  it("is imported like any other day", async () => {
    const storage = createVolatileWebAppStorage();
    const day = { ...createEmptyDayLogRecord(SKIPPED), notes: "logged before the move" };

    const outcome = await importBackupEnvelope(storage, {
      app: "ovumcy",
      formatVersion: 4,
      dayLogs: [day],
    } as unknown as ExportBackupEnvelope);

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsRejected: 0 });
    expect(await storage.listDayLogRecordsInRange(SKIPPED, SKIPPED)).toEqual([day]);
  });

  it("does not split the period it lies in", () => {
    const period = (date: string, cycleStart = false) => ({
      ...createEmptyDayLogRecord(date),
      isPeriod: true,
      cycleStart,
    });
    const target = period("2011-12-31");

    const view = buildManualCycleStartViewData(
      createDefaultProfileRecord(),
      [period("2011-12-29", true), period(SKIPPED), target],
      target,
      new Date(2012, 0, 2),
    );

    expect(view?.prompts[0]).toMatchObject({
      kind: "replace_existing",
      replaces: [{ date: "2011-12-29" }],
    });
  });

  it("bounds an export range and keeps its place in the cycle", () => {
    const bounds = { minDate: SKIPPED, maxDate: "2012-01-05" };

    expect(
      validateExportRangeValues({ preset: "all", fromDate: SKIPPED, toDate: "2012-01-05" }, bounds),
    ).toEqual({ ok: true, fromDate: SKIPPED, toDate: "2012-01-05" });
    expect(clampDateToBounds("2011-12-01", bounds)).toBe(SKIPPED);
    expect(clampDateToBounds(SKIPPED, bounds)).toBe(SKIPPED);
    expect(resolveExportCyclePosition(["2011-12-28"], SKIPPED)).toEqual({
      cycleNumber: 1,
      cycleDay: 3,
    });
    expect(cycleDayOf("2011-12-28", SKIPPED)).toBe(3);
  });
});

describe("isCalendarDate", () => {
  it.each(["2026-02-30", "2026-13-01", "0099-01-01", "2026-1-1", "yesterday", ""])(
    "refuses %p",
    (value) => {
      expect(isCalendarDate(value)).toBe(false);
      expect(diffLocalDays("2026-01-01", value)).toBe(0);
      expect(diffLocalDays(value, "2026-01-01")).toBe(0);
    },
  );

  it("accepts a leap day and a padded value", () => {
    expect(isCalendarDate("2028-02-29")).toBe(true);
    expect(isCalendarDate(" 2026-01-01 ")).toBe(true);
  });
});
