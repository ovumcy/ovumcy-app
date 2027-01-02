import { acceptedPassword } from "../test/accepted-password";
import { createDefaultProfileRecord } from "../models/profile";
import { fromByteArray } from "base64-js";

import { createEmptyDayLogRecord } from "../models/day-log";
import {
  buildSyncPayloadAad,
  createSyncSecretsRecord,
  encryptSyncPayload,
} from "../security/sync-crypto";
import {
  createLocalAppStorageMock,
  lastReplacement,
} from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { wipeOnSignedInRead } from "../test/wipe-on-signed-in-read";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient } from "./sync-api-client";
import {
  createDefaultSyncPreferencesRecord,
  type SyncCapabilityDocument,
  type SyncPreferencesRecord,
} from "./sync-contract";
import {
  connectSyncAccount,
  finalizeSyncSessionAfterTOTP,
  persistGuestPartnerSession,
  runSyncRestore,
  runSyncUpload,
  upgradeGuestPartnerAccount,
} from "./sync-client-service";
import {
  advanceSyncWipeEpoch,
  readSyncWipeEpoch,
  runSyncRestoreWrite,
} from "./sync-wipe-epoch";
import { encodeSyncSnapshot, SYNC_SNAPSHOT_SCHEMA_VERSION } from "./sync-snapshot-service";

const NOW = new Date("2026-03-20T08:10:00.000Z");

// The account-change confirm and device check, answered yes.
const acceptKeyReplacement = { confirmAccountKeyReplacement: async () => true };

const CAPABILITIES: SyncCapabilityDocument = {
  mode: "self_hosted",
  syncEnabled: true,
  recoverySupported: true,
  pushSupported: false,
  portalSupported: false,
  advancedCloudInsights: false,
  maxDevices: 5,
  maxBlobBytes: 16 << 20,
};

function selfHosted(overrides: Partial<SyncPreferencesRecord> = {}): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted",
    endpointInput: "192.168.1.20:8080",
    normalizedEndpoint: "http://192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
    ...overrides,
  };
}

function preparedSecrets(overrides: Record<string, unknown> = {}) {
  const prepared = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
  return {
    ...prepared.record,
    authSessionToken: "session-1",
    authSessionBaseURL: "https://192.168.1.20:8080",
    ...overrides,
  };
}

function storageFor(preferences: SyncPreferencesRecord) {
  return createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
  });
}

const FIRST_DAY = { ...createEmptyDayLogRecord("2026-03-10"), mood: 3 };
const SECOND_DAY = { ...createEmptyDayLogRecord("2026-03-11"), mood: 5 };

async function setupRestore(callerFloor: number | null = 100) {
  const preferences = selfHosted({ lastRemoteGeneration: callerFloor });
  const storage = storageFor(preferences);
  const prepared = preparedSecrets();
  const secretStore = createSyncSecretStoreMock(prepared);
  const snapshotPayload = encodeSyncSnapshot({
    schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
    createdAt: "2026-03-20T08:12:00.000Z",
    bootstrapState: await storage.readBootstrapState(),
    profile: await storage.readProfileRecord(),
    symptomRecords: [],
    dayLogs: [FIRST_DAY, SECOND_DAY],
    pregnancies: [],
    kickSessions: [],
    contractionSessions: [],
    postpartumRecords: [],
    screeningResponses: [],
  });
  const ciphertextBytes = new TextEncoder().encode(
    JSON.stringify(
      encryptSyncPayload(
        prepared.masterKeyHex,
        snapshotPayload,
        buildSyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION, 456),
      ),
    ),
  );
  const api = {
    getBlob: jest.fn().mockResolvedValue({
      ok: true,
      blob: {
        schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
        generation: 456,
        checksumSHA256: "aa",
        ciphertextBase64: fromByteArray(ciphertextBytes),
        ciphertextSize: ciphertextBytes.byteLength,
        updatedAt: "2026-03-20T08:12:00.000Z",
      },
    }),
  } as unknown as SyncAPIClient;
  const reminderScheduler = { sync: jest.fn().mockResolvedValue("scheduled") };
  const restore = () =>
    runSyncRestore(storage, secretStore, preferences, () => api, jest.fn(), reminderScheduler);
  return { storage, reminderScheduler, restore };
}

