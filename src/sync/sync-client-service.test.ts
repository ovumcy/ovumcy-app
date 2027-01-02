import { acceptedPassword } from "../test/accepted-password";
import { readFileSync } from "fs";
import { join } from "path";

import { fromByteArray, toByteArray } from "base64-js";

import { createEmptyDayLogRecord } from "../models/day-log";
import {
  buildLegacySyncPayloadAad,
  buildLegacyV2SyncPayloadAad,
  buildSyncPayloadAad,
  createRecoveredSyncSecretsRecord,
  createSyncSecretsRecord,
  decryptSyncPayload,
  encryptSyncPayload,
} from "../security/sync-crypto";
import type { SyncSecretStore } from "../security/sync-secret-store";
import {
  createLocalAppStorageMock,
  lastReplacement,
} from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { expectRefreshesShareOneRetryKey } from "../test/refresh-retry-key";
import type { SyncAPIClient } from "./sync-api-client";
import {
  createDefaultSyncPreferencesRecord,
  type EncryptedSyncEnvelope,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import {
  clearLocalSyncSession,
  connectSyncAccount,
  disconnectSyncAccount,
  finalizeSyncSessionAfterTOTP,
  listSyncDevices,
  loadConnectedSyncCapabilities,
  persistGuestPartnerSession,
  recoverSyncAccess,
  removeSyncDevice,
  requiresUploadOverBackupConfirmation,
  runSyncRestore,
  type RestoreOlderBackupGuard,
  runSyncUpload,
  upgradeGuestPartnerAccount,
} from "./sync-client-service";
import {
  advanceSyncWipeEpoch,
  readSyncWipeEpoch,
  runSyncRestoreWrite,
} from "./sync-wipe-epoch";
import {
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  SYNC_SNAPSHOT_SCHEMA_VERSION,
} from "./sync-snapshot-service";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import {
  ensureFreshManagedSession,
  resetManagedSessionRefreshStateForTests,
  writeNewManagedSession,
} from "./managed-session-refresh-service";
import { runAsWebPlatform } from "../test/lan-http-platform";

runAsWebPlatform();

// The stored record an upload checks against: same self-hosted target and floor
// as the preferences those tests pass in.
function createSelfHostedUploadStorage() {
  return createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn().mockResolvedValue({
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
      lastRemoteGeneration: 100,
    }),
  });
}

// A device whose stored connection is the own server the uploads and restores
// below name.
function createSelfHostedStorageMock() {
  return createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn().mockResolvedValue({
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted",
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
    }),
  });
}

