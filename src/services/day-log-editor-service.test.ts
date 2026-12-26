import { getDayLogCopy } from "../i18n/day-log-copy";
import {
  createEmptyDayLogRecord,
  hasDayLogData,
  type DayFlow,
  type DayLogRecord,
} from "../models/day-log";
import { createPostpartumRecord } from "../models/postpartum";
import { createPregnancyRecord } from "../models/pregnancy";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createDefaultSymptomRecords, type SymptomRecord } from "../models/symptom";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import {
  buildClearEntryPrompt,
  buildDayLogEditorViewData,
  clearDayLogEditorRecord,
  loadDayLogEditorState,
  resolveBleedingSafetyHint,
} from "./day-log-editor-service";
import { buildNextDayLogRecordPatch } from "./day-log-edit-service";
import { saveWholeDay } from "../test/save-whole-day";

const FIXED_NOW = new Date(2026, 2, 30, 12);

describe("day-log-editor-service", () => {
  it("loads visibility and unit-aware hints from the canonical profile", async () => {
    const state = await loadDayLogEditorState(
      createStorageMock(),
      "2026-03-17",
    );

    expect(state.viewData.visibility).toEqual({
      showSexActivity: false,
      showBBT: true,
      showBBTDetails: false,
      showCervicalMucus: false,
      showLHTest: false,
      showNotes: true,
      showCycleFactors: true,
      showPregnancyMetrics: false,
    });
    expect(state.viewData.labels.bbtHint).toContain("°F");
  });

  // Web settings track_bbt_details: the details show only while the BBT
  // field shows too, with their labels and the five site choices.
  it("shows the BBT measurement details only beside the BBT field, with their labels", () => {
    const build = (trackBBT: boolean, trackBBTDetails: boolean) =>
      buildDayLogEditorViewData(
        { ...createDefaultProfileRecord(), trackBBT, trackBBTDetails },
        "2026-03-17",
        createDefaultSymptomRecords(),
      );

    expect(build(true, true).visibility.showBBTDetails).toBe(true);
    expect(build(false, true).visibility.showBBTDetails).toBe(false);
    expect(build(true, false).visibility.showBBTDetails).toBe(false);
    const viewData = build(true, true);
    expect(viewData.labels).toMatchObject({
      bbtTime: "Measured at",
      bbtTimeHint: "Enter the measurement time as HH:MM.",
      bbtSite: "Measured where",
      newThermometer: "First reading on a new thermometer",
    });
    expect(viewData.options.bbtSite.map((option) => option.value)).toEqual([
      "none",
      "oral",
      "vaginal",
      "rectal",
      "axillary",
    ]);
  });

  it("shows LH test controls from the free profile setting, with no premium option", async () => {
    const profile = {
      ...createDefaultProfileRecord(),
      trackLHTest: true,
    };
    const state = await loadDayLogEditorState(
      createStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(profile),
      }),
      "2026-03-17",
      "en",
    );

    expect(state.viewData.visibility.showLHTest).toBe(true);
    expect(state.viewData.options.lhTest).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ value: "negative", label: "Negative" }),
        expect.objectContaining({ value: "high", label: "High" }),
        expect.objectContaining({ value: "peak", label: "Peak" }),
      ]),
    );
  });

  it("offers the alcohol cycle factor last, localized (ovumcy-web catalog order)", async () => {
    const state = await loadDayLogEditorState(
      createStorageMock(),
      "2026-03-17",
      "ru",
    );

    expect(state.viewData.options.cycleFactors.map((option) => option.value)).toEqual([
      "stress",
      "illness",
      "travel",
      "sleep_disruption",
      "medication_change",
      "alcohol",
    ]);
    expect(state.viewData.options.cycleFactors.at(-1)).toEqual({
      value: "alcohol",
      label: "Алкоголь",
      icon: "🍷",
    });
  });

  it("hides pregnancy metrics with no active pregnancy", async () => {
    const state = await loadDayLogEditorState(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
      }),
      "2026-03-17",
    );

    expect(state.viewData.visibility.showPregnancyMetrics).toBe(false);
  });

  it("shows pregnancy metrics while a pregnancy is active", async () => {
    const state = await loadDayLogEditorState(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: "2026-10-08",
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      "2026-03-17",
    );

    expect(state.viewData.visibility.showPregnancyMetrics).toBe(true);
    expect(state.viewData.labels.weightUnit).toBe("kg");
    expect(state.viewData.labels.bloodPressureUnit).toBe("mmHg");
  });

  it("shows pregnancy metrics while a postpartum record is active", async () => {
    const state = await loadDayLogEditorState(
      createStorageMock({
        readActivePostpartum: jest
          .fn()
          .mockResolvedValue(createPostpartumRecord({ startedAt: "2026-03-01" })),
      }),
      "2026-03-17",
    );

    expect(state.viewData.visibility.showPregnancyMetrics).toBe(true);
  });

  it("normalizes day log patches before persisting", async () => {
    const storage = createStorageMock();
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      isPeriod: false,
      flow: "heavy",
      notes: "  note  ",
    });

    const result = await saveWholeDay(storage, record, FIXED_NOW);

    expect(result).toEqual({
      ok: true,
      record: expect.objectContaining({
        isPeriod: false,
        flow: "none",
        notes: "note",
      }),
    });
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        flow: "none",
        notes: "note",
      }),
    );
  });

  it("treats whitespace-only draft notes as no entry content", () => {
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      notes: "   ",
    });

    expect(record.notes).toBe("   ");
    expect(hasDayLogData(record)).toBe(false);
  });

  it("carries pregnancy metric fields from a draft patch through save", async () => {
    const storage = createStorageMock();
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      weightKg: 65.436,
      bpSystolic: 118.6,
      bpDiastolic: 76.2,
    });

    const result = await saveWholeDay(storage, record, FIXED_NOW);

    expect(result).toEqual({
      ok: true,
      record: expect.objectContaining({
        weightKg: 65.44,
        bpSystolic: 119,
        bpDiastolic: 76,
      }),
    });
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        weightKg: 65.44,
        bpSystolic: 119,
        bpDiastolic: 76,
      }),
    );
  });

  it("drops an out-of-range pregnancy metric before it reaches storage", async () => {
    const storage = createStorageMock();
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      weightKg: 999,
    });

    const result = await saveWholeDay(storage, record, FIXED_NOW);

    if (!result.ok) {
      throw new Error("expected saveDayLogEdit to succeed");
    }
    expect(result.record).not.toHaveProperty("weightKg");
    const [writtenRecord] = (storage.writeDayLogRecord as jest.Mock).mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(writtenRecord).not.toHaveProperty("weightKg");
  });

  it("auto-fills the remaining period window when the first day is newly marked", async () => {
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
    });
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      isPeriod: true,
    });

    const result = await saveWholeDay(storage, record, FIXED_NOW);

    expect(result).toEqual({
      ok: true,
      record: expect.objectContaining({
        date: "2026-03-17",
        isPeriod: true,
      }),
    });
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-18",
        isPeriod: true,
      }),
    );
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-21",
        isPeriod: true,
      }),
    );
  });

  it("fills around a marked start and stops at a day logged without a period", async () => {
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2026-03-19"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-03-20"), notes: "no bleeding" },
      ]),
    });
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      isPeriod: true,
    });

    await saveWholeDay(storage, record, FIXED_NOW);

    expect(
      jest.mocked(storage.writeDayLogRecord).mock.calls.map(([written]) => written.date),
    ).toEqual(["2026-03-17", "2026-03-18"]);
  });

  it("auto-fills only up to the injected today, whichever side of midnight it falls", async () => {
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      isPeriod: true,
    });
    const beforeMidnight = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
    });
    const afterMidnight = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
    });

    await saveWholeDay(beforeMidnight, record, new Date(2026, 2, 18, 23, 59));
    await saveWholeDay(afterMidnight, record, new Date(2026, 2, 19, 0, 1));

    const datesOf = (storage: ReturnType<typeof createStorageMock>) =>
      (storage.writeDayLogRecord as jest.Mock).mock.calls.map(([written]) => written.date);
    expect(datesOf(beforeMidnight)).toEqual(["2026-03-17", "2026-03-18"]);
    expect(datesOf(afterMidnight)).toEqual(["2026-03-17", "2026-03-18", "2026-03-19"]);
  });

  it("does not auto-fill when the previous day is already a period day", async () => {
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        {
          ...createEmptyDayLogRecord("2026-03-16"),
          isPeriod: true,
        },
      ]),
    });
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      isPeriod: true,
    });

    await saveWholeDay(storage, record, FIXED_NOW);

    expect(storage.writeDayLogRecord).toHaveBeenCalledTimes(1);
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-03-17",
        isPeriod: true,
      }),
    );
  });

  it("clears bare auto-filled neighbors when toggling the anchor period day off", async () => {
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2026-03-16") },
        { ...createEmptyDayLogRecord("2026-03-17"), isPeriod: true },
        { ...createEmptyDayLogRecord("2026-03-18"), isPeriod: true },
        { ...createEmptyDayLogRecord("2026-03-19"), isPeriod: true },
        { ...createEmptyDayLogRecord("2026-03-20"), isPeriod: true },
        { ...createEmptyDayLogRecord("2026-03-21"), isPeriod: true },
      ]),
    });
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      isPeriod: false,
    });

    await saveWholeDay(storage, record, FIXED_NOW);

    const writes = (storage.writeDayLogRecord as jest.Mock).mock.calls.map(
      ([written]) => ({ date: written.date, isPeriod: written.isPeriod }),
    );
    expect(writes).toEqual(
      expect.arrayContaining([
        { date: "2026-03-17", isPeriod: false },
        { date: "2026-03-18", isPeriod: false },
        { date: "2026-03-19", isPeriod: false },
        { date: "2026-03-20", isPeriod: false },
        { date: "2026-03-21", isPeriod: false },
      ]),
    );
  });

  it("preserves manual entries when clearing the anchor period day", async () => {
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2026-03-16") },
        { ...createEmptyDayLogRecord("2026-03-17"), isPeriod: true },
        { ...createEmptyDayLogRecord("2026-03-18"), isPeriod: true },
        {
          ...createEmptyDayLogRecord("2026-03-19"),
          isPeriod: true,
          flow: "heavy",
        },
        { ...createEmptyDayLogRecord("2026-03-20"), isPeriod: true },
      ]),
    });
    const record = buildNextDayLogRecordPatch(createEmptyDayLogRecord("2026-03-17"), {
      isPeriod: false,
    });

    await saveWholeDay(storage, record, FIXED_NOW);

    const writes = (storage.writeDayLogRecord as jest.Mock).mock.calls.map(
      ([written]) => ({ date: written.date, isPeriod: written.isPeriod }),
    );
    expect(writes).toEqual(
      expect.arrayContaining([
        { date: "2026-03-17", isPeriod: false },
        { date: "2026-03-18", isPeriod: false },
      ]),
    );
    expect(writes).not.toEqual(
      expect.arrayContaining([{ date: "2026-03-19", isPeriod: false }]),
    );
    expect(writes).not.toEqual(
      expect.arrayContaining([{ date: "2026-03-20", isPeriod: false }]),
    );
  });

  it("shows custom symptoms for new entries and keeps selected archived symptoms available", async () => {
    const customSymptom: SymptomRecord = {
      id: "custom_jaw_pain",
      slug: "jaw-pain",
      label: "Jaw pain",
      icon: "🔥",
      color: "#E8799F",
      isArchived: false,
      sortOrder: 999,
      isDefault: false,
    };
    const archivedSymptom: SymptomRecord = {
      ...customSymptom,
      id: "custom_old",
      slug: "old-symptom",
      label: "Old symptom",
      isArchived: true,
      sortOrder: 1000,
    };
    const storage = createStorageMock({
      listSymptomRecords: jest
        .fn()
        .mockResolvedValue([
          ...createDefaultSymptomRecords(),
          customSymptom,
          archivedSymptom,
        ]),
      readDayLogRecord: jest.fn().mockResolvedValue({
        ...createEmptyDayLogRecord("2026-03-17"),
        symptomIDs: ["custom_old", "fatigue"],
      }),
    });

    const state = await loadDayLogEditorState(storage, "2026-03-17", "ru");

    expect(state.viewData.options.symptoms).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ value: "custom_jaw_pain", label: "Jaw pain" }),
        expect.objectContaining({ value: "custom_old", label: "Old symptom" }),
        expect.objectContaining({ value: "fatigue", label: "Усталость" }),
      ]),
    );
  });
});

