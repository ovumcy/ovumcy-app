import type { LocalAppStorage } from "../storage/local/storage-contract";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { deleteOvumcyAccount } from "./account-deletion-service";
import {
  cancelPendingPasswordReset,
  changeSyncAccountPassword,
  regenerateSyncAccountRecoveryCode,
  resetSyncAccountPassword,
} from "./sync-account-recovery-service";
import { describeSyncAccountTwoFactor } from "./sync-account-session-service";
import type { SyncAPIClient } from "./sync-api-client";
import {
  connectSyncAccount,
  disconnectSyncAccount,
  listSyncDevices,
  loadConnectedSyncCapabilities,
  removeSyncDevice,
  runSyncRestore,
  runSyncUpload,
} from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "./sync-contract";
import { prepareSyncSetup, saveSyncPreferencesDraft } from "./sync-setup-service";
import { disableTOTP, startTOTPEnrollment, verifyTOTPEnrollment } from "./sync-totp-service";

const NOW = new Date("2026-12-26T10:00:00.000Z");
const SERVER_A = "https://a.example.test";
const SERVER_B = "https://b.example.test";
const TOKENS: Record<string, string> = {
  [SERVER_A]: "made-up-token-a",
  [SERVER_B]: "made-up-token-b",
};

type Sent = { baseURL: string; method: string; args: unknown[] };

function createServers(answers: Record<string, unknown> = {}) {
  const sent: Sent[] = [];
  const factory = (baseURL: string) =>
    new Proxy({} as SyncAPIClient, {
      get: (_target, method: string) =>
        async (...args: unknown[]) => {
          sent.push({ baseURL, method, args });
          const known: Record<string, unknown> = {
            login: {
              ok: true,
              auth: {
                accountID: `account-at-${baseURL}`,
                sessionToken: TOKENS[baseURL],
                sessionExpiresAt: "2027-12-26T10:00:00.000Z",
              },
            },
            getCapabilities: {
              ok: true,
              capabilities: {
                mode: "self_hosted",
                syncEnabled: true,
                recoverySupported: false,
                pushSupported: false,
                portalSupported: false,
                advancedCloudInsights: false,
                maxDevices: 5,
                maxBlobBytes: 1024,
              },
            },
            attachDevice: { ok: true },
            ...answers,
          };
          return known[method] ?? { ok: false, errorCode: "network_failed" };
        },
    });
  return { sent, factory };
}

function createDevice() {
  let preferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    deviceLabel: "Pixel 7",
  };
  const storage = createLocalAppStorageMock({
    readSyncPreferencesRecord: async () => preferences,
    writeSyncPreferencesRecord: async (next: SyncPreferencesRecord) => {
      preferences = next;
    },
  });
  return { storage, secretStore: createSyncSecretStoreMock() };
}

async function signInTo(
  device: { storage: LocalAppStorage; secretStore: SyncSecretStore },
  endpointInput: string,
  factory: (baseURL: string) => SyncAPIClient,
): Promise<SyncPreferencesRecord> {
  const { storage, secretStore } = device;
  const saved = await storage.readSyncPreferencesRecord();
  const draft = await saveSyncPreferencesDraft(
    storage,
    secretStore,
    saved,
    { ...saved, mode: "self_hosted", endpointInput },
    (await secretStore.readSyncSecrets()) !== null,
    { allowStoredSecretReset: true },
  );
  if (!draft.ok) throw new Error(draft.errorCode);
  const prepared = await prepareSyncSetup(storage, secretStore, draft.preferences, NOW);
  if (!prepared.ok) throw new Error(prepared.errorCode);
  const connected = await connectSyncAccount(
    storage,
    secretStore,
    prepared.preferences,
    { login: "someone", password: "made-up-password" },
    "login",
    NOW,
    factory,
  );
  if (!connected.ok) throw new Error(connected.errorCode);
  return connected.preferences;
}

type Reader = (
  device: { storage: LocalAppStorage; secretStore: SyncSecretStore },
  preferences: SyncPreferencesRecord,
  factory: (baseURL: string) => SyncAPIClient,
) => Promise<unknown>;

const PASSWORD = { currentPassword: "made-up-password" };
const STEP_UP = { ...PASSWORD, code: "123456" };

