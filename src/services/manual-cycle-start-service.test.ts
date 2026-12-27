import { getDashboardCopy } from "../i18n/dashboard-copy";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createPostpartumRecord } from "../models/postpartum";
import { createPregnancyRecord } from "../models/pregnancy";
import type { ProfileRecord } from "../models/profile";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { completedCycleHistory } from "./__fixtures__/completed-cycles";
import { collectCycleStartDates } from "./cycle-history-service";
import {
  applyManualCycleStart,
  buildManualCycleStartViewData,
  loadManualCycleStartPregnancyContext,
} from "./manual-cycle-start-service";

function createProfileRecord(
  overrides?: Partial<ProfileRecord>,
): ProfileRecord {
  return {
    lastPeriodStart: "2026-03-01",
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
    ...overrides,
  };
}

// Marks the day of `record` with the profile and the rows stored as given.
function applyToStoredDay(
  storage: ReturnType<typeof createLocalAppStorageMock>,
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  record: DayLogRecord,
  now: Date,
  locale: string,
  options: Parameters<typeof applyManualCycleStart>[4],
) {
  jest.mocked(storage.readProfileRecord).mockResolvedValue(profile);
  jest
    .mocked(storage.listDayLogRecordsInRange)
    .mockResolvedValue([...records.filter(({ date }) => date !== record.date), record]);
  return applyManualCycleStart(storage, record.date, now, locale, options);
}

