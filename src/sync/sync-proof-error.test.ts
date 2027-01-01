import { createSyncSecretsRecord } from "../security/sync-crypto";
import type { MarkedWipeStores } from "../services/interrupted-wipe-service";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { deleteOvumcyAccount, isDeleteOutcomeUnknown } from "./account-deletion-service";
import {
  cancelPendingPasswordReset,
  changeSyncAccountPassword,
  regenerateSyncAccountRecoveryCode,
  resetSyncAccountPassword,
} from "./sync-account-recovery-service";
import type { SyncAPIClient, SyncAPIErrorCode } from "./sync-api-client";
import {
  connectSyncAccount,
  recoverSyncAccess,
  removeSyncDevice,
  runSyncUpload,
} from "./sync-client-service";
import { createDefaultSyncPreferencesRecord, type SyncPreferencesRecord } from "./sync-contract";
import { SYNC_PROOF_ERROR_CODES } from "./sync-proof-error";
import { disableTOTP, startTOTPEnrollment } from "./sync-totp-service";

const NOW = new Date("2026-03-20T08:00:00.000Z");
const HOME = "https://sync.home.example";
// A refused deletion does not come to them.
const NEVER_WIPED = {} as MarkedWipeStores;
const PASSWORD = "seven quiet lanterns";
const NEW_PASSWORD = "nine loud harbours";
const TYPED = { login: "anna", password: PASSWORD };
const STEP_UP = { currentPassword: PASSWORD, code: "123456" };
const preferences: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "self_hosted",
  accountId: "account-1",
  endpointInput: HOME,
  normalizedEndpoint: HOME,
  deviceLabel: "Pixel 7",
  setupStatus: "connected",
};
const capabilities = {
  mode: "self_hosted",
  syncEnabled: true,
  recoverySupported: true,
  pushSupported: false,
  portalSupported: false,
  advancedCloudInsights: false,
  maxDevices: 5,
  maxBlobBytes: 16 << 20,
};
const auth = { accountID: "account-1", login: "anna", sessionToken: "session-2" };

function phone(answers: Partial<Record<keyof SyncAPIClient, unknown>>, stored = preferences) {
  const { record, recoveryPhrase } = createSyncSecretsRecord("Pixel 7", NOW);
  const client = Object.fromEntries(
    Object.entries({
      getCapabilities: { ok: true, capabilities },
      getRecoveryKey: { ok: false, errorCode: "recovery_package_not_found" },
      getBlob: { ok: false, errorCode: "blob_not_found" },
      attachDevice: { ok: true },
      removeDevice: { ok: true },
      getSession: { ok: true, session: { login: "anna", twoFactorEnabled: false } },
      logout: { ok: true },
      ...answers,
    }).map(([method, answer]) => [method, jest.fn().mockResolvedValue(answer)]),
  ) as unknown as jest.Mocked<SyncAPIClient>;
  return {
    client,
    connect: () => client,
    deviceID: record.device.deviceID,
    recoveryPhrase,
    secretStore: createSyncSecretStoreMock({
      ...record,
      authSessionToken: "session-1",
      authSessionBaseURL: HOME,
    }),
    storage: createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(stored),
    }),
  };
}

type Phone = ReturnType<typeof phone>;
type Outcome = { ok: boolean; errorCode?: string };
type Action = [
  name: string,
  method: keyof SyncAPIClient,
  run: (phone: Phone) => Promise<Outcome>,
  around?: Partial<Record<keyof SyncAPIClient, unknown>>,
];

const signIn = ({ storage, secretStore, connect }: Phone, mode: "login" | "register") =>
  connectSyncAccount(storage, secretStore, preferences, TYPED, mode, NOW, connect, undefined, {
    confirmAccountKeyReplacement: async () => true,
  });
const upload = (
  { storage, secretStore, connect }: Phone,
  given: SyncPreferencesRecord = { ...preferences, lastRemoteGeneration: null },
) => runSyncUpload(storage, secretStore, given, NOW, connect, undefined, undefined, STEP_UP);