describe("saveDayLogEdit storage failures", () => {
  it.each([
    "readProfileRecord",
    "listSymptomRecords",
    "listDayLogRecordsInRange",
    "commitDayLogChanges",
  ])("reports failure instead of throwing when %s rejects", async (method) => {
    const commitDayLogChanges = jest.fn().mockResolvedValue(undefined);
    const storage = createStorageMock({
      commitDayLogChanges,
      [method]: jest.fn().mockRejectedValue(new Error("disk")),
    });

    await expect(
      saveWholeDay(
        storage,
        { ...createEmptyDayLogRecord("2026-03-17"), isPeriod: true },
        FIXED_NOW,
      ),
    ).resolves.toEqual({ ok: false, reason: "failed" });
    if (method !== "commitDayLogChanges") {
      expect(commitDayLogChanges).not.toHaveBeenCalled();
    }
  });
});

describe("buildClearEntryPrompt", () => {
  const ALL_SHOWN: Partial<ProfileRecord> = {
    hideSexChip: false,
    hideNotes: false,
    hideCycleFactors: false,
    trackBBT: true,
    trackBBTDetails: true,
    trackCervicalMucus: true,
    trackLHTest: true,
  };
  const ALL_HIDDEN: Partial<ProfileRecord> = {
    hideSexChip: true,
    hideNotes: true,
    hideCycleFactors: true,
    trackBBT: false,
    trackBBTDetails: false,
    trackCervicalMucus: false,
    trackLHTest: false,
  };
  const fullDay: DayLogRecord = {
    ...createEmptyDayLogRecord("2026-03-17"),
    sexActivity: "protected",
    bbt: 36.71,
    bbtTime: "06:45",
    bbtSite: "oral",
    newThermometer: true,
    cervicalMucus: "creamy",
    lhTest: "peak",
    cycleFactorKeys: ["stress"],
    weightKg: 61.5,
    bpSystolic: 121,
    bpDiastolic: 79,
    notes: "private words",
  };
  const ask = (
    record: DayLogRecord,
    profile: Partial<ProfileRecord>,
    showPregnancyMetrics = false,
    locale = "en",
  ) =>
    buildClearEntryPrompt(
      record,
      buildDayLogEditorViewData(
        { ...createDefaultProfileRecord(), ...profile },
        record.date,
        createDefaultSymptomRecords(),
        [],
        locale,
        { showPregnancyMetrics },
      ),
    );
  const plain = getDayLogCopy("en").deletePrompt;

  it("names every kind of hidden data the day holds, and none of the values", () => {
    expect(ask(fullDay, ALL_HIDDEN)).toBe(
      `${plain} Also removed, though hidden on this screen: Intimacy, BBT, Cervical mucus, LH test, Cycle factors, Weight, Blood pressure, Notes.`,
    );
  });

  it("names the hidden details of a reading the screen shows", () => {
    expect(ask(fullDay, { ...ALL_SHOWN, trackBBTDetails: false }, true)).toBe(
      `${plain} Also removed, though hidden on this screen: Measured at, Measured where, First reading on a new thermometer.`,
    );
  });

  it("asks the plain question when nothing the day holds is hidden", () => {
    expect(ask(fullDay, ALL_SHOWN, true)).toBe(plain);
    expect(ask({ ...createEmptyDayLogRecord("2026-03-17"), mood: 3 }, ALL_HIDDEN)).toBe(plain);
  });

  it.each([
    ["a mucus sensation alone", { mucusSensation: "wet" }, "Cervical mucus"],
    ["a diastolic value alone", { bpDiastolic: 80 }, "Blood pressure"],
  ] as const)("names %s", (_name, data, kind) => {
    expect(ask({ ...createEmptyDayLogRecord("2026-03-17"), ...data }, ALL_HIDDEN)).toBe(
      `${plain} Also removed, though hidden on this screen: ${kind}.`,
    );
  });

  it("fills the list in every language", () => {
    for (const locale of ["en", "de", "fr", "da", "ms", "ru", "es", "it"]) {
      const question = ask(fullDay, ALL_HIDDEN, false, locale);
      expect(question).toContain(getDayLogCopy(locale).notes);
      expect(question).not.toContain("{");
    }
  });
});

