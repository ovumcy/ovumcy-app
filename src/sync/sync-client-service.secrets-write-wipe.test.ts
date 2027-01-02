import { acceptedPassword } from "../test/accepted-password";
import { createSyncSecretsRecord } from "../security/sync-crypto";
import { clearWipeScopeSecrets } from "../security/wipe-scope-secrets";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { wipeOnSecretsWrite } from "../test/wipe-on-secrets-write";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient } from "./sync-api-client";
import {
  clearLocalSyncSession,
  connectSyncAccount,
  finalizeSyncSessionAfterTOTP,
  persistGuestPartnerSession,
  removeSyncDevice,
  upgradeGuestPartnerAccount,
} from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncCapabilityDocument,
  type SyncPreferencesRecord,
} from "./sync-contract";
import { advanceSyncWipeEpoch, readSyncWipeEpoch } from "./sync-wipe-epoch";

// A wipe whose secret clear finishes before a sign-in's secrets write lands:
// the written session tokens and key must not outlive it.

const NOW = new Date("2026-03-20T08:10:00.000Z");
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

const managedAuth = {
  accountID: "acct-1",
  login: "a3f9-0c12-77be-4d01",
  sessionToken: "managed-1",
  sessionExpiresAt: "",
};

function managedPreferences(overrides: Partial<SyncPreferencesRecord> = {}): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed",
    deviceLabel: "Pixel 7",
    setupStatus: "local_ready",
    ...overrides,
  };
}

function selfHostedPreferences(): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted",
    endpointInput: "192.168.1.20:8080",
    normalizedEndpoint: "http://192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "local_ready",
  };
}

function harness(preferences: SyncPreferencesRecord, secrets: Record<string, unknown> = {}) {
  const record = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z")).record;
  const storage = createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
  });
  const secretStore = createSyncSecretStoreMock({ ...record, authSessionToken: null, ...secrets });
  return { storage, secretStore };
}

function selfHostedClient() {
  return {
    login: jest.fn().mockResolvedValue({
      ok: true,
      auth: { accountID: "acct-1", sessionToken: "session-2" },
    }),
    getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
    attachDevice: jest.fn().mockResolvedValue({ ok: true }),
  } as unknown as SyncAPIClient;
}