describe("a restore against the stored rollback floor", () => {
  it("asks before restoring under a floor an upload raised after the screen load", async () => {
    const { storage, restore } = await setupRestore();
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValue(selfHosted({ lastRemoteGeneration: 900 }));

    const result = await restore();

    expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("asks under a stored floor when the caller's copy has none", async () => {
    const { storage, restore } = await setupRestore(null);
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValue(selfHosted({ lastRemoteGeneration: 900 }));

    const result = await restore();

    expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("restores nothing over a sync target saved while the confirm was open", async () => {
    const { storage, restore } = await setupRestore();
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValueOnce(selfHosted({ lastRemoteGeneration: 100 }))
      .mockResolvedValue(
        selfHosted({
          endpointInput: "192.168.1.30:8080",
          normalizedEndpoint: "http://192.168.1.30:8080",
          lastRemoteGeneration: null,
        }),
      );

    const result = await restore();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("restores nothing over a sign-in to another account during the confirm", async () => {
    const { storage, restore } = await setupRestore();
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValueOnce(selfHosted({ lastRemoteGeneration: 100, accountId: "acct-a" }))
      .mockResolvedValue(selfHosted({ lastRemoteGeneration: null, accountId: "acct-b" }));

    const result = await restore();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("never lowers a floor an upload stored right before the data was replaced", async () => {
    const { storage, restore } = await setupRestore();
    const write = { generation: 900, checksumSHA256: "ab".repeat(32) };
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValueOnce(selfHosted({ lastRemoteGeneration: 100 }))
      .mockResolvedValueOnce(selfHosted({ lastRemoteGeneration: 100 }))
      .mockResolvedValue(
        selfHosted({ lastRemoteGeneration: 900, pendingBlobWrites: [write] }),
      );

    const result = await restore();

    expect(result.ok).toBe(true);
    expect(lastReplacement(storage)?.syncPreferences).toMatchObject({
      lastRemoteGeneration: 900,
      pendingBlobWrites: [write],
    });
  });

  it("takes nothing from a stored record bound to another server since", async () => {
    const { storage, restore } = await setupRestore();
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValueOnce(selfHosted({ lastRemoteGeneration: 100 }))
      .mockResolvedValueOnce(selfHosted({ lastRemoteGeneration: 100 }))
      .mockResolvedValue(
        selfHosted({ lastRemoteGeneration: 900, normalizedEndpoint: "http://192.168.1.99:8080" }),
      );

    await restore();

    expect(lastReplacement(storage)?.syncPreferences.lastRemoteGeneration).toBe(456);
  });

  it("restores from the start copy when the record cannot be re-read", async () => {
    const { storage, restore } = await setupRestore();
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValueOnce(selfHosted({ lastRemoteGeneration: 300 }))
      .mockRejectedValue(new Error("unreadable"));

    const result = await restore();

    expect(result).toEqual({
      ok: true,
      preferences: expect.objectContaining({ lastRemoteGeneration: 456 }),
      entriesLeftOut: 0,
    });
    expect(lastReplacement(storage)?.syncPreferences.lastRemoteGeneration).toBe(456);
  });

  it("asks when the stored floor is unreadable, whatever the caller's copy holds", async () => {
    const { storage, restore } = await setupRestore();
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValue(selfHosted({ lastRemoteGeneration: Number.NaN }));

    const result = await restore();

    expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
  });

  it("keeps a floor raised while the restore read the backup", async () => {
    const { storage, restore } = await setupRestore();
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValueOnce(selfHosted({ lastRemoteGeneration: 100, accountId: "acct-1" }))
      .mockResolvedValue(selfHosted({ lastRemoteGeneration: 700, accountId: "acct-1" }));

    const result = await restore();

    expect(result).toEqual({
      ok: true,
      preferences: expect.objectContaining({
        lastRemoteGeneration: 700,
        accountId: "acct-1",
        setupStatus: "connected",
      }),
      entriesLeftOut: 0,
    });
    expect(lastReplacement(storage)?.syncPreferences.lastRemoteGeneration).toBe(700);
  });
});

describe("sync flows superseded by a local wipe", () => {
  it("replaces nothing when a wipe lands before the restore's storage step runs", async () => {
    const { storage, reminderScheduler, restore } = await setupRestore();
    jest.mocked(storage.readProfileRecord).mockImplementationOnce(async () => {
      advanceSyncWipeEpoch();
      return createDefaultProfileRecord();
    });

    const result = await restore();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.replaceAllLocalData).toHaveBeenCalledTimes(1);
    expect(lastReplacement(storage)).toBeUndefined();
    expect(reminderScheduler.sync).not.toHaveBeenCalled();
  });

  it("reports no restore when a wipe lands while the data is replaced", async () => {
    const { storage, reminderScheduler, restore } = await setupRestore();
    jest.mocked(storage.replaceAllLocalData).mockImplementationOnce(async () => {
      advanceSyncWipeEpoch();
    });

    const result = await restore();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(reminderScheduler.sync).not.toHaveBeenCalled();
  });

  it("neither repoints the profile nor rebuilds reminders when a wipe lands during the repoint", async () => {
    const { storage, reminderScheduler, restore } = await setupRestore();
    const { storedCycleStartRepointVersion: _version, ...unversionedProfile } =
      await storage.readProfileRecord();
    jest.mocked(storage.replaceAllLocalData).mockImplementationOnce(async () => {
      jest.mocked(storage.readProfileRecord).mockImplementationOnce(async () => {
        advanceSyncWipeEpoch();
        return unversionedProfile;
      });
    });

    const result = await restore();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(reminderScheduler.sync).not.toHaveBeenCalled();
  });

  it("writes no preferences when a wipe lands during the blob upload", async () => {
    const preferences = selfHosted({ lastRemoteGeneration: 100 });
    const storage = storageFor(preferences);
    const secretStore = createSyncSecretStoreMock(preparedSecrets());
    const secrets = await secretStore.readSyncSecrets();
    const api = {
      getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
      getRecoveryKey: jest.fn().mockResolvedValue({ ok: true, recoveryKey: secrets!.wrappedKey }),
      getBlob: jest.fn(),
      putRecoveryKey: jest.fn(),
      putBlob: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return {
          ok: true,
          blob: {
            schemaVersion: 1,
            generation: NOW.getTime(),
            checksumSHA256: "00",
            ciphertextBase64: "",
            ciphertextSize: 0,
            updatedAt: NOW.toISOString(),
          },
        };
      }),
    } as unknown as SyncAPIClient;

    const result = await runSyncUpload(storage, secretStore, preferences, NOW, () => api, jest.fn());

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    expect(storage.appendSyncPendingBlobWrite).toHaveBeenCalledWith(
      expect.objectContaining({ generation: NOW.getTime() }),
    );
  });

  it("keeps the restore mark untouched when a wipe lands during the blob read", async () => {
    const preferences = selfHosted({ lastRemoteGeneration: 100, restoreInProgress: true });
    const storage = storageFor(preferences);
    const api = {
      getBlob: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return { ok: false, errorCode: "blob_not_found" };
      }),
    } as unknown as SyncAPIClient;

    const result = await runSyncRestore(
      storage,
      createSyncSecretStoreMock(preparedSecrets()),
      preferences,
      () => api,
      jest.fn(),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes no secrets or preferences when a wipe lands during a self-hosted sign-in", async () => {
    const preferences = selfHosted({ setupStatus: "local_ready" });
    const storage = storageFor(preferences);
    const secretStore = createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null }));
    const writeSyncSecrets = jest.spyOn(secretStore, "writeSyncSecrets");
    const api = {
      login: jest.fn().mockResolvedValue({
        ok: true,
        auth: { accountID: "acct-1", sessionToken: "session-2" },
      }),
      getCapabilities: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return { ok: true, capabilities: CAPABILITIES };
      }),
      attachDevice: jest.fn().mockResolvedValue({ ok: true }),
    } as unknown as SyncAPIClient;

    const result = await connectSyncAccount(
      storage,
      secretStore,
      preferences,
      { login: "owner", password: "correct horse battery" },
      "login",
      NOW,
      () => api,
      undefined,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(writeSyncSecrets).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("persists no guest session accepted before a wipe", async () => {
    const storage = storageFor(createDefaultSyncPreferencesRecord());
    const secretStore = createSyncSecretStoreMock(null);
    const writeSyncSecrets = jest.spyOn(secretStore, "writeSyncSecrets");
    const acceptedAt = readSyncWipeEpoch();
    advanceSyncWipeEpoch();

    const result = await persistGuestPartnerSession(
      storage,
      secretStore,
      createDefaultSyncPreferencesRecord(),
      { sessionToken: "guest-session", sessionExpiresAt: "2026-04-20T08:00:00.000Z" },
      NOW,
      acceptedAt,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(writeSyncSecrets).not.toHaveBeenCalled();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes no guest preferences when a wipe lands during the read before them", async () => {
    const storage = storageFor(createDefaultSyncPreferencesRecord());
    const read = storage.readSyncPreferencesRecord;
    jest.mocked(read).mockImplementation(async () => {
      advanceSyncWipeEpoch();
      return createDefaultSyncPreferencesRecord();
    });

    const result = await persistGuestPartnerSession(
      storage,
      createSyncSecretStoreMock(null),
      createDefaultSyncPreferencesRecord(),
      { sessionToken: "guest-session", sessionExpiresAt: "2026-04-20T08:00:00.000Z" },
      NOW,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(read).toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

describe("unfinished-restore mark across an account change", () => {
  function finalizeWith(storedAccountId: string | null, signedInAccountId: string | undefined) {
    const preferences = selfHosted({ accountId: storedAccountId, setupStatus: "local_ready" });
    const storage = storageFor(preferences);
    const api = {
      getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
      attachDevice: jest.fn().mockResolvedValue({ ok: true }),
    } as unknown as SyncAPIClient;
    return {
      storage,
      run: () =>
        finalizeSyncSessionAfterTOTP(
          storage,
          createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null })),
          preferences,
          signedInAccountId === undefined
            ? { sessionToken: "session-2" }
            : { sessionToken: "session-2", accountID: signedInAccountId },
          () => api,
          jest.fn(),
          NOW,
          acceptKeyReplacement,
        ),
    };
  }

  it("clears the mark when the sign-in reaches a known, different account", async () => {
    const harness = finalizeWith("acct-a", "acct-b");
    await harness.run();
    expect(harness.storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: "acct-b" }),
      { restoreInProgress: false, pendingBlobWrites: [] },
    );
  });

  it.each([
    ["the same account", "acct-a", "acct-a"],
    ["an unknown signed-in account", "acct-a", undefined],
    ["an unbound key", null, "acct-b"],
  ])("keeps the mark on %s", async (_label, stored, signedIn) => {
    const harness = finalizeWith(stored, signedIn);
    await harness.run();
    const write = harness.storage.writeSyncPreferencesRecord as jest.Mock;
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]?.[1] ?? {}).not.toHaveProperty("restoreInProgress");
  });

  it("decides from the stored account, not the caller's stale copy", async () => {
    const callerCopy = selfHosted({ accountId: "acct-a", setupStatus: "local_ready" });
    const storage = storageFor(selfHosted({ accountId: "acct-b", setupStatus: "local_ready" }));
    const api = {
      getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
      attachDevice: jest.fn().mockResolvedValue({ ok: true }),
    } as unknown as SyncAPIClient;

    await finalizeSyncSessionAfterTOTP(
      storage,
      createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null })),
      callerCopy,
      { sessionToken: "session-2", accountID: "acct-b" },
      () => api,
      jest.fn(),
      NOW,
      acceptKeyReplacement,
    );

    const write = storage.writeSyncPreferencesRecord as jest.Mock;
    expect(write.mock.calls[0]?.[1] ?? {}).not.toHaveProperty("restoreInProgress");
  });
});