describe("manual-cycle-start-service", () => {
  it("builds conflict and short-gap prompts from the canonical web policy", () => {
    const profile = createProfileRecord();
    const records = [
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        isPeriod: true,
        cycleStart: true,
      },
      {
        ...createEmptyDayLogRecord("2026-03-10"),
        isPeriod: true,
        cycleStart: true,
      },
    ];
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-09"),
      isPeriod: true,
      notes: "keep me",
    };

    const viewData = buildManualCycleStartViewData(
      profile,
      records,
      draftRecord,
      new Date(2026, 2, 17),
    );

    expect(viewData).not.toBeNull();
    expect(viewData?.prompts).toHaveLength(2);
    expect(viewData?.prompts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "replace_existing",
          acceptLabel: "Replace",
          message: expect.stringContaining("Mar 10, 2026"),
        }),
        expect.objectContaining({
          kind: "short_gap",
          acceptLabel: "Mark anyway",
          message: expect.stringContaining("8"),
        }),
      ]),
    );
  });

  it("marks a new cycle start, keeps an uncertain start nobody was asked about, and leaves the stored start for an uncertain mark", async () => {
    const profile = createProfileRecord();
    const records = [
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        isPeriod: true,
        cycleStart: true,
      },
      {
        ...createEmptyDayLogRecord("2026-03-09"),
        isPeriod: true,
        notes: "keep me",
      },
      {
        ...createEmptyDayLogRecord("2026-03-10"),
        isPeriod: true,
        cycleStart: true,
        isUncertain: true,
      },
    ];
    const storage = createLocalAppStorageMock();
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-09"),
      isPeriod: true,
      notes: "keep me",
    };

    const result = await applyToStoredDay(
      storage,
      profile,
      records,
      draftRecord,
      new Date(2026, 2, 17),
      "en",
      {
        markUncertain: true,
        replaces: [],
      },
    );

    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
        record: expect.objectContaining({
          date: "2026-03-09",
          isPeriod: true,
          cycleStart: true,
          isUncertain: true,
          notes: "keep me",
        }),
      }),
    );
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-09",
        cycleStart: true,
        isUncertain: true,
      }),
    );
    expect(storage.writeDayLogRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-03-10" }),
    );
    // An uncertain mark is not mirrored: the stored start outside the
    // marked cluster stays where it was.
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        lastPeriodStart: "2026-03-01",
      }),
    );
  });

  it.each([
    // Inside the marked cluster the stored start is repointed to the boundary
    // the rows still give: no confirmed mark is left there, so the cluster
    // opens on its first of two consecutive period days.
    ["inside the marked cluster", "2026-03-10", "2026-03-09"],
    ["after the marked cluster", "2026-03-15", "2026-03-15"],
    ["absent", null, null],
  ])(
    "resolves a stored start %s under an uncertain mark",
    async (_label, storedStart, expected) => {
      const profile = createProfileRecord({ lastPeriodStart: storedStart });
      const records = [
        { ...createEmptyDayLogRecord("2026-03-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-03-09"), isPeriod: true },
        { ...createEmptyDayLogRecord("2026-03-10"), isPeriod: true, cycleStart: true },
      ];
      const storage = createLocalAppStorageMock();

      const result = await applyToStoredDay(
        storage,
        profile,
        records,
        { ...createEmptyDayLogRecord("2026-03-09"), isPeriod: true },
        new Date(2026, 2, 17),
        "en",
        {
          markUncertain: true,
          replaces: [{ date: "2026-03-10", isUncertain: false }],
        },
      );

      expect(result).toEqual(expect.objectContaining({ ok: true }));
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ lastPeriodStart: expected }),
      );
    },
  );

  it("auto-fills the rest of the period window after a confirmed cycle start", async () => {
    const profile = createProfileRecord({
      autoPeriodFill: true,
      lastPeriodStart: null,
      periodLength: 4,
    });
    const storage = createLocalAppStorageMock();
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-09"),
      isPeriod: true,
      notes: "keep me",
    };

    await applyToStoredDay(
      storage,
      profile,
      [],
      draftRecord,
      new Date(2026, 2, 17),
      "en",
      {
        markUncertain: false,
        replaces: [],
      },
    );

    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-10",
        cycleStart: false,
        isPeriod: true,
      }),
    );
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-11",
        cycleStart: false,
        isPeriod: true,
      }),
    );
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-12",
        cycleStart: false,
        isPeriod: true,
      }),
    );
  });

  it("does not auto-fill period days after today", async () => {
    const profile = createProfileRecord({
      autoPeriodFill: true,
      lastPeriodStart: null,
      periodLength: 5,
    });
    const storage = createLocalAppStorageMock();
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-05-31"),
      isPeriod: true,
    };

    await applyToStoredDay(
      storage,
      profile,
      [],
      draftRecord,
      new Date(2026, 4, 31),
      "en",
      {
        markUncertain: false,
        replaces: [],
      },
    );

    const writtenDates = (storage.writeDayLogRecord as jest.Mock).mock.calls.map(
      ([written]) => written.date,
    );
    expect(writtenDates).toEqual(["2026-05-31"]);
  });

  it("localizes the manual cycle start button label with the active locale", () => {
    const profile = createProfileRecord();
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-17"),
      isPeriod: true,
    };

    const viewData = buildManualCycleStartViewData(
      profile,
      [],
      draftRecord,
      new Date(2026, 2, 17),
      "de",
    );

    expect(viewData?.buttonLabel).toBe("Neuen Zyklusbeginn markieren");
  });

  it("names yesterday in the button label only when asked and only for yesterday", () => {
    const profile = createProfileRecord();
    const now = new Date(2026, 2, 17);
    const label = (date: string, namesYesterday?: boolean, locale = "en") =>
      buildManualCycleStartViewData(
        profile,
        [],
        { ...createEmptyDayLogRecord(date), isPeriod: true },
        now,
        locale,
        namesYesterday === undefined ? {} : { namesYesterday },
      )?.buttonLabel;

    expect(label("2026-03-16", true)).toBe("Mark yesterday as a new cycle start");
    expect(label("2026-03-16", true, "ru")).toBe(
      "Отметить вчера как начало нового цикла",
    );
    expect(label("2026-03-17", true)).toBe("Mark new cycle start");
    expect(label("2026-03-15", true)).toBe("Mark new cycle start");
    expect(label("2026-03-16")).toBe("Mark new cycle start");
  });

  it("rejects future dates for manual cycle starts", async () => {
    const storage = createLocalAppStorageMock();
    const profile = createProfileRecord();
    const draftRecord = createEmptyDayLogRecord("2026-03-25");

    const result = await applyToStoredDay(
      storage,
      profile,
      [],
      draftRecord,
      new Date(2026, 2, 17),
      "en",
      {
        markUncertain: false,
        replaces: [],
      },
    );

    expect(result).toEqual({
      ok: false,
      errorMessage: "A new cycle start can be marked only for today or past days.",
    });
  });

  it("returns null view data for a date outside the allowed manual-cycle-start window", () => {
    const profile = createProfileRecord();
    // MANUAL_CYCLE_START_FUTURE_DAYS is 2, so 3 days ahead is disallowed.
    const draftRecord = createEmptyDayLogRecord("2026-03-20");

    const viewData = buildManualCycleStartViewData(
      profile,
      [],
      draftRecord,
      new Date(2026, 2, 17),
    );

    expect(viewData).toBeNull();
  });

  it("rejects an unparseable manual-cycle-start date", () => {
    const profile = createProfileRecord();
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-17"),
      date: "not-a-date" as never,
    };

    const viewData = buildManualCycleStartViewData(
      profile,
      [],
      draftRecord,
      new Date(2026, 2, 17),
    );

    expect(viewData).toBeNull();
  });

  it("blocks a conflicting cycle start until the caller explicitly confirms replacement", async () => {
    const profile = createProfileRecord();
    const storage = createLocalAppStorageMock();
    const records = [
      {
        ...createEmptyDayLogRecord("2026-03-10"),
        isPeriod: true,
        cycleStart: true,
      },
    ];
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-09"),
      isPeriod: true,
    };

    const result = await applyToStoredDay(
      storage,
      profile,
      records,
      draftRecord,
      new Date(2026, 2, 17),
      "en",
      { markUncertain: false, replaces: [] },
    );

    expect(result).toEqual({
      ok: false,
      errorMessage: "Confirm replacing the already marked cycle start.",
      needsAnswer: true,
    });
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
  });

  // A period with two marks beside the day being marked, one of them uncertain.
  const twoStarts: DayLogRecord[] = [
    { ...createEmptyDayLogRecord("2026-03-11"), isPeriod: true, cycleStart: true, isUncertain: true },
    { ...createEmptyDayLogRecord("2026-03-09"), isPeriod: true, cycleStart: true },
    { ...createEmptyDayLogRecord("2026-03-10"), isPeriod: true },
  ];
  const twoStartsAnswer = [
    { date: "2026-03-09", isUncertain: false },
    { date: "2026-03-11", isUncertain: true },
  ] as const;

  it("names every start the mark replaces, in date order", () => {
    const viewData = buildManualCycleStartViewData(
      createProfileRecord({ lastPeriodStart: null }),
      twoStarts,
      twoStarts[2]!,
      new Date(2026, 2, 17),
    );

    expect(viewData?.prompts[0]).toEqual({
      acceptLabel: "Replace",
      kind: "replace_existing",
      message:
        "You already marked more than one cycle start: Mar 9, 2026; Mar 11, 2026 (uncertain). Replace them all with Mar 10, 2026?",
      replaces: twoStartsAnswer,
    });
  });

  it.each([
    ["one start fewer", [twoStartsAnswer[0]]],
    ["another start", [twoStartsAnswer[0], { date: "2026-03-12" as const, isUncertain: true }]],
    ["a start that was certain then", [twoStartsAnswer[0], { ...twoStartsAnswer[1], isUncertain: false }]],
  ])("writes nothing when the answer named %s", async (_label, replaces) => {
    const storage = createLocalAppStorageMock();

    const result = await applyToStoredDay(
      storage,
      createProfileRecord({ lastPeriodStart: null }),
      twoStarts,
      twoStarts[2]!,
      new Date(2026, 2, 17),
      "en",
      { markUncertain: true, replaces },
    );

    expect(result).toEqual(expect.objectContaining({ ok: false, needsAnswer: true }));
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
  });

  it("releases exactly the starts the answer named", async () => {
    const storage = createLocalAppStorageMock();
    const earlier = {
      ...createEmptyDayLogRecord("2026-02-09"),
      isPeriod: true,
      cycleStart: true,
    };

    const result = await applyToStoredDay(
      storage,
      createProfileRecord({ autoPeriodFill: false }),
      [earlier, ...twoStarts],
      twoStarts[2]!,
      new Date(2026, 2, 17),
      "en",
      { markUncertain: true, replaces: twoStartsAnswer },
    );

    expect(result.ok).toBe(true);
    expect(
      jest
        .mocked(storage.writeDayLogRecord)
        .mock.calls.map(([{ date, cycleStart }]) => [date, cycleStart])
        .sort(),
    ).toEqual([
      ["2026-03-09", false],
      ["2026-03-10", true],
      ["2026-03-11", false],
    ]);
  });

  it("blocks a short-gap cycle start until the caller explicitly confirms the warning", async () => {
    const profile = createProfileRecord();
    const storage = createLocalAppStorageMock();
    const records = [
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        isPeriod: true,
        cycleStart: true,
      },
    ];
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-09"),
      isPeriod: true,
    };

    const result = await applyToStoredDay(
      storage,
      profile,
      records,
      draftRecord,
      new Date(2026, 2, 17),
      "en",
      { markUncertain: false, replaces: [] },
    );

    expect(result).toEqual({
      ok: false,
      errorMessage: "Confirm marking a cycle start with a short gap.",
      needsAnswer: true,
    });
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
  });

  it("reports a failure message when the storage write throws mid-commit", async () => {
    const profile = createProfileRecord({ lastPeriodStart: null });
    const storage = createLocalAppStorageMock();
    (storage.writeDayLogRecord as jest.Mock).mockRejectedValueOnce(
      new Error("simulated write failure"),
    );
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-09"),
      isPeriod: true,
    };

    const result = await applyToStoredDay(
      storage,
      profile,
      [],
      draftRecord,
      new Date(2026, 2, 17),
      "en",
      { markUncertain: false, replaces: [] },
    );

    expect(result).toEqual({
      ok: false,
      errorMessage: "Unable to mark a new cycle start. Please try again.",
    });
  });

  it("does not suggest a manual cycle start when there is no prior cycle-start anchor", () => {
    const profile = createProfileRecord({ lastPeriodStart: null });
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-03-17"),
      isPeriod: true,
    };

    const viewData = buildManualCycleStartViewData(
      profile,
      [],
      draftRecord,
      new Date(2026, 2, 17),
    );

    expect(viewData?.notices.suggestion).toBeUndefined();
  });
});

