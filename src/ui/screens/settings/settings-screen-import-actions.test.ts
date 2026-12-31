import { createEmptyDayLogRecord } from "../../../models/day-log";
import type { PartnerShareSecretStore } from "../../../security/partner-share-secret-store";
import { createDefaultProfileRecord } from "../../../models/profile";
import { loadSettingsScreenState } from "../../../services/settings-state-service";
import {
  buildSettingsViewData,
  type LoadedSettingsState,
} from "../../../services/settings-view-service";
import { createVolatileWebAppStorage } from "../../../storage/local/volatile-web-app-storage";
import { createSettingsStorageMock } from "../../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../../test/create-sync-secret-store-mock";
import { pushPartnerProjectionInBackground } from "../pregnancy/push-partner-projection-in-background";
import {
  runConfirmImportAction,
  runPickImportFileAction,
  withRestoreReminders,
  withTakeSettings,
  type PendingImportPreview,
} from "./settings-screen-import-actions";

jest.mock("../pregnancy/push-partner-projection-in-background", () => ({
  pushPartnerProjectionInBackground: jest.fn(),
}));

const mockPushPartnerProjection = jest.mocked(pushPartnerProjectionInBackground);
const now = new Date(2026, 2, 17);
const viewData = buildSettingsViewData(now, "en");

const backupJSON = JSON.stringify({
  app: "ovumcy",
  formatVersion: 1,
  exportedAt: "2026-03-18T10:00:00.000Z",
  preset: "all",
  range: { fromDate: null, toDate: null },
  summary: { totalEntries: 1, hasData: true, dateFrom: "2026-02-01", dateTo: "2026-02-01" },
  symptoms: [],
  dayLogs: [{ ...createEmptyDayLogRecord("2026-02-01"), isPeriod: true, flow: "medium" }],
});

function createContext() {
  const storage = createSettingsStorageMock();
  const context = {
    effectiveNow: now,
    reminderNow: now,
    reminderScheduler: { sync: jest.fn().mockResolvedValue("scheduled") },
    importFilePickerClient: {
      pick: jest.fn().mockResolvedValue({ status: "picked", content: backupJSON }),
    },
    partnerShareSecretStore: {} as PartnerShareSecretStore,
    resetImportMessages: jest.fn(),
    setImportErrorMessage: jest.fn(),
    setImportStatusMessage: jest.fn(),
    setImportStatusTone: jest.fn(),
    setIsImporting: jest.fn(),
    setPendingImportPreview: jest.fn(),
    setState: jest.fn(),
    storage,
    syncProfilePreferences: jest.fn(),
    syncSecretStore: createSyncSecretStoreMock(),
    viewData,
  };
  return { context, storage };
}

async function loadReadyState(): Promise<LoadedSettingsState> {
  return loadSettingsScreenState(
    createSettingsStorageMock(),
    createSyncSecretStoreMock(),
    now,
  );
}

function calledMutators(storage: object): string[] {
  return Object.entries(storage)
    .filter(
      ([name, fn]) =>
        /^(write|delete|clear)/.test(name) &&
        jest.isMockFunction(fn) &&
        fn.mock.calls.length > 0,
    )
    .map(([name]) => name);
}

