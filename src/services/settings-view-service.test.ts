import { Platform } from "react-native";

import { createEmptyDayLogRecord } from "../models/day-log";
import type { ExportBackupEnvelope } from "../models/export";
import { createDefaultProfileRecord } from "../models/profile";
import { createDefaultSymptomRecords } from "../models/symptom";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import type { ImportOutcome } from "./import-service";
import {
  buildSettingsDirtyState,
  buildSettingsFlowPresentationState,
  buildSettingsHubNavigation,
  buildSettingsImportPreviewViewData,
  buildSettingsImportResultMessage,
  buildSettingsSyncSummary,
  buildSettingsViewData,
  createEmptySettingsManagedPremiumAccess,
  createLoadedSettingsState,
  formatRestoredStatus,
  revertLoadedSettingsDraftValues,
} from "./settings-view-service";

describe("settings view service", () => {
  it("exposes all supported interface languages in settings options", () => {
    const viewData = buildSettingsViewData(new Date(2026, 2, 22), "en");

    expect(viewData.interface.languageOptions).toEqual([
      { value: "en", label: "English" },
      { value: "ru", label: "Русский" },
      { value: "es", label: "Español" },
      { value: "de", label: "Deutsch" },
      { value: "fr", label: "Français" },
      { value: "it", label: "Italiano" },
      { value: "da", label: "Dansk" },
      { value: "ms", label: "Bahasa Melayu" },
    ]);
  });

  it("offers a Prefer-not-to-say age option first and localizes it per locale", () => {
    const en = buildSettingsViewData(new Date(2026, 2, 22), "en");
    expect(en.ageGroup.options).toEqual([
      { value: "", label: "Prefer not to say" },
      { value: "under_40", label: "Under 40" },
      { value: "age_40_45", label: "40-44" },
      { value: "age_45_plus", label: "45+" },
    ]);
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "ru").ageGroup.options[0],
    ).toEqual({ value: "", label: "Не указывать" });
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "fr").ageGroup.options[0],
    ).toEqual({ value: "", label: "Préfère ne pas répondre" });
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "de").ageGroup.options[0],
    ).toEqual({ value: "", label: "Keine Angabe" });
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "es").ageGroup.options[0],
    ).toEqual({ value: "", label: "Prefiero no decirlo" });
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "it").ageGroup.options[0],
    ).toEqual({ value: "", label: "Preferisco non indicarlo" });
  });

  it("offers Sunday and Monday as the first-day-of-week options, localized per locale", () => {
    const en = buildSettingsViewData(new Date(2026, 2, 22), "en");
    expect(en.interface.firstDayOfWeekLabel).toBe("First day of the week");
    expect(en.interface.firstDayOfWeekOptions).toEqual([
      { value: 0, label: "Sunday" },
      { value: 1, label: "Monday" },
    ]);
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "ru").interface
        .firstDayOfWeekOptions,
    ).toEqual([
      { value: 0, label: "Воскресенье" },
      { value: 1, label: "Понедельник" },
    ]);
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "de").interface
        .firstDayOfWeekLabel,
    ).toBe("Erster Tag der Woche");
  });

  it("offers light, dark, and system as the three theme options", () => {
    const viewData = buildSettingsViewData(new Date(2026, 2, 22), "en");

    expect(viewData.interface.themeOptions).toEqual([
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
      { value: "system", label: "System" },
    ]);
  });

  it("localizes the system theme option label per locale", () => {
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "ru").interface.themeOptions,
    ).toContainEqual({ value: "system", label: "Системная" });
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "de").interface.themeOptions,
    ).toContainEqual({ value: "system", label: "System" });
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "fr").interface.themeOptions,
    ).toContainEqual({ value: "system", label: "Système" });
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "es").interface.themeOptions,
    ).toContainEqual({ value: "system", label: "Sistema" });
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "it").interface.themeOptions,
    ).toContainEqual({ value: "system", label: "Sistema" });
  });

  it("builds localized interface copy for German and French", () => {
    expect(buildSettingsViewData(new Date(2026, 2, 22), "de").interface.title).toBe(
      "Oberfläche",
    );
    expect(buildSettingsViewData(new Date(2026, 2, 22), "fr").interface.title).toBe(
      "Interface",
    );
    expect(
      buildSettingsViewData(new Date(2026, 2, 22), "ru").interface
        .screenCaptureProtectionLabel,
    ).toBe("Защита скриншотов");
  });

  it("builds every hub navigation row from the section copy", () => {
    const viewData = buildSettingsViewData(new Date(2026, 2, 22), "en");

    const rows = buildSettingsHubNavigation(viewData);

    expect(rows.cycle).toEqual({
      key: "cycle",
      title: viewData.cycle.title,
      description: viewData.cycle.subtitle,
    });
    expect(rows.symptoms).toEqual({
      key: "symptoms",
      title: viewData.symptoms.title,
      description: viewData.symptoms.subtitle,
    });
    expect(rows.tracking).toEqual({
      key: "tracking",
      title: viewData.tracking.title,
      description: viewData.tracking.subtitle,
    });
    expect(rows.reminders).toEqual({
      key: "reminders",
      title: viewData.reminders.title,
      description: viewData.reminders.subtitle,
    });
    expect(rows.interface).toEqual({
      key: "interface",
      title: viewData.interface.title,
      description: viewData.interface.subtitle,
    });
    expect(rows.data).toEqual({
      key: "data",
      title: viewData.export.title,
      description: viewData.export.subtitle,
    });
    expect(rows.import).toEqual({
      key: "import",
      title: viewData.import.title,
      description: viewData.import.subtitle,
    });
    expect(rows.danger).toEqual({
      key: "danger",
      title: viewData.danger.title,
      description: viewData.danger.subtitle,
    });
  });

  it("localizes hub navigation rows through the same settings copy catalogs", () => {
    const rows = buildSettingsHubNavigation(
      buildSettingsViewData(new Date(2026, 2, 22), "ru"),
    );

    expect(rows.cycle.title).toBe("Параметры цикла");
    expect(rows.data.title).toBe("Экспорт данных");
    expect(rows.danger.title).toBe("Опасная зона");
  });

  it("builds export and symptom presentation state outside UI components", () => {
    const profile = createDefaultProfileRecord();
    const syncPreferences = createDefaultSyncPreferencesRecord();
    const state = createLoadedSettingsState(
      profile,
      syncPreferences,
      false,
      false,
      [
        ...createDefaultSymptomRecords(),
        {
          id: "jaw_pain",
          slug: "jaw-pain",
          label: "Jaw pain",
          icon: "🔥",
          color: "#E8799F",
          isArchived: true,
          isDefault: false,
          sortOrder: 99,
        },
      ],
      {
        values: {
          preset: "all",
          fromDate: "2026-03-01",
          toDate: "2026-03-10",
        },
        availableSummary: {
          totalEntries: 3,
          hasData: true,
          dateFrom: "2026-03-01",
          dateTo: "2026-03-10",
        },
        summary: {
          totalEntries: 3,
          hasData: true,
          dateFrom: "2026-03-01",
          dateTo: "2026-03-10",
        },
        bounds: {
          minDate: "2026-03-01",
          maxDate: "2026-03-10",
        },
      },
    );
    const viewData = buildSettingsViewData(new Date(2026, 2, 22), "en");

    const presentationState = buildSettingsFlowPresentationState(
      state,
      viewData,
      "en",
      new Date(2026, 2, 22),
      "web",
      "from",
    );

    expect(presentationState.exportSection.supportsNativeDatePicker).toBe(false);
    expect(presentationState.exportSection.summaryTotalLabel).toContain("3");
    // Each hyphen carries word joiners so a narrow line cannot break inside a date.
    expect(presentationState.exportSection.summaryRangeLabel).toContain(
      "2026⁠-⁠03⁠-⁠01",
    );
    expect(
      presentationState.exportSection.summaryRangeLabel.replace(/⁠/g, ""),
    ).toContain("2026-03-01");
    expect(presentationState.symptomsState.archived).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "jaw_pain",
        }),
      ]),
    );
  });

  it("reverts dirty settings drafts back to persisted profile values", () => {
    const profile = createDefaultProfileRecord();
    const syncPreferences = createDefaultSyncPreferencesRecord();
    const state = createLoadedSettingsState(
      profile,
      syncPreferences,
      false,
      false,
      createDefaultSymptomRecords(),
      {
        values: {
          preset: "all",
          fromDate: "",
          toDate: "",
        },
        availableSummary: {
          totalEntries: 0,
          hasData: false,
          dateFrom: null,
          dateTo: null,
        },
        summary: {
          totalEntries: 0,
          hasData: false,
          dateFrom: null,
          dateTo: null,
        },
        bounds: {
          minDate: null,
          maxDate: null,
        },
      },
    );
    const dirtyState = {
      ...state,
      cycleValues: {
        ...state.cycleValues,
        cycleLength: 35,
      },
      trackingValues: {
        ...state.trackingValues,
        trackBBT: true,
      },
      interfaceValues: {
        ...state.interfaceValues,
        themeOverride: "dark" as const,
        screenCaptureProtectionEnabled: false,
      },
    };

    expect(buildSettingsDirtyState(dirtyState)).toEqual({
      isCycleDirty: true,
      isReminderDirty: false,
      isTrackingDirty: true,
      isInterfaceDirty: true,
      hasUnsavedSettingsChanges: true,
    });
    expect(revertLoadedSettingsDraftValues(dirtyState)).toEqual(state);
  });
});