describe("clearDayLogEditorRecord", () => {
  const cycleStartDay = (date: string): DayLogRecord => ({
    ...createEmptyDayLogRecord(date),
    isPeriod: true,
    cycleStart: true,
  });

  it("recomputes the anchor from the remaining records when the anchor day is cleared", async () => {
    const writeProfileRecord = jest.fn().mockResolvedValue(undefined);
    const deleteDayLogRecord = jest.fn().mockResolvedValue(undefined);
    const storage = createStorageMock({
      writeProfileRecord,
      deleteDayLogRecord,
      listDayLogRecordsInRange: jest
        .fn()
        .mockResolvedValue([cycleStartDay("2026-02-10")]),
    });

    const result = await clearDayLogEditorRecord(storage, "2026-03-10", FIXED_NOW);

    expect(result).toEqual({
      ok: true,
      record: createEmptyDayLogRecord("2026-03-10"),
    });
    expect(deleteDayLogRecord).toHaveBeenCalledWith("2026-03-10");
    expect(writeProfileRecord).toHaveBeenCalledTimes(1);
    expect(writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({ lastPeriodStart: "2026-02-10" }),
    );
  });

  it("clears the anchor when no cycle start remains", async () => {
    const writeProfileRecord = jest.fn().mockResolvedValue(undefined);
    const storage = createStorageMock({ writeProfileRecord });

    const result = await clearDayLogEditorRecord(storage, "2026-03-10", FIXED_NOW);

    expect(result.ok).toBe(true);
    expect(writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({ lastPeriodStart: null }),
    );
  });

  it("leaves the profile untouched when a non-anchor day is cleared", async () => {
    const writeProfileRecord = jest.fn().mockResolvedValue(undefined);
    const listDayLogRecordsInRange = jest.fn().mockResolvedValue([]);
    const storage = createStorageMock({
      writeProfileRecord,
      listDayLogRecordsInRange,
    });

    const result = await clearDayLogEditorRecord(storage, "2026-03-11", FIXED_NOW);

    expect(result.ok).toBe(true);
    expect(writeProfileRecord).not.toHaveBeenCalled();
    expect(listDayLogRecordsInRange).not.toHaveBeenCalled();
  });

  it("reports failure when the delete rejects, without rewriting the profile", async () => {
    const writeProfileRecord = jest.fn().mockResolvedValue(undefined);
    const storage = createStorageMock({
      writeProfileRecord,
      deleteDayLogRecord: jest.fn().mockRejectedValue(new Error("disk")),
    });

    await expect(
      clearDayLogEditorRecord(storage, "2026-03-10", FIXED_NOW),
    ).resolves.toEqual({ ok: false });
    expect(writeProfileRecord).not.toHaveBeenCalled();
  });
});

