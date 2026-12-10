import {
  readManagedPartnerInviteToken,
  stashManagedPartnerInviteToken,
} from "../security/managed-partner-invite-token-buffer";
import { createSyncSecretsRecord } from "../security/sync-crypto";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  endManagedSessionRefresh,
  readManagedEstablishCount,
  writeNewManagedSession,
  writeNewSelfHostedSession,
} from "./managed-session-refresh-service";
import { clearLocalSyncSessionSince } from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

const NOW = new Date("2026-03-20T08:10:00.000Z");

const connected: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "managed",
  deviceLabel: "Pixel 7",
  setupStatus: "connected",
};

function managedSecrets(token: string | null): SyncSecretsRecord {
  return {
    ...createSyncSecretsRecord("Pixel 7", NOW).record,
    authSessionToken: token ? "sync-1" : null,
    managedAuthSessionToken: token,
  };
}

function storageHolding(preferences: SyncPreferencesRecord) {
  const storage = createLocalAppStorageMock();
  jest.mocked(storage.readSyncPreferencesRecord).mockResolvedValue(preferences);
  return storage;
}

function entitlementStore() {
  return { clearEntitlementToken: jest.fn(async () => undefined) };
}

async function establish(store: SyncSecretStore, token: string) {
  const current = await store.readSyncSecrets();
  await writeNewManagedSession(
    store,
    { ...current!, authSessionToken: null, managedAuthSessionToken: token },
    readSyncWipeEpoch(),
  );
}

