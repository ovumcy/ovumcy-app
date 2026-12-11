import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { REFRESH_RETRY_KEY_SHAPE } from "../test/refresh-retry-key";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import {
  applyManagedAuthResultToSecrets,
  clearManagedSessionFromSecrets,
  ensureFreshManagedSession,
  keepManagedSessionOf,
  renewRejectedManagedSession,
  resetManagedSessionRefreshStateForTests,
  settleInFlightManagedRefresh,
  writeNewManagedSession,
} from "./managed-session-refresh-service";
import type { SyncSecretsRecord } from "./sync-contract";
import { readSyncWipeEpoch, runSyncWipe } from "./sync-wipe-epoch";

jest.mock("./app-wipe-scope-secret-stores", () => ({
  entitlementTokenStore: { clearEntitlementToken: jest.fn().mockResolvedValue(undefined) },
}));

const NOW = new Date("2026-07-21T12:00:00.000Z");

function createSecrets(overrides: Partial<SyncSecretsRecord> = {}): SyncSecretsRecord {
  return {
    device: {
      deviceID: "device-1",
      deviceLabel: "Pixel 7",
      createdAt: "2026-07-01T08:00:00.000Z",
    },
    masterKeyHex: "aa",
    deviceSecretHex: "bb",
    wrappedKey: {
      algorithm: "xchacha20poly1305" as const,
      kdf: "bip39_seed_hkdf_sha256" as const,
      mnemonicWordCount: 12 as const,
      wrapNonceHex: "cc",
      wrappedMasterKeyHex: "dd",
      phraseFingerprintHex: "ee",
    },
    authSessionToken: null,
    managedAuthSessionToken: "access-1",
    // Due: inside the refresh skew.
    managedAuthSessionExpiresAt: "2026-07-21T12:01:00.000Z",
    managedRefreshToken: "refresh-1",
    managedRefreshTokenExpiresAt: "2026-10-19T12:00:00.000Z",
    ...overrides,
  };
}

const AUTH = {
  accountID: "acct-1",
  login: "a3f9-0c12-77be-4d01",
  sessionToken: "access-2",
  sessionExpiresAt: "2026-07-22T12:00:00.000Z",
  entitlement: {
    syncAllowed: true,
    source: "trial",
    updatedAt: NOW.toISOString(),
    effectiveAt: NOW.toISOString(),
    explanation: "",
  },
  refreshToken: "refresh-2",
  refreshTokenExpiresAt: "2026-10-19T12:00:00.000Z",
};

const ok = { ok: true as const, auth: AUTH };
const RETRY_WINDOW_MS = 2 * 60 * 1000;

function createdAgo(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}
const lost = { ok: false as const, errorCode: "network_failed" as const };

function clientOf(refreshSession: jest.Mock): () => ManagedCloudAPIClient {
  return () => ({ refreshSession }) as unknown as ManagedCloudAPIClient;
}

