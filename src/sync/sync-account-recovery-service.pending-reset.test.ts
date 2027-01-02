import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import {
  cancelPendingPasswordReset,
  isSyncSessionOver,
  requestSyncPasswordReset,
  resetSyncAccountPassword,
} from "./sync-account-recovery-service";
import type { SyncAPIClient } from "./sync-api-client";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "./sync-contract";
import { advanceSyncWipeEpoch } from "./sync-wipe-epoch";

jest.mock("./app-wipe-scope-secret-stores", () => ({
  certPinStore: {},
  entitlementTokenStore: {
    clearEntitlementToken: jest.fn().mockResolvedValue(undefined),
  },
}));

const NEW_CODE = "fresh1234fresh1234fresh1234fresh";
const PENDING = { effectiveAt: "2026-12-24T10:00:00Z" };
const MODES = ["managed", "self_hosted"] as const;
type Mode = (typeof MODES)[number];

function preferencesFor(mode: Mode): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "managed" ? "" : "192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
  };
}

function connectedSecrets() {
  const { record } = createSyncSecretsRecord(
    "Pixel 7",
    new Date("2026-03-20T08:00:00.000Z"),
  );
  return {
    ...record,
    authSessionToken: "community-session-1",
    authSessionBaseURL: "https://192.168.1.20:8080",
    managedAuthSessionToken: "managed-session-1",
  };
}

// The factory of the other mode must never be asked for a client.
function factories(mode: Mode, client: Record<string, jest.Mock>) {
  const used = jest.fn().mockReturnValue(client);
  const unused = jest.fn(() => {
    throw new Error("wrong server");
  });
  return mode === "managed"
    ? ([
        unused as unknown as () => SyncAPIClient,
        used as unknown as () => ManagedCloudAPIClient,
      ] as const)
    : ([
        used as unknown as () => SyncAPIClient,
        unused as unknown as () => ManagedCloudAPIClient,
      ] as const);
}

describe.each(MODES)("held password reset (%s)", (mode) => {
  const preferences = preferencesFor(mode);
  const reset = (
    client: Record<string, jest.Mock>,
    input: { code?: string } = {},
    storage = createLocalAppStorageMock(),
    secretStore = createSyncSecretStoreMock(connectedSecrets()),
  ) =>
    resetSyncAccountPassword(
      storage,
      secretStore,
      preferences,
      {
        login: "owner@example.com",
        resetToken: "reset-token-1",
        newPassword: "new password 12345",
        ...input,
      },
      ...factories(mode, client),
    );

  it("passes on that a code is needed for an immediate reset", async () => {
    const forgotPassword = jest.fn().mockResolvedValue({
      ok: true,
      result: {
        resetToken: "reset-token-1",
        resetTokenExpiresAt: "2026-12-22T10:15:00Z",
        totpRequiredForImmediateReset: true,
      },
    });
    await expect(
      requestSyncPasswordReset(
        preferences,
        { login: "a3f9-0c12-77be-4d01", recoveryCode: NEW_CODE },
        ...factories(mode, { forgotPassword }),
      ),
    ).resolves.toMatchObject({ ok: true, totpRequiredForImmediateReset: true });
  });

  it("keeps this device signed in while the reset waits", async () => {
    const storage = createLocalAppStorageMock();
    const secrets = connectedSecrets();
    const secretStore = createSyncSecretStoreMock(secrets);
    const getSession = jest.fn();
    const result = await reset(
      {
        resetPassword: jest.fn().mockResolvedValue({
          ok: true,
          result: { recoveryCode: NEW_CODE, pending: PENDING },
        }),
        getSession,
      },
      {},
      storage,
      secretStore,
    );

    expect(result).toEqual({
      ok: true,
      recoveryCode: NEW_CODE,
      preferences,
      signedOut: false,
      pending: PENDING,
    });
    expect(getSession).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(secrets);
  });

  it("returns the wiped preferences when local data was cleared during a held reset", async () => {
    const storage = createLocalAppStorageMock();
    const wiped = createDefaultSyncPreferencesRecord();
    (storage.readSyncPreferencesRecord as jest.Mock).mockResolvedValue(wiped);
    const result = await reset(
      {
        resetPassword: jest.fn(async () => {
          advanceSyncWipeEpoch();
          return {
            ok: true,
            result: { recoveryCode: NEW_CODE, pending: PENDING },
          };
        }),
      },
      {},
      storage,
    );
    expect(result).toMatchObject({ ok: true, preferences: wiped });
  });

  it.each([
    ["is empty", () => Promise.resolve(null)],
    ["cannot be read", () => Promise.reject(new Error("locked"))],
  ])("still returns the held code when the wiped record %s", async (_case, read) => {
    const storage = createLocalAppStorageMock();
    (storage.readSyncPreferencesRecord as jest.Mock).mockImplementation(read);
    const resetPassword = jest.fn(async () => {
      advanceSyncWipeEpoch();
      return { ok: true, result: { recoveryCode: NEW_CODE, pending: PENDING } };
    });
    await expect(reset({ resetPassword }, {}, storage)).resolves.toMatchObject({
      ok: true,
      recoveryCode: NEW_CODE,
      preferences,
    });
  });

  it("sends the trimmed code, and no code field when none is given", async () => {
    const resetPassword = jest.fn().mockResolvedValue({
      ok: false,
      errorCode: "totp_replayed",
    });
    await expect(reset({ resetPassword }, { code: " 123456 " })).resolves.toEqual({
      ok: false,
      errorCode: "totp_replayed",
    });
    await reset({ resetPassword }, { code: "  " });
    expect(resetPassword.mock.calls.map(([body]) => body)).toEqual([
      {
        resetToken: "reset-token-1",
        newPassword: "new password 12345",
        code: "123456",
      },
      { resetToken: "reset-token-1", newPassword: "new password 12345" },
    ]);
  });

  it("refuses a malformed code before spending the reset token", async () => {
    const resetPassword = jest.fn();
    await expect(reset({ resetPassword }, { code: "12ab" })).resolves.toEqual({
      ok: false,
      errorCode: "totp_invalid_code",
    });
    expect(resetPassword).not.toHaveBeenCalled();
  });
});

