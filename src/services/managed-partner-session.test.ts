import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import * as managedCloudAPIClient from "../sync/managed-cloud-api-client";
import type { ManagedCloudAPIClient } from "../sync/managed-cloud-api-client";
import { resetManagedSessionRefreshStateForTests } from "../sync/managed-session-refresh-service";
import type { SyncSecretsRecord } from "../sync/sync-contract";
import {
  acceptManagedPartnerInvite,
  issueManagedPartnerInvite,
  loadManagedPartnerAccess,
  revokeManagedPartnerGrant,
  revokeManagedPartnerInvite,
} from "./managed-partner-access-service";
import {
  loadManagedPartnerProjection,
  uploadManagedPartnerProjection,
} from "./managed-partner-share-service";

const OVERVIEW = { owned: { invites: [], grants: [] }, sharedWithMe: [] };

function createSecrets(
  overrides: Partial<SyncSecretsRecord> = {},
): SyncSecretsRecord {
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
    managedAuthSessionExpiresAt: new Date(
      Date.now() + 86_400_000,
    ).toISOString(),
    managedRefreshToken: "refresh-1",
    managedRefreshTokenExpiresAt: new Date(
      Date.now() + 90 * 86_400_000,
    ).toISOString(),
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
      refreshTokenExpiresAt: new Date(
        Date.now() + 90 * 86_400_000,
      ).toISOString(),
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
    const refreshSession = jest
      .fn()
      .mockResolvedValue(refreshedAuth("access-2"));
    stubClient({ getPartnerAccess, refreshSession });

    await expect(
      loadManagedPartnerAccess(secretStore, "managed"),
    ).resolves.toEqual({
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
        managedAuthSessionExpiresAt: new Date(
          Date.now() - 60_000,
        ).toISOString(),
      }),
    );
    const getPartnerAccess = jest
      .fn()
      .mockResolvedValue({ ok: true, overview: OVERVIEW });
    const refreshSession = jest
      .fn()
      .mockResolvedValue(refreshedAuth("access-2"));
    stubClient({ getPartnerAccess, refreshSession });

    await expect(
      loadManagedPartnerAccess(secretStore, "managed"),
    ).resolves.toEqual({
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

    await expect(
      loadManagedPartnerAccess(secretStore, "managed"),
    ).resolves.toEqual({
      ok: false,
      errorCode: "unauthorized",
    });
    expect(getPartnerAccess).toHaveBeenCalledTimes(1);
  });

  it("sends nothing outside managed mode or without a stored session", async () => {
    const empty = createSyncSecretStoreMock();
    const getPartnerAccess = jest.fn();
    stubClient({ getPartnerAccess });
    const notConnected = { ok: false, errorCode: "not_connected" };
    const partnerStore = {} as never;
    const upload = (store: typeof empty, mode: "managed" | "self_hosted") =>
      uploadManagedPartnerProjection(store, mode, {
        projection: {} as never,
        partnerShareSecretStore: partnerStore,
        listedSourceInviteID: "invite-1",
      });

    for (const mode of ["managed", "self_hosted"] as const) {
      await expect(loadManagedPartnerAccess(empty, mode)).resolves.toEqual(
        notConnected,
      );
      await expect(
        revokeManagedPartnerInvite(empty, mode, "i"),
      ).resolves.toEqual(notConnected);
      await expect(
        revokeManagedPartnerGrant(empty, mode, "g"),
      ).resolves.toEqual(notConnected);
      await expect(upload(empty, mode)).resolves.toEqual(notConnected);
      await expect(
        loadManagedPartnerProjection(empty, partnerStore, mode, {
          id: "grant-1",
        }),
      ).resolves.toEqual(notConnected);
    }
    const withSession = createSyncSecretStoreMock();
    await withSession.writeSyncSecrets(createSecrets());
    await expect(upload(withSession, "self_hosted")).resolves.toEqual(
      notConnected,
    );
    expect(getPartnerAccess).not.toHaveBeenCalled();
  });

  it("revokes an invite and a grant under the stored session", async () => {
    const secretStore = createSyncSecretStoreMock();
    await secretStore.writeSyncSecrets(createSecrets());
    const revokePartnerInvite = jest
      .fn()
      .mockResolvedValue({ ok: true, invite: { id: "i" } });
    const revokePartnerGrant = jest
      .fn()
      .mockResolvedValue({ ok: true, grant: { id: "g" } });
    stubClient({ revokePartnerInvite, revokePartnerGrant });

    await expect(
      revokeManagedPartnerInvite(secretStore, "managed", "i"),
    ).resolves.toEqual({
      ok: true,
      value: { id: "i" },
    });
    await expect(
      revokeManagedPartnerGrant(secretStore, "managed", "g"),
    ).resolves.toEqual({
      ok: true,
      value: { id: "g" },
    });
    expect(revokePartnerInvite).toHaveBeenCalledWith("access-1", "i");
    expect(revokePartnerGrant).toHaveBeenCalledWith("access-1", "g");
  });

  it("issues and accepts an invite under the stored session", async () => {
    const secretStore = createSyncSecretStoreMock();
    await secretStore.writeSyncSecrets(createSecrets());
    const issued = { invite: { id: "i" }, inviteToken: "t" };
    const issuePartnerInvite = jest
      .fn()
      .mockResolvedValue({ ok: true, result: issued });
    const acceptPartnerInvite = jest.fn().mockResolvedValue({
      ok: true,
      invite: { id: "i" },
      grant: { id: "g" },
    });
    stubClient({ issuePartnerInvite, acceptPartnerInvite });

    await expect(
      issueManagedPartnerInvite(secretStore, "managed", {
        accessLevel: "summary",
      }),
    ).resolves.toEqual({ ok: true, value: issued });
    await expect(
      acceptManagedPartnerInvite(secretStore, "managed", "t"),
    ).resolves.toEqual({
      ok: true,
      value: { invite: { id: "i" }, grant: { id: "g" } },
    });
    expect(issuePartnerInvite).toHaveBeenCalledWith("access-1", {
      accessLevel: "summary",
    });
    expect(acceptPartnerInvite).toHaveBeenCalledWith("access-1", "t");

    issuePartnerInvite.mockResolvedValue({ ok: false, errorCode: "generic" });
    acceptPartnerInvite.mockResolvedValue({ ok: false, errorCode: "generic" });
    await expect(
      issueManagedPartnerInvite(secretStore, "managed", {
        accessLevel: "summary",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "generic" });
    await expect(
      acceptManagedPartnerInvite(secretStore, "managed", "t"),
    ).resolves.toEqual({ ok: false, errorCode: "generic" });
  });

  it("answers not_connected when the session vanishes between the check and the call", async () => {
    const secretStore = createSyncSecretStoreMock();
    await secretStore.writeSyncSecrets(createSecrets());
    const real = secretStore.readSyncSecrets.bind(secretStore);
    let reads = 0;
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
      reads += 1;
      return reads === 1 ? real() : null;
    });
    const getPartnerAccess = jest.fn();
    stubClient({ getPartnerAccess });

    await expect(
      loadManagedPartnerAccess(secretStore, "managed"),
    ).resolves.toEqual({
      ok: false,
      errorCode: "not_connected",
    });
    expect(getPartnerAccess).not.toHaveBeenCalled();
  });

  it("answers unauthorized when a session without a refresh token is rejected", async () => {
    const secretStore = createSyncSecretStoreMock();
    await secretStore.writeSyncSecrets(
      createSecrets({ managedRefreshToken: null }),
    );
    const getPartnerAccess = jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "unauthorized" });
    stubClient({ getPartnerAccess });

    await expect(
      loadManagedPartnerAccess(secretStore, "managed"),
    ).resolves.toEqual({
      ok: false,
      errorCode: "unauthorized",
    });
  });
});
