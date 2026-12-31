import { createEmptyDayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  importBackupEnvelope,
  parseImportEnvelope,
  previewImportBackupEnvelope,
  type ImportEnvelope,
} from "./import-service";
import { finishOnboarding, loadOnboardingScreenState } from "./onboarding-screen-service";

const NOW = new Date(2026, 2, 17);

const backupSettings: Partial<ProfileRecord> = {
  lastPeriodStart: "2026-02-20",
  cycleLength: 31,
  periodLength: 6,
  irregularCycle: true,
  usageGoal: "trying_to_conceive",
  trackBBT: true,
  themeOverride: "dark",
  screenCaptureProtectionEnabled: false,
  crisisContactName: "Mum",
  crisisContactPhone: "07700 900000",
  dailyLogReminderEnabled: true,
  reminderTime: "07:30",
};

function backup(profile: Partial<ProfileRecord> = backupSettings): ImportEnvelope {
  const parsed = parseImportEnvelope(
    JSON.stringify({
      app: "ovumcy",
      formatVersion: 4,
      exportedAt: "2026-03-01T10:00:00.000Z",
      symptoms: [],
      dayLogs: [{ ...createEmptyDayLogRecord("2026-02-20"), isPeriod: true, cycleStart: true }],
      profile: { ...createDefaultProfileRecord(), ...profile },
    }),
  );
  if (!parsed.ok) {
    throw new Error(parsed.errorCode);
  }
  return parsed.envelope;
}

// A phone set up in the app: a last period start is given, the rest is left as
// the setup proposes it unless `changed` says otherwise.
async function setUpDevice(changed: Partial<ProfileRecord> = {}) {
  const storage = createVolatileWebAppStorage();
  const loaded = await loadOnboardingScreenState(storage);
  if (loaded.kind !== "ready") {
    throw new Error("the device is set up already");
  }
  const finished = await finishOnboarding(
    storage,
    { ...loaded.state, selectedDate: "2026-03-10" },
    NOW,
  );
  expect(finished.ok).toBe(true);
  await storage.writeProfileRecord({ ...(await storage.readProfileRecord()), ...changed });
  return { storage, before: await storage.readProfileRecord() };
}

describe("settings of a backup on a device that went through setup", () => {
  it("says that they are on offer, and takes none without the choice", async () => {
    const { storage, before } = await setUpDevice();

    const preview = await previewImportBackupEnvelope(storage, backup());
    expect(preview).toMatchObject({
      profileRestored: false,
      settingsOnOffer: true,
      reminderSettingsAvailable: true,
      crisisContact: "Mum, 07700 900000",
    });

    const outcome = await importBackupEnvelope(storage, backup());
    expect(outcome.settingsTaken).toBe(false);
    expect(await storage.readProfileRecord()).toEqual(before);
  });

  it("takes them on the choice, without the reminders, the cycle start or the screen protection", async () => {
    const { storage, before } = await setUpDevice({ appLockEnabled: true });

    const outcome = await importBackupEnvelope(storage, backup(), { takeSettings: true });

    expect(outcome).toMatchObject({ settingsTaken: true, profileRestored: false });
    expect(await storage.readProfileRecord()).toEqual({
      ...before,
      cycleLength: 31,
      periodLength: 6,
      irregularCycle: true,
      usageGoal: "trying_to_conceive",
      trackBBT: true,
      themeOverride: "dark",
      crisisContactName: "Mum",
      crisisContactPhone: "07700 900000",
    });
    expect(before).toMatchObject({ lastPeriodStart: "2026-03-10", appLockEnabled: true });
  });

  it("never replaces what the person set, and takes settings that belong together only as one", async () => {
    const { storage, before } = await setUpDevice({
      cycleLength: 26,
      unpredictableCycle: true,
      themeOverride: "light",
      crisisContactPhone: "112",
      upcomingPeriodReminderEnabled: true,
    });

    const preview = await previewImportBackupEnvelope(storage, backup());
    expect(preview).toMatchObject({ crisisContact: "", reminderSettingsAvailable: false });

    await importBackupEnvelope(storage, backup(), { takeSettings: true, restoreReminders: true });
    expect(await storage.readProfileRecord()).toEqual({
      ...before,
      usageGoal: "trying_to_conceive",
      trackBBT: true,
    });
  });

  it("takes the reminders alone when only they are chosen", async () => {
    const { storage, before } = await setUpDevice();

    const outcome = await importBackupEnvelope(storage, backup(), { restoreReminders: true });

    expect(outcome.settingsTaken).toBe(true);
    expect(await storage.readProfileRecord()).toEqual({
      ...before,
      dailyLogReminderEnabled: true,
      reminderTime: "07:30",
    });
  });

  it.each([
    ["holds the settings of this device", {}],
    [
      "differs only in the cycle start, the screen protection and a closed notice",
      {
        lastPeriodStart: "2026-02-20",
        screenCaptureProtectionEnabled: false,
        dismissedOnboardingHelperNoticeKey: "onboarding_day1_tip_notice_v1" as const,
      },
    ],
  ])("offers nothing when the file %s", async (_label, profile) => {
    const { storage, before } = await setUpDevice();

    expect(await previewImportBackupEnvelope(storage, backup(profile))).toMatchObject({
      settingsOnOffer: false,
      reminderSettingsAvailable: false,
      crisisContact: "",
    });
    const outcome = await importBackupEnvelope(storage, backup(profile), { takeSettings: true });
    expect(outcome.settingsTaken).toBe(false);
    expect(await storage.readProfileRecord()).toEqual(before);
  });

  it("takes nothing a second time", async () => {
    const { storage } = await setUpDevice();
    const chosen = { takeSettings: true, restoreReminders: true };
    await importBackupEnvelope(storage, backup(), chosen);
    const after = await storage.readProfileRecord();

    expect((await previewImportBackupEnvelope(storage, backup())).settingsOnOffer).toBe(false);
    expect((await importBackupEnvelope(storage, backup(), chosen)).settingsTaken).toBe(false);
    expect(await storage.readProfileRecord()).toEqual(after);
  });

  it("names the contact that an untouched device takes with the profile", async () => {
    const storage = createVolatileWebAppStorage();
    expect(await previewImportBackupEnvelope(storage, backup())).toMatchObject({
      profileRestored: true,
      settingsOnOffer: false,
      crisisContact: "Mum, 07700 900000",
    });
  });
});
