import { createEmptyDayLogRecord } from "../models/day-log";
import {
  buildBBTMeasurementNotes,
  circularMedianMinutes,
  circularMinuteDistance,
  formatBBTTime,
  normalizeDayBBTSite,
  parseStoredBBTTime,
  parseTypedBBTTime,
  sanitizeDayBBTDetails,
} from "./bbt-measurement-details";
import { sanitizeDayLogRecord } from "./day-log-policy";

describe("bbt-measurement-details (ovumcy-web WEB-578 unit 9)", () => {
  // Web TestParseDayBBTTimeReadsOnlyHHMM.
  it("reads a stored time only as HH:MM from 00:00 to 23:59", () => {
    expect(parseStoredBBTTime("06:45")).toBe(405);
    expect(parseStoredBBTTime(" 23:59 ")).toBe(1439);
    expect(parseStoredBBTTime("00:00")).toBe(0);
    for (const value of ["6:45", "24:00", "12:60", "0645", "06-45", "", 405, null, undefined]) {
      expect(parseStoredBBTTime(value)).toBeNull();
    }
  });

  it("takes a one-digit hour from the editor and spells every time HH:MM", () => {
    expect(parseTypedBBTTime("6:05")).toBe(365);
    expect(parseTypedBBTTime("06:5")).toBeNull();
    expect(formatBBTTime(365)).toBe("06:05");
    expect(formatBBTTime(1439)).toBe("23:59");
  });

  // Web TestDayBBTSiteAcceptsTheFourSitesAndNone.
  it("accepts the four sites, trimmed and lower-cased, and nothing else", () => {
    expect(normalizeDayBBTSite(" Oral ")).toBe("oral");
    expect(normalizeDayBBTSite("axillary")).toBe("axillary");
    expect(normalizeDayBBTSite("ear")).toBe("none");
    expect(normalizeDayBBTSite(3)).toBe("none");
  });

  // Web TestNormalizeDayEntryInputKeepsTheDetailsOnlyBesideAReading: sanitize
  // runs on every write path, so each detail is an absent key without a
  // reading, when not recorded, or when malformed.
  it("keeps the details only beside a reading, on every sanitized write", () => {
    const day = createEmptyDayLogRecord("2026-03-17");
    const details = { bbtTime: "06:45", bbtSite: "rectal" as const, newThermometer: true };

    expect(sanitizeDayLogRecord({ ...day, bbt: 36.5, ...details })).toMatchObject({
      bbt: 36.5,
      ...details,
    });
    for (const bbt of [0, 50]) {
      const sanitized = sanitizeDayLogRecord({ ...day, bbt, ...details });
      expect(sanitized).not.toHaveProperty("bbtTime");
      expect(sanitized).not.toHaveProperty("bbtSite");
      expect(sanitized).not.toHaveProperty("newThermometer");
    }

    const malformed = sanitizeDayBBTDetails(
      {
        bbtTime: "7:00",
        bbtSite: "none",
        newThermometer: "true" as unknown as boolean,
      },
      36.5,
    );
    expect(malformed).toEqual({});
  });

  it("measures minutes around the clock", () => {
    expect(circularMinuteDistance(1430, 10)).toBe(20);
    expect(circularMinuteDistance(10, 1430)).toBe(20);
    expect(circularMinuteDistance(360, 1080)).toBe(720);
    expect(circularMinuteDistance(360, 420)).toBe(60);
  });

  // Web TestCircularMedianMinutesAveragesTheMiddleTwo.
  it.each([
    [[360, 370, 380, 390], 375],
    [[1430, 10, 1420, 20], 0],
    [[1430, 1435, 1420, 5, 1425], 1430],
    [[100], 100],
    [[1435, 1425], 1430],
  ])("takes the median of %j around the clock as %i", (minutes, expected) => {
    expect(circularMedianMinutes(minutes)).toBe(expected);
  });

  // Web TestAnnotateCurrentCycleBBTDetailsFlagsOnlyAReadingFarFromTheUsualTime:
  // the usual time is the median of the OTHER timed readings, it needs three
  // of them, and "far" is an hour or more around the clock.
  it.each([
    ["an hour late is flagged", [360, 365, 355, 420], [3], "06:00"],
    ["59 minutes is not", [360, 360, 360, 419], [], ""],
    ["an hour early is flagged", [360, 360, 360, 300], [3], "06:00"],
    ["two other readings set no usual time", [360, 360, 480], [], ""],
    ["untimed readings do not count", [360, -1, 360, -1, 480], [], ""],
    ["across midnight is twenty minutes", [1430, 1435, 5, 10], [], ""],
    ["across midnight an hour away", [1430, 1435, 1425, 70], [3], "23:50"],
  ] as const)("%s", (_name, times, flagged, usual) => {
    const notes = buildBBTMeasurementNotes(
      times.map((minutes) => (minutes < 0 ? {} : { bbtTime: formatBBTTime(minutes) })),
    );
    notes.forEach((note, index) => {
      const minutes = times[index]!;
      expect(note.farFromUsual).toEqual(
        (flagged as readonly number[]).includes(index)
          ? { time: formatBBTTime(minutes), usual }
          : null,
      );
      expect(note.newThermometer).toBe(false);
    });
  });

  // Web TestAnnotateCurrentCycleBBTDetailsMarksANewThermometerAndSkipsUnchartedDays:
  // the caller hands only charted readings, so the marker follows each one.
  it("marks a new thermometer on the reading it was recorded with", () => {
    const notes = buildBBTMeasurementNotes([
      { bbtTime: "06:00" },
      { bbtTime: "06:00", newThermometer: true },
      {},
    ]);
    expect(notes.map((note) => note.newThermometer)).toEqual([false, true, false]);
  });
});
