import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import * as managedCloudAPIClient from "../sync/managed-cloud-api-client";
import type { ManagedCloudAPIClient } from "../sync/managed-cloud-api-client";
import { resetManagedSessionRefreshStateForTests } from "../sync/managed-session-refresh-service";
import type { SyncSecretsRecord } from "../sync/sync-contract";
import { loadManagedPartnerAccess } from "./managed-partner-access-service";

const OVERVIEW = { owned: { invites: [], grants: [] }, sharedWithMe: [] };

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
    managedAuthSessionExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    managedRefreshToken: "refresh-1",
    managedRefreshTokenExpiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
    ...overrides,
  };
}

function stubClient(client: Partial<ManagedCloudAPIClient>) {
  jest
    .spyOn(managedCloudAPIClient, "createManagedCloudAPIClient")
    .mockReturnValue(client as ManagedCloudAPIClient);
}

function refreshedAuth(sessionToken: string) {
  return {
    ok: true as const,
    auth: {
      accountID: "acct-1",
      login: "a3f9-0c12-77be-4d01",
      sessionToken,
      sessionExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      entitlement: {
        syncAllowed: true,
        source: "trial",
        updatedAt: "2026-07-21T12:00:00.000Z",
        effectiveAt: "2026-07-21T12:00:00.000Z",
        explanation: "",
      },
      refreshToken: "refresh-2",
      refreshTokenExpiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
    },
  };
}

describe("partner calls under a managed session", () => {
  beforeEach(() => {
    resetManagedSessionRefreshStateForTests();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renews a rejected access token and retries the partner call once", async () => {
    const secretStore = createSyncSecretStoreMock();
    await secretStore.writeSyncSecrets(createSecrets());
    const getPartnerAccess = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, errorCode: "unauthorized" })
      .mockResolvedValueOnce({ ok: true, overview: OVERVIEW });
    const refreshSession = jest.fn().mockResolvedValue(refreshedAuth("access-2"));
    stubClient({ getPartnerAccess, refreshSession });

    await expect(loadManagedPartnerAccess(secretStore, "managed")).resolves.toEqual({
      ok: true,
      value: OVERVIEW,
    });

    expect(getPartnerAccess.mock.calls.map((call) => call[0])).toEqual([
      "access-1",
      "access-2",
    ]);
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("renews an access token past its lifetime before the partner call", async () => {
    const secretStore = createSyncSecretStoreMock();
    await secretStore.writeSyncSecrets(
      createSecrets({
        managedAuthSessionExpiresAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    );
    const getPartnerAccess = jest.fn().mockResolvedValue({ ok: true, overview: OVERVIEW });
    const refreshSession = jest.fn().mockResolvedValue(refreshedAuth("access-2"));
    stubClient({ getPartnerAccess, refreshSession });

    await expect(loadManagedPartnerAccess(secretStore, "managed")).resolves.toEqual({
      ok: true,
      value: OVERVIEW,
    });

    expect(getPartnerAccess).toHaveBeenCalledTimes(1);
    expect(getPartnerAccess).toHaveBeenCalledWith("access-2");
  });

  it("answers unauthorized once the refresh token itself is refused", async () => {
    const secretStore = createSyncSecretStoreMock();
    await secretStore.writeSyncSecrets(createSecrets());
    const getPartnerAccess = jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "unauthorized" });
    const refreshSession = jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "unauthorized" });
    stubClient({ getPartnerAccess, refreshSession });

    await expect(loadManagedPartnerAccess(secretStore, "managed")).resolves.toEqual({
      ok: false,
      errorCode: "unauthorized",
    });
    expect(getPartnerAccess).toHaveBeenCalledTimes(1);
  });
});