describe("a wipe landing during a sign-in's secrets write", () => {
  it("clears a managed sign-in's secrets and writes no preferences", async () => {
    const { storage, secretStore } = harness(managedPreferences());
    wipeOnSecretsWrite(secretStore);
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
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes no secrets when the wipe lands during the billing-cache purge before them", async () => {
    const { storage, secretStore } = harness(managedPreferences());
    const writeSyncSecrets = jest.spyOn(secretStore, "writeSyncSecrets");
    jest.mocked(storage.writeManagedBillingCacheRecord).mockImplementation(async () => {
      advanceSyncWipeEpoch();
    });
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
    expect(writeSyncSecrets).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("still hands back a managed register's recovery code with the secrets cleared", async () => {
    const { storage, secretStore } = harness(managedPreferences());
    wipeOnSecretsWrite(secretStore);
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
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
  });

  it("clears a self-hosted sign-in's secrets and writes no preferences", async () => {
    const { storage, secretStore } = harness(selfHostedPreferences());
    wipeOnSecretsWrite(secretStore);

    const result = await connectSyncAccount(
      storage,
      secretStore,
      selfHostedPreferences(),
      { login: "owner", password: "correct horse battery" },
      "login",
      NOW,
      () => selfHostedClient(),
      undefined,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("clears a managed TOTP finalize's secrets", async () => {
    const { storage, secretStore } = harness(managedPreferences());
    wipeOnSecretsWrite(secretStore);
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
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("clears a self-hosted TOTP finalize's secrets", async () => {
    const { storage, secretStore } = harness(selfHostedPreferences());
    wipeOnSecretsWrite(secretStore);

    const result = await finalizeSyncSessionAfterTOTP(
      storage,
      secretStore,
      selfHostedPreferences(),
      { sessionToken: "session-2", accountID: "acct-1" },
      () => selfHostedClient(),
      jest.fn(),
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("clears an accepted guest session's secrets", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(null);
    wipeOnSecretsWrite(secretStore);

    const result = await persistGuestPartnerSession(
      storage,
      secretStore,
      createDefaultSyncPreferencesRecord(),
      { sessionToken: "guest-session", sessionExpiresAt: "2026-04-20T08:00:00.000Z" },
      NOW,
      readSyncWipeEpoch(),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("clears the key a guest upgrade stored for the upgraded account", async () => {
    const preferences = managedPreferences({
      setupStatus: "connected",
      accountId: "acct-previous-owner",
      guestSessionExpiresAt: "2026-04-20T08:00:00.000Z",
    });
    const { storage, secretStore } = harness(preferences, { managedAuthSessionToken: "guest" });
    wipeOnSecretsWrite(secretStore);
    const managed = {
      upgradeGuestAccount: jest.fn().mockResolvedValue({
        ok: true,
        result: { accountID: "acct-upgraded", login: managedAuth.login, recoveryCode: "RC" },
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await upgradeGuestPartnerAccount(
      storage,
      secretStore,
      preferences,
      { password: acceptedPassword("correct horse battery") },
      () => managed,
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toMatchObject({ ok: false, errorCode: "unauthorized" });
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

describe("a wipe landing while a managed sync session is stored", () => {
  it("clears the secrets and runs nothing under the minted session", async () => {
    const preferences = managedPreferences({ setupStatus: "connected" });
    const { storage, secretStore } = harness(preferences, { managedAuthSessionToken: "managed-1" });
    wipeOnSecretsWrite(secretStore);
    const managedClientFactory = jest.fn().mockReturnValue({
      getSession: jest.fn().mockResolvedValue({
        ok: true,
        session: { entitlement: { syncAllowed: true } },
      }),
      createSyncSession: jest.fn().mockResolvedValue({
        ok: true,
        auth: { sessionToken: "bridged-session-1" },
      }),
    } as unknown as ManagedCloudAPIClient);
    const removeDevice = jest.fn().mockResolvedValue({ ok: true });

    const result = await removeSyncDevice(
      storage,
      secretStore,
      preferences,
      "device-2",
      undefined,
      jest.fn().mockReturnValue({ removeDevice } as unknown as SyncAPIClient),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    expect(removeDevice).not.toHaveBeenCalled();
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
  });
});

describe("a wipe landing while a local session clear rewrites the secrets", () => {
  it("leaves no secrets and writes no preferences into the wiped store", async () => {
    const preferences = managedPreferences({ setupStatus: "connected" });
    const { storage, secretStore } = harness(preferences, { managedAuthSessionToken: "managed-1" });
    wipeOnSecretsWrite(secretStore);

    const result = await clearLocalSyncSession(storage, secretStore, preferences, {
      clearEntitlementToken: jest.fn().mockResolvedValue(undefined),
    });

    expect(result).toEqual(createDefaultSyncPreferencesRecord());
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });
});

describe("a local session clear that read the secrets while a wipe ran", () => {
  it("writes nothing between the wipe's secret clear and its end", async () => {
    const preferences = managedPreferences({ setupStatus: "connected" });
    const { storage, secretStore } = harness(preferences, { managedAuthSessionToken: "managed-1" });
    const preWipe = await secretStore.readSyncSecrets();
    let atGate!: () => void;
    const reachedGate = new Promise<void>((resolve) => {
      atGate = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const wipe = clearWipeScopeSecrets(secretStore, {
      certPinStore: { clearAll: jest.fn().mockResolvedValue(undefined) },
      deviceKeyStore: { clearDeviceKeys: jest.fn().mockResolvedValue(undefined) },
      entitlementTokenStore: { clearEntitlementToken: jest.fn().mockResolvedValue(undefined) },
      partnerShareSecretStore: {
        clearPartnerShareSecrets: jest.fn().mockImplementation(() => {
          atGate();
          return gate;
        }),
      },
    });
    await reachedGate;
    // The session clear's read started before the wipe's sync-secret clear.
    jest.spyOn(secretStore, "readSyncSecrets").mockResolvedValueOnce(preWipe);

    const result = await clearLocalSyncSession(storage, secretStore, preferences, {
      clearEntitlementToken: jest.fn().mockResolvedValue(undefined),
    });
    release();
    await wipe;

    expect(result).toEqual(createDefaultSyncPreferencesRecord());
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});
