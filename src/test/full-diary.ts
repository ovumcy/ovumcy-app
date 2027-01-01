import { createEmptyDayLogRecord } from "../models/day-log";
import { createPostpartumRecord } from "../models/postpartum";
import { createPregnancyRecord } from "../models/pregnancy";
import { createScreeningResponse } from "../models/screening";
import type { LocalAppStorage } from "../storage/local/storage-contract";

/** A diary with at least one record of every kind that a backup holds, all made up. */
export async function writeFullDiary(storage: LocalAppStorage, notes: string): Promise<void> {
  const profile = await storage.readProfileRecord();
  await storage.writeProfileRecord({
    ...profile,
    lastPeriodStart: "2026-03-14",
    cycleLength: 31,
    periodLength: 6,
    irregularCycle: true,
    trackBBT: true,
    temperatureUnit: "f",
  });
  await storage.writeSymptomRecord({
    id: "custom-symptom",
    slug: "custom-symptom",
    label: "A symptom of my own",
    icon: "*",
    color: "#112233",
    isArchived: false,
    sortOrder: 99,
    isDefault: false,
  });
  await storage.writeDayLogRecord({
    ...createEmptyDayLogRecord("2026-03-14"),
    isPeriod: true,
    cycleStart: true,
    flow: "medium",
    mood: 3,
    sexActivity: "protected",
    bbt: 36.79,
    weightKg: 63.43,
    pregnancyTest: "negative",
    cycleFactorKeys: ["stress"],
    symptomIDs: ["custom-symptom"],
    notes,
  });
  await storage.writePregnancyRecord(
    createPregnancyRecord({
      edd: "2026-12-01",
      eddBasis: "lmp",
      startedAt: "2026-03-01",
      lmpDate: "2026-02-24",
    }),
  );
  await storage.writeKickSession({
    id: "kicks",
    date: "2026-03-18",
    durationMinutes: 30,
    kickCount: 12,
  });
  await storage.writeContractionSession({
    id: "contractions",
    date: "2026-03-19",
    startedAt: "2026-03-19T20:00:00.000Z",
    contractions: [
      { startedAt: "2026-03-19T20:00:00.000Z", durationSeconds: 45 },
      { startedAt: "2026-03-19T20:05:00.000Z", durationSeconds: 55 },
    ],
  });
  await storage.writePostpartumRecord(
    createPostpartumRecord({ startedAt: "2026-03-05", modeOfDelivery: "vaginal" }),
  );
  await storage.writeScreeningResponse(
    createScreeningResponse({
      instrument: "epds",
      date: "2026-03-18",
      answers: [1, 0, 2, 1, 0, 1, 0, 2, 1, 0],
    }),
  );
}

/** What `writeFullDiary` leaves, value by value, and everything else that is there. */
export async function readFullDiary(storage: LocalAppStorage) {
  const symptoms = await storage.listSymptomRecords();
  const profile = await storage.readProfileRecord();
  // A note of this device about its own storage, which no backup carries.
  delete profile.storedCycleStartRepointVersion;
  return {
    profile,
    ownSymptoms: symptoms.filter(({ isDefault }) => !isDefault),
    days: await storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31"),
    pregnancies: await storage.listPregnancyRecords(),
    kicks: await storage.listKickSessions(),
    contractions: await storage.listContractionSessions(),
    postpartum: await storage.listPostpartumRecords(),
    screenings: await storage.listScreeningResponses(),
  };
}

/** By hand, so that a kind that was lost on both sides is missed. */
export const FULL_DIARY = {
  profile: { lastPeriodStart: "2026-03-14", cycleLength: 31, periodLength: 6, trackBBT: true },
  ownSymptoms: [{ label: "A symptom of my own" }],
  days: [{ date: "2026-03-14", flow: "medium", bbt: 36.79, weightKg: 63.43 }],
  pregnancies: [{ edd: "2026-12-01", status: "active" }],
  kicks: [{ id: "kicks", kickCount: 12 }],
  contractions: [{ id: "contractions", contractions: [{ durationSeconds: 45 }, { durationSeconds: 55 }] }],
  postpartum: [{ modeOfDelivery: "vaginal", status: "active" }],
  screenings: [{ instrument: "epds", score: 8 }],
};