describe("buildSettingsImportPreviewViewData (import preview)", () => {
  function zeroImportOutcome(
    overrides: Partial<ImportOutcome> = {},
  ): ImportOutcome {
    return {
      dayLogsAdded: 0,
      dayLogsSkipped: 0,
      dayLogsRejected: 0,
      dayLogsUnrecognized: 0,
      symptomsAdded: 0,
      profileRestored: false,
      pregnanciesAdded: 0,
      pregnanciesSkipped: 0,
      kickSessionsAdded: 0,
      kickSessionsSkipped: 0,
      contractionSessionsAdded: 0,
      contractionSessionsSkipped: 0,
      postpartumRecordsAdded: 0,
      postpartumRecordsSkipped: 0,
      screeningResponsesAdded: 0,
      screeningResponsesSkipped: 0,
      recordsLeftOut: 0,
      screeningResponsesUnreadable: 0,
      cycleStartsLeftOut: 0,
      symptomsOverLimit: 0,
      reminderSettingsAvailable: false,
      deviceHasSettings: false,
      settingsOnOffer: false,
      settingsTaken: false,
      crisisContact: "",
      ...overrides,
    };
  }

  function previewEnvelope(
    overrides: Partial<ExportBackupEnvelope> = {},
  ): ExportBackupEnvelope {
    return {
      app: "ovumcy",
      formatVersion: 2,
      // Deliberately invalid: keeps the locale-formatted "created" line out of
      // detailLines so the assertions below can pin the full array exactly.
      exportedAt: "",
      preset: "all",
      range: { fromDate: null, toDate: null },
      summary: { totalEntries: 0, hasData: false, dateFrom: null, dateTo: null },
      profile: createDefaultProfileRecord(),
      symptoms: [],
      dayLogs: [],
      ...overrides,
    };
  }

  const importCopy = buildSettingsViewData(new Date(2026, 2, 22), "en").import;

  it("reads the backup range from the day logs, never from the file's summary", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope({
        summary: {
          totalEntries: 2,
          hasData: true,
          dateFrom: "1990-01-01",
          dateTo: "2099-12-31",
        },
        dayLogs: [
          createEmptyDayLogRecord("2026-03-05"),
          ...([null, 7, { date: 20260301 }, { date: "not-a-date" }] as unknown as ReturnType<
            typeof createEmptyDayLogRecord
          >[]),
          createEmptyDayLogRecord("2026-02-10"),
        ],
      }),
      zeroImportOutcome({ dayLogsAdded: 1 }),
      importCopy,
      "en",
    );

    expect(preview.detailLines[0]).toBe("Backup range: 2026-02-10 to 2026-03-05");
  });

  it("shows no backup range when the file carries no day logs", () => {
    const envelope: Partial<ExportBackupEnvelope> = previewEnvelope();
    delete envelope.dayLogs;
    const preview = buildSettingsImportPreviewViewData(
      envelope as ExportBackupEnvelope,
      zeroImportOutcome({ symptomsAdded: 1 }),
      importCopy,
      "en",
    );

    expect(preview.detailLines.some((line) => line.startsWith("Backup range"))).toBe(
      false,
    );
  });

  it("words the restored-days result in the singular at exactly one day", () => {
    expect(
      buildSettingsImportResultMessage(zeroImportOutcome({ dayLogsAdded: 1 }), importCopy),
    ).toBe("Restored 1 day (0 already present, 0 ignored).");
    expect(
      buildSettingsImportResultMessage(zeroImportOutcome({ dayLogsAdded: 2 }), importCopy),
    ).toBe("Restored 2 days (0 already present, 0 ignored).");
  });

  it("names the days with unrecognised data in the preview and the result, and only when there are any", () => {
    const line = "Days with data that wasn't recognised and was left out: 3";
    const outcome = zeroImportOutcome({ dayLogsAdded: 5, dayLogsUnrecognized: 3 });
    const preview = buildSettingsImportPreviewViewData(previewEnvelope(), outcome, importCopy, "en");
    expect(preview.detailLines).toContain(line);
    expect(buildSettingsImportResultMessage(outcome, importCopy)).toContain(line);

    const clean = zeroImportOutcome({ dayLogsAdded: 5 });
    expect(
      buildSettingsImportPreviewViewData(previewEnvelope(), clean, importCopy, "en")
        .detailLines.join("\n"),
    ).not.toContain("recognised");
    expect(buildSettingsImportResultMessage(clean, importCopy)).not.toContain("recognised");
  });

  it("warns about custom symptoms left out by the catalog limit, in the preview and the result", () => {
    const outcome = zeroImportOutcome({ dayLogsAdded: 1, symptomsOverLimit: 2 });
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope(),
      outcome,
      importCopy,
      "en",
    );

    expect(preview.detailLines).toContain(
      "Custom symptoms not added because your symptom list is full: 2",
    );
    expect(buildSettingsImportResultMessage(outcome, importCopy)).toContain(
      "Custom symptoms not added because your symptom list is full: 2",
    );
  });

  it("reports skipped check-ins in the preview and the result, and only when there are any", () => {
    const line = "Check-ins skipped (duplicates or unreadable): 2";
    const outcome = zeroImportOutcome({ screeningResponsesAdded: 1, screeningResponsesSkipped: 2 });
    const preview = buildSettingsImportPreviewViewData(previewEnvelope(), outcome, importCopy, "en");
    expect(preview.detailLines).toContain(line);
    expect(buildSettingsImportResultMessage(outcome, importCopy)).toContain(line);

    const skippedOnly = buildSettingsImportPreviewViewData(
      previewEnvelope(),
      zeroImportOutcome({ screeningResponsesSkipped: 2 }),
      importCopy,
      "en",
    );
    expect(skippedOnly.detailLines).toContain(line);
    expect(skippedOnly.canConfirm).toBe(false);

    const none = zeroImportOutcome({ screeningResponsesAdded: 1 });
    expect(
      buildSettingsImportPreviewViewData(previewEnvelope(), none, importCopy, "en").detailLines.some(
        (detail) => detail.startsWith("Check-ins skipped"),
      ),
    ).toBe(false);
    expect(buildSettingsImportResultMessage(none, importCopy)).not.toContain("Check-ins skipped");
  });

  it("offers the reminder opt-in only when the backup carries reminders, and counts it as a change once taken", () => {
    const remindersOnly = zeroImportOutcome({ reminderSettingsAvailable: true });

    const off = buildSettingsImportPreviewViewData(previewEnvelope(), remindersOnly, importCopy, "en");
    expect(off.remindersOptInLabel).toBe("Also turn on the reminders saved in this backup");
    expect(off.canConfirm).toBe(false);

    const on = buildSettingsImportPreviewViewData(
      previewEnvelope(),
      remindersOnly,
      importCopy,
      "en",
      true,
    );
    expect(on.canConfirm).toBe(true);
    expect(on.profileLine).toBe(importCopy.previewProfileRestore);

    expect(
      buildSettingsImportPreviewViewData(previewEnvelope(), zeroImportOutcome(), importCopy, "en")
        .remindersOptInLabel,
    ).toBe("");
  });

  it("says that a device with settings of its own does not take the backup's, and offers them as a choice", () => {
    const offered = zeroImportOutcome({
      deviceHasSettings: true,
      settingsOnOffer: true,
      crisisContact: "Mum, 07700 900000",
    });
    const contactLine = "Support contact that will be added: Mum, 07700 900000";

    const off = buildSettingsImportPreviewViewData(previewEnvelope(), offered, importCopy, "en");
    expect(off).toMatchObject({
      profileLine: importCopy.previewSettingsOffered,
      settingsOptInLabel: importCopy.previewSettingsOptIn,
      nothingNewLine: importCopy.previewNothingToAdd,
      canConfirm: false,
    });
    expect(off.detailLines).not.toContain(contactLine);

    const on = buildSettingsImportPreviewViewData(
      previewEnvelope(),
      offered,
      importCopy,
      "en",
      false,
      true,
    );
    expect(on).toMatchObject({
      profileLine: importCopy.previewSettingsTaken,
      nothingNewLine: "",
      canConfirm: true,
    });
    expect(on.detailLines).toContain(contactLine);

    expect(
      buildSettingsImportPreviewViewData(
        previewEnvelope(),
        zeroImportOutcome({ deviceHasSettings: true }),
        importCopy,
        "en",
        false,
        true,
      ),
    ).toMatchObject({
      profileLine: importCopy.previewProfileKept,
      settingsOptInLabel: "",
      canConfirm: false,
    });
  });

  it("does not speak of default settings when a device that was set up takes only the reminders", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope(),
      zeroImportOutcome({ deviceHasSettings: true, reminderSettingsAvailable: true }),
      importCopy,
      "en",
      true,
    );
    expect(preview.profileLine).toBe("");
    expect(preview.canConfirm).toBe(true);
  });

  it("names the support contact that is restored with the profile", () => {
    expect(
      buildSettingsImportPreviewViewData(
        previewEnvelope(),
        zeroImportOutcome({ profileRestored: true, crisisContact: "Mum, 07700 900000" }),
        importCopy,
        "en",
      ).detailLines,
    ).toContain("Support contact that will be added: Mum, 07700 900000");
  });

  it("says in the result that settings were taken, and only then", () => {
    expect(
      buildSettingsImportResultMessage(zeroImportOutcome({ settingsTaken: true }), importCopy),
    ).toContain(importCopy.successSettingsNote);
    expect(
      buildSettingsImportResultMessage(zeroImportOutcome({ settingsOnOffer: true }), importCopy),
    ).not.toContain(importCopy.successSettingsNote);
  });

  it("renders one preview row per pregnancy-mode collection with a positive count (v2 file)", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope({ dayLogs: [createEmptyDayLogRecord("2026-03-01")] }),
      zeroImportOutcome({
        dayLogsAdded: 1,
        pregnanciesAdded: 1,
        kickSessionsAdded: 2,
        contractionSessionsAdded: 3,
      }),
      importCopy,
      "en",
    );

    expect(preview.detailLines).toEqual([
      "Backup range: 2026-03-01 to 2026-03-01",
      "Entries in backup: 1",
      "Days to restore: 1",
      "New pregnancy records: 1",
      "New kick-count sessions: 2",
      "New contraction sessions: 3",
    ]);
    expect(preview.canConfirm).toBe(true);
    expect(preview.nothingNewLine).toBe("");
  });

  it("keeps a v1 file's preview exactly as before: no pregnancy-mode rows when the counts are zero", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope({
        formatVersion: 1,
        dayLogs: [
          createEmptyDayLogRecord("2026-03-01"),
          createEmptyDayLogRecord("2026-03-02"),
        ],
      }),
      zeroImportOutcome({ dayLogsAdded: 1, dayLogsSkipped: 1 }),
      importCopy,
      "en",
    );

    // Exact-array pin: the preview must be byte-identical to the pre-import-preview
    // output for a v1 outcome — no pregnancy/kick/contraction rows.
    expect(preview.detailLines).toEqual([
      "Backup range: 2026-03-01 to 2026-03-02",
      "Entries in backup: 2",
      "Days to restore: 1",
      "Days already on this device (kept unchanged): 1",
    ]);
    expect(preview.canConfirm).toBe(true);
  });

  it("lets a v2 backup whose only new content is pregnancy data be confirmed", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope(),
      zeroImportOutcome({ pregnanciesAdded: 1 }),
      importCopy,
      "en",
    );

    expect(preview.canConfirm).toBe(true);
    expect(preview.nothingNewLine).toBe("");
    expect(preview.detailLines).toContain("New pregnancy records: 1");
  });

  it("still reports nothing-new and blocks confirm when every count is zero", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope(),
      zeroImportOutcome(),
      importCopy,
      "en",
    );

    expect(preview.canConfirm).toBe(false);
    expect(preview.nothingNewLine).toBe(
      "Everything in this backup is already on this device.",
    );
  });

  it("renders one preview row per v3 collection with a positive count (v3 file)", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope({
        formatVersion: 3,
        dayLogs: [createEmptyDayLogRecord("2026-03-01")],
      }),
      zeroImportOutcome({
        dayLogsAdded: 1,
        postpartumRecordsAdded: 1,
        screeningResponsesAdded: 2,
      }),
      importCopy,
      "en",
    );

    expect(preview.detailLines).toEqual([
      "Backup range: 2026-03-01 to 2026-03-01",
      "Entries in backup: 1",
      "Days to restore: 1",
      "New postpartum records: 1",
      "New check-ins: 2",
    ]);
    expect(preview.canConfirm).toBe(true);
    expect(preview.nothingNewLine).toBe("");
  });

  it("keeps a v2 file's preview byte-identical: no postpartum/screening rows when those counts are zero", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope({
        formatVersion: 2,
        dayLogs: [createEmptyDayLogRecord("2026-03-01")],
      }),
      // A v2 outcome carries pregnancy-mode rows but zero postpartum/screening counts.
      zeroImportOutcome({ dayLogsAdded: 1, pregnanciesAdded: 1 }),
      importCopy,
      "en",
    );

    // Exact-array pin: the preview must be byte-identical to the pre-postpartum output
    // for a v2 outcome — no postpartum/check-in rows.
    expect(preview.detailLines).toEqual([
      "Backup range: 2026-03-01 to 2026-03-01",
      "Entries in backup: 1",
      "Days to restore: 1",
      "New pregnancy records: 1",
    ]);
    expect(preview.canConfirm).toBe(true);
  });

  it("lets a v3 backup whose only new content is a screening check-in be confirmed", () => {
    const preview = buildSettingsImportPreviewViewData(
      previewEnvelope(),
      zeroImportOutcome({ screeningResponsesAdded: 1 }),
      importCopy,
      "en",
    );

    expect(preview.canConfirm).toBe(true);
    expect(preview.nothingNewLine).toBe("");
    expect(preview.detailLines).toContain("New check-ins: 1");
  });
});