describe("resolveBleedingSafetyHint", () => {
  function periodDay(date: string, flow: DayFlow): DayLogRecord {
    return { ...createEmptyDayLogRecord(date), isPeriod: true, flow };
  }

  it("stays silent on a non-period day regardless of flow history", () => {
    const history = [
      periodDay("2026-03-15", "heavy"),
      periodDay("2026-03-16", "heavy"),
    ];
    const record = createEmptyDayLogRecord("2026-03-17");

    expect(resolveBleedingSafetyHint(record, history)).toBeNull();
  });

  it("stays silent for a short heavy run below the sustained threshold", () => {
    const history = [periodDay("2026-03-16", "heavy")];
    const record = periodDay("2026-03-17", "heavy");

    // Only two consecutive heavy days, and a two-day bleeding run — neither the
    // sustained-heavy (>=3 days) nor the prolonged (>7 days) pattern.
    expect(resolveBleedingSafetyHint(record, history)).toBeNull();
  });

  it("surfaces the hint after several consecutive heavy-flow days", () => {
    const history = [
      periodDay("2026-03-15", "heavy"),
      periodDay("2026-03-16", "heavy"),
    ];
    const record = periodDay("2026-03-17", "heavy");

    expect(resolveBleedingSafetyHint(record, history)).toBe(
      getDayLogCopy("en").bleedingSafetyHint,
    );
  });

  it("surfaces the hint for prolonged bleeding even at a lighter flow", () => {
    const history = [
      periodDay("2026-03-10", "light"),
      periodDay("2026-03-11", "light"),
      periodDay("2026-03-12", "light"),
      periodDay("2026-03-13", "light"),
      periodDay("2026-03-14", "light"),
      periodDay("2026-03-15", "light"),
      periodDay("2026-03-16", "light"),
    ];
    const record = periodDay("2026-03-17", "light");

    // Eighth consecutive bleeding day — longer than ACOG's ~7-day guidance.
    expect(resolveBleedingSafetyHint(record, history)).toBe(
      getDayLogCopy("en").bleedingSafetyHint,
    );
  });

  it("uses the live record's flow over any persisted copy for the same day", () => {
    const history = [
      periodDay("2026-03-15", "heavy"),
      periodDay("2026-03-16", "heavy"),
      // Persisted copy of today still says "light"; the live edit wins.
      periodDay("2026-03-17", "light"),
    ];
    const liveRecord = periodDay("2026-03-17", "heavy");

    expect(resolveBleedingSafetyHint(liveRecord, history)).toBe(
      getDayLogCopy("en").bleedingSafetyHint,
    );
  });

  it("localizes the hint through the day-log copy catalog", () => {
    const history = [
      periodDay("2026-03-15", "heavy"),
      periodDay("2026-03-16", "heavy"),
    ];
    const record = periodDay("2026-03-17", "heavy");

    expect(resolveBleedingSafetyHint(record, history, "ru")).toBe(
      getDayLogCopy("ru").bleedingSafetyHint,
    );
  });

  it("fails safe to no hint when the edited day's date is unparseable", () => {
    // 2026-03-32 is a well-formed string but not a real calendar day, so the
    // consecutive-run walk cannot anchor on it. The safety-hint computation
    // must degrade to run length 0 (no hint) rather than throw on the bad date.
    const history = [
      periodDay("2026-03-30", "heavy"),
      periodDay("2026-03-31", "heavy"),
    ];
    const record = periodDay("2026-03-32", "heavy");

    expect(resolveBleedingSafetyHint(record, history)).toBeNull();
  });
});

function createStorageMock(overrides = {}) {
  return createLocalAppStorageMock({
    readProfileRecord: jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: false,
      hideSexChip: true,
      hideNotes: false,
    }),
    readOnboardingRecord: jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      ageGroup: "",
      usageGoal: "health",
    }),
    readDayLogRecord: jest
      .fn()
      .mockImplementation(async (date: string) => createEmptyDayLogRecord(date)),
    ...overrides,
  });
}