describe("a stored start with no day of its own under a confirmed mark", () => {
  const period = (date: string, cycleStart = false) => ({
    ...createEmptyDayLogRecord(date),
    isPeriod: true,
    cycleStart,
  });

  it.each([
    ["later than the marked period", "2026-12-10", [], "2026-11-10", ["2026-11-10", "2026-12-10"]],
    ["earlier than the marked period", "2026-11-10", [], "2026-12-10", ["2026-11-10", "2026-12-10"]],
    [
      "on a single ticked day",
      "2026-11-10",
      [period("2026-11-10")],
      "2026-12-10",
      ["2026-11-10", "2026-12-10"],
    ],
    [
      "later, and the mark joins a period that is already open",
      "2026-12-10",
      [period("2026-11-01", true), period("2026-11-06"), period("2026-11-11")],
      "2026-11-16",
      ["2026-11-01", "2026-12-10"],
    ],
    ["two days after the mark, in its period", "2026-12-12", [], "2026-12-10", ["2026-12-10"]],
  ])("reads the starts right when it is %s", async (_label, stored, rows, marked, starts) => {
    const storage = createVolatileWebAppStorage();
    const now = new Date(2026, 11, 27);
    await storage.updateProfileRecord((profile) => ({ ...profile, lastPeriodStart: stored }));
    for (const row of rows) {
      await storage.writeDayLogRecord(row);
    }

    const result = await applyManualCycleStart(storage, marked, now, "en", {
      markUncertain: false,
      replaces: [],
    });

    expect(result).toMatchObject({ ok: true });
    expect(
      collectCycleStartDates(
        await storage.readProfileRecord(),
        await storage.listDayLogRecordsInRange("2026-01-01", "2026-12-31"),
        "2026-12-27",
      ),
    ).toEqual(starts);
  });

  it("keeps the earlier stored start under a mark dated tomorrow", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.updateProfileRecord((profile) => ({
      ...profile,
      lastPeriodStart: "2026-11-10",
    }));

    const result = await applyManualCycleStart(
      storage,
      "2026-12-28",
      new Date(2026, 11, 27),
      "en",
      { markUncertain: false, replaces: [] },
    );

    expect(result).toMatchObject({ ok: true });
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-11-10");
  });

  it("does not let a mark dated tomorrow replace the stored start", async () => {
    const storage = createVolatileWebAppStorage();
    const now = new Date(2026, 11, 27);
    await storage.updateProfileRecord((profile) => ({
      ...profile,
      lastPeriodStart: "2026-12-27",
    }));
    await storage.writeDayLogRecord(period("2026-12-27", true));

    const view = buildManualCycleStartViewData(
      await storage.readProfileRecord(),
      [period("2026-12-27", true)],
      createEmptyDayLogRecord("2026-12-28"),
      now,
    );
    const result = await applyManualCycleStart(storage, "2026-12-28", now, "en", {
      markUncertain: true,
      replaces: [{ date: "2026-12-27", isUncertain: false }],
    });

    expect(view).toMatchObject({ isBlocked: true, prompts: [] });
    expect(result).toEqual({ ok: false, errorMessage: view?.notices.future });
    expect((await storage.readDayLogRecord("2026-12-27")).cycleStart).toBe(true);
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-12-27");
  });

  it("does not keep a later stored start that its own spotting day withdraws", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.updateProfileRecord((profile) => ({
      ...profile,
      lastPeriodStart: "2026-12-10",
    }));
    await storage.writeDayLogRecord({ ...period("2026-12-10"), flow: "spotting" });

    await applyManualCycleStart(storage, "2026-11-10", new Date(2026, 11, 27), "en", {
      markUncertain: false,
      replaces: [],
    });

    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-11-10");
  });

  it("moves the stored start to a newer mark when its own days still open its cycle", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.updateProfileRecord((profile) => ({
      ...profile,
      lastPeriodStart: "2026-11-10",
    }));
    await storage.writeDayLogRecord(period("2026-11-10", true));

    await applyManualCycleStart(storage, "2026-12-10", new Date(2026, 11, 27), "en", {
      markUncertain: false,
      replaces: [],
    });

    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-12-10");
  });
});

