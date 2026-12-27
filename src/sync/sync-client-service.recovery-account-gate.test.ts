import {
  createRecoveryPhrase,
  createSyncSecretsRecord,
  wrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { wipeOnSecretsWrite } from "../test/wipe-on-secrets-write";
import { wipeOnSignedInRead } from "../test/wipe-on-signed-in-read";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient } from "./sync-api-client";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "./sync-contract";
import {
  finalizeSyncRecoveryAfterTOTP,
  recoverSyncAccess,
  type KeyReplacementReason,
} from "./sync-client-service";
import { advanceSyncWipeEpoch } from "./sync-wipe-epoch";

const NOW = new Date("2026-03-20T08:05:00.000Z");
const CREDENTIALS = { login: "a3f9-0c12-77be-4d01", password: "correct horse battery staple" };
// The account the phrase belongs to; the device key was last bound to "account-a".
const RECOVERED_ACCOUNT = "account-b";

type Mode = SyncPreferencesRecord["mode"];

function preferencesBoundTo(accountId: string | null, mode: Mode): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "self_hosted" ? "192.168.1.20:8080" : "",
    deviceLabel: "Pixel 7",
    setupStatus: "local_ready",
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

function serverAccount() {
  return createSyncSecretsRecord("Original device", new Date("2026-03-20T08:00:00.000Z"));
}

