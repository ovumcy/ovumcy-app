import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { applyDayLogEdit, buildDayLogEdit, mergeDayLogEdits } from "./day-log-edit-service";
import { saveDayLogEdit } from "./day-log-editor-service";

const DAY = "2026-03-10";
const NOW = new Date(2026, 2, 17, 12);

function day(fields: Partial<DayLogRecord> = {}): DayLogRecord {
  return { ...createEmptyDayLogRecord(DAY), ...fields };
}

// What a patch on `shown` leaves in a row another screen has changed since.
function patchOnto(shown: DayLogRecord, updates: Partial<DayLogRecord>, stored: DayLogRecord) {
  return applyDayLogEdit(stored, buildDayLogEdit(shown, updates, 0));
}

describe("day-log edits", () => {
  it("lets the later edit win on its own field and leaves the rest of the row", () => {
    expect(
      patchOnto(day({ notes: "old" }), { notes: "mine" }, day({ mood: 4, notes: "theirs" })),
    ).toEqual(day({ mood: 4, notes: "mine" }));
  });

  it("writes a value picked again even when the older copy already showed it", () => {
    expect(patchOnto(day({ mood: 0 }), { mood: 0 }, day({ mood: 4 })).mood).toBe(0);
  });

  it("keeps the symptoms and factors switched elsewhere when one is switched here", () => {
    const stored = day({ cycleFactorKeys: ["stress"], symptomIDs: ["a", "c"] });
    expect(patchOnto(day({ symptomIDs: ["a"] }), { symptomIDs: ["a", "b"] }, stored)).toEqual(
      day({ cycleFactorKeys: ["stress"], symptomIDs: ["a", "c", "b"] }),
    );
    expect(patchOnto(day({ symptomIDs: ["a"] }), { symptomIDs: [] }, stored).symptomIDs).toEqual([
      "c",
    ]);
  });

  it("keeps the last state of a switch pressed twice", () => {
    const on = buildDayLogEdit(day(), { symptomIDs: ["a"] }, 0);
    const off = buildDayLogEdit(day({ symptomIDs: ["a"] }), { symptomIDs: [] }, 0);
    expect(applyDayLogEdit(day({ symptomIDs: ["a"] }), mergeDayLogEdits(on, off)).symptomIDs).toEqual(
      [],
    );
  });

  it("keeps the mucus half observed elsewhere and derives the one field from both", () => {
    expect(
      patchOnto(day(), { mucusSensation: "wet" }, day({ cervicalMucus: "creamy" })),
    ).toEqual(
      day({ cervicalMucus: "eggwhite", mucusAppearance: "creamy", mucusSensation: "wet" }),
    );
    expect(
      patchOnto(day(), { mucusAppearance: "creamy" }, day({ mood: 4, mucusSensation: "wet" })),
    ).toEqual(
      day({
        cervicalMucus: "eggwhite",
        mood: 4,
        mucusAppearance: "creamy",
        mucusSensation: "wet",
      }),
    );
  });

  it("clears with a removed reading only what belongs to it", () => {
    const measured = day({ bbt: 36.6, bbtSite: "oral", bbtTime: "07:00" });
    expect(patchOnto(measured, { bbt: 0 }, { ...measured, mood: 3 })).toEqual(day({ mood: 3 }));
  });

  it("clears an optional measurement and leaves its neighbour", () => {
    expect(
      patchOnto(day({ weightKg: 60 }), { weightKg: 0 }, day({ bpSystolic: 120, weightKg: 60 })),
    ).toEqual(day({ bpSystolic: 120 }));
  });

  it("keeps a flow picked on a day that stopped being a period day meanwhile", () => {
    expect(patchOnto(day({ isPeriod: true }), { flow: "medium" }, day({ mood: 2 }))).toEqual(
      day({ flow: "medium", isPeriod: true, mood: 2 }),
    );
  });
});

describe("saveDayLogEdit", () => {
  it("keeps both edits when two screens save the same day at once", async () => {
    const storage = createVolatileWebAppStorage();
    await Promise.all([
      saveDayLogEdit(storage, buildDayLogEdit(day(), { notes: "from Today" }, 0), NOW),
      saveDayLogEdit(storage, buildDayLogEdit(day(), { mood: 4 }, 0), NOW),
    ]);
    expect(await storage.readDayLogRecord(DAY)).toEqual(day({ mood: 4, notes: "from Today" }));
  });

  it("does not add a symptom the catalog lacks and does not remove one the row holds", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeDayLogRecord(day({ symptomIDs: ["gone"] }));
    await saveDayLogEdit(
      storage,
      buildDayLogEdit(day(), { mood: 4, symptomIDs: ["unknown"] }, 0),
      NOW,
    );
    expect(await storage.readDayLogRecord(DAY)).toEqual(day({ mood: 4, symptomIDs: ["gone"] }));
  });

  it("refuses an edit made before the data was cleared", async () => {
    const storage = createVolatileWebAppStorage();
    const edit = buildDayLogEdit(day(), { notes: "gone" }, storage.readLocalDataEpoch());
    await storage.clearAllLocalData();
    await expect(saveDayLogEdit(storage, edit, NOW)).resolves.toEqual({
      ok: false,
      reason: "data_cleared",
    });
    expect((await storage.readDayLogSummary()).hasData).toBe(false);
  });
});
