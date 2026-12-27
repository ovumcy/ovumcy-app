import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createInMemoryLocalDataKeyStore } from "../security/local-data-key-store";
import {
  createDefaultBootstrapState,
  type LocalAppStorage,
} from "../storage/local/storage-contract";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import { finishLocalAccountDeletion } from "../sync/account-deletion-service";
import { buildSyncSnapshot, encodeSyncSnapshot } from "../sync/sync-snapshot-service";
import { createNodeSqliteStorage } from "../test/create-node-sqlite-storage";
import { createWipeScopeSecretStoresMock } from "../test/secure-store-inventory";
import { completedCycleHistory } from "./__fixtures__/completed-cycles";
import { buildLocalExportArtifact, loadLocalExportState } from "./export-service";
import type { LocalReminderPlan } from "./local-reminder-plan-service";
import type { LocalReminderScheduler } from "./local-reminder-scheduler-contract";
import { rebuildLocalReminderScheduleFromStorage } from "./local-reminder-sync-service";
import { clearAllLocalSettingsData } from "./settings-danger-zone-service";

// The next period of the cycle started on 1 March is due on 29 March, so with
// three lead days its reminder comes on 26 March at 20:00.
const CYCLE_START = "2026-03-01";
const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute);
const PERIOD = "upcoming_period" as const;

function startOf(date: string): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), isPeriod: true, cycleStart: true };
}

// The phone: keeps what waits, shows what is due, and like the platform
// scheduler cancels everything before it schedules again.
function createPhone() {
  let waiting: { kind: LocalReminderPlan["kind"]; at: Date }[] = [];
  let isListReadable = true;
  let scheduling: "works" | "stops after the cancel" | "is denied" = "works";
  const scheduler: LocalReminderScheduler = {
    async sync(plans: readonly LocalReminderPlan[]) {
      waiting = [];
      if (scheduling === "is denied") {
        return "permission_denied";
      }
      if (scheduling === "stops after the cancel" && plans.length > 0) {
        throw new Error("stopped");
      }
      for (const plan of plans) {
        if (plan.trigger.type !== "once") {
          continue;
        }
        if ("alreadyShown" in plan) {
          continue;
        }
        waiting.push({ kind: plan.kind, at: plan.trigger.at });
      }
      return "scheduled";
    },
    async listWaitingKinds() {
      if (!isListReadable) {
        throw new Error("busy");
      }
      return new Set(waiting.map(({ kind }) => kind));
    },
  };
  return {
    scheduler,
    hideList() {
      isListReadable = false;
    },
    scheduling(next: typeof scheduling) {
      scheduling = next;
    },
    showDue(now: Date) {
      const due = waiting.filter((reminder) => reminder.at <= now);
      waiting = waiting.filter((reminder) => reminder.at > now);
      return due.length;
    },
    waitingAt: (kind: string = PERIOD) =>
      waiting.filter((reminder) => reminder.kind === kind).map((reminder) => reminder.at),
  };
}

async function setUp(
  storage: LocalAppStorage,
  profile: Partial<ProfileRecord> = {},
): Promise<ReturnType<typeof createPhone>> {
  await storage.writeProfileRecord({
    ...createDefaultProfileRecord(),
    upcomingPeriodReminderEnabled: true,
    ...profile,
  });
  for (const record of completedCycleHistory({ currentStart: CYCLE_START })) {
    await storage.writeDayLogRecord(record);
  }
  await storage.writeDayLogRecord(startOf(CYCLE_START));
  return createPhone();
}

const rebuild = (
  storage: LocalAppStorage,
  phone: ReturnType<typeof createPhone>,
  now: Date,
) => rebuildLocalReminderScheduleFromStorage(storage, phone.scheduler, { now });

async function change(storage: LocalAppStorage, profile: Partial<ProfileRecord>) {
  await storage.updateProfileRecord((stored) => ({ ...stored, ...profile }));
}

