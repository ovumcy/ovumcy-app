import { createEmptyDayLogRecord, type DayLogRecord } from "../../../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../../../models/profile";
import { createPostpartumRecord } from "../../../models/postpartum";
import { createLocalAppStorageMock } from "../../../test/create-local-app-storage-mock";
import { buildManualCycleStartViewData } from "../../../services/manual-cycle-start-service";
import { runManualCycleStartAction } from "./run-manual-cycle-start-action";

type StoredDay = { profile: ProfileRecord; record: DayLogRecord; records: DayLogRecord[] };

// Runs the action on the day of `record` with the profile and the rows stored
// as given.
function runOnStoredDay({
  profile,
  record,
  records,
  ...options
}: Omit<Parameters<typeof runManualCycleStartAction>[0], "date"> & StoredDay) {
  jest.mocked(options.storage.readProfileRecord).mockResolvedValue(profile);
  jest
    .mocked(options.storage.listDayLogRecordsInRange)
    .mockResolvedValue([...records.filter(({ date }) => date !== record.date), record]);
  return runManualCycleStartAction({ ...options, date: record.date });
}

describe("run-manual-cycle-start-action", () => {
  it("confirms prompts and applies the shared manual cycle start flow", async () => {
    const storage = createLocalAppStorageMock();
    const profile = {
      ...createDefaultProfileRecord(),
      autoPeriodFill: false,
      lastPeriodStart: "2026-03-10",
    };
    const records = [
      {
        ...createEmptyDayLogRecord("2026-03-10"),
        cycleStart: true,
        isPeriod: true,
      },
    ];
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-20"),
      isPeriod: true,
    };
    const manualCycleStart = buildManualCycleStartViewData(
      profile,
      records,
      draftRecord,
      new Date(2026, 2, 26),
      "en",
    );

    expect(manualCycleStart?.prompts).toHaveLength(1);

    const confirmPrompt = jest.fn().mockResolvedValue(true);
    const result = await runOnStoredDay({
      cancelLabel: "Cancel",
      confirmPrompt,
      locale: "en",
      manualCycleStart: manualCycleStart!,
      now: new Date(2026, 2, 26),
      profile,
      record: draftRecord,
      records,
      storage,
    });

    expect(confirmPrompt).toHaveBeenCalledTimes(1);
    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
      }),
    );
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-20",
        cycleStart: true,
        isPeriod: true,
        isUncertain: true,
      }),
    );
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        // An uncertain mark is not mirrored into the stored start.
        lastPeriodStart: "2026-03-10",
      }),
    );
  });

  it("stops the action when the owner cancels a confirmation prompt", async () => {
    const storage = createLocalAppStorageMock();
    const profile = {
      ...createDefaultProfileRecord(),
      autoPeriodFill: false,
      lastPeriodStart: "2026-03-10",
    };
    const records = [
      {
        ...createEmptyDayLogRecord("2026-03-10"),
        cycleStart: true,
        isPeriod: true,
      },
    ];
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-20"),
      isPeriod: true,
    };
    const manualCycleStart = buildManualCycleStartViewData(
      profile,
      records,
      draftRecord,
      new Date(2026, 2, 26),
      "en",
    );

    const result = await runOnStoredDay({
      cancelLabel: "Cancel",
      confirmPrompt: jest.fn().mockResolvedValue(false),
      locale: "en",
      manualCycleStart: manualCycleStart!,
      now: new Date(2026, 2, 26),
      profile,
      record: draftRecord,
      records,
      storage,
    });

    expect(result).toBeNull();
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("replaces a competing cycle start within the same period cluster when the owner confirms", async () => {
    const storage = createLocalAppStorageMock();
    const profile = {
      ...createDefaultProfileRecord(),
      autoPeriodFill: false,
      lastPeriodStart: "2026-02-01",
    };
    const existingCycleStart = {
      ...createEmptyDayLogRecord("2026-03-10"),
      cycleStart: true,
      isPeriod: true,
    };
    const adjacentPeriodDay = {
      ...createEmptyDayLogRecord("2026-03-11"),
      cycleStart: false,
      isPeriod: true,
    };
    const records = [existingCycleStart, adjacentPeriodDay];
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-11"),
      isPeriod: true,
    };
    const manualCycleStart = buildManualCycleStartViewData(
      profile,
      records,
      draftRecord,
      new Date(2026, 2, 26),
      "en",
    );

    // Two prompts stack here: the target day is adjacent to an existing
    // cycle-start day (replace_existing) and the gap to the resolved
    // previous anchor is short (short_gap).
    expect(manualCycleStart?.prompts.map((prompt) => prompt.kind)).toEqual([
      "replace_existing",
      "short_gap",
    ]);

    const confirmPrompt = jest.fn().mockResolvedValue(true);
    const result = await runOnStoredDay({
      cancelLabel: "Cancel",
      confirmPrompt,
      locale: "en",
      manualCycleStart: manualCycleStart!,
      now: new Date(2026, 2, 26),
      profile,
      record: draftRecord,
      records,
      storage,
    });

    expect(confirmPrompt).toHaveBeenCalledTimes(2);
    expect(result).toEqual(expect.objectContaining({ ok: true }));
    // The old cycle-start day within the cluster is demoted...
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-10",
        cycleStart: false,
      }),
    );
    // ...and the newly targeted day becomes the cycle start instead.
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-11",
        cycleStart: true,
        isPeriod: true,
      }),
    );
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      // The short-gap confirmation makes the mark uncertain, so it is not
      // mirrored; the stored start lies outside the marked cluster and stays.
      expect.objectContaining({ lastPeriodStart: "2026-02-01" }),
    );
  });
});

