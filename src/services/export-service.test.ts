import { createEmptyDayLogRecord, type DayCycleFactorKey } from "../models/day-log";
import type {
  ContractionSession,
  KickCountSession,
  PregnancyRecord,
} from "../models/pregnancy";
import { createPostpartumRecord, type PostpartumRecord } from "../models/postpartum";
import type { ScreeningResponse } from "../models/screening";
import { createDefaultSymptomRecords } from "../models/symptom";
import { endedPostpartum, endedPregnancy } from "../test/birth-records";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { listCycleHistoryRecords } from "./cycle-history-records";
import type { ExportPDFBuildInput } from "./export-pdf-service";
import {
  buildLocalExportArtifact,
  buildExportCSVRows,
  collectExportCycleStarts,
  EXPORT_CSV_HEADERS,
  loadLocalExportState,
  resolveExportCyclePosition,
  withStoredCycleStartRow,
  serializeExportCSV,
} from "./export-service";

function pregnancyRecordFixture(
  overrides: Partial<PregnancyRecord> = {},
): PregnancyRecord {
  return {
    id: "pregnancy_export_test",
    status: "active",
    edd: "2026-10-01",
    eddBasis: "lmp",
    lmpDate: "2026-01-01",
    schedulePreset: "who2016",
    startedAt: "2026-01-01",
    endedAt: null,
    endReason: null,
    modeOfDelivery: null,
    ...overrides,
  };
}

function kickSessionFixture(
  overrides: Partial<KickCountSession> = {},
): KickCountSession {
  return {
    id: "kick_export_test",
    date: "2026-03-18",
    durationMinutes: 20,
    kickCount: 12,
    ...overrides,
  };
}

function contractionSessionFixture(
  overrides: Partial<ContractionSession> = {},
): ContractionSession {
  return {
    id: "contraction_export_test",
    date: "2026-03-18",
    startedAt: "2026-03-18T10:00:00.000Z",
    contractions: [{ startedAt: "2026-03-18T10:00:00.000Z", durationSeconds: 60 }],
    ...overrides,
  };
}

function postpartumRecordFixture(
  overrides: Partial<PostpartumRecord> = {},
): PostpartumRecord {
  return {
    id: "postpartum_export_test",
    status: "active",
    startedAt: "2026-03-10",
    modeOfDelivery: "vaginal",
    endedAt: null,
    endReason: null,
    ...overrides,
  };
}

function screeningResponseFixture(
  overrides: Partial<ScreeningResponse> = {},
): ScreeningResponse {
  return {
    id: "screening_export_test",
    date: "2026-03-12",
    instrument: "epds",
    answers: [1, 0, 2, 1, 0, 1, 0, 2, 1, 0],
    score: 8,
    selfHarmFlag: false,
    ...overrides,
  };
}

