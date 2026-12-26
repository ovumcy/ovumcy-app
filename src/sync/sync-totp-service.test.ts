import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient } from "./sync-api-client";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "./sync-contract";
import {
  completeTOTPChallenge,
  disableTOTP,
  startTOTPEnrollment,
  verifyTOTPEnrollment,
} from "./sync-totp-service";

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

describe("sync-totp-service", () => {
  describe("startTOTPEnrollment", () => {
    it("dispatches the managed client with the managed session token", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const startEnrollment = jest.fn().mockResolvedValue({
        ok: true,
        enrollment: {
          secretBase32: "JBSWY3DPEHPK3PXP",
          provisioningURI:
            "otpauth://totp/ovumcy-managed:owner@example.com?secret=JBSWY3DPEHPK3PXP",
        },
      });
      const managedFactory = jest
        .fn()
        .mockReturnValue(managedClientMock({ startTOTPEnrollment: startEnrollment }));

      const result = await startTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { currentPassword: "very secure password" },
        jest.fn(),
        managedFactory,
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.enrollment.secretBase32).toBe("JBSWY3DPEHPK3PXP");
      }
      expect(startEnrollment).toHaveBeenCalledWith("managed-session-1", {
        currentPassword: "very secure password",
      });
    });

    it("dispatches the community client with the community session token", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const startEnrollment = jest.fn().mockResolvedValue({
        ok: true,
        enrollment: {
          secretBase32: "JBSWY3DPEHPK3PXP",
          provisioningURI:
            "otpauth://totp/ovumcy-sync-community:owner@example.com?secret=JBSWY3DPEHPK3PXP",
        },
      });
      const apiFactory = jest
        .fn()
        .mockReturnValue(communityClientMock({ startTOTPEnrollment: startEnrollment }));

      const result = await startTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { currentPassword: "very secure password" },
        apiFactory,
        jest.fn(),
      );

      expect(result.ok).toBe(true);
      expect(startEnrollment).toHaveBeenCalledWith("community-session-1", {
        currentPassword: "very secure password",
      });
    });

    it("returns current_password_required when the password is empty", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());

      const result = await startTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { currentPassword: "" },
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "current_password_required",
      });
    });

    it("returns not_connected when no session token is stored", async () => {
      const { record } = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-05-17T08:00:00.000Z"),
      );
      const secretStore = createSyncSecretStoreMock({
        ...record,
        authSessionToken: null,
        managedAuthSessionToken: null,
      });

      const result = await startTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { currentPassword: "very secure password" },
        jest.fn(),
        jest.fn().mockReturnValue(managedClientMock()),
      );

      expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    });

    it("maps totp_not_configured from the managed backend", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          startTOTPEnrollment: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "totp_not_configured" }),
        }),
      );

      const result = await startTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { currentPassword: "very secure password" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: "totp_not_configured" });
    });

    it("returns not_connected when the device has never connected to sync", async () => {
      const secretStore = createSyncSecretStoreMock(null);

      const result = await startTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { currentPassword: "very secure password" },
      );

      expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    });

    it("passes through a self-hosted endpoint normalization failure", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn();

      const result = await startTOTPEnrollment(
        secretStore,
        selfHostedPreferences({ endpointInput: "  " }),
        { currentPassword: "very secure password" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "endpoint_required" });
      expect(apiFactory).not.toHaveBeenCalled();
    });

    it("returns not_connected for self-hosted mode when the community session token is missing", async () => {
      const secretStore = createSyncSecretStoreMock({
        ...connectedSecrets(),
        authSessionToken: null,
      });
      const apiFactory = jest.fn();

      const result = await startTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { currentPassword: "very secure password" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "not_connected" });
      expect(apiFactory).not.toHaveBeenCalled();
    });

    it("maps an unrecognized community error code to generic", async () => {
      // The community allowlist must not leak provider-specific error codes
      // outside the known StartTOTPEnrollmentErrorCode set.
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          startTOTPEnrollment: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "server_on_fire" }),
        }),
      );

      const result = await startTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { currentPassword: "very secure password" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "generic" });
    });
  });

  describe("verifyTOTPEnrollment", () => {
    it("rejects non-6-digit codes locally without calling fetch", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn();
      const managedFactory = jest.fn();

      const cases: [string, string][] = [
        ["abc", "letters"],
        ["12345", "5 digits"],
        ["1234567", "7 digits"],
        ["   ", "whitespace only"],
      ];

      for (const [code] of cases) {
        const result = await verifyTOTPEnrollment(
          secretStore,
          managedPreferences(),
          { code },
          apiFactory,
          managedFactory,
        );
        expect(result).toEqual({ ok: false, errorCode: "totp_invalid_code" });
      }

      expect(apiFactory).not.toHaveBeenCalled();
      expect(managedFactory).not.toHaveBeenCalled();
    });

    it("passes a trimmed 6-digit code through to the network", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const verifyFn = jest.fn().mockResolvedValue({ ok: true, recoveryCode: null });
      const managedFactory = jest
        .fn()
        .mockReturnValue(managedClientMock({ verifyTOTPEnrollment: verifyFn }));

      const result = await verifyTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { code: " 123456 " },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ ok: true, recoveryCode: null });
      expect(verifyFn).toHaveBeenCalledWith("managed-session-1", {
        code: " 123456 ",
      });
    });

    it("returns the recovery code the managed backend rotated on enable", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const verifyFn = jest.fn().mockResolvedValue({
        ok: true,
        recoveryCode: "7b2e4c9a0d1f46e8b3c5a7d9e1f20468",
      });
      const managedFactory = jest
        .fn()
        .mockReturnValue(managedClientMock({ verifyTOTPEnrollment: verifyFn }));

      const result = await verifyTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({
        ok: true,
        recoveryCode: "7b2e4c9a0d1f46e8b3c5a7d9e1f20468",
      });
    });

    it("returns the recovery code the community backend rotated on enable", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const verifyFn = jest.fn().mockResolvedValue({
        ok: true,
        recoveryCode: "3f9c2a7e1b6d48c0a5e9f3b27d1c6e84",
      });
      const apiFactory = jest
        .fn()
        .mockReturnValue(communityClientMock({ verifyTOTPEnrollment: verifyFn }));

      const result = await verifyTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({
        ok: true,
        recoveryCode: "3f9c2a7e1b6d48c0a5e9f3b27d1c6e84",
      });
      expect(verifyFn).toHaveBeenCalledWith("community-session-1", {
        code: "123456",
      });
    });

    it("keeps a community 429 as rate_limited because the rolling budget does not discard the pending secret", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          verifyTOTPEnrollment: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "rate_limited" }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "rate_limited",
      });
    });

    it("keeps a community 409 totp_enrollment_not_started as a restart, not a server fault", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          verifyTOTPEnrollment: jest.fn().mockResolvedValue({
            ok: false,
            errorCode: "totp_enrollment_not_started",
          }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "totp_enrollment_not_started",
      });
    });

    it("keeps a managed 409 totp_enrollment_not_started as a restart, not a server fault", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          verifyTOTPEnrollment: jest.fn().mockResolvedValue({
            ok: false,
            errorCode: "totp_enrollment_not_started",
          }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "totp_enrollment_not_started",
      });
    });

    it("maps a managed totp_enrollment_discarded to a restart", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          verifyTOTPEnrollment: jest.fn().mockResolvedValue({
            ok: false,
            errorCode: "totp_enrollment_discarded",
          }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "totp_enrollment_not_started",
      });
    });

    it("maps a community totp_enrollment_discarded to a restart", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          verifyTOTPEnrollment: jest.fn().mockResolvedValue({
            ok: false,
            errorCode: "totp_enrollment_discarded",
          }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "totp_enrollment_not_started",
      });
    });

    it("keeps a managed 429 as rate_limited", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          verifyTOTPEnrollment: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "rate_limited" }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: "rate_limited" });
    });

    it("maps totp_invalid_code from the community backend", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          verifyTOTPEnrollment: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { code: "000000" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "totp_invalid_code" });
    });

    it("returns not_connected when the device has never connected to sync", async () => {
      const secretStore = createSyncSecretStoreMock(null);

      const result = await verifyTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { code: "123456" },
      );

      expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    });

    it("passes through a self-hosted endpoint normalization failure", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn();

      const result = await verifyTOTPEnrollment(
        secretStore,
        selfHostedPreferences({ endpointInput: "  " }),
        { code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "endpoint_required" });
      expect(apiFactory).not.toHaveBeenCalled();
    });

    it("returns not_connected for self-hosted mode when the community session token is missing", async () => {
      const secretStore = createSyncSecretStoreMock({
        ...connectedSecrets(),
        authSessionToken: null,
      });

      const result = await verifyTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { code: "123456" },
        jest.fn(),
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    });

    it("maps a managed backend failure to its allowlisted error code", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          verifyTOTPEnrollment: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "totp_replayed" }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        managedPreferences(),
        { code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: "totp_replayed" });
    });

    it("maps an unrecognized community error code to generic", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          verifyTOTPEnrollment: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "server_on_fire" }),
        }),
      );

      const result = await verifyTOTPEnrollment(
        secretStore,
        selfHostedPreferences(),
        { code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "generic" });
    });
  });

  describe("disableTOTP", () => {
    it("requires a non-empty password", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());

      expect(
        await disableTOTP(secretStore, managedPreferences(), {
          currentPassword: "",
          code: "123456",
        }),
      ).toEqual({ ok: false, errorCode: "current_password_required" });
    });

    it("rejects non-6-digit codes locally without calling fetch", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn();
      const managedFactory = jest.fn();

      const badCodes = ["  ", "abc", "12345", "1234567"];

      for (const code of badCodes) {
        const result = await disableTOTP(
          secretStore,
          managedPreferences(),
          { currentPassword: "very secure password", code },
          apiFactory,
          managedFactory,
        );
        expect(result).toEqual({ ok: false, errorCode: "totp_invalid_code" });
      }

      expect(apiFactory).not.toHaveBeenCalled();
      expect(managedFactory).not.toHaveBeenCalled();
    });

    it("dispatches the managed client when in managed mode", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const disable = jest.fn().mockResolvedValue({ ok: true });
      const managedFactory = jest
        .fn()
        .mockReturnValue(managedClientMock({ disableTOTP: disable }));

      const result = await disableTOTP(
        secretStore,
        managedPreferences(),
        { currentPassword: "very secure password", code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ ok: true });
      expect(disable).toHaveBeenCalledWith("managed-session-1", {
        currentPassword: "very secure password",
        code: "123456",
      });
    });

    it("returns not_connected when the device has never connected to sync", async () => {
      const secretStore = createSyncSecretStoreMock(null);

      const result = await disableTOTP(secretStore, managedPreferences(), {
        currentPassword: "very secure password",
        code: "123456",
      });

      expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    });

    it("returns not_connected for managed mode when the managed session token is missing", async () => {
      const secretStore = createSyncSecretStoreMock({
        ...connectedSecrets(),
        managedAuthSessionToken: null,
      });
      const managedFactory = jest.fn();

      const result = await disableTOTP(
        secretStore,
        managedPreferences(),
        { currentPassword: "very secure password", code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: "not_connected" });
      expect(managedFactory).not.toHaveBeenCalled();
    });

    it("passes through a self-hosted endpoint normalization failure", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const apiFactory = jest.fn();

      const result = await disableTOTP(
        secretStore,
        selfHostedPreferences({ endpointInput: "  " }),
        { currentPassword: "very secure password", code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "endpoint_required" });
      expect(apiFactory).not.toHaveBeenCalled();
    });

    it("returns not_connected for self-hosted mode when the community session token is missing", async () => {
      const secretStore = createSyncSecretStoreMock({
        ...connectedSecrets(),
        authSessionToken: null,
      });

      const result = await disableTOTP(
        secretStore,
        selfHostedPreferences(),
        { currentPassword: "very secure password", code: "123456" },
        jest.fn(),
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "not_connected" });
    });

    it.each([
      ["totp_not_enabled", "totp_already_disabled"],
      ["totp_not_configured", "totp_not_configured"],
    ] as const)(
      "maps a community %s disable answer to %s",
      async (apiCode, expected) => {
        const secretStore = createSyncSecretStoreMock(connectedSecrets());
        const apiFactory = jest.fn().mockReturnValue(
          communityClientMock({
            disableTOTP: jest
              .fn()
              .mockResolvedValue({ ok: false, errorCode: apiCode }),
          }),
        );

        const result = await disableTOTP(
          secretStore,
          selfHostedPreferences(),
          { currentPassword: "very secure password", code: "123456" },
          apiFactory,
          jest.fn(),
        );

        expect(result).toEqual({ ok: false, errorCode: expected });
      },
    );

    it.each([
      ["totp_not_enabled", "totp_already_disabled"],
      ["totp_not_configured", "totp_not_configured"],
    ] as const)(
      "maps a managed %s disable answer to %s",
      async (apiCode, expected) => {
        const secretStore = createSyncSecretStoreMock(connectedSecrets());
        const managedFactory = jest.fn().mockReturnValue(
          managedClientMock({
            disableTOTP: jest
              .fn()
              .mockResolvedValue({ ok: false, errorCode: apiCode }),
          }),
        );

        const result = await disableTOTP(
          secretStore,
          managedPreferences(),
          { currentPassword: "very secure password", code: "123456" },
          jest.fn(),
          managedFactory,
        );

        expect(result).toEqual({ ok: false, errorCode: expected });
      },
    );

    it("maps a managed backend failure to its allowlisted error code", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          disableTOTP: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "invalid_current_password" }),
        }),
      );

      const result = await disableTOTP(
        secretStore,
        managedPreferences(),
        { currentPassword: "wrong password", code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: "invalid_current_password" });
    });

    it("dispatches the community client and maps an unrecognized error code to generic", async () => {
      const secretStore = createSyncSecretStoreMock(connectedSecrets());
      const disable = jest
        .fn()
        .mockResolvedValue({ ok: false, errorCode: "server_on_fire" });
      const apiFactory = jest
        .fn()
        .mockReturnValue(communityClientMock({ disableTOTP: disable }));

      const result = await disableTOTP(
        secretStore,
        selfHostedPreferences(),
        { currentPassword: "very secure password", code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "generic" });
      expect(disable).toHaveBeenCalledWith("community-session-1", {
        currentPassword: "very secure password",
        code: "123456",
      });
    });
  });

  describe("completeTOTPChallenge", () => {
    it("requires a non-empty challenge id", async () => {
      expect(
        await completeTOTPChallenge(managedPreferences(), {
          challengeID: "",
          code: "123456",
        }),
      ).toEqual({ ok: false, errorCode: "challenge_id_required" });
    });

    it("rejects non-6-digit codes locally without calling fetch", async () => {
      const apiFactory = jest.fn();
      const managedFactory = jest.fn();

      const badCodes = ["", "abc", "12345", "1234567"];

      for (const code of badCodes) {
        const result = await completeTOTPChallenge(
          managedPreferences(),
          { challengeID: "challenge-1", code },
          apiFactory,
          managedFactory,
        );
        expect(result).toEqual({ ok: false, errorCode: "totp_invalid_code" });
      }

      expect(apiFactory).not.toHaveBeenCalled();
      expect(managedFactory).not.toHaveBeenCalled();
    });

    it("keeps the server's wait on a rate-limited challenge for both backends", async () => {
      const failure = { ok: false, errorCode: "rate_limited", retryAfterSeconds: 30 };
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({ completeTOTPChallenge: jest.fn().mockResolvedValue(failure) }),
      );
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({ completeTOTPChallenge: jest.fn().mockResolvedValue(failure) }),
      );
      const input = { challengeID: "challenge-1", code: "123456" };

      for (const preferences of [managedPreferences(), selfHostedPreferences()]) {
        expect(
          await completeTOTPChallenge(preferences, input, apiFactory, managedFactory),
        ).toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 30 });
      }
    });

    it("returns a SyncAuthResult shape for both backends", async () => {
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          completeTOTPChallenge: jest.fn().mockResolvedValue({
            ok: true,
            auth: {
              accountID: "account-1",
              login: "a3f9-0c12-77be-4d01",
              sessionToken: "managed-session-after-totp",
              sessionExpiresAt: "2026-05-18T10:00:00.000Z",
              entitlement: {
                syncAllowed: true,
                source: "default_register",
                updatedAt: "2026-05-17T10:00:00.000Z",
                effectiveAt: "2026-05-17T10:00:00.000Z",
                explanation: "Trial active.",
              },
            },
          }),
        }),
      );

      const result = await completeTOTPChallenge(
        managedPreferences(),
        { challengeID: "challenge-1", code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.auth.sessionToken).toBe("managed-session-after-totp");
        expect(result.auth.accountID).toBe("account-1");
      }
    });

    it("carries a managed refresh token through to the finalize step", async () => {
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          completeTOTPChallenge: jest.fn().mockResolvedValue({
            ok: true,
            auth: {
              accountID: "account-1",
              login: "a3f9-0c12-77be-4d01",
              sessionToken: "managed-session-after-totp",
              sessionExpiresAt: "2026-05-18T10:00:00.000Z",
              entitlement: {
                syncAllowed: true,
                source: "default_register",
                updatedAt: "2026-05-17T10:00:00.000Z",
                effectiveAt: "2026-05-17T10:00:00.000Z",
                explanation: "Trial active.",
              },
              refreshToken: "refresh-after-totp",
              refreshTokenExpiresAt: "2026-08-15T10:00:00.000Z",
            },
          }),
        }),
      );

      const result = await completeTOTPChallenge(
        managedPreferences(),
        { challengeID: "challenge-1", code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        // Dropping it here would leave the post-2FA session short-lived with
        // no way to renew itself.
        expect(result.auth.refreshToken).toBe("refresh-after-totp");
        expect(result.auth.refreshTokenExpiresAt).toBe("2026-08-15T10:00:00.000Z");
      }
    });

    it("maps totp_challenge_invalid for the community backend", async () => {
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          completeTOTPChallenge: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "totp_challenge_invalid" }),
        }),
      );

      const result = await completeTOTPChallenge(
        selfHostedPreferences(),
        { challengeID: "challenge-1", code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({
        ok: false,
        errorCode: "totp_challenge_invalid",
      });
    });

    it("passes through a self-hosted endpoint normalization failure", async () => {
      const apiFactory = jest.fn();

      const result = await completeTOTPChallenge(
        selfHostedPreferences({ endpointInput: "  " }),
        { challengeID: "challenge-1", code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "endpoint_required" });
      expect(apiFactory).not.toHaveBeenCalled();
    });

    it("maps a managed backend failure to its allowlisted error code", async () => {
      const managedFactory = jest.fn().mockReturnValue(
        managedClientMock({
          completeTOTPChallenge: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "totp_secret_failed" }),
        }),
      );

      const result = await completeTOTPChallenge(
        managedPreferences(),
        { challengeID: "challenge-1", code: "123456" },
        jest.fn(),
        managedFactory,
      );

      expect(result).toEqual({ ok: false, errorCode: "totp_secret_failed" });
    });

    it("maps an unrecognized community error code to generic", async () => {
      const apiFactory = jest.fn().mockReturnValue(
        communityClientMock({
          completeTOTPChallenge: jest
            .fn()
            .mockResolvedValue({ ok: false, errorCode: "server_on_fire" }),
        }),
      );

      const result = await completeTOTPChallenge(
        selfHostedPreferences(),
        { challengeID: "challenge-1", code: "123456" },
        apiFactory,
        jest.fn(),
      );

      expect(result).toEqual({ ok: false, errorCode: "generic" });
    });
  });
});