describe("refresh retry key", () => {
  beforeEach(() => {
    resetManagedSessionRefreshStateForTests();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("stores the retry key before the request and sends it with the token", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    let storedAtSend: string | undefined;
    const refreshSession = jest.fn(async () => {
      storedAtSend = (await secretStore.readSyncSecrets())?.managedRefreshRetryKey;
      return ok;
    });

    const result = await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

    expect(result).toEqual({ ok: true, sessionToken: "access-2", refreshed: true });
    const [token, retryKey] = refreshSession.mock.calls[0] as unknown as [string, string];
    expect(token).toBe("refresh-1");
    expect(retryKey).toMatch(REFRESH_RETRY_KEY_SHAPE);
    expect(storedAtSend).toBe(retryKey);
    // The rotated pair drops the key of the token it replaced.
    const stored = await secretStore.readSyncSecrets();
    expect(stored?.managedRefreshToken).toBe("refresh-2");
    expect(stored?.managedRefreshRetryKey).toBeUndefined();
  });

  it.each(["network_failed", "invalid_response"] as const)(
    "resends the same token with the same key once after %s",
    async (errorCode) => {
      const secretStore = createSyncSecretStoreMock(createSecrets());
      const refreshSession = jest
        .fn()
        .mockResolvedValueOnce({ ok: false, errorCode })
        .mockResolvedValueOnce(ok);

      const result = await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

      expect(result).toEqual({ ok: true, sessionToken: "access-2", refreshed: true });
      expect(refreshSession).toHaveBeenCalledTimes(2);
      expect(refreshSession.mock.calls[1]).toEqual(refreshSession.mock.calls[0]);
    },
  );

  it.each(["unauthorized", "rate_limited", "generic"] as const)(
    "does not resend after %s",
    async (errorCode) => {
      const secretStore = createSyncSecretStoreMock(createSecrets());
      const refreshSession = jest.fn().mockResolvedValue({ ok: false, errorCode });

      await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

      expect(refreshSession).toHaveBeenCalledTimes(1);
    },
  );

  it("drops the retry key with the session the server refused", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    const refreshSession = jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "unauthorized" });

    await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

    const stored = await secretStore.readSyncSecrets();
    expect(stored?.managedRefreshToken).toBeNull();
    expect(stored?.managedRefreshRetryKey).toBeUndefined();
  });

  it("keeps the key after a lost answer and sends it again on the next refresh", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    const refreshSession = jest
      .fn()
      .mockResolvedValueOnce(lost)
      .mockResolvedValueOnce(lost)
      .mockResolvedValueOnce(ok);

    const first = await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));
    expect(first).toEqual({ ok: true, sessionToken: "access-1", refreshed: false });
    const kept = (await secretStore.readSyncSecrets())?.managedRefreshRetryKey;
    expect(kept).toMatch(REFRESH_RETRY_KEY_SHAPE);

    const second = await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

    expect(second).toEqual({ ok: true, sessionToken: "access-2", refreshed: true });
    expect(refreshSession).toHaveBeenLastCalledWith("refresh-1", kept);
  });

  it("uses a key already stored for this token (a resend after a restart)", async () => {
    const secretStore = createSyncSecretStoreMock(
      createSecrets({
        managedRefreshRetryKey: "stored-key_0123456789abcdef",
        managedRefreshRetryKeyCreatedAt: createdAgo(RETRY_WINDOW_MS - 1_000),
      }),
    );
    const refreshSession = jest.fn().mockResolvedValue(ok);

    await renewRejectedManagedSession(secretStore, "access-1", clientOf(refreshSession));

    expect(refreshSession).toHaveBeenCalledWith("refresh-1", "stored-key_0123456789abcdef");
  });

  it.each([
    [
      "once the retry window has passed",
      (): Partial<SyncSecretsRecord> => ({
        managedRefreshRetryKeyCreatedAt: createdAgo(RETRY_WINDOW_MS),
      }),
    ],
    ["when the key has no creation time", (): Partial<SyncSecretsRecord> => ({})],
    [
      "when the creation time is unreadable",
      (): Partial<SyncSecretsRecord> => ({ managedRefreshRetryKeyCreatedAt: "not-a-date" }),
    ],
    [
      "when the creation time is in the future",
      (): Partial<SyncSecretsRecord> => ({ managedRefreshRetryKeyCreatedAt: createdAgo(-60_000) }),
    ],
  ])("sends a fresh key %s and stores it in place of the old one", async (_, createdAt) => {
    const secretStore = createSyncSecretStoreMock(
      createSecrets({
        managedRefreshRetryKey: "expired-key_0123456789abcdef",
        ...createdAt(),
      }),
    );
    let storedAtSend: SyncSecretsRecord | null = null;
    const refreshSession = jest.fn(async (_token: string, _retryKey: string) => {
      storedAtSend = await secretStore.readSyncSecrets();
      return lost;
    });

    await renewRejectedManagedSession(secretStore, "access-1", clientOf(refreshSession));

    const retryKey = refreshSession.mock.calls[0]?.[1];
    expect(retryKey).toMatch(REFRESH_RETRY_KEY_SHAPE);
    expect(retryKey).not.toBe("expired-key_0123456789abcdef");
    expect(storedAtSend).toMatchObject({ managedRefreshRetryKey: retryKey });
    const kept = await secretStore.readSyncSecrets();
    expect(kept?.managedRefreshRetryKey).toBe(retryKey);
    expect(Date.now() - Date.parse(kept?.managedRefreshRetryKeyCreatedAt ?? "")).toBeLessThan(
      RETRY_WINDOW_MS,
    );
  });

  it("resends the kept key within the retry window and a fresh one after it", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    const refreshSession = jest.fn().mockResolvedValue(lost);
    const start = Date.now();
    const clock = jest.spyOn(Date, "now").mockReturnValue(start);

    await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));
    const firstKey = refreshSession.mock.calls[0]?.[1];

    clock.mockReturnValue(start + RETRY_WINDOW_MS - 1);
    await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));
    expect(refreshSession).toHaveBeenLastCalledWith("refresh-1", firstKey);

    clock.mockReturnValue(start + RETRY_WINDOW_MS);
    await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));
    const lastKey = refreshSession.mock.calls.at(-1)?.[1];
    expect(lastKey).toMatch(REFRESH_RETRY_KEY_SHAPE);
    expect(lastKey).not.toBe(firstKey);
  });

  it("does not resend a key whose retry window closed while the first send hung", async () => {
    const secretStore = createSyncSecretStoreMock(
      createSecrets({
        managedRefreshRetryKey: "aging-key",
        managedRefreshRetryKeyCreatedAt: createdAgo(RETRY_WINDOW_MS - 1_000),
      }),
    );
    const start = Date.now();
    const clock = jest.spyOn(Date, "now").mockReturnValue(start);
    const refreshSession = jest.fn(async (_token: string, _retryKey: string) => {
      clock.mockReturnValue(start + 30_000);
      return lost;
    });

    await renewRejectedManagedSession(secretStore, "access-1", clientOf(refreshSession));

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(refreshSession).toHaveBeenCalledWith("refresh-1", "aging-key");
  });

  it("still sends the key when storing it fails", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    const realWrite = secretStore.writeSyncSecrets.bind(secretStore);
    jest
      .spyOn(secretStore, "writeSyncSecrets")
      .mockRejectedValueOnce(new Error("keystore"))
      .mockImplementation(realWrite);
    const refreshSession = jest.fn().mockResolvedValue(ok);

    const result = await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

    expect(result).toEqual({ ok: true, sessionToken: "access-2", refreshed: true });
    expect(refreshSession.mock.calls[0]?.[1]).toMatch(REFRESH_RETRY_KEY_SHAPE);
  });

  it("does not resend when a wipe lands after the lost answer", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    const refreshSession = jest.fn(async () => {
      void runSyncWipe(async () => {
        await secretStore.clearSyncSecrets();
      });
      return lost;
    });

    await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("does not resend while a sign-out waits on the flight", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    let signOutWait: Promise<void> | undefined;
    const refreshSession = jest.fn(async () => {
      signOutWait = settleInFlightManagedRefresh();
      return lost;
    });

    await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));
    await signOutWait;

    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when a wipe lands while a stored key is read", async () => {
    const secretStore = createSyncSecretStoreMock(
      createSecrets({
        managedRefreshRetryKey: "k".repeat(43),
        managedRefreshRetryKeyCreatedAt: createdAgo(0),
      }),
    );
    const realRead = secretStore.readSyncSecrets.bind(secretStore);
    let reads = 0;
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
      reads += 1;
      const record = await realRead();
      if (reads === 3) {
        // The flight's own read of the stored key: a wipe starts here.
        void runSyncWipe(async () => {
          await secretStore.clearSyncSecrets();
        });
      }
      return record;
    });
    const refreshSession = jest.fn().mockResolvedValue(ok);

    await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("sends nothing when the session is gone by the time the key is stored", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    const realRead = secretStore.readSyncSecrets.bind(secretStore);
    let reads = 0;
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
      reads += 1;
      // The flight's own read before storing the key: a sign-out cleared it.
      return reads === 3 ? null : realRead();
    });
    const refreshSession = jest.fn().mockResolvedValue(ok);

    await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("sends nothing when a wipe lands before the key is stored", async () => {
    const secretStore = createSyncSecretStoreMock(createSecrets());
    const realRead = secretStore.readSyncSecrets.bind(secretStore);
    let reads = 0;
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
      reads += 1;
      const record = await realRead();
      if (reads === 3) {
        // The flight's own read before storing the key: a wipe starts here.
        void runSyncWipe(async () => {
          await secretStore.clearSyncSecrets();
        });
      }
      return record;
    });
    const refreshSession = jest.fn().mockResolvedValue(ok);
    const wipeEpoch = readSyncWipeEpoch();

    const result = await ensureFreshManagedSession(secretStore, NOW, clientOf(refreshSession));

    expect(refreshSession).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    expect(readSyncWipeEpoch()).not.toBe(wipeEpoch);
  });

  it("a new session, a rotation and a session end each drop the key, a rebuild keeps it", () => {
    const createdAt = "2026-07-21T12:00:00.000Z";
    const withKey = createSecrets({
      managedRefreshRetryKey: "k",
      managedRefreshRetryKeyCreatedAt: createdAt,
    });
    const keyFields = (record: SyncSecretsRecord) => [
      record.managedRefreshRetryKey,
      record.managedRefreshRetryKeyCreatedAt,
    ];

    expect(keyFields(applyManagedAuthResultToSecrets(withKey, AUTH))).toEqual([
      undefined,
      undefined,
    ]);
    expect(keyFields(clearManagedSessionFromSecrets(withKey))).toEqual([undefined, undefined]);
    expect(
      keyFields(
        keepManagedSessionOf(
          createSecrets({
            managedRefreshRetryKey: "stale",
            managedRefreshRetryKeyCreatedAt: "2026-07-21T11:00:00.000Z",
          }),
          withKey,
        ),
      ),
    ).toEqual(["k", createdAt]);
    expect(keyFields(keepManagedSessionOf(withKey, createSecrets()))).toEqual([
      undefined,
      undefined,
    ]);
    expect(
      keyFields(
        keepManagedSessionOf(createSecrets(), createSecrets({ managedRefreshRetryKey: "no-time" })),
      ),
    ).toEqual(["no-time", undefined]);
  });

  it("an establish stores no key left over from the previous session", async () => {
    const secretStore = createSyncSecretStoreMock();

    await writeNewManagedSession(
      secretStore,
      createSecrets({
        managedRefreshRetryKey: "old",
        managedRefreshRetryKeyCreatedAt: "2026-07-21T12:00:00.000Z",
      }),
      readSyncWipeEpoch(),
    );

    const stored = await secretStore.readSyncSecrets();
    expect(stored?.managedRefreshRetryKey).toBeUndefined();
    expect(stored?.managedRefreshRetryKeyCreatedAt).toBeUndefined();
  });
});
