import { createSyncSecretsRecord } from "../security/sync-crypto";
import type { MarkedWipeStores } from "../services/interrupted-wipe-service";
import { acceptedPassword } from "../test/accepted-password";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { deleteOvumcyAccount, isDeleteOutcomeUnknown } from "./account-deletion-service";
import type { ManagedCloudAPIClient, ManagedCloudAPIErrorCode } from "./managed-cloud-api-client";
import {
  clearPendingManagedRecoveryRotation,
  prepareManagedRecoveryRotationCandidate,
  rotateManagedRecoveryPhrase,
} from "./managed-recovery-rotation-service";
import { resetManagedSessionRefreshStateForTests } from "./managed-session-refresh-service";
import {
  cancelPendingPasswordReset,
  changeSyncAccountPassword,
  regenerateSyncAccountRecoveryCode,
  resetSyncAccountPassword,
} from "./sync-account-recovery-service";
import {
  connectSyncAccount,
  recoverSyncAccess,
  upgradeGuestPartnerAccount,
} from "./sync-client-service";
import { createDefaultSyncPreferencesRecord, type SyncPreferencesRecord } from "./sync-contract";
import { SYNC_PROOF_ERROR_CODES } from "./sync-proof-error";
import { disableTOTP, startTOTPEnrollment } from "./sync-totp-service";

// What each service makes of a refused or lost proof in Ovumcy Cloud. The same for an own
// server: `sync-proof-error.test.ts`.

const NOW = new Date("2026-03-20T08:00:00.000Z");
// A refused deletion does not come to them.
const NEVER_WIPED = {} as MarkedWipeStores;
const LOGIN = "a3f9-0c12-77be-4d01";
const PASSWORD = "seven quiet lanterns";
const NEW_PASSWORD = "nine loud harbours";
const TYPED = { login: LOGIN, password: PASSWORD };
const STEP_UP = { currentPassword: PASSWORD, code: "123456" };
const preferences: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "managed",
  accountId: "account-1",
  deviceLabel: "Pixel 7",
  setupStatus: "connected",
};
const session = { ok: true, session: { accountID: "account-1", login: LOGIN } };
const noOwnServer = () => {
  throw new Error("the cloud's account was taken to an own server");
};

function phone(answers: Partial<Record<keyof ManagedCloudAPIClient, unknown>>) {
  const { record, recoveryPhrase } = createSyncSecretsRecord("Pixel 7", NOW);
  const client = Object.fromEntries(
    Object.entries({ getSession: session, ...answers }).map(([method, answer]) => [
      method,
      jest.fn().mockResolvedValue(answer),
    ]),
  ) as unknown as jest.Mocked<ManagedCloudAPIClient>;
  return {
    client,
    connect: () => client,
    recoveryPhrase,
    secretStore: createSyncSecretStoreMock({ ...record, managedAuthSessionToken: "session-1" }),
    storage: createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
    }),
  };
}

type Phone = ReturnType<typeof phone>;
type Outcome = { ok: boolean; errorCode?: string };
type Action = {
  method: keyof ManagedCloudAPIClient;
  run: (phone: Phone) => Promise<Outcome>;
  /** What `proof_used` is called here, where it has a name of its own. */
  mayBeDone?: string;
  /** What a lost answer is called, and a request that was never sent. */
  lost: string;
  unsent: string;
};

const signIn = ({ storage, secretStore, connect }: Phone, mode: "login" | "register") =>
  connectSyncAccount(storage, secretStore, preferences, TYPED, mode, NOW, noOwnServer, connect, {
    confirmAccountKeyReplacement: async () => true,
  });
const changePassword = ({ secretStore, connect }: Phone, newPassword = NEW_PASSWORD) =>
  changeSyncAccountPassword(
    secretStore,
    preferences,
    { currentPassword: PASSWORD, newPassword },
    noOwnServer,
    connect,
  );
const remove = ({ storage, secretStore, connect }: Phone, signal?: AbortSignal) =>
  deleteOvumcyAccount(
    storage,
    secretStore,
    NEVER_WIPED,
    preferences,
    STEP_UP,
    noOwnServer,
    connect,
    undefined,
    { signal },
  );

