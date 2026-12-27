import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { STORED_CYCLE_START_REPOINT_TIMEOUT_MS, runAppLaunchTasks } from "./app-launch-tasks";
import { cleanupStaleExportArtifacts } from "./export-artifact-cleanup";
import { handOffOwedCloudPurchasesAtLaunch } from "./cloud-purchase-handoff-service";
import { settleBegunModulePurchaseAtLaunch } from "./pregnancy-begun-purchase-service";
import type { SyncSecretStore } from "../security/sync-secret-store";

jest.mock("./export-artifact-cleanup", () => ({
  cleanupStaleExportArtifacts: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("./cloud-purchase-handoff-service", () => ({
  handOffOwedCloudPurchasesAtLaunch: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("./pregnancy-begun-purchase-service", () => ({
  settleBegunModulePurchaseAtLaunch: jest.fn().mockResolvedValue(undefined),
}));

const mockModuleCheck = jest.mocked(settleBegunModulePurchaseAtLaunch);
const mockCleanup = jest.mocked(cleanupStaleExportArtifacts);
const mockLaunchHandoff = jest.mocked(handOffOwedCloudPurchasesAtLaunch);

function createScheduler() {
  return { sync: jest.fn().mockResolvedValue("scheduled") };
}

describe("runAppLaunchTasks", () => {
  beforeEach(() => {
    mockCleanup.mockReset();
    mockCleanup.mockResolvedValue(undefined);
    mockLaunchHandoff.mockClear();
    mockModuleCheck.mockClear();
  });

  it("sweeps stale export artifacts and rebuilds the reminder schedule once", async () => {
    const scheduler = createScheduler();
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        dailyLogReminderEnabled: false,
        languageOverride: "en",
      }),
    });

    await runAppLaunchTasks(storage, scheduler);

    expect(mockCleanup).toHaveBeenCalledTimes(1);
    // Once for the stored cycle-start repoint, once for the rebuild.
    expect(storage.readProfileRecord).toHaveBeenCalledTimes(2);
    // Every toggle off: the rebuild clears the schedule.
    expect(scheduler.sync).toHaveBeenCalledTimes(1);
    expect(scheduler.sync).toHaveBeenCalledWith([]);
  });

  it("settles the profile gate only after the repoint has written the profile", async () => {
    let stored: ProfileRecord = createDefaultProfileRecord();
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn(async () => stored),
      writeProfileRecord: jest.fn(async (profile) => {
        await Promise.resolve();
        stored = profile;
      }),
    });
    const seenAtSettle: unknown[] = [];

    await runAppLaunchTasks(storage, createScheduler(), () => {
      seenAtSettle.push(stored.storedCycleStartRepointVersion);
    });

    expect(seenAtSettle).toHaveLength(1);
    expect(seenAtSettle[0]).toBeDefined();
  });

  it("settles the profile gate and still loads when the repoint fails", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockRejectedValue(new Error("locked")),
    });
    const onSettled = jest.fn();

    await expect(
      runAppLaunchTasks(storage, createScheduler(), onSettled),
    ).resolves.toBeUndefined();

    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it("settles the profile gate, sweeps and rebuilds when the repoint hangs past the timeout", async () => {
    jest.useFakeTimers();
    try {
      let profileReads = 0;
      const storage = createLocalAppStorageMock({
        readProfileRecord: jest.fn(() => {
          profileReads += 1;
          return profileReads === 1
            ? new Promise<ProfileRecord>(() => undefined)
            : Promise.resolve({ ...createDefaultProfileRecord(), dailyLogReminderEnabled: false });
        }),
      });
      const scheduler = createScheduler();
      const onSettled = jest.fn();

      const launch = runAppLaunchTasks(storage, scheduler, onSettled);
      await jest.advanceTimersByTimeAsync(STORED_CYCLE_START_REPOINT_TIMEOUT_MS - 1);
      expect(onSettled).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);
      await launch;

      expect(onSettled).toHaveBeenCalledTimes(1);
      expect(mockCleanup).toHaveBeenCalledTimes(1);
      expect(scheduler.sync).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("writes nothing when a timed-out repoint finishes late", async () => {
    jest.useFakeTimers();
    try {
      let finishRead: (records: never[]) => void = () => undefined;
      const storage = createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue({
          ...createDefaultProfileRecord(),
          dailyLogReminderEnabled: false,
        }),
        listDayLogRecordsInRange: jest
          .fn()
          .mockImplementationOnce(
            () => new Promise<never[]>((resolve) => {
              finishRead = resolve;
            }),
          )
          .mockResolvedValue([]),
        writeProfileRecord: jest.fn().mockResolvedValue(undefined),
      });

      const launch = runAppLaunchTasks(storage, createScheduler());
      await jest.advanceTimersByTimeAsync(STORED_CYCLE_START_REPOINT_TIMEOUT_MS);
      finishRead([]);
      await launch;
      await jest.advanceTimersByTimeAsync(0);

      expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("still rebuilds the schedule when the artifact sweep fails", async () => {
    mockCleanup.mockRejectedValue(new Error("cache unavailable"));
    const scheduler = createScheduler();
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({ languageOverride: "en" }),
    });

    await expect(runAppLaunchTasks(storage, scheduler)).resolves.toBeUndefined();

    expect(scheduler.sync).toHaveBeenCalledTimes(1);
  });

  it("resolves without throwing when the stored profile cannot be read", async () => {
    const scheduler = createScheduler();
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockRejectedValue(new Error("locked")),
    });

    await expect(runAppLaunchTasks(storage, scheduler)).resolves.toBeUndefined();

    expect(mockCleanup).toHaveBeenCalledTimes(1);
    expect(scheduler.sync).not.toHaveBeenCalled();
  });

  it("runs the owed-handoff check after the rebuild under the secret store", async () => {
    const scheduler = createScheduler();
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({ languageOverride: "en" }),
    });
    const secretStore = { readSyncSecrets: jest.fn() } as unknown as SyncSecretStore;

    await runAppLaunchTasks(storage, scheduler, undefined, secretStore);

    expect(mockLaunchHandoff).toHaveBeenCalledTimes(1);
    expect(mockLaunchHandoff).toHaveBeenCalledWith({ storage, secretStore });
    expect(mockLaunchHandoff.mock.invocationCallOrder[0]).toBeGreaterThan(
      scheduler.sync.mock.invocationCallOrder[0]!,
    );
  });

  it("follows a begun module purchase after the rebuild, with or without a secret store", async () => {
    const scheduler = { sync: jest.fn().mockRejectedValue(new Error("scheduler down")) };
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({ languageOverride: "en" }),
    });

    await runAppLaunchTasks(storage, scheduler);

    expect(mockModuleCheck).toHaveBeenCalledTimes(1);
    expect(mockModuleCheck).toHaveBeenCalledWith(storage);
    expect(mockModuleCheck.mock.invocationCallOrder[0]).toBeGreaterThan(
      scheduler.sync.mock.invocationCallOrder[0]!,
    );
  });

  it("still runs the owed-handoff check when the rebuild fails", async () => {
    const scheduler = { sync: jest.fn().mockRejectedValue(new Error("scheduler down")) };
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        dailyLogReminderEnabled: true,
        languageOverride: "en",
      }),
    });
    const secretStore = { readSyncSecrets: jest.fn() } as unknown as SyncSecretStore;

    await runAppLaunchTasks(storage, scheduler, undefined, secretStore).catch(() => undefined);

    expect(mockLaunchHandoff).toHaveBeenCalledTimes(1);
  });

  it("runs no handoff check without a secret store", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({ languageOverride: "en" }),
    });

    await runAppLaunchTasks(storage, createScheduler());

    expect(mockLaunchHandoff).not.toHaveBeenCalled();
  });
});