describe("export-service", () => {
  it("loads export state from canonical local day-log summaries", async () => {
    const storage = createStorageMock();

    const result = await loadLocalExportState(storage, new Date(2026, 2, 18));

    expect(result.errorCode).toBeNull();
    expect(result.state).toEqual(
      expect.objectContaining({
        values: {
          preset: "all",
          fromDate: "2026-03-01",
          toDate: "2026-03-18",
        },
        summary: expect.objectContaining({
          totalEntries: 2,
        }),
      }),
    );
  });

  it("builds a JSON backup envelope from profile, symptoms, and day logs", async () => {
    const storage = createStorageMock();
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "json",
      new Date("2026-03-18T10:00:00.000Z"),
    );

    expect(result).toEqual({
      ok: true,
      state: expect.any(Object),
      artifact: expect.objectContaining({
        filename: "ovumcy-export-2026-03-18.json",
        mimeType: "application/json",
      }),
    });
    if (!result.ok) {
      throw new Error("expected a JSON artifact");
    }
    if (typeof result.artifact.content !== "string") {
      throw new Error("expected JSON export content to stay text");
    }

    const payload = JSON.parse(result.artifact.content);
    expect(payload).toEqual(
      expect.objectContaining({
        app: "ovumcy",
        formatVersion: 4,
        range: {
          fromDate: "2026-03-01",
          toDate: "2026-03-18",
        },
        summary: expect.objectContaining({
          totalEntries: 2,
        }),
        dayLogs: expect.arrayContaining([
          expect.objectContaining({ date: "2026-03-01", notes: "Cycle start" }),
          expect.objectContaining({
            date: "2026-03-18",
            notes: "Jaw pain",
            lhTest: "peak",
            pregnancyTest: "none",
          }),
        ]),
        // A v3 envelope always carries all five additive collections,
        // even when empty (this fixture has no pregnancy/postpartum/screening).
        pregnancies: [],
        kickSessions: [],
        contractionSessions: [],
        postpartumRecords: [],
        screeningResponses: [],
      }),
    );
  });

  it("includes pregnancy records, kick sessions, and contraction sessions in the v2 JSON envelope", async () => {
    const pregnancy = pregnancyRecordFixture({ id: "p1" });
    const kick = kickSessionFixture({ id: "k1" });
    const contraction = contractionSessionFixture({ id: "c1" });
    const storage = createStorageMock({
      listPregnancyRecords: jest.fn().mockResolvedValue([pregnancy]),
      listKickSessions: jest.fn().mockResolvedValue([kick]),
      listContractionSessions: jest.fn().mockResolvedValue([contraction]),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "json",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a JSON artifact");
    }

    const payload = JSON.parse(result.artifact.content);
    expect(payload.pregnancies).toEqual([pregnancy]);
    expect(payload.kickSessions).toEqual([kick]);
    expect(payload.contractionSessions).toEqual([contraction]);
    // Pregnancy records are episodic, not date-ranged like dayLogs: the
    // fetch takes no from/to arguments at all.
    expect(storage.listPregnancyRecords).toHaveBeenCalledWith();
  });

  it("includes postpartum records (un-ranged) and screening responses (ranged by date) in the v4 JSON envelope", async () => {
    // A postpartum record whose birth date sits OUTSIDE the export window still
    // exports (episodic, un-ranged like pregnancies). A screening response
    // inside the window exports; one outside it is filtered out (ranged like
    // sessions).
    const postpartum = postpartumRecordFixture({
      id: "pp1",
      startedAt: "2025-11-01",
      feedingStatus: [{ since: "2025-11-01", status: "partial" }],
    });
    const inRangeScreening = screeningResponseFixture({ id: "sc-in", date: "2026-03-10" });
    const outOfRangeScreening = screeningResponseFixture({ id: "sc-out", date: "2020-01-01" });
    const storage = createStorageMock({
      listPostpartumRecords: jest.fn().mockResolvedValue([postpartum]),
      listScreeningResponses: jest
        .fn()
        .mockResolvedValue([inRangeScreening, outOfRangeScreening]),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18), {
      preset: "custom",
      fromDate: "2026-03-01",
      toDate: "2026-03-18",
    });
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "json",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a JSON artifact");
    }

    const payload = JSON.parse(result.artifact.content);
    expect(payload.formatVersion).toBe(4);
    // Postpartum: full snapshot regardless of range, fetched with no from/to.
    expect(payload.postpartumRecords).toEqual([postpartum]);
    expect(storage.listPostpartumRecords).toHaveBeenCalledWith();
    // Screening: only the in-range response survives the date filter.
    expect(payload.screeningResponses).toEqual([inRangeScreening]);
  });

  it("lets the all preset cover a check-in, session or pregnancy dated before the first day log", async () => {
    const earlyScreening = screeningResponseFixture({ id: "sc-early", date: "2026-01-20" });
    const earlyKick = kickSessionFixture({ id: "kick-early", date: "2026-02-05" });
    const storage = createStorageMock({
      listScreeningResponses: jest.fn().mockResolvedValue([earlyScreening]),
      listKickSessions: jest.fn().mockResolvedValue([earlyKick]),
      listPregnancyRecords: jest
        .fn()
        .mockResolvedValue([pregnancyRecordFixture({ startedAt: "2026-02-01" })]),
    });

    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    expect(loaded.errorCode).toBeNull();
    expect(loaded.state.values).toEqual({
      preset: "all",
      fromDate: "2026-01-20",
      toDate: "2026-03-18",
    });
    // The day-log count in the summary is unchanged by the wider range.
    expect(loaded.state.summary.totalEntries).toBe(2);

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "json",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a JSON artifact");
    }
    const payload = JSON.parse(result.artifact.content);
    expect(payload.range).toEqual({ fromDate: "2026-01-20", toDate: "2026-03-18" });
    expect(payload.screeningResponses).toEqual([earlyScreening]);
  });

  it("exports a JSON backup from a device that holds no day logs", async () => {
    const screening = screeningResponseFixture({ id: "sc-only", date: "2026-03-05" });
    const postpartum = postpartumRecordFixture({ startedAt: "2026-02-20" });
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
      readDayLogSummary: jest.fn().mockResolvedValue(createEmptyExportSummaryForTest()),
      listScreeningResponses: jest.fn().mockResolvedValue([screening]),
      listPostpartumRecords: jest.fn().mockResolvedValue([postpartum]),
    });

    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    expect(loaded.errorCode).toBeNull();
    expect(loaded.state.availableSummary.hasData).toBe(true);
    expect(loaded.state.values).toEqual({
      preset: "all",
      fromDate: "2026-02-20",
      toDate: "2026-03-18",
    });

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "json",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a JSON artifact");
    }
    const payload = JSON.parse(result.artifact.content);
    expect(payload.dayLogs).toEqual([]);
    expect(payload.screeningResponses).toEqual([screening]);
    expect(payload.postpartumRecords).toEqual([postpartum]);
  });

  it("extends the all preset to a record dated after the last day log", async () => {
    const storage = createStorageMock({
      listContractionSessions: jest
        .fn()
        .mockResolvedValue([contractionSessionFixture({ date: "2026-03-25" })]),
    });

    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    expect(loaded.errorCode).toBeNull();
    expect(loaded.state.values).toEqual({
      preset: "all",
      fromDate: "2026-03-01",
      toDate: "2026-03-25",
    });
  });

  it("keeps the day-log range when a record collection cannot be read", async () => {
    const storage = createStorageMock({
      listScreeningResponses: jest.fn().mockRejectedValue(new Error("read failed")),
    });

    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    expect(loaded.errorCode).toBeNull();
    expect(loaded.state.values).toEqual({
      preset: "all",
      fromDate: "2026-03-01",
      toDate: "2026-03-18",
    });
  });

  it("still offers no range on a device that holds no records at all", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        ...(await createStorageMock().readProfileRecord()),
        lastPeriodStart: null,
      }),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
      readDayLogSummary: jest.fn().mockResolvedValue(createEmptyExportSummaryForTest()),
    });

    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    expect(loaded.errorCode).not.toBeNull();
    expect(loaded.state.availableSummary.hasData).toBe(false);
    expect(loaded.state.bounds).toEqual({ minDate: null, maxDate: null });
  });

  it("builds a CSV artifact with no postpartum or screening content (JSON-only)", async () => {
    const storage = createStorageMock({
      listPostpartumRecords: jest
        .fn()
        .mockResolvedValue([postpartumRecordFixture()]),
      listScreeningResponses: jest
        .fn()
        .mockResolvedValue([screeningResponseFixture()]),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "csv",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a CSV artifact");
    }

    // CSV is unchanged by v3: no postpartum/screening columns. Their repos are
    // read only for the shared export range, once per state load (the test's
    // and the build's refresh); the CSV build itself reads neither.
    expect(storage.listPostpartumRecords).toHaveBeenCalledTimes(2);
    expect(storage.listScreeningResponses).toHaveBeenCalledTimes(2);
    expect(result.artifact.content).not.toContain("Postpartum");
    expect(result.artifact.content).not.toContain("Check-in");
    expect(result.artifact.content).not.toContain("EPDS");
  });

  it("reads pregnancy-mode collections only for the export range when building a PDF artifact (pregnancy sections out of v1 PDF scope)", async () => {
    const storage = createStorageMock({
      listPregnancyRecords: jest.fn().mockResolvedValue([pregnancyRecordFixture()]),
      listKickSessions: jest.fn().mockResolvedValue([kickSessionFixture()]),
      listContractionSessions: jest
        .fn()
        .mockResolvedValue([contractionSessionFixture()]),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "pdf",
      new Date("2026-03-18T10:00:00.000Z"),
      { buildPDFContent: jest.fn().mockResolvedValue(new Uint8Array([0x25])) },
    );

    expect(result.ok).toBe(true);
    // One un-ranged read per state load (the test's and the build's refresh)
    // for the shared export range, plus the PDF build's recorded-birth read.
    expect(storage.listPregnancyRecords).toHaveBeenCalledTimes(3);
    expect(storage.listKickSessions).toHaveBeenCalledTimes(2);
    expect(storage.listContractionSessions).toHaveBeenCalledTimes(2);
    expect(storage.listKickSessions).not.toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
    );
  });

  it("never reads the managed billing snapshot, and exports full pregnancy data regardless of premium/plan state", async () => {
    // createLocalAppStorageMock's default readManagedBillingCacheRecord
    // already resolves to a no-active-plan ("locked") snapshot; the point of
    // this test is that buildLocalExportArtifact never even calls it.
    const storage = createStorageMock({
      listPregnancyRecords: jest
        .fn()
        .mockResolvedValue([pregnancyRecordFixture({ id: "p1" })]),
      listKickSessions: jest
        .fn()
        .mockResolvedValue([kickSessionFixture({ id: "k1" })]),
      listContractionSessions: jest
        .fn()
        .mockResolvedValue([contractionSessionFixture({ id: "c1" })]),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "json",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a JSON artifact");
    }

    const payload = JSON.parse(result.artifact.content);
    expect(payload.pregnancies).toHaveLength(1);
    expect(payload.kickSessions).toHaveLength(1);
    expect(payload.contractionSessions).toHaveLength(1);
    expect(storage.readManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("serializes a CSV export with mapped builtin symptoms and custom symptoms in Other", async () => {
    const storage = createStorageMock();
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "csv",
      new Date("2026-03-18T10:00:00.000Z"),
    );

    if (!result.ok) {
      throw new Error("expected a CSV artifact");
    }

    expect(result.artifact.filename).toBe("ovumcy-export-2026-03-18.csv");
    expect(result.artifact.content).toContain("Date,Period,Flow,Mood rating");
    expect(result.artifact.content).toContain("LH test");
    expect(result.artifact.content).toContain("2026-03-18");
    expect(result.artifact.content).toContain("Jaw pain");
    expect(result.artifact.content).toContain("Peak");
    expect(result.artifact.content).toContain("Yes");
  });

  it("adds weight, blood pressure, and kick-count columns to the CSV export, blank when absent", async () => {
    const dayLogs = [
      {
        ...createEmptyDayLogRecord("2026-03-05"),
        weightKg: 62.5,
        bpSystolic: 118,
        bpDiastolic: 76,
      },
      // No weight/BP logged, and no kick session on this date either.
      { ...createEmptyDayLogRecord("2026-03-06"), mood: 3 },
    ];
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue(dayLogs),
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: 2,
        hasData: true,
        dateFrom: "2026-03-05",
        dateTo: "2026-03-06",
      }),
      // Two sessions on the same date -- kickCount must be their SUM (5 + 3).
      listKickSessions: jest.fn().mockResolvedValue([
        kickSessionFixture({ id: "k1", date: "2026-03-05", kickCount: 5 }),
        kickSessionFixture({ id: "k2", date: "2026-03-05", kickCount: 3 }),
      ]),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "csv",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a CSV artifact");
    }

    const lines: string[] = result.artifact.content.trim().split("\n");
    expect(lines[0]).toContain("Weight (kg),BP systolic (mmHg),BP diastolic (mmHg),Kick count");

    // Fixture rows have no commas/quotes, so a plain split is safe; the four
    // app-only metric columns are the last ones.
    const loggedFields = (lines.find((line: string) => line.startsWith("2026-03-05,")) ?? "").split(",");
    const unloggedFields = (lines.find((line: string) => line.startsWith("2026-03-06,")) ?? "").split(",");

    // Two kick sessions on 2026-03-05 (5 + 3) sum to 8.
    expect(loggedFields.slice(-4)).toEqual(["62.5", "118", "76", "8"]);
    expect(unloggedFields.slice(-4)).toEqual(["", "", "", ""]);
  });

  it("writes BBT in Celsius with two decimals whatever unit the app displays, as web does", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        ...(await createStorageMock().readProfileRecord()),
        temperatureUnit: "f",
      }),
      listDayLogRecordsInRange: jest
        .fn()
        .mockResolvedValue([{ ...createEmptyDayLogRecord("2026-03-05"), bbt: 36.5 }]),
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: 1,
        hasData: true,
        dateFrom: "2026-03-05",
        dateTo: "2026-03-05",
      }),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "csv",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a CSV artifact");
    }

    const [header, ...rows] = result.artifact.content.trim().split("\n");
    const column = header!.split(",").indexOf("BBT (C)");
    expect(column).toBe(5);
    const row = rows.find((line) => line.startsWith("2026-03-05,"))!;
    expect(row.split(",")[column]).toBe("36.50");
  });

  it("builds a PDF artifact through the shared PDF content builder", async () => {
    const storage = createStorageMock();
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "pdf",
      new Date("2026-03-18T10:00:00.000Z"),
      {
        buildPDFContent: jest
          .fn()
          .mockResolvedValue(new Uint8Array([0x25, 0x50, 0x44, 0x46])),
      },
    );

    if (!result.ok) {
      throw new Error("expected a PDF artifact");
    }

    expect(result.artifact).toEqual({
      filename: "ovumcy-export-2026-03-18.pdf",
      mimeType: "application/pdf",
      content: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    });
  });

  // Threads activePregnancy into the PDF content builder as the
  // additive suppressPredictions option (mirrors the stats/calendar
  // loadStatsScreenState pattern), so export-pdf-service can drop phantom
  // current-cycle fertility signals while an active pregnancy is tracked.
  it("threads suppressPredictions: true into the PDF content builder when an active pregnancy record exists", async () => {
    const storage = createStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(pregnancyRecordFixture()),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const buildPDFContent = jest.fn().mockResolvedValue(new Uint8Array([0x25]));
    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "pdf",
      new Date("2026-03-18T10:00:00.000Z"),
      { buildPDFContent },
    );

    expect(result.ok).toBe(true);
    expect(storage.readActivePregnancy).toHaveBeenCalled();
    expect(buildPDFContent).toHaveBeenCalledWith(
      expect.objectContaining({ suppressPredictions: true }),
    );
  });

  it.each([
    [
      "an active postpartum record",
      {
        readActivePostpartum: jest
          .fn()
          .mockResolvedValue(createPostpartumRecord({ startedAt: "2026-03-01" })),
        listPostpartumRecords: jest
          .fn()
          .mockResolvedValue([createPostpartumRecord({ startedAt: "2026-03-01" })]),
      },
    ],
    [
      "a pregnancy ended by birth, postpartum never started",
      { listPregnancyRecords: jest.fn().mockResolvedValue([endedPregnancy("birth", "2026-03-01")]) },
    ],
    [
      "postpartum tracking ended",
      { listPostpartumRecords: jest.fn().mockResolvedValue([endedPostpartum("2026-03-01")]) },
    ],
  ])("threads the latest recorded birth into the PDF content builder: %s", async (_label, overrides) => {
    const storage = createStorageMock(overrides);
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const buildPDFContent = jest.fn().mockResolvedValue(new Uint8Array([0x25]));
    await buildLocalExportArtifact(
      storage,
      loaded.state,
      "pdf",
      new Date("2026-03-18T10:00:00.000Z"),
      { buildPDFContent },
    );

    expect(buildPDFContent).toHaveBeenCalledWith(
      expect.objectContaining({ latestBirthDate: "2026-03-01" }),
    );
  });

  it("threads no birth into the PDF content builder after a pregnancy loss", async () => {
    const storage = createStorageMock({
      listPregnancyRecords: jest.fn().mockResolvedValue([endedPregnancy("loss", "2026-03-01")]),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const buildPDFContent = jest.fn().mockResolvedValue(new Uint8Array([0x25]));
    await buildLocalExportArtifact(
      storage,
      loaded.state,
      "pdf",
      new Date("2026-03-18T10:00:00.000Z"),
      { buildPDFContent },
    );

    expect(buildPDFContent.mock.calls[0]?.[0]).not.toHaveProperty("latestBirthDate");
  });

  it("threads suppressPredictions: false into the PDF content builder when there is no active pregnancy record (regression)", async () => {
    // createLocalAppStorageMock's default readActivePregnancy already
    // resolves null; this pins that the PDF path keeps today's unsuppressed
    // behavior when no pregnancy is being tracked.
    const storage = createStorageMock();
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const buildPDFContent = jest.fn().mockResolvedValue(new Uint8Array([0x25]));
    const result = await buildLocalExportArtifact(
      storage,
      loaded.state,
      "pdf",
      new Date("2026-03-18T10:00:00.000Z"),
      { buildPDFContent },
    );

    expect(result.ok).toBe(true);
    expect(buildPDFContent).toHaveBeenCalledWith(
      expect.objectContaining({ suppressPredictions: false }),
    );
  });

  it("feeds the PDF the shared cycle history beside the export range, so a later positive test still pauses it", async () => {
    const stored = [
      { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-02-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-03-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-05-10"), pregnancyTest: "positive" as const },
    ];
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest
        .fn()
        .mockImplementation(async (from: string, to: string) =>
          stored.filter((record) => record.date >= from && record.date <= to),
        ),
    });
    const now = new Date(2026, 4, 20, 10);
    const loaded = await loadLocalExportState(storage, now, {
      preset: "custom",
      fromDate: "2026-01-01",
      toDate: "2026-03-31",
    });
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const buildPDFContent = jest.fn().mockResolvedValue(new Uint8Array([0x25]));
    const result = await buildLocalExportArtifact(storage, loaded.state, "pdf", now, {
      buildPDFContent,
    });

    expect(result.ok).toBe(true);
    const input = buildPDFContent.mock.calls[0]?.[0] as ExportPDFBuildInput;
    expect(input.dayLogs.map((record) => record.date)).toEqual([
      "2026-01-01",
      "2026-02-01",
      "2026-03-01",
    ]);
    expect(input.cycleHistoryLogs.map((record) => record.date)).toContain("2026-05-10");
  });

  it("reads the day logs once for the PDF and derives the range and the shared cycle history from it", async () => {
    const stored = [
      { ...createEmptyDayLogRecord("2024-04-01"), notes: "outside both" },
      { ...createEmptyDayLogRecord("2024-05-17"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2024-05-21"), isPeriod: true },
      { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-03-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-05-10"), pregnancyTest: "positive" as const },
    ];
    const listDayLogRecordsInRange = jest
      .fn()
      .mockImplementation(async (from: string, to: string) =>
        stored.filter((record) => record.date >= from && record.date <= to),
      );
    const storage = createStorageMock({ listDayLogRecordsInRange });
    const now = new Date(2026, 4, 20, 10);
    const loaded = await loadLocalExportState(storage, now, {
      preset: "custom",
      fromDate: "2026-01-01",
      toDate: "2026-03-31",
    });
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }
    listDayLogRecordsInRange.mockClear();

    const buildPDFContent = jest.fn().mockResolvedValue(new Uint8Array([0x25]));
    const result = await buildLocalExportArtifact(storage, loaded.state, "pdf", now, {
      buildPDFContent,
    });

    expect(result.ok).toBe(true);
    expect(listDayLogRecordsInRange).toHaveBeenCalledTimes(1);
    const input = buildPDFContent.mock.calls[0]?.[0] as ExportPDFBuildInput;
    expect(input.dayLogs.map((record) => record.date)).toEqual(["2026-01-01", "2026-03-01"]);
    // The two-year window opens on 2024-05-20 and cuts the 2024-05-17 bleed,
    // which is kept whole.
    expect(input.cycleHistoryLogs.map((record) => record.date)).toEqual([
      "2024-05-17",
      "2024-05-21",
      "2026-01-01",
      "2026-03-01",
      "2026-05-10",
    ]);
  });

  it("keeps rows after today out of the PDF's cycle history when the range reaches past today", async () => {
    const stored = [
      { ...createEmptyDayLogRecord("2026-05-18"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-05-19"), isPeriod: true },
      { ...createEmptyDayLogRecord("2026-05-25"), notes: "planned" },
      { ...createEmptyDayLogRecord("2026-06-02"), isPeriod: true, cycleStart: true },
    ];
    const listDayLogRecordsInRange = jest
      .fn()
      .mockImplementation(async (from: string, to: string) =>
        stored.filter((record) => record.date >= from && record.date <= to),
      );
    const storage = createStorageMock({
      listDayLogRecordsInRange,
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: stored.length,
        hasData: true,
        dateFrom: "2026-05-18",
        dateTo: "2026-06-02",
      }),
    });
    const now = new Date(2026, 4, 20, 10);
    const loaded = await loadLocalExportState(storage, now, {
      preset: "custom",
      fromDate: "2026-05-01",
      toDate: "2026-06-02",
    });
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }
    listDayLogRecordsInRange.mockClear();

    const buildPDFContent = jest.fn().mockResolvedValue(new Uint8Array([0x25]));
    const result = await buildLocalExportArtifact(storage, loaded.state, "pdf", now, {
      buildPDFContent,
    });

    expect(result.ok).toBe(true);
    expect(listDayLogRecordsInRange).toHaveBeenCalledTimes(1);
    const input = buildPDFContent.mock.calls[0]?.[0] as ExportPDFBuildInput;
    expect(input.dayLogs).toEqual(
      await storage.listDayLogRecordsInRange("2026-05-01", "2026-06-02"),
    );
    expect(input.cycleHistoryLogs).toEqual(await listCycleHistoryRecords(storage, now));
    expect(input.cycleHistoryLogs.map((record) => record.date)).toEqual([
      "2026-05-18",
      "2026-05-19",
    ]);
  });

  it("never reads the active-pregnancy record for CSV/JSON exports (PDF-only signal)", async () => {
    const storage = createStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(pregnancyRecordFixture()),
    });
    const loaded = await loadLocalExportState(storage, new Date(2026, 2, 18));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    await buildLocalExportArtifact(
      storage,
      loaded.state,
      "csv",
      new Date("2026-03-18T10:00:00.000Z"),
    );
    await buildLocalExportArtifact(
      storage,
      loaded.state,
      "json",
      new Date("2026-03-18T10:00:00.000Z"),
    );

    expect(storage.readActivePregnancy).not.toHaveBeenCalled();
  });
});

