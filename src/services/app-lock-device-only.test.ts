import { createEmptyDayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  restoreSyncSnapshot,
} from "../sync/sync-snapshot-service";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import { saveAppLockEnabled } from "./app-lock-setting-service";
import { buildLocalExportArtifact, loadLocalExportState } from "./export-service";
import { importBackupEnvelope } from "./import-service";

const NOW = new Date("2026-05-20T08:00:00.000Z");
const reminderScheduler = { sync: jest.fn().mockResolvedValue("scheduled") };

async function lockedStorageWithData() {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({
    ...(await storage.readProfileRecord()),
    lastPeriodStart: "2026-05-01",
    appLockEnabled: true,
  });
  await storage.writeDayLogRecord({
    ...createEmptyDayLogRecord("2026-05-01"),
    isPeriod: true,
    cycleStart: true,
  });
  return storage;
}

describe("app lock is a setting of this device only", () => {
  it("saves the flag onto the stored profile without touching other fields", async () => {
    const storage = await lockedStorageWithData();

    await saveAppLockEnabled(storage, false);

    const profile = await storage.readProfileRecord();
    expect(profile.appLockEnabled).toBe(false);
    expect(profile.lastPeriodStart).toBe("2026-05-01");
  });

  it("leaves the flag out of the JSON export", async () => {
    const storage = await lockedStorageWithData();
    const loaded = await loadLocalExportState(storage, new Date(2026, 4, 20));
    if (loaded.errorCode) {
      throw new Error(`unexpected export error ${loaded.errorCode}`);
    }

    const result = await buildLocalExportArtifact(storage, loaded.state, "json", NOW);
    if (!result.ok || typeof result.artifact.content !== "string") {
      throw new Error("expected a JSON artifact");
    }

    const payload = JSON.parse(result.artifact.content);
    expect(payload.profile).not.toHaveProperty("appLockEnabled");
    expect(payload.profile.lastPeriodStart).toBe("2026-05-01");
  });

  it("leaves the flag out of the sync snapshot", async () => {
    const storage = await lockedStorageWithData();

    const snapshot = await buildSyncSnapshot(storage, NOW);

    expect(snapshot.profile).not.toHaveProperty("appLockEnabled");
  });

  it("keeps the device's own lock through a sync restore and ignores one in the snapshot", async () => {
    const source = createVolatileWebAppStorage();
    await source.writeProfileRecord({
      ...(await source.readProfileRecord()),
      lastPeriodStart: "2026-05-01",
    });
    const snapshot = decodeSyncSnapshot(encodeSyncSnapshot(await buildSyncSnapshot(source, NOW)));

    const lockedTarget = await lockedStorageWithData();
    await restoreSyncSnapshot(
      lockedTarget,
      snapshot,
      createDefaultSyncPreferencesRecord(),
      reminderScheduler,
    );
    expect((await lockedTarget.readProfileRecord()).appLockEnabled).toBe(true);

    const openTarget = createVolatileWebAppStorage();
    await restoreSyncSnapshot(
      openTarget,
      { ...snapshot, profile: { ...snapshot.profile, appLockEnabled: true } },
      createDefaultSyncPreferencesRecord(),
      reminderScheduler,
    );
    expect((await openTarget.readProfileRecord()).appLockEnabled).toBeUndefined();
  });

  it("never takes the flag from a JSON backup and keeps the device's own", async () => {
    const envelope = {
      profile: {
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-05-01",
        cycleLength: 30,
        appLockEnabled: true,
      },
      dayLogs: [],
      symptoms: [],
    } as unknown as Parameters<typeof importBackupEnvelope>[1];

    const fresh = createVolatileWebAppStorage();
    await importBackupEnvelope(fresh, envelope);
    const freshProfile = await fresh.readProfileRecord();
    expect(freshProfile.cycleLength).toBe(30);
    expect(freshProfile.appLockEnabled).toBeUndefined();

    const locked = createVolatileWebAppStorage();
    await locked.writeProfileRecord({
      ...(await locked.readProfileRecord()),
      appLockEnabled: true,
    });
    await importBackupEnvelope(locked, {
      ...envelope,
      profile: { ...envelope.profile, appLockEnabled: false },
    } as unknown as Parameters<typeof importBackupEnvelope>[1]);
    const lockedProfile = await locked.readProfileRecord();
    expect(lockedProfile.cycleLength).toBe(30);
    expect(lockedProfile.appLockEnabled).toBe(true);
  });
});
