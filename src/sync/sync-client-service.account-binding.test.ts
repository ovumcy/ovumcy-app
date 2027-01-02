import { acceptedPassword } from "../test/accepted-password";
import {
  createSyncSecretsRecord,
  unwrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  clearAccountChangeRecoveryPhrase,
  loadAccountChangeRecoveryPhraseState,
  readPendingAccountChangeRecoveryPhrase,
} from "./account-change-recovery-phrase";
import { countConfirmedPhraseDrops } from "./confirmed-phrase-keys";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient } from "./sync-api-client";
import { advanceSyncWipeEpoch } from "./sync-wipe-epoch";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import {
  bindSyncPreferencesToAccount,
  connectSyncAccount,
  disconnectSyncAccount,
  finalizeSyncSessionAfterTOTP,
  listSyncDevices,
  persistGuestPartnerSession,
  runSyncRestore,
  runSyncUpload,
  upgradeGuestPartnerAccount,
} from "./sync-client-service";

const NOW = new Date("2026-03-20T08:05:00.000Z");

// The account-change confirm and device check, answered yes.
const acceptKeyReplacement = { confirmAccountKeyReplacement: async () => true };
const CREDENTIALS = { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" };

// A device that uploaded under account A and then disconnected: the floor and
// the account it was raised under both survive the disconnect.
function floorFrom(accountId: string | null, mode: SyncPreferencesRecord["mode"]) {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "self_hosted" ? "192.168.1.20:8080" : "",
    deviceLabel: "Pixel 7",
    setupStatus: "local_ready" as const,
    lastRemoteGeneration: 1_700_000_000_000,
    lastSyncedAt: "2026-03-19T08:00:00.000Z",
    accountId,
  };
}

function entitlement() {
  return {
    syncAllowed: true,
    source: "manual",
    updatedAt: NOW.toISOString(),
    effectiveAt: NOW.toISOString(),
    explanation: "beta access",
  };
}

function managedClient(accountID: string): ManagedCloudAPIClient {
  return {
    login: jest.fn().mockResolvedValue({
      ok: true,
      auth: {
        accountID,
        login: "a3f9-0c12-77be-4d01",
        sessionToken: "managed-session",
        sessionExpiresAt: "2026-03-20T20:00:00.000Z",
        entitlement: entitlement(),
      },
    }),
    getSession: jest.fn().mockResolvedValue({
      ok: true,
      session: {
        accountID,
        login: "a3f9-0c12-77be-4d01",
        sessionExpiresAt: "2026-03-20T20:00:00.000Z",
        entitlement: entitlement(),
        twoFactorEnabled: true,
      },
    }),
  } as unknown as ManagedCloudAPIClient;
}

function communityClient(accountID: string): SyncAPIClient {
  return {
    login: jest.fn().mockResolvedValue({
      ok: true,
      auth: { accountID, sessionToken: "community-session", sessionExpiresAt: "" },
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
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: NOW.toISOString(),
        lastSeenAt: NOW.toISOString(),
      },
    }),
  } as unknown as SyncAPIClient;
}

function preparedSecretStore() {
  return createSyncSecretStoreMock(createSyncSecretsRecord("Pixel 7", NOW).record);
}

describe("bindSyncPreferencesToAccount", () => {
  it("keeps the floor for a sign-in to the account it was raised under", () => {
    const preferences = floorFrom("account-a", "managed");

    expect(bindSyncPreferencesToAccount(preferences, "account-a")).toBe(preferences);
  });

  it.each([
    ["another account", "account-a", "account-b", "account-b"],
    ["an unbound record", null, "account-b", "account-b"],
    ["an unknown account id", "account-a", null, null],
    ["an empty account id", "account-a", "", null],
  ])("starts the floor over for %s", (_label, stored, signedIn, bound) => {
    expect(bindSyncPreferencesToAccount(floorFrom(stored, "managed"), signedIn)).toEqual({
      ...floorFrom(stored, "managed"),
      accountId: bound,
      lastRemoteGeneration: null,
      lastSyncedAt: null,
    });
  });
});