describe("CSV completeness: pregnancy test, cycle start, uncertain", () => {
  const range = {
    preset: "all",
    fromDate: "2026-03-01",
    toDate: "2026-03-02",
  } as const;

  // ovumcy-web exportCSVHeaders (internal/services/export_service.go), verbatim.
  const WEB_CSV_HEADERS = [
    "Date", "Period", "Flow", "Mood rating", "Sex activity", "BBT (C)", "Cervical mucus",
    "Cramps", "Headache", "Acne", "Mood", "Bloating", "Fatigue", "Breast tenderness",
    "Back pain", "Nausea", "Spotting", "Irritability", "Insomnia", "Food cravings",
    "Diarrhea", "Constipation", "Swelling", "Cycle factors", "Other", "Notes",
    "Pregnancy test", "Cycle start", "Uncertain", "LH test", "BBT excluded", "BBT time",
    "BBT site", "New thermometer", "Mucus sensation", "Mucus appearance", "Cycle number",
    "Cycle day",
  ];

  function csvCells(rows: ReturnType<typeof buildExportCSVRows>): Record<string, string>[] {
    const [headerLine, ...dataLines] = serializeExportCSV(EXPORT_CSV_HEADERS, rows, range)
      .trim()
      .split("\n");
    const headers = headerLine!.split(",");
    return dataLines.map((line) => {
      const cells = line.split(",");
      expect(cells).toHaveLength(headers.length);
      return Object.fromEntries(headers.map((header, index) => [header, cells[index]!]));
    });
  }

  it("writes web's columns in web's order, then the app-only pregnancy metrics", () => {
    expect(EXPORT_CSV_HEADERS.slice(0, WEB_CSV_HEADERS.length)).toEqual(WEB_CSV_HEADERS);
    expect(EXPORT_CSV_HEADERS.slice(WEB_CSV_HEADERS.length)).toEqual([
      "Weight (kg)",
      "BP systolic (mmHg)",
      "BP diastolic (mmHg)",
      "Kick count",
    ]);
  });

  it("writes web's labels: Yes/No, None for an empty choice, sentence-case values", () => {
    const rows = buildExportCSVRows(
      [
        {
          ...createEmptyDayLogRecord("2026-03-01"),
          isPeriod: true,
          flow: "medium",
          sexActivity: "protected",
          cervicalMucus: "eggwhite",
          cycleStart: true,
          isUncertain: true,
          pregnancyTest: "positive",
          lhTest: "peak",
          cycleFactorKeys: ["sleep_disruption", "stress"] as DayCycleFactorKey[],
        },
        createEmptyDayLogRecord("2026-03-02"),
      ],
      [],
      "c",
    );
    const [full, empty] = csvCells(rows);

    expect(full).toEqual(
      expect.objectContaining({
        Period: "Yes",
        Flow: "Medium",
        "Sex activity": "Protected",
        "Cervical mucus": "Egg white",
        "Pregnancy test": "Positive",
        "Cycle start": "Yes",
        Uncertain: "Yes",
        "LH test": "Peak",
        "Cycle factors": '"Sleep disruption; Stress"',
      }),
    );
    expect(empty).toEqual(
      expect.objectContaining({
        Period: "No",
        Flow: "None",
        "Sex activity": "None",
        "BBT (C)": "",
        "Cervical mucus": "None",
        Cramps: "No",
        "Pregnancy test": "None",
        "LH test": "",
        "BBT excluded": "No",
        "New thermometer": "No",
        "Mucus sensation": "None",
        "Mucus appearance": "None",
        "Weight (kg)": "",
        "Kick count": "",
      }),
    );
  });

  // Web TestBBTExclusionNeedsAReadingOnEveryWritePath, export side.
  it("writes BBT excluded Yes only beside a reading", () => {
    const rows = buildExportCSVRows(
      [
        { ...createEmptyDayLogRecord("2026-03-01"), bbt: 36.5, bbtExcluded: true },
        { ...createEmptyDayLogRecord("2026-03-02"), bbt: 36.5 },
        { ...createEmptyDayLogRecord("2026-03-03"), bbtExcluded: true },
      ],
      [],
      "c",
    );
    expect(csvCells(rows).map((cells) => cells["BBT excluded"])).toEqual(["Yes", "No", "No"]);
  });

  // Web TestExportCarriesTheDetailsBesideTheReadingOnly.
  it("writes BBT time, site and new thermometer beside a reading only", () => {
    const details = { bbtTime: "06:45", bbtSite: "oral" as const, newThermometer: true };
    const rows = buildExportCSVRows(
      [
        { ...createEmptyDayLogRecord("2026-03-01"), bbt: 36.5, ...details },
        { ...createEmptyDayLogRecord("2026-03-02"), bbt: 36.5, bbtSite: "axillary" },
        { ...createEmptyDayLogRecord("2026-03-03"), ...details },
      ],
      [],
      "c",
    );
    expect(
      csvCells(rows).map((cells) => [cells["BBT time"], cells["BBT site"], cells["New thermometer"]]),
    ).toEqual([
      ["06:45", "oral", "Yes"],
      ["", "axillary", "No"],
      ["", "", "No"],
    ]);
  });

  it("writes built-in Swelling to its own column after Constipation, as web does", () => {
    const rows = buildExportCSVRows(
      [{ ...createEmptyDayLogRecord("2026-03-02"), symptomIDs: ["swelling"] }],
      createDefaultSymptomRecords(),
      "c",
    );
    const csv = serializeExportCSV([...EXPORT_CSV_HEADERS], rows, range);
    const [headerLine, dataLine] = csv.trim().split("\n");
    const headers = headerLine?.split(",") ?? [];
    const cells = dataLine?.split(",") ?? [];

    expect(headers.indexOf("Swelling")).toBe(headers.indexOf("Constipation") + 1);
    expect(cells[headers.indexOf("Swelling")]).toBe("Yes");
    expect(cells[headers.indexOf("Other")]).toBe("");
  });

  it("sends a custom symptom labelled Mood to Other, not the built-in Mood column, as web does", () => {
    const customMood = {
      id: "custom_mood",
      slug: "mood",
      label: "Mood",
      icon: "",
      color: "#000000",
      isArchived: false,
      sortOrder: 99,
      isDefault: false,
    } as const;
    const rows = buildExportCSVRows(
      [{ ...createEmptyDayLogRecord("2026-03-02"), symptomIDs: ["custom_mood"] }],
      [...createDefaultSymptomRecords(), customMood],
      "c",
    );

    expect(rows[0]?.symptoms.mood).toBe(false);
    expect(rows[0]?.otherSymptoms).toEqual(["Mood"]);
  });

  it("keeps a negative result distinguishable from no test at all", () => {
    const rows = buildExportCSVRows(
      [
        {
          ...createEmptyDayLogRecord("2026-03-01"),
          pregnancyTest: "negative",
        },
      ],
      [],
      "c",
    );

    expect(rows[0]?.pregnancyTest).toBe("negative");
  });
});