describe("a one-time reminder comes once", () => {
  it.each([
    [PERIOD, { upcomingPeriodReminderEnabled: true }],
    [
      "fertile_window" as const,
      { upcomingPeriodReminderEnabled: false, fertileWindowReminderEnabled: true },
    ],
  ])("is not planned again on the days after it was shown (%s)", async (kind, profile) => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage, profile);
    await rebuild(storage, phone, at(3, 9));
    const [ownTime] = phone.waitingAt(kind);
    expect(phone.showDue(ownTime!)).toBe(1);

    const nextMorning = new Date(ownTime!.getTime() + 13 * 60 * 60 * 1000);
    await expect(rebuild(storage, phone, nextMorning)).resolves.toBe("scheduled");
    await rebuild(storage, phone, new Date(nextMorning.getTime() + 60_000));
    expect(phone.waitingAt(kind)).toEqual([]);
  });

  it("plans the late reminder of a cycle logged after last cycle's was shown", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage, { reminderLeadDays: 14 });
    await rebuild(storage, phone, at(3, 9));
    expect(phone.waitingAt()).toEqual([at(15, 20)]);
    phone.showDue(at(15, 20));

    // The new period, logged some days late: its reminder's time has passed.
    await storage.writeDayLogRecord(startOf("2026-03-29"));
    const now = new Date(2026, 3, 14, 9);
    await rebuild(storage, phone, now);
    expect(phone.waitingAt()).toEqual([new Date(2026, 3, 14, 20)]);
  });

  it("comes after a rebuild that stopped between the cancel and the schedule", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    await rebuild(storage, phone, at(3, 9));
    phone.scheduling("stops after the cancel");
    await expect(rebuild(storage, phone, at(20, 9))).resolves.toBe("failed");
    expect(phone.waitingAt()).toEqual([]);

    phone.scheduling("works");
    await rebuild(storage, phone, at(27, 9));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
  });

  it("comes after the schedule was cleared for a failed read", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    await rebuild(storage, phone, at(3, 9));
    const failing = {
      ...storage,
      listDayLogRecordsInRange: () => Promise.reject(new Error("busy")),
    };
    await expect(rebuild(failing, phone, at(20, 9))).resolves.toBe("failed");
    expect(phone.waitingAt()).toEqual([]);

    await rebuild(storage, phone, at(27, 9));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
  });

  it("keeps a reminder that is due but not shown yet", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    await rebuild(storage, phone, at(3, 9));

    // Android may show an alarm some minutes late.
    await rebuild(storage, phone, at(26, 20, 5));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
    expect(phone.showDue(at(27, 20))).toBe(1);
    await rebuild(storage, phone, at(28, 9));
    expect(phone.waitingAt()).toEqual([]);
  });

  it.each<[string, (storage: LocalAppStorage, phone: ReturnType<typeof createPhone>) => Promise<unknown>]>([
    [
      "switched off",
      async (storage, phone) => {
        await change(storage, { upcomingPeriodReminderEnabled: false });
        await rebuild(storage, phone, at(27, 9));
        await change(storage, { upcomingPeriodReminderEnabled: true });
      },
    ],
    [
      "stopped half way",
      async (storage, phone) => {
        phone.scheduling("stops after the cancel");
        await rebuild(storage, phone, at(27, 9));
        phone.scheduling("works");
      },
    ],
  ])("keeps one planned anew because it was late, after a rebuild %s", async (_label, disturb) => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    await rebuild(storage, phone, at(3, 9));
    await rebuild(storage, phone, at(26, 20, 5));
    await disturb(storage, phone);
    await rebuild(storage, phone, at(27, 10));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
  });

  it("keeps a time moved to later the same day, and one moved to an hour already past", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    await rebuild(storage, phone, at(3, 9));
    await change(storage, { reminderTime: "21:00" });
    await rebuild(storage, phone, at(26, 19));
    expect(phone.waitingAt()).toEqual([at(26, 21)]);

    await change(storage, { reminderTime: "09:00" });
    await rebuild(storage, phone, at(26, 19, 5));
    expect(phone.waitingAt()).toEqual([at(27, 9)]);
  });

  it("gives a shown reminder a second one only when its new time is still ahead", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    await rebuild(storage, phone, at(3, 9));
    phone.showDue(at(26, 20));

    await change(storage, { reminderLeadDays: 2 });
    await rebuild(storage, phone, at(27, 21));
    expect(phone.waitingAt()).toEqual([]);
    await change(storage, { reminderLeadDays: 0 });
    await rebuild(storage, phone, at(27, 21));
    expect(phone.waitingAt()).toEqual([at(29, 20)]);
  });

  it("switched off and on comes if it was not shown, and stays silent if it was", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    const toggle = async (enabled: boolean, now: Date) => {
      await change(storage, { upcomingPeriodReminderEnabled: enabled });
      await rebuild(storage, phone, now);
    };
    await rebuild(storage, phone, at(3, 9));
    await toggle(false, at(20, 9));
    await expect(storage.readReminderMarks()).resolves.toEqual({});
    await toggle(true, at(27, 9));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);

    phone.showDue(at(27, 20));
    await toggle(false, at(28, 9));
    await toggle(true, at(28, 10));
    expect(phone.waitingAt()).toEqual([]);
  });

  it("forgets the marks while notifications are blocked", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    await rebuild(storage, phone, at(3, 9));
    phone.scheduling("is denied");
    await expect(rebuild(storage, phone, at(27, 9))).resolves.toBe("permission_denied");
    await expect(storage.readReminderMarks()).resolves.toEqual({});

    phone.scheduling("works");
    await rebuild(storage, phone, at(27, 10));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
  });

  it("runs overlapping rebuilds one after the other", async () => {
    const { storage } = createNodeSqliteStorage();
    const phone = await setUp(storage);
    const first = rebuild(storage, phone, at(3, 9));
    await change(storage, { upcomingPeriodReminderEnabled: false });
    await Promise.all([first, rebuild(storage, phone, at(3, 9))]);
    expect(phone.waitingAt()).toEqual([]);
    await expect(storage.readReminderMarks()).resolves.toEqual({});
  });
});