describe("sign-in binds the rollback floor to the account", () => {
  it.each(["managed", "self_hosted"] as const)(
    "%s login to another account resets the floor, so the first upload probes again",
    async (mode) => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(floorFrom("account-a", mode)),
      });
      const result = await connectSyncAccount(
        storage,
        preparedSecretStore(),
        floorFrom("account-a", mode),
        CREDENTIALS,
        "login",
        NOW,
        jest.fn().mockReturnValue(communityClient("account-b")),
        jest.fn().mockReturnValue(managedClient("account-b")),
        acceptKeyReplacement,
      );

      expect(result.ok && "preferences" in result && result.preferences).toMatchObject({
        setupStatus: "connected",
        accountId: "account-b",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      });
      expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: "account-b", lastRemoteGeneration: null }),
        { restoreInProgress: false, pendingBlobWrites: [] },
      );
    },
  );

  it.each(["managed", "self_hosted"] as const)(
    "%s login to the same account keeps the floor and its pending-write marks",
    async (mode) => {
      const storage = createLocalAppStorageMock();
      const result = await connectSyncAccount(
        storage,
        preparedSecretStore(),
        floorFrom("account-a", mode),
        CREDENTIALS,
        "login",
        NOW,
        jest.fn().mockReturnValue(communityClient("account-a")),
        jest.fn().mockReturnValue(managedClient("account-a")),
        acceptKeyReplacement,
      );

      expect(result.ok && "preferences" in result && result.preferences).toMatchObject({
        accountId: "account-a",
        lastRemoteGeneration: 1_700_000_000_000,
        lastSyncedAt: "2026-03-19T08:00:00.000Z",
      });
      const writes = jest.mocked(storage.writeSyncPreferencesRecord).mock.calls;
      expect(writes.length).toBeGreaterThan(0);
      for (const [, options] of writes) {
        expect(options ?? {}).not.toHaveProperty("pendingBlobWrites");
      }
    },
  );

  it("binds a managed TOTP finalize to the account the session read names", async () => {
    const result = await finalizeSyncSessionAfterTOTP(
      createLocalAppStorageMock(),
      preparedSecretStore(),
      floorFrom("account-a", "managed"),
      { sessionToken: "managed-after-totp" },
      jest.fn(),
      jest.fn().mockReturnValue(managedClient("account-b")),
      undefined,
      acceptKeyReplacement,
    );

    expect(result.ok && result.preferences).toMatchObject({
      accountId: "account-b",
      lastRemoteGeneration: null,
    });
  });

  it("binds a self-hosted TOTP finalize to the challenge's account, and resets the floor without one", async () => {
    const sameAccount = await finalizeSyncSessionAfterTOTP(
      createLocalAppStorageMock(),
      preparedSecretStore(),
      floorFrom("account-a", "self_hosted"),
      { sessionToken: "community-after-totp", accountID: "account-a" },
      jest.fn().mockReturnValue(communityClient("account-a")),
      undefined,
      undefined,
      acceptKeyReplacement,
    );
    const noAccount = await finalizeSyncSessionAfterTOTP(
      createLocalAppStorageMock(),
      preparedSecretStore(),
      floorFrom("account-a", "self_hosted"),
      { sessionToken: "community-after-totp" },
      jest.fn().mockReturnValue(communityClient("account-a")),
      undefined,
      undefined,
      acceptKeyReplacement,
    );

    expect(sameAccount.ok && sameAccount.preferences).toMatchObject({
      accountId: "account-a",
      lastRemoteGeneration: 1_700_000_000_000,
    });
    expect(noAccount.ok && noAccount.preferences).toMatchObject({
      accountId: null,
      lastRemoteGeneration: null,
    });
  });

  it("never carries the previous account's floor into a guest session, and keeps the kept key's account", async () => {
    const result = await persistGuestPartnerSession(
      createLocalAppStorageMock(),
      preparedSecretStore(),
      { ...floorFrom("account-a", "managed"), setupStatus: "connected" },
      { sessionToken: "guest-session", sessionExpiresAt: "2026-04-20T08:00:00.000Z" },
      NOW,
    );

    expect(result.ok && result.preferences).toMatchObject({
      accountId: "account-a",
      lastRemoteGeneration: null,
      lastSyncedAt: null,
    });
  });

  it("binds a key a guest accept mints to no account", async () => {
    const result = await persistGuestPartnerSession(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(),
      floorFrom("account-a", "managed"),
      { sessionToken: "guest-session", sessionExpiresAt: "2026-04-20T08:00:00.000Z" },
      NOW,
    );

    expect(result.ok && result.preferences.accountId).toBeNull();
  });

  it("keeps the account a disconnect leaves, so the next sign-in is compared against it", async () => {
    const connected = {
      ...floorFrom("account-a", "self_hosted"),
      setupStatus: "connected" as const,
    };
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(connected),
    });
    const secretStore = createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Pixel 7", NOW).record,
      authSessionToken: "community-session",
    });

    const result = await disconnectSyncAccount(
      storage,
      secretStore,
      connected,
      jest.fn().mockReturnValue({
        ...communityClient("account-a"),
        logout: jest.fn().mockResolvedValue({ ok: true }),
      }),
    );

    expect(result.preferences).toMatchObject({
      accountId: "account-a",
      lastRemoteGeneration: 1_700_000_000_000,
    });
  });
});

