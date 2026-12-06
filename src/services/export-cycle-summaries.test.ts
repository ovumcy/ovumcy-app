import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ExportArtifactKind } from "../models/export";
import { createDefaultSymptomRecords } from "../models/symptom";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import {
  buildLocalExportArtifact,
  EXPORT_CYCLE_CSV_HEADERS,
  serializeExportCycleSummariesCSV,
  type ExportBuildOptions,
} from "./export-service";
import { addDays, formatLocalDate, parseLocalDate } from "./profile-settings-policy";

function shiftDate(start: string, offset: number): string {
  return formatLocalDate(addDays(parseLocalDate(start)!, offset));
}

// Readings on consecutive days from a marked cycle start (day 1).
function cycle(
  start: string,
  values: readonly number[],
  extra: (record: DayLogRecord, day: number) => DayLogRecord = (record) => record,
): DayLogRecord[] {
  return values.map((bbt, index) => {
    const base = { ...createEmptyDayLogRecord(shiftDate(start, index)), bbt };
    return extra(index === 0 ? { ...base, isPeriod: true, cycleStart: true } : base, index + 1);
  });
}

const low = Array<number>(6).fill(36.2);
const tail = (length: number, value: number) => Array<number>(length).fill(value);

// The stats cycle history fixture: five completed 28-day cycles (no shift, too
// few readings, the fourth-reading exception, the one-dip exception, the
// standard rule with exclusions, a new thermometer and peak-type mucus) and a
// running one from 2026-03-14.
const records = [
  ...cycle("2025-10-25", tail(28, 36.3)),
  ...cycle("2025-11-22", [36.3, 36.3, 36.3]),
  ...cycle("2025-12-20", [...low, 36.3, 36.3, 36.3, 36.3, ...tail(18, 36.5)]),
  ...cycle("2026-01-17", [...low, 36.3, 36.1, 36.3, 36.45, ...tail(18, 36.5)]),
  ...cycle("2026-02-14", [...tail(14, 36.2), ...tail(14, 36.6)], (record, day) => {
    if (day === 3) {
      return { ...record, bbtExcluded: true };
    }
    if (day === 4) {
      return { ...record, bbt: 38.5 };
    }
    if (day === 11) {
      return { ...record, cervicalMucus: "eggwhite" };
    }
    if (day === 13) {
      return { ...record, mucusSensation: "wet", mucusAppearance: "creamy" };
    }
    if (day === 16) {
      return { ...record, newThermometer: true, cervicalMucus: "creamy" };
    }
    return record;
  }),
  ...cycle("2026-03-14", [36.3, 36.3, 36.3]),
];
const now = new Date(2026, 2, 21, 12);

async function exportRange(
  format: ExportArtifactKind,
  fromDate: string,
  toDate: string,
  options: ExportBuildOptions = {},
) {
  const storage = createLocalAppStorageMock({
    readProfileRecord: jest.fn().mockResolvedValue({
      lastPeriodStart: null,
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      // The summaries describe recorded readings whatever is tracked now.
      trackBBT: false,
      trackBBTDetails: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
    }),
    listSymptomRecords: jest.fn().mockResolvedValue(createDefaultSymptomRecords()),
    listDayLogRecordsInRange: jest.fn().mockResolvedValue(records),
    readDayLogSummary: jest.fn().mockResolvedValue({
      totalEntries: records.length,
      hasData: true,
      dateFrom: "2025-10-25",
      dateTo: "2026-03-16",
    }),
  });
  const result = await buildLocalExportArtifact(
    storage,
    {
      values: { preset: "custom", fromDate, toDate },
      availableSummary: { totalEntries: 0, hasData: false, dateFrom: null, dateTo: null },
      summary: { totalEntries: 0, hasData: false, dateFrom: null, dateTo: null },
      bounds: { minDate: "2025-10-25", maxDate: "2026-03-21" },
    } as never,
    format,
    now,
    {},
    options,
  );
  if (!result.ok || typeof result.artifact.content !== "string") {
    throw new Error(`expected a ${format} artifact`);
  }
  return { ...result.artifact, content: result.artifact.content };
}

type Envelope = {
  dayLogs: { date: string; cycleNumber?: number }[];
  cycles?: Record<string, unknown>[];
};