describe("sync-client-service", () => {
  it("registers a prepared managed device through ovumcy-managed without touching the sync endpoint", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn();
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        register: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
      }),
    );

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
      },
      {
        login: "alice@example.com",
        password: "correct horse battery staple",
      },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      capabilities: expect.objectContaining({
        mode: "managed",
        syncEnabled: true,
      }),
      preferences: expect.objectContaining({
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        setupStatus: "connected",
      }),
    });
    expect(apiClientFactory).not.toHaveBeenCalled();
    expect(managedClientFactory).toHaveBeenCalledTimes(1);
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({
        authSessionToken: null,
        managedAuthSessionToken: "managed-session-1",
      }),
    );
  });

  it("rejects a register password below the minimum before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn();
    const managedClientFactory = jest.fn();

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-20T08:00:00.000Z",
      },
      { login: "alice", password: "short" },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "password_too_short" });
    expect(apiClientFactory).not.toHaveBeenCalled();
    expect(managedClientFactory).not.toHaveBeenCalled();
  });

  it("does NOT pre-validate password length on login (legacy short passwords stay the server's call)", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    // A short password on login must reach the client, which surfaces the
    // server's invalid_credentials rather than a client-side length error.
    const login = jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "invalid_credentials" });
    const apiClientFactory = jest
      .fn()
      .mockReturnValue(createAPIClientMock({ login }));

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-20T08:00:00.000Z",
      },
      { login: "alice", password: "short" },
      "login",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "invalid_credentials" });
    expect(login).toHaveBeenCalledTimes(1);
  });

  it("connects a prepared device and uploads the wrapped recovery key when supported", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "local_ready" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
    };
    const putRecoveryKey = jest.fn().mockResolvedValue({
      ok: true,
      recoveryKey: preparedSecrets.record.wrappedKey,
    });
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        register: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "account-1",
            sessionToken: "session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
          },
        }),
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        attachDevice: jest.fn().mockResolvedValue({
          ok: true,
          device: {
            deviceID: preparedSecrets.record.device.deviceID,
            deviceLabel: preparedSecrets.record.device.deviceLabel,
            createdAt: preparedSecrets.record.device.createdAt,
            lastSeenAt: preparedSecrets.record.device.createdAt,
          },
        }),
        putRecoveryKey,
      }),
    );

    const result = await connectSyncAccount(
      storage,
      secretStore,
      preferences,
      {
        login: "alice@example.com",
        password: "correct horse battery staple",
      },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      capabilities: expect.objectContaining({
        mode: "self_hosted",
        recoverySupported: true,
        syncEnabled: true,
      }),
      preferences: expect.objectContaining({
        normalizedEndpoint: "http://192.168.1.20:8080",
        setupStatus: "connected",
        lastSyncedAt: null,
      }),
    });
    expect(putRecoveryKey).toHaveBeenCalledWith(
      "session-1",
      preparedSecrets.record.wrappedKey,
      { currentPassword: "correct horse battery staple" },
    );
    expect(JSON.stringify(await secretStore.readSyncSecrets())).not.toContain(
      "correct horse battery staple",
    );
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({
        authSessionToken: "session-1",
        authSessionBaseURL: "http://192.168.1.20:8080",
      }),
    );
  });

  it("uploads an encrypted sync snapshot and refreshes recovery key storage when supported", async () => {
    const dayLog = {
      ...createEmptyDayLogRecord("2026-03-10"),
      isPeriod: true,
      notes: "Cycle start",
    };
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
    };
    const storage = createLocalAppStorageMock({
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: 1,
        hasData: true,
        dateFrom: "2026-03-10",
        dateTo: "2026-03-10",
      }),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([dayLog]),
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
    });
    const putRecoveryKey = jest.fn().mockResolvedValue({
      ok: true,
      recoveryKey: preparedSecrets.record.wrappedKey,
    });
    const putBlob = jest.fn().mockImplementation(async (_token, input) => {
      const encryptedEnvelope = JSON.parse(
        new TextDecoder().decode(toByteArray(input.ciphertextBase64)),
      ) as EncryptedSyncEnvelope;
      const snapshot = decodeSyncSnapshot(
        decryptSyncPayload(
          preparedSecrets.record.masterKeyHex,
          encryptedEnvelope,
          buildSyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION, input.generation),
        ),
      );

      expect(snapshot.dayLogs).toEqual([dayLog]);
      expect(snapshot.profile).toEqual(
        expect.objectContaining({ cycleLength: 28 }),
      );
      expect(input.schemaVersion).toBe(SYNC_SNAPSHOT_SCHEMA_VERSION);

      return {
        ok: true,
        blob: {
          schemaVersion: input.schemaVersion,
          generation: input.generation,
          checksumSHA256: input.checksumSHA256,
          ciphertextBase64: input.ciphertextBase64,
          ciphertextSize: toByteArray(input.ciphertextBase64).byteLength,
          updatedAt: "2026-03-20T08:10:00.000Z",
        },
      };
    });
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        putRecoveryKey,
        putBlob,
      }),
    );

    const result = await runSyncUpload(
      storage,
      secretStore,
      preferences,
      new Date("2026-03-20T08:10:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      preferences: expect.objectContaining({
        setupStatus: "connected",
        lastRemoteGeneration: expect.any(Number),
        lastSyncedAt: "2026-03-20T08:10:00.000Z",
      }),
    });
    expect(putRecoveryKey).toHaveBeenCalledWith(
      "session-1",
      preparedSecrets.record.wrappedKey,
      undefined,
    );
    expect(putBlob).toHaveBeenCalledTimes(1);
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        lastSyncedAt: "2026-03-20T08:10:00.000Z",
      }),
      { pendingBlobWrites: [] },
    );
  });

  it("flags upload-over-backup only for never-synced installs facing an existing remote blob", () => {
    expect(
      requiresUploadOverBackupConfirmation({
        lastRemoteGeneration: null,
        remoteBackupExists: true,
      }),
    ).toBe(true);
    expect(
      requiresUploadOverBackupConfirmation({
        lastRemoteGeneration: null,
        remoteBackupExists: false,
      }),
    ).toBe(false);
    expect(
      requiresUploadOverBackupConfirmation({
        lastRemoteGeneration: 42,
        remoteBackupExists: true,
      }),
    ).toBe(false);
  });

  describe("upload-over-backup guard in runSyncUpload", () => {
    function createUploadGuardHarness(options: {
      lastRemoteGeneration: number | null;
      remoteBlobExists: boolean;
    }) {
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock({
        ...preparedSecrets.record,
        authSessionToken: "session-1",
        authSessionBaseURL: "http://192.168.1.20:8080",
      });
      const preferences = {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted" as const,
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected" as const,
        preparedAt: "2026-03-20T08:00:00.000Z",
        lastRemoteGeneration: options.lastRemoteGeneration,
      };
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
      });
      const getBlob = jest.fn().mockResolvedValue(
        options.remoteBlobExists
          ? {
              ok: true,
              blob: {
                schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
                generation: 999,
                checksumSHA256: "aa",
                ciphertextBase64: "bb",
                ciphertextSize: 2,
                updatedAt: "2026-03-19T00:00:00.000Z",
              },
            }
          : { ok: false, errorCode: "blob_not_found" },
      );
      const putBlob = jest.fn().mockImplementation(async (_token, input) => ({
        ok: true,
        blob: {
          schemaVersion: input.schemaVersion,
          generation: input.generation,
          checksumSHA256: input.checksumSHA256,
          ciphertextBase64: input.ciphertextBase64,
          ciphertextSize: 3,
          updatedAt: "2026-03-20T08:10:00.000Z",
        },
      }));
      const apiClientFactory = jest.fn().mockReturnValue(
        createAPIClientMock({
          getCapabilities: jest.fn().mockResolvedValue({
            ok: true,
            capabilities: {
              mode: "self_hosted",
              syncEnabled: true,
              recoverySupported: false,
              pushSupported: false,
              portalSupported: false,
              advancedCloudInsights: false,
              maxDevices: 5,
              maxBlobBytes: 16 << 20,
            },
          }),
          getBlob,
          putBlob,
        }),
      );

      return { storage, secretStore, preferences, getBlob, putBlob, apiClientFactory };
    }

    it("requires the confirmation and aborts on decline for a fresh install over an existing backup", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });
      const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(false);

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "upload_over_backup_declined",
      });
      expect(confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
      expect(harness.putBlob).not.toHaveBeenCalled();
      expect(harness.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    });

    it("refuses a fresh install's upload over a backup of a newer schema version, asking nothing and sending nothing", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });
      harness.getBlob.mockResolvedValue({
        ok: true,
        blob: {
          schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION + 1,
          generation: 999,
          checksumSHA256: "aa",
          ciphertextBase64: "bb",
          ciphertextSize: 2,
          updatedAt: "2026-03-19T00:00:00.000Z",
        },
      });
      const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(true);

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result).toEqual({ ok: false, errorCode: "backup_from_newer_app" });
      expect(confirmUploadOverExistingBackup).not.toHaveBeenCalled();
      expect(harness.putBlob).not.toHaveBeenCalled();
      expect(harness.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    });

    it("proceeds with the upload when the owner explicitly confirms the overwrite", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });
      const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(true);

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result.ok).toBe(true);
      expect(confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
      expect(harness.putBlob).toHaveBeenCalledTimes(1);
    });

    it("refuses a backup the server cannot take before asking to overwrite", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });
      const client = harness.apiClientFactory();
      jest.mocked(client.getCapabilities).mockResolvedValue({
        ok: true,
        capabilities: { ...(await client.getCapabilities("s")).capabilities!, maxBlobBytes: 1 },
      } as Awaited<ReturnType<SyncAPIClient["getCapabilities"]>>);
      const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(true);

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result).toEqual({ ok: false, errorCode: "backup_too_large" });
      expect(confirmUploadOverExistingBackup).not.toHaveBeenCalled();
    });

    it.each([
      ["a wipe", () => advanceSyncWipeEpoch()],
      ["a restore", () => void runSyncRestoreWrite(async () => undefined)],
    ])("writes nothing when %s lands while the overwrite confirm is open", async (_label, land) => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });
      const confirmUploadOverExistingBackup = jest.fn().mockImplementation(async () => {
        land();
        return true;
      });

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
      expect(harness.apiClientFactory().putRecoveryKey).not.toHaveBeenCalled();
      expect(harness.putBlob).not.toHaveBeenCalled();
    });

    it("does not ask to overwrite when the capabilities read fails", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });
      jest.mocked(harness.apiClientFactory().getCapabilities).mockResolvedValue({
        ok: false,
        errorCode: "network_failed",
      } as Awaited<ReturnType<SyncAPIClient["getCapabilities"]>>);
      const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(true);

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result.ok).toBe(false);
      expect(confirmUploadOverExistingBackup).not.toHaveBeenCalled();
      expect(harness.putBlob).not.toHaveBeenCalled();
    });

    it("writes nothing when a wipe starts during the read after the overwrite confirm", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });
      const confirmUploadOverExistingBackup = jest.fn().mockImplementation(async () => {
        const stored = await harness.storage.readSyncPreferencesRecord();
        jest.mocked(harness.storage.readSyncPreferencesRecord).mockImplementationOnce(async () => {
          advanceSyncWipeEpoch();
          return stored;
        });
        return true;
      });

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
      expect(harness.apiClientFactory().putRecoveryKey).not.toHaveBeenCalled();
      expect(harness.putBlob).not.toHaveBeenCalled();
    });

    it.each([
      ["sync target", { normalizedEndpoint: "http://192.168.1.99:8080" }],
      ["account", { accountId: "account-other" }],
      ["readable record", null],
    ])("writes nothing when the stored %s changes while the overwrite confirm is open", async (_label, change) => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });
      const before = await harness.storage.readSyncPreferencesRecord();
      const confirmUploadOverExistingBackup = jest.fn().mockImplementation(async () => {
        if (change === null) {
          jest.mocked(harness.storage.readSyncPreferencesRecord).mockRejectedValue(new Error("x"));
        } else {
          jest.mocked(harness.storage.readSyncPreferencesRecord).mockResolvedValue({
            ...before,
            ...change,
          });
        }
        return true;
      });

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
      expect(harness.apiClientFactory().putRecoveryKey).not.toHaveBeenCalled();
      expect(harness.putBlob).not.toHaveBeenCalled();
    });

    it("writes nothing when a restore starts during the capabilities read", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: 5,
        remoteBlobExists: true,
      });
      const client = harness.apiClientFactory();
      const capabilities = await client.getCapabilities("s");
      jest.mocked(client.getCapabilities).mockImplementation(async () => {
        void runSyncRestoreWrite(async () => undefined);
        return capabilities;
      });

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
      expect(client.putRecoveryKey).not.toHaveBeenCalled();
      expect(harness.putBlob).not.toHaveBeenCalled();
    });

    it("fails closed when no guard is wired and a remote backup exists", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: true,
      });

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "upload_over_backup_declined",
      });
      expect(harness.putBlob).not.toHaveBeenCalled();
    });

    it("uploads without any prompt on a fresh install when the server has no blob yet", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: false,
      });
      const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(false);

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result.ok).toBe(true);
      expect(harness.getBlob).toHaveBeenCalledTimes(1);
      expect(confirmUploadOverExistingBackup).not.toHaveBeenCalled();
      expect(harness.putBlob).toHaveBeenCalledTimes(1);
    });

    it("skips the remote probe entirely for an already-synced install", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: 456,
        remoteBlobExists: true,
      });
      const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(false);

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        { confirmUploadOverExistingBackup },
      );

      expect(result.ok).toBe(true);
      expect(harness.getBlob).not.toHaveBeenCalled();
      expect(confirmUploadOverExistingBackup).not.toHaveBeenCalled();
      expect(harness.putBlob).toHaveBeenCalledTimes(1);
    });

    it("fails closed when the remote-backup probe errors with anything but blob_not_found", async () => {
      const harness = createUploadGuardHarness({
        lastRemoteGeneration: null,
        remoteBlobExists: false,
      });
      (harness.getBlob as jest.Mock).mockResolvedValue({
        ok: false,
        errorCode: "network_failed",
      });

      const result = await runSyncUpload(
        harness.storage,
        harness.secretStore,
        harness.preferences,
        new Date("2026-03-20T08:10:00.000Z"),
        harness.apiClientFactory,
        undefined,
        {
          confirmUploadOverExistingBackup: jest.fn().mockResolvedValue(true),
        },
      );

      expect(result).toEqual({ ok: false, errorCode: "network_failed" });
      expect(harness.putBlob).not.toHaveBeenCalled();
    });
  });

  it("purges the managed billing cache when the local sync session is cleared", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "sync-session-1",
      managedAuthSessionToken: "managed-session-1",
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed" as const,
      setupStatus: "connected" as const,
      deviceLabel: "Pixel 7",
    };

    await clearLocalSyncSession(storage, secretStore, preferences);

    expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledWith({
      snapshot: null,
      dismissedOfferIDs: [],
    });
  });

  it.each(["sync-client-service.ts", "sync-setup-service.ts"])(
    "resets the billing cache in %s only through the mark-keeping session-boundary reset",
    (file) => {
      const source = readFileSync(join(__dirname, file), "utf8");
      expect(source).not.toMatch(
        /writeManagedBillingCacheRecord\(\s*createDefaultManagedBillingCacheRecord/,
      );
      expect(source).toMatch(
        /updateManagedBillingCacheRecord\(\s*resetManagedBillingCacheAtSessionBoundary/,
      );
    },
  );

  it("keeps the purchase-handoff owed mark, without its pause, across a sign-out and a sign-in", async () => {
    const storage = createLocalAppStorageMock();
    jest.mocked(storage.readManagedBillingCacheRecord).mockResolvedValue({
      snapshot: null,
      dismissedOfferIDs: ["offer-1"],
      cloudPurchaseHandoffOwed: true,
      cloudPurchaseHandoffRetry: { attempts: 2, nextAttemptAt: "2026-03-20T14:00:00.000Z" },
    });
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "sync-session-1",
      managedAuthSessionToken: "managed-session-1",
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed" as const,
      setupStatus: "connected" as const,
      deviceLabel: "Pixel 7",
    };

    await clearLocalSyncSession(storage, secretStore, preferences);
    const signedOut = jest.mocked(storage.writeManagedBillingCacheRecord).mock.calls;
    expect(signedOut.at(-1)?.[0]).toEqual({
      snapshot: null,
      dismissedOfferIDs: [],
      cloudPurchaseHandoffOwed: true,
    });

    jest.mocked(storage.writeManagedBillingCacheRecord).mockClear();
    const result = await connectSyncAccount(
      storage,
      createSyncSecretStoreMock(preparedSecrets.record),
      { ...preferences, setupStatus: "local_ready" },
      { login: "alice@example.com", password: "correct horse battery staple" },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
      jest.fn().mockReturnValue(
        createManagedClientMock({
          register: jest.fn().mockResolvedValue({
            ok: true,
            auth: {
              accountID: "managed-account-1",
              login: "a3f9-0c12-77be-4d01",
              sessionToken: "managed-session-2",
              sessionExpiresAt: "2026-03-21T08:00:00.000Z",
              entitlement: {
                syncAllowed: true,
                source: "manual",
                updatedAt: "2026-03-20T08:05:00.000Z",
                effectiveAt: "2026-03-20T08:05:00.000Z",
                explanation: "beta access",
              },
            },
          }),
        }),
      ),
    );

    expect(result.ok).toBe(true);
    const signedIn = jest.mocked(storage.writeManagedBillingCacheRecord).mock.calls;
    expect(signedIn.length).toBeGreaterThan(0);
    for (const [record] of signedIn) {
      expect(record).toEqual({ snapshot: null, dismissedOfferIDs: [], cloudPurchaseHandoffOwed: true });
    }
  });

  it("loads managed sync capabilities from the managed cloud session", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "stale-sync-session",
      managedAuthSessionToken: "managed-session-1",
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed" as const,
      normalizedEndpoint: "https://sync.ovumcy.cloud",
      setupStatus: "connected" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
      deviceLabel: "Pixel 7",
    };
    const apiClientFactory = jest.fn();
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({
          ok: true,
          session: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: false,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "plan inactive",
            },
          },
        }),
      }),
    );

    await expect(
      loadConnectedSyncCapabilities(
        secretStore,
        preferences,
        apiClientFactory,
        managedClientFactory,
      ),
    ).resolves.toEqual({
      ok: true,
      capabilities: expect.objectContaining({
        mode: "managed",
      }),
    });
    expect(apiClientFactory).not.toHaveBeenCalled();
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({
        authSessionToken: null,
        managedAuthSessionToken: "managed-session-1",
      }),
    );
  });

  it("restores sync access from a recovery phrase and server-side recovery package", async () => {
    const storage = createLocalAppStorageMock();
    const originalSecrets = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock();
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      deviceLabel: "Recovered Pixel",
      setupStatus: "not_configured" as const,
      preparedAt: null,
    };
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "account-1",
            sessionToken: "session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
          },
        }),
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        getRecoveryKey: jest.fn().mockResolvedValue({
          ok: true,
          recoveryKey: originalSecrets.record.wrappedKey,
        }),
        attachDevice: jest.fn().mockResolvedValue({
          ok: true,
          device: {
            deviceID: "recovered-device",
            deviceLabel: "Recovered Pixel",
            createdAt: "2026-03-20T08:05:00.000Z",
            lastSeenAt: "2026-03-20T08:05:00.000Z",
          },
        }),
      }),
    );

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      preferences,
      {
        login: "alice@example.com",
        password: "correct horse battery staple",
      },
      originalSecrets.recoveryPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      capabilities: expect.objectContaining({
        recoverySupported: true,
        syncEnabled: true,
      }),
      preferences: expect.objectContaining({
        normalizedEndpoint: "http://192.168.1.20:8080",
        setupStatus: "connected",
      }),
    });

    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets).toEqual(
      expect.objectContaining({
        authSessionToken: "session-1",
        authSessionBaseURL: "http://192.168.1.20:8080",
        masterKeyHex: originalSecrets.record.masterKeyHex,
        wrappedKey: originalSecrets.record.wrappedKey,
        device: expect.objectContaining({
          deviceLabel: "Recovered Pixel",
        }),
      }),
    );
    expect(storedSecrets?.device.deviceID).not.toBe(
      originalSecrets.record.device.deviceID,
    );
  });

  it("recovers managed sync access through managed auth and a bridge-minted sync session", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const originalSecrets = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getRecoveryKey: jest.fn().mockResolvedValue({
          ok: true,
          recoveryKey: originalSecrets.record.wrappedKey,
        }),
        attachDevice: jest.fn().mockResolvedValue({
          ok: true,
          device: {
            deviceID: "recovered-device",
            deviceLabel: "Recovered Pixel",
            createdAt: "2026-03-20T08:05:00.000Z",
            lastSeenAt: "2026-03-20T08:05:00.000Z",
          },
        }),
        putRecoveryKey: jest.fn().mockResolvedValue({
          ok: true,
          recoveryKey: originalSecrets.record.wrappedKey,
        }),
      }),
    );
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
        createSyncSession: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            sessionToken: "sync-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
          },
        }),
      }),
    );

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Recovered Pixel",
      },
      {
        login: "a3f9-0c12-77be-4d01",
        password: "correct horse battery staple",
      },
      originalSecrets.recoveryPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      capabilities: expect.objectContaining({
        mode: "managed",
        recoverySupported: true,
      }),
      preferences: expect.objectContaining({
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        setupStatus: "connected",
      }),
    });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({
        authSessionToken: "sync-session-1",
        managedAuthSessionToken: "managed-session-1",
        masterKeyHex: originalSecrets.record.masterKeyHex,
      }),
    );
  });

  it("rejects an invalid recovery phrase before attempting network recovery", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      deviceLabel: "Recovered Pixel",
    };
    const apiClientFactory = jest.fn();

    await expect(
      recoverSyncAccess(
        storage,
        secretStore,
        preferences,
        {
          login: "alice@example.com",
          password: "correct horse battery staple",
        },
        "not a valid mnemonic",
        new Date("2026-03-20T08:05:00.000Z"),
        apiClientFactory,
      ),
    ).resolves.toEqual({
      ok: false,
      errorCode: "invalid_recovery_phrase",
    });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("restores a remote encrypted blob back into canonical local storage", async () => {
    const storage = createSelfHostedStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
    };
    const dayLog = {
      ...createEmptyDayLogRecord("2026-03-11"),
      mood: 5,
    };
    const snapshotPayload = encodeSyncSnapshot({
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: "2026-03-20T08:12:00.000Z",
      bootstrapState: await storage.readBootstrapState(),
      profile: await storage.readProfileRecord(),
      symptomRecords: await storage.listSymptomRecords(),
      dayLogs: [dayLog],
      pregnancies: [],
      kickSessions: [],
      contractionSessions: [],
      postpartumRecords: [],
      screeningResponses: [],
    });
    const encryptedEnvelope = encryptSyncPayload(
      preparedSecrets.record.masterKeyHex,
      snapshotPayload,
      buildSyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION, 456),
    );
    const ciphertextBytes = new TextEncoder().encode(
      JSON.stringify(encryptedEnvelope),
    );
    const ciphertextBase64 = fromByteArray(ciphertextBytes);
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getBlob: jest.fn().mockResolvedValue({
          ok: true,
          blob: {
            schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
            generation: 456,
            checksumSHA256: "aa",
            ciphertextBase64,
            ciphertextSize: ciphertextBytes.byteLength,
            updatedAt: "2026-03-20T08:12:00.000Z",
          },
        }),
      }),
    );

    const reminderScheduler = { sync: jest.fn().mockResolvedValue("scheduled") };

    const result = await runSyncRestore(
      storage,
      secretStore,
      preferences,
      apiClientFactory,
      undefined,
      reminderScheduler,
    );

    expect(result).toEqual({
      ok: true,
      preferences: expect.objectContaining({
        lastRemoteGeneration: 456,
        lastSyncedAt: "2026-03-20T08:12:00.000Z",
        setupStatus: "connected",
      }),
      entriesLeftOut: 0,
    });
    // The applied snapshot replaced the plan inputs: one schedule rebuild.
    expect(reminderScheduler.sync).toHaveBeenCalledTimes(1);
    expect(storage.replaceAllLocalData).toHaveBeenCalledTimes(1);
    expect(lastReplacement(storage)?.dayLogs).toEqual([dayLog]);
    expect(lastReplacement(storage)?.syncPreferences).toMatchObject({
      lastRemoteGeneration: 456,
      restoreInProgress: false,
    });
  });

  it("clears only the auth session when disconnecting an existing sync account", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
    };
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
    });
    const logout = jest.fn().mockResolvedValue({ ok: true });
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        logout,
      }),
    );

    const result = await disconnectSyncAccount(
      storage,
      secretStore,
      preferences,
      apiClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      preferences: expect.objectContaining({
        setupStatus: "local_ready",
      }),
      superseded: false,
      remoteSignOut: "confirmed",
    });
    expect(logout).toHaveBeenCalledWith("session-1");
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({
        authSessionToken: null,
      }),
    );
  });

  it("reports a self-hosted sign-out unconfirmed when the server logout fails and still clears locally", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
    };
    const logout = jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" });

    const result = await disconnectSyncAccount(
      createLocalAppStorageMock(),
      secretStore,
      preferences,
      jest.fn().mockReturnValue(createAPIClientMock({ logout })),
    );

    expect(result.remoteSignOut).toBe("unconfirmed");
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ authSessionToken: null }),
    );
  });

  it("reports a sign-out confirmed when no server session was held", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );

    const result = await disconnectSyncAccount(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(preparedSecrets.record),
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted" as const,
        endpointInput: "192.168.1.20:8080",
        setupStatus: "local_ready" as const,
      },
      jest.fn(),
    );

    expect(result.remoteSignOut).toBe("confirmed");
  });

  it("clears both managed and sync sessions when disconnecting managed cloud access", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "sync-session-1",
      authSessionBaseURL: "https://sync.ovumcy.cloud",
      managedAuthSessionToken: "managed-session-1",
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed" as const,
      normalizedEndpoint: "https://sync.ovumcy.cloud",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
    };
    const syncLogout = jest.fn().mockResolvedValue({ ok: true });
    const managedLogout = jest.fn().mockResolvedValue({ ok: true });

    const result = await disconnectSyncAccount(
      storage,
      secretStore,
      preferences,
      jest.fn().mockReturnValue(
        createAPIClientMock({
          logout: syncLogout,
        }),
      ),
      jest.fn().mockReturnValue(
        createManagedClientMock({
          logout: managedLogout,
        }),
      ),
    );

    expect(result).toEqual({
      ok: true,
      preferences: expect.objectContaining({
        setupStatus: "local_ready",
      }),
      superseded: false,
      remoteSignOut: "confirmed",
    });
    expect(syncLogout).toHaveBeenCalledWith("sync-session-1");
    expect(managedLogout).toHaveBeenCalledWith({
      sessionToken: "managed-session-1",
      refreshToken: null,
    });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({
        authSessionToken: null,
        managedAuthSessionToken: null,
      }),
    );
  });

  describe("managed logout and the refresh family", () => {
    const managedPreferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed" as const,
      normalizedEndpoint: "https://sync.ovumcy.cloud",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
    };
    const storedCredentials = {
      sessionToken: "managed-session-old",
      refreshToken: "refresh-old",
    };

    function createManagedSecretStore(
      overrides: Partial<SyncSecretsRecord> = {},
    ) {
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      return createSyncSecretStoreMock({
        ...preparedSecrets.record,
        managedAuthSessionToken: "managed-session-old",
        managedAuthSessionExpiresAt: "2026-11-18T11:00:00.000Z",
        managedRefreshToken: "refresh-old",
        managedRefreshTokenExpiresAt: "2026-12-18T12:00:00.000Z",
        ...overrides,
      });
    }

    async function expectManagedCredentialsWiped(secretStore: SyncSecretStore) {
      await expect(secretStore.readSyncSecrets()).resolves.toEqual(
        expect.objectContaining({
          managedAuthSessionToken: null,
          managedAuthSessionExpiresAt: null,
          managedRefreshToken: null,
          managedRefreshTokenExpiresAt: null,
        }),
      );
    }

    beforeEach(() => {
      resetManagedSessionRefreshStateForTests();
    });

    it("sends the stored bearer and refresh token in one logout, with no renewal first", async () => {
      const secretStore = createManagedSecretStore();
      const refreshSession = jest.fn();
      const logout = jest.fn().mockResolvedValue({ ok: true });

      await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn(),
        jest.fn().mockReturnValue(
          createManagedClientMock({ refreshSession, logout }),
        ),
      );

      expect(refreshSession).not.toHaveBeenCalled();
      expect(logout).toHaveBeenCalledTimes(1);
      expect(logout).toHaveBeenCalledWith(storedCredentials);
      await expectManagedCredentialsWiped(secretStore);
    });

    it("logs out with the refresh token alone when no access session is stored", async () => {
      const secretStore = createManagedSecretStore({
        managedAuthSessionToken: null,
        managedAuthSessionExpiresAt: null,
      });
      const logout = jest.fn().mockResolvedValue({ ok: true });

      await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn(),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
      );

      expect(logout).toHaveBeenCalledWith({
        sessionToken: null,
        refreshToken: "refresh-old",
      });
      await expectManagedCredentialsWiped(secretStore);
    });

    it("retries a logout the server rolled back once", async () => {
      const secretStore = createManagedSecretStore();
      const logout = jest
        .fn()
        .mockResolvedValueOnce({ ok: false, errorCode: "network_failed" })
        .mockResolvedValueOnce({ ok: true });

      await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn(),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
      );

      expect(logout).toHaveBeenCalledTimes(2);
      expect(logout).toHaveBeenNthCalledWith(2, storedCredentials);
    });

    it.each(["unauthorized", "rate_limited", "generic"] as const)(
      "does not retry a logout the server refused with %s and still clears locally",
      async (errorCode) => {
        const secretStore = createManagedSecretStore();
        const logout = jest.fn().mockResolvedValue({ ok: false, errorCode });

        await disconnectSyncAccount(
          createLocalAppStorageMock(),
          secretStore,
          managedPreferences,
          jest.fn(),
          jest.fn().mockReturnValue(createManagedClientMock({ logout })),
        );

        expect(logout).toHaveBeenCalledTimes(1);
        await expectManagedCredentialsWiped(secretStore);
      },
    );

    it("clears locally after two failed logouts", async () => {
      const secretStore = createManagedSecretStore();
      const logout = jest
        .fn()
        .mockResolvedValue({ ok: false, errorCode: "network_failed" });

      const result = await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn(),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
      );

      expect(logout).toHaveBeenCalledTimes(2);
      expect(result.preferences.setupStatus).toBe("local_ready");
      await expectManagedCredentialsWiped(secretStore);
    });

    it("clears locally once the server phase outlasts its timeout", async () => {
      const secretStore = createManagedSecretStore({
        authSessionToken: "sync-session-1",
      });
      const hanging = () => new Promise<never>(() => undefined);
      const syncLogout = jest.fn(hanging);
      const managedLogout = jest.fn(hanging);

      const result = await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn().mockReturnValue(createAPIClientMock({ logout: syncLogout })),
        jest.fn().mockReturnValue(
          createManagedClientMock({ logout: managedLogout }),
        ),
        5,
      );

      expect(managedLogout).toHaveBeenCalledTimes(1);
      expect(result.preferences.setupStatus).toBe("local_ready");
      await expectManagedCredentialsWiped(secretStore);
      await expect(secretStore.readSyncSecrets()).resolves.toEqual(
        expect.objectContaining({ authSessionToken: null }),
      );
    });

    it("clears locally when a logout throws", async () => {
      const secretStore = createManagedSecretStore();
      const logout = jest.fn().mockRejectedValue(new Error("boom"));

      await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn(),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
      );

      await expectManagedCredentialsWiped(secretStore);
    });

    async function disconnectWith(
      managedLogout: jest.Mock,
      options: { syncLogout?: jest.Mock; timeoutMs?: number } = {},
    ) {
      const secretStore = createManagedSecretStore(
        options.syncLogout ? { authSessionToken: "sync-session-1" } : {},
      );
      const result = await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest
          .fn()
          .mockReturnValue(createAPIClientMock({ logout: options.syncLogout ?? jest.fn() })),
        jest.fn().mockReturnValue(createManagedClientMock({ logout: managedLogout })),
        options.timeoutMs,
      );
      await expectManagedCredentialsWiped(secretStore);
      return result;
    }

    it("reports the sign-out confirmed when the server revoked the session", async () => {
      const result = await disconnectWith(jest.fn().mockResolvedValue({ ok: true }));

      expect(result.remoteSignOut).toBe("confirmed");
    });

    it("reports the sign-out confirmed when the server already held no live session", async () => {
      const result = await disconnectWith(
        jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
      );

      expect(result.remoteSignOut).toBe("confirmed");
    });

    it("reports the sign-out confirmed when the retry after a rolled-back logout succeeds", async () => {
      const result = await disconnectWith(
        jest
          .fn()
          .mockResolvedValueOnce({ ok: false, errorCode: "network_failed" })
          .mockResolvedValueOnce({ ok: true }),
      );

      expect(result.remoteSignOut).toBe("confirmed");
    });

    it("reports the sign-out unconfirmed after two failed logouts", async () => {
      const result = await disconnectWith(
        jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
      );

      expect(result.remoteSignOut).toBe("unconfirmed");
    });

    it("reports the sign-out unconfirmed when the server refused the logout", async () => {
      const result = await disconnectWith(
        jest.fn().mockResolvedValue({ ok: false, errorCode: "rate_limited" }),
      );

      expect(result.remoteSignOut).toBe("unconfirmed");
    });

    it("reports the sign-out unconfirmed when a logout throws", async () => {
      const result = await disconnectWith(jest.fn().mockRejectedValue(new Error("boom")));

      expect(result.remoteSignOut).toBe("unconfirmed");
    });

    it("reports the sign-out unconfirmed when the server phase outlasts its timeout", async () => {
      const result = await disconnectWith(
        jest.fn(() => new Promise<never>(() => undefined)),
        { timeoutMs: 5 },
      );

      expect(result.remoteSignOut).toBe("unconfirmed");
    });

    it("reports the sign-out unconfirmed when the sync session logout fails though the account logout succeeded", async () => {
      const result = await disconnectWith(jest.fn().mockResolvedValue({ ok: true }), {
        syncLogout: jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
      });

      expect(result.remoteSignOut).toBe("unconfirmed");
    });

    async function startRenewalInFlight(secretStore: SyncSecretStore) {
      type RefreshOutcome = Awaited<
        ReturnType<ManagedCloudAPIClient["refreshSession"]>
      >;
      let finishRefresh: (value: RefreshOutcome) => void = () => undefined;
      const refreshSession = jest.fn(
        (_refreshToken: string, _retryKey?: string) =>
          new Promise<RefreshOutcome>((resolve) => {
            finishRefresh = resolve;
          }),
      );
      const renewal = ensureFreshManagedSession(
        secretStore,
        new Date("2026-11-18T12:00:00.000Z"),
        jest.fn().mockReturnValue(createManagedClientMock({ refreshSession })),
      );
      const renewed = {
        ok: true,
        auth: {
          sessionToken: "managed-session-new",
          sessionExpiresAt: "2026-11-19T12:00:00.000Z",
          refreshToken: "refresh-new",
          refreshTokenExpiresAt: "2026-12-18T12:00:00.000Z",
        },
      };
      await new Promise((resolve) => setTimeout(resolve, 0));
      const retryKey = expectRefreshesShareOneRetryKey(refreshSession, "refresh-old", 1);
      // Stored before the request went out.
      expect((await secretStore.readSyncSecrets())?.managedRefreshRetryKey).toBe(retryKey);
      return {
        renewal,
        finish: () => finishRefresh(renewed as unknown as RefreshOutcome),
      };
    }

    it("waits for a renewal in flight and revokes the tokens it wrote", async () => {
      const secretStore = createManagedSecretStore();
      const { renewal, finish } = await startRenewalInFlight(secretStore);
      const logout = jest.fn().mockResolvedValue({ ok: true });

      const disconnect = disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn(),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
      );
      await Promise.resolve();
      expect(logout).not.toHaveBeenCalled();
      finish();
      await disconnect;
      await renewal;

      expect(logout).toHaveBeenCalledTimes(1);
      expect(logout).toHaveBeenCalledWith({
        sessionToken: "managed-session-new",
        refreshToken: "refresh-new",
      });
      await expectManagedCredentialsWiped(secretStore);
    });

    it("keeps a renewal that outlives the timeout from writing its tokens back", async () => {
      const secretStore = createManagedSecretStore();
      const { renewal, finish } = await startRenewalInFlight(secretStore);
      const logout = jest.fn();

      await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn(),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
        5,
      );
      finish();

      await expect(renewal).resolves.toEqual({
        ok: false,
        errorCode: "session_expired",
      });
      await expectManagedCredentialsWiped(secretStore);
      expect(logout).not.toHaveBeenCalled();
    });

    it("never revokes a session signed in after the timed-out disconnect gave up waiting", async () => {
      const secretStore = createManagedSecretStore();
      const { renewal, finish } = await startRenewalInFlight(secretStore);
      const logout = jest.fn().mockResolvedValue({ ok: true });
      const syncLogout = jest.fn().mockResolvedValue({ ok: true });

      await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn().mockReturnValue(createAPIClientMock({ logout: syncLogout })),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
        5,
      );
      const newSession = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      ).record;
      await writeNewManagedSession(
        secretStore,
        {
          ...newSession,
          authSessionToken: "sync-session-new",
          authSessionBaseURL: "https://sync.ovumcy.cloud",
          managedAuthSessionToken: "managed-session-fresh",
          managedAuthSessionExpiresAt: "2026-11-19T12:00:00.000Z",
          managedRefreshToken: "refresh-fresh",
          managedRefreshTokenExpiresAt: "2026-12-18T12:00:00.000Z",
        },
        readSyncWipeEpoch(),
      );

      finish();
      await renewal;
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(logout).not.toHaveBeenCalled();
      expect(syncLogout).not.toHaveBeenCalled();
      await expect(secretStore.readSyncSecrets()).resolves.toEqual(
        expect.objectContaining({
          managedAuthSessionToken: "managed-session-fresh",
          managedRefreshToken: "refresh-fresh",
          authSessionToken: "sync-session-new",
          authSessionBaseURL: "https://sync.ovumcy.cloud",
        }),
      );
    });

    function createNewManagedSession(): SyncSecretsRecord {
      return {
        ...createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"))
          .record,
        authSessionToken: "sync-session-new",
        authSessionBaseURL: "https://sync.ovumcy.cloud",
        managedAuthSessionToken: "managed-session-fresh",
        managedAuthSessionExpiresAt: "2026-11-19T12:00:00.000Z",
        managedRefreshToken: "refresh-fresh",
        managedRefreshTokenExpiresAt: "2026-12-18T12:00:00.000Z",
      };
    }

    it("signs out the session it read when a sign-in landed during the read, and keeps the new one", async () => {
      const secretStore = createManagedSecretStore();
      const logout = jest.fn().mockResolvedValue({ ok: true });
      const syncLogout = jest.fn().mockResolvedValue({ ok: true });
      const partnerShareSecretStore = { clearPartnerShareSecrets: jest.fn() };
      const read = secretStore.readSyncSecrets.bind(secretStore);
      let established: Promise<boolean> = Promise.resolve(false);
      jest.spyOn(secretStore, "readSyncSecrets").mockImplementationOnce(async () => {
        const stale = await read();
        established = writeNewManagedSession(
          secretStore,
          createNewManagedSession(),
          readSyncWipeEpoch(),
        );
        return stale;
      });

      const result = await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn().mockReturnValue(createAPIClientMock({ logout: syncLogout })),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
        undefined,
        partnerShareSecretStore,
      );
      await established;

      expect(logout).toHaveBeenCalledTimes(1);
      expect(logout).toHaveBeenCalledWith({
        sessionToken: "managed-session-old",
        refreshToken: "refresh-old",
      });
      expect(syncLogout).not.toHaveBeenCalledWith("sync-session-new");
      expect(result.remoteSignOut).toBe("confirmed");
      expect(result.superseded).toBe(true);
      expect(partnerShareSecretStore.clearPartnerShareSecrets).not.toHaveBeenCalled();
      await expect(secretStore.readSyncSecrets()).resolves.toEqual(
        expect.objectContaining({
          authSessionToken: "sync-session-new",
          authSessionBaseURL: "https://sync.ovumcy.cloud",
          managedAuthSessionToken: "managed-session-fresh",
          managedRefreshToken: "refresh-fresh",
        }),
      );
    });

    it("sends no logout when its read already returned the session established meanwhile", async () => {
      const secretStore = createManagedSecretStore();
      const logout = jest.fn().mockResolvedValue({ ok: true });
      const syncLogout = jest.fn().mockResolvedValue({ ok: true });
      const read = secretStore.readSyncSecrets.bind(secretStore);
      jest.spyOn(secretStore, "readSyncSecrets").mockImplementationOnce(async () => {
        await writeNewManagedSession(
          secretStore,
          createNewManagedSession(),
          readSyncWipeEpoch(),
        );
        return read();
      });

      const result = await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn().mockReturnValue(createAPIClientMock({ logout: syncLogout })),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
      );

      expect(logout).not.toHaveBeenCalled();
      expect(syncLogout).not.toHaveBeenCalled();
      expect(result.remoteSignOut).toBe("unconfirmed");
      expect(result.superseded).toBe(true);
    });

    it("does not resend a rolled-back logout of the session its read returned after a sign-in outran that read", async () => {
      const secretStore = createManagedSecretStore();
      const logout = jest
        .fn()
        .mockResolvedValue({ ok: false, errorCode: "network_failed" });
      const read = secretStore.readSyncSecrets.bind(secretStore);
      let established: Promise<boolean> = Promise.resolve(false);
      jest.spyOn(secretStore, "readSyncSecrets").mockImplementationOnce(async () => {
        const stale = await read();
        established = writeNewManagedSession(
          secretStore,
          createNewManagedSession(),
          readSyncWipeEpoch(),
        );
        return stale;
      });

      const result = await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn().mockReturnValue(createAPIClientMock()),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
      );
      await established;

      expect(logout).toHaveBeenCalledTimes(1);
      expect(result.remoteSignOut).toBe("unconfirmed");
    });

    it("does not resend a rolled-back logout once a session was established after the first send", async () => {
      const secretStore = createManagedSecretStore();
      const logout = jest.fn().mockImplementationOnce(async () => {
        await writeNewManagedSession(
          secretStore,
          createNewManagedSession(),
          readSyncWipeEpoch(),
        );
        return { ok: false, errorCode: "network_failed" };
      });

      const result = await disconnectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        managedPreferences,
        jest.fn().mockReturnValue(createAPIClientMock()),
        jest.fn().mockReturnValue(createManagedClientMock({ logout })),
      );

      expect(logout).toHaveBeenCalledTimes(1);
      expect(result.remoteSignOut).toBe("unconfirmed");
      await expect(secretStore.readSyncSecrets()).resolves.toEqual(
        expect.objectContaining({ managedRefreshToken: "refresh-fresh" }),
      );
    });

    it("never logs the refresh token or returns it from a failing disconnect", async () => {
      const consoleSpies = (
        ["log", "info", "warn", "error", "debug"] as const
      ).map((method) =>
        jest.spyOn(console, method).mockImplementation(() => undefined),
      );
      try {
        const secretStore = createManagedSecretStore();
        const logout = jest
          .fn()
          .mockResolvedValueOnce({ ok: false, errorCode: "network_failed" })
          .mockRejectedValueOnce(new Error("socket closed"));

        const result = await disconnectSyncAccount(
          createLocalAppStorageMock(),
          secretStore,
          managedPreferences,
          jest.fn(),
          jest.fn().mockReturnValue(createManagedClientMock({ logout })),
        );

        expect(JSON.stringify(result)).not.toContain("refresh-old");
        for (const spy of consoleSpies) {
          expect(JSON.stringify(spy.mock.calls)).not.toContain("refresh-old");
        }
      } finally {
        consoleSpies.forEach((spy) => spy.mockRestore());
      }
    });

    it("leaves managed credentials alone when disconnecting a self-hosted sync", async () => {
      const secretStore = createManagedSecretStore();
      const managedLogout = jest.fn();
      const selfHosted = {
        ...managedPreferences,
        mode: "self_hosted" as const,
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
      };

      await disconnectSyncAccount(
        createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHosted),
        }),
        secretStore,
        selfHosted,
        jest.fn().mockReturnValue(createAPIClientMock({ logout: jest.fn() })),
        jest.fn().mockReturnValue(
          createManagedClientMock({ logout: managedLogout }),
        ),
      );

      expect(managedLogout).not.toHaveBeenCalled();
      await expect(secretStore.readSyncSecrets()).resolves.toEqual(
        expect.objectContaining({
          managedAuthSessionToken: "managed-session-old",
          managedRefreshToken: "refresh-old",
        }),
      );
    });
  });
});