describe("a sign-in to another account replaces the sync key", () => {
  afterEach(() => {
    clearAccountChangeRecoveryPhrase();
  });

  function storeFor(record: SyncSecretsRecord) {
    return createSyncSecretStoreMock(record);
  }

  async function expectReplacedKey(
    secretStore: ReturnType<typeof createSyncSecretStoreMock>,
    previous: SyncSecretsRecord,
  ) {
    const stored = await secretStore.readSyncSecrets();
    expect(stored).not.toBeNull();
    if (!stored) {
      return;
    }
    expect(stored.masterKeyHex).not.toBe(previous.masterKeyHex);
    expect(stored.device.deviceID).not.toBe(previous.device.deviceID);
    expect(stored.device.deviceLabel).toBe(previous.device.deviceLabel);
    expect(stored.recoveryPhraseUnrevealed).toBe(true);
    const phrase = await readPendingAccountChangeRecoveryPhrase(secretStore);
    expect(phrase).not.toBeNull();
    expect(unwrapMasterKeyWithRecoveryPhrase(phrase ?? "", stored.wrappedKey)).toBe(
      stored.masterKeyHex,
    );
    return { stored, phrase: phrase ?? "" };
  }

  it.each(["managed", "self_hosted"] as const)(
    "%s login replaces the key, phrase and device identity, and the result never carries the phrase",
    async (mode) => {
      const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
      const secretStore = storeFor(previous);
      const community = communityClient("account-b");
      const dropsBefore = countConfirmedPhraseDrops();

      const result = await connectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        floorFrom("account-a", mode),
        CREDENTIALS,
        "login",
        NOW,
        jest.fn().mockReturnValue(community),
        jest.fn().mockReturnValue(managedClient("account-b")),
        acceptKeyReplacement,
      );

      expect(result).toMatchObject({ ok: true, accountKeyReset: true });
      expect(countConfirmedPhraseDrops()).toBe(dropsBefore + 1);
      const replaced = await expectReplacedKey(secretStore, previous);
      expect(JSON.stringify(result)).not.toContain(replaced?.phrase);
      if (mode === "self_hosted") {
        expect(community.attachDevice).toHaveBeenCalledWith("community-session", {
          deviceID: replaced?.stored.device.deviceID,
          deviceLabel: "Pixel 7",
        });
      }
    },
  );

  it("sends a self-hosted register to another account the new key's package", async () => {
    const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
    const secretStore = storeFor(previous);
    const community = {
      ...communityClient("account-b"),
      register: jest.fn().mockResolvedValue({
        ok: true,
        auth: { accountID: "account-b", sessionToken: "community-session", sessionExpiresAt: "" },
      }),
      putRecoveryKey: jest.fn().mockResolvedValue({ ok: true }),
    } as unknown as SyncAPIClient;

    await connectSyncAccount(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom("account-a", "self_hosted"),
      CREDENTIALS,
      "register",
      NOW,
      jest.fn().mockReturnValue(community),
      undefined,
      acceptKeyReplacement,
    );

    const stored = await secretStore.readSyncSecrets();
    expect(community.putRecoveryKey).toHaveBeenCalledWith(
      "community-session",
      stored?.wrappedKey,
      { currentPassword: CREDENTIALS.password },
    );
    expect(stored?.wrappedKey).not.toEqual(previous.wrappedKey);
  });

  it.each([
    ["the same account", "account-a", "account-a"],
    ["an unbound key", null, "account-b"],
    ["an empty stored account", "", "account-b"],
  ])("keeps the key for a sign-in from %s", async (_label, stored, signedIn) => {
    const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
    const secretStore = storeFor(previous);

    const result = await connectSyncAccount(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom(stored, "managed"),
      CREDENTIALS,
      "login",
      NOW,
      jest.fn(),
      jest.fn().mockReturnValue(managedClient(signedIn)),
      acceptKeyReplacement,
    );

    expect(result).not.toHaveProperty("accountKeyReset");
    const after = await secretStore.readSyncSecrets();
    expect(after?.masterKeyHex).toBe(previous.masterKeyHex);
    expect(after?.recoveryPhraseUnrevealed).toBeUndefined();
    await expect(loadAccountChangeRecoveryPhraseState(secretStore)).resolves.toBe("none");
  });

  it("keeps the old key and holds no phrase when the connect fails after the sign-in", async () => {
    const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
    const secretStore = storeFor(previous);
    const community = {
      ...communityClient("account-b"),
      attachDevice: jest.fn().mockResolvedValue({ ok: false, errorCode: "network_failed" }),
    } as unknown as SyncAPIClient;

    const result = await connectSyncAccount(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom("account-a", "self_hosted"),
      CREDENTIALS,
      "login",
      NOW,
      jest.fn().mockReturnValue(community),
      undefined,
      acceptKeyReplacement,
    );

    expect(result.ok).toBe(false);
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(previous);
    await expect(loadAccountChangeRecoveryPhraseState(secretStore)).resolves.toBe("none");
  });

  it("replaces the key on a managed TOTP finalize to another account", async () => {
    const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
    const secretStore = storeFor(previous);

    const result = await finalizeSyncSessionAfterTOTP(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom("account-a", "managed"),
      { sessionToken: "managed-after-totp" },
      jest.fn(),
      jest.fn().mockReturnValue(managedClient("account-b")),
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toMatchObject({ ok: true, accountKeyReset: true });
    await expectReplacedKey(secretStore, previous);
    await expect(secretStore.readSyncSecrets()).resolves.toMatchObject({
      managedAuthSessionToken: "managed-after-totp",
    });
  });

  it("replaces the key on a self-hosted TOTP finalize to another account, before the device attach", async () => {
    const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
    const secretStore = storeFor(previous);
    const community = communityClient("account-b");

    const result = await finalizeSyncSessionAfterTOTP(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom("account-a", "self_hosted"),
      { sessionToken: "community-after-totp", accountID: "account-b" },
      jest.fn().mockReturnValue(community),
      jest.fn(),
      NOW,
      acceptKeyReplacement,
    );

    expect(result).toMatchObject({ ok: true, accountKeyReset: true });
    const replaced = await expectReplacedKey(secretStore, previous);
    expect(community.attachDevice).toHaveBeenCalledWith("community-after-totp", {
      deviceID: replaced?.stored.device.deviceID,
      deviceLabel: "Pixel 7",
    });
  });

  it("never replaces the key on a guest accept", async () => {
    const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
    const secretStore = storeFor(previous);

    await persistGuestPartnerSession(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom("account-a", "managed"),
      { sessionToken: "guest-session", sessionExpiresAt: "2026-04-20T08:00:00.000Z" },
      NOW,
    );

    const after = await secretStore.readSyncSecrets();
    expect(after?.masterKeyHex).toBe(previous.masterKeyHex);
    expect(after?.recoveryPhraseUnrevealed).toBeUndefined();
  });
});

