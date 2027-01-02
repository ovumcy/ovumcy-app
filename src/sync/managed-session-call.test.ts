import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { expectRefreshesShareOneRetryKey } from "../test/refresh-retry-key";
import type {
  ManagedCloudAPIClient,
  ManagedCloudAPIErrorCode,
} from "./managed-cloud-api-client";
import { callWithManagedSession } from "./managed-session-call";
import {
  endManagedSessionRefresh,
  resetManagedSessionRefreshStateForTests,
  writeNewManagedSession,
} from "./managed-session-refresh-service";
import type { SyncSecretsRecord } from "./sync-contract";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

const NOW = new Date("2026-07-21T12:00:00.000Z");

type CallResult =
  | { ok: true; value: string }
  | { ok: false; errorCode: ManagedCloudAPIErrorCode };

function createSecrets(overrides: Partial<SyncSecretsRecord> = {}): SyncSecretsRecord {
  return {
    device: {
      deviceID: "device-1",
      deviceLabel: "Pixel 7",
      createdAt: "2026-07-01T08:00:00.000Z",
    },
    masterKeyHex: "aa",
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
    managedAuthSessionExpiresAt: "2026-07-22T12:00:00.000Z",
    managedRefreshToken: "refresh-1",
    managedRefreshTokenExpiresAt: "2026-10-19T12:00:00.000Z",
    ...overrides,
  };
}

function refreshAnswering(
  answer: { ok: true; sessionToken: string } | { ok: false; errorCode: ManagedCloudAPIErrorCode },
) {
  const refreshSession = jest.fn(async () =>
    answer.ok
      ? {
          ok: true as const,
          auth: {
            accountID: "acct-1",
            login: "a3f9-0c12-77be-4d01",
            sessionToken: answer.sessionToken,
            sessionExpiresAt: "2026-07-22T12:00:00.000Z",
            entitlement: {
              syncAllowed: true,
              source: "trial",
              updatedAt: NOW.toISOString(),
              effectiveAt: NOW.toISOString(),
              explanation: "",
            },
            refreshToken: `refresh-for-${answer.sessionToken}`,
            refreshTokenExpiresAt: "2026-10-19T12:00:00.000Z",
          },
        }
      : answer,
  );
  const managedClientFactory = () =>
    ({ refreshSession }) as unknown as ManagedCloudAPIClient;
  return { refreshSession, managedClientFactory };
}

const UNAUTHORIZED = { ok: false as const, errorCode: "unauthorized" as const };

async function storeWith(overrides: Partial<SyncSecretsRecord> = {}) {
  const secretStore = createSyncSecretStoreMock();
  await secretStore.writeSyncSecrets(createSecrets(overrides));
  return secretStore;
}