describe("export cycle summaries (ovumcy-web WEB-587 part 2)", () => {
  it("writes every completed cycle in the range as its own CSV under the export prefix", async () => {
    const artifact = await exportRange("cycles", "2025-10-25", "2026-03-21");

    // The boot sweep matches this prefix (export-artifact-cleanup).
    expect(artifact.filename).toBe("ovumcy-export-cycles-2026-03-21.csv");
    expect(artifact.mimeType).toBe("text/csv");
    expect(artifact.content.split("\n")).toEqual([
      "Cycle,Start,Length,Temperature shift,Shift rule,First higher reading (cycle day),Excluded readings,New thermometer (cycle day),Last peak-type mucus (cycle day)",
      "1,2025-10-25,28,None detected,,,0,,",
      "2,2025-11-22,28,Not assessable,,,0,,",
      "3,2025-12-20,28,Confirmed,Fourth reading,7,0,,",
      "4,2026-01-17,28,Confirmed,One dip,7,0,,",
      "5,2026-02-14,28,Confirmed,Standard,15,2,16,13",
      "",
    ]);
  });

  it("keeps cycles that open and end inside the range, numbered as the days are", async () => {
    const fromJanuary = await exportRange("cycles", "2026-01-01", "2026-03-21");
    expect(fromJanuary.content.split("\n").slice(1, -1)).toEqual([
      "1,2026-01-17,28,Confirmed,One dip,7,0,,",
      "2,2026-02-14,28,Confirmed,Standard,15,2,16,13",
    ]);

    // 2026-03-13 is the last day of the cycle opened 2026-02-14.
    const cut = await exportRange("cycles", "2026-01-01", "2026-03-12");
    expect(cut.content.split("\n").slice(1, -1).map((line) => line.split(",")[1])).toEqual([
      "2026-01-17",
    ]);
    const whole = await exportRange("cycles", "2026-01-01", "2026-03-13");
    expect(whole.content.split("\n").slice(1, -1).map((line) => line.split(",")[1])).toEqual([
      "2026-01-17",
      "2026-02-14",
    ]);

    const json = JSON.parse(
      (await exportRange("json", "2026-01-01", "2026-03-21", { includeCycleSummaries: true }))
        .content,
    ) as Envelope;
    expect(json.dayLogs.find((log) => log.date === "2026-02-14")?.cycleNumber).toBe(2);
    expect(json.cycles?.find((summary) => summary.start === "2026-02-14")?.cycle).toBe(2);
  });

  it("adds the JSON cycles section only when opted in, without the luteal estimate", async () => {
    const plain = JSON.parse((await exportRange("json", "2026-01-01", "2026-03-21")).content);
    expect(plain).not.toHaveProperty("cycles");

    const optedIn = JSON.parse(
      (await exportRange("json", "2026-01-01", "2026-03-21", { includeCycleSummaries: true }))
        .content,
    ) as Envelope;
    expect(optedIn.cycles).toEqual([
      {
        cycle: 1,
        start: "2026-01-17",
        length: 28,
        shift: "confirmed",
        shiftRule: "one_dip",
        firstHighCycleDay: 7,
        excludedReadings: 0,
        newThermometerCycleDay: 0,
        lastPeakMucusCycleDay: 0,
      },
      {
        cycle: 2,
        start: "2026-02-14",
        length: 28,
        shift: "confirmed",
        shiftRule: "standard",
        firstHighCycleDay: 15,
        excludedReadings: 2,
        newThermometerCycleDay: 16,
        lastPeakMucusCycleDay: 13,
      },
    ]);
  });

  it("writes an empty section when no completed cycle lies in the range", async () => {
    const json = JSON.parse(
      (await exportRange("json", "2026-03-01", "2026-03-21", { includeCycleSummaries: true }))
        .content,
    ) as Envelope;
    expect(json.cycles).toEqual([]);

    const csv = await exportRange("cycles", "2026-03-01", "2026-03-21");
    expect(csv.content).toBe(`${EXPORT_CYCLE_CSV_HEADERS.join(",")}\n`);
  });

  it("leaves the per-day CSV unchanged by the opt-in", async () => {
    const plain = await exportRange("csv", "2026-01-01", "2026-03-21");
    const optedIn = await exportRange("csv", "2026-01-01", "2026-03-21", {
      includeCycleSummaries: true,
    });
    expect(optedIn.content).toBe(plain.content);
  });

  it("serializes cycle days of 0 as empty cells and counts as numbers", () => {
    expect(
      serializeExportCycleSummariesCSV([
        {
          cycle: 3,
          start: "2026-01-01",
          length: 30,
          shift: "not_assessable",
          shiftRule: "",
          firstHighCycleDay: 0,
          excludedReadings: 0,
          newThermometerCycleDay: 0,
          lastPeakMucusCycleDay: 0,
        },
      ]).split("\n")[1],
    ).toBe("3,2026-01-01,30,Not assessable,,,0,,");
  });
});