describe("manual cycle start on a spotting day", () => {
  const now = new Date(2026, 2, 17);
  const spottingFlow = {
    ...createEmptyDayLogRecord("2026-03-16"),
    isPeriod: true,
    flow: "spotting" as const,
  };
  const spottingSymptom = {
    ...createEmptyDayLogRecord("2026-03-16"),
    symptomIDs: ["spotting"],
  };

  it.each([
    ["spotting flow", spottingFlow],
    ["spotting symptom with no flow", spottingSymptom],
  ])("shows the action blocked with the reason for a %s", (_label, record) => {
    const viewData = buildManualCycleStartViewData(
      createProfileRecord(),
      [],
      record,
      now,
    );

    expect(viewData).toEqual({
      buttonLabel: "Mark new cycle start",
      isActive: false,
      isBlocked: true,
      prompts: [],
      notices: {
        spotting: getDashboardCopy("en").spottingCycleStartNotice,
      },
    });
  });

  it("localizes the spotting notice", () => {
    const viewData = buildManualCycleStartViewData(
      createProfileRecord(),
      [],
      spottingFlow,
      now,
      "ru",
    );

    expect(viewData?.notices.spotting).toBe(
      getDashboardCopy("ru").spottingCycleStartNotice,
    );
    expect(viewData?.notices.spotting).not.toBe(
      getDashboardCopy("en").spottingCycleStartNotice,
    );
  });

  it("refuses the mark and leaves the stored start and competing marks untouched", async () => {
    const storage = createLocalAppStorageMock();
    const records = [
      {
        ...createEmptyDayLogRecord("2026-03-15"),
        isPeriod: true,
        cycleStart: true,
      },
      spottingFlow,
    ];

    const result = await applyToStoredDay(
      storage,
      createProfileRecord({ lastPeriodStart: "2026-03-15" }),
      records,
      spottingFlow,
      now,
      "en",
      { markUncertain: true, replaces: [] },
    );

    expect(result).toEqual({
      ok: false,
      errorMessage: getDashboardCopy("en").spottingCycleStartNotice,
    });
    expect(storage.commitDayLogChanges).not.toHaveBeenCalled();
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
  });

  it.each([
    ["spotting", { flow: "spotting" as const }],
    ["uncertain", { isUncertain: true }],
  ])("asks no replace prompt for a %s mark that opens no cycle", (_label, overrides) => {
    const records = [
      {
        ...createEmptyDayLogRecord("2026-03-15"),
        isPeriod: true,
        cycleStart: true,
        ...overrides,
      },
    ];

    const viewData = buildManualCycleStartViewData(
      createProfileRecord({ lastPeriodStart: null }),
      records,
      { ...createEmptyDayLogRecord("2026-03-16"), isPeriod: true },
      now,
    );

    expect(viewData?.prompts.map((prompt) => prompt.kind)).not.toContain(
      "replace_existing",
    );
  });

  it("keeps the action open once the flow is light", () => {
    const viewData = buildManualCycleStartViewData(
      createProfileRecord(),
      [],
      { ...spottingFlow, flow: "light" },
      now,
    );

    expect(viewData?.isBlocked).toBe(false);
    expect(viewData?.notices.spotting).toBeUndefined();
  });
});