// Every way in which the app proves or sets a password at a self-hosted server.
const ACTIONS: Action[] = [
  ["a sign-in", "login", (p) => signIn(p, "login")],
  ["a registration", "register", (p) => signIn(p, "register")],
  [
    "the recovery package of a new account",
    "putRecoveryKey",
    (p) => signIn(p, "register"),
    { register: { ok: true, auth } },
  ],
  [
    "a sign-in with the recovery phrase",
    "login",
    ({ storage, secretStore, connect, recoveryPhrase }) =>
      recoverSyncAccess(storage, secretStore, preferences, TYPED, recoveryPhrase, NOW, connect),
  ],
  [
    "a password change",
    "changePassword",
    ({ secretStore, connect }) =>
      changeSyncAccountPassword(
        secretStore,
        preferences,
        { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
        connect,
      ),
  ],
  [
    "a reset",
    "resetPassword",
    ({ storage, secretStore, connect }) =>
      resetSyncAccountPassword(
        storage,
        secretStore,
        preferences,
        { login: "anna", resetToken: "token-1", newPassword: NEW_PASSWORD },
        connect,
      ),
  ],
  [
    "the cancel of a reset",
    "cancelPendingPasswordReset",
    ({ storage, secretStore, connect }) =>
      cancelPendingPasswordReset(storage, secretStore, preferences, STEP_UP, connect),
  ],
  [
    "a new recovery code",
    "regenerateRecoveryCode",
    ({ storage, secretStore, connect }) =>
      regenerateSyncAccountRecoveryCode(storage, secretStore, preferences, STEP_UP, connect),
  ],
  [
    "two-factor on",
    "startTOTPEnrollment",
    ({ secretStore, connect }) => startTOTPEnrollment(secretStore, preferences, STEP_UP, connect),
  ],
  [
    "two-factor off",
    "disableTOTP",
    ({ secretStore, connect }) => disableTOTP(secretStore, preferences, STEP_UP, connect),
  ],
  [
    "the deletion of the account",
    "deleteAccount",
    ({ storage, secretStore, connect }) =>
      deleteOvumcyAccount(
        storage,
        secretStore,
        NEVER_WIPED,
        preferences,
        STEP_UP,
        connect,
      ),
  ],
  [
    "the removal of a device",
    "removeDevice",
    ({ storage, secretStore, connect }) =>
      removeSyncDevice(storage, secretStore, preferences, "device-2", STEP_UP, connect),
  ],
  [
    "a recovery package before a backup",
    "putRecoveryKey",
    (p) => upload(p),
  ],
  [
    "a recovery package together with a backup",
    "rekey",
    (p) => upload(p),
    { getCapabilities: { ok: true, capabilities: { ...capabilities, atomicRekey: true } } },
  ],
];

// A registration, or a cancel, that the server had seen before may have gone through, and
// each has a name of its own for that.
const OWN_NAMES: Record<string, string> = {
  "a registration proof_used": "registration_unconfirmed",
  "the cancel of a reset proof_used": "response_lost",
};

describe.each(ACTIONS)("%s", (name, method, run, around) => {
  it.each(SYNC_PROOF_ERROR_CODES)("hands on %s", async (errorCode) => {
    const at = phone({ ...around, [method]: { ok: false, errorCode, notSent: true } });
    const before = await at.secretStore.readSyncSecrets();

    const result = await run(at);

    expect(at.client[method]).toHaveBeenCalledTimes(1);
    const isOwnName = errorCode === "proof_used" && name === "the cancel of a reset";
    expect(result).toMatchObject({
      ok: false,
      errorCode: isOwnName ? "response_lost" : errorCode,
    });
    // A refused proof leaves the phone as it was.
    expect(await at.secretStore.readSyncSecrets()).toEqual(before);
    expect(at.storage.clearAllLocalData).not.toHaveBeenCalled();
    expect(at.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("says what may have been done when the server had seen the proof before", async () => {
    const at = phone({ ...around, [method]: { ok: false, errorCode: "proof_used" } });
    expect(await run(at)).toMatchObject({
      ok: false,
      errorCode: OWN_NAMES[`${name} proof_used`] ?? "proof_used",
    });
  });
});

describe("what was never sent", () => {
  it("is no account that may exist", async () => {
    const lost = { ok: false, errorCode: "network_failed" };
    expect(await signIn(phone({ register: lost }), "register")).toMatchObject({
      errorCode: "registration_unconfirmed",
    });
    expect(
      await signIn(phone({ register: { ...lost, notSent: true } }), "register"),
    ).toMatchObject({ errorCode: "network_failed" });
  });

  it("is no reset that may have been cancelled", async () => {
    const lost = { ok: false, errorCode: "network_failed" };
    const cancel = ({ storage, secretStore, connect }: Phone) =>
      cancelPendingPasswordReset(storage, secretStore, preferences, STEP_UP, connect);
    expect(await cancel(phone({ cancelPendingPasswordReset: lost }))).toMatchObject({
      errorCode: "response_lost",
    });
    expect(
      await cancel(phone({ cancelPendingPasswordReset: { ...lost, notSent: true } })),
    ).toMatchObject({ errorCode: "generic" });
  });

  it.each(["network_failed", "server_busy", "proof_used", "proof_expired"] satisfies SyncAPIErrorCode[])(
    "is no account that may have been deleted (%s)",
    async (errorCode) => {
      const remove = ({ storage, secretStore, connect }: Phone) =>
        deleteOvumcyAccount(
          storage,
          secretStore,
          NEVER_WIPED,
          preferences,
          STEP_UP,
          connect,
        );
      const sent = await remove(phone({ deleteAccount: { ok: false, errorCode } }));
      expect(isDeleteOutcomeUnknown(sent)).toBe(true);
      const unsent = await remove(
        phone({ deleteAccount: { ok: false, errorCode, notSent: true } }),
      );
      expect(isDeleteOutcomeUnknown(unsent)).toBe(false);
    },
  );

  it.each<[string, keyof SyncAPIClient, (phone: Phone) => Promise<Outcome>]>([
    ACTIONS[4]!,
    ACTIONS[5]!,
    ACTIONS[7]!,
  ].map(([name, method, run]) => [name, method, run]))(
    "is told to the screen for %s",
    async (_, method, run) => {
      const lost = { ok: false, errorCode: "network_failed" };
      expect(await run(phone({ [method]: lost }))).toEqual(lost);
      expect(await run(phone({ [method]: { ...lost, notSent: true } }))).toEqual({
        ...lost,
        notSent: true,
      });
    },
  );
});

describe("the device that a sign-in names", () => {
  const sentDevice = async (stored: SyncPreferencesRecord | Error, mode: "login" | "recover") => {
    const at = phone({ login: { ok: false, errorCode: "invalid_credentials" } });
    jest
      .mocked(at.storage.readSyncPreferencesRecord)
      .mockImplementation(async () => {
        if (stored instanceof Error) throw stored;
        return stored;
      });
    await (mode === "login" ? signIn(at, "login") : ACTIONS[3]![2](at));
    const { deviceID } = at.client.login.mock.calls[0]![0];
    return deviceID === undefined ? null : deviceID === at.deviceID ? "own" : deviceID;
  };

  it.each(["login", "recover"] as const)("is this phone where it is known (%s)", async (mode) => {
    expect(await sentDevice({ ...preferences, setupStatus: "local_ready" }, mode)).toBe("own");
  });

  it.each<[string, SyncPreferencesRecord | Error]>([
    ["another address", { ...preferences, normalizedEndpoint: "https://other.example" }],
    ["the cloud", { ...preferences, mode: "managed" }],
    ["no account yet", { ...preferences, accountId: null }],
    ["an unreadable store", new Error("locked")],
  ])("is none after %s", async (_, stored) => {
    expect(await sentDevice(stored, "login")).toBeNull();
    expect(await sentDevice(stored, "recover")).toBeNull();
  });
});
