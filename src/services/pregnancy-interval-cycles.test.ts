import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ExportArtifactKind } from "../models/export";
import { createPostpartumRecord } from "../models/postpartum";
import { createPregnancyRecord, type PregnancyRecord } from "../models/pregnancy";
import type { ProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  buildPregnancySpans,
  loadPregnancySpans,
  readPregnancyRecordsAfterSpans,
} from "./cycle-history-records";
import {
  buildCurrentCycleProjection,
  buildCycleHistorySummary,
  type PregnancySpan,
} from "./cycle-history-service";
import { loadCalendarScreenState } from "./calendar-view-service";
import { loadDashboardScreenState } from "./dashboard-view-service";
import type { ExportPDFBuildInput } from "./export-pdf-service";
import {
  buildLocalExportArtifact,
  loadLocalExportState,
  type ExportBuildOptions,
} from "./export-service";
import { syncLocalReminderSchedule } from "./local-reminder-sync-service";
import { loadStatsScreenState } from "./stats-view-service";

let defaultProfile: ProfileRecord;
beforeAll(async () => {
  defaultProfile = await createVolatileWebAppStorage().readProfileRecord();
});
function createProfileRecord(overrides: Partial<ProfileRecord>): ProfileRecord {
  return { ...defaultProfile, cycleLength: 28, periodLength: 5, ...overrides };
}

function period(date: string): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), isPeriod: true, cycleStart: true };
}

// 28-day cycles up to the LMP, a pregnancy ended by a birth on 2026-11-15,
// then the first period after it on 2026-12-02.
const now = new Date(2026, 11, 8, 12);
let profile: ProfileRecord;
beforeAll(() => {
  profile = createProfileRecord({ lastPeriodStart: "2026-12-02" });
});
const records: DayLogRecord[] = [
  period("2025-11-23"),
  period("2025-12-21"),
  period("2026-01-18"),
  period("2026-02-15"),
  { ...createEmptyDayLogRecord("2026-03-15"), pregnancyTest: "positive" },
  period("2026-12-02"),
];
const birth: PregnancyRecord = {
  ...createPregnancyRecord({
    edd: "2026-11-22",
    eddBasis: "lmp",
    lmpDate: "2026-02-15",
    startedAt: "2026-03-20",
  }),
  status: "ended",
  endedAt: "2026-11-15",
  endReason: "birth" as PregnancyRecord["endReason"],
};

async function seed(withPositiveTest = true) {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord(profile);
  for (const record of records) {
    if (withPositiveTest || record.pregnancyTest !== "positive") {
      await storage.writeDayLogRecord(record);
    }
  }
  await storage.writePregnancyRecord(birth);
  return storage;
}

describe("a pregnancy interval is no completed cycle (APP-96)", () => {
  it("drops the ~290-day interval from stats and keeps the 28-day cycles", async () => {
    const storage = await seed();

    const state = await loadStatsScreenState(storage, now);
    const spans = (await loadPregnancySpans(storage, state.records, now, "always")).spans;
    const history = buildCycleHistorySummary(profile, state.records, now, spans);

    expect(history.completedCycles.map((cycle) => cycle.cycleLength)).toEqual([28, 28, 28]);
    expect(JSON.stringify(state.viewData)).not.toContain("290");
    // Control: without the spans the defect reproduces.
    expect(
      buildCycleHistorySummary(profile, state.records, now).completedCycles.map(
        (cycle) => cycle.cycleLength,
      ),
    ).toEqual([28, 28, 28, 290]);
  });

  it("shows no next-period range on the dashboard after the birth", async () => {
    const storage = await seed();
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    const state = await loadDashboardScreenState(storage, now);
    const spans = (await loadPregnancySpans(storage, state.historyRecords, now, "always")).spans;
    const fixed = buildCurrentCycleProjection(
      profile,
      buildCycleHistorySummary(profile, state.historyRecords, now, spans),
      state.historyRecords,
      now,
    );
    const defective = buildCurrentCycleProjection(
      profile,
      buildCycleHistorySummary(profile, state.historyRecords, now),
      state.historyRecords,
      now,
    );

    expect(listPregnancyRecords).toHaveBeenCalled();
    expect(fixed.nextPeriodWindowStartDate).toBe(fixed.nextPeriodWindowEndDate);
    expect(defective.nextPeriodWindowStartDate).not.toBe(defective.nextPeriodWindowEndDate);
  });

  it("reads no pregnancy record without pregnancy evidence on the evidence gate", async () => {
    const storage = await seed(false);
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    const result = await loadPregnancySpans(storage, records.filter(
      (record) => record.pregnancyTest !== "positive",
    ), now, "on_evidence", { activePregnancy: null, activePostpartum: null });

    expect(result).toEqual({ spans: [], pregnancies: null, postpartumRecords: null });
    expect(listPregnancyRecords).not.toHaveBeenCalled();
  });

  it("reads the pregnancy records without pregnancy evidence when told to always read", async () => {
    const storage = await seed(false);

    const result = await loadPregnancySpans(storage, records.filter(
      (record) => record.pregnancyTest !== "positive",
    ), now, "always", { activePregnancy: null, activePostpartum: null });

    expect(result).toEqual({
      spans: [{ start: "2026-02-15", end: "2026-11-15" }],
      pregnancies: [birth],
      postpartumRecords: [],
    });
  });

  it("drops the interval from stats for an ended pregnancy with no positive test logged", async () => {
    const storage = await seed(false);
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    const state = await loadStatsScreenState(storage, now);

    expect(listPregnancyRecords).toHaveBeenCalledTimes(1);
    expect(state.records.some((record) => record.pregnancyTest === "positive")).toBe(false);
    expect(state.viewData.cycleOverview?.averageValue).toBe("28 d");
    expect(JSON.stringify(state.viewData)).not.toContain("290");
    expect(
      buildCycleHistorySummary(profile, state.records, now).completedCycles.map(
        (cycle) => cycle.cycleLength,
      ),
    ).toEqual([28, 28, 28, 290]);
  });

  it("reuses a list the caller already read", async () => {
    const storage = await seed(false);
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    const result = await loadPregnancySpans(storage, [], now, "always", {
      pregnancies: [birth],
      postpartumRecords: [],
      activePostpartum: null,
    });

    expect(listPregnancyRecords).not.toHaveBeenCalled();
    expect(result.spans).toEqual([{ start: "2026-02-15", end: "2026-11-15" }]);
  });

  it("hands a later reader the list the spans load read, else reads it", async () => {
    const storage = await seed(false);
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    expect(await readPregnancyRecordsAfterSpans(storage, { pregnancies: [birth] })).toEqual([birth]);
    expect(listPregnancyRecords).not.toHaveBeenCalled();
    await readPregnancyRecordsAfterSpans(storage, { pregnancies: null });
    expect(listPregnancyRecords).toHaveBeenCalledTimes(1);
  });
});