describe("a key replacement waits for the account-change confirm", () => {
  function declining() {
    return { confirmAccountKeyReplacement: jest.fn().mockResolvedValue(false) };
  }

  it.each([
    ["managed", "declined", declining()],
    ["self_hosted", "declined", declining()],
    ["managed", "unguarded", undefined],
    ["self_hosted", "unguarded", undefined],
  ] as const)(
    "a %s login to another account, %s, stores nothing and attaches no device",
    async (mode, _label, guard) => {
      const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
      const secretStore = createSyncSecretStoreMock(previous);
      jest.spyOn(secretStore, "writeSyncSecrets");
      const storage = createLocalAppStorageMock();
      const community = communityClient("account-b");

      const result = await connectSyncAccount(
        storage,
        secretStore,
        floorFrom("account-a", mode),
        CREDENTIALS,
        "login",
        NOW,
        jest.fn().mockReturnValue(community),
        jest.fn().mockReturnValue(managedClient("account-b")),
        guard,
      );

      expect(result).toEqual({ ok: false, errorCode: "account_key_replacement_declined" });
      if (guard) {
        expect(guard.confirmAccountKeyReplacement).toHaveBeenCalledTimes(1);
      }
      expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
      expect(await secretStore.readSyncSecrets()).toEqual(previous);
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
      expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
      expect(community.attachDevice).not.toHaveBeenCalled();
      expect(await readPendingAccountChangeRecoveryPhrase(secretStore)).toBeNull();
    },
  );

  it.each(["managed", "self_hosted"] as const)(
    "a %s login to the same account asks nothing",
    async (mode) => {
      const guard = declining();
      const result = await connectSyncAccount(
        createLocalAppStorageMock(),
        preparedSecretStore(),
        floorFrom("account-a", mode),
        CREDENTIALS,
        "login",
        NOW,
        jest.fn().mockReturnValue(communityClient("account-a")),
        jest.fn().mockReturnValue(managedClient("account-a")),
        guard,
      );

      expect(result.ok).toBe(true);
      expect(guard.confirmAccountKeyReplacement).not.toHaveBeenCalled();
    },
  );

  it.each(["managed", "self_hosted"] as const)(
    "a declined %s register on a bound key never reaches the server",
    async (mode) => {
      const guard = declining();
      const community = { register: jest.fn() } as unknown as SyncAPIClient;
      const managed = { register: jest.fn() } as unknown as ManagedCloudAPIClient;
      const secretStore = preparedSecretStore();
      jest.spyOn(secretStore, "writeSyncSecrets");

      const result = await connectSyncAccount(
        createLocalAppStorageMock(),
        secretStore,
        floorFrom("account-a", mode),
        CREDENTIALS,
        "register",
        NOW,
        jest.fn().mockReturnValue(community),
        jest.fn().mockReturnValue(managed),
        guard,
      );

      expect(result).toEqual({ ok: false, errorCode: "account_key_replacement_declined" });
      expect(community.register).not.toHaveBeenCalled();
      expect(managed.register).not.toHaveBeenCalled();
      expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
    },
  );

  it("asks once for a confirmed register on a bound key", async () => {
    const guard = { confirmAccountKeyReplacement: jest.fn().mockResolvedValue(true) };
    const managed = {
      register: jest.fn().mockResolvedValue({
        ok: true,
        auth: {
          accountID: "account-b",
          login: "b111-2222-3333-4444",
          sessionToken: "managed-session",
          sessionExpiresAt: "2026-03-20T20:00:00.000Z",
          recoveryCode: "rc-1",
          entitlement: entitlement(),
        },
      }),
    } as unknown as ManagedCloudAPIClient;

    const result = await connectSyncAccount(
      createLocalAppStorageMock(),
      preparedSecretStore(),
      floorFrom("account-a", "managed"),
      { login: "", password: CREDENTIALS.password },
      "register",
      NOW,
      jest.fn(),
      jest.fn().mockReturnValue(managed),
      guard,
    );

    expect(result.ok && "accountKeyReset" in result && result.accountKeyReset).toBe(true);
    expect(guard.confirmAccountKeyReplacement).toHaveBeenCalledTimes(1);
    clearAccountChangeRecoveryPhrase();
  });

  it.each(["managed", "self_hosted"] as const)(
    "a declined %s TOTP finalize to another account stores nothing",
    async (mode) => {
      const guard = declining();
      const secretStore = preparedSecretStore();
      jest.spyOn(secretStore, "writeSyncSecrets");
      const storage = createLocalAppStorageMock();
      const community = communityClient("account-b");

      const result = await finalizeSyncSessionAfterTOTP(
        storage,
        secretStore,
        floorFrom("account-a", mode),
        { sessionToken: "after-totp", accountID: "account-b" },
        jest.fn().mockReturnValue(community),
        jest.fn().mockReturnValue(managedClient("account-b")),
        NOW,
        guard,
      );

      expect(result).toEqual({ ok: false, errorCode: "account_key_replacement_declined" });
      expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
      expect(community.attachDevice).not.toHaveBeenCalled();
    },
  );

  it("a declined guest upgrade on a key bound to another account never reaches the server", async () => {
    const guard = declining();
    const managed = { upgradeGuestAccount: jest.fn() } as unknown as ManagedCloudAPIClient;
    const secretStore = createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Pixel 7", NOW).record,
      managedAuthSessionToken: "guest-session",
    });
    jest.spyOn(secretStore, "writeSyncSecrets");

    const result = await upgradeGuestPartnerAccount(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom("account-a", "managed"),
      { password: acceptedPassword(CREDENTIALS.password) },
      () => managed,
      NOW,
      guard,
    );

    expect(result).toEqual({
      ok: false,
      errorCode: "account_key_replacement_declined",
      preferences: floorFrom("account-a", "managed"),
    });
    expect(managed.upgradeGuestAccount).not.toHaveBeenCalled();
    expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
  });
});

