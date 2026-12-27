import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { getExportPDFCopy } from "../i18n/export-pdf-copy";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { runAsWebPlatform } from "../test/lan-http-platform";
import { buildExportPDFContent, buildExportPDFReport } from "./export-pdf-service";
import { reloadLocalExportState } from "./export-service";
import {
  importBackupEnvelope,
  parseImportEnvelope,
  previewImportBackupEnvelope,
  type ImportEnvelope,
} from "./import-service";
import { addDays, formatLocalDate } from "./profile-settings-policy";
import {
  buildSettingsImportPreviewViewData,
  buildSettingsImportResultMessage,
  buildSettingsViewData,
} from "./settings-view-service";

runAsWebPlatform();

const view = buildSettingsViewData(new Date(), "en");
const ago = (days: number) => formatLocalDate(addDays(new Date(), -days));
const day = (date: string, fields: Partial<DayLogRecord> = {}): DayLogRecord => ({
  ...createEmptyDayLogRecord(date),
  ...fields,
});

async function loadFonts() {
  const [regular, bold] = await Promise.all(
    ["DejaVuSansCondensed.ttf", "DejaVuSansCondensed-Bold.ttf"].map((name) =>
      readFile(join(process.cwd(), "assets/fonts", name)),
    ),
  );
  return { regular: new Uint8Array(regular!), bold: new Uint8Array(bold!) };
}

function parse(fields: Record<string, unknown>): ImportEnvelope {
  const parsed = parseImportEnvelope(
    JSON.stringify({ app: "ovumcy", formatVersion: 4, ...fields }),
  );
  if (!parsed.ok) {
    throw new Error(parsed.errorCode);
  }
  return parsed.envelope;
}

function backupWithStart(lastPeriodStart: string, dayLogs: unknown[] = []): ImportEnvelope {
  return parse({ profile: { ...createDefaultProfileRecord(), lastPeriodStart }, dayLogs });
}

async function phoneSetUpWith(lastPeriodStart: string, dayLogs: DayLogRecord[] = []) {
  const storage = createVolatileWebAppStorage();
  await storage.updateProfileRecord((stored) => ({ ...stored, lastPeriodStart }));
  for (const record of dayLogs) {
    await storage.writeDayLogRecord(record);
  }
  return storage;
}

type Phone = Awaited<ReturnType<typeof phoneSetUpWith>>;

async function restore(storage: Phone, file: ImportEnvelope) {
  const preview = await previewImportBackupEnvelope(storage, file);
  const outcome = await importBackupEnvelope(storage, file);
  expect(outcome).toEqual(preview);
  return outcome;
}