function createAPIClientMock(
  overrides: Partial<SyncAPIClient> = {},
): SyncAPIClient {
  return {
    register: jest.fn(),
    login: jest.fn(),
    logout: jest.fn(),
    getCapabilities: jest.fn(),
    // Default to "no package stored" so a self-hosted upload goes on to the
    // package write without an explicit override.
    getRecoveryKey: jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "recovery_package_not_found" }),
    attachDevice: jest.fn(),
    listDevices: jest.fn(),
    removeDevice: jest.fn(),
    // Default to "no remote backup yet" so fresh-generation upload tests pass
    // the upload-over-backup probe without an explicit override.
    getBlob: jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "blob_not_found" }),
    putRecoveryKey: jest.fn(),
    putBlob: jest.fn(),
    ...overrides,
  } as SyncAPIClient;
}

function createManagedClientMock(
  overrides: Partial<ManagedCloudAPIClient> = {},
): ManagedCloudAPIClient {
  return {
    register: jest.fn(),
    login: jest.fn(),
    getSession: jest.fn(),
    createSyncSession: jest.fn(),
    logout: jest.fn(),
    ...overrides,
  } as ManagedCloudAPIClient;
}

describe("connectSyncAccount recovery code surfacing", () => {
  it("surfaces the recovery code returned by managed register", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        register: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "default_register",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "Trial active.",
            },
            recoveryCode: "abcd1234abcd1234abcd1234abcd1234",
          },
        }),
      }),
    );

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
      },
      {
        login: "alice@example.com",
        password: "correct horse battery staple",
      },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
      managedClientFactory,
    );

    expect(result.ok).toBe(true);
    if (result.ok && !("totpChallengeRequired" in result)) {
      expect(result.recoveryCode).toBe(
        "abcd1234abcd1234abcd1234abcd1234",
      );
    }
  });

  it("does not surface a recovery code on managed login", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "default_register",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "Trial active.",
            },
          },
        }),
      }),
    );

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
      },
      {
        login: "a3f9-0c12-77be-4d01",
        password: "correct horse battery staple",
      },
      "login",
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
      managedClientFactory,
    );

    expect(result.ok).toBe(true);
    if (result.ok && !("totpChallengeRequired" in result)) {
      expect(result.recoveryCode).toBeUndefined();
    }
  });
});

describe("finalizeSyncSessionAfterTOTP", () => {
  it("persists the managed session and applies the entitlement from getSession", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const getSession = jest.fn().mockResolvedValue({
      ok: true,
      session: {
        accountID: "managed-account-1",
        login: "a3f9-0c12-77be-4d01",
        sessionExpiresAt: "2026-05-18T08:00:00.000Z",
        entitlement: {
          syncAllowed: true,
          source: "default_register",
          updatedAt: "2026-05-17T08:00:00.000Z",
          effectiveAt: "2026-05-17T08:00:00.000Z",
          explanation: "Trial active.",
        },
      },
    });
    const managedClientFactory = jest
      .fn()
      .mockReturnValue(createManagedClientMock({ getSession }));

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
      },
      { sessionToken: "managed-session-after-totp" },
      jest.fn(),
      managedClientFactory,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.capabilities.mode).toBe("managed");
      expect(result.capabilities.syncEnabled).toBe(true);
      expect(result.preferences.setupStatus).toBe("connected");
    }
    expect(getSession).toHaveBeenCalledWith("managed-session-after-totp");
    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets?.managedAuthSessionToken).toBe(
      "managed-session-after-totp",
    );
  });

  it("runs the community handshake (capabilities + attachDevice + recovery-key) for self-hosted mode", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClient = createAPIClientMock({
      getCapabilities: jest.fn().mockResolvedValue({
        ok: true,
        capabilities: {
          mode: "self_hosted",
          syncEnabled: true,
          recoverySupported: false,
          pushSupported: false,
          portalSupported: false,
          advancedCloudInsights: false,
          maxDevices: 5,
          maxBlobBytes: 16 << 20,
        },
      }),
      attachDevice: jest.fn().mockResolvedValue({
        ok: true,
        device: {
          deviceID: preparedSecrets.record.device.deviceID,
          deviceLabel: "Pixel 7",
          createdAt: "2026-05-17T08:00:00.000Z",
          lastSeenAt: "2026-05-17T08:00:00.000Z",
        },
      }),
    });
    const apiClientFactory = jest.fn().mockReturnValue(apiClient);

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
      },
      { sessionToken: "community-session-after-totp" },
      apiClientFactory,
      jest.fn(),
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.capabilities.mode).toBe("self_hosted");
    }
    expect(apiClient.attachDevice).toHaveBeenCalledWith(
      "community-session-after-totp",
      expect.objectContaining({ deviceLabel: "Pixel 7" }),
    );
    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets?.authSessionToken).toBe("community-session-after-totp");
  });

  it("rejects empty session tokens", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
      },
      { sessionToken: "" },
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
  });
});

describe("persistGuestPartnerSession session fence", () => {
  const GUEST = {
    sessionToken: "guest-session-1",
    sessionExpiresAt: "2026-05-05T08:00:00.000Z",
  };
  const NOW_FIXED = new Date("2026-04-05T08:00:00.000Z");

  async function storeWithManagedToken(token: string | null) {
    const secretStore = createSyncSecretStoreMock(null);
    await secretStore.writeSyncSecrets({
      ...createSyncSecretsRecord("Pixel 7", NOW_FIXED).record,
      managedAuthSessionToken: token,
    });
    return secretStore;
  }

  it("writes nothing when the store holds a session that was not there at the start", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = await storeWithManagedToken("owner-session");

    const result = await persistGuestPartnerSession(
      storage,
      secretStore,
      createDefaultSyncPreferencesRecord(),
      GUEST,
      NOW_FIXED,
      undefined,
      null,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
      "owner-session",
    );
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes nothing when a different session replaced the one held at the start", async () => {
    const secretStore = await storeWithManagedToken("second-session");

    const result = await persistGuestPartnerSession(
      createLocalAppStorageMock(),
      secretStore,
      createDefaultSyncPreferencesRecord(),
      GUEST,
      NOW_FIXED,
      undefined,
      "first-session",
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
      "second-session",
    );
  });

  it("writes nothing when the session appears during the billing-cache write", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = await storeWithManagedToken(null);
    jest.mocked(storage.writeManagedBillingCacheRecord).mockImplementationOnce(async () => {
      await secretStore.writeSyncSecrets({
        ...createSyncSecretsRecord("Pixel 7", NOW_FIXED).record,
        managedAuthSessionToken: "owner-session",
      });
    });

    const result = await persistGuestPartnerSession(
      storage,
      secretStore,
      createDefaultSyncPreferencesRecord(),
      GUEST,
      NOW_FIXED,
      undefined,
      null,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
      "owner-session",
    );
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("still writes the guest session over the session the accept started with", async () => {
    const secretStore = await storeWithManagedToken("first-session");

    const result = await persistGuestPartnerSession(
      createLocalAppStorageMock(),
      secretStore,
      createDefaultSyncPreferencesRecord(),
      GUEST,
      NOW_FIXED,
      undefined,
      "first-session",
    );

    expect(result.ok).toBe(true);
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
      "guest-session-1",
    );
  });
});

describe("persistGuestPartnerSession", () => {
  it("generates a fresh SyncSecretsRecord on a device with no prior secrets and forces managed/connected preferences", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(null);

    const result = await persistGuestPartnerSession(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
      },
      {
        sessionToken: "guest-session-1",
        sessionExpiresAt: "2026-05-05T08:00:00.000Z",
      },
      new Date("2026-04-05T08:00:00.000Z"),
    );

    expect(result).toEqual({
      ok: true,
      capabilities: expect.objectContaining({
        mode: "managed",
        syncEnabled: false,
      }),
      preferences: expect.objectContaining({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        setupStatus: "connected",
        // The ONLY local guest-partner marker: persisted from the
        // guest-accept response so the client can detect guest mode without
        // any extra network round trip. With no refresh token in the
        // response this is the session's own expiry, and the countdown it
        // drives is accurate.
        guestSessionExpiresAt: "2026-05-05T08:00:00.000Z",
        guestSessionRenewable: false,
      }),
    });

    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets).toEqual(
      expect.objectContaining({
        authSessionToken: null,
        managedAuthSessionToken: "guest-session-1",
      }),
    );
    // A fresh device gets real device/master-key material — the same shape
    // prepareSyncSetup would have produced — not a degenerate placeholder.
    expect(storedSecrets?.masterKeyHex.length).toBeGreaterThan(0);
    expect(storedSecrets?.device.deviceID.length).toBeGreaterThan(0);

    // A guest accept resets the floor, so no pending-write mark may outlive it.
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "managed", setupStatus: "connected" }),
      { pendingBlobWrites: [] },
    );
    // New account boundary: the billing cache is reset before and after the
    // session is stored, exactly like a normal managed connect.
    expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledTimes(2);
  });

  it("ends the consent given for the own server a guest accept leaves", async () => {
    const storage = createLocalAppStorageMock();
    const grant = { revision: "2026-12-11", givenAt: "2026-12-20T10:00:00.000Z" };
    const saved = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "https://192.168.1.20:8080",
      normalizedEndpoint: "https://192.168.1.20:8080",
      dataSharingConsent: { self_hosted_sync: grant, managed_sync: grant },
    };
    jest.mocked(storage.readSyncPreferencesRecord).mockResolvedValue(saved);

    await persistGuestPartnerSession(
      storage,
      createSyncSecretStoreMock(null),
      saved,
      {
        sessionToken: "guest-session-1",
        sessionExpiresAt: "2026-05-05T08:00:00.000Z",
      },
      new Date("2026-04-05T08:00:00.000Z"),
    );

    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "managed" }),
      { pendingBlobWrites: [], dataSharingConsent: { managed_sync: grant } },
    );
  });

  it("persists the refresh material a renewable guest received and marks the session renewable", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(null);

    const result = await persistGuestPartnerSession(
      storage,
      secretStore,
      createDefaultSyncPreferencesRecord(),
      {
        sessionToken: "guest-session-3",
        sessionExpiresAt: "2026-04-06T08:00:00.000Z",
        refreshToken: "guest-refresh-3",
        refreshTokenExpiresAt: "2026-07-04T08:00:00.000Z",
      },
      new Date("2026-04-05T08:00:00.000Z"),
    );

    // A guest account has no password, so a short session persisted without
    // the token that renews it would strand the device.
    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets).toEqual(
      expect.objectContaining({
        managedAuthSessionToken: "guest-session-3",
        managedAuthSessionExpiresAt: "2026-04-06T08:00:00.000Z",
        managedRefreshToken: "guest-refresh-3",
        managedRefreshTokenExpiresAt: "2026-07-04T08:00:00.000Z",
      }),
    );

    // The marker records the deadline the device faces if it does nothing —
    // the refresh token's, not the 24h session's — and flags that the
    // deadline slides, so the nudge withholds a countdown.
    expect(result.ok && result.preferences).toEqual(
      expect.objectContaining({
        guestSessionExpiresAt: "2026-07-04T08:00:00.000Z",
        guestSessionRenewable: true,
      }),
    );
  });

  it("clears refresh material left by an earlier owner session when the guest cannot renew", async () => {
    const storage = createLocalAppStorageMock();
    const prepared = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-19T08:15:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...prepared.record,
      managedAuthSessionToken: "previous-owner-session",
      managedAuthSessionExpiresAt: "2026-04-06T08:00:00.000Z",
      managedRefreshToken: "previous-owner-refresh",
      managedRefreshTokenExpiresAt: "2026-07-04T08:00:00.000Z",
    });

    const result = await persistGuestPartnerSession(
      storage,
      secretStore,
      createDefaultSyncPreferencesRecord(),
      {
        sessionToken: "guest-session-4",
        sessionExpiresAt: "2026-05-05T08:00:00.000Z",
      },
      new Date("2026-04-05T08:00:00.000Z"),
    );

    // Inheriting the previous account's refresh token would let this guest
    // session mint sessions for someone else's account.
    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets).toEqual(
      expect.objectContaining({
        managedAuthSessionToken: "guest-session-4",
        managedAuthSessionExpiresAt: null,
        managedRefreshToken: null,
        managedRefreshTokenExpiresAt: null,
      }),
    );
    expect(result.ok && result.preferences.guestSessionRenewable).toBe(false);
  });

  it("keeps an already-prepared device's master key and device identity untouched", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-19T08:15:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);

    await persistGuestPartnerSession(
      storage,
      secretStore,
      { ...createDefaultSyncPreferencesRecord(), mode: "managed" },
      {
        sessionToken: "guest-session-2",
        sessionExpiresAt: "2026-05-05T08:00:00.000Z",
      },
      new Date("2026-04-05T08:00:00.000Z"),
    );

    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets).toEqual({
      ...preparedSecrets.record,
      authSessionToken: null,
      managedAuthSessionToken: "guest-session-2",
      managedSessionTag: expect.stringMatching(/^[0-9a-f]{32}$/),
    });
  });
});