// Every way in which the app proves or sets a password in Ovumcy Cloud, but for the
// permission of protocol 2.
const ACTIONS: Record<string, Action> = {
  "a sign-in": {
    method: "login",
    run: (p) => signIn(p, "login"),
    lost: "network_failed",
    unsent: "network_failed",
  },
  "a registration": {
    method: "register",
    run: (p) => signIn(p, "register"),
    lost: "managed_registration_unconfirmed",
    unsent: "network_failed",
  },
  "a sign-in with the recovery phrase": {
    method: "login",
    run: ({ storage, secretStore, connect, recoveryPhrase }) =>
      recoverSyncAccess(
        storage,
        secretStore,
        preferences,
        TYPED,
        recoveryPhrase,
        NOW,
        noOwnServer,
        connect,
      ),
    lost: "network_failed",
    unsent: "network_failed",
  },
  "the upgrade of a guest": {
    method: "upgradeGuestAccount",
    run: ({ storage, secretStore, connect }) =>
      upgradeGuestPartnerAccount(
        storage,
        secretStore,
        preferences,
        { password: acceptedPassword(NEW_PASSWORD) },
        connect,
        NOW,
        { confirmAccountKeyReplacement: async () => true },
      ),
    lost: "network_failed",
    unsent: "network_failed",
  },
  "a password change": {
    method: "changePassword",
    run: (p) => changePassword(p),
    lost: "network_failed",
    unsent: "network_failed",
  },
  "a reset": {
    method: "resetPassword",
    run: ({ storage, secretStore, connect }) =>
      resetSyncAccountPassword(
        storage,
        secretStore,
        preferences,
        { login: LOGIN, resetToken: "token-1", newPassword: NEW_PASSWORD },
        noOwnServer,
        connect,
      ),
    lost: "network_failed",
    unsent: "network_failed",
  },
  "the cancel of a reset": {
    method: "cancelPendingPasswordReset",
    run: ({ storage, secretStore, connect }) =>
      cancelPendingPasswordReset(storage, secretStore, preferences, STEP_UP, noOwnServer, connect),
    mayBeDone: "response_lost",
    lost: "response_lost",
    unsent: "generic",
  },
  "a new recovery code": {
    method: "regenerateRecoveryCode",
    run: ({ storage, secretStore, connect }) =>
      regenerateSyncAccountRecoveryCode(
        storage,
        secretStore,
        preferences,
        STEP_UP,
        noOwnServer,
        connect,
      ),
    lost: "network_failed",
    unsent: "network_failed",
  },
  "a new recovery phrase": {
    method: "replaceRecoveryKey",
    run: async ({ secretStore, connect }) => {
      await prepareManagedRecoveryRotationCandidate(secretStore);
      return rotateManagedRecoveryPhrase(secretStore, STEP_UP, NOW, connect);
    },
    mayBeDone: "rotation_unconfirmed",
    lost: "rotation_unconfirmed",
    unsent: "generic",
  },
  "two-factor on": {
    method: "startTOTPEnrollment",
    run: ({ secretStore, connect }) =>
      startTOTPEnrollment(secretStore, preferences, STEP_UP, noOwnServer, connect),
    lost: "network_failed",
    unsent: "network_failed",
  },
  "two-factor off": {
    method: "disableTOTP",
    run: ({ secretStore, connect }) =>
      disableTOTP(secretStore, preferences, STEP_UP, noOwnServer, connect),
    lost: "network_failed",
    unsent: "network_failed",
  },
  "the deletion of the account": {
    method: "deleteAccount",
    run: (p) => remove(p),
    lost: "network_failed",
    unsent: "network_failed",
  },
};

beforeEach(() => {
  resetManagedSessionRefreshStateForTests();
  clearPendingManagedRecoveryRotation();
});