describe("clearLocalSyncSessionSince", () => {
  it("ends the session the caller acted on", async () => {
    const storage = storageHolding(connected);
    const store = createSyncSecretStoreMock(managedSecrets("access-1"));

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      readManagedEstablishCount(),
      entitlementStore(),
    );

    expect(result.cleared).toBe(true);
    expect(result.preferences.setupStatus).toBe("local_ready");
    expect((await store.readSyncSecrets())?.managedAuthSessionToken).toBeNull();
  });

  it("finishes the sign-out after an expiry already cleared the caller's session", async () => {
    const storage = storageHolding(connected);
    const store = createSyncSecretStoreMock(managedSecrets("access-1"));
    const sessionEpoch = readManagedEstablishCount();
    endManagedSessionRefresh();
    await store.writeSyncSecrets(managedSecrets(null));

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      sessionEpoch,
      entitlementStore(),
    );

    expect(result.cleared).toBe(true);
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      expect.objectContaining({ setupStatus: "local_ready" }),
    );
  });

  it("finishes the sign-out while an expiry clear of the caller's session is still writing", async () => {
    const storage = storageHolding(connected);
    const store = createSyncSecretStoreMock(managedSecrets("access-1"));
    const since = readManagedEstablishCount();
    endManagedSessionRefresh();

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      since,
      entitlementStore(),
    );

    expect(result.cleared).toBe(true);
    expect((await store.readSyncSecrets())?.managedAuthSessionToken).toBeNull();
  });

  it("leaves a session established after the caller's call signed in", async () => {
    const storage = storageHolding(connected);
    const store = createSyncSecretStoreMock(managedSecrets("access-1"));
    const sessionEpoch = readManagedEstablishCount();
    await establish(store, "access-new");
    const tokens = entitlementStore();

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      sessionEpoch,
      tokens,
    );

    expect(result).toEqual({ preferences: connected, cleared: false });
    expect((await store.readSyncSecrets())?.managedAuthSessionToken).toBe("access-new");
    expect(tokens.clearEntitlementToken).not.toHaveBeenCalled();
  });

  it("spares a session whose establish write has not landed yet", async () => {
    const storage = storageHolding(connected);
    const store = createSyncSecretStoreMock(managedSecrets(null));
    const since = readManagedEstablishCount();
    const landing = writeNewManagedSession(
      store,
      managedSecrets("access-new"),
      readSyncWipeEpoch(),
    );

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      since,
      entitlementStore(),
    );
    await landing;

    expect(result.cleared).toBe(false);
    expect((await store.readSyncSecrets())?.managedAuthSessionToken).toBe("access-new");
  });

  it("writes nothing over a session established while the clear read the secrets", async () => {
    const storage = storageHolding(connected);
    const backing = createSyncSecretStoreMock(managedSecrets("access-1"));
    let reads = 0;
    const store: SyncSecretStore = {
      ...backing,
      readSyncSecrets: jest.fn(async () => {
        reads += 1;
        // The establish lands during the clear's own read.
        if (reads === 1) {
          await establish(backing, "access-new");
        }
        return backing.readSyncSecrets();
      }),
    };

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      readManagedEstablishCount(),
      entitlementStore(),
    );

    expect(result.cleared).toBe(false);
    expect((await backing.readSyncSecrets())?.managedAuthSessionToken).toBe("access-new");
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("drops no token, invite or rotation of a session established while the clear read the secrets", async () => {
    const storage = storageHolding(connected);
    const backing = createSyncSecretStoreMock(managedSecrets("access-1"));
    const tokens = entitlementStore();
    stashManagedPartnerInviteToken("invite-1");
    const store: SyncSecretStore = {
      ...backing,
      readSyncSecrets: jest.fn(async () => {
        await establish(backing, "access-new");
        return backing.readSyncSecrets();
      }),
    };

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      readManagedEstablishCount(),
      tokens,
    );

    expect(result.cleared).toBe(false);
    expect(tokens.clearEntitlementToken).not.toHaveBeenCalled();
    expect(readManagedPartnerInviteToken()).toBe("invite-1");
  });

  it("writes nothing over a session established while the clear dropped the entitlement token", async () => {
    const storage = storageHolding(connected);
    const store = createSyncSecretStoreMock(managedSecrets("access-1"));
    const tokens = {
      clearEntitlementToken: jest.fn(async () => {
        await establish(store, "access-new");
      }),
    };

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      readManagedEstablishCount(),
      tokens,
    );

    expect(result.cleared).toBe(false);
    expect((await store.readSyncSecrets())?.managedAuthSessionToken).toBe("access-new");
  });

  it("clears the invite buffer with the session it ends", async () => {
    stashManagedPartnerInviteToken("invite-1");

    const result = await clearLocalSyncSessionSince(
      storageHolding(connected),
      createSyncSecretStoreMock(managedSecrets("access-1")),
      connected,
      readManagedEstablishCount(),
      entitlementStore(),
    );

    expect(result.cleared).toBe(true);
    expect(readManagedPartnerInviteToken()).toBe("");
  });

  it("spares a self-hosted session established after the caller's call", async () => {
    const selfHosted: SyncPreferencesRecord = { ...connected, mode: "self_hosted" };
    const storage = storageHolding(selfHosted);
    const store = createSyncSecretStoreMock({
      ...managedSecrets(null),
      authSessionToken: "sync-old",
    });
    const sinceEstablish = readManagedEstablishCount();
    const current = await store.readSyncSecrets();
    await writeNewSelfHostedSession(
      store,
      { ...current!, authSessionToken: "sync-new" },
      readSyncWipeEpoch(),
    );

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      selfHosted,
      sinceEstablish,
      entitlementStore(),
    );

    expect(result.cleared).toBe(false);
    expect((await store.readSyncSecrets())?.authSessionToken).toBe("sync-new");
  });

  it("writes no preferences over a session established while the clear wrote the secrets", async () => {
    const storage = storageHolding(connected);
    const backing = createSyncSecretStoreMock(managedSecrets("access-1"));
    let writes = 0;
    const store: SyncSecretStore = {
      ...backing,
      writeSyncSecrets: jest.fn(async (record: SyncSecretsRecord) => {
        await backing.writeSyncSecrets(record);
        writes += 1;
        // The establish lands right after the clear's own write.
        if (writes === 1) {
          await establish(backing, "access-new");
        }
      }),
    };

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      readManagedEstablishCount(),
      entitlementStore(),
    );

    expect(result).toEqual({ preferences: connected, cleared: false });
    expect((await backing.readSyncSecrets())?.managedAuthSessionToken).toBe("access-new");
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("returns the caller's preferences when the stored ones cannot be read under a newer session", async () => {
    const storage = createLocalAppStorageMock();
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockRejectedValue(new Error("storage unavailable"));
    const store = createSyncSecretStoreMock(managedSecrets("access-1"));
    const sessionEpoch = readManagedEstablishCount();
    await establish(store, "access-new");

    const result = await clearLocalSyncSessionSince(
      storage,
      store,
      connected,
      sessionEpoch,
      entitlementStore(),
    );

    expect(result).toEqual({ preferences: connected, cleared: false });
  });
});