describe("upgradeGuestPartnerAccount", () => {
  const guestPreferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed" as const,
    setupStatus: "connected" as const,
    guestSessionExpiresAt: "2026-05-05T08:00:00.000Z",
  };

  it("returns unauthorized and makes no network call when the device has no managed session", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(null);
    const managedClientFactory = jest.fn();

    const result = await upgradeGuestPartnerAccount(
      storage,
      secretStore,
      guestPreferences,
      { password: acceptedPassword("very secure password 12345") },
      managedClientFactory,
    );

    expect(result).toEqual({
      ok: false,
      errorCode: "unauthorized",
      preferences: guestPreferences,
    });
    expect(managedClientFactory).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("on success clears the local guest marker and surfaces the account/login/recovery code", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-04-05T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      managedAuthSessionToken: "guest-session-1",
    });
    const upgradeGuestAccount = jest.fn().mockResolvedValue({
      ok: true,
      result: {
        accountID: "guest-account-1",
        login: "a3f9-0c12-77be-4d01",
        recoveryCode: "fresh1234fresh1234fresh1234fresh",
      },
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({ upgradeGuestAccount }),
    );

    const result = await upgradeGuestPartnerAccount(
      storage,
      secretStore,
      guestPreferences,
      { password: acceptedPassword("very secure password 12345") },
      managedClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      accountID: "guest-account-1",
      login: "a3f9-0c12-77be-4d01",
      recoveryCode: "fresh1234fresh1234fresh1234fresh",
      preferences: {
        ...guestPreferences,
        accountId: "guest-account-1",
        guestSessionExpiresAt: null,
      },
    });
    // Only the password reaches the server (the cloud generates the Account
    // ID), and auth uses the guest's CURRENT session token — upgrade never
    // mints or reads a new one.
    expect(upgradeGuestAccount).toHaveBeenCalledWith("guest-session-1", {
      password: "very secure password 12345",
    });
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      {
        ...guestPreferences,
        accountId: "guest-account-1",
        guestSessionExpiresAt: null,
      },
      { pendingBlobWrites: [] },
    );
    // No secrets write: the session token that already authenticated this
    // call keeps authenticating every subsequent one, and the master
    // key/device identity stay exactly as prepared.
    await expect(secretStore.readSyncSecrets()).resolves.toEqual({
      ...preparedSecrets.record,
      managedAuthSessionToken: "guest-session-1",
    });
  });

  it.each([
    ["network_failed", "network_failed"],
    ["rate_limited", "rate_limited"],
    ["totp_not_configured", "generic"],
  ])(
    "keeps the guest marker and the retry when account_not_guest's session read fails with %s",
    async (sessionErrorCode, expectedErrorCode) => {
      const storage = createLocalAppStorageMock();
      const secretStore = createSyncSecretStoreMock({
        ...createSyncSecretsRecord("Pixel 7", new Date("2026-04-05T08:00:00.000Z")).record,
        managedAuthSessionToken: "guest-session-1",
      });
      jest.spyOn(secretStore, "writeSyncSecrets");
      const managedClientFactory = jest.fn().mockReturnValue(
        createManagedClientMock({
          upgradeGuestAccount: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "account_not_guest" }),
          getSession: jest.fn().mockResolvedValue({ ok: false, errorCode: sessionErrorCode }),
        }),
      );

      const result = await upgradeGuestPartnerAccount(
        storage,
        secretStore,
        guestPreferences,
        { password: acceptedPassword("very secure password 12345") },
        managedClientFactory,
      );

      expect(result).toEqual({
        ok: false,
        errorCode: expectedErrorCode,
        preferences: guestPreferences,
      });
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
      expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
    },
  );

  it("clears the local guest marker on account_not_guest once the session's account is read", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Pixel 7", new Date("2026-04-05T08:00:00.000Z")).record,
      managedAuthSessionToken: "guest-session-1",
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        upgradeGuestAccount: jest
          .fn()
          .mockResolvedValue({ ok: false, errorCode: "account_not_guest" }),
        getSession: jest.fn().mockResolvedValue({
          ok: true,
          session: {
            accountID: "guest-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionExpiresAt: "2026-05-05T08:00:00.000Z",
            entitlement: {
              syncAllowed: false,
              source: "manual",
              updatedAt: "2026-04-05T08:00:00.000Z",
              effectiveAt: "2026-04-05T08:00:00.000Z",
              explanation: "",
            },
            twoFactorEnabled: false,
          },
        }),
      }),
    );

    const result = await upgradeGuestPartnerAccount(
      storage,
      secretStore,
      guestPreferences,
      { password: acceptedPassword("very secure password 12345") },
      managedClientFactory,
    );

    const cleared = {
      ...guestPreferences,
      accountId: "guest-account-1",
      guestSessionExpiresAt: null,
    };
    expect(result).toEqual({ ok: false, errorCode: "account_not_guest", preferences: cleared });
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(cleared, {
      pendingBlobWrites: [],
    });
  });

  it.each([
    ["invalid_registration_input", "invalid_registration_input"],
    ["registration_failed", "registration_failed"],
    ["rate_limited", "rate_limited"],
    ["network_failed", "network_failed"],
    ["unauthorized", "unauthorized"],
    ["totp_not_configured", "generic"],
  ])(
    "maps API error %s to %s and leaves local state untouched",
    async (apiErrorCode, expectedErrorCode) => {
      const storage = createLocalAppStorageMock();
      const secretStore = createSyncSecretStoreMock({
        ...createSyncSecretsRecord("Pixel 7", new Date("2026-04-05T08:00:00.000Z")).record,
        managedAuthSessionToken: "guest-session-1",
      });
      const managedClientFactory = jest.fn().mockReturnValue(
        createManagedClientMock({
          upgradeGuestAccount: jest.fn().mockResolvedValue({
            ok: false,
            errorCode: apiErrorCode,
          }),
        }),
      );

      const result = await upgradeGuestPartnerAccount(
        storage,
        secretStore,
        guestPreferences,
        { password: acceptedPassword("very secure password 12345") },
        managedClientFactory,
      );

      expect(result).toEqual({
        ok: false,
        errorCode: expectedErrorCode,
        preferences: guestPreferences,
      });
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    },
  );
});

describe("sync device management", () => {
  const selfHostedPreferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted" as const,
    endpointInput: "192.168.1.20:8080",
    normalizedEndpoint: "http://192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected" as const,
  };
  const managedPreferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed" as const,
    normalizedEndpoint: "https://sync.ovumcy.cloud",
    deviceLabel: "Pixel 7",
    setupStatus: "connected" as const,
  };

  it("lists devices for a self-hosted session and reports this install's device id", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const listDevices = jest.fn().mockResolvedValue({
      ok: true,
      devices: [
        {
          deviceID: preparedSecrets.record.device.deviceID,
          deviceLabel: "Pixel 7",
          createdAt: "2026-03-19T08:00:00.000Z",
          lastSeenAt: "2026-03-20T08:00:00.000Z",
        },
        {
          deviceID: "device-2",
          deviceLabel: "Old tablet",
          createdAt: "2026-03-20T09:00:00.000Z",
          lastSeenAt: "2026-03-20T09:30:00.000Z",
        },
      ],
    });
    const apiClientFactory = jest
      .fn()
      .mockReturnValue(createAPIClientMock({ listDevices }));

    const result = await listSyncDevices(
      secretStore,
      selfHostedPreferences,
      apiClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      devices: [
        expect.objectContaining({
          deviceID: preparedSecrets.record.device.deviceID,
        }),
        expect.objectContaining({ deviceID: "device-2" }),
      ],
      currentDeviceID: preparedSecrets.record.device.deviceID,
    });
    expect(listDevices).toHaveBeenCalledWith("session-1");
  });

  it("lists devices in managed mode through a bridge-minted sync session", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      managedAuthSessionToken: "managed-session-1",
    });
    const listDevices = jest.fn().mockResolvedValue({ ok: true, devices: [] });
    const apiClientFactory = jest
      .fn()
      .mockReturnValue(createAPIClientMock({ listDevices }));
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({
          ok: true,
          session: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
        createSyncSession: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "sync-account-1",
            sessionToken: "bridged-session-1",
            sessionExpiresAt: "2026-03-20T09:00:00.000Z",
          },
        }),
      }),
    );

    const result = await listSyncDevices(
      secretStore,
      managedPreferences,
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      devices: [],
      currentDeviceID: preparedSecrets.record.device.deviceID,
    });
    expect(listDevices).toHaveBeenCalledWith("bridged-session-1");
  });

  it("flags removal of the current device and passes the id to the server", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const removeDevice = jest.fn().mockResolvedValue({ ok: true });
    const apiClientFactory = jest
      .fn()
      .mockReturnValue(createAPIClientMock({ removeDevice }));

    const otherResult = await removeSyncDevice(
      createLocalAppStorageMock(),
      secretStore,
      selfHostedPreferences,
      "device-2",
      undefined,
      apiClientFactory,
    );
    const currentResult = await removeSyncDevice(
      createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences),
      }),
      secretStore,
      selfHostedPreferences,
      preparedSecrets.record.device.deviceID,
      undefined,
      apiClientFactory,
    );

    expect(otherResult).toEqual({
      ok: true,
      removedCurrentDevice: false,
      preferences: null,
    });
    expect(currentResult).toEqual({
      ok: true,
      removedCurrentDevice: true,
      preferences: expect.objectContaining({ setupStatus: "local_ready" }),
    });
    expect((await secretStore.readSyncSecrets())?.authSessionToken).toBeNull();
    expect(removeDevice).toHaveBeenNthCalledWith(1, "session-1", {
      deviceID: "device-2",
    });
    expect(removeDevice).toHaveBeenNthCalledWith(2, "session-1", {
      deviceID: preparedSecrets.record.device.deviceID,
    });
  });

  it("keeps device_not_found and rate_limited distinct", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const removeDevice = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, errorCode: "device_not_found" })
      .mockResolvedValueOnce({ ok: false, errorCode: "rate_limited" });
    const apiClientFactory = jest
      .fn()
      .mockReturnValue(createAPIClientMock({ removeDevice }));

    await expect(
      removeSyncDevice(
        createLocalAppStorageMock(),
        secretStore,
        selfHostedPreferences,
        "device-9",
        undefined,
        apiClientFactory,
      ),
    ).resolves.toEqual({ ok: false, errorCode: "device_not_found" });
    await expect(
      removeSyncDevice(
        createLocalAppStorageMock(),
        secretStore,
        selfHostedPreferences,
        "device-9",
        undefined,
        apiClientFactory,
      ),
    ).resolves.toEqual({ ok: false, errorCode: "rate_limited" });
  });

  it("fails with not_connected before any network call when no sync session exists", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn();

    const result = await listSyncDevices(
      secretStore,
      selfHostedPreferences,
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });
});

describe("connectSyncAccount input validation", () => {
  it("requires a non-empty login before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(
      createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z")).record,
    );
    const apiClientFactory = jest.fn();
    const managedClientFactory = jest.fn();

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      { login: "   ", password: "correct horse battery staple" },
      "login",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "login_required" });
    expect(apiClientFactory).not.toHaveBeenCalled();
    expect(managedClientFactory).not.toHaveBeenCalled();
  });

  it("requires a non-empty password before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(
      createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z")).record,
    );
    const managedClientFactory = jest.fn();

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      { login: "a3f9-0c12-77be-4d01", password: "" },
      "login",
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "password_required" });
    expect(managedClientFactory).not.toHaveBeenCalled();
  });

  it("passes through a self-hosted endpoint normalization failure before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(
      createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z")).record,
    );
    const apiClientFactory = jest.fn();

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "   ",
        deviceLabel: "Pixel 7",
      },
      { login: "alice", password: "correct horse battery staple" },
      "login",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "endpoint_required" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("returns sync_not_prepared when local sync secrets are missing", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(null);
    const apiClientFactory = jest.fn();
    const managedClientFactory = jest.fn();

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      "login",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(apiClientFactory).not.toHaveBeenCalled();
    expect(managedClientFactory).not.toHaveBeenCalled();
  });
});

describe("connectSyncAccount TOTP challenge handoff", () => {
  it("returns totpChallengeRequired for managed login without persisting a session", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
            totpChallenge: {
              challengeID: "challenge-1",
              challengeExpiresAt: "2026-03-20T08:15:00.000Z",
            },
          },
        }),
      }),
    );
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed" as const,
      deviceLabel: "Pixel 7",
    };

    const result = await connectSyncAccount(
      storage,
      secretStore,
      preferences,
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      "login",
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      totpChallengeRequired: true,
      challengeID: "challenge-1",
      challengeExpiresAt: "2026-03-20T08:15:00.000Z",
      accountID: "managed-account-1",
      preferences,
      start: expect.objectContaining({ keyTag: expect.any(String) }),
    });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(preparedSecrets.record);
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("returns totpChallengeRequired for self-hosted login without persisting a session", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "account-1",
            sessionToken: "",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            totpChallenge: {
              challengeID: "challenge-2",
              challengeExpiresAt: "2026-03-20T08:15:00.000Z",
            },
          },
        }),
      }),
    );
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      deviceLabel: "Pixel 7",
    };

    const result = await connectSyncAccount(
      storage,
      secretStore,
      preferences,
      { login: "alice", password: "correct horse battery staple" },
      "login",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      jest.fn(),
    );

    expect(result).toEqual({
      ok: true,
      totpChallengeRequired: true,
      challengeID: "challenge-2",
      challengeExpiresAt: "2026-03-20T08:15:00.000Z",
      accountID: "account-1",
      preferences,
      start: expect.objectContaining({ keyTag: expect.any(String) }),
    });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(preparedSecrets.record);
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

describe("connectSyncAccount self-hosted handshake failures", () => {
  it("maps a getCapabilities failure during connect", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        register: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "account-1",
            sessionToken: "session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
          },
        }),
        getCapabilities: jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
      }),
    );

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      { login: "alice", password: "correct horse battery staple" },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
  });

  it("maps an attachDevice failure during connect", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        register: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "account-1",
            sessionToken: "session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
          },
        }),
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: false,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        attachDevice: jest.fn().mockResolvedValue({ ok: false, errorCode: "too_many_devices" }),
      }),
    );

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      { login: "alice", password: "correct horse battery staple" },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "too_many_devices" });
  });

  it("maps a recovery-key sync failure during connect", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        register: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "account-1",
            sessionToken: "session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
          },
        }),
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        attachDevice: jest.fn().mockResolvedValue({
          ok: true,
          device: {
            deviceID: preparedSecrets.record.device.deviceID,
            deviceLabel: "Pixel 7",
            createdAt: "2026-03-20T08:00:00.000Z",
            lastSeenAt: "2026-03-20T08:00:00.000Z",
          },
        }),
        putRecoveryKey: jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
        removeDevice: jest.fn().mockResolvedValue({ ok: true }),
      }),
    );

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      { login: "alice", password: "correct horse battery staple" },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "network_failed" });
    // The new account's slot for this device is freed: nothing was stored.
    expect(apiClientFactory.mock.results[0]!.value.removeDevice).toHaveBeenCalledWith(
      "session-1",
      { deviceID: preparedSecrets.record.device.deviceID },
    );
  });

  it("surfaces the recovery code returned by self-hosted register", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        register: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "account-1",
            sessionToken: "session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            recoveryCode: "self1234self1234self1234self1234",
          },
        }),
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: false,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        attachDevice: jest.fn().mockResolvedValue({
          ok: true,
          device: {
            deviceID: preparedSecrets.record.device.deviceID,
            deviceLabel: "Pixel 7",
            createdAt: "2026-03-20T08:00:00.000Z",
            lastSeenAt: "2026-03-20T08:00:00.000Z",
          },
        }),
      }),
    );

    const result = await connectSyncAccount(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      { login: "alice", password: "correct horse battery staple" },
      "register",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
    );

    expect(result.ok).toBe(true);
    if (result.ok && !("totpChallengeRequired" in result)) {
      expect(result.recoveryCode).toBe("self1234self1234self1234self1234");
    }
  });
});

describe("connectSyncAccount error mapping", () => {
  it.each([
    ["invalid_registration_input", "invalid_registration_input"],
    ["registration_failed", "registration_failed"],
    ["invalid_credentials", "invalid_credentials"],
    ["unauthorized", "unauthorized"],
    ["too_many_devices", "too_many_devices"],
    ["network_failed", "registration_unconfirmed"],
    ["invalid_response", "registration_unconfirmed"],
    ["rate_limited", "rate_limited"],
    ["registration_disabled", "registration_disabled"],
    ["sync_disabled", "sync_not_allowed"],
    ["server_busy", "network_failed"],
    ["invalid_device", "device_label_invalid_length"],
    ["app_update_required", "app_update_required"],
    ["internal_error_or_unknown", "generic"],
  ])(
    "maps self-hosted register API error %s to %s",
    async (apiErrorCode, expectedErrorCode) => {
      const storage = createLocalAppStorageMock();
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
      const apiClientFactory = jest.fn().mockReturnValue(
        createAPIClientMock({
          register: jest.fn().mockResolvedValue({ ok: false, errorCode: apiErrorCode }),
        }),
      );

      const result = await connectSyncAccount(
        storage,
        secretStore,
        {
          ...createDefaultSyncPreferencesRecord(),
          mode: "self_hosted",
          endpointInput: "192.168.1.20:8080",
          deviceLabel: "Pixel 7",
        },
        { login: "alice", password: "correct horse battery staple" },
        "register",
        new Date("2026-03-20T08:05:00.000Z"),
        apiClientFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: expectedErrorCode });
    },
  );

  it.each([
    ["invalid_registration_input", "invalid_registration_input"],
    ["registration_failed", "registration_failed"],
    ["invalid_credentials", "invalid_credentials"],
    ["unauthorized", "unauthorized"],
    ["sync_not_allowed", "sync_not_allowed"],
    ["network_failed", "managed_registration_unconfirmed"],
    ["invalid_response", "managed_registration_unconfirmed"],
    ["sync_bridge_unavailable", "network_failed"],
    ["totp_not_configured", "generic"],
    ["app_update_required", "app_update_required"],
    ["rate_limited", "rate_limited"],
  ])(
    "maps managed register API error %s to %s",
    async (apiErrorCode, expectedErrorCode) => {
      const storage = createLocalAppStorageMock();
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
      const managedClientFactory = jest.fn().mockReturnValue(
        createManagedClientMock({
          register: jest.fn().mockResolvedValue({ ok: false, errorCode: apiErrorCode }),
        }),
      );

      const result = await connectSyncAccount(
        storage,
        secretStore,
        {
          ...createDefaultSyncPreferencesRecord(),
          mode: "managed",
          deviceLabel: "Pixel 7",
        },
        { login: "alice@example.com", password: "correct horse battery staple" },
        "register",
        new Date("2026-03-20T08:05:00.000Z"),
        jest.fn(),
        managedClientFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: expectedErrorCode });
    },
  );
});

describe("finalizeSyncSessionAfterTOTP additional branches", () => {
  it("never puts the recovery key after the challenge and leaves it to the upload", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const putRecoveryKey = jest.fn();
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        attachDevice: jest.fn().mockResolvedValue({
          ok: true,
          device: { deviceID: "d", deviceLabel: "Pixel 7" },
        }),
        putRecoveryKey,
      }),
    );

    const result = await finalizeSyncSessionAfterTOTP(
      createLocalAppStorageMock(),
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      { sessionToken: "community-session-after-totp" },
      apiClientFactory,
      jest.fn(),
    );

    expect(result.ok).toBe(true);
    expect(putRecoveryKey).not.toHaveBeenCalled();
  });

  it("passes through a self-hosted endpoint normalization failure", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn();

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "   ",
        deviceLabel: "Pixel 7",
      },
      { sessionToken: "community-session-after-totp" },
      apiClientFactory,
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "endpoint_required" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("returns sync_not_prepared when local sync secrets are missing", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(null);

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      { sessionToken: "managed-session-after-totp" },
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
  });

  it("maps a managed getSession failure during finalize", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
      }),
    );

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      { sessionToken: "managed-session-after-totp" },
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
  });

  it("keeps the server's wait when the managed getSession during finalize is rate limited", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest
          .fn()
          .mockResolvedValue({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 50 }),
      }),
    );

    const result = await finalizeSyncSessionAfterTOTP(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(preparedSecrets.record),
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      { sessionToken: "managed-session-after-totp" },
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 50 });
  });

  it("maps a self-hosted getCapabilities failure during finalize", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getCapabilities: jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
      }),
    );

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      { sessionToken: "community-session-after-totp" },
      apiClientFactory,
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "network_failed" });
  });

  it("maps a self-hosted attachDevice failure during finalize", async () => {
    const storage = createLocalAppStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-05-17T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: false,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        attachDevice: jest.fn().mockResolvedValue({ ok: false, errorCode: "too_many_devices" }),
      }),
    );

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      { sessionToken: "community-session-after-totp" },
      apiClientFactory,
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "too_many_devices" });
  });
});