describe.each(Object.entries(ACTIONS))("%s", (_, { method, run, mayBeDone, lost, unsent }) => {
  it.each(SYNC_PROOF_ERROR_CODES)("hands on %s and leaves the phone as it was", async (errorCode) => {
    const at = phone({ [method]: { ok: false, errorCode, notSent: true } });
    const before = await at.secretStore.readSyncSecrets();

    const result = await run(at);

    expect(at.client[method]).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      ok: false,
      errorCode: errorCode === "proof_used" ? (mayBeDone ?? errorCode) : errorCode,
    });
    expect(await at.secretStore.readSyncSecrets()).toEqual(before);
    expect(at.storage.clearAllLocalData).not.toHaveBeenCalled();
    expect(at.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("tells a lost answer from a request that was never sent", async () => {
    const failure = { ok: false, errorCode: "network_failed" };
    expect(await run(phone({ [method]: failure }))).toMatchObject({ errorCode: lost });
    expect(await run(phone({ [method]: { ...failure, notSent: true } }))).toMatchObject({
      errorCode: unsent,
    });
  });
});

describe("what was never sent", () => {
  it.each(["a password change", "a reset", "a new recovery code"])(
    "is told to the screen for %s",
    async (name) => {
      const { method, run } = ACTIONS[name]!;
      const lost = { ok: false, errorCode: "network_failed" };
      expect(await run(phone({ [method]: lost }))).toEqual(lost);
      expect(await run(phone({ [method]: { ...lost, notSent: true } }))).toEqual({
        ...lost,
        notSent: true,
      });
    },
  );

  it.each([
    "network_failed",
    "proof_used",
    "proof_expired",
  ] satisfies ManagedCloudAPIErrorCode[])(
    "is no account that may have been deleted (%s)",
    async (errorCode) => {
      const sent = await remove(phone({ deleteAccount: { ok: false, errorCode } }));
      expect(isDeleteOutcomeUnknown(sent)).toBe(true);
      const unsent = await remove(
        phone({ deleteAccount: { ok: false, errorCode, notSent: true } }),
      );
      expect(isDeleteOutcomeUnknown(unsent)).toBe(false);
    },
  );
});

it("gives the deletion the signal of its screen", async () => {
  const { signal } = new AbortController();
  const at = phone({ deleteAccount: { ok: false, errorCode: "cancelled", notSent: true } });
  await remove(at, signal);
  expect(at.client.deleteAccount).toHaveBeenCalledWith("session-1", STEP_UP, { signal });
});

// The server sees neither password, so the app alone keeps the Account ID out of the new one.
describe("the Account ID in a new password", () => {
  it.each([
    ["as the server writes it", "my a3f9-0c12-77be-4d01 lantern", LOGIN],
    ["without its dashes", "my a3f90c1277be4d01 lantern", LOGIN],
    ["of another form", "my old-account-name lantern", "old-account-name"],
  ])("is refused %s, and nothing is sent", async (_, newPassword, login) => {
    const at = phone({
      getSession: { ok: true, session: { ...session.session, login } },
      changePassword: { ok: true },
    });
    expect(await changePassword(at, newPassword)).toEqual({
      ok: false,
      errorCode: "password_has_sign_in_name",
      notSent: true,
    });
    expect(at.client.changePassword).not.toHaveBeenCalled();
  });

  it("does not stop another password", async () => {
    const at = phone({ changePassword: { ok: true } });
    expect(await changePassword(at)).toEqual({ ok: true, recoveryCode: null });
    expect(at.client.changePassword).toHaveBeenCalledWith("session-1", {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });
  });

  it.each([
    ["the service does not tell it", { ok: false, errorCode: "network_failed" }, "network_failed"],
    [
      "the service names none",
      { ok: true, session: { ...session.session, login: " " } },
      "server_update_required",
    ],
  ])("is not passed over when %s", async (_, getSession, errorCode) => {
    const at = phone({ getSession, changePassword: { ok: true } });
    expect(await changePassword(at)).toEqual({ ok: false, errorCode, notSent: true });
    expect(at.client.changePassword).not.toHaveBeenCalled();
  });
});