describe("CSV formula injection neutralization (sanitizeCSVTextCell)", () => {
  it("(a) neutralizes a note starting with an injection formula prefix", () => {
    const dayLogs = [
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        notes: '=IMPORTDATA("https://x")',
      },
    ];
    const rows = buildExportCSVRows(dayLogs, [], "c");
    const csv = serializeExportCSV(
      ["Date", "Notes"],
      rows,
      { preset: "all", fromDate: "2026-03-01", toDate: "2026-03-01" },
    );

    expect(csv).toContain("'=IMPORTDATA");
    expect(csv).not.toContain(",=IMPORTDATA");
  });

  it("(b) neutralizes a custom symptom label starting with + and a cycle factor starting with @", () => {
    // +extra goes through buildExportCSVRows → otherSymptoms (custom label not in built-in map)
    const customSymptom = {
      id: "custom_plus",
      slug: "plus-symptom",
      label: "+extra",
      icon: "",
      color: "#000000",
      isArchived: false,
      sortOrder: 1,
      isDefault: false,
    } as const;
    const dayLogs = [
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        symptomIDs: ["custom_plus"],
      },
    ];
    const rows = buildExportCSVRows(dayLogs, [customSymptom], "c");
    // +extra in otherSymptoms → neutralized
    const csvSymptom = serializeExportCSV(
      ["Date", "Other", "Notes"],
      rows,
      { preset: "all", fromDate: "2026-03-01", toDate: "2026-03-01" },
    );
    expect(csvSymptom).toContain("'+extra");

    // @-prefix cycle factor: ExportCSVRow.cycleFactors is string[], so build it directly
    const baseRow = rows[0]!;
    const rowWithAtFactor = [
      {
        ...baseRow,
        cycleFactors: ["@work"],
      },
    ];
    const csvFactor = serializeExportCSV(
      ["Date", "Cycle factors", "Notes"],
      rowWithAtFactor,
      { preset: "all", fromDate: "2026-03-01", toDate: "2026-03-01" },
    );
    expect(csvFactor).toContain("'@work");
  });

  it("(c) does not modify normal text without a dangerous prefix", () => {
    const dayLogs = [
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        notes: "Feeling good today",
        cycleFactorKeys: ["travel"] as DayCycleFactorKey[],
      },
    ];
    const rows = buildExportCSVRows(dayLogs, [], "c");
    const csv = serializeExportCSV(
      ["Date", "Cycle factors", "Notes"],
      rows,
      { preset: "all", fromDate: "2026-03-01", toDate: "2026-03-01" },
    );

    expect(csv).toContain("Feeling good today");
    expect(csv).toContain("Travel");
    expect(csv).not.toContain("'Feeling");
    expect(csv).not.toContain("'travel");
  });

  it("(d) wraps an apostrophe-prefixed value in RFC4180 quotes when it also contains a comma", () => {
    const dayLogs = [
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        notes: "=SUM(1,2)",
      },
    ];
    const rows = buildExportCSVRows(dayLogs, [], "c");
    const csv = serializeExportCSV(
      ["Date", "Notes"],
      rows,
      { preset: "all", fromDate: "2026-03-01", toDate: "2026-03-01" },
    );

    // After sanitization the value becomes '=SUM(1,2) which contains a comma,
    // so RFC4180 quoting must wrap it: "'=SUM(1,2)"
    expect(csv).toContain('"\'=SUM(1,2)"');
  });

  function notesCSV(notes: string): string {
    const rows = buildExportCSVRows(
      [{ ...createEmptyDayLogRecord("2026-03-01"), notes }],
      [],
      "c",
    );
    return serializeExportCSV(["Date", "Notes"], rows, {
      preset: "all",
      fromDate: "2026-03-01",
      toDate: "2026-03-01",
    });
  }

  it.each([
    ["comma", "a,b", '"a,b"'],
    ["semicolon", "a;b", '"a;b"'],
    ["quote", 'a"b', '"a""b"'],
    ["carriage return", "a\rb", '"a\rb"'],
    ["line feed", "a\nb", '"a\nb"'],
  ])("(e) quotes a note containing a %s", (_name, note, cell) => {
    expect(notesCSV(note)).toContain(`,${cell},`);
  });

  it("(f) quotes and neutralizes injection payloads", () => {
    expect(notesCSV('a\r=HYPERLINK("http://x")')).toContain(
      '"a\r=HYPERLINK(""http://x"")"',
    );
    expect(notesCSV(";=1+1")).toContain(",\";'=1+1\",");
    // Web parity: past invisible/space characters, full-width operators, and
    // after every ';' (a de/fr spreadsheet splits there).
    expect(notesCSV("​ =1")).toContain(",'​ =1,");
    expect(notesCSV("＝1")).toContain(",'＝1,");
    expect(notesCSV("ok; @x")).toContain(",\"ok;' @x\",");
    expect(notesCSV(" ok")).toContain(", ok,");
    expect(notesCSV("a;  ")).toContain(",\"a;  \",");
    expect(notesCSV(" =cmd")).toContain(",' =cmd,");
    expect(notesCSV(" \t=cmd")).toContain(",' \t=cmd,");
    expect(notesCSV("\r=cmd")).toContain(",\"'\r=cmd\",");
  });

  it("(g) leaves ordinary text unquoted", () => {
    expect(notesCSV("Feeling good today")).toContain(",Feeling good today,");
  });
});