// The positive test (2026-03-15) is followed by a later cycle start, so it
// holds no pause: an owner surface must read the same with or without it.
describe("owner surfaces drop the interval with no positive test logged (GOV-407)", () => {
  async function both<T>(load: (storage: Awaited<ReturnType<typeof seed>>) => Promise<T>) {
    return { withTest: await load(await seed(true)), withoutTest: await load(await seed(false)) };
  }

  it("shows Today the same next-period date as with the test", async () => {
    const { withTest, withoutTest } = await both((storage) =>
      loadDashboardScreenState(storage, now),
    );

    expect(JSON.stringify(withoutTest.viewData)).not.toContain("shown as a range");
    expect(withoutTest.viewData.cycleHero).toEqual(withTest.viewData.cycleHero);
  });

  it("reads the ended pregnancy on the calendar and paints the month as with the test", async () => {
    const reads: number[] = [];
    const { withTest, withoutTest } = await both(async (storage) => {
      const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");
      const state = await loadCalendarScreenState(storage, now, "2027-01");
      reads.push(listPregnancyRecords.mock.calls.length);
      return state;
    });

    expect(reads).toEqual([1, 1]);
    expect(withoutTest.viewData).toEqual(withTest.viewData);
  });

  it("plans the period reminder the same as with the test", async () => {
    const plansFor = async (storage: Awaited<ReturnType<typeof seed>>) => {
      await storage.writeProfileRecord({ ...profile, upcomingPeriodReminderEnabled: true });
      const sync = jest.fn(async (_plans: readonly unknown[]) => "scheduled" as const);
      await syncLocalReminderSchedule(
        storage,
        { sync },
        await storage.readProfileRecord(),
        { now },
      );
      return sync.mock.calls[0]?.[0];
    };
    const { withTest, withoutTest } = await both(plansFor);

    expect(withoutTest).toEqual(withTest);
    expect(withoutTest).not.toEqual([]);
  });
});

describe("pregnancy span overlap edges", () => {
  const cycles: DayLogRecord[] = [
    period("2026-01-01"),
    period("2026-01-29"),
    period("2026-02-26"),
    period("2026-03-26"),
    period("2026-04-23"),
  ];
  const lengthsWith = (spans: PregnancySpan[]) =>
    buildCycleHistorySummary(createProfileRecord({ lastPeriodStart: "2026-04-23" }), cycles, new Date(2026, 4, 1, 12), spans)
      .completedCycles.map((cycle) => cycle.startDate);

  it("keeps the cycle that ends exactly on the LMP", () => {
    expect(lengthsWith([{ start: "2026-02-26", end: "2026-03-10" }])).toEqual([
      "2026-01-01",
      "2026-01-29",
      "2026-03-26",
    ]);
  });

  it("drops the interval of a loss and keeps the cycles around it", () => {
    const loss: PregnancyRecord = {
      ...createPregnancyRecord({
        edd: "2026-11-01",
        eddBasis: "lmp",
        lmpDate: null,
        startedAt: "2026-02-05",
      }),
      status: "ended",
      endedAt: "2026-02-20",
    };
    expect(lengthsWith(buildPregnancySpans([loss], [], now))).toEqual([
      "2026-01-01",
      "2026-02-26",
      "2026-03-26",
    ]);
  });

  it("runs an active pregnancy up to today and starts at the earlier of LMP and start", () => {
    const active = createPregnancyRecord({
      edd: "2026-12-01",
      eddBasis: "ultrasound",
      lmpDate: "2026-03-30",
      startedAt: "2026-03-28",
    });
    expect(buildPregnancySpans([active], [], new Date(2026, 4, 1, 12))).toEqual([
      { start: "2026-03-28", end: "2026-05-01" },
    ]);
    expect(lengthsWith(buildPregnancySpans([active], [], new Date(2026, 4, 1, 12)))).toEqual(
      ["2026-01-01", "2026-01-29", "2026-02-26"],
    );
  });

  it("drops the interval holding the birth day of a postpartum-only record", () => {
    const postpartum = createPostpartumRecord({
      startedAt: "2026-02-10",
      modeOfDelivery: null,
    });
    expect(buildPregnancySpans([], [postpartum], now)).toEqual([
      { start: "2026-02-10", end: "2026-02-10" },
    ]);
    expect(lengthsWith(buildPregnancySpans([], [postpartum], now))).toEqual([
      "2026-01-01",
      "2026-02-26",
      "2026-03-26",
    ]);
  });
});