describe("early-bleeding notice structure (medical safety)", () => {
  // The notice fires when a marked early bleed falls 6-12 days after the
  // ESTIMATED ovulation (previous start + [cycleLength - luteal]). That estimate
  // inherits the prediction's error, so the surface must NOT imply a precise
  // implantation window — it stays a hedged "may not be a new cycle" nudge.
  function earlyBleedViewData(
    targetDate: string,
    now: Date,
    options: {
      predictionsSuppressed?: boolean;
      unpredictableCycle?: boolean;
      completedCycles?: number;
    } = {},
  ) {
    const profile = createProfileRecord({
      lastPeriodStart: "2026-03-01",
      unpredictableCycle: options.unpredictableCycle === true,
    });
    const records = [
      ...completedCycleHistory({
        currentStart: "2026-03-01",
        completed: options.completedCycles ?? 3,
      }),
      {
        ...createEmptyDayLogRecord("2026-03-01"),
        isPeriod: true,
        cycleStart: true,
      },
    ];
    const draftRecord = {
      ...createEmptyDayLogRecord(targetDate),
      isPeriod: true,
    };
    return buildManualCycleStartViewData(profile, records, draftRecord, now, "en", {
      predictionsSuppressed: options.predictionsSuppressed === true,
    });
  }

  it("withholds the notice under either prediction suppression signal", () => {
    const viewData = earlyBleedViewData("2026-03-23", new Date(2026, 2, 23), {
      predictionsSuppressed: true,
    });

    expect(viewData?.notices.implantation).toBeUndefined();
    // The manual cycle-start action itself stays available.
    expect(viewData?.isBlocked).toBe(false);
  });

  it("withholds the notice in unpredictable mode, which publishes no ovulation", () => {
    const viewData = earlyBleedViewData("2026-03-23", new Date(2026, 2, 23), {
      unpredictableCycle: true,
    });

    expect(viewData?.notices.implantation).toBeUndefined();
  });

  it("fires the hedged notice for a bleed inside the 6-12 day post-ovulation window", () => {
    // calcOvulationDay(28, 14) is cycle day 14, so the estimate is
    // 2026-03-01 + 13 = 2026-03-14; target 2026-03-23 is +9 days, inside [6, 12].
    const viewData = earlyBleedViewData("2026-03-23", new Date(2026, 2, 23));

    const notice = viewData?.notices.implantation;
    expect(notice).toBe(getDashboardCopy("en").implantationWarning);
    // Uncertainty is explicit: timing alone cannot decide.
    expect(notice).toContain("may not be");
    expect(notice).toContain("timing alone cannot tell");
    // The surface must never imply a precise implantation event/window: it does
    // not name "implantation", nor expose the estimated ovulation date or a
    // day-count, so the estimate's error is not dressed up as precision.
    expect(notice).not.toMatch(/implantation/i);
    expect(notice).not.toMatch(/\b\d/);
    expect(notice).not.toContain("2026-03-15");
  });

  it("withholds the notice before three completed cycles", () => {
    // Control: the same bleed fires with three completed cycles behind it.
    expect(
      earlyBleedViewData("2026-03-23", new Date(2026, 2, 23))?.notices.implantation,
    ).toBe(getDashboardCopy("en").implantationWarning);

    // Fewer than FERTILITY_MINIMUM_CYCLES completed cycles: the ovulation the
    // notice measures against rests on the slider or on one or two lengths.
    for (const completedCycles of [0, 1, 2]) {
      expect(
        earlyBleedViewData("2026-03-23", new Date(2026, 2, 23), { completedCycles })
          ?.notices.implantation,
      ).toBeUndefined();
    }
  });

  it("stays silent for an early bleed too soon after the estimated ovulation", () => {
    // Target 2026-03-19 is only +5 days after the estimated 2026-03-14 ovulation.
    const viewData = earlyBleedViewData("2026-03-19", new Date(2026, 2, 19));

    expect(viewData?.notices.implantation).toBeUndefined();
  });

  // Both edges of the window, and the reason they are worth pinning: the
  // estimate here must be the date calcOvulationDay names, cycleStart + day - 1.
  // Adding the cycle day itself instead put ovulation on 2026-03-15 and carried
  // the whole window a day with it, so the notice appeared a day late at the
  // bottom and a day late at the top. Nothing else asserts this arithmetic.
  it("fires on the first day of the window, six days after the estimated ovulation", () => {
    // 2026-03-20 is +6 from 2026-03-14 — the inclusive lower edge. Read from a
    // 2026-03-15 ovulation it would be +5, and the notice would stay silent.
    const viewData = earlyBleedViewData("2026-03-20", new Date(2026, 2, 20));

    expect(viewData?.notices.implantation).toBe(
      getDashboardCopy("en").implantationWarning,
    );
  });

  it("stays silent one day past the window", () => {
    // 2026-03-27 is +13 from 2026-03-14, just outside [6, 12]. Read from a
    // 2026-03-15 ovulation it would be +12, and the notice would still fire.
    const viewData = earlyBleedViewData("2026-03-27", new Date(2026, 2, 27));

    expect(viewData?.notices.implantation).toBeUndefined();
  });

  it("stays silent when the observed cycles are too short to place an ovulation", () => {
    // Four observed 12-day cycles: below the 15-day floor the model needs, so
    // calcOvulationDay yields no day at all. There is no window to judge the
    // bleed against, and a hedged medical notice hung on an invented estimate
    // would be worse than none.
    const profile = createProfileRecord({ lastPeriodStart: "2026-01-01" });
    const starts = ["2026-01-01", "2026-01-13", "2026-01-25", "2026-02-06", "2026-02-18"];
    const records = starts.map((date) => ({
      ...createEmptyDayLogRecord(date),
      isPeriod: true,
      cycleStart: true,
    }));
    const draftRecord = {
      ...createEmptyDayLogRecord("2026-02-26"),
      isPeriod: true,
    };

    const viewData = buildManualCycleStartViewData(
      profile,
      records,
      draftRecord,
      new Date(2026, 1, 26),
    );

    expect(viewData?.notices.implantation).toBeUndefined();
  });
});