describe("offline JSON restore gates", () => {
  beforeEach(() => {
    mockPushPartnerProjection.mockReset();
  });

  it("writes nothing while previewing a picked file and hands the envelope to the confirm step", async () => {
    const { context, storage } = createContext();

    await runPickImportFileAction(context);

    expect(calledMutators(storage)).toEqual([]);
    expect(context.setImportErrorMessage).not.toHaveBeenCalled();
    const pending = context.setPendingImportPreview.mock.calls.at(-1)?.[0] as
      | PendingImportPreview
      | null;
    expect(pending?.outcome.dayLogsAdded).toBe(1);
  });

  it("writes only when the confirm step runs on the previewed envelope", async () => {
    const { context, storage } = createContext();
    await runPickImportFileAction(context);
    const pending = context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();

    await runConfirmImportAction(context, await loadReadyState(), pending);

    expect(storage.writeDayLogRecord).toHaveBeenCalledTimes(1);
    expect(context.setPendingImportPreview).toHaveBeenLastCalledWith(null);
  });

  it("pushes the partner projection after an applied import, a failed one included", async () => {
    const applied = createContext();
    await runPickImportFileAction(applied.context);
    const appliedPending = applied.context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
    await runConfirmImportAction(applied.context, await loadReadyState(), appliedPending);

    expect(mockPushPartnerProjection).toHaveBeenCalledTimes(1);
    expect(mockPushPartnerProjection).toHaveBeenCalledWith(
      applied.storage,
      applied.context.syncSecretStore,
      applied.context.partnerShareSecretStore,
      now,
    );

    mockPushPartnerProjection.mockReset();
    const failed = createContext();
    await runPickImportFileAction(failed.context);
    const failedPending = failed.context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
    jest.mocked(failed.storage.writeDayLogRecord).mockRejectedValue(new Error("disk full"));
    await runConfirmImportAction(failed.context, await loadReadyState(), failedPending);

    expect(failed.context.setImportErrorMessage).toHaveBeenCalled();
    expect(mockPushPartnerProjection).toHaveBeenCalledTimes(1);
  });

  it("refreshes the preview instead of applying when the device changed after it", async () => {
    const { context, storage } = createContext();
    await runPickImportFileAction(context);
    const pending = context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
    jest.mocked(storage.readStoredDayLogRecord).mockResolvedValue({
      ...createEmptyDayLogRecord("2026-02-01"),
      isPeriod: true,
      flow: "light",
    });

    await runConfirmImportAction(context, await loadReadyState(), pending);

    expect(calledMutators(storage)).toEqual([]);
    expect(context.reminderScheduler.sync).not.toHaveBeenCalled();
    expect(mockPushPartnerProjection).not.toHaveBeenCalled();
    const refreshed = context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
    expect(refreshed.outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
    expect(refreshed.envelope).toBe(pending.envelope);
    expect(context.setImportErrorMessage).toHaveBeenLastCalledWith(
      viewData.import.previewChanged,
    );
  });

  it("starts every preview with the reminder opt-in off and applies the opt-in the user chose", async () => {
    const { context, storage } = createContext();
    jest.mocked(storage.readProfileRecord).mockResolvedValue(createDefaultProfileRecord());
    jest.mocked(storage.readDayLogSummary).mockResolvedValue({
      totalEntries: 0,
      hasData: false,
      dateFrom: null,
      dateTo: null,
    });
    const backupWithReminders = JSON.stringify({
      ...JSON.parse(backupJSON),
      dayLogs: [],
      profile: {
        ...createDefaultProfileRecord(),
        cycleLength: 31,
        dailyLogReminderEnabled: true,
      },
    });
    context.importFilePickerClient.pick.mockResolvedValue({
      status: "picked",
      content: backupWithReminders,
    });
    await runPickImportFileAction(context);
    const pending = context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
    expect(pending.restoreReminders).toBe(false);
    expect(pending.outcome.reminderSettingsAvailable).toBe(true);

    await runConfirmImportAction(context, await loadReadyState(), {
      ...pending,
      restoreReminders: true,
    });

    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({ cycleLength: 31, dailyLogReminderEnabled: true }),
    );
  });

  it("starts with the settings opt-in off, and applies the taken theme and language at once", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-10",
    });
    const context = { ...createContext().context, storage };
    context.importFilePickerClient.pick.mockResolvedValue({
      status: "picked",
      content: JSON.stringify({
        ...JSON.parse(backupJSON),
        dayLogs: [],
        profile: {
          ...createDefaultProfileRecord(),
          cycleLength: 31,
          themeOverride: "dark",
          languageOverride: "fr",
        },
      }),
    });
    await runPickImportFileAction(context);
    const pending = context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
    expect(pending.takeSettings).toBe(false);
    expect(pending.outcome.settingsOnOffer).toBe(true);

    await runConfirmImportAction(context, await loadReadyState(), {
      ...pending,
      takeSettings: true,
    });

    expect(await storage.readProfileRecord()).toMatchObject({
      lastPeriodStart: "2026-03-10",
      cycleLength: 31,
    });
    expect(context.setState).toHaveBeenLastCalledWith(
      expect.objectContaining({ cycleValues: expect.objectContaining({ cycleLength: 31 }) }),
    );
    expect(context.syncProfilePreferences).toHaveBeenCalledWith(
      expect.objectContaining({ themeOverride: "dark", languageOverride: "fr" }),
    );
  });
});