describe("a guest upgrade retried after its success reply was lost", () => {
  function alreadyUpgraded(accountID: string): ManagedCloudAPIClient {
    return {
      ...managedClient(accountID),
      upgradeGuestAccount: jest
        .fn()
        .mockResolvedValue({ ok: false, errorCode: "account_not_guest" }),
    } as unknown as ManagedCloudAPIClient;
  }

  function guestSecretStore() {
    return createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Pixel 7", NOW).record,
      managedAuthSessionToken: "guest-session",
    });
  }

  afterEach(() => {
    clearAccountChangeRecoveryPhrase();
  });

  it("replaces a key bound to another account and binds to the upgraded one", async () => {
    const secretStore = guestSecretStore();
    const before = await secretStore.readSyncSecrets();
    const storage = createLocalAppStorageMock();
    const preferences = {
      ...floorFrom("account-a", "managed"),
      guestSessionExpiresAt: "2026-04-05T08:00:00.000Z",
    };

    const result = await upgradeGuestPartnerAccount(
      storage,
      secretStore,
      preferences,
      { password: acceptedPassword(CREDENTIALS.password) },
      () => alreadyUpgraded("account-b"),
      NOW,
      acceptKeyReplacement,
    );

    expect(result.ok).toBe(false);
    expect(!result.ok && result.errorCode).toBe("account_not_guest");
    expect(!result.ok && result.accountKeyReset).toBe(true);
    expect(result.preferences).toMatchObject({
      accountId: "account-b",
      lastRemoteGeneration: null,
      guestSessionExpiresAt: null,
      guestSessionRenewable: false,
    });
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(result.preferences, { pendingBlobWrites: [] });
    const after = await secretStore.readSyncSecrets();
    expect(after?.masterKeyHex).not.toBe(before?.masterKeyHex);
    expect(after?.device.deviceID).not.toBe(before?.device.deviceID);
    expect(after?.managedAuthSessionToken).toBe("guest-session");
    expect(await readPendingAccountChangeRecoveryPhrase(secretStore)).not.toBeNull();
  });

  it("keeps the managed session tag when the key is replaced", async () => {
    const secretStore = createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Pixel 7", NOW).record,
      managedAuthSessionToken: "guest-session",
      managedSessionTag: "guest-session-tag",
    });

    const result = await upgradeGuestPartnerAccount(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom("account-a", "managed"),
      { password: acceptedPassword(CREDENTIALS.password) },
      () => alreadyUpgraded("account-b"),
      NOW,
      acceptKeyReplacement,
    );

    expect(!result.ok && result.accountKeyReset).toBe(true);
    const after = await secretStore.readSyncSecrets();
    expect(after?.managedAuthSessionToken).toBe("guest-session");
    expect(after?.managedSessionTag).toBe("guest-session-tag");
  });

  it("keeps a key bound to no account and binds it to the upgraded one", async () => {
    const secretStore = guestSecretStore();
    const before = await secretStore.readSyncSecrets();
    jest.spyOn(secretStore, "writeSyncSecrets");

    const result = await upgradeGuestPartnerAccount(
      createLocalAppStorageMock(),
      secretStore,
      floorFrom(null, "managed"),
      { password: acceptedPassword(CREDENTIALS.password) },
      () => alreadyUpgraded("account-b"),
      NOW,
    );

    expect(!result.ok && result.errorCode).toBe("account_not_guest");
    expect(!result.ok && result.accountKeyReset).toBeFalsy();
    expect(result.preferences.accountId).toBe("account-b");
    expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(before);
  });

  it("writes nothing when a wipe lands while the keyed secrets are read", async () => {
    const managed = alreadyUpgraded("account-b");
    const storage = createLocalAppStorageMock();
    const secretStore = guestSecretStore();
    const read = secretStore.readSyncSecrets.bind(secretStore);
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
      const secrets = await read();
      if ((managed.getSession as jest.Mock).mock.results.length > 0) {
        advanceSyncWipeEpoch();
      }
      return secrets;
    });
    jest.spyOn(secretStore, "writeSyncSecrets");

    const result = await upgradeGuestPartnerAccount(
      storage,
      secretStore,
      floorFrom("account-a", "managed"),
      { password: acceptedPassword(CREDENTIALS.password) },
      () => managed,
      NOW,
      acceptKeyReplacement,
    );

    expect(!result.ok && result.errorCode).toBe("unauthorized");
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
  });

  it("reports the ended session when the session read finds it gone", async () => {
    const managed = alreadyUpgraded("account-b");
    (managed.getSession as jest.Mock).mockResolvedValue({ ok: false, errorCode: "unauthorized" });
    const storage = createLocalAppStorageMock();

    const result = await upgradeGuestPartnerAccount(
      storage,
      guestSecretStore(),
      floorFrom("account-a", "managed"),
      { password: acceptedPassword(CREDENTIALS.password) },
      () => managed,
      NOW,
      acceptKeyReplacement,
    );

    expect(!result.ok && result.errorCode).toBe("unauthorized");
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes nothing when a wipe lands during the session read", async () => {
    const managed = alreadyUpgraded("account-b");
    (managed.getSession as jest.Mock).mockImplementation(async () => {
      advanceSyncWipeEpoch();
      return { ok: false, errorCode: "network_failed" };
    });
    const storage = createLocalAppStorageMock();
    const secretStore = guestSecretStore();
    jest.spyOn(secretStore, "writeSyncSecrets");

    const result = await upgradeGuestPartnerAccount(
      storage,
      secretStore,
      floorFrom("account-a", "managed"),
      { password: acceptedPassword(CREDENTIALS.password) },
      () => managed,
      NOW,
      acceptKeyReplacement,
    );

    expect(!result.ok && result.errorCode).toBe("unauthorized");
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
  });
});