describe("loadConnectedSyncCapabilities additional branches", () => {
  it("returns unauthorized without any network call when the managed session token is missing", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const managedClientFactory = jest.fn();

    const result = await loadConnectedSyncCapabilities(
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(managedClientFactory).not.toHaveBeenCalled();
  });

  it("maps a self-hosted prepared-context failure to sync_not_prepared", async () => {
    const secretStore = createSyncSecretStoreMock(null);

    const result = await loadConnectedSyncCapabilities(
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
  });

  it("collapses a self-hosted not_connected prepared-context failure to generic", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);

    const result = await loadConnectedSyncCapabilities(
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "generic" });
  });

  it("maps a self-hosted getCapabilities failure", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getCapabilities: jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
      }),
    );

    const result = await loadConnectedSyncCapabilities(
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "network_failed" });
  });

  it("keeps the community sync-bridge token when the managed refresh still confirms entitlement", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "bridged-sync-session",
      managedAuthSessionToken: "managed-session-1",
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({
          ok: true,
          session: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
      }),
    );

    const result = await loadConnectedSyncCapabilities(
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      capabilities: expect.objectContaining({ mode: "managed", syncEnabled: true }),
    });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ authSessionToken: "bridged-sync-session" }),
    );
  });

  it("returns capabilities for a successful self-hosted lookup", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
      }),
    );

    const result = await loadConnectedSyncCapabilities(
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
      },
      apiClientFactory,
    );

    expect(result).toEqual({
      ok: true,
      capabilities: expect.objectContaining({ mode: "self_hosted", syncEnabled: true }),
    });
  });

  it("clears local session tokens and returns unauthorized when the managed session is invalid", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "stale-session",
      managedAuthSessionToken: "managed-session-1",
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
      }),
    );

    const result = await loadConnectedSyncCapabilities(
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ authSessionToken: null, managedAuthSessionToken: null }),
    );
  });

  it("maps a managed getSession failure without clearing local secrets for other error codes", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      managedAuthSessionToken: "managed-session-1",
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
      }),
    );

    const result = await loadConnectedSyncCapabilities(
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        deviceLabel: "Pixel 7",
      },
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "network_failed" });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ managedAuthSessionToken: "managed-session-1" }),
    );
  });
});

describe("recoverSyncAccess input validation", () => {
  it("requires a non-empty login before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const apiClientFactory = jest.fn();

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Recovered Pixel",
      },
      { login: "   ", password: "correct horse battery staple" },
      "",
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "login_required" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("requires a non-empty password before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Recovered Pixel",
      },
      { login: "alice@example.com", password: "" },
      "",
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "password_required" });
  });

  it("requires a non-empty device label before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "   ",
      },
      { login: "alice@example.com", password: "correct horse battery staple" },
      "",
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "device_label_required" });
  });

  it("requires a non-empty recovery phrase before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Recovered Pixel",
      },
      { login: "alice@example.com", password: "correct horse battery staple" },
      "   ",
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "recovery_phrase_required" });
  });

  it("passes through a self-hosted endpoint normalization failure before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;
    const apiClientFactory = jest.fn();

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "   ",
        deviceLabel: "Recovered Pixel",
      },
      { login: "alice@example.com", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "endpoint_required" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });
});

describe("recoverSyncAccess managed failures", () => {
  const managedRecoverPreferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed" as const,
    deviceLabel: "Recovered Pixel",
  };

  function managedLoginAndSyncSessionSuccessFactory() {
    return jest.fn().mockReturnValue(
      createManagedClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
        createSyncSession: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            sessionToken: "sync-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
          },
        }),
      }),
    );
  }

  it.each([
    ["invalid_credentials", "invalid_credentials"],
    ["unauthorized", "unauthorized"],
    ["sync_not_allowed", "sync_not_allowed"],
    ["network_failed", "network_failed"],
    ["sync_bridge_unavailable", "network_failed"],
    ["rate_limited", "rate_limited"],
    ["app_update_required", "app_update_required"],
    ["totp_not_configured", "generic"],
  ])(
    "maps managed login failure %s to %s",
    async (apiErrorCode, expectedErrorCode) => {
      const storage = createLocalAppStorageMock();
      const secretStore = createSyncSecretStoreMock();
      const validPhrase = createSyncSecretsRecord(
        "Original device",
        new Date("2026-03-20T08:00:00.000Z"),
      ).recoveryPhrase;
      const managedClientFactory = jest.fn().mockReturnValue(
        createManagedClientMock({
          login: jest.fn().mockResolvedValue({ ok: false, errorCode: apiErrorCode }),
        }),
      );

      const result = await recoverSyncAccess(
        storage,
        secretStore,
        managedRecoverPreferences,
        { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
        validPhrase,
        new Date("2026-03-20T08:05:00.000Z"),
        jest.fn(),
        managedClientFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: expectedErrorCode });
    },
  );

  it("returns sync_not_allowed without minting a sync session when the managed account has no sync entitlement", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;
    const createSyncSession = jest.fn();
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: false,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "plan inactive",
            },
          },
        }),
        createSyncSession,
      }),
    );

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      managedRecoverPreferences,
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_allowed" });
    expect(createSyncSession).not.toHaveBeenCalled();
  });

  it("maps a managed createSyncSession failure", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
        createSyncSession: jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
      }),
    );

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      managedRecoverPreferences,
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "network_failed" });
  });

  it("keeps the server's wait when the managed sync-session mint is rate limited", async () => {
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
        createSyncSession: jest.fn().mockResolvedValue({
          ok: false,
          errorCode: "rate_limited",
          retryAfterSeconds: 40,
        }),
      }),
    );

    const result = await recoverSyncAccess(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(),
      managedRecoverPreferences,
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 40 });
  });

  it("keeps the server's wait when the managed getRecoveryKey is rate limited", async () => {
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getRecoveryKey: jest
          .fn()
          .mockResolvedValue({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 35 }),
      }),
    );

    const result = await recoverSyncAccess(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(),
      managedRecoverPreferences,
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedLoginAndSyncSessionSuccessFactory(),
    );

    expect(result).toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 35 });
  });

  it("maps a managed getRecoveryKey failure", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getRecoveryKey: jest
          .fn()
          .mockResolvedValue({ ok: false, errorCode: "recovery_package_not_found" }),
      }),
    );

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      managedRecoverPreferences,
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedLoginAndSyncSessionSuccessFactory(),
    );

    expect(result).toEqual({ ok: false, errorCode: "recovery_package_not_found" });
  });

  it("returns invalid_recovery_phrase when the phrase does not match the account's wrapped key", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const wrongAccountSecrets = createSyncSecretsRecord(
      "Some other device",
      new Date("2026-03-19T08:00:00.000Z"),
    );
    const wrappedKeyOnServer = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).record.wrappedKey;
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getRecoveryKey: jest.fn().mockResolvedValue({ ok: true, recoveryKey: wrappedKeyOnServer }),
      }),
    );

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      managedRecoverPreferences,
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      wrongAccountSecrets.recoveryPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedLoginAndSyncSessionSuccessFactory(),
    );

    expect(result).toEqual({ ok: false, errorCode: "invalid_recovery_phrase" });
  });

  it("maps a managed attachDevice failure", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const originalSecrets = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getRecoveryKey: jest
          .fn()
          .mockResolvedValue({ ok: true, recoveryKey: originalSecrets.record.wrappedKey }),
        attachDevice: jest.fn().mockResolvedValue({ ok: false, errorCode: "too_many_devices" }),
      }),
    );

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      managedRecoverPreferences,
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" },
      originalSecrets.recoveryPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      apiClientFactory,
      managedLoginAndSyncSessionSuccessFactory(),
    );

    expect(result).toEqual({ ok: false, errorCode: "too_many_devices" });
  });
});

describe("recoverSyncAccess self-hosted failures", () => {
  const selfHostedRecoverPreferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted" as const,
    endpointInput: "192.168.1.20:8080",
    deviceLabel: "Recovered Pixel",
  };

  function selfHostedLoginSuccessFactory(overrides: Partial<SyncAPIClient> = {}) {
    return jest.fn().mockReturnValue(
      createAPIClientMock({
        login: jest.fn().mockResolvedValue({
          ok: true,
          auth: {
            accountID: "account-1",
            sessionToken: "session-1",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
          },
        }),
        ...overrides,
      }),
    );
  }

  it.each([
    ["invalid_credentials", "invalid_credentials"],
    ["unauthorized", "unauthorized"],
    ["too_many_devices", "too_many_devices"],
    ["network_failed", "network_failed"],
    ["recovery_package_not_found", "recovery_package_not_found"],
    ["app_update_required", "app_update_required"],
    ["rate_limited", "sign_in_rate_limited"],
  ])(
    "maps self-hosted login failure %s to %s",
    async (apiErrorCode, expectedErrorCode) => {
      const storage = createLocalAppStorageMock();
      const secretStore = createSyncSecretStoreMock();
      const validPhrase = createSyncSecretsRecord(
        "Original device",
        new Date("2026-03-20T08:00:00.000Z"),
      ).recoveryPhrase;
      const apiClientFactory = jest.fn().mockReturnValue(
        createAPIClientMock({
          login: jest.fn().mockResolvedValue({ ok: false, errorCode: apiErrorCode }),
        }),
      );

      const result = await recoverSyncAccess(
        storage,
        secretStore,
        selfHostedRecoverPreferences,
        { login: "alice@example.com", password: "correct horse battery staple" },
        validPhrase,
        new Date("2026-03-20T08:05:00.000Z"),
        apiClientFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: expectedErrorCode });
    },
  );

  it("maps a self-hosted getCapabilities failure during recovery", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      selfHostedRecoverPreferences,
      { login: "alice@example.com", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      selfHostedLoginSuccessFactory({
        getCapabilities: jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
      }),
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
  });

  it("returns recovery_not_available when the self-hosted server does not support recovery", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      selfHostedRecoverPreferences,
      { login: "alice@example.com", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      selfHostedLoginSuccessFactory({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: false,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
      }),
    );

    expect(result).toEqual({ ok: false, errorCode: "recovery_not_available" });
  });

  it("maps a self-hosted getRecoveryKey failure", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const validPhrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      selfHostedRecoverPreferences,
      { login: "alice@example.com", password: "correct horse battery staple" },
      validPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      selfHostedLoginSuccessFactory({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        getRecoveryKey: jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
      }),
    );

    expect(result).toEqual({ ok: false, errorCode: "network_failed" });
  });

  it("returns invalid_recovery_phrase when the phrase does not match the account's wrapped key", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const wrongAccountSecrets = createSyncSecretsRecord(
      "Some other device",
      new Date("2026-03-19T08:00:00.000Z"),
    );
    const wrappedKeyOnServer = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).record.wrappedKey;

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      selfHostedRecoverPreferences,
      { login: "alice@example.com", password: "correct horse battery staple" },
      wrongAccountSecrets.recoveryPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      selfHostedLoginSuccessFactory({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        getRecoveryKey: jest.fn().mockResolvedValue({ ok: true, recoveryKey: wrappedKeyOnServer }),
      }),
    );

    expect(result).toEqual({ ok: false, errorCode: "invalid_recovery_phrase" });
  });

  it("maps a self-hosted attachDevice failure during recovery", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const originalSecrets = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    );

    const result = await recoverSyncAccess(
      storage,
      secretStore,
      selfHostedRecoverPreferences,
      { login: "alice@example.com", password: "correct horse battery staple" },
      originalSecrets.recoveryPhrase,
      new Date("2026-03-20T08:05:00.000Z"),
      selfHostedLoginSuccessFactory({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: true,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        getRecoveryKey: jest
          .fn()
          .mockResolvedValue({ ok: true, recoveryKey: originalSecrets.record.wrappedKey }),
        attachDevice: jest.fn().mockResolvedValue({ ok: false, errorCode: "too_many_devices" }),
      }),
    );

    expect(result).toEqual({ ok: false, errorCode: "too_many_devices" });
  });
});