describe("buildSettingsSyncSummary (managed status)", () => {
  const account = buildSettingsViewData(new Date(2026, 2, 22), "en").account;
  const capabilities = (syncEnabled: boolean) => ({
    mode: "managed" as const,
    syncEnabled,
    recoverySupported: true,
    pushSupported: false,
    portalSupported: false,
    advancedCloudInsights: false,
    maxDevices: 5,
    maxBlobBytes: 1024,
  });
  const summarize = (syncEnabled: boolean | null) =>
    buildSettingsSyncSummary(
      {
        hasStoredSyncSecrets: true,
        hasSyncSession: true,
        managedPremiumAccess: {
          ...createEmptySettingsManagedPremiumAccess(),
          planStatus: "active",
        },
        syncCapabilities: syncEnabled === null ? null : capabilities(syncEnabled),
        syncPreferences: { ...createDefaultSyncPreferencesRecord(), mode: "managed" },
      },
      account,
    );

  it("names an active plan whose server refuses sync as not including sync, not as active", () => {
    const summary = summarize(false);
    expect(summary.statusMessage).toBe(account.status.syncNotIncluded);
    expect(summary.statusTone).toBe("info");
  });

  it("names an active plan whose sync permission is not loaded as unconfirmed, not as active", () => {
    const summary = summarize(null);
    expect(summary.statusMessage).toBe(account.planCheckFailed);
    expect(summary.statusTone).toBe("info");
  });

  it("keeps the active-plan success status when sync is allowed", () => {
    const summary = summarize(true);
    expect(summary.statusMessage).toBe(account.planActive);
    expect(summary.statusTone).toBe("success");
  });
});