describe("the start given at setup, restored on a phone already set up", () => {
  it("goes onto its own day as a period start, once", async () => {
    const storage = await phoneSetUpWith(ago(5));
    const file = backupWithStart(ago(40));

    expect(await restore(storage, file)).toMatchObject({ dayLogsAdded: 1, cycleStartsLeftOut: 0 });
    expect(await storage.readStoredDayLogRecord(ago(40))).toMatchObject({
      isPeriod: true,
      cycleStart: true,
    });
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(ago(5));

    const again = await restore(storage, file);
    expect(again).toMatchObject({ dayLogsAdded: 0, cycleStartsLeftOut: 0 });
    expect(
      buildSettingsImportPreviewViewData(file, again, view.import, "en").nothingNewLine,
    ).toBe(view.import.previewNothingNew);
  });

  it("marks the period day the file has on that date, past entries it cannot read", async () => {
    const storage = await phoneSetUpWith(ago(5));
    const file = backupWithStart(ago(39), [
      null,
      { date: 7 },
      day(ago(40), { isPeriod: true, flow: "light" }),
      day(ago(39), { isPeriod: true, flow: "medium" }),
    ]);

    expect(await restore(storage, file)).toMatchObject({ dayLogsAdded: 2, dayLogsRejected: 2 });
    expect((await storage.readStoredDayLogRecord(ago(39)))?.cycleStart).toBe(true);
    expect((await storage.readStoredDayLogRecord(ago(40)))?.cycleStart).toBe(false);
  });

  it("adds no mark when the days of the file open that cycle themselves", async () => {
    const storage = await phoneSetUpWith(ago(5));
    const file = backupWithStart(ago(40), [
      day(ago(40), { isPeriod: true }),
      day(ago(39), { isPeriod: true }),
    ]);

    expect(await restore(storage, file)).toMatchObject({ dayLogsAdded: 2, cycleStartsLeftOut: 0 });
    expect((await storage.readStoredDayLogRecord(ago(40)))?.cycleStart).toBe(false);
  });

  it("adds nothing for a stored start that an earlier mark in the file replaces", async () => {
    const storage = await phoneSetUpWith(ago(5));
    const file = backupWithStart(ago(38), [
      day(ago(40), { isPeriod: true, cycleStart: true }),
      day(ago(39), { isPeriod: true }),
    ]);

    expect(await restore(storage, file)).toMatchObject({ dayLogsAdded: 2, cycleStartsLeftOut: 0 });
    expect(await storage.readStoredDayLogRecord(ago(38))).toBeNull();
  });

  it.each([
    ["the start given at setup", ago(38), []],
    [
      "a marked day",
      ago(5),
      [day(ago(42), { isPeriod: true, cycleStart: true }), day(ago(41), { isPeriod: true })],
    ],
  ])("stays out of a period that already starts with %s", async (_name, start, records) => {
    const storage = await phoneSetUpWith(start, records);
    const file = backupWithStart(ago(40));

    const outcome = await restore(storage, file);

    expect(outcome).toMatchObject({ dayLogsAdded: 0, cycleStartsLeftOut: 1 });
    expect(await storage.readStoredDayLogRecord(ago(40))).toBeNull();
    const preview = buildSettingsImportPreviewViewData(file, outcome, view.import, "en");
    const line = view.import.previewStartsLeftOutTemplate.replace("%d", "1");
    expect(preview.detailLines).toContain(line);
    expect(preview.nothingNewLine).toBe(view.import.previewNothingToAdd);
    expect(buildSettingsImportResultMessage(outcome, view.import)).toContain(line);
  });

  it("leaves a day the person emptied empty, and says so", async () => {
    const storage = await phoneSetUpWith(ago(5), [day(ago(40))]);

    expect(await restore(storage, backupWithStart(ago(40)))).toMatchObject({
      dayLogsAdded: 0,
      cycleStartsLeftOut: 1,
    });
    expect((await storage.readStoredDayLogRecord(ago(40)))?.isPeriod).toBe(false);
  });

  it("counts a start whose day the file records without a period", async () => {
    const storage = await phoneSetUpWith(ago(5));

    expect(
      await restore(storage, backupWithStart(ago(40), [day(ago(40), { mood: 3 })])),
    ).toMatchObject({ dayLogsAdded: 1, cycleStartsLeftOut: 1 });
    expect((await storage.readStoredDayLogRecord(ago(40)))?.isPeriod).toBe(false);
  });

  it("comes back with the settings on an empty phone, and adds no day", async () => {
    const storage = createVolatileWebAppStorage();

    expect(await restore(storage, backupWithStart(ago(40)))).toMatchObject({
      profileRestored: true,
      dayLogsAdded: 0,
      cycleStartsLeftOut: 0,
    });
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(ago(40));
  });
});

describe("what a restore leaves out", () => {
  const pregnancy = {
    id: "a",
    status: "active",
    eddBasis: "ultrasound",
    schedulePreset: "who2016",
  };

  it("names a pregnancy left out beside a current one", async () => {
    const storage = createVolatileWebAppStorage();
    const first = parse({
      pregnancies: [{ ...pregnancy, startedAt: "2026-11-01", edd: "2027-06-01" }],
    });
    await restore(storage, first);
    const other = parse({
      pregnancies: [{ ...pregnancy, startedAt: "2026-12-01", edd: "2027-06-20" }],
    });

    const outcome = await restore(storage, other);
    const preview = buildSettingsImportPreviewViewData(other, outcome, view.import, "en");
    const line = view.import.previewRecordsLeftOutTemplate.replace("%d", "1");
    expect(preview.detailLines).toContain(line);
    expect(preview.nothingNewLine).toBe(view.import.previewNothingToAdd);
    expect(buildSettingsImportResultMessage(outcome, view.import)).toContain(line);

    // The same file again is on the device in full.
    const again = await restore(storage, first);
    expect(again).toMatchObject({ pregnanciesSkipped: 1, recordsLeftOut: 0 });
    expect(
      buildSettingsImportPreviewViewData(first, again, view.import, "en").nothingNewLine,
    ).toBe(view.import.previewNothingNew);
  });

  it("counts records of every kind that cannot be read, and a second active postpartum", async () => {
    const storage = createVolatileWebAppStorage();
    const file = parse({
      pregnancies: [{}],
      kickSessions: [{}],
      contractionSessions: [{}],
      postpartumRecords: [
        {},
        { id: "p", status: "active", startedAt: "2026-10-01", deliveryType: "vaginal" },
        { id: "q", status: "active", startedAt: "2026-10-02", deliveryType: "vaginal" },
      ],
      screeningResponses: [{}],
    });

    expect(await restore(storage, file)).toMatchObject({
      postpartumRecordsAdded: 1,
      recordsLeftOut: 5,
      screeningResponsesUnreadable: 1,
    });
  });

  it("keeps a hidden custom symptom hidden", async () => {
    const storage = createVolatileWebAppStorage();
    const symptom = { slug: "x", icon: "A", color: "#aabbcc", isDefault: false, sortOrder: 99 };
    await restore(
      storage,
      parse({
        symptoms: [
          { ...symptom, id: "custom_1", label: "Hidden one", isArchived: true },
          { ...symptom, id: "custom_2", label: "Shown one", isArchived: "yes" },
        ],
        dayLogs: [day(ago(3), { mood: 3, symptomIDs: ["custom_1", "custom_2"] })],
      }),
    );

    const restored = await storage.listSymptomRecords();
    expect(restored.find(({ label }) => label === "Hidden one")?.isArchived).toBe(true);
    expect(restored.find(({ label }) => label === "Shown one")?.isArchived).toBe(false);
  });

  it.each([
    [{ app: "ovumcy", formatVersion: 5 }, "newer_version"],
    [{ app: "ovumcy", formatVersion: 4.5 }, "unrecognized_format"],
    [{ app: "ovumcy", formatVersion: "5" }, "unrecognized_format"],
    [{ app: "ovumcy", formatVersion: 0 }, "unrecognized_format"],
    [{ app: "other", formatVersion: 5 }, "unrecognized_format"],
  ])("reads %j as %s", (file, errorCode) => {
    expect(parseImportEnvelope(JSON.stringify(file))).toEqual({ ok: false, errorCode });
  });
});

