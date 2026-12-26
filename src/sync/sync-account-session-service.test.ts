import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient } from "./sync-api-client";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "./sync-contract";
import { describeSyncAccountTwoFactor } from "./sync-account-session-service";

function communityClientMock(
  overrides: Partial<SyncAPIClient> = {},
): SyncAPIClient {
  return {
    register: jest.fn(),
    login: jest.fn(),
    logout: jest.fn(),
    changePassword: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    regenerateRecoveryCode: jest.fn(),
    startTOTPEnrollment: jest.fn(),
    verifyTOTPEnrollment: jest.fn(),
    disableTOTP: jest.fn(),
    completeTOTPChallenge: jest.fn(),
    getCapabilities: jest.fn(),
    attachDevice: jest.fn(),
    getRecoveryKey: jest.fn(),
    putRecoveryKey: jest.fn(),
    getBlob: jest.fn(),
    putBlob: jest.fn(),
    getSession: jest.fn(),
    ...overrides,
  } as SyncAPIClient;
}

function managedClientMock(
  overrides: Partial<ManagedCloudAPIClient> = {},
): ManagedCloudAPIClient {
  return {
    register: jest.fn(),
    login: jest.fn(),
    logout: jest.fn(),
    getSession: jest.fn(),
    createSyncSession: jest.fn(),
    changePassword: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    regenerateRecoveryCode: jest.fn(),
    startTOTPEnrollment: jest.fn(),
    verifyTOTPEnrollment: jest.fn(),
    disableTOTP: jest.fn(),
    completeTOTPChallenge: jest.fn(),
    ...overrides,
  } as unknown as ManagedCloudAPIClient;
}

function connectedSecrets() {
  const { record } = createSyncSecretsRecord(
    "Pixel 7",
    new Date("2026-05-17T08:00:00.000Z"),
  );
  return {
    ...record,
    authSessionToken: "community-session-1",
    authSessionBaseURL: "https://192.168.1.20:8080",
    managedAuthSessionToken: "managed-session-1",
  };
}

function selfHostedPreferences(
  overrides: Partial<SyncPreferencesRecord> = {},
): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted",
    endpointInput: "192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
    preparedAt: "2026-05-17T08:00:00.000Z",
    ...overrides,
  };
}

function managedPreferences(): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed",
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
  };
}