describe("a wipe during the key-replacement prompt", () => {
  const wipingYes = () => ({
    confirmAccountKeyReplacement: jest.fn(async () => {
      advanceSyncWipeEpoch();
      return true;
    }),
  });

  it("sends no device attach after a self-hosted login", async () => {
    const community = communityClient("account-b");
    const result = await connectSyncAccount(
      createLocalAppStorageMock(),
      preparedSecretStore(),
      floorFrom("account-a", "self_hosted"),
      CREDENTIALS,
      "login",
      NOW,
      jest.fn().mockReturnValue(community),
      jest.fn(),
      wipingYes(),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(community.attachDevice).not.toHaveBeenCalled();
  });

  it("sends no register", async () => {
    const managed = { register: jest.fn() } as unknown as ManagedCloudAPIClient;
    const result = await connectSyncAccount(
      createLocalAppStorageMock(),
      preparedSecretStore(),
      floorFrom("account-a", "managed"),
      { login: "", password: CREDENTIALS.password },
      "register",
      NOW,
      jest.fn(),
      jest.fn().mockReturnValue(managed),
      wipingYes(),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(managed.register).not.toHaveBeenCalled();
  });

  it("sends no device attach after a self-hosted TOTP finalize", async () => {
    const community = communityClient("account-b");
    const result = await finalizeSyncSessionAfterTOTP(
      createLocalAppStorageMock(),
      preparedSecretStore(),
      floorFrom("account-a", "self_hosted"),
      { sessionToken: "after-totp", accountID: "account-b" },
      jest.fn().mockReturnValue(community),
      jest.fn(),
      NOW,
      wipingYes(),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(community.attachDevice).not.toHaveBeenCalled();
  });

  it("sends no guest upgrade", async () => {
    const managed = { upgradeGuestAccount: jest.fn() } as unknown as ManagedCloudAPIClient;
    const result = await upgradeGuestPartnerAccount(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock({
        ...createSyncSecretsRecord("Pixel 7", NOW).record,
        managedAuthSessionToken: "guest-session",
      }),
      floorFrom("account-a", "managed"),
      { password: acceptedPassword(CREDENTIALS.password) },
      () => managed,
      NOW,
      wipingYes(),
    );

    expect(result.ok).toBe(false);
    expect(!result.ok && result.errorCode).toBe("unauthorized");
    expect(managed.upgradeGuestAccount).not.toHaveBeenCalled();
  });
});

describe("a sync run under a session of another account", () => {
  function connectedTo(accountId: string | null): SyncPreferencesRecord {
    return {
      ...floorFrom(accountId, "managed"),
      setupStatus: "connected",
    };
  }

  function sessionOn(accountID: string) {
    const createSyncSession = jest.fn().mockResolvedValue({
      ok: true,
      auth: {
        accountID,
        sessionToken: "sync-session",
        sessionExpiresAt: "2026-03-20T20:00:00.000Z",
      },
    });
    const managed = { ...managedClient(accountID), createSyncSession };
    return { createSyncSession, managedClientFactory: jest.fn().mockReturnValue(managed) };
  }

  function storedSecrets() {
    return createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Pixel 7", NOW).record,
      authSessionToken: "stale-sync-session",
      managedAuthSessionToken: "managed-session",
    });
  }

  // The stored record names the key's account; the caller's copy may be stale.
  function storageBoundTo(accountId: string) {
    return createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(connectedTo(accountId)),
    });
  }

  it.each([
    ["the caller's copy names it too", "account-a"],
    ["the caller's copy predates the binding", null],
  ])("uploads nothing with a key bound to another account and ends the sync session (%s)", async (_label, copyAccountId) => {
    const secretStore = storedSecrets();
    const { createSyncSession, managedClientFactory } = sessionOn("account-b");
    const apiClientFactory = jest.fn();

    const result = await runSyncUpload(
      storageBoundTo("account-a"),
      secretStore,
      connectedTo(copyAccountId),
      NOW,
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(createSyncSession).not.toHaveBeenCalled();
    expect(apiClientFactory).not.toHaveBeenCalled();
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ authSessionToken: null }),
    );
  });

  it("restores nothing with a key bound to another account, whatever the caller's copy says", async () => {
    const secretStore = storedSecrets();
    const { createSyncSession, managedClientFactory } = sessionOn("account-b");
    const apiClientFactory = jest.fn();

    const result = await runSyncRestore(
      storageBoundTo("account-a"),
      secretStore,
      connectedTo(null),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(createSyncSession).not.toHaveBeenCalled();
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("restores nothing under another account when the stored record cannot be read, by the caller's copy", async () => {
    const { createSyncSession, managedClientFactory } = sessionOn("account-b");
    const apiClientFactory = jest.fn();
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockRejectedValue(new Error("read failed")),
    });

    const result = await runSyncRestore(
      storage,
      storedSecrets(),
      connectedTo("account-a"),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(createSyncSession).not.toHaveBeenCalled();
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it.each([
    ["the key's own account", "account-a"],
    ["a key that names no account", null],
  ])("proceeds under %s", async (_label, accountId) => {
    const { createSyncSession, managedClientFactory } = sessionOn("account-a");
    const listDevices = jest.fn().mockResolvedValue({ ok: true, devices: [] });

    const result = await listSyncDevices(
      storedSecrets(),
      connectedTo(accountId),
      jest.fn().mockReturnValue({ listDevices }),
      managedClientFactory,
    );

    expect(result.ok).toBe(true);
    expect(createSyncSession).toHaveBeenCalled();
    expect(listDevices).toHaveBeenCalledWith("sync-session");
  });

  it("keeps the server's wait when the sync-session mint before a restore is rate limited", async () => {
    const { createSyncSession, managedClientFactory } = sessionOn("account-a");
    createSyncSession.mockResolvedValue({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 20,
    });
    const apiClientFactory = jest.fn();

    const result = await runSyncRestore(
      storageBoundTo("account-a"),
      storedSecrets(),
      connectedTo("account-a"),
      apiClientFactory,
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 20 });
    expect(apiClientFactory).not.toHaveBeenCalled();
  });

  it("keeps the server's wait when the device listing itself is rate limited", async () => {
    const { managedClientFactory } = sessionOn("account-a");
    const listDevices = jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 15 });

    const result = await listSyncDevices(
      storedSecrets(),
      connectedTo("account-a"),
      jest.fn().mockReturnValue({ listDevices }),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 15 });
  });

  it("keeps the server's wait when the sync-session mint before a device listing is rate limited", async () => {
    const { createSyncSession, managedClientFactory } = sessionOn("account-a");
    createSyncSession.mockResolvedValue({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 25,
    });

    const result = await listSyncDevices(
      storedSecrets(),
      connectedTo("account-a"),
      jest.fn(),
      managedClientFactory,
    );

    expect(result).toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 25 });
  });
});