describe.each(MODES)("cancelPendingPasswordReset (%s)", (mode) => {
  const preferences = preferencesFor(mode);
  const input = { currentPassword: "current password", code: " 123456 " };
  const storageOf = (stored: Mode) =>
    createLocalAppStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(preferencesFor(stored)),
    });
  const cancel = (
    call: jest.Mock,
    overrides: Partial<typeof input> = {},
    storage = storageOf(mode),
    secretStore = createSyncSecretStoreMock(connectedSecrets()),
  ) =>
    cancelPendingPasswordReset(
      storage,
      secretStore,
      preferences,
      { ...input, ...overrides },
      ...factories(mode, { cancelPendingPasswordReset: call }),
    );
  const accepted = () =>
    jest
      .fn()
      .mockResolvedValue(
        mode === "managed" ? { ok: true } : { ok: true, recoveryCode: NEW_CODE },
      );

  it("signs this device out and returns the new code only where the server gives one", async () => {
    const call = accepted();
    const secretStore = createSyncSecretStoreMock(connectedSecrets());
    const result = await cancel(call, {}, storageOf(mode), secretStore);

    expect(call.mock.calls).toEqual([
      mode === "managed"
        ? ["managed-session-1", { currentPassword: "current password" }]
        : [
            "community-session-1",
            { currentPassword: "current password", code: "123456" },
          ],
    ]);
    expect(result).toEqual({
      ok: true,
      recoveryCode: mode === "managed" ? null : NEW_CODE,
      preferences: expect.objectContaining({ setupStatus: "local_ready" }),
      signedOut: true,
    });
    expect((await secretStore.readSyncSecrets())?.authSessionToken).toBeNull();
  });

  it("signs nothing out when the sync mode changed while the cancel ran", async () => {
    const other = mode === "managed" ? "self_hosted" : "managed";
    const secrets = connectedSecrets();
    const secretStore = createSyncSecretStoreMock(secrets);
    await expect(
      cancel(accepted(), {}, storageOf(other), secretStore),
    ).resolves.toMatchObject({
      ok: true,
      preferences: preferencesFor(other),
      signedOut: false,
    });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(secrets);
  });

  it("still reports the cancel when the local sign-out fails", async () => {
    const storage = storageOf(mode);
    (storage.writeSyncPreferencesRecord as jest.Mock).mockRejectedValue(
      new Error("disk full"),
    );
    await expect(cancel(accepted(), {}, storage)).resolves.toMatchObject({
      ok: true,
      signedOut: false,
      sessionRevoked: true,
    });
  });

  it.each([
    ["invalid_current_password", "invalid_current_password"],
    ["no_pending_password_reset", "no_pending_password_reset"],
    ["rate_limited", "rate_limited"],
    ["app_update_required", "app_update_required"],
    ["network_failed", "response_lost"],
    ["invalid_response", "response_lost"],
  ])("maps %s to %s and stays signed in", async (errorCode, expected) => {
    const secrets = connectedSecrets();
    const secretStore = createSyncSecretStoreMock(secrets);
    await expect(
      cancel(
        jest.fn().mockResolvedValue({ ok: false, errorCode }),
        {},
        createLocalAppStorageMock(),
        secretStore,
      ),
    ).resolves.toEqual({ ok: false, errorCode: expected });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(secrets);
  });

  // With no refresh token the managed wrapper turns the 401 into an expiry.
  it("reports a session the server no longer accepts", async () => {
    await expect(
      cancel(
        jest.fn().mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
      ),
    ).resolves.toEqual({ ok: false, errorCode: "unauthorized" });
  });

  it("asks for the password and a session before any call", async () => {
    const call = jest.fn();
    await expect(cancel(call, { currentPassword: "" })).resolves.toEqual({
      ok: false,
      errorCode: "current_password_required",
    });
    await expect(
      cancel(call, {}, createLocalAppStorageMock(), createSyncSecretStoreMock()),
    ).resolves.toEqual({ ok: false, errorCode: "not_connected" });
    expect(call).not.toHaveBeenCalled();
  });
});