describe("sync-account-session-service", () => {
  describe("describeSyncAccountTwoFactor", () => {
    it("returns null when the device has never connected to sync", async () => {
      const secretStore = createSyncSecretStoreMock(null);

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        managedPreferences(),
        jest.fn(),
        jest.fn(),
      );

      expect(result).toBeNull();
    });

    it("returns null for managed mode when no managed session token is stored", async () => {
      const secretStore = createSyncSecretStoreMock({
        ...connectedSecrets(),
        managedAuthSessionToken: null,
      });
      const managedFactory = jest.fn();

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        managedPreferences(),
        jest.fn(),
        managedFactory,
      );

      expect(result).toBeNull();
      expect(managedFactory).not.toHaveBeenCalled();
    });

    it("renews a rejected managed session and reads the status with the renewed token", async () => {
      const secretStore = createSyncSecretStoreMock({
        ...connectedSecrets(),
        managedRefreshToken: "refresh-1",
        managedRefreshTokenExpiresAt: "2099-10-19T12:00:00.000Z",
      });
      const getSession = jest
        .fn()
        .mockResolvedValueOnce({ ok: false, errorCode: "unauthorized" })
        .mockResolvedValueOnce({
          ok: true,
          session: { twoFactorEnabled: true, login: "a3f9-0c12-77be-4d01" },
        });
      const refreshSession = jest.fn().mockResolvedValue({
        ok: true,
        auth: {
          accountID: "acct-1",
          login: "a3f9-0c12-77be-4d01",
          sessionToken: "managed-session-2",
          sessionExpiresAt: "2099-01-02T00:00:00.000Z",
          refreshToken: "refresh-2",
          refreshTokenExpiresAt: "2099-02-02T00:00:00.000Z",
          entitlement: {},
        },
      });
      const managedFactory = jest
        .fn()
        .mockReturnValue(managedClientMock({ getSession, refreshSession }));

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        managedPreferences(),
        jest.fn(),
        managedFactory,
      );

      expect(refreshSession).toHaveBeenCalledTimes(1);
      expect(getSession).toHaveBeenLastCalledWith("managed-session-2");
      expect(result).toEqual({
        twoFactorEnabled: true,
        accountLogin: "a3f9-0c12-77be-4d01",
      });
    });

    it("reports the managed session's two-factor state", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const getSession = jest
        .fn()
        .mockResolvedValue({
          ok: true,
          session: { twoFactorEnabled: true, login: "a3f9-0c12-77be-4d01" },
        });
      const managedFactory = jest
        .fn()
        .mockReturnValue(managedClientMock({ getSession }));

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        managedPreferences(),
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({
        twoFactorEnabled: true,
        accountLogin: "a3f9-0c12-77be-4d01",
      });
      expect(getSession).toHaveBeenCalledWith("managed-session-1");
    });

    it("reports a null accountLogin when the managed session carries an empty login", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const getSession = jest
        .fn()
        .mockResolvedValue({
          ok: true,
          session: { twoFactorEnabled: false, login: "" },
        });
      const managedFactory = jest
        .fn()
        .mockReturnValue(managedClientMock({ getSession }));

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        managedPreferences(),
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ twoFactorEnabled: false, accountLogin: null });
    });

    it("returns null when the managed session lookup fails", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          getSession: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
        }),
      );

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        managedPreferences(),
        jest.fn(),
        managedFactory,
      );

      expect(result).toBeNull();
    });

    it.each([
      ["managed", managedPreferences()],
      ["self-hosted", selfHostedPreferences()],
    ])("reports a held password reset of the %s account", async (_mode, preferences) => {
      const pendingPasswordReset = { effectiveAt: "2026-12-24T10:00:00Z" };
      const factory = jest.fn().mockReturnValue({
        getSession: jest.fn().mockResolvedValue({
          ok: true,
          session: { twoFactorEnabled: true, login: "", pendingPasswordReset },
        }),
      });
      await expect(
        describeSyncAccountTwoFactor(
          createSyncSecretStoreMock(connectedSecrets()),
          preferences,
          factory,
          factory,
        ),
      ).resolves.toEqual({
        twoFactorEnabled: true,
        accountLogin: null,
        pendingPasswordReset,
      });
    });

    it("returns null for self-hosted mode with an unparseable endpoint", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn();

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        selfHostedPreferences({ endpointInput: "  " }),
        apiFactory,
        jest.fn(),
      );

      expect(result).toBeNull();
      expect(apiFactory).not.toHaveBeenCalled();
    });

    it("returns null for self-hosted mode when no community session token is stored", async () => {
      const secretStore = createSyncSecretStoreMock({
        ...connectedSecrets(),
        authSessionToken: null,
      });
      const apiFactory = jest.fn();

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        selfHostedPreferences(),
        apiFactory,
        jest.fn(),
      );

      expect(result).toBeNull();
      expect(apiFactory).not.toHaveBeenCalled();
    });

    it("reports the self-hosted session's two-factor state", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const getSession = jest
        .fn()
        .mockResolvedValue({ ok: true, session: { twoFactorEnabled: false } });
      const apiFactory = jest
        .fn()
        .mockReturnValue(communityClientMock({ getSession }));

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        selfHostedPreferences(),
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ twoFactorEnabled: false, accountLogin: null });
      expect(getSession).toHaveBeenCalledWith("community-session-1");
    });

    it("returns null when the self-hosted session lookup fails", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          getSession: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
        }),
      );

      const result = await describeSyncAccountTwoFactor(
        secretStore,
        selfHostedPreferences(),
        apiFactory,
        jest.fn(),
      );

      expect(result).toBeNull();
    });
  });
});