describe("cycle placement (ovumcy-web WEB-587 part 2)", () => {
  const periodDay = (date: string) => ({
    ...createEmptyDayLogRecord(date),
    isPeriod: true,
    flow: "medium" as const,
  });
  // Cycle starts 2026-01-01, 2026-01-29, 2026-02-26 (two-day runs, no marks).
  const history = [
    periodDay("2026-01-01"),
    periodDay("2026-01-02"),
    { ...createEmptyDayLogRecord("2026-01-20"), mood: 3 },
    periodDay("2026-01-29"),
    periodDay("2026-01-30"),
    { ...createEmptyDayLogRecord("2026-02-10"), mood: 4 },
    periodDay("2026-02-26"),
    periodDay("2026-02-27"),
    { ...createEmptyDayLogRecord("2026-03-03"), mood: 2 },
  ];
  const now = new Date(2026, 2, 10, 12);

  async function exportRange(format: "csv" | "json", fromDate: string, toDate: string) {
    const listDayLogRecordsInRange = jest.fn().mockResolvedValue(history);
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        ...(await createStorageMock().readProfileRecord()),
        lastPeriodStart: null,
      }),
      listDayLogRecordsInRange,
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: history.length,
        hasData: true,
        dateFrom: "2026-01-01",
        dateTo: "2026-03-03",
      }),
    });
    const result = await buildLocalExportArtifact(
      storage,
      {
        values: { preset: "custom", fromDate, toDate },
        availableSummary: createEmptyExportSummaryForTest(),
        summary: createEmptyExportSummaryForTest(),
        bounds: { minDate: "2026-01-01", maxDate: "2026-03-10" },
      } as never,
      format,
      now,
    );
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error(`expected a ${format} artifact`);
    }
    return { content: result.artifact.content, listDayLogRecordsInRange };
  }

  it("numbers from the first start inside the range and leaves earlier days unplaced", async () => {
    const { content, listDayLogRecordsInRange } = await exportRange(
      "csv",
      "2026-01-20",
      "2026-03-10",
    );
    // The whole history is read: a start just before the range must stay out.
    expect(listDayLogRecordsInRange).toHaveBeenCalledWith("0001-01-01", "2026-03-10");

    const cells = (date: string) =>
      (content.split("\n").find((line) => line.startsWith(`${date},`)) ?? "")
        .split(",")
        .slice(-6, -4);
    expect(content.split("\n")[0]?.split(",").slice(-6, -4)).toEqual([
      "Cycle number",
      "Cycle day",
    ]);
    expect(content).not.toContain("2026-01-01,");
    expect(cells("2026-01-20")).toEqual(["", ""]);
    expect(cells("2026-01-29")).toEqual(["1", "1"]);
    expect(cells("2026-02-10")).toEqual(["1", "13"]);
    expect(cells("2026-02-26")).toEqual(["2", "1"]);
    expect(cells("2026-03-03")).toEqual(["2", "6"]);
  });

  it("carries cycleNumber/cycleDay on JSON dayLogs, absent before the first start", async () => {
    const { content } = await exportRange("json", "2026-01-20", "2026-03-10");
    const envelope = JSON.parse(content) as {
      dayLogs: { date: string; cycleNumber?: number; cycleDay?: number }[];
    };
    const entry = (date: string) => envelope.dayLogs.find((log) => log.date === date);

    expect(envelope.dayLogs.map((log) => log.date)[0]).toBe("2026-01-20");
    expect(entry("2026-01-20")).not.toHaveProperty("cycleNumber");
    expect(entry("2026-01-20")).not.toHaveProperty("cycleDay");
    expect(entry("2026-02-10")).toMatchObject({ cycleNumber: 1, cycleDay: 13 });
    expect(entry("2026-03-03")).toMatchObject({ cycleNumber: 2, cycleDay: 6 });
  });

  it("counts the stored cycle start as a boundary when the range holds it", () => {
    const profile = { lastPeriodStart: "2026-03-05" } as never;
    expect(
      collectExportCycleStarts(profile, history, "2026-03-10", "2026-01-01", "2026-03-10"),
    ).toEqual(["2026-01-01", "2026-01-29", "2026-02-26", "2026-03-05"]);
    expect(
      collectExportCycleStarts(profile, history, "2026-03-10", "2026-01-01", "2026-03-04"),
    ).toEqual(["2026-01-01", "2026-01-29", "2026-02-26"]);
  });

  it("adds a bare row in date order for the stored start, or marks the logged day", () => {
    const row = (date: string, cycleStart = false) =>
      buildExportCSVRows([{ ...createEmptyDayLogRecord(date), cycleStart }], [])[0]!;
    const rows = [row("2026-02-10"), row("2026-03-03", false)];

    const inserted = withStoredCycleStartRow(rows, "2026-02-20");
    expect(inserted.map((r) => r.date)).toEqual(["2026-02-10", "2026-02-20", "2026-03-03"]);
    expect(inserted[1]).toMatchObject({ cycleStart: true, period: false, flow: "", notes: "" });
    expect(withStoredCycleStartRow(rows, "2026-04-01").map((r) => r.date)).toEqual([
      "2026-02-10",
      "2026-03-03",
      "2026-04-01",
    ]);
    expect(withStoredCycleStartRow(rows, "2026-03-03")[1]!.cycleStart).toBe(true);
    expect(withStoredCycleStartRow(rows, "")).toBe(rows);
  });

  it("writes the stored start's row into the CSV only when the range holds it", async () => {
    const run = async (fromDate: string, toDate: string) => {
      const storage = createStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue({
          ...(await createStorageMock().readProfileRecord()),
          lastPeriodStart: "2026-02-20",
        }),
        listDayLogRecordsInRange: jest.fn().mockResolvedValue(history),
        readDayLogSummary: jest.fn().mockResolvedValue({
          totalEntries: history.length,
          hasData: true,
          dateFrom: "2026-01-01",
          dateTo: "2026-03-03",
        }),
      });
      const result = await buildLocalExportArtifact(
        storage,
        {
          values: { preset: "custom", fromDate, toDate },
          availableSummary: createEmptyExportSummaryForTest(),
          summary: createEmptyExportSummaryForTest(),
          bounds: { minDate: "2026-01-01", maxDate: "2026-03-10" },
        } as never,
        "csv",
        now,
      );
      if (!result.ok || typeof result.artifact.content !== "string") {
        throw new Error("expected a csv artifact");
      }
      return result.artifact.content;
    };

    expect(await run("2026-01-01", "2026-03-10")).toContain("\n2026-02-20,");
    expect(await run("2026-02-21", "2026-03-10")).not.toContain("2026-02-20,");
    expect(await run("2026-01-01", "2026-02-19")).not.toContain("2026-02-20,");
  });

  it("starts the whole history at a stored start older than the first logged day", async () => {
    const storage = createVolatileWebAppStorage();
    const today = new Date(2026, 11, 27);
    await storage.updateProfileRecord((profile) => ({
      ...profile,
      lastPeriodStart: "2026-12-10",
    }));
    await storage.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-12-15"), mood: 3 });

    const { state } = await loadLocalExportState(storage, today);
    expect(state.values).toMatchObject({ preset: "all", fromDate: "2026-12-10" });

    const csv = await buildLocalExportArtifact(storage, state, "csv", today);
    const json = await buildLocalExportArtifact(storage, state, "json", today);
    if (!csv.ok || !json.ok) {
      throw new Error("expected both artifacts");
    }
    const lines = String(csv.artifact.content).split("\n");
    expect(lines[1]).toMatch(/^2026-12-10,/);
    expect(lines[2]?.split(",").slice(-6, -4)).toEqual(["1", "6"]);
    expect(JSON.parse(String(json.artifact.content)).dayLogs).toEqual([
      expect.objectContaining({ date: "2026-12-15", cycleNumber: 1, cycleDay: 6 }),
    ]);
  });

  it("leaves a stored start after today out of the whole history", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.updateProfileRecord((profile) => ({
      ...profile,
      lastPeriodStart: "2026-12-28",
    }));
    await storage.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-12-15"), mood: 3 });

    const { state } = await loadLocalExportState(storage, new Date(2026, 11, 27));

    expect(state.bounds.maxDate).not.toBe("2026-12-28");
  });

  it("resolves positions across month and leap-day boundaries", () => {
    const starts = ["2028-02-20", "2028-03-19"];
    expect(resolveExportCyclePosition(starts, "2028-02-19")).toBeNull();
    expect(resolveExportCyclePosition(starts, "2028-02-20")).toEqual({ cycleNumber: 1, cycleDay: 1 });
    expect(resolveExportCyclePosition(starts, "2028-03-01")).toEqual({ cycleNumber: 1, cycleDay: 11 });
    expect(resolveExportCyclePosition(starts, "2028-03-19")).toEqual({ cycleNumber: 2, cycleDay: 1 });
    expect(resolveExportCyclePosition([], "2028-03-19")).toBeNull();
  });
});