describe("reminder rebuild after a JSON import", () => {
  async function pickPending(context: ReturnType<typeof createContext>["context"]) {
    await runPickImportFileAction(context);
    return context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
  }

  it("rebuilds the schedule from storage after the confirmed import, not during the preview", async () => {
    const { context, storage } = createContext();
    const pending = await pickPending(context);
    expect(context.reminderScheduler.sync).not.toHaveBeenCalled();

    jest.mocked(storage.readProfileRecord).mockResolvedValue({
      ...(await storage.readProfileRecord()),
      dailyLogReminderEnabled: true,
      reminderTime: "20:15",
    });
    await runConfirmImportAction(context, await loadReadyState(), pending);

    expect(context.reminderScheduler.sync).toHaveBeenCalledTimes(1);
    expect(context.reminderScheduler.sync).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: "daily_log",
        trigger: { type: "daily", hour: 20, minute: 15 },
      }),
    ]);
  });

  it("still rebuilds when the import fails part-way", async () => {
    const { context, storage } = createContext();
    const pending = await pickPending(context);
    jest.mocked(storage.writeDayLogRecord).mockRejectedValueOnce(new Error("disk full"));

    await runConfirmImportAction(context, await loadReadyState(), pending);

    expect(context.setImportErrorMessage).toHaveBeenLastCalledWith(
      context.viewData.import.errors.importInterrupted,
    );
    expect(context.reminderScheduler.sync).toHaveBeenCalledTimes(1);
  });

  it("does not speak of added entries when the import fails before its first write", async () => {
    const { context, storage } = createContext();
    const pending = await pickPending(context);
    jest.mocked(storage.readStoredDayLogRecord).mockRejectedValueOnce(new Error("disk error"));

    await runConfirmImportAction(context, await loadReadyState(), pending);

    expect(context.setImportErrorMessage).toHaveBeenLastCalledWith(
      context.viewData.import.errors.importFailed,
    );
    expect(calledMutators(storage)).toEqual([]);
  });
});

describe("withRestoreReminders", () => {
  it("sets the opt-in on the pending preview and keeps the previewed envelope", () => {
    const pending = {
      envelope: {},
      outcome: {},
      restoreReminders: false,
    } as unknown as PendingImportPreview;

    expect(withRestoreReminders(pending, true)).toEqual({
      ...pending,
      restoreReminders: true,
    });
  });

  it("stays empty when no preview is pending", () => {
    expect(withRestoreReminders(null, true)).toBeNull();
  });
});

describe("a backup's settings on a device that was set up", () => {
  it.each([true, false])(
    "are no part left out once the choice is made (taken: %p)",
    async (takeSettings) => {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord({
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-03-10",
      });
      const context = { ...createContext().context, storage };
      context.importFilePickerClient.pick.mockResolvedValue({
        status: "picked",
        content: JSON.stringify({
          ...JSON.parse(backupJSON),
          profile: { ...createDefaultProfileRecord(), trackBBT: true },
        }),
      });
      await runPickImportFileAction(context);
      const pending = context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
      expect(pending.outcome.settingsOnOffer).toBe(true);

      await runConfirmImportAction(context, await loadReadyState(), { ...pending, takeSettings });

      expect(context.setImportStatusTone).toHaveBeenLastCalledWith("success");
    },
  );
});

describe("unsaved settings edits when a backup's settings are taken", () => {
  it("keeps the edits and shows the taken values beside them", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-10",
    });
    const context = { ...createContext().context, storage };
    context.importFilePickerClient.pick.mockResolvedValue({
      status: "picked",
      content: JSON.stringify({
        ...JSON.parse(backupJSON),
        dayLogs: [],
        profile: { ...createDefaultProfileRecord(), usageGoal: "trying_to_conceive", trackBBT: true },
      }),
    });
    await runPickImportFileAction(context);
    const pending = context.setPendingImportPreview.mock.calls.at(-1)?.[0] as PendingImportPreview;
    const loaded = await loadSettingsScreenState(storage, createSyncSecretStoreMock(), now);

    await runConfirmImportAction(
      context,
      {
        ...loaded,
        cycleValues: { ...loaded.cycleValues, cycleLength: 33 },
        interfaceValues: { ...loaded.interfaceValues, screenCaptureProtectionEnabled: false },
      },
      { ...pending, takeSettings: true },
    );

    // The running app follows what is stored, not the edit.
    expect(context.syncProfilePreferences).toHaveBeenCalledWith(
      expect.objectContaining({ screenCaptureProtectionEnabled: true }),
    );

    const next = context.setState.mock.calls.at(-1)?.[0] as LoadedSettingsState;
    expect(next.cycleValues).toMatchObject({ cycleLength: 33, usageGoal: "trying_to_conceive" });
    expect(next.trackingValues.trackBBT).toBe(true);
    expect(next.profile.cycleLength).toBe(28);
  });
});

describe("withTakeSettings", () => {
  it("sets the opt-in on the pending preview, and stays empty when none is pending", () => {
    const pending = {
      envelope: {},
      outcome: {},
      restoreReminders: true,
      takeSettings: false,
    } as unknown as PendingImportPreview;

    expect(withTakeSettings(pending, true)).toEqual({ ...pending, takeSettings: true });
    expect(withTakeSettings(null, true)).toBeNull();
  });
});