describe("a reminder mark that cannot be used plans the reminder", () => {
  async function shownThen(spoil: (phone: ReturnType<typeof createNodeSqliteStorage>) => void) {
    const disk = createNodeSqliteStorage();
    const phone = await setUp(disk.storage);
    await rebuild(disk.storage, phone, at(3, 9));
    phone.showDue(at(26, 20));
    spoil(disk);
    return { disk, phone };
  }

  it.each([
    ["missing", "DELETE FROM reminder_marks"],
    ["damaged", "UPDATE reminder_marks SET encrypted_payload = 'x' || encrypted_payload"],
    ["empty", "UPDATE reminder_marks SET encrypted_payload = ''"],
    [
      "of another kind",
      "UPDATE reminder_marks SET id = 'fertile_window' WHERE id = 'upcoming_period'",
    ],
  ])("%s", async (_label, statement) => {
    const { disk, phone } = await shownThen((spoiled) => spoiled.exec(statement));
    await rebuild(disk.storage, phone, at(27, 9));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);

    // The next launch removes a row that does not open and still has the diary.
    const reopened = disk.reopen();
    await expect(reopened.readDayLogRecord(CYCLE_START)).resolves.toMatchObject({
      cycleStart: true,
    });
    await expect(reopened.readUnreadableEntriesNotice()).resolves.toBeNull();
  });

  it("removes a damaged mark at launch, without a notice", async () => {
    const { disk } = await shownThen((spoiled) =>
      spoiled.exec("UPDATE reminder_marks SET encrypted_payload = 'x' || encrypted_payload"),
    );
    const reopened = disk.reopen();
    await expect(reopened.readReminderMarks()).resolves.toEqual({});
    await expect(reopened.readUnreadableEntriesNotice()).resolves.toBeNull();
    expect(disk.rows("reminder_marks")).toEqual([]);
  });

  it("not readable", async () => {
    const { disk, phone } = await shownThen(() => undefined);
    const refusing = {
      ...disk.storage,
      readReminderMarks: () => Promise.reject(new Error("busy")),
    };
    await rebuild(refusing, phone, at(27, 9));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
  });

  it("with a schedule that cannot be listed", async () => {
    const { disk, phone } = await shownThen(() => undefined);
    phone.hideList();
    await rebuild(disk.storage, phone, at(27, 9));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
  });

  it("not writable", async () => {
    const disk = createNodeSqliteStorage();
    const phone = await setUp(disk.storage);
    disk.failOn("reminder_marks");
    await expect(rebuild(disk.storage, phone, at(3, 9))).resolves.toBe("scheduled");
    expect(phone.waitingAt()).toEqual([at(26, 20)]);
  });

  it("neither readable nor removable", async () => {
    const { disk, phone } = await shownThen(() => undefined);
    disk.failOn("reminder_marks");
    await expect(rebuild(disk.storage, phone, at(27, 9))).resolves.toBe("scheduled");
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
  });

  it("not removable while notifications are blocked", async () => {
    const { disk, phone } = await shownThen((spoiled) => spoiled.failOn("DELETE FROM reminder"));
    phone.scheduling("is denied");
    await expect(rebuild(disk.storage, phone, at(27, 9))).resolves.toBe("permission_denied");
  });
});

