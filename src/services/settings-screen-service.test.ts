import { createEmptyDayLogRecord } from "../models/day-log";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import {
  createDefaultSymptomRecords,
  MAX_SYMPTOM_CATALOG_SIZE,
} from "../models/symptom";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  archiveSettingsSymptom,
  createSettingsSymptom,
  prepareSettingsExportArtifact,
  refreshSettingsExportState,
  refreshSettingsStateAfterImport,
  restoreSettingsSymptom,
  saveReminderSettings,
  saveCycleSettings,
  saveInterfaceSettings,
  saveTrackingSettings,
  updateSettingsSymptom,
} from "./settings-screen-service";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { prepareBackupSyncSetup, saveBackupSyncDraft } from "./backup-sync-screen-service";
import { loadSettingsScreenState } from "./settings-state-service";
import * as managedPremiumFeaturesService from "./managed-premium-features-service";
import * as syncClientService from "../sync/sync-client-service";
import {
  createEmptySettingsManagedPremiumAccess,
  createLoadedSettingsState,
} from "./settings-view-service";
import { runAsWebPlatform } from "../test/lan-http-platform";

runAsWebPlatform();

const originalFetch = global.fetch;

describe("settings services", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("loads canonical profile state and resolves the default age-group selection like the web app", async () => {
    const storage = createStorageMock();
    const secretStore = createSyncSecretStoreMock();

    await expect(
      loadSettingsScreenState(storage, secretStore, new Date(2026, 2, 18)),
    ).resolves.toEqual(
      expect.objectContaining({
        profile: expect.objectContaining({
          ageGroup: "",
          trackBBT: false,
        }),
        cycleValues: expect.objectContaining({
          ageGroup: "",
          autoPeriodFill: true,
        }),
        syncPreferences: expect.objectContaining({
          mode: "managed",
          setupStatus: "not_configured",
        }),
        hasStoredSyncSecrets: false,
        trackingValues: expect.objectContaining({
          temperatureUnit: "c",
        }),
        exportState: expect.objectContaining({
          values: expect.objectContaining({
            preset: "all",
          }),
        }),
        symptomRecords: expect.arrayContaining([
          expect.objectContaining({
            id: "cramps",
            isDefault: true,
          }),
        ]),
      }),
    );
  });

  it("loads managed cloud capabilities for a connected managed session", async () => {
    const storage = createStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-21T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: false,
              source: "manual",
              updated_at: "2026-03-20T08:05:00.000Z",
              effective_at: "2026-03-20T08:05:00.000Z",
              explanation: "plan inactive",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      // Settings probes the session again to bind the entitlement-token gate;
      // a non-session payload keeps the gate inert so snapshot features stand.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            has_active_plan: false,
            premium_features: {
              doctor_pdf: false,
              advanced_insights: false,
              reminders: false,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ) as typeof fetch;

    await expect(
      loadSettingsScreenState(storage, secretStore, new Date(2026, 2, 18)),
    ).resolves.toEqual(
      expect.objectContaining({
        hasSyncSession: true,
        managedPremiumAccess: {
          ...createEmptySettingsManagedPremiumAccess(),
          planStatus: "inactive",
        },
        syncCapabilities: expect.objectContaining({
          mode: "managed",
        }),
      }),
    );
  });

  it("keeps managed plan status billing-owned when sync entitlement stays enabled without premium billing", async () => {
    const storage = createStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-21T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "manual_admin",
              updated_at: "2026-03-20T08:05:00.000Z",
              effective_at: "2026-03-20T08:05:00.000Z",
              explanation: "support temporarily enabled sync",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      // Settings probes the session again to bind the entitlement-token gate;
      // a non-session payload keeps the gate inert so snapshot features stand.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            has_active_plan: false,
            premium_features: {
              doctor_pdf: false,
              advanced_insights: false,
              reminders: false,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ) as typeof fetch;

    await expect(
      loadSettingsScreenState(storage, secretStore, new Date(2026, 2, 18)),
    ).resolves.toEqual(
      expect.objectContaining({
        hasSyncSession: true,
        managedPremiumAccess: {
          ...createEmptySettingsManagedPremiumAccess(),
          planStatus: "inactive",
        },
        syncCapabilities: expect.objectContaining({
          mode: "managed",
        }),
      }),
    );
  });

  // Regression barrier for #100 (Google Play Billing plan-vs-sync-entitlement
  // separation): a future Play purchase must flip premium access by changing
  // `has_active_plan` / `premium_features` on the managed billing snapshot
  // (`/account/billing`) — never by riding in on `sync_entitlement.sync_allowed`
  // from the session response. This pins a managed account where sync is
  // allowed (as granted on registration, independent of any purchase) while
  // the billing plan is inactive, and asserts premium stays locked and sync
  // stays usable, so the two signals cannot silently drift back together.
  it("keeps premium locked to the billing snapshot while sync stays available when sync entitlement is on but no plan is active", async () => {
    const storage = createStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-21T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "default_register",
              updated_at: "2026-03-20T08:05:00.000Z",
              effective_at: "2026-03-20T08:05:00.000Z",
              explanation: "sync enabled by default on registration",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      // Settings probes the session again to bind the entitlement-token gate;
      // a non-session payload keeps the gate inert so snapshot features stand.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            has_active_plan: false,
            premium_features: {
              doctor_pdf: false,
              advanced_insights: false,
              reminders: false,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ) as typeof fetch;

    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 18),
    );

    // Premium (Ovumcy Cloud tier) stays locked: doctor PDF and plan status must
    // track the billing snapshot only, never the fact that sync is currently
    // allowed.
    expect(state.managedPremiumAccess).toEqual({
      ...createEmptySettingsManagedPremiumAccess(),
      planStatus: "inactive",
    });
    expect(state.managedPremiumAccess.doctorPDF).toBe(false);

    // Sync (Community Sync tier) stays available: it is decided solely by
    // `sync_entitlement.sync_allowed`, unaffected by the inactive plan above.
    expect(state.hasSyncSession).toBe(true);
    expect(state.syncCapabilities).toEqual(
      expect.objectContaining({
        mode: "managed",
        syncEnabled: true,
      }),
    );

    // End-to-end proof the lock is enforced and not just an inert flag:
    // doctor PDF export reads exactly this state and must still refuse.
    await expect(
      prepareSettingsExportArtifact(
        storage,
        state,
        "pdf",
        new Date("2026-03-18T10:00:00.000Z"),
      ),
    ).resolves.toEqual({
      ok: false,
      errorCode: "pdf_locked",
      state,
    });
  });

  it("loads managed cloud capabilities for a signed-in managed device before sync upload is used", async () => {
    const storage = createStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-21T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "billing_subscription",
              updated_at: "2026-03-20T08:05:00.000Z",
              effective_at: "2026-03-20T08:05:00.000Z",
              explanation: "plan active",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      // Settings probes the session again to bind the entitlement-token gate;
      // a non-session payload keeps the gate inert so snapshot features stand.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            has_active_plan: true,
            premium_features: {
              doctor_pdf: true,
              advanced_insights: true,
              reminders: true,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ) as typeof fetch;

    await expect(
      loadSettingsScreenState(storage, secretStore, new Date(2026, 2, 18)),
    ).resolves.toEqual(
      expect.objectContaining({
        hasSyncSession: true,
        syncPreferences: expect.objectContaining({
          mode: "managed",
          setupStatus: "local_ready",
        }),
        managedPremiumAccess: {
          ...createEmptySettingsManagedPremiumAccess(),
          planStatus: "active",
          doctorPDF: true,
        },
        syncCapabilities: expect.objectContaining({
          mode: "managed",
        }),
      }),
    );
  });

  it("clears a stale sync session when the server reports unauthorized", async () => {
    const storage = createStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: "expired-sync-session",
      managedAuthSessionToken: "expired-managed-session",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    await expect(
      loadSettingsScreenState(storage, secretStore, new Date(2026, 2, 18)),
    ).resolves.toEqual(
      expect.objectContaining({
        hasSyncSession: false,
        syncCapabilities: null,
        syncPreferences: expect.objectContaining({
          setupStatus: "local_ready",
        }),
      }),
    );
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({
        authSessionToken: null,
        managedAuthSessionToken: null,
      }),
    );
  });

  it("loads the premium access of a session established while the old one was refused", async () => {
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed" as const,
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
    };
    const storage = createStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
    });
    const secretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
      wrappedKey: null,
      authSessionToken: "sync-session",
      managedAuthSessionToken: "managed-session",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    } as never);
    const capabilities = jest
      .spyOn(syncClientService, "loadConnectedSyncCapabilities")
      .mockResolvedValueOnce({ ok: false, errorCode: "unauthorized" } as never)
      .mockResolvedValueOnce({ ok: true, capabilities: { mode: "managed" } } as never);
    jest
      .spyOn(syncClientService, "clearLocalSyncSessionSince")
      .mockResolvedValue({ preferences, cleared: false });
    const billing = jest
      .spyOn(managedPremiumFeaturesService, "loadManagedBillingSnapshotWithSource")
      .mockResolvedValue({ snapshot: null, source: "none" } as never);

    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 18),
    );

    expect(state.hasSyncSession).toBe(true);
    expect(state.syncCapabilities).toEqual({ mode: "managed" });
    expect(capabilities).toHaveBeenCalledTimes(2);
    expect(billing).toHaveBeenCalledTimes(1);
  });

  it("skips premium access when the standing session is refused too", async () => {
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed" as const,
      setupStatus: "connected" as const,
    };
    const storage = createStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
    });
    const secretStore = createSyncSecretStoreMock({
      device: { deviceID: "d", deviceLabel: "P", createdAt: "2026-03-19T08:15:00.000Z" },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
      wrappedKey: null,
      authSessionToken: "sync-session",
      managedAuthSessionToken: "managed-session",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    } as never);
    jest
      .spyOn(syncClientService, "loadConnectedSyncCapabilities")
      .mockResolvedValue({ ok: false, errorCode: "unauthorized" } as never);
    const clear = jest
      .spyOn(syncClientService, "clearLocalSyncSessionSince")
      .mockResolvedValue({ preferences, cleared: false });
    const billing = jest.spyOn(
      managedPremiumFeaturesService,
      "loadManagedBillingSnapshotWithSource",
    );

    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 18),
    );

    expect(state.hasSyncSession).toBe(true);
    expect(state.syncCapabilities).toBeNull();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(billing).not.toHaveBeenCalled();
  });

  it("persists compatible cycle settings through the canonical profile repository", async () => {
    const storage = createStorageMock();

    const result = await saveCycleSettings(
      storage,
      createLoadedSettingsState(
        await storage.readProfileRecord(),
        createDefaultSyncPreferencesRecord(),
        false,
        false,
        createDefaultSymptomRecords(),
        createExportState(),
      ),
      {
        lastPeriodStart: "2026-03-16",
        cycleLength: 21,
        periodLength: 10,
        autoPeriodFill: true,
        irregularCycle: true,
        unpredictableCycle: true,
        ageGroup: "age_45_plus",
        usageGoal: "trying_to_conceive",
      },
      new Date(2026, 2, 17),
    );

    expect(result).toEqual({
      ok: true,
      state: expect.objectContaining({
        profile: expect.objectContaining({
          cycleLength: 21,
          periodLength: 10,
          unpredictableCycle: true,
          ageGroup: "age_45_plus",
          usageGoal: "trying_to_conceive",
        }),
      }),
    });
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        lastPeriodStart: "2026-03-16",
        cycleLength: 21,
        periodLength: 10,
        irregularCycle: true,
        unpredictableCycle: true,
        dismissedCalendarPredictionNoticeKey: null,
      }),
    );
  });

  it("rejects a cycle length that does not fit the period length stored since", async () => {
    const storage = createStorageMock();
    const loaded = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );
    jest
      .mocked(storage.readProfileRecord)
      .mockResolvedValue({ ...loaded.profile, periodLength: 14 });

    await expect(
      saveCycleSettings(
        storage,
        loaded,
        { ...loaded.cycleValues, cycleLength: 21 },
        new Date(2026, 2, 17),
      ),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_cycle_settings" });
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("rejects incompatible cycle settings instead of silently clamping them", async () => {
    const storage = createStorageMock();

    const result = await saveCycleSettings(
      storage,
      createLoadedSettingsState(
        await storage.readProfileRecord(),
        createDefaultSyncPreferencesRecord(),
        false,
        false,
        createDefaultSymptomRecords(),
        createExportState(),
      ),
      {
        lastPeriodStart: "2026-03-16",
        cycleLength: 21,
        periodLength: 20,
        autoPeriodFill: true,
        irregularCycle: true,
        unpredictableCycle: true,
        ageGroup: "age_45_plus",
        usageGoal: "trying_to_conceive",
      },
      new Date(2026, 2, 17),
    );

    expect(result).toEqual({
      ok: false,
      errorCode: "invalid_cycle_settings",
    });
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("saves only the fields changed on the screen onto the profile stored now", async () => {
    const storage = createVolatileWebAppStorage();
    const loaded = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );
    // Written elsewhere since the screen loaded: the theme switch in the top
    // bar and a cycle start marked on the day.
    await storage.updateProfileRecord((stored) => ({
      ...stored,
      lastPeriodStart: "2026-03-10",
      themeOverride: "dark",
    }));

    await saveInterfaceSettings(storage, loaded, {
      ...loaded.interfaceValues,
      languageOverride: "fr",
    });
    await saveTrackingSettings(storage, loaded, { ...loaded.trackingValues, hideNotes: true });
    const result = await saveCycleSettings(
      storage,
      loaded,
      { ...loaded.cycleValues, cycleLength: 31 },
      new Date(2026, 2, 17),
    );

    const expected = expect.objectContaining({
      cycleLength: 31,
      hideNotes: true,
      languageOverride: "fr",
      lastPeriodStart: "2026-03-10",
      themeOverride: "dark",
    });
    expect(await storage.readProfileRecord()).toEqual(expected);
    expect(result).toEqual({ ok: true, state: expect.objectContaining({ profile: expected }) });
  });

  it("persists interface settings, including screenshot protection", async () => {
    const storage = createStorageMock();
    const state = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const result = await saveInterfaceSettings(storage, state, {
      languageOverride: "en",
      themeOverride: "light",
      firstDayOfWeek: 1,
      screenCaptureProtectionEnabled: false,
      showCycleRing: false,
      showCycleRibbon: true,
    });

    expect(result).toEqual({
      ok: true,
      state: expect.objectContaining({
        profile: expect.objectContaining({
          firstDayOfWeek: 1,
          screenCaptureProtectionEnabled: false,
        }),
      }),
    });
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        firstDayOfWeek: 1,
        screenCaptureProtectionEnabled: false,
        showCycleRing: false,
        showCycleRibbon: true,
      }),
    );
  });

  it("resets a dismissed calendar notice when the prediction mode changes", async () => {
    const storage = createStorageMock();

    const result = await saveCycleSettings(
      storage,
      createLoadedSettingsState(
        {
          ...(await storage.readProfileRecord()),
          irregularCycle: true,
          unpredictableCycle: false,
          dismissedCalendarPredictionNoticeKey:
            "calendar_irregular_prediction_notice_v1",
        },
        createDefaultSyncPreferencesRecord(),
        false,
        false,
        createDefaultSymptomRecords(),
        createExportState(),
      ),
      {
        lastPeriodStart: "2026-03-16",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: true,
        ageGroup: "under_40",
        usageGoal: "health",
      },
      new Date(2026, 2, 17),
    );

    expect(result).toEqual({
      ok: true,
      state: expect.objectContaining({
        profile: expect.objectContaining({
          dismissedCalendarPredictionNoticeKey: null,
          unpredictableCycle: true,
        }),
      }),
    });
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        dismissedCalendarPredictionNoticeKey: null,
        unpredictableCycle: true,
      }),
    );
  });

  it.each([
    ["from last year", "2026-12-20"],
    ["older than the accepted window", "2025-06-01"],
    ["after today, once the device moved to an earlier zone", "2027-01-06"],
  ])("saves another setting over an untouched start %s", async (_case, start) => {
    const storage = createVolatileWebAppStorage();
    await storage.updateProfileRecord((stored) => ({ ...stored, lastPeriodStart: start }));
    const loaded = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const result = await saveCycleSettings(
      storage,
      loaded,
      { ...loaded.cycleValues, cycleLength: 31 },
      new Date(2027, 0, 5),
    );

    expect(result).toMatchObject({ ok: true });
    expect(await storage.readProfileRecord()).toMatchObject({
      cycleLength: 31,
      lastPeriodStart: start,
    });
  });

  it.each([
    ["2026-12-20", true],
    ["2026-01-05", true],
    ["2026-01-04", false],
    ["2027-01-06", false],
  ])("answers a start of %s typed on 5 January 2027: accepted %s", async (start, ok) => {
    const storage = createVolatileWebAppStorage();
    const loaded = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const result = await saveCycleSettings(
      storage,
      loaded,
      { ...loaded.cycleValues, lastPeriodStart: start },
      new Date(2027, 0, 5),
    );

    expect(result).toMatchObject(
      ok ? { ok } : { ok, errorCode: "invalid_last_period_start" },
    );
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(ok ? start : null);
  });

  it("normalizes tracking settings before persisting", async () => {
    const storage = createStorageMock();

    const result = await saveTrackingSettings(
      storage,
      createLoadedSettingsState(
        await storage.readProfileRecord(),
        createDefaultSyncPreferencesRecord(),
        false,
        false,
        createDefaultSymptomRecords(),
        createExportState(),
      ),
      {
        trackBBT: true,
        trackBBTDetails: true,
        temperatureUnit: "F" as "f",
        trackCervicalMucus: true,
        trackLHTest: true,
        hideSexChip: true,
        hideNotes: true,
        hideCycleFactors: true,
        showHistoricalPhases: true,
      },
    );

    expect(result).toEqual({
      ok: true,
      state: expect.objectContaining({
        profile: expect.objectContaining({
          trackBBT: true,
          trackBBTDetails: true,
          temperatureUnit: "f",
          trackCervicalMucus: true,
          trackLHTest: true,
          hideSexChip: true,
          hideNotes: true,
        }),
      }),
    });
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        temperatureUnit: "f",
      }),
    );
  });

  it("validates and persists reminder settings locally", async () => {
    const storage = createStorageMock();
    const state = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const result = await saveReminderSettings(storage, state, {
      dailyLogReminderEnabled: true,
      upcomingPeriodReminderEnabled: true,
      fertileWindowReminderEnabled: false,
      reminderTime: "21:30",
      reminderLeadDays: 5,
      cycleDayReminders: [],
    });

    expect(result).toEqual({
      ok: true,
      state: expect.objectContaining({
        profile: expect.objectContaining({
          dailyLogReminderEnabled: true,
          upcomingPeriodReminderEnabled: true,
          fertileWindowReminderEnabled: false,
          reminderTime: "21:30",
          reminderLeadDays: 5,
        }),
      }),
    });
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        dailyLogReminderEnabled: true,
        upcomingPeriodReminderEnabled: true,
        fertileWindowReminderEnabled: false,
        reminderTime: "21:30",
        reminderLeadDays: 5,
      }),
    );
  });

  it("clamps out-of-range reminder lead days instead of rejecting the save", async () => {
    const storage = createStorageMock();
    const state = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const result = await saveReminderSettings(storage, state, {
      dailyLogReminderEnabled: false,
      upcomingPeriodReminderEnabled: true,
      fertileWindowReminderEnabled: false,
      reminderTime: "08:00",
      reminderLeadDays: 99,
      cycleDayReminders: [],
    });

    expect(result.ok).toBe(true);
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        reminderLeadDays: 14,
      }),
    );
  });

  it("refuses a new symptom once the catalog holds the shared limit", async () => {
    const storage = createStorageMock();
    const defaults = createDefaultSymptomRecords();
    const fullCatalog = [
      ...defaults,
      ...Array.from({ length: MAX_SYMPTOM_CATALOG_SIZE - defaults.length }, (_, index) => ({
        ...defaults[0]!,
        id: `filler_${index}`,
        slug: `filler-${index}`,
        label: `Filler ${index}`,
        isDefault: false,
      })),
    ];
    const state = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      fullCatalog,
      createExportState(),
    );

    await expect(
      createSettingsSymptom(storage, state, { label: "Jaw pain", icon: "🔥" }),
    ).resolves.toEqual({ ok: false, errorCode: "catalog_full" });
    expect(storage.writeSymptomRecord).not.toHaveBeenCalled();
  });

  it("creates, updates, archives, and restores custom symptoms through the canonical repository", async () => {
    const storage = createStorageMock();
    const initialState = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const created = await createSettingsSymptom(storage, initialState, {
      label: "Jaw pain",
      icon: "🔥",
    });
    expect(created).toEqual({
      ok: true,
      state: expect.objectContaining({
        symptomRecords: expect.arrayContaining([
          expect.objectContaining({
            label: "Jaw pain",
            icon: "🔥",
            isArchived: false,
          }),
        ]),
      }),
    });
    expect(storage.writeSymptomRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        label: "Jaw pain",
        icon: "🔥",
        isArchived: false,
      }),
    );
    if (!created.ok) {
      throw new Error("Expected a created settings symptom");
    }

    const createdRecord = created.state.symptomRecords.find(
      (record) => record.label === "Jaw pain",
    );
    if (!createdRecord) {
      throw new Error("Expected the new custom symptom to exist");
    }

    const updated = await updateSettingsSymptom(
      storage,
      created.state,
      createdRecord.id,
      {
        label: "Jaw tension",
        icon: "⚡",
      },
    );
    expect(updated).toEqual({
      ok: true,
      state: expect.objectContaining({
        symptomRecords: expect.arrayContaining([
          expect.objectContaining({
            id: createdRecord.id,
            label: "Jaw tension",
            icon: "⚡",
          }),
        ]),
      }),
    });
    if (!updated.ok) {
      throw new Error("Expected an updated settings symptom");
    }

    const archived = await archiveSettingsSymptom(
      storage,
      updated.state,
      createdRecord.id,
    );
    expect(archived).toEqual({
      ok: true,
      state: expect.objectContaining({
        symptomRecords: expect.arrayContaining([
          expect.objectContaining({
            id: createdRecord.id,
            isArchived: true,
          }),
        ]),
      }),
    });
    if (!archived.ok) {
      throw new Error("Expected an archived settings symptom");
    }

    await expect(
      restoreSettingsSymptom(storage, archived.state, createdRecord.id),
    ).resolves.toEqual({
      ok: true,
      state: expect.objectContaining({
        symptomRecords: expect.arrayContaining([
          expect.objectContaining({
            id: createdRecord.id,
            isArchived: false,
          }),
        ]),
      }),
    });
  });

  it("refreshes export preview state and prepares a JSON artifact through the canonical repositories", async () => {
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        {
          ...createEmptyDayLogRecord("2026-03-10"),
          isPeriod: true,
          notes: "Cycle start",
        },
      ]),
      readDayLogSummary: jest.fn().mockImplementation(async (from?: string, to?: string) => {
        if (from === "2026-03-10" && to === "2026-03-10") {
          return {
            totalEntries: 1,
            hasData: true,
            dateFrom: "2026-03-10",
            dateTo: "2026-03-10",
          };
        }

        return {
          totalEntries: 1,
          hasData: true,
          dateFrom: "2026-03-10",
          dateTo: "2026-03-10",
        };
      }),
    });
    const initialState = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const refreshed = await refreshSettingsExportState(
      storage,
      initialState,
      {
        preset: "custom",
        fromDate: "2026-03-10",
        toDate: "2026-03-10",
      },
      new Date(2026, 2, 18),
    );
    expect(refreshed).toEqual({
      ok: true,
      state: expect.objectContaining({
        exportState: expect.objectContaining({
          summary: expect.objectContaining({
            totalEntries: 1,
          }),
        }),
      }),
    });
    if (!refreshed.ok) {
      throw new Error("Expected refreshed export state");
    }

    await expect(
      prepareSettingsExportArtifact(
        storage,
        refreshed.state,
        "json",
        new Date("2026-03-18T10:00:00.000Z"),
      ),
    ).resolves.toEqual({
      ok: true,
      state: expect.any(Object),
      artifact: expect.objectContaining({
        filename: "ovumcy-export-2026-03-18.json",
      }),
    });
  });

  it("refreshSettingsStateAfterImport preserves unsaved drafts unless the profile was restored", async () => {
    const storage = createStorageMock();
    const initialState = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );
    // Simulate an unsaved edit: the user bumped cycle length but has not saved.
    const draftState = {
      ...initialState,
      cycleValues: { ...initialState.cycleValues, cycleLength: 31 },
    };

    const refreshed = await refreshSettingsStateAfterImport(
      storage,
      draftState,
      new Date(2026, 2, 18),
      false,
    );
    expect(refreshed.profile.cycleLength).toBe(28);
    expect(refreshed.cycleValues.cycleLength).toBe(31);
    expect(refreshed.exportState.availableSummary.totalEntries).toBe(1);

    const refreshedAfterProfileRestore = await refreshSettingsStateAfterImport(
      storage,
      draftState,
      new Date(2026, 2, 18),
      true,
    );
    // A restored profile intentionally replaces draft values wholesale.
    expect(refreshedAfterProfileRestore.cycleValues.cycleLength).toBe(28);
  });

  it("refreshSettingsStateAfterImport shows the start an import has moved, not the old one as a change", async () => {
    const storage = createStorageMock();
    const initialState = createLoadedSettingsState(
      { ...(await storage.readProfileRecord()), lastPeriodStart: "2026-01-05" },
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const refreshed = await refreshSettingsStateAfterImport(
      storage,
      initialState,
      new Date(2026, 2, 18),
      false,
    );

    expect(refreshed.profile.lastPeriodStart).not.toBe("2026-01-05");
    expect(refreshed.cycleValues.lastPeriodStart).toBe(refreshed.profile.lastPeriodStart);
  });

  it("blocks PDF export when no managed cloud plan is active", async () => {
    const storage = createStorageMock();
    const initialState = createLoadedSettingsState(
      await storage.readProfileRecord(),
      createDefaultSyncPreferencesRecord(),
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    await expect(
      prepareSettingsExportArtifact(
        storage,
        initialState,
        "pdf",
        new Date("2026-03-18T10:00:00.000Z"),
      ),
    ).resolves.toEqual({
      ok: false,
      errorCode: "pdf_locked",
      state: initialState,
    });
  });

  it("allows PDF export only when the managed billing entitlement is active", async () => {
    const storage = createStorageMock();
    const initialState = createLoadedSettingsState(
      await storage.readProfileRecord(),
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
      },
      false,
      true,
      createDefaultSymptomRecords(),
      createExportState(),
      undefined,
      {
        mode: "managed",
        syncEnabled: true,
        recoverySupported: true,
        pushSupported: false,
        portalSupported: false,
        advancedCloudInsights: false,
        maxDevices: 5,
        maxBlobBytes: 1024,
      },
      {
        ...createEmptySettingsManagedPremiumAccess(),
        planStatus: "active",
        doctorPDF: true,
      },
    );

    await expect(
      prepareSettingsExportArtifact(
        storage,
        initialState,
        "pdf",
        new Date("2026-03-18T10:00:00.000Z"),
        {
          buildPDFContent: jest
            .fn()
            .mockResolvedValue(new Uint8Array([0x25, 0x50, 0x44, 0x46])),
        },
      ),
    ).resolves.toEqual({
      ok: true,
      state: expect.any(Object),
      artifact: expect.objectContaining({
        filename: "ovumcy-export-2026-03-18.pdf",
        mimeType: "application/pdf",
      }),
    });
  });

  it("prepares local encrypted sync state through settings services without faking account auth", async () => {
    const storage = createStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const initialState = createLoadedSettingsState(
      await storage.readProfileRecord(),
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      false,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
    );

    const result = await prepareBackupSyncSetup(
      storage,
      secretStore,
      initialState,
      new Date("2026-03-19T08:15:00.000Z"),
    );

    expect(result).toEqual({
      ok: true,
      state: expect.objectContaining({
        syncPreferences: expect.objectContaining({
          normalizedEndpoint: "http://192.168.1.20:8080",
          setupStatus: "local_ready",
        }),
        hasStoredSyncSecrets: true,
      }),
      regenerated: false,
      recoveryPhrase: expect.any(String),
    });
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        deviceLabel: "Pixel 7",
        normalizedEndpoint: "http://192.168.1.20:8080",
      }),
      { restoreInProgress: false, pendingBlobWrites: [] },
    );
  });

  it("saves sync preference drafts and resets prepared state when the endpoint changes", async () => {
    const storage = createStorageMock();
    const secretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    const initialState = createLoadedSettingsState(
      await storage.readProfileRecord(),
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
      },
      true,
      false,
      createDefaultSymptomRecords(),
      createExportState(),
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.21:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
      },
    );

    const result = await saveBackupSyncDraft(storage, secretStore, initialState, {
      allowStoredSecretReset: true,
    });

    expect(result).toEqual({
      ok: true,
      state: expect.objectContaining({
        savedSyncPreferences: expect.objectContaining({
          endpointInput: "192.168.1.21:8080",
          normalizedEndpoint: "http://192.168.1.21:8080",
          setupStatus: "not_configured",
          preparedAt: null,
        }),
        syncPreferences: expect.objectContaining({
          endpointInput: "192.168.1.21:8080",
          normalizedEndpoint: "http://192.168.1.21:8080",
          setupStatus: "not_configured",
          preparedAt: null,
        }),
        hasStoredSyncSecrets: false,
      }),
    });
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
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
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      screenCaptureProtectionEnabled: true,
      dismissedCalendarPredictionNoticeKey: null,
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
    readDayLogSummary: jest.fn().mockResolvedValue({
      totalEntries: 1,
      hasData: true,
      dateFrom: "2026-03-10",
      dateTo: "2026-03-10",
    }),
    ...overrides,
  });
}

function createExportState() {
  return {
    values: {
      preset: "all" as const,
      fromDate: "2026-03-10",
      toDate: "2026-03-18",
    },
    availableSummary: {
      totalEntries: 1,
      hasData: true,
      dateFrom: "2026-03-10",
      dateTo: "2026-03-10",
    },
    summary: {
      totalEntries: 1,
      hasData: true,
      dateFrom: "2026-03-10",
      dateTo: "2026-03-10",
    },
    bounds: {
      minDate: "2026-03-10",
      maxDate: "2026-03-18",
    },
  };
}