const readers: [string, Reader][] = [
  ["the account status", (d, p, f) => describeSyncAccountTwoFactor(d.secretStore, p, f)],
  ["the capabilities", (d, p, f) => loadConnectedSyncCapabilities(d.secretStore, p, f)],
  ["an upload", (d, p, f) => runSyncUpload(d.storage, d.secretStore, p, NOW, f)],
  ["a restore", (d, p, f) => runSyncRestore(d.storage, d.secretStore, p, f)],
  ["the device list", (d, p, f) => listSyncDevices(d.secretStore, p, f)],
  [
    "a device removal",
    (d, p, f) => removeSyncDevice(d.storage, d.secretStore, p, "device-1", undefined, f),
  ],
  [
    "a password change",
    (d, p, f) =>
      changeSyncAccountPassword(
        d.secretStore,
        p,
        { ...PASSWORD, newPassword: "another-made-up-password" },
        f,
      ),
  ],
  [
    "a new recovery code",
    (d, p, f) =>
      regenerateSyncAccountRecoveryCode(d.storage, d.secretStore, p, PASSWORD, f),
  ],
  [
    "the cancel of a held reset",
    (d, p, f) => cancelPendingPasswordReset(d.storage, d.secretStore, p, STEP_UP, f),
  ],
  [
    "the session check after a reset",
    (d, p, f) =>
      resetSyncAccountPassword(
        d.storage,
        d.secretStore,
        p,
        { login: "anna", resetToken: "made-up-reset", newPassword: "another-made-up-password" },
        f,
      ),
  ],
  ["a two-factor start", (d, p, f) => startTOTPEnrollment(d.secretStore, p, PASSWORD, f)],
  [
    "a two-factor verify",
    (d, p, f) => verifyTOTPEnrollment(d.secretStore, p, { code: "123456" }, f),
  ],
  ["a two-factor disable", (d, p, f) => disableTOTP(d.secretStore, p, STEP_UP, f)],
  [
    "an account deletion",
    (d, p, f) =>
      deleteOvumcyAccount(
        d.storage,
        d.secretStore,
        {
          certPinStore: { clearAllPinSets: async () => undefined },
          deviceKeyStore: { clearDeviceKeys: async () => undefined },
          entitlementTokenStore: { clearEntitlementToken: async () => undefined },
          partnerShareSecretStore: { clearPartnerShareSecrets: async () => undefined },
        } as never,
        p,
        STEP_UP,
        f,
      ),
  ],
  [
    "a disconnect",
    (d, p, f) => disconnectSyncAccount(d.storage, d.secretStore, p, f),
  ],
];

const RESET_DONE = { resetPassword: { ok: true, result: { recoveryCode: "made-up-code" } } };

describe("a session token and the server it was issued by", () => {
  it.each(readers)(
    "%s with the previous server's preferences sends the new session nowhere and keeps it",
    async (_name, read) => {
      const device = createDevice();
      const { sent, factory } = createServers(RESET_DONE);
      const preferencesOfA = await signInTo(device, SERVER_A, factory);
      await signInTo(device, SERVER_B, factory);
      const secrets = await device.secretStore.readSyncSecrets();
      const stored = await device.storage.readSyncPreferencesRecord();
      sent.length = 0;

      await read(device, preferencesOfA, factory);

      expect(
        sent.filter(({ args }) => JSON.stringify(args).includes("made-up-token")),
      ).toEqual([]);
      expect(await device.secretStore.readSyncSecrets()).toEqual(secrets);
      expect(await device.storage.readSyncPreferencesRecord()).toEqual(stored);
    },
  );

  it.each(readers)("%s reaches the server that issued the session", async (_name, read) => {
    const device = createDevice();
    const { sent, factory } = createServers(RESET_DONE);
    const preferences = await signInTo(device, SERVER_A, factory);
    sent.length = 0;

    await read(device, preferences, factory);

    const authorized = sent.filter(({ args }) => args[0] === TOKENS[SERVER_A]);
    expect(authorized.length).toBeGreaterThan(0);
    expect(new Set(authorized.map(({ baseURL }) => baseURL))).toEqual(new Set([SERVER_A]));
  });
});