describe("callWithManagedSession", () => {
  beforeEach(() => {
    resetManagedSessionRefreshStateForTests();
  });

  it("runs the call with the stored session and passes its answer through", async () => {
    const secretStore = await storeWith();
    const { refreshSession, managedClientFactory } = refreshAnswering({
      ok: true,
      sessionToken: "access-2",
    });
    const call = jest.fn(async (): Promise<CallResult> => ({ ok: true, value: "v" }));

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual({ ok: true, value: "v" });
    expect(call).toHaveBeenCalledWith("access-1");
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("does not renew on a failure other than 401", async () => {
    const secretStore = await storeWith();
    const { refreshSession, managedClientFactory } = refreshAnswering({
      ok: true,
      sessionToken: "access-2",
    });
    const call = jest.fn(
      async (): Promise<CallResult> => ({ ok: false, errorCode: "network_failed" }),
    );

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual({ ok: false, errorCode: "network_failed" });
    expect(call).toHaveBeenCalledTimes(1);
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("renews the session on a 401 and retries once with the new token", async () => {
    const secretStore = await storeWith();
    const { refreshSession, managedClientFactory } = refreshAnswering({
      ok: true,
      sessionToken: "access-2",
    });
    const call = jest
      .fn<Promise<CallResult>, [string]>()
      .mockResolvedValueOnce(UNAUTHORIZED)
      .mockResolvedValueOnce({ ok: true, value: "v" });

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual({ ok: true, value: "v" });
    expect(call.mock.calls).toEqual([["access-1"], ["access-2"]]);
    expectRefreshesShareOneRetryKey(refreshSession, "refresh-1", 1);
    // The spent key never rides along with the successor token.
    expect((await secretStore.readSyncSecrets())?.managedRefreshRetryKey).toBeUndefined();
  });

  it("never clears a valid refresh token on the first 401 when the refresh cannot be completed", async () => {
    const secretStore = await storeWith();
    const { managedClientFactory } = refreshAnswering({
      ok: false,
      errorCode: "network_failed",
    });
    const call = jest.fn(async (): Promise<CallResult> => UNAUTHORIZED);

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual(UNAUTHORIZED);
    expect(call).toHaveBeenCalledTimes(1);
    const stored = await secretStore.readSyncSecrets();
    expect(stored?.managedAuthSessionToken).toBe("access-1");
    expect(stored?.managedRefreshToken).toBe("refresh-1");
  });

  it("retries only once and keeps the renewed credentials when the retry is refused too", async () => {
    const secretStore = await storeWith();
    const { managedClientFactory } = refreshAnswering({
      ok: true,
      sessionToken: "access-2",
    });
    const call = jest.fn(async (): Promise<CallResult> => UNAUTHORIZED);

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual(UNAUTHORIZED);
    expect(call).toHaveBeenCalledTimes(2);
    const stored = await secretStore.readSyncSecrets();
    expect(stored?.managedAuthSessionToken).toBe("access-2");
    expect(stored?.managedRefreshToken).toBe("refresh-for-access-2");
  });

  it("answers session_expired, with the credentials cleared, when the refresh token is refused", async () => {
    const secretStore = await storeWith();
    const { managedClientFactory } = refreshAnswering({
      ok: false,
      errorCode: "unauthorized",
    });
    const call = jest.fn(async (): Promise<CallResult> => UNAUTHORIZED);

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual({ ok: false, errorCode: "session_expired" });
    expect(call).toHaveBeenCalledTimes(1);
    const stored = await secretStore.readSyncSecrets();
    expect(stored?.managedAuthSessionToken).toBeNull();
    expect(stored?.managedRefreshToken).toBeNull();
  });

  it("answers session_expired when a legacy session without a refresh token is rejected", async () => {
    const secretStore = await storeWith({
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    const { refreshSession, managedClientFactory } = refreshAnswering({
      ok: true,
      sessionToken: "access-2",
    });
    const call = jest.fn(async (): Promise<CallResult> => UNAUTHORIZED);

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual({ ok: false, errorCode: "session_expired" });
    expect(refreshSession).not.toHaveBeenCalled();
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBeNull();
  });

  it("answers no_session without calling when the device holds no managed session", async () => {
    const call = jest.fn(async (): Promise<CallResult> => ({ ok: true, value: "v" }));

    await expect(
      callWithManagedSession(createSyncSecretStoreMock(), call),
    ).resolves.toEqual({ ok: false, errorCode: "no_session" });
    expect(call).not.toHaveBeenCalled();
  });

  describe("a sign-out and a sign-in to another account during the call", () => {
    const ACCOUNT_B = createSecrets({
      managedAuthSessionToken: "access-b",
      managedRefreshToken: "refresh-b",
    });

    it("fails as the original 401 and never retries with the other account's token", async () => {
      const secretStore = await storeWith();
      const { refreshSession, managedClientFactory } = refreshAnswering({
        ok: true,
        sessionToken: "access-2",
      });
      const call = jest.fn(async (): Promise<CallResult> => {
        endManagedSessionRefresh();
        await secretStore.writeSyncSecrets(ACCOUNT_B);
        return UNAUTHORIZED;
      });

      await expect(
        callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
      ).resolves.toEqual(UNAUTHORIZED);
      expect(call.mock.calls).toEqual([["access-1"]]);
      expect(refreshSession).not.toHaveBeenCalled();
      expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
        "access-b",
      );
    });

    it("fails as the original 401 when the account switches while the renewal reads the record", async () => {
      const secretStore = await storeWith();
      const { refreshSession, managedClientFactory } = refreshAnswering({
        ok: true,
        sessionToken: "access-2",
      });
      const realRead = secretStore.readSyncSecrets.bind(secretStore);
      let switchOnNextRead = false;
      jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
        if (switchOnNextRead) {
          switchOnNextRead = false;
          endManagedSessionRefresh();
          await secretStore.writeSyncSecrets(ACCOUNT_B);
        }
        return realRead();
      });
      const call = jest.fn(async (): Promise<CallResult> => {
        switchOnNextRead = true;
        return UNAUTHORIZED;
      });

      await expect(
        callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
      ).resolves.toEqual(UNAUTHORIZED);
      expect(call.mock.calls).toEqual([["access-1"]]);
      expect(refreshSession).not.toHaveBeenCalled();
    });

    it("fails as the original 401, never session_expired, when another account signs in during the refresh exchange", async () => {
      const secretStore = await storeWith();
      const { managedClientFactory } = refreshAnswering({
        ok: true,
        sessionToken: "access-2",
      });
      const factory = () => {
        const client = managedClientFactory();
        const refresh = client.refreshSession.bind(client);
        client.refreshSession = async (refreshToken) => {
          endManagedSessionRefresh();
          await secretStore.writeSyncSecrets(ACCOUNT_B);
          return refresh(refreshToken);
        };
        return client;
      };
      const call = jest.fn(async (): Promise<CallResult> => UNAUTHORIZED);

      await expect(
        callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory: factory }),
      ).resolves.toEqual(UNAUTHORIZED);
      expect(call.mock.calls).toEqual([["access-1"]]);
      expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
        ACCOUNT_B.managedAuthSessionToken,
      );
    });

    it("still retries with the renewed token when the session never ended", async () => {
      const secretStore = await storeWith();
      const { managedClientFactory } = refreshAnswering({
        ok: true,
        sessionToken: "access-2",
      });
      const call = jest
        .fn<Promise<CallResult>, [string]>()
        .mockResolvedValueOnce(UNAUTHORIZED)
        .mockResolvedValueOnce({ ok: true, value: "v" });

      await expect(
        callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
      ).resolves.toEqual({ ok: true, value: "v" });
      expect(call.mock.calls).toEqual([["access-1"], ["access-2"]]);
    });
  });

  it("renews a session near expiry before the first call", async () => {
    const secretStore = await storeWith({
      managedAuthSessionExpiresAt: "2026-07-21T12:01:00.000Z",
    });
    const { managedClientFactory } = refreshAnswering({
      ok: true,
      sessionToken: "access-2",
    });
    const call = jest.fn(async (): Promise<CallResult> => ({ ok: true, value: "v" }));

    await callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory });

    expect(call.mock.calls).toEqual([["access-2"]]);
  });

  it("never reports session_expired over a session established after the expiry clear", async () => {
    const secretStore = await storeWith({
      managedAuthSessionExpiresAt: "2026-07-21T12:01:00.000Z",
    });
    const write = secretStore.writeSyncSecrets.bind(secretStore);
    let established = false;
    jest.spyOn(secretStore, "writeSyncSecrets").mockImplementation(async (record) => {
      await write(record);
      if (!established && record.managedAuthSessionToken === null) {
        established = true;
        await writeNewManagedSession(
          secretStore,
          {
            ...record,
            managedAuthSessionToken: "access-other",
            managedAuthSessionExpiresAt: "2026-07-22T12:00:00.000Z",
            managedRefreshToken: "refresh-other",
          },
          readSyncWipeEpoch(),
        );
      }
    });
    const { managedClientFactory } = refreshAnswering(UNAUTHORIZED);
    const call = jest.fn(async (): Promise<CallResult> => ({ ok: true, value: "v" }));

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual({ ...UNAUTHORIZED, notSent: true });
    expect(call).not.toHaveBeenCalled();
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe("access-other");
  });

  it("never sends the call with a session established while its refresh ran", async () => {
    const secretStore = await storeWith({
      managedAuthSessionExpiresAt: "2026-07-21T12:01:00.000Z",
    });
    const refreshSession = jest.fn(async () => {
      const current = await secretStore.readSyncSecrets();
      await writeNewManagedSession(
        secretStore,
        {
          ...current!,
          managedAuthSessionToken: "access-other",
          managedAuthSessionExpiresAt: "2026-07-22T12:00:00.000Z",
          managedRefreshToken: "refresh-other",
        },
        readSyncWipeEpoch(),
      );
      return UNAUTHORIZED;
    });
    const managedClientFactory = () =>
      ({ refreshSession }) as unknown as ManagedCloudAPIClient;
    const call = jest.fn(async (): Promise<CallResult> => ({ ok: true, value: "v" }));

    await expect(
      callWithManagedSession(secretStore, call, { now: NOW, managedClientFactory }),
    ).resolves.toEqual({ ...UNAUTHORIZED, notSent: true });
    expect(call).not.toHaveBeenCalled();
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe("access-other");
  });
});