describe("runSyncUpload additional branches", () => {
  it("returns the prepared-context failure without attempting an upload", async () => {
    const storage = createSelfHostedStorageMock();
    const secretStore = createSyncSecretStoreMock(null);
    const apiClientFactory = jest.fn();

    const result = await runSyncUpload(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
      },
      new Date("2026-03-20T08:10:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("returns unauthorized without uploading when getCapabilities is unauthorized", async () => {
    const storage = createSelfHostedStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const putBlob = jest.fn();
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getCapabilities: jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
        putBlob,
      }),
    );

    const result = await runSyncUpload(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        lastRemoteGeneration: 100,
      },
      new Date("2026-03-20T08:10:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(putBlob).not.toHaveBeenCalled();
  });

  it.each([
    ["unauthorized", "unauthorized"],
    ["invalid_blob", "invalid_blob"],
    ["stale_generation", "stale_generation"],
    ["blob_not_found", "blob_not_found"],
    ["network_failed", "network_failed"],
    ["app_update_required", "app_update_required"],
    ["rate_limited", "rate_limited"],
  ])(
    "maps a recovery-key sync failure %s to %s during upload",
    async (apiErrorCode, expectedErrorCode) => {
      const storage = createSelfHostedUploadStorage();
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock({
        ...preparedSecrets.record,
        authSessionToken: "session-1",
        authSessionBaseURL: "http://192.168.1.20:8080",
      });
      const apiClientFactory = jest.fn().mockReturnValue(
        createAPIClientMock({
          getCapabilities: jest.fn().mockResolvedValue({
            ok: true,
            capabilities: {
              mode: "self_hosted",
              syncEnabled: true,
              recoverySupported: true,
              pushSupported: false,
              portalSupported: false,
              advancedCloudInsights: false,
              maxDevices: 5,
              maxBlobBytes: 16 << 20,
            },
          }),
          putRecoveryKey: jest.fn().mockResolvedValue({ ok: false, errorCode: apiErrorCode }),
        }),
      );

      const result = await runSyncUpload(
        storage,
        secretStore,
        {
          ...createDefaultSyncPreferencesRecord(),
          mode: "self_hosted",
          endpointInput: "192.168.1.20:8080",
          normalizedEndpoint: "http://192.168.1.20:8080",
          deviceLabel: "Pixel 7",
          setupStatus: "connected",
          lastRemoteGeneration: 100,
        },
        new Date("2026-03-20T08:10:00.000Z"),
        apiClientFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: expectedErrorCode });
    },
  );

  describe("recovery-key step-up on upload", () => {
    function selfHostedConnected() {
      return {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted" as const,
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected" as const,
        lastRemoteGeneration: 100,
      };
    }

    async function upload(
      putResult: unknown,
      stepUp?: { currentPassword: string; code?: string },
    ) {
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock({
        ...preparedSecrets.record,
        authSessionToken: "session-1",
        authSessionBaseURL: "http://192.168.1.20:8080",
      });
      const putRecoveryKey = jest.fn().mockResolvedValue(putResult);
      const putBlob = jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" });
      const apiClientFactory = jest.fn().mockReturnValue(
        createAPIClientMock({
          getCapabilities: jest.fn().mockResolvedValue({
            ok: true,
            capabilities: {
              mode: "self_hosted",
              syncEnabled: true,
              recoverySupported: true,
              pushSupported: false,
              portalSupported: false,
              advancedCloudInsights: false,
              maxDevices: 5,
              maxBlobBytes: 16 << 20,
            },
          }),
          putRecoveryKey,
          putBlob,
        }),
      );
      const result = await runSyncUpload(
        createSelfHostedUploadStorage(),
        secretStore,
        selfHostedConnected(),
        new Date("2026-03-20T08:10:00.000Z"),
        apiClientFactory,
        undefined,
        undefined,
        stepUp,
      );
      return { result, putRecoveryKey, putBlob, secretStore };
    }

    it.each([
      ["invalid_current_password", undefined, "recovery_key_step_up_required"],
      ["totp_invalid_code", undefined, "recovery_key_step_up_required"],
      ["totp_invalid_code", { currentPassword: "pw" }, "recovery_key_code_required"],
      ["totp_invalid_code", { currentPassword: "pw", code: "  " }, "recovery_key_code_required"],
      ["invalid_current_password", { currentPassword: "pw" }, "invalid_current_password"],
      ["totp_invalid_code", { currentPassword: "pw", code: "123456" }, "totp_invalid_code"],
      ["totp_replayed", { currentPassword: "pw", code: "123456" }, "totp_replayed"],
      ["rate_limited", { currentPassword: "pw" }, "recovery_key_step_up_rate_limited"],
      ["rate_limited", undefined, "rate_limited"],
    ] as const)(
      "maps a %s refusal (step-up %j) to %s and stops before the blob",
      async (apiErrorCode, stepUp, expected) => {
        const { result, putBlob } = await upload(
          { ok: false, errorCode: apiErrorCode },
          stepUp,
        );

        expect(result).toEqual({ ok: false, errorCode: expected });
        expect(putBlob).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["totp_replayed", undefined, "recovery_key_step_up_required"],
      ["totp_replayed", { currentPassword: "pw" }, "recovery_key_code_required"],
    ] as const)(
      "maps a %s refusal (step-up %j) to %s",
      async (apiErrorCode, stepUp, expected) => {
        const { result } = await upload({ ok: false, errorCode: apiErrorCode }, stepUp);

        expect(result).toEqual({ ok: false, errorCode: expected });
      },
    );

    async function managedUpload(
      recoverySupported: boolean,
      putResult: unknown,
      mintedFingerprint: (own: string) => string | null = () => null,
    ) {
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock({
        ...preparedSecrets.record,
        authSessionToken: "stale-sync-session",
        managedAuthSessionToken: "managed-session-1",
      });
      const managedClientFactory = jest.fn().mockReturnValue(
        createManagedClientMock({
          getSession: jest.fn().mockResolvedValue({
            ok: true,
            session: {
              accountID: "managed-account-1",
              login: "a3f9-0c12-77be-4d01",
              sessionExpiresAt: "2026-03-21T08:00:00.000Z",
              entitlement: {
                syncAllowed: true,
                source: "manual",
                updatedAt: "2026-03-20T08:05:00.000Z",
                effectiveAt: "2026-03-20T08:05:00.000Z",
                explanation: "plan active",
              },
            },
          }),
          createSyncSession: jest.fn().mockResolvedValue({
            ok: true,
            auth: {
              accountID: "managed-account-1",
              sessionToken: "session-1",
              sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            },
            recoveryPhraseFingerprintHex: mintedFingerprint(
              preparedSecrets.record.wrappedKey.phraseFingerprintHex,
            ),
          }),
        }),
      );
      const putRecoveryKey = jest.fn().mockResolvedValue(putResult);
      const putBlob = jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" });
      const apiClientFactory = jest.fn().mockReturnValue(
        createAPIClientMock({
          getCapabilities: jest.fn().mockResolvedValue({
            ok: true,
            capabilities: {
              mode: "managed",
              syncEnabled: true,
              recoverySupported,
              pushSupported: false,
              portalSupported: false,
              advancedCloudInsights: false,
              maxDevices: 5,
              maxBlobBytes: 16 << 20,
            },
          }),
          putRecoveryKey,
          putBlob,
        }),
      );

      const result = await runSyncUpload(
        createLocalAppStorageMock(),
        secretStore,
        {
          ...selfHostedConnected(),
          mode: "managed" as const,
          endpointInput: "",
          normalizedEndpoint: "https://sync.ovumcy.cloud",
        },
        new Date("2026-03-20T08:10:00.000Z"),
        apiClientFactory,
        managedClientFactory,
        undefined,
        { currentPassword: "step-up-password-1", code: "654321" },
      );
      return { result, putRecoveryKey, putBlob };
    }

    it("never forwards a step-up to a managed sync host and keeps its refusal generic", async () => {
      const { result, putRecoveryKey, putBlob } = await managedUpload(true, {
        ok: false,
        errorCode: "invalid_current_password",
      });

      expect(result).toEqual({ ok: false, errorCode: "generic" });
      expect(putRecoveryKey).toHaveBeenCalledWith("session-1", expect.any(Object));
      expect(putBlob).not.toHaveBeenCalled();
    });

    it("stops before the blob when the managed host refuses a rotated-away package", async () => {
      const { result, putBlob } = await managedUpload(true, {
        ok: false,
        errorCode: "managed_recovery_key_overwrite",
      });

      expect(result).toEqual({ ok: false, errorCode: "managed_recovery_key_overwrite" });
      expect(putBlob).not.toHaveBeenCalled();
    });

    // MNG-70: a device rotated past holds a revoked phrase; after a lapse erase
    // its package would otherwise be the first one stored again.
    it("uploads no recovery key when the managed mint names another phrase", async () => {
      const { result, putRecoveryKey, putBlob } = await managedUpload(
        true,
        { ok: true },
        (own) => (own === "0123456789abcdef" ? "fedcba9876543210" : "0123456789abcdef"),
      );

      expect(result).toEqual({ ok: false, errorCode: "managed_recovery_key_overwrite" });
      expect(putRecoveryKey).not.toHaveBeenCalled();
      expect(putBlob).not.toHaveBeenCalled();
    });

    it("uploads when the managed mint names this device's phrase", async () => {
      const { putRecoveryKey, putBlob } = await managedUpload(true, { ok: true }, (own) => own);

      expect(putRecoveryKey).toHaveBeenCalledWith("session-1", expect.any(Object));
      expect(putBlob).toHaveBeenCalledTimes(1);
    });

    it("reads the sync host's first-package conflict as a phrase changed elsewhere", async () => {
      const { result, putBlob } = await managedUpload(true, {
        ok: false,
        errorCode: "recovery_key_conflict",
      });

      expect(result).toEqual({ ok: false, errorCode: "managed_recovery_key_overwrite" });
      expect(putBlob).not.toHaveBeenCalled();
    });

    it("goes on to the blob after a managed recovery-key replacement succeeds", async () => {
      const { putRecoveryKey, putBlob } = await managedUpload(true, { ok: true });

      expect(putRecoveryKey).toHaveBeenCalledWith("session-1", expect.any(Object));
      expect(putBlob).toHaveBeenCalledTimes(1);
    });

    it("skips the recovery key on a managed host without recovery support", async () => {
      const { putRecoveryKey, putBlob } = await managedUpload(false, { ok: true });

      expect(putRecoveryKey).not.toHaveBeenCalled();
      expect(putBlob).toHaveBeenCalledTimes(1);
    });

    it("puts no recovery key on a login connect and leaves it to the upload", async () => {
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
      const putRecoveryKey = jest
        .fn()
        .mockResolvedValue({ ok: false, errorCode: "invalid_current_password" });
      const apiClientFactory = jest.fn().mockReturnValue(
        createAPIClientMock({
          login: jest.fn().mockResolvedValue({
            ok: true,
            auth: {
              accountID: "account-1",
              sessionToken: "session-1",
              sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            },
          }),
          getCapabilities: jest.fn().mockResolvedValue({
            ok: true,
            capabilities: {
              mode: "self_hosted",
              syncEnabled: true,
              recoverySupported: true,
              pushSupported: false,
              portalSupported: false,
              advancedCloudInsights: false,
              maxDevices: 5,
              maxBlobBytes: 16 << 20,
            },
          }),
          attachDevice: jest.fn().mockResolvedValue({
            ok: true,
            device: {
              deviceID: preparedSecrets.record.device.deviceID,
              deviceLabel: preparedSecrets.record.device.deviceLabel,
              createdAt: preparedSecrets.record.device.createdAt,
              lastSeenAt: preparedSecrets.record.device.createdAt,
            },
          }),
          putRecoveryKey,
        }),
      );

      const result = await connectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        {
          ...createDefaultSyncPreferencesRecord(),
          mode: "self_hosted" as const,
          endpointInput: "192.168.1.20:8080",
          deviceLabel: "Pixel 7",
          setupStatus: "local_ready" as const,
          preparedAt: "2026-03-20T08:00:00.000Z",
        },
        { login: "alice@example.com", password: "correct horse battery staple" },
        "login",
        new Date("2026-03-20T08:05:00.000Z"),
        apiClientFactory,
      );

      expect(result).toEqual(expect.objectContaining({ ok: true }));
      expect(putRecoveryKey).not.toHaveBeenCalled();
    });

    it("passes the step-up to the package PUT and keeps it out of stored secrets", async () => {
      const stepUp = { currentPassword: "step-up-password-1", code: "654321" };
      const { putRecoveryKey, secretStore } = await upload(
        { ok: true, recoveryKey: {} },
        stepUp,
      );

      expect(putRecoveryKey).toHaveBeenCalledWith(
        "session-1",
        expect.any(Object),
        stepUp,
      );
      const stored = JSON.stringify(await secretStore.readSyncSecrets());
      expect(stored).not.toContain("step-up-password-1");
      expect(stored).not.toContain("654321");
    });
  });

  it("maps a putBlob failure", async () => {
    const storage = createSelfHostedUploadStorage();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getCapabilities: jest.fn().mockResolvedValue({
          ok: true,
          capabilities: {
            mode: "self_hosted",
            syncEnabled: true,
            recoverySupported: false,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 16 << 20,
          },
        }),
        putBlob: jest.fn().mockResolvedValue({ ok: false, errorCode: "invalid_blob" }),
      }),
    );

    const result = await runSyncUpload(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        lastRemoteGeneration: 100,
      },
      new Date("2026-03-20T08:10:00.000Z"),
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "invalid_blob" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it.each([
    ["network_failed", "network_failed"],
    ["rate_limited", "rate_limited"],
  ] as const)(
    "stops before any write when getCapabilities fails with %s",
    async (capabilitiesError, expected) => {
      const storage = createSelfHostedStorageMock();
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock({
        ...preparedSecrets.record,
        authSessionToken: "session-1",
        authSessionBaseURL: "http://192.168.1.20:8080",
      });
      const putRecoveryKey = jest.fn();
      const putBlob = jest.fn().mockImplementation(async (_token, input) => ({
        ok: true,
        blob: {
          schemaVersion: input.schemaVersion,
          generation: input.generation,
          checksumSHA256: input.checksumSHA256,
          ciphertextBase64: input.ciphertextBase64,
          ciphertextSize: 10,
          updatedAt: "2026-03-20T08:10:00.000Z",
        },
      }));
      const apiClientFactory = jest.fn().mockReturnValue(
        createAPIClientMock({
          getCapabilities: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: capabilitiesError }),
          putRecoveryKey,
          putBlob,
        }),
      );

      const result = await runSyncUpload(
        storage,
        secretStore,
        {
          ...createDefaultSyncPreferencesRecord(),
          mode: "self_hosted",
          endpointInput: "192.168.1.20:8080",
          normalizedEndpoint: "http://192.168.1.20:8080",
          deviceLabel: "Pixel 7",
          setupStatus: "connected",
          lastRemoteGeneration: 100,
        },
        new Date("2026-03-20T08:10:00.000Z"),
        apiClientFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: expected });
      expect(putRecoveryKey).not.toHaveBeenCalled();
      expect(putBlob).not.toHaveBeenCalled();
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    },
  );
});

describe("runSyncRestore additional branches", () => {
  it("returns the prepared-context failure without attempting a restore", async () => {
    const storage = createSelfHostedStorageMock();
    const secretStore = createSyncSecretStoreMock(null);
    const apiClientFactory = jest.fn();

    const result = await runSyncRestore(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
      },
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(apiClientFactory).not.toHaveBeenCalled();
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("maps a getBlob failure", async () => {
    const storage = createSelfHostedStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getBlob: jest.fn().mockResolvedValue({ ok: false, errorCode: "blob_not_found" }),
      }),
    );
    const reminderScheduler = { sync: jest.fn().mockResolvedValue("scheduled") };

    const result = await runSyncRestore(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
      },
      apiClientFactory,
      undefined,
      reminderScheduler,
    );

    expect(result).toEqual({ ok: false, errorCode: "blob_not_found" });
    expect(reminderScheduler.sync).not.toHaveBeenCalled();
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("returns invalid_payload when the stored envelope has the wrong shape", async () => {
    const storage = createSelfHostedStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const malformedEnvelopeBytes = new TextEncoder().encode(
      JSON.stringify({ not: "an envelope" }),
    );
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getBlob: jest.fn().mockResolvedValue({
          ok: true,
          blob: {
            schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
            generation: 1,
            checksumSHA256: "aa",
            ciphertextBase64: fromByteArray(malformedEnvelopeBytes),
            ciphertextSize: malformedEnvelopeBytes.byteLength,
            updatedAt: "2026-03-20T08:12:00.000Z",
          },
        }),
      }),
    );

    const result = await runSyncRestore(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
      },
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "invalid_payload" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("returns invalid_payload when the decrypted payload is not a valid sync snapshot", async () => {
    const storage = createSelfHostedStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const garbagePayload = new TextEncoder().encode(JSON.stringify({ not: "a snapshot" }));
    const encryptedEnvelope = encryptSyncPayload(
      preparedSecrets.record.masterKeyHex,
      garbagePayload,
      buildSyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION, 1),
    );
    const ciphertextBytes = new TextEncoder().encode(JSON.stringify(encryptedEnvelope));
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        getBlob: jest.fn().mockResolvedValue({
          ok: true,
          blob: {
            schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
            generation: 1,
            checksumSHA256: "aa",
            ciphertextBase64: fromByteArray(ciphertextBytes),
            ciphertextSize: ciphertextBytes.byteLength,
            updatedAt: "2026-03-20T08:12:00.000Z",
          },
        }),
      }),
    );

    const result = await runSyncRestore(
      storage,
      secretStore,
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
      },
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "invalid_payload" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it.each([
    ["an envelope of a newer schema version, before any decrypt", true, false, {}],
    ["a payload of a newer schema version", false, true, {}],
    ["a payload holding an unknown top-level key", false, false, { weightLogs: [] }],
    ["a pregnancy of a status this build does not know", false, false, {
      pregnancies: [{ status: "paused" }],
    }],
  ])(
    "asks for an app update, before any wipe, on %s",
    async (_name, envelopeIsNewer, payloadIsNewer, extraPayloadKeys) => {
    const storage = createSelfHostedStorageMock();
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const newerVersion = SYNC_SNAPSHOT_SCHEMA_VERSION + 1;
    const envelopeVersion = envelopeIsNewer ? newerVersion : SYNC_SNAPSHOT_SCHEMA_VERSION;
    const payload = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: payloadIsNewer ? newerVersion : SYNC_SNAPSHOT_SCHEMA_VERSION,
        createdAt: "2026-03-20T08:00:00.000Z",
        bootstrapState: {},
        profile: {},
        symptomRecords: [],
        dayLogs: [],
        pregnancies: [],
        kickSessions: [],
        contractionSessions: [],
        postpartumRecords: [],
        screeningResponses: [],
        ...extraPayloadKeys,
      }),
    );
    const encryptedEnvelope = encryptSyncPayload(
      preparedSecrets.record.masterKeyHex,
      payload,
      buildSyncPayloadAad(envelopeVersion, 1),
    );
    const ciphertextBytes = new TextEncoder().encode(JSON.stringify(encryptedEnvelope));

    const result = await runSyncRestore(
      storage,
      createSyncSecretStoreMock({ ...preparedSecrets.record, authSessionToken: "session-1", authSessionBaseURL: "http://192.168.1.20:8080" }),
      {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
      },
      jest.fn().mockReturnValue(
        createAPIClientMock({
          getBlob: jest.fn().mockResolvedValue({
            ok: true,
            blob: {
              schemaVersion: envelopeVersion,
              generation: 1,
              checksumSHA256: "aa",
              ciphertextBase64: fromByteArray(ciphertextBytes),
              ciphertextSize: ciphertextBytes.byteLength,
              updatedAt: "2026-03-20T08:12:00.000Z",
            },
          }),
        }),
      ),
    );

    expect(result).toEqual({ ok: false, errorCode: "backup_from_newer_app" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    },
  );
});

describe("sync device management additional branches", () => {
  const selfHostedPreferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted" as const,
    endpointInput: "192.168.1.20:8080",
    normalizedEndpoint: "http://192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected" as const,
  };
  const managedPreferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed" as const,
    normalizedEndpoint: "https://sync.ovumcy.cloud",
    deviceLabel: "Pixel 7",
    setupStatus: "connected" as const,
  };

  it.each(["unauthorized", "app_update_required"] as const)("maps a listDevices API failure %s", async (apiErrorCode) => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const apiClientFactory = jest.fn().mockReturnValue(
      createAPIClientMock({
        listDevices: jest.fn().mockResolvedValue({ ok: false, errorCode: apiErrorCode }),
      }),
    );

    const result = await listSyncDevices(secretStore, selfHostedPreferences, apiClientFactory);

    expect(result).toEqual({ ok: false, errorCode: apiErrorCode });
  });

  it("returns sync_not_prepared for a self-hosted endpoint normalization failure before any network call", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn();

    const result = await listSyncDevices(
      secretStore,
      { ...selfHostedPreferences, endpointInput: "   " },
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("returns sync_not_prepared when there are no local sync secrets at all", async () => {
    const secretStore = createSyncSecretStoreMock(null);
    const apiClientFactory = jest.fn();

    const result = await listSyncDevices(secretStore, selfHostedPreferences, apiClientFactory);

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("returns not_connected in managed mode when there is no managed session token", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const managedClientFactory = jest.fn();

    const result = await listSyncDevices(
      secretStore,
      managedPreferences,
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    expect(managedClientFactory).not.toHaveBeenCalled();
  });

  it("clears local session tokens and returns unauthorized when the managed session is invalid", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "stale-session",
      managedAuthSessionToken: "managed-session-1",
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
      }),
    );

    const result = await listSyncDevices(
      secretStore,
      managedPreferences,
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ authSessionToken: null, managedAuthSessionToken: null }),
    );
  });

  it.each([
    ["sync_not_allowed", "sync_not_allowed"],
    ["network_failed", "network_failed"],
    ["sync_bridge_unavailable", "network_failed"],
    ["app_update_required", "app_update_required"],
    ["totp_not_configured", "generic"],
  ])(
    "maps a managed getSession failure %s to %s",
    async (apiErrorCode, expectedErrorCode) => {
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock({
        ...preparedSecrets.record,
        managedAuthSessionToken: "managed-session-1",
      });
      const managedClientFactory = jest.fn().mockReturnValue(
        createManagedClientMock({
          getSession: jest.fn().mockResolvedValue({ ok: false, errorCode: apiErrorCode }),
        }),
      );

      const result = await listSyncDevices(
        secretStore,
        managedPreferences,
        jest.fn(),
        managedClientFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: expectedErrorCode });
    },
  );

  it("clears the sync session and returns sync_not_allowed when managed entitlement is lost", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "stale-sync-session",
      managedAuthSessionToken: "managed-session-1",
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({
          ok: true,
          session: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: false,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "plan inactive",
            },
          },
        }),
      }),
    );

    const result = await listSyncDevices(
      secretStore,
      managedPreferences,
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_allowed" });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({
        authSessionToken: null,
        managedAuthSessionToken: "managed-session-1",
      }),
    );
  });

  it("maps a managed createSyncSession failure", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      managedAuthSessionToken: "managed-session-1",
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({
          ok: true,
          session: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
        createSyncSession: jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
      }),
    );

    const result = await listSyncDevices(
      secretStore,
      managedPreferences,
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
  });

  it.each([
    ["sync_bridge_unavailable", "server_busy"],
    ["app_update_required", "app_update_required"],
  ])("maps a managed sync-session failure %s on upload to %s, never offline", async (apiErrorCode, expectedErrorCode) => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      managedAuthSessionToken: "managed-session-1",
    });
    const apiClientFactory = jest.fn();
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({
          ok: true,
          session: {
            accountID: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            sessionExpiresAt: "2026-03-21T08:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "manual",
              updatedAt: "2026-03-20T08:05:00.000Z",
              effectiveAt: "2026-03-20T08:05:00.000Z",
              explanation: "beta access",
            },
          },
        }),
        createSyncSession: jest
          .fn()
          .mockResolvedValue({ ok: false, errorCode: apiErrorCode }),
      }),
    );

    const result = await runSyncUpload(
      createLocalAppStorageMock(),
      secretStore,
      managedPreferences,
      new Date("2026-03-20T08:10:00.000Z"),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: expectedErrorCode });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("removeSyncDevice returns the prepared-context failure without calling the API", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(preparedSecrets.record);
    const apiClientFactory = jest.fn();

    const result = await removeSyncDevice(
      createLocalAppStorageMock(),
      secretStore,
      selfHostedPreferences,
      "device-2",
      undefined,
      apiClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("removeSyncDevice collapses an unrecognized prepared-context error to generic", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      managedAuthSessionToken: "managed-session-1",
    });
    const managedClientFactory = jest.fn().mockReturnValue(
      createManagedClientMock({
        getSession: jest.fn().mockResolvedValue({ ok: false, errorCode: "totp_not_configured" }),
      }),
    );

    const result = await removeSyncDevice(
      createLocalAppStorageMock(),
      secretStore,
      managedPreferences,
      "device-2",
      undefined,
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "generic" });
  });
});

describe("disconnectSyncAccount and clearLocalSyncSession additional branches", () => {
  it("skips the community logout call when the self-hosted endpoint fails to normalize, but still clears local state", async () => {
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "   ",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
    };
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
    });
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-03-20T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "session-1",
      authSessionBaseURL: "http://192.168.1.20:8080",
    });
    const apiClientFactory = jest.fn();

    const result = await disconnectSyncAccount(
      storage,
      secretStore,
      preferences,
      apiClientFactory,
    );

    expect(apiClientFactory).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: true,
      preferences: expect.objectContaining({ setupStatus: "local_ready" }),
      // The held session was never revoked.
      superseded: false,
      remoteSignOut: "unconfirmed",
    });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ authSessionToken: null }),
    );
  });

  it("clearLocalSyncSession leaves setupStatus not_configured and writes no secrets when none exist locally", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(null);

    const result = await clearLocalSyncSession(storage, secretStore, {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted",
      endpointInput: "192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "connected",
    });

    expect(result.setupStatus).toBe("not_configured");
    // No secrets existed, so there is nothing to wipe — readSyncSecrets still
    // resolves null afterward, proving writeSyncSecrets was never reached.
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
  });
});