describe("run-manual-cycle-start-action when the days change under the question", () => {
  const start = (date: DayLogRecord["date"]): DayLogRecord => ({
    ...createEmptyDayLogRecord(date),
    cycleStart: true,
    isPeriod: true,
  });
  const target = { ...createEmptyDayLogRecord("2026-03-11"), isPeriod: true };
  const now = new Date(2026, 2, 26);

  async function answerWhileAStartIsAdded(answers: boolean[]) {
    const storage = createLocalAppStorageMock();
    const profile = {
      ...createDefaultProfileRecord(),
      autoPeriodFill: false,
      lastPeriodStart: null,
    };
    jest.mocked(storage.readProfileRecord).mockResolvedValue(profile);
    const stored = [target, start("2026-03-12")];
    jest
      .mocked(storage.listDayLogRecordsInRange)
      .mockImplementation(async () => [...stored]);
    const questions: string[] = [];
    const confirmPrompt = jest.fn(async (message: string) => {
      questions.push(message);
      if (questions.length === 1) {
        stored.push(start("2026-03-13"));
      }
      return answers.shift() ?? false;
    });
    const result = await runManualCycleStartAction({
      cancelLabel: "Cancel",
      confirmPrompt,
      date: target.date,
      locale: "en",
      manualCycleStart: buildManualCycleStartViewData(profile, stored, target, now, "en")!,
      now,
      storage,
    });
    return { questions, result, storage };
  }

  it("asks again about the starts stored by then and replaces those", async () => {
    const { questions, result, storage } = await answerWhileAStartIsAdded([true, true]);

    expect(questions).toEqual([
      "You already marked a cycle start on Mar 12, 2026. Replace it with Mar 11, 2026?",
      "You already marked more than one cycle start: Mar 12, 2026; Mar 13, 2026. Replace them all with Mar 11, 2026?",
    ]);
    expect(result).toEqual(expect.objectContaining({ ok: true }));
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-03-13", cycleStart: false }),
    );
  });

  it("writes nothing when the second question is declined", async () => {
    const { questions, result, storage } = await answerWhileAStartIsAdded([true, false]);

    expect(questions).toHaveLength(2);
    expect(result).toBeNull();
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
  });
});

describe("run-manual-cycle-start-action after a pregnancy ends", () => {
  it("rebuilds the prompts with the stored birth date and marks the start uncertain", async () => {
    const storage = createLocalAppStorageMock({
      listPostpartumRecords: jest
        .fn()
        .mockResolvedValue([createPostpartumRecord({ startedAt: "2026-06-01" })]),
    });
    const profile = {
      ...createDefaultProfileRecord(),
      autoPeriodFill: false,
      lastPeriodStart: "2025-09-01",
    };
    const records = [
      { ...createEmptyDayLogRecord("2025-09-01"), cycleStart: true, isPeriod: true },
    ];
    const draftRecord = { ...createEmptyDayLogRecord("2026-06-11"), isPeriod: true };
    const now = new Date(2026, 5, 20);
    // The screen's view data carries no pregnancy end dates, so no prompt.
    const manualCycleStart = buildManualCycleStartViewData(profile, records, draftRecord, now, "en");
    expect(manualCycleStart?.prompts).toEqual([]);

    const confirmPrompt = jest.fn().mockResolvedValue(true);
    const result = await runOnStoredDay({
      cancelLabel: "Cancel",
      confirmPrompt,
      locale: "en",
      manualCycleStart: manualCycleStart!,
      now,
      profile,
      record: draftRecord,
      records,
      storage,
    });

    expect(confirmPrompt).toHaveBeenCalledWith(
      expect.stringContaining("Days since the pregnancy ended: 10."),
      "Mark anyway",
      "Cancel",
    );
    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
        record: expect.objectContaining({ isUncertain: true }),
      }),
    );
  });

  it("falls back to the screen's prompts when the day is outside the markable range", async () => {
    const storage = createLocalAppStorageMock();
    const profile = { ...createDefaultProfileRecord(), lastPeriodStart: "2026-06-01" };
    const draftRecord = { ...createEmptyDayLogRecord("2026-06-25"), isPeriod: true };
    const confirmPrompt = jest.fn().mockResolvedValue(true);

    const result = await runOnStoredDay({
      cancelLabel: "Cancel",
      confirmPrompt,
      locale: "en",
      manualCycleStart: {
        buttonLabel: "Mark",
        isActive: false,
        isBlocked: false,
        notices: {},
        prompts: [
          { acceptLabel: "Continue", kind: "replace_existing", message: "Replace?", replaces: [] },
        ],
      },
      now: new Date(2026, 5, 20),
      profile,
      record: draftRecord,
      records: [],
      storage,
    });

    expect(confirmPrompt).toHaveBeenCalledWith("Replace?", "Continue", "Cancel");
    expect(result).toEqual(expect.objectContaining({ ok: false }));
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
  });
});