describe("the reminder mark stays on the phone and goes with the diary", () => {
  const MARK = { cycleStart: CYCLE_START, plannedAt: at(26, 20).toISOString() };
  const secretStore = () => ({
    clearSyncSecrets: jest.fn().mockResolvedValue(undefined),
    readSyncSecrets: jest.fn().mockResolvedValue(null),
    writeSyncSecrets: jest.fn().mockResolvedValue(undefined),
  });

  async function marked() {
    const keyStore = createInMemoryLocalDataKeyStore();
    const disk = createNodeSqliteStorage(":memory:", keyStore);
    const phone = await setUp(disk.storage);
    await rebuild(disk.storage, phone, at(3, 9));
    await expect(disk.storage.readReminderMarks()).resolves.toEqual({ [PERIOD]: MARK });
    return { disk, keyStore, phone };
  }

  it("holds one encrypted row per kind and no readable date", async () => {
    const { disk, phone } = await marked();
    await rebuild(disk.storage, phone, at(4, 9));
    expect(disk.rows("reminder_marks")).toHaveLength(1);
    expect(JSON.stringify(disk.rows("reminder_marks"))).not.toContain("2026");
  });

  it("is removed by Clear all local data", async () => {
    const { disk } = await marked();
    await expect(
      clearAllLocalSettingsData(disk.storage, secretStore(), createWipeScopeSecretStoresMock()),
    ).resolves.toEqual({ ok: true });
    expect(disk.rows("reminder_marks")).toEqual([]);
  });

  it("is removed by account deletion", async () => {
    const { disk, phone } = await marked();
    await expect(
      finishLocalAccountDeletion(
        disk.storage,
        secretStore(),
        createWipeScopeSecretStoresMock(),
        phone.scheduler,
      ),
    ).resolves.toEqual({ ok: true });
    expect(disk.rows("reminder_marks")).toEqual([]);
  });

  it("is removed by the wipe after a lost key, also when it is the only row left", async () => {
    const { disk, keyStore } = await marked();
    for (const table of ["day_logs", "symptoms", "profile_settings", "bootstrap_state"]) {
      disk.exec(`DELETE FROM ${table}`);
    }
    disk.exec("DELETE FROM sync_preferences");
    disk.exec("DELETE FROM managed_billing_cache");
    await keyStore.clearLocalDataKey();
    await disk.reopen().readProfileRecord();
    expect(disk.rows("reminder_marks")).toEqual([]);
  });

  it.each([
    ["the phone's database", () => createNodeSqliteStorage().storage],
    ["the browser's memory", createVolatileWebAppStorage],
  ])("is not written after a wipe by a rebuild begun before it (%s)", async (_label, open) => {
    const storage = open();
    const epoch = storage.readLocalDataEpoch();
    await storage.writeReminderMark(PERIOD, MARK, epoch);
    await expect(storage.readReminderMarks()).resolves.toEqual({ [PERIOD]: MARK });
    await storage.clearAllLocalData();
    await storage.writeReminderMark(PERIOD, MARK, epoch);
    await expect(storage.readReminderMarks()).resolves.toEqual({});
  });

  it("is removed on request in the browser's memory", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeReminderMark(PERIOD, MARK, 0);
    await storage.writeReminderMark(PERIOD, null, 0);
    await expect(storage.readReminderMarks()).resolves.toEqual({});
  });

  it("goes with a sync restore, after which the reminder is planned once more", async () => {
    const { disk, phone } = await marked();
    phone.showDue(at(26, 20));
    const { storage } = disk;
    const [profile, dayLogs, symptomRecords] = await Promise.all([
      storage.readProfileRecord(),
      storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31"),
      storage.listSymptomRecords(),
    ]);
    await storage.replaceAllLocalData(() => ({
      bootstrapState: createDefaultBootstrapState(),
      profile,
      syncPreferences: createDefaultSyncPreferencesRecord(),
      symptomRecords,
      dayLogs,
      pregnancies: [],
      kickSessions: [],
      contractionSessions: [],
      postpartumRecords: [],
      screeningResponses: [],
    }));
    expect(disk.rows("reminder_marks")).toEqual([]);

    await rebuild(storage, phone, at(27, 9));
    expect(phone.waitingAt()).toEqual([at(27, 20)]);
    phone.showDue(at(27, 20));
    await rebuild(storage, phone, at(28, 9));
    expect(phone.waitingAt()).toEqual([]);
  });

  it("is in no backup, no export and no sync snapshot", async () => {
    const { storage } = (await marked()).disk;
    const read = jest.spyOn(storage, "readReminderMarks");
    const now = at(4, 9);
    const { state } = await loadLocalExportState(storage, now);
    const files = [
      await buildLocalExportArtifact(storage, state, "json", now),
      await buildLocalExportArtifact(storage, state, "csv", now),
    ].map((artifact) => JSON.stringify(artifact));
    const snapshot = await buildSyncSnapshot(storage, now);

    expect(Object.keys(snapshot).filter((key) => /remind|mark/i.test(key))).toEqual([]);
    for (const text of [...files, new TextDecoder().decode(encodeSyncSnapshot(snapshot))]) {
      expect(text).toContain(CYCLE_START);
      expect(text).not.toContain(MARK.plannedAt);
      expect(text).not.toMatch(/plannedAt|reminder_?marks/i);
    }
    expect(read).not.toHaveBeenCalled();
  });
});