describe("snapshot AAD across devices", () => {
  type Secrets = ReturnType<typeof createSyncSecretsRecord>["record"];
  type UploadedBlob = { schemaVersion: number; generation: number; ciphertextBase64: string };

  const selfHostedPreferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted" as const,
    endpointInput: "192.168.1.20:8080",
    normalizedEndpoint: "http://192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected" as const,
    preparedAt: "2026-03-20T08:00:00.000Z",
  };
  const dayLog = { ...createEmptyDayLogRecord("2026-03-10"), notes: "Cycle start" };
  const uploadedAt = new Date("2026-03-20T08:10:00.000Z");

  function createUploadStorage(
    overrides: Parameters<typeof createLocalAppStorageMock>[0] = {},
  ) {
    return createLocalAppStorageMock({
      ...overrides,
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: 1,
        hasData: true,
        dateFrom: "2026-03-10",
        dateTo: "2026-03-10",
      }),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([dayLog]),
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences),
    });
  }

  async function uploadFromDevice(
    secrets: Secrets,
    echoedGeneration?: number,
    storageOverrides: Parameters<typeof createLocalAppStorageMock>[0] = {},
  ): Promise<{ blob: UploadedBlob; storage: ReturnType<typeof createUploadStorage> }> {
    const uploads: UploadedBlob[] = [];
    const storage = createUploadStorage(storageOverrides);
    const putBlob = jest.fn().mockImplementation(async (_token, input) => {
      uploads.push(input);
      return {
        ok: true,
        blob: {
          schemaVersion: input.schemaVersion,
          generation: echoedGeneration ?? input.generation,
          checksumSHA256: input.checksumSHA256,
          ciphertextBase64: input.ciphertextBase64,
          ciphertextSize: toByteArray(input.ciphertextBase64).byteLength,
          updatedAt: "2026-03-20T08:10:00.000Z",
        },
      };
    });
    const result = await runSyncUpload(
      storage,
      createSyncSecretStoreMock({ ...secrets, authSessionToken: "session-1", authSessionBaseURL: "http://192.168.1.20:8080" }),
      selfHostedPreferences,
      uploadedAt,
      jest.fn().mockReturnValue(
        createAPIClientMock({
          getCapabilities: jest.fn().mockResolvedValue({
            ok: true,
            capabilities: {
              mode: "self_hosted",
              syncEnabled: true,
              recoverySupported: false,
              pushSupported: false,
              portalSupported: false,
              advancedCloudInsights: false,
              maxDevices: 5,
              maxBlobBytes: 1024 * 1024,
            },
          }),
          putBlob,
        }),
      ),
    );
    expect(result.ok).toBe(true);
    expect(uploads).toHaveLength(1);
    return { blob: uploads[0] as UploadedBlob, storage };
  }

  async function restoreOnDevice(
    secrets: Secrets,
    blob: { schemaVersion: number; generation: unknown; ciphertextBase64: string },
    options: {
      rollbackFloor?: number | null;
      guard?: RestoreOlderBackupGuard;
      getRecoveryKey?: SyncAPIClient["getRecoveryKey"];
    } = {},
  ) {
    const storage = createSelfHostedStorageMock();
    const result = await runSyncRestore(
      storage,
      createSyncSecretStoreMock({ ...secrets, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
      { ...selfHostedPreferences, lastRemoteGeneration: options.rollbackFloor ?? null },
      jest.fn().mockReturnValue(
        createAPIClientMock({
          ...(options.getRecoveryKey ? { getRecoveryKey: options.getRecoveryKey } : {}),
          getBlob: jest.fn().mockResolvedValue({
            ok: true,
            blob: {
              ...blob,
              checksumSHA256: "aa",
              ciphertextSize: toByteArray(blob.ciphertextBase64).byteLength,
              updatedAt: "2026-03-20T08:12:00.000Z",
            },
          }),
        }),
      ),
      undefined,
      undefined,
      options.guard,
    );
    return { result, storage };
  }

  function confirmGuard(answer: boolean) {
    return { confirmRestoreOlderBackup: jest.fn().mockResolvedValue(answer) };
  }

  function recoveredDevice(source: ReturnType<typeof createSyncSecretsRecord>) {
    return createRecoveredSyncSecretsRecord(
      source.recoveryPhrase,
      source.record.wrappedKey,
      "Recovered phone",
      new Date("2026-03-21T08:00:00.000Z"),
    );
  }

  async function sealedBlob(
    secrets: Secrets,
    aad: Uint8Array,
    generation: number,
  ): Promise<UploadedBlob> {
    const source = createLocalAppStorageMock();
    const payload = encodeSyncSnapshot({
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: "2026-03-20T08:12:00.000Z",
      bootstrapState: await source.readBootstrapState(),
      profile: await source.readProfileRecord(),
      symptomRecords: [],
      dayLogs: [dayLog],
      pregnancies: [],
      kickSessions: [],
      contractionSessions: [],
      postpartumRecords: [],
      screeningResponses: [],
    });
    const envelope = encryptSyncPayload(secrets.masterKeyHex, payload, aad);
    return {
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      generation,
      ciphertextBase64: fromByteArray(new TextEncoder().encode(JSON.stringify(envelope))),
    };
  }

  function legacyBlob(secrets: Secrets, deviceID: string): Promise<UploadedBlob> {
    return sealedBlob(secrets, buildLegacySyncPayloadAad(deviceID), 7);
  }

  function legacyV2Blob(secrets: Secrets, generation: number): Promise<UploadedBlob> {
    return sealedBlob(
      secrets,
      buildLegacyV2SyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION),
      generation,
    );
  }

  function expectLocalDataUntouched(storage: ReturnType<typeof createLocalAppStorageMock>) {
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  }

  it("restores on a recovered device a snapshot another device uploaded", async () => {
    const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
    const deviceB = recoveredDevice(deviceA);
    expect(deviceB.device.deviceID).not.toBe(deviceA.record.device.deviceID);

    const { blob } = await uploadFromDevice(deviceA.record);
    const { result, storage } = await restoreOnDevice(deviceB, blob);

    expect(result.ok).toBe(true);
    expect(lastReplacement(storage)?.dayLogs).toEqual([dayLog]);
  });

  it("restores nothing when a wipe lands while the older-backup confirm is open", async () => {
    const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
    const { blob } = await uploadFromDevice(deviceA.record);
    const guard = {
      confirmRestoreOlderBackup: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return true;
      }),
    };

    const { result, storage } = await restoreOnDevice(deviceA.record, blob, {
      rollbackFloor: blob.generation + 1,
      guard,
    });

    expect(guard.confirmRestoreOlderBackup).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expectLocalDataUntouched(storage);
  });

  it("restores a legacy device-bound blob on the device that wrote it", async () => {
    const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
    const blob = await legacyBlob(deviceA.record, deviceA.record.device.deviceID);

    const { result, storage } = await restoreOnDevice(deviceA.record, blob);

    expect(result.ok).toBe(true);
    expect(lastReplacement(storage)?.dayLogs).toEqual([dayLog]);
  });

  it.each([
    ["another package", "other", "backup_from_other_phrase"],
    ["this device's own package", "own", "invalid_payload"],
    ["no package", "none", "invalid_payload"],
  ])(
    "names another recovery phrase as the reason only when the account stores another package (%s)",
    async (_name, stored, errorCode) => {
      const first = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const second = createSyncSecretsRecord("Pixel 8", new Date("2026-03-21T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(first.record);
      const packages = { other: first.record.wrappedKey, own: second.record.wrappedKey };

      const { result, storage } = await restoreOnDevice(second.record, blob, {
        getRecoveryKey: jest.fn().mockResolvedValue(
          stored === "none"
            ? { ok: false, errorCode: "recovery_package_not_found" }
            : { ok: true, recoveryKey: packages[stored as "other" | "own"] },
        ),
      });

      expect(result).toEqual({ ok: false, errorCode });
      expectLocalDataUntouched(storage);
    },
  );

  it("refuses a legacy device-bound blob written by another device", async () => {
    const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
    const deviceB = recoveredDevice(deviceA);
    const blob = await legacyBlob(deviceA.record, deviceA.record.device.deviceID);

    const { result, storage } = await restoreOnDevice(deviceB, blob);

    expect(result).toEqual({ ok: false, errorCode: "invalid_payload" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("refuses a blob whose reported schema version differs from the sealed one", async () => {
    const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
    const { blob } = await uploadFromDevice(deviceA.record);

    const { result, storage } = await restoreOnDevice(deviceA.record, {
      ...blob,
      schemaVersion: blob.schemaVersion - 1,
    });

    expect(result).toEqual({ ok: false, errorCode: "invalid_payload" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("refuses before any wipe a backup holding a check-in type this build cannot read", async () => {
    const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
    const { blob } = await uploadFromDevice(deviceA.record, undefined, {
      listScreeningResponses: jest.fn().mockResolvedValue([
        {
          id: "screening-future",
          date: "2026-03-12",
          instrument: "gad7",
          answers: [0, 1, 2, 3, 0, 1, 2],
          score: 9,
          selfHarmFlag: false,
        },
      ]),
    });
    const guard = confirmGuard(true);

    const { result, storage } = await restoreOnDevice(deviceA.record, blob, {
      rollbackFloor: blob.generation + 1,
      guard,
    });

    expect(result).toEqual({ ok: false, errorCode: "backup_from_newer_app" });
    expect(guard.confirmRestoreOlderBackup).not.toHaveBeenCalled();
    expectLocalDataUntouched(storage);
  });

  describe("rollback floor", () => {
    it("seals the generation it sends", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(deviceA.record);

      expect(blob.generation).toBe(uploadedAt.getTime());
      const envelope = JSON.parse(
        new TextDecoder().decode(toByteArray(blob.ciphertextBase64)),
      ) as EncryptedSyncEnvelope;
      expect(() =>
        decryptSyncPayload(
          deviceA.record.masterKeyHex,
          envelope,
          buildSyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION, blob.generation),
        ),
      ).not.toThrow();
    });

    it("refuses a blob whose reported generation differs from the sealed one", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(deviceA.record);

      for (const reported of [blob.generation - 1, blob.generation + 1]) {
        const guard = confirmGuard(true);
        const { result, storage } = await restoreOnDevice(
          deviceA.record,
          { ...blob, generation: reported },
          { rollbackFloor: blob.generation, guard },
        );

        expect(result).toEqual({ ok: false, errorCode: "invalid_payload" });
        expect(guard.confirmRestoreOlderBackup).not.toHaveBeenCalled();
        expectLocalDataUntouched(storage);
      }
    });

    it.each([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1, "7", null])(
      "refuses a reported generation of %p before decrypting",
      async (generation) => {
        const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
        const { blob } = await uploadFromDevice(deviceA.record);

        const { result, storage } = await restoreOnDevice(deviceA.record, {
          ...blob,
          generation,
        });

        expect(result).toEqual({ ok: false, errorCode: "invalid_blob" });
        expectLocalDataUntouched(storage);
      },
    );

    it("stores the sent generation as the rollback floor, not the server echo", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob, storage } = await uploadFromDevice(deviceA.record, 5);

      expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
        expect.objectContaining({ lastRemoteGeneration: blob.generation }),
        { pendingBlobWrites: [] },
      );
      expect(blob.generation).not.toBe(5);
    });

    it("asks before restoring a blob older than the rollback floor and keeps local data when declined", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(deviceA.record);
      const guard = confirmGuard(false);

      const { result, storage } = await restoreOnDevice(deviceA.record, blob, {
        rollbackFloor: blob.generation + 1,
        guard,
      });

      expect(guard.confirmRestoreOlderBackup).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
      expectLocalDataUntouched(storage);
    });

    it("keeps the floor where it was when the restored data cannot be stored, and raises it in the same step as the data", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(deviceA.record);
      const floor = blob.generation - 1;
      const holdingFloor = () =>
        createLocalAppStorageMock({
          readSyncPreferencesRecord: jest
            .fn()
            .mockResolvedValue({ ...selfHostedPreferences, lastRemoteGeneration: floor }),
        });
      const storage = holdingFloor();
      jest.mocked(storage.replaceAllLocalData).mockRejectedValueOnce(new Error("disk full"));
      const run = (target: typeof storage) =>
        runSyncRestore(
          target,
          createSyncSecretStoreMock({ ...deviceA.record, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
          { ...selfHostedPreferences, lastRemoteGeneration: floor },
          jest.fn().mockReturnValue(
            createAPIClientMock({
              getBlob: jest.fn().mockResolvedValue({
                ok: true,
                blob: {
                  ...blob,
                  checksumSHA256: "aa",
                  ciphertextSize: toByteArray(blob.ciphertextBase64).byteLength,
                  updatedAt: "2026-03-20T08:12:00.000Z",
                },
              }),
            }),
          ),
        );

      await expect(run(storage)).rejects.toThrow("disk full");
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();

      const ok = holdingFloor();
      await expect(run(ok)).resolves.toMatchObject({ ok: true });
      expect(ok.writeSyncPreferencesRecord).not.toHaveBeenCalled();
      expect(lastReplacement(ok)).toMatchObject({
        dayLogs: [dayLog],
        syncPreferences: { lastRemoteGeneration: blob.generation },
      });
    });

    it("refuses to upload while a restore that stopped partway is unfinished, whatever the caller's copy says", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const storage = createSelfHostedStorageMock();
      jest.mocked(storage.readSyncPreferencesRecord).mockResolvedValue({
        ...selfHostedPreferences,
        restoreInProgress: true,
      });
      const secretStore = createSyncSecretStoreMock({
        ...deviceA.record,
        authSessionToken: "session-1",
        authSessionBaseURL: "http://192.168.1.20:8080",
      });
      const apiClientFactory = jest.fn();

      const result = await runSyncUpload(
        storage,
        secretStore,
        { ...selfHostedPreferences, restoreInProgress: false },
        new Date("2026-03-20T08:15:00.000Z"),
        apiClientFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
      expect(apiClientFactory).not.toHaveBeenCalled();
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    });

    it("clears the unfinished-restore mark when the server holds no backup to restore", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const marked = { ...selfHostedPreferences, restoreInProgress: true };
      const storage = createSelfHostedStorageMock();
      jest.mocked(storage.readSyncPreferencesRecord).mockResolvedValue(marked);

      const result = await runSyncRestore(
        storage,
        createSyncSecretStoreMock({ ...deviceA.record, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
        marked,
        jest.fn().mockReturnValue(
          createAPIClientMock({
            getBlob: jest.fn().mockResolvedValue({ ok: false, errorCode: "blob_not_found" }),
          }),
        ),
      );

      expect(result).toEqual({ ok: false, errorCode: "blob_not_found" });
      expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
      // The floor is written back as stored; the mark is dropped and the next
      // upload is flagged to probe instead.
      expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(marked, {
        restoreInProgress: false,
        probeBeforeUpload: true,
      });
    });

    describe("SF-0004: upload after a restore that met a missing backup", () => {
      const capabilities = {
        ok: true,
        capabilities: {
          mode: "self_hosted",
          syncEnabled: true,
          recoverySupported: false,
          pushSupported: false,
          portalSupported: false,
          advancedCloudInsights: false,
          maxDevices: 5,
          maxBlobBytes: 16 << 20,
        },
      };

      const floor = 5_000;
      const missing = { ok: false, errorCode: "blob_not_found" };

      // A stored record that keeps the restore mark and the probe flag the way
      // the real storage does: the options set them, a plain write keeps them.
      function createStatefulStorage(initial: SyncPreferencesRecord) {
        let state = initial;
        const storage = createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn().mockImplementation(async () => state),
          writeSyncPreferencesRecord: jest
            .fn()
            .mockImplementation(async (record, options) => {
              const { probeBeforeUpload, ...rest } = {
                ...record,
                restoreInProgress:
                  options?.restoreInProgress ?? state.restoreInProgress,
                probeBeforeUpload:
                  options?.probeBeforeUpload ?? state.probeBeforeUpload,
              };
              state = probeBeforeUpload === true ? { ...rest, probeBeforeUpload } : rest;
            }),
        });
        const replace = storage.replaceAllLocalData;
        storage.replaceAllLocalData = jest.fn(async (build) => {
          await replace(build);
          state = lastReplacement(storage)?.syncPreferences ?? state;
        });
        return { storage, read: () => state };
      }

      async function restoreFindingNoBackup(
        device = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z")),
        startFloor = floor,
      ) {
        const secretStore = createSyncSecretStoreMock({
          ...device.record,
          authSessionToken: "session-2",
          authSessionBaseURL: "http://192.168.1.20:8080",
        });
        const { storage, read } = createStatefulStorage({
          ...selfHostedPreferences,
          restoreInProgress: true,
          lastRemoteGeneration: startFloor,
        });
        const restoreResult = await runSyncRestore(
          storage,
          secretStore,
          read(),
          jest.fn().mockReturnValue(
            createAPIClientMock({ getBlob: jest.fn().mockResolvedValue(missing) }),
          ),
        );
        return { device, secretStore, storage, read, restoreResult };
      }

      async function restoreThenUpload(
        serverHoldsBackup: boolean,
        confirmed: boolean,
        options: {
          marks?: SyncPreferencesRecord["pendingBlobWrites"];
          lastSyncedAt?: string;
          blobCreateIfAbsent?: boolean;
          putBlob?: jest.Mock;
          reappearsAfterProbe?: boolean;
        } = {},
      ) {
        const { secretStore, storage, read } = await restoreFindingNoBackup();
        if (options.marks || options.lastSyncedAt) {
          await storage.writeSyncPreferencesRecord({
            ...read(),
            ...(options.marks ? { pendingBlobWrites: options.marks } : {}),
            ...(options.lastSyncedAt ? { lastSyncedAt: options.lastSyncedAt } : {}),
          });
        }
        const state = read();

        const reappeared = {
          ok: true,
          blob: {
            schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
            generation: 999,
            checksumSHA256: "aa",
            ciphertextBase64: "bb",
            ciphertextSize: 2,
            updatedAt: "2026-03-19T00:00:00.000Z",
          },
        };
        const getBlob = jest.fn().mockResolvedValue(serverHoldsBackup ? reappeared : missing);
        if (options.reappearsAfterProbe) {
          // The probe meets a transient 404; the reconcile read finds the blob.
          getBlob.mockResolvedValueOnce(missing).mockResolvedValue(reappeared);
        }
        const putBlob =
          options.putBlob ??
          jest.fn().mockImplementation(async (_token, input) => ({
            ok: true,
            blob: { ...input, ciphertextSize: 3, updatedAt: "2026-03-20T08:10:00.000Z" },
          }));
        const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(confirmed);
        const result = await runSyncUpload(
          storage,
          secretStore,
          state,
          new Date("2026-03-20T08:10:00.000Z"),
          jest.fn().mockReturnValue(
            createAPIClientMock({
              getCapabilities: jest.fn().mockResolvedValue({
                ...capabilities,
                capabilities: {
                  ...capabilities.capabilities,
                  ...(options.blobCreateIfAbsent ? { blobCreateIfAbsent: true } : {}),
                },
              }),
              getBlob,
              putBlob,
            }),
          ),
          undefined,
          { confirmUploadOverExistingBackup },
        );
        return { result, getBlob, putBlob, confirmUploadOverExistingBackup, read };
      }

      it("probes and asks before replacing a backup that reappeared", async () => {
        const run = await restoreThenUpload(true, true);

        expect(run.getBlob).toHaveBeenCalledTimes(1);
        expect(run.confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
        expect(run.putBlob).toHaveBeenCalledTimes(1);
      });

      it("uploads nothing when that confirmation is dismissed", async () => {
        const run = await restoreThenUpload(true, false);

        expect(run.result).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
        expect(run.confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
        expect(run.putBlob).not.toHaveBeenCalled();
      });

      it("uploads a first backup without asking on a server with create-if-absent when the account holds none", async () => {
        const run = await restoreThenUpload(false, false, { blobCreateIfAbsent: true });

        expect(run.getBlob).toHaveBeenCalledTimes(1);
        expect(run.confirmUploadOverExistingBackup).not.toHaveBeenCalled();
        expect(run.putBlob).toHaveBeenCalledTimes(1);
      });

      it("asks before a first upload on a server without create-if-absent, and writes nothing when declined", async () => {
        const run = await restoreThenUpload(false, false);

        expect(run.getBlob).toHaveBeenCalledTimes(1);
        expect(run.confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
        expect(run.result).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
        expect(run.putBlob).not.toHaveBeenCalled();
        expect(run.read().probeBeforeUpload).toBe(true);
        expect(run.read().lastRemoteGeneration).toBe(floor);
      });

      it("rewrites once without a precondition after the floor's write is refused and the server still answers no backup, only after that confirm", async () => {
        const putBlob = jest
          .fn()
          .mockResolvedValueOnce({ ok: false, errorCode: "stale_generation" })
          .mockImplementation(async (_token, input) => ({
            ok: true,
            blob: { ...input, ciphertextSize: 3, updatedAt: "2026-03-20T08:10:00.000Z" },
          }));
        const run = await restoreThenUpload(false, true, { putBlob });

        expect(run.confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
        expect(run.result.ok).toBe(true);
        expect(putBlob).toHaveBeenCalledTimes(2);
        expect(putBlob.mock.calls[0]?.[1]).toMatchObject({ expectedGeneration: floor });
        expect(putBlob.mock.calls[1]?.[1]).not.toHaveProperty("expectedGeneration");
        expect(run.read().probeBeforeUpload).toBeUndefined();
      });

      it("keeps the rollback floor and flags the next upload when the restore finds no backup", async () => {
        const { storage, read, restoreResult } = await restoreFindingNoBackup();

        expect(restoreResult).toEqual({ ok: false, errorCode: "blob_not_found" });
        expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
        expect(read()).toMatchObject({
          lastRemoteGeneration: floor,
          restoreInProgress: false,
          probeBeforeUpload: true,
        });
      });

      it("keeps the flag a restore re-set while the flagged upload's PUT was in flight", async () => {
        const putBlob = jest.fn().mockImplementation(async (_token, input) => {
          // A restore starts and meets a missing backup meanwhile.
          await runSyncRestoreWrite(async () => undefined);
          return {
            ok: true,
            blob: { ...input, ciphertextSize: 3, updatedAt: "2026-03-20T08:10:00.000Z" },
          };
        });
        const run = await restoreThenUpload(false, true, {
          blobCreateIfAbsent: true,
          putBlob,
        });

        expect(run.result.ok).toBe(true);
        expect(putBlob).toHaveBeenCalledTimes(1);
        expect(run.read().probeBeforeUpload).toBe(true);
      });

      it("writes nothing and reports not prepared when the no-backup flag write throws", async () => {
        const { storage, read } = createStatefulStorage({
          ...selfHostedPreferences,
          restoreInProgress: true,
          lastRemoteGeneration: floor,
        });
        const before = read();
        jest
          .mocked(storage.updateSyncPreferencesRecord)
          .mockRejectedValueOnce(new Error("storage failed"));
        const device = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));

        const result = await runSyncRestore(
          storage,
          createSyncSecretStoreMock({ ...device.record, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
          before,
          jest.fn().mockReturnValue(
            createAPIClientMock({ getBlob: jest.fn().mockResolvedValue(missing) }),
          ),
        );

        expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
        expect(read()).toEqual(before);
      });

      it("does not flag a record whose account changed while the no-backup restore ran", async () => {
        const { storage, read } = createStatefulStorage({
          ...selfHostedPreferences,
          restoreInProgress: true,
          lastRemoteGeneration: floor,
        });
        const before = read();
        const device = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
        const getBlob = jest.fn().mockImplementation(async () => {
          await storage.writeSyncPreferencesRecord({ ...read(), accountId: "other-account" });
          return missing;
        });

        await runSyncRestore(
          storage,
          createSyncSecretStoreMock({ ...device.record, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
          before,
          jest.fn().mockReturnValue(createAPIClientMock({ getBlob })),
        );

        expect(read().probeBeforeUpload).toBeUndefined();
        expect(read().restoreInProgress).toBe(true);
      });

      async function laterRestoreOfOlderBlob(answer: boolean) {
        const device = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
        const { blob } = await uploadFromDevice(device.record);
        const { secretStore, storage, read } = await restoreFindingNoBackup(
          device,
          blob.generation + 1,
        );
        const before = read();
        const guard = confirmGuard(answer);
        const result = await runSyncRestore(
          storage,
          secretStore,
          before,
          jest.fn().mockReturnValue(
            createAPIClientMock({
              getBlob: jest.fn().mockResolvedValue({
                ok: true,
                blob: {
                  ...blob,
                  checksumSHA256: "aa",
                  ciphertextSize: toByteArray(blob.ciphertextBase64).byteLength,
                  updatedAt: "2026-03-20T08:12:00.000Z",
                },
              }),
            }),
          ),
          undefined,
          undefined,
          guard,
        );
        return { blob, before, guard, result, storage, read };
      }

      it("still asks before a later restore of an older blob, and a decline changes nothing", async () => {
        const run = await laterRestoreOfOlderBlob(false);

        expect(run.guard.confirmRestoreOlderBackup).toHaveBeenCalledTimes(1);
        expect(run.result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
        expect(run.storage.replaceAllLocalData).not.toHaveBeenCalled();
        expect(run.storage.writeDayLogRecord).not.toHaveBeenCalled();
        expect(run.read()).toEqual(run.before);
        expect(run.read().probeBeforeUpload).toBe(true);
        expect(run.read().lastRemoteGeneration).toBe(run.blob.generation + 1);
      });

      it("clears the flag and keeps the floor when the confirmed older restore completes", async () => {
        const run = await laterRestoreOfOlderBlob(true);

        expect(run.guard.confirmRestoreOlderBackup).toHaveBeenCalledTimes(1);
        expect(run.result.ok).toBe(true);
        expect(run.read().probeBeforeUpload).toBeUndefined();
        expect(run.read().lastRemoteGeneration).toBe(run.blob.generation + 1);
      });

      it("keeps the floor through the upload probe and clears the flag after a successful upload", async () => {
        const run = await restoreThenUpload(true, true);

        expect(run.result.ok).toBe(true);
        expect(run.read().probeBeforeUpload).toBeUndefined();
        expect(run.read().lastRemoteGeneration).toBeGreaterThanOrEqual(floor);
      });

      it("keeps the flag and the floor when the upload confirmation is dismissed", async () => {
        const run = await restoreThenUpload(true, false);

        expect(run.read().probeBeforeUpload).toBe(true);
        expect(run.read().lastRemoteGeneration).toBe(floor);
      });

      it("asks even when the reappeared backup matches a pending-write mark", async () => {
        const run = await restoreThenUpload(true, false, {
          marks: [{ generation: 999, checksumSHA256: "aa" }],
        });

        expect(run.result).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
        expect(run.confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
        expect(run.putBlob).not.toHaveBeenCalled();
      });

      it("sends the floor as the precondition on a server without create-if-absent when the probe finds nothing", async () => {
        const run = await restoreThenUpload(false, true);

        expect(run.confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
        expect(run.putBlob).toHaveBeenCalledTimes(1);
        expect(run.putBlob.mock.calls[0]?.[1]).toMatchObject({ expectedGeneration: floor });
      });

      it("sends 0 as the precondition on a server with create-if-absent when the probe finds nothing", async () => {
        const run = await restoreThenUpload(false, false, { blobCreateIfAbsent: true });

        expect(run.putBlob).toHaveBeenCalledTimes(1);
        expect(run.putBlob.mock.calls[0]?.[1]).toMatchObject({ expectedGeneration: 0 });
      });

      it.each([
        ["with create-if-absent", true],
        ["without create-if-absent", false],
      ])("refuses, not retrying against the reappeared backup, after a transient 404 %s", async (_label, blobCreateIfAbsent) => {
        const putBlob = jest
          .fn()
          .mockResolvedValue({ ok: false, errorCode: "stale_generation" });
        const run = await restoreThenUpload(false, true, {
          blobCreateIfAbsent,
          reappearsAfterProbe: true,
          // Both the last-synced time and a mark name the reappeared blob.
          lastSyncedAt: "2026-03-19T00:00:00.000Z",
          marks: [{ generation: 999, checksumSHA256: "aa" }],
          putBlob,
        });

        expect(run.result).toEqual({ ok: false, errorCode: "remote_backup_changed" });
        expect(putBlob).toHaveBeenCalledTimes(1);
        expect(run.read().probeBeforeUpload).toBe(true);
      });

      it("leaves a flag set during the upload in place when the upload did not probe under it", async () => {
        const device = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
        const { storage, read } = createStatefulStorage({
          ...selfHostedPreferences,
          lastRemoteGeneration: floor,
        });
        const putBlob = jest.fn().mockImplementation(async (_token, input) => {
          // A restore that finds no backup lands while this PUT is in flight.
          await storage.writeSyncPreferencesRecord(read(), { probeBeforeUpload: true });
          return {
            ok: true,
            blob: { ...input, ciphertextSize: 3, updatedAt: "2026-03-20T08:10:00.000Z" },
          };
        });

        const result = await runSyncUpload(
          storage,
          createSyncSecretStoreMock({ ...device.record, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
          read(),
          new Date("2026-03-20T08:10:00.000Z"),
          jest.fn().mockReturnValue(
            createAPIClientMock({
              getCapabilities: jest.fn().mockResolvedValue(capabilities),
              putBlob,
            }),
          ),
        );

        expect(result.ok).toBe(true);
        expect(read().probeBeforeUpload).toBe(true);
      });

      it("asks before an unconditional write on a server without create-if-absent when a flagged device has no floor and the probe finds nothing", async () => {
        const device = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
        const { storage, read } = createStatefulStorage({
          ...selfHostedPreferences,
          lastRemoteGeneration: null,
          probeBeforeUpload: true,
        });
        const getBlob = jest.fn().mockResolvedValue(missing);
        const putBlob = jest.fn().mockImplementation(async (_token, input) => ({
          ok: true,
          blob: { ...input, ciphertextSize: 3, updatedAt: "2026-03-20T08:10:00.000Z" },
        }));
        const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(true);

        const result = await runSyncUpload(
          storage,
          createSyncSecretStoreMock({ ...device.record, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
          read(),
          new Date("2026-03-20T08:10:00.000Z"),
          jest.fn().mockReturnValue(
            createAPIClientMock({
              getCapabilities: jest.fn().mockResolvedValue(capabilities),
              getBlob,
              putBlob,
            }),
          ),
          undefined,
          { confirmUploadOverExistingBackup },
        );

        expect(result.ok).toBe(true);
        expect(getBlob).toHaveBeenCalledTimes(1);
        expect(confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
        expect(putBlob).toHaveBeenCalledTimes(1);
        expect(putBlob.mock.calls[0]?.[1]?.expectedGeneration).toBeUndefined();
        expect(read().probeBeforeUpload).toBeUndefined();
      });
    });

    it.each([
      ["a missing backup on an unmarked device", "blob_not_found", false],
      ["a network failure on a marked device", "network_failed", true],
    ] as const)("writes no preferences on %s", async (_label, errorCode, restoreInProgress) => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const preferences = { ...selfHostedPreferences, restoreInProgress };
      const storage = createLocalAppStorageMock();
      jest.mocked(storage.readSyncPreferencesRecord).mockResolvedValue(preferences);

      const result = await runSyncRestore(
        storage,
        createSyncSecretStoreMock({ ...deviceA.record, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
        preferences,
        jest.fn().mockReturnValue(
          createAPIClientMock({
            getBlob: jest.fn().mockResolvedValue({ ok: false, errorCode }),
          }),
        ),
      );

      expect(result).toEqual({ ok: false, errorCode });
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    });

    it("keeps restore allowed while a partial restore is marked, so a retry can finish it", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(deviceA.record);
      const storage = createLocalAppStorageMock();
      jest.mocked(storage.readSyncPreferencesRecord).mockResolvedValue({
        ...selfHostedPreferences,
        restoreInProgress: true,
      });

      const result = await runSyncRestore(
        storage,
        createSyncSecretStoreMock({ ...deviceA.record, authSessionToken: "session-2", authSessionBaseURL: "http://192.168.1.20:8080" }),
        { ...selfHostedPreferences, restoreInProgress: true },
        jest.fn().mockReturnValue(
          createAPIClientMock({
            getBlob: jest.fn().mockResolvedValue({
              ok: true,
              blob: {
                ...blob,
                checksumSHA256: "aa",
                ciphertextSize: toByteArray(blob.ciphertextBase64).byteLength,
                updatedAt: "2026-03-20T08:12:00.000Z",
              },
            }),
          }),
        ),
      );

      expect(result).toMatchObject({
        ok: true,
        preferences: { restoreInProgress: false },
      });
      expect(lastReplacement(storage)?.syncPreferences).toMatchObject({
        lastRemoteGeneration: blob.generation,
        restoreInProgress: false,
      });
    });

    it("refuses an older blob when no confirm is wired", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(deviceA.record);

      const { result, storage } = await restoreOnDevice(deviceA.record, blob, {
        rollbackFloor: blob.generation + 1,
      });

      expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
      expectLocalDataUntouched(storage);
    });

    it("restores an older blob once confirmed and keeps the floor", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(deviceA.record);
      const guard = confirmGuard(true);
      const floor = blob.generation + 1;

      const { result, storage } = await restoreOnDevice(deviceA.record, blob, {
        rollbackFloor: floor,
        guard,
      });

      expect(guard.confirmRestoreOlderBackup).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        ok: true,
        preferences: expect.objectContaining({ lastRemoteGeneration: floor }),
        entriesLeftOut: 0,
      });
      expect(lastReplacement(storage)?.dayLogs).toEqual([dayLog]);
    });

    it("asks before restoring a legacy v2 blob on a device that has a floor", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const floor = uploadedAt.getTime();
      const blob = await legacyV2Blob(deviceA.record, floor + 1_000);
      const guard = confirmGuard(false);

      const { result, storage } = await restoreOnDevice(deviceA.record, blob, {
        rollbackFloor: floor,
        guard,
      });

      expect(guard.confirmRestoreOlderBackup).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
      expectLocalDataUntouched(storage);
    });

    it("restores a fresher blob without asking and raises the floor", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const { blob } = await uploadFromDevice(deviceA.record);

      for (const floor of [blob.generation - 1, blob.generation]) {
        const guard = confirmGuard(false);
        const { result, storage } = await restoreOnDevice(deviceA.record, blob, {
          rollbackFloor: floor,
          guard,
        });

        expect(guard.confirmRestoreOlderBackup).not.toHaveBeenCalled();
        expect(result).toEqual({
          ok: true,
          preferences: expect.objectContaining({ lastRemoteGeneration: blob.generation }),
          entriesLeftOut: 0,
        });
        expect(lastReplacement(storage)?.dayLogs).toEqual([dayLog]);
      }
    });

    it("restores a legacy v2 blob without asking on a device with no floor", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const blob = await legacyV2Blob(deviceA.record, 42);
      const guard = confirmGuard(false);

      const { result, storage } = await restoreOnDevice(deviceA.record, blob, { guard });

      expect(guard.confirmRestoreOlderBackup).not.toHaveBeenCalled();
      expect(result).toEqual({
        ok: true,
        preferences: expect.objectContaining({ lastRemoteGeneration: 42 }),
        entriesLeftOut: 0,
      });
      expect(lastReplacement(storage)?.dayLogs).toEqual([dayLog]);
    });

    it("asks before restoring when the stored floor is unreadable", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const blob = await legacyV2Blob(deviceA.record, 42);
      const guard = confirmGuard(false);

      const { result, storage } = await restoreOnDevice(deviceA.record, blob, {
        rollbackFloor: 1.5,
        guard,
      });

      expect(guard.confirmRestoreOlderBackup).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
      expectLocalDataUntouched(storage);
    });

    it("never raises the floor from an unsealed generation", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const floor = uploadedAt.getTime();
      const blob = await legacyV2Blob(deviceA.record, Number.MAX_SAFE_INTEGER);

      const { result } = await restoreOnDevice(deviceA.record, blob, {
        rollbackFloor: floor,
        guard: confirmGuard(true),
      });

      expect(result).toEqual({
        ok: true,
        preferences: expect.objectContaining({ lastRemoteGeneration: floor }),
        entriesLeftOut: 0,
      });
    });

    it("caps an unsealed generation at the current time on a device with no floor", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const blob = await legacyV2Blob(deviceA.record, Number.MAX_SAFE_INTEGER);

      const { result } = await restoreOnDevice(deviceA.record, blob);

      expect(result.ok).toBe(true);
      const floor = result.ok ? result.preferences.lastRemoteGeneration : null;
      expect(floor).not.toBeNull();
      expect(floor as number).toBeLessThanOrEqual(Date.now());
    });

    it("refuses to upload when the floor leaves no valid next generation", async () => {
      const deviceA = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
      const putBlob = jest.fn();

      const result = await runSyncUpload(
        createUploadStorage(),
        createSyncSecretStoreMock({ ...deviceA.record, authSessionToken: "session-1", authSessionBaseURL: "http://192.168.1.20:8080" }),
        { ...selfHostedPreferences, lastRemoteGeneration: Number.MAX_SAFE_INTEGER },
        uploadedAt,
        jest.fn().mockReturnValue(createAPIClientMock({ putBlob })),
      );

      expect(result).toEqual({ ok: false, errorCode: "stale_generation" });
      expect(putBlob).not.toHaveBeenCalled();
    });
  });
});

describe("managed Account ID sign-in", () => {
  const managedPrefs = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed" as const,
    deviceLabel: "Pixel 7",
    setupStatus: "local_ready" as const,
  };
  const NOW = new Date("2026-03-20T08:05:00.000Z");

  function managedAuth(login: string, recoveryCode?: string) {
    return {
      ok: true,
      auth: {
        accountID: "managed-account-1",
        login,
        sessionToken: "managed-session-1",
        sessionExpiresAt: "2026-03-21T08:00:00.000Z",
        entitlement: {
          syncAllowed: true,
          source: "default_register",
          updatedAt: "2026-03-20T08:05:00.000Z",
          effectiveAt: "2026-03-20T08:05:00.000Z",
          explanation: "Trial active.",
        },
        ...(recoveryCode ? { recoveryCode } : {}),
      },
    };
  }

  function freshSecretStore() {
    return createSyncSecretStoreMock(
      createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z")).record,
    );
  }

  it("register sends no identifier and carries the generated Account ID next to the recovery code", async () => {
    const register = jest
      .fn()
      .mockResolvedValue(managedAuth("a3f9-0c12-77be-4d01", "abcd1234abcd1234abcd1234abcd1234"));
    const result = await connectSyncAccount(
      createLocalAppStorageMock(),
      freshSecretStore(),
      managedPrefs,
      { login: "typed-and-ignored", password: "correct horse battery staple" },
      "register",
      NOW,
      jest.fn(),
      jest.fn().mockReturnValue(createManagedClientMock({ register })),
    );

    expect(register).toHaveBeenCalledWith({ password: "correct horse battery staple" });
    expect(result).toMatchObject({
      ok: true,
      recoveryCode: "abcd1234abcd1234abcd1234abcd1234",
      accountLogin: "a3f9-0c12-77be-4d01",
    });
  });

  it("register omits accountLogin when the server returns an empty login", async () => {
    const result = await connectSyncAccount(
      createLocalAppStorageMock(),
      freshSecretStore(),
      managedPrefs,
      { login: "", password: "correct horse battery staple" },
      "register",
      NOW,
      jest.fn(),
      jest.fn().mockReturnValue(
        createManagedClientMock({
          register: jest
            .fn()
            .mockResolvedValue(managedAuth("", "abcd1234abcd1234abcd1234abcd1234")),
        }),
      ),
    );

    expect(result.ok).toBe(true);
    expect(result).toHaveProperty("recoveryCode", "abcd1234abcd1234abcd1234abcd1234");
    expect(result).not.toHaveProperty("accountLogin");
  });

  it("login sends the canonical Account ID", async () => {
    const login = jest.fn().mockResolvedValue(managedAuth("a3f9-0c12-77be-4d01"));
    await connectSyncAccount(
      createLocalAppStorageMock(),
      freshSecretStore(),
      managedPrefs,
      { login: " A3F9-0C12-77BE-4D01 ", password: "correct horse battery staple" },
      "login",
      NOW,
      jest.fn(),
      jest.fn().mockReturnValue(createManagedClientMock({ login })),
    );

    expect(login).toHaveBeenCalledWith({
      login: "a3f90c1277be4d01",
      password: "correct horse battery staple",
    });
  });

  it("login returns account_id_invalid for a login that is not an Account ID", async () => {
    const managedClientFactory = jest.fn();
    const result = await connectSyncAccount(
      createLocalAppStorageMock(),
      freshSecretStore(),
      managedPrefs,
      { login: "alice@example.com", password: "correct horse battery staple" },
      "login",
      NOW,
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "account_id_invalid" });
    expect(managedClientFactory).not.toHaveBeenCalled();
  });

  it("recover returns account_id_invalid for a login that is not an Account ID", async () => {
    const managedClientFactory = jest.fn();
    const phrase = createSyncSecretsRecord(
      "Original device",
      new Date("2026-03-20T08:00:00.000Z"),
    ).recoveryPhrase;
    const result = await recoverSyncAccess(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(null),
      managedPrefs,
      { login: "a3f9-0c12", password: "correct horse battery staple" },
      phrase,
      NOW,
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "account_id_invalid" });
    expect(managedClientFactory).not.toHaveBeenCalled();
  });
});