function createEmptyExportSummaryForTest() {
  return { totalEntries: 0, hasData: false, dateFrom: null, dateTo: null };
}

function createStorageMock(extra: Partial<LocalAppStorage> = {}) {
  const defaultSymptoms = createDefaultSymptomRecords();
  const customSymptom = {
    id: "custom_jaw_pain",
    slug: "jaw-pain",
    label: "Jaw pain",
    icon: "🔥",
    color: "#E8799F",
    isArchived: false,
    sortOrder: 999,
    isDefault: false,
  } as const;
  const dayLogs = [
    {
      ...createEmptyDayLogRecord("2026-03-01"),
      isPeriod: true,
      cycleStart: true,
      flow: "medium" as const,
      notes: "Cycle start",
      symptomIDs: ["cramps"],
    },
    {
      ...createEmptyDayLogRecord("2026-03-18"),
      lhTest: "peak",
      pregnancyTest: "none",
      notes: "Jaw pain",
      symptomIDs: ["custom_jaw_pain", "fatigue"],
    },
  ];

  return createLocalAppStorageMock({
    readProfileRecord: jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-03-01",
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
    }),
    listSymptomRecords: jest
      .fn()
      .mockResolvedValue([...defaultSymptoms, customSymptom]),
    listDayLogRecordsInRange: jest.fn().mockResolvedValue(dayLogs),
    readDayLogSummary: jest.fn().mockImplementation(async (from?: string, to?: string) => {
      const filtered = dayLogs.filter((record) => {
        if (from && record.date < from) {
          return false;
        }
        if (to && record.date > to) {
          return false;
        }
        return true;
      });

      if (filtered.length === 0) {
        return {
          totalEntries: 0,
          hasData: false,
          dateFrom: null,
          dateTo: null,
        };
      }

      const firstRecord = filtered[0];
      const lastRecord = filtered[filtered.length - 1];
      if (!firstRecord || !lastRecord) {
        return {
          totalEntries: 0,
          hasData: false,
          dateFrom: null,
          dateTo: null,
        };
      }

      return {
        totalEntries: filtered.length,
        hasData: true,
        dateFrom: firstRecord.date,
        dateTo: lastRecord.date,
      };
    }),
    ...extra,
  });
}