describe("whether a session is over after a failed read", () => {
  const read = (mode: Mode, secrets: object, answer?: object) => {
    const getSession = jest.fn().mockResolvedValue(answer);
    const over = isSyncSessionOver(
      createSyncSecretStoreMock({ ...connectedSecrets(), ...secrets }),
      preferencesFor(mode),
      factories(mode, { getSession })[0],
    );
    return { over, getSession };
  };

  it.each([
    ["its credentials were cleared", null, true],
    ["its credentials still stand", "managed-session-1", false],
  ])("Ovumcy Cloud: %s", async (_name, managedAuthSessionToken, expected) => {
    await expect(read("managed", { managedAuthSessionToken }).over).resolves.toBe(
      expected,
    );
  });

  it.each([
    ["refused", { ok: false, errorCode: "unauthorized" }, true],
    ["not reached", { ok: false, errorCode: "network_failed" }, false],
    ["accepted", { ok: true, session: {} }, false],
  ])("a self-hosted server: %s", async (_name, answer, expected) => {
    await expect(read("self_hosted", {}, answer).over).resolves.toBe(expected);
  });

  it("Ovumcy Cloud needs no server client for it", async () => {
    await expect(
      isSyncSessionOver(
        createSyncSecretStoreMock(connectedSecrets()),
        preferencesFor("managed"),
      ),
    ).resolves.toBe(false);
  });

  it("a self-hosted session that is not stored is over, with no call", async () => {
    const { over, getSession } = read("self_hosted", { authSessionToken: null });
    await expect(over).resolves.toBe(true);
    expect(getSession).not.toHaveBeenCalled();
  });
});

describe("the session of an Ovumcy Cloud cancel", () => {
  const cancelWith = (
    secretStore: ReturnType<typeof createSyncSecretStoreMock>,
    client: Record<string, jest.Mock>,
  ) =>
    cancelPendingPasswordReset(
      createLocalAppStorageMock(),
      secretStore,
      preferencesFor("managed"),
      { currentPassword: "current password" },
      ...factories("managed", client),
    );

  it("does not call a session ended when only its renewal failed", async () => {
    const secretStore = createSyncSecretStoreMock({
      ...connectedSecrets(),
      managedRefreshToken: "refresh-1",
      managedRefreshTokenExpiresAt: "2099-10-19T12:00:00.000Z",
    });
    await expect(
      cancelWith(secretStore, {
        cancelPendingPasswordReset: jest
          .fn()
          .mockResolvedValue({ ok: false, errorCode: "unauthorized" }),
        refreshSession: jest
          .fn()
          .mockResolvedValue({ ok: false, errorCode: "network_failed" }),
      }),
    ).resolves.toEqual({ ok: false, errorCode: "generic" });
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
      "managed-session-1",
    );
  });

  it("asks to sign in when the session went away before the call", async () => {
    const secretStore = createSyncSecretStoreMock();
    jest
      .spyOn(secretStore, "readSyncSecrets")
      .mockResolvedValueOnce(connectedSecrets());
    const call = jest.fn();
    await expect(
      cancelWith(secretStore, { cancelPendingPasswordReset: call }),
    ).resolves.toEqual({ ok: false, errorCode: "not_connected" });
    expect(call).not.toHaveBeenCalled();
  });
});

describe("the code a self-hosted cancel needs", () => {
  it.each([
    [undefined, "totp_code_required"],
    ["", "totp_code_required"],
    ["12ab", "totp_invalid_code"],
  ])("refuses %j before any call", async (code, errorCode) => {
    const call = jest.fn();
    await expect(
      cancelPendingPasswordReset(
        createLocalAppStorageMock(),
        createSyncSecretStoreMock(connectedSecrets()),
        preferencesFor("self_hosted"),
        {
          currentPassword: "current password",
          ...(code === undefined ? {} : { code }),
        },
        ...factories("self_hosted", { cancelPendingPasswordReset: call }),
      ),
    ).resolves.toEqual({ ok: false, errorCode });
    expect(call).not.toHaveBeenCalled();
  });

  it.each(["totp_invalid_code", "totp_replayed", "totp_not_configured"])(
    "passes on %s",
    async (errorCode) => {
      await expect(
        cancelPendingPasswordReset(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(connectedSecrets()),
          preferencesFor("self_hosted"),
          { currentPassword: "current password", code: "123456" },
          ...factories("self_hosted", {
            cancelPendingPasswordReset: jest
              .fn()
              .mockResolvedValue({ ok: false, errorCode }),
          }),
        ),
      ).resolves.toEqual({ ok: false, errorCode });
    },
  );
});