function communityClient(account: ReturnType<typeof serverAccount>): SyncAPIClient {
  return {
    login: jest.fn().mockResolvedValue({
      ok: true,
      auth: {
        accountID: RECOVERED_ACCOUNT,
        sessionToken: "community-session",
        sessionExpiresAt: "2026-03-20T20:00:00.000Z",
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
    getRecoveryKey: jest
      .fn()
      .mockResolvedValue({ ok: true, recoveryKey: account.record.wrappedKey }),
    putRecoveryKey: jest.fn().mockResolvedValue({ ok: true }),
    attachDevice: jest.fn().mockResolvedValue({
      ok: true,
      device: {
        deviceID: "device-2",
        deviceLabel: "Pixel 7",
        createdAt: NOW.toISOString(),
        lastSeenAt: NOW.toISOString(),
      },
    }),
  } as unknown as SyncAPIClient;
}

function managedClient(): ManagedCloudAPIClient {
  const auth = {
    accountID: RECOVERED_ACCOUNT,
    login: CREDENTIALS.login,
    sessionToken: "managed-session",
    sessionExpiresAt: "2026-03-20T20:00:00.000Z",
    entitlement: entitlement(),
  };
  return {
    login: jest.fn().mockResolvedValue({ ok: true, auth }),
    getSession: jest.fn().mockResolvedValue({
      ok: true,
      session: { ...auth, twoFactorEnabled: true },
    }),
    createSyncSession: jest.fn().mockResolvedValue({
      ok: true,
      auth: {
        accountID: RECOVERED_ACCOUNT,
        sessionToken: "sync-session-1",
        sessionExpiresAt: "2026-03-21T08:00:00.000Z",
      },
    }),
    logout: jest.fn(),
  } as unknown as ManagedCloudAPIClient;
}

type Guard = {
  confirmAccountKeyReplacement: jest.Mock<Promise<boolean>, [KeyReplacementReason]>;
};

function answering(answer: boolean): Guard {
  return { confirmAccountKeyReplacement: jest.fn().mockResolvedValue(answer) };
}

async function recover(
  path: "login" | "totp",
  mode: Mode,
  boundTo: string | null,
  guard: Guard | undefined,
  phrase?: string,
  options: {
    preferences?: Partial<SyncPreferencesRecord>;
    stored?: Partial<SyncPreferencesRecord>;
    wipeOnSignedInRead?: boolean;
    wipeOnSecretsWrite?: boolean;
    // `same`: the device holds the account's key under an earlier phrase.
    held?: "same" | "none";
    whileAsked?: (secretStore: ReturnType<typeof createSyncSecretStoreMock>) => Promise<unknown>;
  } = {},
) {
  const account = serverAccount();
  const previous = createSyncSecretsRecord("Pixel 7", NOW).record;
  if (options.held === "same") {
    previous.masterKeyHex = account.record.masterKeyHex;
    previous.wrappedKey = wrapMasterKeyWithRecoveryPhrase(
      createRecoveryPhrase(),
      previous.masterKeyHex,
    );
  }
  const secretStore = createSyncSecretStoreMock(options.held === "none" ? null : previous);
  const { whileAsked } = options;
  if (whileAsked) {
    guard?.confirmAccountKeyReplacement.mockImplementation(async () => {
      await whileAsked(secretStore);
      return true;
    });
  }
  if (options.wipeOnSecretsWrite) {
    wipeOnSecretsWrite(secretStore);
  }
  jest.spyOn(secretStore, "writeSyncSecrets");
  const storage = createLocalAppStorageMock();
  if (options.stored) {
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValue({ ...preferencesBoundTo(boundTo, mode), ...options.stored });
  }
  if (options.wipeOnSignedInRead) {
    wipeOnSignedInRead(storage, secretStore, preferencesBoundTo(boundTo, mode));
  }
  const community = communityClient(account);
  const preferences = { ...preferencesBoundTo(boundTo, mode), ...options.preferences };
  const recoveryPhrase = phrase ?? account.recoveryPhrase;
  const apiFactory = jest.fn().mockReturnValue(community);
  const managedFactory = jest.fn().mockReturnValue(managedClient());

  const result =
    path === "login"
      ? await recoverSyncAccess(
          storage,
          secretStore,
          preferences,
          CREDENTIALS,
          recoveryPhrase,
          NOW,
          apiFactory,
          managedFactory,
          guard,
        )
      : await finalizeSyncRecoveryAfterTOTP(
          storage,
          secretStore,
          preferences,
          {
            sessionToken: "session-after-totp",
            recoveryPhrase,
            ...(mode === "self_hosted" ? { accountID: RECOVERED_ACCOUNT } : {}),
          },
          NOW,
          apiFactory,
          managedFactory,
          guard,
        );
  return { result, previous, secretStore, storage, community };
}

const PATHS = [
  ["managed", "login"],
  ["managed", "totp"],
  ["self_hosted", "login"],
  ["self_hosted", "totp"],
] as const;

describe("a phrase recovery onto a key bound to another account", () => {
  it.each(PATHS.flatMap(([mode, path]) => [
    [mode, path, "declined", answering(false)] as const,
    [mode, path, "unguarded", undefined] as const,
  ]))(
    "%s %s recovery, %s, stores nothing and attaches no device",
    async (mode, path, _label, guard) => {
      const { result, previous, secretStore, storage, community } = await recover(
        path,
        mode,
        "account-a",
        guard,
      );

      expect(result).toEqual({ ok: false, errorCode: "account_key_replacement_declined" });
      if (guard) {
        expect(guard.confirmAccountKeyReplacement.mock.calls).toEqual([["other_account"]]);
      }
      expect(community.attachDevice).not.toHaveBeenCalled();
      expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
      expect(await secretStore.readSyncSecrets()).toEqual(previous);
      expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
      expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
    },
  );

  it.each(PATHS)("%s %s recovery adopts the account's key once confirmed", async (mode, path) => {
    const guard = answering(true);
    const { result, previous, community } = await recover(path, mode, "account-a", guard);

    expect(result.ok).toBe(true);
    expect(guard.confirmAccountKeyReplacement).toHaveBeenCalledTimes(1);
    expect(community.attachDevice).toHaveBeenCalledTimes(1);
    expect(result.ok && "preferences" in result && result.preferences.accountId).toBe(
      RECOVERED_ACCOUNT,
    );
    expect(previous.device.deviceID).not.toBe(
      (community.attachDevice as jest.Mock).mock.calls[0][1].deviceID,
    );
  });


  it("asks nothing when the phrase does not open the account's package", async () => {
    const guard = answering(true);
    const { result, community } = await recover(
      "login",
      "self_hosted",
      "account-a",
      guard,
      serverAccount().recoveryPhrase,
    );

    expect(result).toEqual({ ok: false, errorCode: "invalid_recovery_phrase" });
    expect(guard.confirmAccountKeyReplacement).not.toHaveBeenCalled();
    expect(community.attachDevice).not.toHaveBeenCalled();
  });

  it.each(PATHS)(
    "%s %s recovery attaches no device when a wipe lands during the prompt",
    async (mode, path) => {
      const guard: Guard = {
        confirmAccountKeyReplacement: jest.fn(async (_reason: KeyReplacementReason) => {
          advanceSyncWipeEpoch();
          return true;
        }),
      };
      const { result, community, secretStore } = await recover(path, mode, "account-a", guard);

      expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
      expect(community.attachDevice).not.toHaveBeenCalled();
      expect(secretStore.writeSyncSecrets).not.toHaveBeenCalled();
    },
  );
});

describe("a phrase recovery that brings the same account another key", () => {
  const HELD_FOR = [
    ["the same account", RECOVERED_ACCOUNT, {}],
    ["no account yet", null, {}],
    [
      "a guest session",
      null,
      {
        setupStatus: "connected" as const,
        guestSessionExpiresAt: "2026-03-27T08:05:00.000Z",
      },
    ],
  ] as const;

  it.each(HELD_FOR)(
    "asks once when the key serves %s, and stores nothing when declined",
    async (_label, boundTo, held) => {
      for (const [mode, path] of PATHS) {
        for (const guard of [answering(false), undefined]) {
          const { result, previous, secretStore, storage, community } = await recover(
            path,
            mode,
            boundTo,
            guard,
            undefined,
            { preferences: held },
          );

          expect(result).toEqual({ ok: false, errorCode: "account_key_replacement_declined" });
          if (guard) {
            expect(guard.confirmAccountKeyReplacement.mock.calls).toEqual([["same_account"]]);
          }
          expect(community.attachDevice).not.toHaveBeenCalled();
          expect(await secretStore.readSyncSecrets()).toEqual(previous);
          expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
          expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
        }
        const { result } = await recover(path, mode, boundTo, answering(true), undefined, {
          preferences: held,
        });
        expect(result.ok).toBe(true);
      }
    },
  );

  it.each([
    ["the phrase opens the key already held", "same"],
    ["the device holds no key", "none"],
  ] as const)("asks nothing when %s", async (_label, held) => {
    for (const [mode, path] of PATHS) {
      const guard = answering(false);
      const { result } = await recover(path, mode, RECOVERED_ACCOUNT, guard, undefined, { held });

      expect(result.ok).toBe(true);
      expect(guard.confirmAccountKeyReplacement).not.toHaveBeenCalled();
    }
  });

  it.each(PATHS)("%s %s recovery keeps keys made while the question was open", async (mode, path) => {
    const fresh = createSyncSecretsRecord("Pixel 7", NOW).record;
    const { result, secretStore, community } = await recover(
      path,
      mode,
      RECOVERED_ACCOUNT,
      answering(true),
      undefined,
      { whileAsked: (store) => store.writeSyncSecrets(fresh) },
    );

    expect(result).toEqual({ ok: false, errorCode: "sign_in_superseded" });
    expect(community.attachDevice).not.toHaveBeenCalled();
    expect(await secretStore.readSyncSecrets()).toEqual(fresh);
  });
});

describe("a phrase recovery onto a key that names no account", () => {
  it.each([
    ["connected before the account binding existed", { setupStatus: "connected" as const }],
    ["holding a rollback floor", { lastRemoteGeneration: 1_700_000_000_000 }],
    ["synced before", { lastSyncedAt: "2026-03-19T08:00:00.000Z" }],
  ])("asks first when the key was %s", async (_label, used) => {
    for (const [mode, path] of PATHS) {
      const guard = answering(false);
      const { result, community } = await recover(path, mode, null, guard, undefined, {
        preferences: used,
      });

      expect(result).toEqual({ ok: false, errorCode: "account_key_replacement_declined" });
      expect(guard.confirmAccountKeyReplacement.mock.calls).toEqual([["other_account"]]);
      expect(community.attachDevice).not.toHaveBeenCalled();
    }
  });

  it("asks first when the stored record was bound to another account after the caller's copy", async () => {
    for (const [mode, path] of PATHS) {
      const guard = answering(false);
      const { result, community } = await recover(path, mode, null, guard, undefined, {
        stored: { accountId: "account-a", setupStatus: "connected" },
      });

      expect(result).toEqual({ ok: false, errorCode: "account_key_replacement_declined" });
      expect(community.attachDevice).not.toHaveBeenCalled();
    }
  });
});

describe("a phrase recovery superseded by a wipe during the preferences write's stored read", () => {
  it.each(PATHS)("%s %s recovery leaves the preferences unwritten", async (mode, path) => {
    const { result, storage } = await recover(path, mode, null, answering(true), undefined, {
      wipeOnSignedInRead: true,
    });

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

describe("a phrase recovery superseded by a wipe during the secrets write", () => {
  it.each(PATHS)("%s %s recovery leaves no secrets or preferences behind", async (mode, path) => {
    const { result, secretStore, storage } = await recover(path, mode, null, answering(true), undefined, {
      wipeOnSecretsWrite: true,
    });

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});