describe("guest upgrade binds the key to the upgraded account", () => {
  function upgradeWith(
    storedAccountId: string | null,
    options: {
      callerAccountId?: string | null;
      storedUnreadable?: boolean;
      guard?: { confirmAccountKeyReplacement: () => Promise<boolean> };
    } = {},
  ) {
    const stored: SyncPreferencesRecord = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed",
      setupStatus: "connected",
      accountId: storedAccountId,
      guestSessionExpiresAt: "2026-04-20T08:00:00.000Z",
    };
    const preferences: SyncPreferencesRecord =
      options.callerAccountId === undefined
        ? stored
        : { ...stored, accountId: options.callerAccountId };
    const storage = options.storedUnreadable
      ? createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn().mockRejectedValue(new Error("unreadable")),
        })
      : storageFor(stored);
    const secrets = preparedSecrets({ authSessionToken: null, authSessionBaseURL: null, managedAuthSessionToken: "guest" });
    const secretStore = createSyncSecretStoreMock(secrets);
    const managed = {
      upgradeGuestAccount: jest.fn().mockResolvedValue({
        ok: true,
        result: { accountID: "acct-upgraded", login: "a3f9-0c12-77be-4d01", recoveryCode: "RC" },
      }),
    } as unknown as ManagedCloudAPIClient;
    return {
      storage,
      secretStore,
      secrets,
      managed,
      run: () =>
        upgradeGuestPartnerAccount(
          storage,
          secretStore,
          preferences,
          { password: acceptedPassword("correct horse battery") },
          () => managed,
          NOW,
          options.guard ?? acceptKeyReplacement,
        ),
    };
  }

  it("asks before the request when only the stored record names the key's account", async () => {
    const guard = { confirmAccountKeyReplacement: jest.fn().mockResolvedValue(false) };
    const harness = upgradeWith("acct-previous-owner", { callerAccountId: null, guard });

    const result = await harness.run();

    expect(result).toMatchObject({ ok: false, errorCode: "account_key_replacement_declined" });
    expect(guard.confirmAccountKeyReplacement).toHaveBeenCalledTimes(1);
    expect(harness.managed.upgradeGuestAccount).not.toHaveBeenCalled();
  });

  it("replaces the key the stored record binds, whatever the caller's copy says", async () => {
    const harness = upgradeWith("acct-previous-owner", { callerAccountId: null });

    const result = await harness.run();

    expect(result).toMatchObject({ ok: true, accountKeyReset: true });
    const stored = await harness.secretStore.readSyncSecrets();
    expect(stored?.masterKeyHex).not.toBe(harness.secrets.masterKeyHex);
  });

  it("falls back to the caller's copy when the stored record is unreadable", async () => {
    const guard = { confirmAccountKeyReplacement: jest.fn().mockResolvedValue(false) };
    const harness = upgradeWith(null, {
      callerAccountId: "acct-previous-owner",
      storedUnreadable: true,
      guard,
    });

    const result = await harness.run();

    expect(result).toMatchObject({ ok: false, errorCode: "account_key_replacement_declined" });
    expect(harness.managed.upgradeGuestAccount).not.toHaveBeenCalled();
  });

  it("replaces a key last used with another account and reports the reset", async () => {
    const harness = upgradeWith("acct-previous-owner");

    const result = await harness.run();

    expect(result).toMatchObject({ ok: true, accountKeyReset: true });
    const stored = await harness.secretStore.readSyncSecrets();
    expect(stored?.masterKeyHex).not.toBe(harness.secrets.masterKeyHex);
    expect(stored?.managedAuthSessionToken).toBe("guest");
    expect(stored?.recoveryPhraseUnrevealed).toBe(true);
    expect(result.preferences.accountId).toBe("acct-upgraded");
  });

  it("keeps a key minted at the guest accept and binds it to the upgraded account", async () => {
    const harness = upgradeWith(null);

    const result = await harness.run();

    expect(result.ok).toBe(true);
    expect(result).not.toHaveProperty("accountKeyReset");
    const stored = await harness.secretStore.readSyncSecrets();
    expect(stored?.masterKeyHex).toBe(harness.secrets.masterKeyHex);
    expect(result.preferences.accountId).toBe("acct-upgraded");
  });

  it("writes no secrets or preferences when a wipe lands during the upgrade request", async () => {
    const harness = upgradeWith("acct-previous-owner");
    const writeSecrets = jest.spyOn(harness.secretStore, "writeSyncSecrets");
    const managed = {
      upgradeGuestAccount: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return {
          ok: true,
          result: { accountID: "acct-upgraded", login: "a3f9-0c12-77be-4d01", recoveryCode: "RC" },
        };
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await upgradeGuestPartnerAccount(
      harness.storage,
      harness.secretStore,
      { ...createDefaultSyncPreferencesRecord(), mode: "managed", accountId: "acct-previous-owner" },
      { password: acceptedPassword("correct horse battery") },
      () => managed,
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toMatchObject({ ok: false, errorCode: "unauthorized" });
    expect(writeSecrets).not.toHaveBeenCalled();
    expect(harness.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

describe("sign-in flows superseded by a local wipe", () => {
  const managedPreferences = (): SyncPreferencesRecord => ({
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed",
    setupStatus: "local_ready",
  });

  it("writes nothing when a wipe lands during a managed sign-in", async () => {
    const storage = storageFor(managedPreferences());
    const secretStore = createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null }));
    const writeSyncSecrets = jest.spyOn(secretStore, "writeSyncSecrets");
    const managed = {
      login: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return {
          ok: true,
          auth: { accountID: "acct-1", sessionToken: "managed-1", sessionExpiresAt: "" },
        };
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await connectSyncAccount(
      storage,
      secretStore,
      managedPreferences(),
      { login: "a3f9-0c12-77be-4d01", password: "correct horse battery" },
      "login",
      NOW,
      jest.fn(),
      () => managed,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(writeSyncSecrets).not.toHaveBeenCalled();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("hands back the Account ID and recovery code when a wipe lands during a managed register", async () => {
    const storage = storageFor(managedPreferences());
    const secretStore = createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null }));
    const writeSyncSecrets = jest.spyOn(secretStore, "writeSyncSecrets");
    const managed = {
      register: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return {
          ok: true,
          auth: {
            accountID: "acct-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: "managed-1",
            sessionExpiresAt: "",
            recoveryCode: "recovery-code-1",
          },
        };
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await connectSyncAccount(
      storage,
      secretStore,
      managedPreferences(),
      { login: "", password: "correct horse battery" },
      "register",
      NOW,
      jest.fn(),
      () => managed,
      acceptKeyReplacement,
    );

    expect(result).toEqual({
      ok: false,
      errorCode: "sync_not_prepared",
      recoveryCode: "recovery-code-1",
      accountLogin: "a3f9-0c12-77be-4d01",
    });
    expect(writeSyncSecrets).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("omits an empty Account ID when a wipe lands during a managed register", async () => {
    const storage = storageFor(managedPreferences());
    const secretStore = createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null }));
    const managed = {
      register: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return {
          ok: true,
          auth: {
            accountID: "acct-1",
            login: "",
            sessionToken: "managed-1",
            sessionExpiresAt: "",
            recoveryCode: "recovery-code-1",
          },
        };
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await connectSyncAccount(
      storage,
      secretStore,
      managedPreferences(),
      { login: "", password: "correct horse battery" },
      "register",
      NOW,
      jest.fn(),
      () => managed,
      acceptKeyReplacement,
    );

    expect(result).toEqual({
      ok: false,
      errorCode: "sync_not_prepared",
      recoveryCode: "recovery-code-1",
    });
  });

  it("writes nothing when a wipe lands during the managed TOTP session read", async () => {
    const storage = storageFor(managedPreferences());
    const secretStore = createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null }));
    const writeSyncSecrets = jest.spyOn(secretStore, "writeSyncSecrets");
    const managed = {
      getSession: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return { ok: true, session: { accountID: "acct-1" } };
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      managedPreferences(),
      { sessionToken: "managed-after-totp" },
      jest.fn(),
      () => managed,
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(writeSyncSecrets).not.toHaveBeenCalled();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes nothing when a wipe lands during the self-hosted TOTP device attach", async () => {
    const preferences = selfHosted({ setupStatus: "local_ready" });
    const storage = storageFor(preferences);
    const secretStore = createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null }));
    const writeSyncSecrets = jest.spyOn(secretStore, "writeSyncSecrets");
    const api = {
      getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
      attachDevice: jest.fn().mockImplementation(async () => {
        advanceSyncWipeEpoch();
        return { ok: true };
      }),
      removeDevice: jest.fn().mockRejectedValue(new Error("offline")),
    } as unknown as SyncAPIClient;

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      preferences,
      { sessionToken: "session-2", accountID: "acct-1" },
      () => api,
      jest.fn(),
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(writeSyncSecrets).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    // A failed best-effort release does not change the answer.
    expect(api.removeDevice).toHaveBeenCalledWith("session-2", {
      deviceID: expect.any(String),
    });
  });

  it("falls back to the caller's copy for the restore mark when the stored record is unreadable", async () => {
    const preferences = selfHosted({ accountId: "acct-a", setupStatus: "local_ready" });
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockRejectedValue(new Error("unreadable")),
    });
    const api = {
      getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
      attachDevice: jest.fn().mockResolvedValue({ ok: true }),
    } as unknown as SyncAPIClient;

    await finalizeSyncSessionAfterTOTP(
      storage,
      createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null })),
      preferences,
      { sessionToken: "session-2", accountID: "acct-b" },
      () => api,
      jest.fn(),
      NOW,
      acceptKeyReplacement,
    );

    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: "acct-b" }),
      { restoreInProgress: false, pendingBlobWrites: [] },
    );
  });
});