describe("short-gap check after a pregnancy ends", () => {
  const profile = createProfileRecord({ lastPeriodStart: "2025-09-01" });
  const preStartRecords = [
    { ...createEmptyDayLogRecord("2025-09-01"), isPeriod: true, cycleStart: true },
  ];
  const now = new Date(2026, 5, 20);

  function endedPregnancy(endedAt: string) {
    return {
      ...createPregnancyRecord({ edd: "2026-06-08", eddBasis: "lmp", startedAt: "2025-09-15" }),
      status: "ended" as const,
      endedAt,
      endReason: "birth" as const,
    };
  }

  it("measures the gap from a birth that came after the previous cycle start", () => {
    const copy = getDashboardCopy("en");
    const viewData = buildManualCycleStartViewData(
      profile,
      preStartRecords,
      { ...createEmptyDayLogRecord("2026-06-11"), isPeriod: true },
      now,
      "en",
      { pregnancyEndDates: ["2026-06-01"] },
    );

    expect(viewData?.prompts).toEqual([
      {
        acceptLabel: copy.cycleStartShortGapAccept,
        kind: "short_gap",
        message: copy.cycleStartPregnancyEndGapMessage
          .replace("%s", "10")
          .replace("%s", "Jun 1, 2026"),
      },
    ]);
  });

  it("measures from the latest of several pregnancy ends before the marked day", () => {
    const viewData = buildManualCycleStartViewData(
      profile,
      preStartRecords,
      { ...createEmptyDayLogRecord("2026-06-11"), isPeriod: true },
      now,
      "en",
      { pregnancyEndDates: ["2026-03-01", "2026-06-01", "2026-05-01", "not-a-date"] },
    );

    expect(viewData?.prompts[0]?.message).toContain("Jun 1, 2026");
  });

  it("warns on a mark dated the birth day itself", () => {
    const viewData = buildManualCycleStartViewData(
      profile,
      preStartRecords,
      { ...createEmptyDayLogRecord("2026-06-01"), isPeriod: true },
      now,
      "en",
      { pregnancyEndDates: ["2026-06-01"] },
    );

    expect(viewData?.prompts.map((prompt) => prompt.kind)).toEqual(["short_gap"]);
  });

  it("warns 14 days after the birth and stops at 15", () => {
    const draft = { ...createEmptyDayLogRecord("2026-06-11"), isPeriod: true };
    const kinds = (endDate: string) =>
      buildManualCycleStartViewData(profile, preStartRecords, draft, now, "en", {
        pregnancyEndDates: [endDate],
      })?.prompts.map((prompt) => prompt.kind);

    expect(kinds("2026-05-28")).toEqual(["short_gap"]);
    expect(kinds("2026-05-27")).toEqual([]);
  });

  it("keeps the cycle-start reference when a cycle start came after the pregnancy end", () => {
    const recentPreStart = [
      { ...createEmptyDayLogRecord("2026-06-10"), isPeriod: true, cycleStart: true },
    ];
    const viewData = buildManualCycleStartViewData(
      createProfileRecord({ lastPeriodStart: "2026-06-10" }),
      recentPreStart,
      { ...createEmptyDayLogRecord("2026-06-16"), isPeriod: true },
      now,
      "en",
      { pregnancyEndDates: ["2026-05-01"] },
    );

    expect(viewData?.prompts.map((prompt) => prompt.kind)).toEqual(["short_gap"]);
    expect(viewData?.prompts[0]?.message).toBe(
      getDashboardCopy("en")
        .cycleStartShortGapMessage.replace("%s", "6")
        .replace("%s", "Jun 10, 2026"),
    );
  });

  it("ignores a pregnancy end dated after the marked day", () => {
    const viewData = buildManualCycleStartViewData(
      profile,
      preStartRecords,
      { ...createEmptyDayLogRecord("2026-06-11"), isPeriod: true },
      now,
      "en",
      { pregnancyEndDates: ["2026-06-15"] },
    );

    expect(viewData?.prompts).toEqual([]);
  });

  it("requires and stores the uncertain flag on apply when the gap counts from the birth", async () => {
    const storage = createLocalAppStorageMock();
    const draftRecord = { ...createEmptyDayLogRecord("2026-06-11"), isPeriod: true };

    const refused = await applyToStoredDay(
      storage,
      profile,
      preStartRecords,
      draftRecord,
      now,
      "en",
      { markUncertain: false, pregnancyEndDates: ["2026-06-01"], replaces: [] },
    );
    expect(refused).toEqual({
      ok: false,
      errorMessage: "Confirm marking a cycle start with a short gap.",
      needsAnswer: true,
    });

    const applied = await applyToStoredDay(
      storage,
      profile,
      preStartRecords,
      draftRecord,
      now,
      "en",
      { markUncertain: true, pregnancyEndDates: ["2026-06-01"], replaces: [] },
    );
    expect(applied).toEqual(
      expect.objectContaining({
        ok: true,
        record: expect.objectContaining({ date: "2026-06-11", isUncertain: true }),
      }),
    );
  });

  it("lists ended pregnancy ends and postpartum birth dates", async () => {
    const storage = createLocalAppStorageMock({
      listPregnancyRecords: jest.fn().mockResolvedValue([
        endedPregnancy("2026-06-01"),
        createPregnancyRecord({ edd: "2027-01-01", eddBasis: "lmp", startedAt: "2026-04-01" }),
      ]),
      listPostpartumRecords: jest
        .fn()
        .mockResolvedValue([createPostpartumRecord({ startedAt: "2026-06-02" })]),
    });

    await expect(
      loadManualCycleStartPregnancyContext(storage, new Date(2026, 6, 1)),
    ).resolves.toEqual({
      pregnancyEndDates: ["2026-06-01", "2026-06-02"],
      pregnancySpans: [
        { start: "2025-09-15", end: "2026-06-01" },
        { start: "2026-04-01", end: "2026-07-01" },
        { start: "2026-06-02", end: "2026-06-02" },
      ],
    });
  });

  it("falls back to no pregnancy end dates when the read fails", async () => {
    const storage = createLocalAppStorageMock({
      listPregnancyRecords: jest.fn().mockRejectedValue(new Error("locked")),
    });

    await expect(
      loadManualCycleStartPregnancyContext(storage, new Date(2026, 6, 1)),
    ).resolves.toEqual({ pregnancyEndDates: [], pregnancySpans: [] });
  });
});