describe("the export range on a reload", () => {
  it("keeps a chosen range, and lets an end left at today follow the day", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeDayLogRecord(day("2026-03-01", { mood: 3 }));
    const first = new Date(2026, 2, 17, 12);
    const later = new Date(2026, 2, 19, 12);
    const { state } = await reloadLocalExportState(storage, first);
    expect(state.values).toMatchObject({ preset: "all", toDate: "2026-03-17" });

    const shown = (fromDate: string, toDate: string) => ({
      ...state,
      values: { preset: "custom" as const, fromDate, toDate },
    });
    const past = await reloadLocalExportState(storage, later, shown("2026-03-02", "2026-03-05"));
    expect(past.state.values).toMatchObject({ fromDate: "2026-03-02", toDate: "2026-03-05" });
    const open = await reloadLocalExportState(storage, later, shown("2026-03-02", "2026-03-17"));
    expect(open.state.values).toMatchObject({ fromDate: "2026-03-02", toDate: "2026-03-19" });
    const emptied = await reloadLocalExportState(
      createVolatileWebAppStorage(),
      later,
      shown("2026-03-02", "2026-03-17"),
    );
    expect(emptied.state.values).toMatchObject({ fromDate: "2026-03-02", toDate: "2026-03-17" });
    const preset = await reloadLocalExportState(storage, later, state);
    expect(preset.state.values).toMatchObject({ preset: "all", toDate: "2026-03-19" });
  });
});

describe("the PDF report over a long range", () => {
  it("says how many cycles and tests of the range it lists", async () => {
    const now = new Date(2026, 11, 27);
    const start = (index: number) => addDays(new Date(2026, 0, 1), index * 28);
    const dayLogs = Array.from({ length: 10 }, (_, index) => [
      day(formatLocalDate(start(index)), { isPeriod: true, cycleStart: true }),
      ...[1, 2, 3].map((offset) =>
        day(formatLocalDate(addDays(start(index), offset)), { pregnancyTest: "negative" }),
      ),
    ]).flat();

    const input = {
      now,
      dayLogs,
      cycleHistoryLogs: dayLogs,
      profile: { ...createDefaultProfileRecord(), languageOverride: "en" as const },
      symptomRecords: [],
    };
    const report = buildExportPDFReport(input);

    expect(report.cycles).toHaveLength(6);
    expect(report.completedCyclesInRange).toBe(9);
    expect(report.pregnancyTests).toHaveLength(24);
    expect(report.pregnancyTestsInRange).toBe(30);
    expect(view.export.pdfScopeHint).toContain("last 6 completed cycles");
    expect(view.export.pdfScopeHint).toContain("last 24 pregnancy tests");

    const copy = getExportPDFCopy("en");
    const cyclesNote = jest.spyOn(copy, "summaryCyclesLimitNote");
    const testsNote = jest.spyOn(copy, "pregnancyTestsLimitNote");
    await buildExportPDFContent(input, loadFonts);
    expect(cyclesNote).toHaveBeenCalledWith(6, 9);
    expect(testsNote).toHaveBeenCalledWith(24, 30);
    cyclesNote.mockClear();
    testsNote.mockClear();
    await buildExportPDFContent({ ...input, dayLogs: dayLogs.slice(-16) }, loadFonts);
    expect(cyclesNote).not.toHaveBeenCalled();
    expect(testsNote).not.toHaveBeenCalled();
  });
});