describe("guest upgrade superseded by a local wipe after the request", () => {
  function guestHarness() {
    const preferences: SyncPreferencesRecord = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed",
      setupStatus: "connected",
      accountId: "acct-previous-owner",
      guestSessionExpiresAt: "2026-04-20T08:00:00.000Z",
    };
    const storage = storageFor(preferences);
    const secretStore = createSyncSecretStoreMock(
      preparedSecrets({ authSessionToken: null, authSessionBaseURL: null, managedAuthSessionToken: "guest" }),
    );
    const managed = {
      upgradeGuestAccount: jest.fn().mockResolvedValue({
        ok: true,
        result: { accountID: "acct-upgraded", login: "a3f9-0c12-77be-4d01", recoveryCode: "RC" },
      }),
    } as unknown as ManagedCloudAPIClient;
    const run = () =>
      upgradeGuestPartnerAccount(
        storage,
        secretStore,
        preferences,
        { password: acceptedPassword("correct horse battery") },
        () => managed,
        NOW,
        acceptKeyReplacement,
      );
    return { storage, secretStore, managed, run };
  }

  it("writes nothing when a wipe lands while the upgraded session is re-read", async () => {
    const harness = guestHarness();
    const read = harness.secretStore.readSyncSecrets.bind(harness.secretStore);
    jest.spyOn(harness.secretStore, "readSyncSecrets").mockImplementation(async () => {
      if ((harness.managed.upgradeGuestAccount as jest.Mock).mock.calls.length > 0) {
        advanceSyncWipeEpoch();
      }
      return read();
    });
    const writeSecrets = jest.spyOn(harness.secretStore, "writeSyncSecrets");

    const result = await harness.run();

    expect(result).toMatchObject({ ok: false, errorCode: "unauthorized" });
    expect(writeSecrets).not.toHaveBeenCalled();
    expect(harness.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("binds the preferences and writes no key when the secrets are gone after the upgrade", async () => {
    const harness = guestHarness();
    const read = harness.secretStore.readSyncSecrets.bind(harness.secretStore);
    jest.spyOn(harness.secretStore, "readSyncSecrets").mockImplementation(async () =>
      (harness.managed.upgradeGuestAccount as jest.Mock).mock.calls.length > 0 ? null : read(),
    );
    const writeSecrets = jest.spyOn(harness.secretStore, "writeSyncSecrets");

    const result = await harness.run();

    expect(result.ok).toBe(true);
    expect(result).not.toHaveProperty("accountKeyReset");
    expect(writeSecrets).not.toHaveBeenCalled();
    expect(result.preferences.accountId).toBe("acct-upgraded");
  });

  it("writes no preferences when a wipe lands while the new key is stored", async () => {
    const harness = guestHarness();
    const write = harness.secretStore.writeSyncSecrets.bind(harness.secretStore);
    jest.spyOn(harness.secretStore, "writeSyncSecrets").mockImplementation(async (record) => {
      await write(record);
      advanceSyncWipeEpoch();
    });

    const result = await harness.run();

    expect(result).toMatchObject({ ok: false, errorCode: "unauthorized" });
    expect(harness.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes no preferences when a wipe lands during the stored-record read before the write", async () => {
    const harness = guestHarness();
    wipeOnSignedInRead(harness.storage, harness.secretStore, {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed",
      accountId: "acct-previous-owner",
    });

    const result = await harness.run();

    expect(result).toMatchObject({ ok: false, errorCode: "unauthorized" });
    expect(harness.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

describe("a wipe during the signed-in preferences write's stored read", () => {
  const managedPreferences = (): SyncPreferencesRecord => ({
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed",
    setupStatus: "local_ready",
  });
  const managedAuth = {
    accountID: "acct-1",
    login: "a3f9-0c12-77be-4d01",
    sessionToken: "managed-1",
    sessionExpiresAt: "",
  };

  function harness(preferences: SyncPreferencesRecord) {
    const storage = storageFor(preferences);
    const secretStore = createSyncSecretStoreMock(preparedSecrets({ authSessionToken: null, authSessionBaseURL: null }));
    wipeOnSignedInRead(storage, secretStore, preferences);
    return { storage, secretStore };
  }

  it("leaves a managed sign-in's preferences unwritten", async () => {
    const { storage, secretStore } = harness(managedPreferences());
    const managed = {
      login: jest.fn().mockResolvedValue({ ok: true, auth: managedAuth }),
    } as unknown as ManagedCloudAPIClient;

    const result = await connectSyncAccount(
      storage,
      secretStore,
      managedPreferences(),
      { login: managedAuth.login, password: "correct horse battery" },
      "login",
      NOW,
      jest.fn(),
      () => managed,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("still hands back a managed register's recovery code", async () => {
    const { storage, secretStore } = harness(managedPreferences());
    const managed = {
      register: jest.fn().mockResolvedValue({
        ok: true,
        auth: { ...managedAuth, recoveryCode: "recovery-code-1" },
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await connectSyncAccount(
      storage,
      secretStore,
      managedPreferences(),
      { login: "", password: "correct horse battery" },
      "register",
      NOW,
      jest.fn(),
      () => managed,
      acceptKeyReplacement,
    );

    expect(result).toEqual({
      ok: false,
      errorCode: "sync_not_prepared",
      recoveryCode: "recovery-code-1",
      accountLogin: managedAuth.login,
    });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("leaves a self-hosted sign-in's preferences unwritten", async () => {
    const preferences = selfHosted({ setupStatus: "local_ready" });
    const { storage, secretStore } = harness(preferences);
    const api = {
      login: jest.fn().mockResolvedValue({
        ok: true,
        auth: { accountID: "acct-1", sessionToken: "session-2" },
      }),
      getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
      attachDevice: jest.fn().mockResolvedValue({ ok: true }),
    } as unknown as SyncAPIClient;

    const result = await connectSyncAccount(
      storage,
      secretStore,
      preferences,
      { login: "owner", password: "correct horse battery" },
      "login",
      NOW,
      () => api,
      undefined,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("leaves a managed TOTP finalize's preferences unwritten", async () => {
    const { storage, secretStore } = harness(managedPreferences());
    const managed = {
      getSession: jest.fn().mockResolvedValue({
        ok: true,
        session: { accountID: "acct-1", entitlement: { syncAllowed: true } },
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      managedPreferences(),
      { sessionToken: "managed-after-totp" },
      jest.fn(),
      () => managed,
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("leaves a self-hosted TOTP finalize's preferences unwritten", async () => {
    const preferences = selfHosted({ setupStatus: "local_ready" });
    const { storage, secretStore } = harness(preferences);
    const api = {
      getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
      attachDevice: jest.fn().mockResolvedValue({ ok: true }),
    } as unknown as SyncAPIClient;

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      preferences,
      { sessionToken: "session-2", accountID: "acct-1" },
      () => api,
      jest.fn(),
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

describe("sync upload superseded by a local wipe before its network writes", () => {
  async function setupUpload(capabilities: SyncCapabilityDocument = CAPABILITIES) {
    const preferences = selfHosted({ lastRemoteGeneration: 100 });
    const storage = storageFor(preferences);
    const secretStore = createSyncSecretStoreMock(preparedSecrets());
    const secrets = await secretStore.readSyncSecrets();
    const api = {
      getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities }),
      getRecoveryKey: jest.fn().mockResolvedValue({ ok: true, recoveryKey: secrets!.wrappedKey }),
      getBlob: jest.fn(),
      putRecoveryKey: jest.fn(),
      rekey: jest.fn(),
      putBlob: jest.fn(),
    };
    const upload = () =>
      runSyncUpload(
        storage,
        secretStore,
        preferences,
        NOW,
        () => api as unknown as SyncAPIClient,
        jest.fn(),
      );
    return { storage, secretStore, api, upload };
  }

  function expectNoNetworkWrite(
    result: Awaited<ReturnType<typeof runSyncUpload>>,
    api: Awaited<ReturnType<typeof setupUpload>>["api"],
    storage: Awaited<ReturnType<typeof setupUpload>>["storage"],
  ) {
    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(api.putBlob).not.toHaveBeenCalled();
    expect(api.rekey).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  }

  it("puts no blob when a wipe lands while the sync context is read", async () => {
    const { storage, secretStore, api, upload } = await setupUpload();
    const readSecrets = secretStore.readSyncSecrets.bind(secretStore);
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementationOnce(async () => {
      advanceSyncWipeEpoch();
      return readSecrets();
    });

    expectNoNetworkWrite(await upload(), api, storage);
    expect(api.putRecoveryKey).not.toHaveBeenCalled();
  });

  it("puts no blob when a restore writes during the snapshot read", async () => {
    const { storage, api, upload } = await setupUpload();
    const listDayLogs = jest.mocked(storage.listDayLogRecordsInRange).getMockImplementation();
    jest.mocked(storage.listDayLogRecordsInRange).mockImplementationOnce(async (from, to) => {
      await runSyncRestoreWrite(async () => undefined);
      return listDayLogs!(from, to);
    });

    expectNoNetworkWrite(await upload(), api, storage);
    expect(api.getCapabilities).not.toHaveBeenCalled();
  });

  it("keeps a higher floor a restore stored while the blob was written", async () => {
    const { storage, api, upload } = await setupUpload();
    api.putBlob.mockImplementation(async (_token: string, input: { generation: number }) => {
      jest
        .mocked(storage.readSyncPreferencesRecord)
        .mockResolvedValue(selfHosted({ lastRemoteGeneration: 9_000_000_000_000 }));
      return {
        ok: true,
        blob: { generation: input.generation, updatedAt: "2026-03-20T08:12:00.000Z" },
      };
    });
    api.putRecoveryKey.mockResolvedValue({ ok: true });

    const result = await upload();

    expect(result).toEqual({
      ok: true,
      preferences: expect.objectContaining({ lastRemoteGeneration: 9_000_000_000_000 }),
    });
  });

  it("puts no blob while a restore is writing", async () => {
    const { storage, api, upload } = await setupUpload();
    let finish!: () => void;
    const running = runSyncRestoreWrite(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );

    expectNoNetworkWrite(await upload(), api, storage);
    expect(storage.listDayLogRecordsInRange).not.toHaveBeenCalled();
    finish();
    await running;
  });

  it("puts no blob when a wipe lands during the snapshot read", async () => {
    const { storage, api, upload } = await setupUpload();
    const listDayLogs = jest.mocked(storage.listDayLogRecordsInRange).getMockImplementation();
    jest.mocked(storage.listDayLogRecordsInRange).mockImplementationOnce(async (from, to) => {
      advanceSyncWipeEpoch();
      return listDayLogs!(from, to);
    });

    expectNoNetworkWrite(await upload(), api, storage);
    expect(api.getCapabilities).not.toHaveBeenCalled();
    expect(api.putRecoveryKey).not.toHaveBeenCalled();
  });

  it("writes neither the key package nor the blob when a wipe lands during the capabilities read", async () => {
    const { storage, api, upload } = await setupUpload();
    api.getCapabilities.mockImplementationOnce(async () => {
      advanceSyncWipeEpoch();
      return { ok: true, capabilities: CAPABILITIES };
    });

    expectNoNetworkWrite(await upload(), api, storage);
    expect(api.getRecoveryKey).not.toHaveBeenCalled();
    expect(api.putRecoveryKey).not.toHaveBeenCalled();
  });

  it("sends no atomic rekey when a wipe lands during the key package read", async () => {
    const { storage, api, upload } = await setupUpload({ ...CAPABILITIES, atomicRekey: true });
    api.getBlob.mockResolvedValue({ ok: false, errorCode: "blob_not_found" });
    api.getRecoveryKey.mockImplementationOnce(async () => {
      advanceSyncWipeEpoch();
      return { ok: false, errorCode: "recovery_package_not_found" };
    });

    expectNoNetworkWrite(await upload(), api, storage);
    expect(api.getRecoveryKey).toHaveBeenCalled();
    expect(api.putRecoveryKey).not.toHaveBeenCalled();
  });

  it("lets the blob follow a key package written before a wipe landed", async () => {
    const { storage, api, upload } = await setupUpload();
    api.getBlob.mockResolvedValue({ ok: false, errorCode: "blob_not_found" });
    api.getRecoveryKey.mockResolvedValue({ ok: false, errorCode: "recovery_package_not_found" });
    api.putRecoveryKey.mockImplementationOnce(async () => {
      advanceSyncWipeEpoch();
      return { ok: true };
    });
    api.putBlob.mockImplementation(async (_token: string, input: { generation: number }) => ({
      ok: true,
      blob: {
        schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
        generation: input.generation,
        checksumSHA256: "00",
        ciphertextBase64: "",
        ciphertextSize: 0,
        updatedAt: NOW.toISOString(),
      },
    }));

    const result = await upload();

    expect(api.putRecoveryKey).toHaveBeenCalledTimes(1);
    expect(api.putBlob).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});