describe("manual cycle start after a pregnancy (APP-96)", () => {
  // Cycles of 28, 28 and 35 days up to the LMP, a birth, then the first period
  // after it. The ~289-day pregnancy interval would lift the median to 31.5.
  const profile = createProfileRecord({ lastPeriodStart: "2025-01-15" });
  const records = ["2024-01-01", "2024-01-29", "2024-02-26", "2024-04-01", "2025-01-15"].map(
    (date) => ({ ...createEmptyDayLogRecord(date), isPeriod: true, cycleStart: true }),
  );
  const draftRecord = { ...createEmptyDayLogRecord("2025-02-04"), isPeriod: true };
  const now = new Date(2025, 1, 4, 12);

  it("estimates the implantation window without the pregnancy interval", () => {
    const pregnancySpans = [{ start: "2024-04-01", end: "2024-12-20" }];

    // Median 28: ovulation 2025-01-28, the bleed 7 days later is in the window.
    expect(
      buildManualCycleStartViewData(profile, records, draftRecord, now, "en", {
        pregnancyEndDates: ["2024-12-20"],
        pregnancySpans,
      })?.notices.implantation,
    ).toBe(getDashboardCopy("en").implantationWarning);
    // Control: counting the pregnancy as a cycle moves the estimate past it.
    expect(
      buildManualCycleStartViewData(profile, records, draftRecord, now, "en", {
        pregnancyEndDates: ["2024-12-20"],
      })?.notices.implantation,
    ).toBeUndefined();
  });
});