describe("pregnancy spans reach the paused loaders and the export", () => {
  // Paused: the positive test follows the last cycle start and no period
  // follows the birth, so both loaders reread the ended pregnancies.
  async function seedPaused() {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({ ...profile, lastPeriodStart: "2026-02-15" });
    for (const record of records.filter((entry) => entry.date < "2026-12-01")) {
      await storage.writeDayLogRecord(record);
    }
    await storage.writePregnancyRecord(birth);
    return storage;
  }

  it("reads the pregnancy list once on a paused dashboard load", async () => {
    const storage = await seedPaused();
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    await loadDashboardScreenState(storage, now);

    expect(listPregnancyRecords).toHaveBeenCalledTimes(1);
  });

  it("reads the pregnancy list once on a paused stats load", async () => {
    const storage = await seedPaused();
    const listPregnancyRecords = jest.spyOn(storage, "listPregnancyRecords");

    await loadStatsScreenState(storage, now);

    expect(listPregnancyRecords).toHaveBeenCalledTimes(1);
  });

  async function exportArtifact(
    format: ExportArtifactKind,
    options: ExportBuildOptions = {},
    buildPDFContent?: (input: ExportPDFBuildInput) => Promise<Uint8Array>,
  ) {
    const storage = await seed();
    const loaded = await loadLocalExportState(storage, now, {
      preset: "custom",
      fromDate: "2025-11-23",
      toDate: "2026-12-08",
    });
    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      format,
      now,
      buildPDFContent ? { buildPDFContent } : {},
      options,
    );
    if (!result.ok) {
      throw new Error(`expected a ${format} artifact`);
    }
    return result.artifact;
  }

  it("keeps the pregnancy interval out of the cycles CSV", async () => {
    const artifact = await exportArtifact("cycles");

    const lengths = String(artifact.content)
      .split("\n")
      .slice(1)
      .map((row) => row.split(",")[2]);
    expect(lengths).toEqual(["28", "28", "28"]);
  });

  it("keeps the pregnancy interval out of the JSON cycles section", async () => {
    const artifact = await exportArtifact("json", { includeCycleSummaries: true });

    const envelope = JSON.parse(String(artifact.content)) as {
      cycles: { length: number }[];
    };
    expect(envelope.cycles.map((cycle) => cycle.length)).toEqual([28, 28, 28]);
  });

  it("hands the pregnancy spans to the PDF builder", async () => {
    const buildPDFContent = jest.fn(async () => new Uint8Array([1]));

    await exportArtifact("pdf", {}, buildPDFContent);

    expect(buildPDFContent).toHaveBeenCalledWith(
      expect.objectContaining({
        pregnancySpans: [{ start: "2026-02-15", end: "2026-11-15" }],
      }),
    );
  });
});

describe("postpartum-only evidence (APP-96 review)", () => {
  // The pregnancy record was deleted and no test was logged: the postpartum
  // record is the only trace of the birth.
  async function seedPostpartumOnly(status: "active" | "ended") {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord(profile);
    for (const record of records.filter((entry) => entry.pregnancyTest !== "positive")) {
      await storage.writeDayLogRecord(record);
    }
    await storage.writePostpartumRecord({
      ...createPostpartumRecord({ startedAt: "2026-11-15", modeOfDelivery: null }),
      ...(status === "ended" ? { status: "ended" as const, endedAt: "2026-12-01" } : {}),
    });
    return storage;
  }

  it("reads the birth day on the calendar as on Today", async () => {
    const storage = await seedPostpartumOnly("active");
    const listPostpartumRecords = jest.spyOn(storage, "listPostpartumRecords");

    await loadCalendarScreenState(storage, now);

    expect(listPostpartumRecords).toHaveBeenCalledTimes(1);
  });

  it("keeps the birth day of an ended postpartum record as a span", async () => {
    const storage = await seedPostpartumOnly("ended");

    const result = await loadPregnancySpans(storage, records, now, "always");

    expect(result.spans).toEqual([{ start: "2026-11-15", end: "2026-11-15" }]);
  });
});