describe("buildSettingsViewData self-hosted endpoint hint", () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: originalOS });
  });

  it("tells Android users the self-hosted server must use https", () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
    const viewData = buildSettingsViewData(new Date(2026, 2, 22), "en");

    expect(viewData.account.selfHostedHint).toContain("must use https");
    expect(viewData.account.selfHostedHint).not.toContain("private-network http");
  });

  it("keeps the private-network http hint off Android", () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
    const viewData = buildSettingsViewData(new Date(2026, 2, 22), "en");

    expect(viewData.account.selfHostedHint).toContain("private-network http are allowed");
  });

  it.each(["en", "de", "fr", "ru", "es", "it"] as const)(
    "has a distinct Android hint and cleartext error in %s",
    (language) => {
      Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
      const androidHint = buildSettingsViewData(new Date(2026, 2, 22), language).account
        .selfHostedHint;
      Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
      const viewData = buildSettingsViewData(new Date(2026, 2, 22), language);

      expect(androidHint.trim()).not.toBe("");
      expect(androidHint).not.toBe(viewData.account.selfHostedHint);
      expect(viewData.account.errors.cleartextNotPermitted.trim()).not.toBe("");
      expect(viewData.account.errors.cleartextNotPermitted).not.toBe(
        viewData.account.errors.insecurePublicHttp,
      );
    },
  );
});

describe("formatRestoredStatus", () => {
  it.each([
    ["en", "Damaged entries left out: 12"],
    ["de", "Beschädigte Einträge ausgelassen: 12"],
    ["fr", "Entrées endommagées laissées de côté : 12"],
    ["ru", "Повреждённых записей пропущено: 12"],
    ["es", "Entradas dañadas omitidas: 12"],
    ["it", "Voci danneggiate tralasciate: 12"],
    ["da", "Beskadigede registreringer udeladt: 12"],
    ["ms", "Catatan rosak yang ditinggalkan: 12"],
  ])("adds the number left out only above zero (%s)", (language, line) => {
    const { status } = buildSettingsViewData(new Date(2026, 2, 22), language).account;

    expect(formatRestoredStatus(status, 0)).toBe(status.restored);
    expect(formatRestoredStatus(status, 12)).toBe(`${status.restored} ${line}`);
  });
});
