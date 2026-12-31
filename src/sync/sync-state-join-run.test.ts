import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import { createEmptyDayLogRecord } from "../models/day-log";
import { createDeviceKeyStore } from "../security/device-key-store";
import type { StoredDeviceKeys } from "../security/device-keys";
import { createDeviceCode, findDeviceByCode } from "../security/protocol-v2-device-code";
import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import * as registryRules from "../security/protocol-v2-registry";
import {
  changePhrase,
  removeDevices,
} from "../security/protocol-v2-registry-builder";
import * as signedObject from "../security/protocol-v2-signed-object";
import { createSyncSecretsRecordFor } from "../security/sync-crypto";
import { createSyncSecretStore } from "../security/sync-secret-store";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { built } from "../test/registry-fixture";
import { createInMemorySecureStoreBackend } from "../test/secure-store-inventory";
import {
  createPhone,
  createSyncStateServer,
  earlierBlob,
  joinWithPhrase,
  lostAnswer,
  lostRequest,
  type Phone,
  registryOf,
  sealWrongKey,
  type SyncStateServer,
  writeEntry,
} from "../test/sync-state-server";
import { loadDeviceRegistry } from "./device-registry-state";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient } from "./sync-api-client";
import {
  adoptCurrentRecoveryPhrase,
  connectSyncAccount,
  finalizeSyncRecoveryAfterTOTP,
  readSyncDeviceCode,
  recoverSyncAccess,
  runSyncUpload,
  type StateJoinOptions,
} from "./sync-client-service";
import { createDefaultSyncPreferencesRecord, type SyncMode } from "./sync-contract";
import * as snapshotService from "./sync-snapshot-service";
import { buildSyncSnapshot, encodeSyncSnapshot } from "./sync-snapshot-service";
import * as ownCode from "./sync-state-code";
import * as joinEngine from "./sync-state-join";
import type { AskToJoin, JoinQuestion } from "./sync-state-join-run";
import { readPresentState, type ReadyState } from "./sync-state-read";
import { createFirstState, saveNextBackup } from "./sync-state-write";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

jest.mock("./protocol-v2-switch", () => ({ PROTOCOL_V2_ENABLED: true }));
jest.mock("./sync-state-load", () => ({
  loadStateRun: async () => jest.requireActual("./sync-state-run"),
  loadStateJoinRun: async () => jest.requireActual("./sync-state-join-run"),
  loadStateCodeRun: async () => jest.requireActual("./sync-state-code-run"),
}));

const mockDeviceKeys = createDeviceKeyStore(createInMemorySecureStoreBackend());
jest.mock("./app-wipe-scope-secret-stores", () => ({
  get deviceKeyStore() {
    return mockDeviceKeys;
  },
}));

// Every test derives keys from phrases, and some set up many phones.
jest.setTimeout(120_000);

const NOW = new Date("2026-03-20T08:10:00.000Z");
const NAME = "Marie's Pixel 7";
const PHRASE = "legal winner thank year wave sausage worth useful legal winner thank yellow";
const OTHER_PHRASE =
  "letter advice cage absurd amount doctor acoustic avoid letter advice cage above";
const RECOVERY = deriveRecoveryKeys(PHRASE);
const OTHER_RECOVERY = deriveRecoveryKeys(OTHER_PHRASE);
const MAX_BLOB_BYTES = 1 << 20;
const OWN_DAY = "2026-02-02";
const BACKUP_DAY = "2026-03-01";

type Day = `${number}-${number}-${number}`;

async function snapshotWith(day: Day, change = (snapshot: object): object => snapshot) {
  const storage = createVolatileWebAppStorage();
  await storage.writeDayLogRecord({ ...createEmptyDayLogRecord(day), isPeriod: true });
  return encodeSyncSnapshot(change(await buildSyncSnapshot(storage, NOW)) as never);
}

/** An account whose first phone has made a backup. */
async function createAccount({
  phrase = PHRASE,
  change,
}: { phrase?: string; change?: ((snapshot: object) => object) | undefined } = {}) {
  const server = createSyncStateServer();
  const owner = createPhone(server, `owner of ${phrase.slice(0, 5)}`);
  const { wrappedKey } = createSyncSecretsRecordFor(phrase, NAME, NOW);
  const created = await createFirstState(owner.context, {
    label: "Owner",
    recovery: deriveRecoveryKeys(phrase),
    phraseFingerprint: wrappedKey.phraseFingerprintHex,
    snapshot: await snapshotWith(BACKUP_DAY, change),
    maxBlobBytes: MAX_BLOB_BYTES,
  });
  expect(created).toMatchObject({ status: "created" });
  return { server, owner };
}

const codesOf = (server: SyncStateServer, deviceIDs?: readonly string[]) => {
  const { newest } = registryOf(server.state.entries)!;
  const ids = deviceIDs ?? newest.body.devices.map(({ device_id: id }) => id);
  return ids.map((id) => createDeviceCode(newest.hash, id));
};

const idsOf = (server: SyncStateServer) =>
  registryOf(server.state.entries)!.newest.body.devices.map(({ device_id: id }) => id);

/** A phone with a diary of its own, and with nothing about the account. */
async function createOwnPhone(
  server: SyncStateServer,
  mode: SyncMode = "self_hosted",
  accountID = "account-1",
) {
  const auth = { accountID, sessionToken: "session-1", sessionExpiresAt: "" };
  const capabilities = {
    mode,
    syncEnabled: true,
    recoverySupported: true,
    pushSupported: false,
    portalSupported: false,
    advancedCloudInsights: false,
    maxDevices: 5,
    maxBlobBytes: MAX_BLOB_BYTES,
    protocolVersions: [1, 2],
  };
  const session = {
    accountID,
    login: "a3f9-0c12-77be-4d01",
    entitlement: { syncAllowed: true },
  };
  const client = {
    ...server.api,
    login: jest.fn(async () => ({ ok: true, auth })),
    attachDevice: jest.fn(async () => ({ ok: true })),
    listDevices: jest.fn(async () => ({ ok: true, devices: [] })),
    removeDevice: jest.fn(async () => ({ ok: true })),
    getCapabilities: jest.fn(async () => ({ ok: true, capabilities })),
    getRecoveryKey: jest.fn(async () => ({ ok: false, errorCode: "recovery_package_not_found" })),
    putRecoveryKey: jest.fn(),
    getBlob: jest.fn(server.api.getBlob),
    putBackup: jest.fn(server.api.putBackup),
    writeState: jest.fn(server.api.writeState),
  } as unknown as jest.Mocked<SyncAPIClient>;
  const cloud = {
    login: jest.fn(async () => ({ ok: true, auth: { ...auth, ...session, sessionToken: "c-1" } })),
    getSession: jest.fn(async () => ({ ok: true, session })),
    createSyncSession: jest.fn(async () => ({ ok: true, auth })),
  } as unknown as jest.Mocked<ManagedCloudAPIClient>;
  const clients = [() => client, () => cloud] as const;

  const storage = createVolatileWebAppStorage();
  const secretStore = createSyncSecretStore(createInMemorySecureStoreBackend());
  const keyStore = createDeviceKeyStore(createInMemorySecureStoreBackend());
  const draft = {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "self_hosted" ? "https://sync.example.test" : "",
    deviceLabel: NAME,
  };
  await storage.writeSyncPreferencesRecord(draft);
  const keep = (date: Day) =>
    storage.writeDayLogRecord({ ...createEmptyDayLogRecord(date), isPeriod: true });
  await keep(OWN_DAY);

  const ask = jest.fn<ReturnType<AskToJoin>, Parameters<AskToJoin>>(async () => ({
    keepCodes: codesOf(server),
  }));
  const isScreenOpen = jest.fn(() => true);
  const options: StateJoinOptions = {
    askToJoin: ask,
    deviceKeyStore: keyStore,
    isScreenOpen,
  };
  const credentials = { login: session.login, password: "very-secure-pass" };
  const stores = { storage, keyStore };
  return {
    server,
    client,
    cloud,
    clients,
    ...stores,
    secretStore,
    draft,
    ask,
    isScreenOpen,
    options,
    credentials,
    keep,
    days: async () =>
      (await storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31")).map(({ date }) => date),
    /** All that a refusal has to leave as it was. */
    state: async () => ({
      secrets: await secretStore.readSyncSecrets(),
      preferences: await storage.readSyncPreferencesRecord(),
      registry: await loadDeviceRegistry(stores),
      days: await storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31"),
    }),
    recover: (phrase = PHRASE, join: StateJoinOptions | null = options) =>
      recoverSyncAccess(
        storage,
        secretStore,
        draft,
        credentials,
        phrase,
        NOW,
        ...clients,
        undefined,
        join ?? undefined,
      ),
    signIn: async () => {
      const prepared = createSyncSecretsRecordFor(OTHER_PHRASE, NAME, NOW);
      await secretStore.writeSyncSecrets(prepared);
      const connected = await connectSyncAccount(
        storage,
        secretStore,
        draft,
        credentials,
        "login",
        NOW,
        ...clients,
        { confirmAccountKeyReplacement: async () => true },
      );
      expect(connected).toMatchObject({ ok: true });
    },
    adopt: async (phrase = PHRASE, join: StateJoinOptions | null = options) =>
      adoptCurrentRecoveryPhrase(
        storage,
        secretStore,
        await storage.readSyncPreferencesRecord(),
        phrase,
        isScreenOpen,
        undefined,
        ...clients,
        join ?? undefined,
      ),
    upload: async () =>
      runSyncUpload(
        storage,
        secretStore,
        await storage.readSyncPreferencesRecord(),
        NOW,
        ...clients,
        undefined,
        undefined,
        options,
      ),
    ownID: async () => (await secretStore.readSyncSecrets())!.device.deviceID,
  };
}

type OwnPhone = Awaited<ReturnType<typeof createOwnPhone>>;

const refusal = (errorCode: string) => ({
  ok: false,
  errorCode,
  // Only the owner of the account has sealed a key: the first device of its list.
  ...(errorCode === "recovery_key_refused_numbered" ? { deviceName: "1" } : {}),
});
const questions = ({ ask }: OwnPhone) =>
  ask.mock.calls.map(([{ readCode: _, ...question }]) => question);

/** The owner makes a newer backup. */
async function backUpAgain(owner: Phone, day: Day) {
  const snapshot = await snapshotWith(day);
  const input = { readSnapshot: async () => snapshot, maxBlobBytes: MAX_BLOB_BYTES };
  let saved = await saveNextBackup(owner.context, input);
  if (saved.status === "ask_first") {
    saved = await saveNextBackup(owner.context, { ...input, agreed: saved.shown });
  }
  expect(saved).toMatchObject({ status: "saved" });
}

/** The owner changes the list. */
async function change(
  server: SyncStateServer,
  owner: Phone,
  build: (own: {
    registry: ReadyState["registry"];
    signer: StoredDeviceKeys;
    epochKey: NonNullable<ReadyState["epochKey"]>;
  }) => Parameters<typeof built>[0],
) {
  const { registry, device, epochKey } = (await readPresentState(owner.context)) as ReadyState;
  await writeEntry(server, built(build({ registry, signer: device, epochKey: epochKey! })), device);
}

async function expectJoined(phone: OwnPhone) {
  const { server, client, storage, keyStore } = phone;
  const state = (await readPresentState({
    ...createPhone(server, "reader").context,
    deviceID: await phone.ownID(),
    api: client,
    stores: { storage, keyStore },
  })) as ReadyState;
  expect(state).toMatchObject({ isListed: true, backup: { status: "newest", isDiary: true } });
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("a phone that recovers with the password", () => {
  it("asks once, then takes the diary of the account and comes into the list", async () => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    phone.ask.mockImplementationOnce(async (question: JoinQuestion) => {
      const [code] = codesOf(server);
      expect(question.readCode(code!)).toEqual({ ok: true, deviceID: owner.context.deviceID });
      expect(question.readCode("nothing")).toMatchObject({ ok: false });
      expect(await phone.days()).toEqual([OWN_DAY]);
      expect(await phone.secretStore.readSyncSecrets()).toBeNull();
      return { keepCodes: [code!] };
    });

    expect(await phone.recover()).toMatchObject({
      ok: true,
      preferences: { setupStatus: "connected", accountId: "account-1", deviceLabel: NAME },
      joinedAccount: { stillListed: [], entriesLeftOut: 0, hasOtherBackup: false },
    });
    expect(questions(phone)).toEqual([
      {
        devices: [{ deviceID: owner.context.deviceID, name: "Owner" }],
        diary: "replaced",
        leavesOldPlace: false,
        waitingLeavesOut: null,
        problem: null,
      },
    ]);
    expect(await phone.days()).toEqual([BACKUP_DAY]);
    expect(idsOf(server)).toEqual([owner.context.deviceID, await phone.ownID()]);
    await expectJoined(phone);

    await phone.keep("2026-03-05");
    expect(await phone.upload()).toMatchObject({ ok: true });
  });

  it.each([
    ["after the second factor", { accountID: "account-1" }],
    ["where an own server names no account", {}],
  ])("goes the same way %s", async (_, account) => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    const { storage, secretStore, draft, clients, options } = phone;
    expect(
      await finalizeSyncRecoveryAfterTOTP(
        storage,
        secretStore,
        draft,
        { sessionToken: "session-1", recoveryPhrase: PHRASE, ...account },
        NOW,
        ...clients,
        undefined,
        options,
      ),
    ).toMatchObject({ ok: true, joinedAccount: { stillListed: [] } });
    await expectJoined(phone);
  });

  it("goes the same way in the cloud, which sees the entry through a new session", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server, "managed");

    expect(await phone.recover()).toMatchObject({ ok: true, joinedAccount: { stillListed: [] } });
    expect(phone.cloud.createSyncSession).toHaveBeenCalledTimes(2);
    expect(phone.client.putRecoveryKey).not.toHaveBeenCalled();
    await expectJoined(phone);
  });

  it("stands in the cloud when that session fails", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server, "managed");
    phone.cloud.createSyncSession
      .mockImplementationOnce(phone.cloud.createSyncSession.getMockImplementation()!)
      .mockRejectedValueOnce(new Error("offline"));

    expect(await phone.recover()).toMatchObject({ ok: true });
    await expectJoined(phone);
  });

  it("keeps its place in the list when it signs in again", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    const clearKeys = jest.spyOn(mockDeviceKeys, "clearDeviceKeys");
    await phone.recover();
    const deviceID = await phone.ownID();

    expect(await phone.recover()).toMatchObject({ ok: true });
    expect(await phone.ownID()).toBe(deviceID);
    expect(clearKeys).not.toHaveBeenCalled();
    await expectJoined(phone);
  });

  it("leaves out the devices whose codes were not entered, and ends their sessions", async () => {
    const { server, owner } = await createAccount();
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server, RECOVERY);
    const phone = await createOwnPhone(server);
    phone.ask.mockImplementationOnce(async () => ({
      keepCodes: codesOf(server, [tablet.context.deviceID]),
    }));

    const { deviceID } = owner.context;
    phone.client.listDevices.mockResolvedValue({ ok: true, devices: [{ deviceID }] } as never);
    phone.client.removeDevice.mockResolvedValueOnce({ ok: false, errorCode: "network_failed" });

    expect(await phone.recover()).toMatchObject({
      ok: true,
      joinedAccount: { stillListed: [], leftSessions: { sessions: "unknown" } },
    });
    expect(idsOf(server)).toEqual([tablet.context.deviceID, await phone.ownID()]);
    await expectJoined(phone);

    // The phone is a member by now, and the sign-in ends what is left.
    expect(await phone.recover()).toMatchObject({
      ok: true,
      joinedAccount: { leftSessions: { sessions: "ended", openSessions: [] } },
    });
    expect(phone.client.removeDevice.mock.calls.map(([, input]) => input)).toEqual([
      { deviceID },
      { deviceID },
    ]);
  });

  it("makes its own diary the first backup where the account has none", async () => {
    const { server } = await createAccount();
    server.state = { ...server.state, blob: null };
    const phone = await createOwnPhone(server);

    expect(await phone.recover()).toMatchObject({ ok: true });
    expect(questions(phone)).toMatchObject([{ diary: "uploaded" }]);
    expect(await phone.days()).toEqual([OWN_DAY]);
    expect(await phone.upload()).toMatchObject({ ok: true });
    await expectJoined(phone);
  });

  it("sends its own diary at once where the account has none and a device is left out", async () => {
    const { server } = await createAccount();
    server.state = { ...server.state, blob: null };
    const phone = await createOwnPhone(server);
    phone.ask.mockResolvedValueOnce({ keepCodes: [] });

    expect(await phone.recover()).toMatchObject({ ok: true });
    expect(idsOf(server)).toEqual([await phone.ownID()]);
    expect(await phone.days()).toEqual([OWN_DAY]);
    await expectJoined(phone);
  });

  it("does not make a diary the first backup that a restore has left incomplete", async () => {
    const { server } = await createAccount();
    server.state = { ...server.state, blob: null };
    const phone = await createOwnPhone(server);
    await phone.storage.writeSyncPreferencesRecord(phone.draft, { restoreInProgress: true });

    expect(await phone.recover()).toEqual(refusal("sync_not_prepared"));
    expect(phone.ask).not.toHaveBeenCalled();
  });

  it.each([
    "self_hosted",
    "managed",
  ] as const)("goes on through the earlier protocol where the account has nothing yet, %s", async (mode) => {
    const phone = await createOwnPhone(createSyncStateServer(), mode);
    const before = await phone.state();

    expect(await phone.recover()).toEqual(refusal("recovery_package_not_found"));
    expect(phone.client.getRecoveryKey).toHaveBeenCalledTimes(1);
    expect(await phone.state()).toEqual(before);
  });
});

describe("a phrase on a phone that is signed in", () => {
  it("replaces the key and the diary only after the yes, and keeps the session", async () => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.signIn();
    const before = (await phone.secretStore.readSyncSecrets())!;
    expect(await phone.upload()).toEqual(refusal("device_not_joined"));
    const attached = phone.client.attachDevice.mock.calls.length;

    const adopted = await phone.adopt();
    expect(adopted).toMatchObject({
      ok: true,
      preferences: { accountId: "account-1" },
      joinedAccount: { hasOtherBackup: false },
    });
    const after = (await phone.secretStore.readSyncSecrets())!;
    expect(after).toEqual({ ...before, wrappedKey: after.wrappedKey });
    expect(after.wrappedKey).not.toEqual(before.wrappedKey);
    expect(phone.client.attachDevice).toHaveBeenCalledTimes(attached);
    expect(idsOf(server)).toEqual([owner.context.deviceID, before.device.deviceID]);
    expect(await phone.days()).toEqual([BACKUP_DAY]);
    await expectJoined(phone);
  });

  it("is told of a newer backup when it is in the list already, and imports nothing", async () => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    await backUpAgain(owner, "2026-03-09");
    await phone.keep("2026-03-10");

    expect(await phone.adopt()).toMatchObject({ ok: true, joinedAccount: { hasOtherBackup: true } });
    expect(await phone.recover()).toMatchObject({
      ok: true,
      joinedAccount: { hasOtherBackup: true },
    });
    expect(phone.ask).toHaveBeenCalledTimes(1);
    expect(await phone.days()).toEqual([BACKUP_DAY, "2026-03-10"]);
    expect(phone.client.removeDevice).not.toHaveBeenCalled();
  });

  it("says that a member has no key, and leaves the sign-in standing", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    const ownID = await phone.ownID();
    await phone.keyStore.updateRegistryTrust(
      ownID,
      (trust) => ({ ...trust, epochKey: null }),
      readSyncWipeEpoch(),
    );
    server.state = {
      ...server.state,
      deliveries: server.state.deliveries.filter(({ body }) => !textsOf(body).join().includes(ownID)),
    };

    expect(await phone.recover()).toMatchObject({
      ...refusal("device_key_missing"),
      signedIn: { preferences: { accountId: "account-1" } },
    });
  });

  it("comes back under a new id after another device took it off the list", async () => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    const removed = await phone.ownID();
    await change(server, owner, (own) => removeDevices({ ...own, deviceIDs: [removed] }));
    expect(await phone.upload()).toEqual(refusal("device_removed"));

    await backUpAgain(owner, BACKUP_DAY);

    expect(await phone.adopt()).toMatchObject({ ok: true });
    expect(questions(phone)[1]).toMatchObject({ leavesOldPlace: true });
    expect(await phone.ownID()).not.toBe(removed);
    expect(idsOf(server)).toEqual([owner.context.deviceID, await phone.ownID()]);
    await expectJoined(phone);
  });

  it("goes on through the earlier protocol where the account has nothing yet", async () => {
    const phone = await createOwnPhone(createSyncStateServer());
    await phone.signIn();
    const before = await phone.state();

    expect(await phone.adopt()).toEqual(refusal("recovery_package_not_found"));
    expect(await phone.state()).toEqual(before);
  });

  it("does nothing on a phone without a key", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    expect(await phone.adopt()).toEqual(refusal("sync_not_prepared"));
  });

  it("stores nothing over a phrase that was changed while the question was open", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.signIn();
    const other = createSyncSecretsRecordFor(OTHER_PHRASE, NAME, NOW);
    phone.ask.mockImplementationOnce(async () => {
      const held = (await phone.secretStore.readSyncSecrets())!;
      await phone.secretStore.writeSyncSecrets({ ...held, wrappedKey: other.wrappedKey });
      return { keepCodes: codesOf(server) };
    });

    expect(await phone.adopt()).toEqual(refusal("sync_not_prepared"));
    expect(await phone.days()).toEqual([OWN_DAY]);
    expect((await phone.secretStore.readSyncSecrets())!.wrappedKey).toEqual(other.wrappedKey);
  });

  it("stores nothing over a phrase that was changed at the very last moment", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.signIn();
    const other = createSyncSecretsRecordFor(OTHER_PHRASE, NAME, NOW);
    const { readSyncSecrets } = phone.secretStore;
    phone.ask.mockImplementationOnce(async () => {
      // The check after the answer reads twice; the next read is the one that writes.
      let reads = 0;
      jest.spyOn(phone.secretStore, "readSyncSecrets").mockImplementation(async () => {
        reads += 1;
        const held = (await readSyncSecrets())!;
        return reads > 2 ? { ...held, wrappedKey: other.wrappedKey } : held;
      });
      return { keepCodes: codesOf(server) };
    });

    expect(await phone.adopt()).toEqual(refusal("sign_in_superseded"));
    expect(await phone.days()).toEqual([OWN_DAY]);
  });
});

describe("what leaves the key and the diary alone", () => {
  const cases: [string, string, (phone: OwnPhone, owner: Phone) => Promise<string | void>][] = [
    ["the phrase of another account", "phrase_of_other_account", async () => OTHER_PHRASE],
    [
      "a phrase that was replaced",
      "phrase_replaced",
      async ({ server }, owner) => {
        const { registry, device, epochKey } = (await readPresentState(
          owner.context,
        )) as ReadyState;
        const changed = built(
          changePhrase({
            registry,
            signer: device,
            epochKey: epochKey!,
            newPhrase: OTHER_RECOVERY,
          }),
        );
        await writeEntry(server, changed, device);
      },
    ],
    [
      "a damaged backup",
      "backup_refused",
      async ({ server }) => {
        const blob = server.state.blob!;
        const bytes = toByteArray(blob.ciphertextBase64);
        bytes.fill(7, -8);
        const ciphertextBase64 = fromByteArray(bytes);
        server.state = { ...server.state, blob: { ...blob, ciphertextBase64 } };
      },
    ],
    [
      "a backup of a later protocol",
      "backup_from_newer_app",
      async ({ server }) => {
        const blob = server.state.blob!;
        const bytes = toByteArray(blob.ciphertextBase64);
        // The format, in the first byte of the envelope.
        bytes[0] = 99;
        const changed = {
          ciphertextBase64: fromByteArray(bytes),
          checksumSHA256: bytesToHex(sha256(bytes)),
        };
        server.state = { ...server.state, blob: { ...blob, ...changed } };
      },
    ],
    [
      "a backup of protocol 1",
      "backup_from_earlier_version",
      async ({ server }) => {
        server.state = { entries: [], deliveries: [], recoveryPackage: null, blob: earlierBlob };
      },
    ],
    [
      "a backup of protocol 1 beside a list",
      "backup_from_earlier_version",
      async ({ server }) => {
        server.state = { ...server.state, blob: earlierBlob };
      },
    ],
    [
      "no connection",
      "network_failed",
      async ({ server }) => {
        server.intercept("getRecoveryPackage", lostRequest);
      },
    ],
    [
      "too little memory",
      "out_of_memory",
      async () => {
        jest.spyOn(snapshotService, "decodeSyncSnapshot").mockImplementationOnce(() => {
          throw new RangeError("Array buffer allocation failed");
        });
      },
    ],
    [
      "a list that takes no further entry",
      "device_list_full",
      async () => {
        jest.replaceProperty(registryRules, "MAX_REGISTRY_ENTRIES", 1 as never);
      },
    ],
    [
      "a key for the phrase that does not fit",
      "recovery_key_refused_numbered",
      async ({ server }, owner) => {
        const { device } = (await readPresentState(owner.context)) as ReadyState;
        server.state = {
          ...server.state,
          recoveryPackage: sealWrongKey(server.state.recoveryPackage!, RECOVERY, device),
        };
      },
    ],
    [
      "no key for the phrase",
      "recovery_key_refused",
      async ({ server }) => {
        server.state = { ...server.state, recoveryPackage: null };
      },
    ],
    [
      "a no",
      "join_declined",
      async ({ ask }) => {
        ask.mockResolvedValueOnce(null);
      },
    ],
    [
      "a screen that was closed during the question",
      "sync_not_prepared",
      async ({ ask, server, isScreenOpen }) => {
        ask.mockImplementationOnce(async () => {
          isScreenOpen.mockReturnValue(false);
          return { keepCodes: codesOf(server) };
        });
      },
    ],
  ];

  it.each(cases)("%s, on a new phone and on one that is signed in", async (_, code, prepare) => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    const before = await phone.state();
    const phrase = (await prepare(phone, owner)) ?? PHRASE;

    expect(await phone.recover(phrase)).toEqual(refusal(code));
    expect(await phone.state()).toEqual(before);
    expect(phone.client.attachDevice).not.toHaveBeenCalled();
    expect(phone.client.writeState).not.toHaveBeenCalled();

    phone.isScreenOpen.mockReturnValue(true);
    await phone.signIn();
    const signedIn = await phone.state();
    await prepare(phone, owner).catch(() => undefined);
    expect(await phone.adopt(phrase)).toEqual(refusal(code));
    expect(await phone.state()).toEqual(signedIn);
    expect(phone.client.writeState).not.toHaveBeenCalled();
  });

  it.each([
    ["is from a newer app", { schemaVersion: 999 }, "backup_from_newer_app"],
    ["is not a diary", { profile: null }, "invalid_payload"],
  ])("a backup that opens and %s", async (_, fields, code) => {
    const { server } = await createAccount({ change: (own) => ({ ...own, ...fields }) });
    const phone = await createOwnPhone(server);
    const before = await phone.state();

    expect(await phone.recover()).toEqual(refusal(code));
    expect(phone.ask).not.toHaveBeenCalled();
    expect(await phone.state()).toEqual(before);
  });

  it("a key that does not fit, whose maker this phone knows by name", async () => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    const removed = await phone.ownID();
    await change(server, owner, (own) => removeDevices({ ...own, deviceIDs: [removed] }));
    const { device } = (await readPresentState(owner.context)) as ReadyState;
    const recoveryPackage = sealWrongKey(server.state.recoveryPackage!, RECOVERY, device);
    server.state = { ...server.state, recoveryPackage };

    expect(await phone.adopt()).toEqual({
      ok: false,
      errorCode: "recovery_key_refused_named",
      deviceName: "Owner",
    });
    expect(await phone.ownID()).toBe(removed);
  });

  it("a screen that has no question to ask", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    const before = await phone.state();
    expect(await phone.recover(PHRASE, null)).toEqual(refusal("join_declined"));
    expect(await phone.state()).toEqual(before);
  });

  it("a server that does not attach the device", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    const before = await phone.state();
    phone.client.attachDevice.mockResolvedValueOnce({ ok: false, errorCode: "too_many_devices" });

    expect(await phone.recover()).toEqual(refusal("too_many_devices"));
    expect(await phone.state()).toEqual(before);
  });

  it.each([
    ["self_hosted", "attaching", false],
    ["self_hosted", "attaching", true],
    ["managed", "attaching", false],
    ["managed", "attaching", true],
    ["self_hosted", "asking", false],
    ["managed", "asking", false],
  ] as const)(
    "another sign-in meanwhile, %s, while %s, with a key before: %s",
    async (mode, moment, isSignedIn) => {
      const { server } = await createAccount();
      const phone = await createOwnPhone(server, mode);
      if (isSignedIn) {
        await phone.signIn();
      }
      const others = createSyncSecretsRecordFor(OTHER_PHRASE, NAME, NOW);
      const signInElsewhere = () =>
        phone.secretStore.writeSyncSecrets(others);
      if (moment === "attaching") {
        phone.client.attachDevice.mockImplementationOnce(async () => {
          await signInElsewhere();
          return { ok: true } as never;
        });
      } else {
        phone.isScreenOpen.mockReturnValue(true);
        // Past the check after the answer, and before anything is sent.
        const { readSyncSecrets } = phone.secretStore;
        phone.ask.mockImplementationOnce(async () => {
          let reads = 0;
          jest.spyOn(phone.secretStore, "readSyncSecrets").mockImplementation(async () => {
            reads += 1;
            return reads > 2 ? others : readSyncSecrets();
          });
          return { keepCodes: codesOf(server) };
        });
      }
      phone.client.attachDevice.mockClear();
      phone.client.removeDevice.mockClear();

      expect(await phone.recover()).toEqual(refusal("sign_in_superseded"));
      expect(await phone.secretStore.readSyncSecrets()).toMatchObject({ device: others.device });
      expect(await phone.days()).toEqual([OWN_DAY]);
      expect(phone.client.attachDevice).toHaveBeenCalledTimes(moment === "asking" ? 0 : 1);
      // Nothing on this phone uses the device that was attached for this attempt.
      expect(phone.client.removeDevice).toHaveBeenCalledTimes(moment === "attaching" ? 1 : 0);
    },
  );

  it("another sign-in of the same device meanwhile, which stays attached", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.signIn();
    const own = (await phone.secretStore.readSyncSecrets())!;
    const again = { ...own, masterKeyHex: "ab".repeat(32) };
    phone.client.removeDevice.mockClear();
    phone.client.attachDevice.mockImplementationOnce(async () => {
      await phone.secretStore.writeSyncSecrets(again);
      return { ok: true } as never;
    });

    expect(await phone.recover()).toEqual(refusal("sign_in_superseded"));
    expect(phone.client.removeDevice).not.toHaveBeenCalled();
  });

  it("a server that shows this phone's own list under another account", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    const before = await phone.state();
    phone.client.login.mockResolvedValue({
      ok: true,
      auth: { accountID: "account-2", sessionToken: "session-2" },
    } as never);

    expect(await phone.recover()).toEqual(refusal("phrase_of_other_account"));
    expect(await phone.state()).toEqual(before);
  });

  it("a server that does not attach a phone that is in the list", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    const before = await phone.state();
    phone.client.attachDevice.mockResolvedValueOnce({ ok: false, errorCode: "network_failed" });

    expect(await phone.recover()).toEqual(refusal("network_failed"));
    expect(await phone.state()).toEqual(before);
  });

  it("a server that shows another list than the one this phone is in", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    const before = await phone.state();
    server.state = (await createAccount({ phrase: OTHER_PHRASE })).server.state;

    expect(await phone.adopt()).toEqual(refusal("other_list_shown"));
    expect(await phone.recover()).toEqual(refusal("other_list_shown"));
    expect(await phone.state()).toEqual(before);
  });

  it("keys that this app cannot read", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    jest.spyOn(phone.keyStore, "readDeviceKeySeeds").mockRejectedValue(new Error("locked"));
    expect(await phone.recover()).toEqual(refusal("device_state_unavailable"));
    expect(await phone.days()).toEqual([OWN_DAY]);
  });
});

describe("an answer that cannot be carried out", () => {
  it("is asked for again before anything is replaced", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    const before = await phone.state();
    const [code] = codesOf(server);
    phone.ask
      .mockResolvedValueOnce({ keepCodes: ["0000-0000"] })
      .mockResolvedValueOnce({ keepCodes: [code!, code!, "1"] })
      .mockResolvedValueOnce(null);

    expect(await phone.recover()).toEqual(refusal("join_declined"));
    const [first, second, third] = questions(phone).map(({ problem }) => problem);
    expect(first).toBeNull();
    expect(second).not.toBeNull();
    expect(third).not.toBeNull();
    expect(await phone.state()).toEqual(before);
  });

  it("says that the list has no room for all of them", async () => {
    const { server } = await createAccount();
    // As with the dozens of devices that fill an entry: no room for one more.
    const { length } = toByteArray(server.state.entries[0]!.body);
    jest.replaceProperty(signedObject, "MAX_ENTRY_BODY_BYTES", (length + 100) as never);
    const phone = await createOwnPhone(server);
    phone.ask.mockResolvedValueOnce({ keepCodes: codesOf(server) }).mockResolvedValueOnce(null);

    expect(await phone.recover()).toEqual(refusal("join_declined"));
    expect(questions(phone)).toMatchObject([{ problem: null }, { problem: "too_many_devices" }]);
    expect(await phone.days()).toEqual([OWN_DAY]);
  });
});

describe("a list that changes on the way", () => {
  it("is shown again, and the import does not run again", async () => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    const tablet = createPhone(server, "tablet");
    phone.ask.mockImplementationOnce(async () => {
      const keepCodes = codesOf(server);
      await joinWithPhrase(tablet, server, RECOVERY);
      await backUpAgain(owner, "2026-03-09");
      return { keepCodes };
    });
    const { replaceAllLocalData } = phone.storage;
    const imports = jest.spyOn(phone.storage, "replaceAllLocalData");
    imports.mockImplementation(replaceAllLocalData);

    expect(await phone.recover()).toMatchObject({
      ok: true,
      joinedAccount: { hasOtherBackup: true },
    });
    expect(questions(phone)).toMatchObject([
      { diary: "replaced", problem: null },
      { diary: "kept", problem: "list_changed", devices: [{}, { name: "Second" }] },
    ]);
    expect(imports).toHaveBeenCalledTimes(1);
    expect(await phone.days()).toEqual([BACKUP_DAY]);
    expect(idsOf(server)).toHaveLength(3);
  });

  it("is shown again also where the account has no backup", async () => {
    const { server } = await createAccount();
    server.state = { ...server.state, blob: null };
    const phone = await createOwnPhone(server);
    phone.ask.mockImplementationOnce(async () => {
      const keepCodes = codesOf(server);
      await joinWithPhrase(createPhone(server, "tablet"), server, RECOVERY);
      return { keepCodes };
    });

    expect(await phone.recover()).toMatchObject({ ok: true });
    expect(questions(phone)).toMatchObject([
      { diary: "uploaded", problem: null },
      { diary: "uploaded", problem: "list_changed" },
    ]);
    expect(await phone.days()).toEqual([OWN_DAY]);
  });

  it("leaves a phone that can go on when the person says no there", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    phone.ask
      .mockImplementationOnce(async () => {
        const keepCodes = codesOf(server);
        await joinWithPhrase(createPhone(server, "tablet"), server, RECOVERY);
        return { keepCodes };
      })
      .mockResolvedValueOnce(null);

    expect(await phone.recover()).toMatchObject({
      ...refusal("join_unfinished_diary_taken"),
      signedIn: { preferences: { lastSyncedAt: expect.any(String) } },
    });
    expect(await phone.upload()).toEqual(refusal("device_not_joined"));
    expect(await phone.adopt()).toMatchObject({ ok: true });
    await expectJoined(phone);
  });
});

describe("a stop after the answer", () => {
  it("in front of the list says so, and the phrase alone finishes it", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    for (let time = 0; time < 2; time += 1) {
      server.intercept("writeState", lostRequest);
    }

    expect(await phone.recover()).toMatchObject({
      ...refusal("join_unfinished_diary_taken"),
      signedIn: { ok: true, preferences: { setupStatus: "connected" } },
    });
    await phone.keep("2026-03-05");
    expect(await phone.upload()).toMatchObject({ ok: false });
    expect(await phone.adopt()).toMatchObject({ ok: true });
    expect(questions(phone)[1]).toMatchObject({ diary: "kept", waitingLeavesOut: [] });
    // What was written in between is not replaced by a second import.
    expect(await phone.days()).toEqual([BACKUP_DAY, "2026-03-05"]);
    await expectJoined(phone);
  });

  it.each([
    ["the sign-in", "join_unfinished", OWN_DAY],
    ["the import", "join_unfinished_diary_taken", BACKUP_DAY],
  ])("because the screen was closed after %s says so too", async (step, code, day) => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    const closeAfter = <T extends object>(target: T, name: keyof T) => {
      const write = target[name] as (...args: unknown[]) => Promise<unknown>;
      target[name] = (async (...args: unknown[]) => {
        const written = await write(...args);
        phone.isScreenOpen.mockReturnValue(false);
        return written;
      }) as T[keyof T];
    };
    if (step === "the import") {
      closeAfter(phone.storage, "replaceAllLocalData");
    } else {
      closeAfter(phone.secretStore, "writeSyncSecrets");
    }

    expect(await phone.recover()).toMatchObject(refusal(code));
    expect(await phone.days()).toEqual([day]);
    expect(phone.client.writeState).not.toHaveBeenCalled();
  });

  it("before the old place was given up asks again before the diary is replaced", async () => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    const removed = await phone.ownID();
    await change(server, owner, (own) => removeDevices({ ...own, deviceIDs: [removed] }));
    await backUpAgain(owner, BACKUP_DAY);
    await phone.keep("2026-03-05");
    const kept = await phone.days();
    jest.spyOn(joinEngine, "leaveOldPlace").mockRejectedValueOnce(new Error("killed"));
    expect(await phone.adopt()).toMatchObject(refusal("join_unfinished"));
    expect(await phone.days()).toEqual(kept);

    // The notes about the diary are gone with the earlier keys, so nothing says "kept".
    phone.ask.mockResolvedValueOnce(null);
    expect(await phone.adopt()).toMatchObject({ ok: false });
    expect(questions(phone).at(-1)).toMatchObject({ diary: "replaced" });
    expect(await phone.days()).toEqual(kept);
  });

  it.each([
    ["because the account takes no backup of this size", "backup_too_large"],
    ["because the account takes no further backup", "no_further_backup"],
  ] as const)("%s says that keeping every device goes on", async (_, status) => {
    const { server, owner } = await createAccount();
    await joinWithPhrase(createPhone(server, "tablet"), server, RECOVERY);
    const phone = await createOwnPhone(server);
    phone.ask.mockImplementationOnce(async () => ({
      keepCodes: codesOf(server, [owner.context.deviceID]),
    }));
    jest.spyOn(joinEngine, "joinAccount").mockResolvedValueOnce({ status });

    expect(await phone.recover()).toMatchObject({
      ...refusal("join_backup_not_taken_diary_taken"),
      signedIn: { ok: true },
    });
    expect(await phone.days()).toEqual([BACKUP_DAY]);
    // With every code entered no new backup is sent.
    expect(await phone.adopt()).toMatchObject({ ok: true });
    expect(phone.client.putBackup).not.toHaveBeenCalled();
    expect(idsOf(server)).toHaveLength(3);
  });

  it("says that the diary is the earlier one where the account has no backup to take", async () => {
    const { server } = await createAccount();
    server.state = { ...server.state, blob: null };
    const phone = await createOwnPhone(server);
    jest
      .spyOn(joinEngine, "joinAccount")
      .mockResolvedValueOnce({ status: "backup_too_large" });

    expect(await phone.recover()).toMatchObject(refusal("join_backup_not_taken"));
    expect(await phone.days()).toEqual([OWN_DAY]);
  });

  it.each([
    [true, "join_list_full_diary_taken", BACKUP_DAY],
    [false, "join_list_full", OWN_DAY],
  ])("because the last place was taken meanwhile asks nothing more (a backup: %s)", async (hasBackup, code, day) => {
    const { server } = await createAccount();
    if (!hasBackup) {
      server.state = { ...server.state, blob: null };
    }
    const phone = await createOwnPhone(server);
    phone.ask.mockImplementationOnce(async () => {
      const keepCodes = codesOf(server);
      await joinWithPhrase(createPhone(server, "tablet"), server, RECOVERY);
      jest.replaceProperty(registryRules, "MAX_REGISTRY_ENTRIES", 2 as never);
      return { keepCodes };
    });

    expect(await phone.recover()).toMatchObject({ ...refusal(code), signedIn: { ok: true } });
    expect(phone.ask).toHaveBeenCalledTimes(1);
    expect(await phone.days()).toEqual([day]);
    expect(idsOf(server)).toHaveLength(2);
    // The way on where no listed device is left: the screen offers it beside this code.
    expect(await phone.upload()).toEqual(refusal("device_not_joined"));
  });

  it("because the entry could not be built for a full list says so too", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    jest
      .spyOn(joinEngine, "joinAccount")
      .mockResolvedValueOnce({ status: "not_built", reason: "chain_full" });
    expect(await phone.recover()).toMatchObject(refusal("join_list_full_diary_taken"));
  });

  it("does not call a phone signed in that another sign-in took over", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    const others = createSyncSecretsRecordFor(OTHER_PHRASE, NAME, NOW);
    const { addDeviceKeySeeds } = phone.keyStore;
    jest.spyOn(phone.keyStore, "addDeviceKeySeeds").mockImplementation(async (...args) => {
      await phone.secretStore.writeSyncSecrets(others);
      return addDeviceKeySeeds(...args);
    });

    expect(await phone.recover()).toMatchObject(refusal("sync_not_prepared"));
    expect(await phone.secretStore.readSyncSecrets()).toMatchObject({ device: others.device });
    expect(await phone.days()).toEqual([OWN_DAY]);
  });

  it("does not say that the diary stayed when the key is missing after the import", async () => {
    const { server, owner } = await createAccount();
    const phone = await createOwnPhone(server);
    const state = (await readPresentState(owner.context)) as ReadyState;
    jest
      .spyOn(joinEngine, "joinAccount")
      .mockResolvedValue({ status: "joined", state: { ...state, epochKey: null }, stillListed: [] });

    expect(await phone.recover()).toMatchObject(refusal("join_unfinished_diary_taken"));
    expect(await phone.days()).toEqual([BACKUP_DAY]);
  });

  it("finds its entry when only the answer was lost", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    server.intercept("writeState", lostAnswer);

    expect(await phone.recover()).toMatchObject({ ok: true });
    expect(server.state.entries).toHaveLength(2);
  });

  it("asks whether to go on with the devices of the earlier attempt", async () => {
    const { server, owner } = await createAccount();
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server, RECOVERY);
    const phone = await createOwnPhone(server);
    phone.ask.mockImplementationOnce(async () => ({
      keepCodes: codesOf(server, [owner.context.deviceID]),
    }));
    for (let time = 0; time < 2; time += 1) {
      server.intercept("writeState", lostRequest);
    }
    expect(await phone.recover()).toMatchObject(refusal("join_unfinished_diary_taken"));

    phone.ask.mockImplementationOnce(async () => ({ keepCodes: codesOf(server) }));
    phone.ask.mockImplementationOnce(async () => ({
      keepCodes: codesOf(server, [owner.context.deviceID]),
    }));
    expect(await phone.adopt()).toMatchObject({ ok: true });
    const waitingLeavesOut = [{ deviceID: tablet.context.deviceID }];
    expect(questions(phone).slice(1)).toMatchObject([
      { problem: null, waitingLeavesOut },
      { problem: "other_choice_waiting", waitingLeavesOut },
    ]);
    expect(idsOf(server)).toEqual([owner.context.deviceID, await phone.ownID()]);
  });

  it.each([
    "and every one after it",
    "alone",
  ])("at any single write, %s, leaves a whole diary, and the next attempt finishes", async (which) => {
    const seen = new Set<string>();
    let stopAt = 0;
    for (let isDone = false; !isDone; stopAt += 1) {
      const { server, owner } = await createAccount();
      const phone = await createOwnPhone(server);
      let count = 0;
      const stopIn = <T extends object>(target: T, name: keyof T) => {
        const write = target[name] as (...args: unknown[]) => Promise<unknown>;
        target[name] = (async (...args: unknown[]) => {
          count += 1;
          if (which === "alone" ? count === stopAt + 1 : count > stopAt) {
            throw new Error("stopped");
          }
          return write(...args);
        }) as T[keyof T];
        return () => {
          target[name] = write as T[keyof T];
        };
      };
      const undo = [
        stopIn(phone.storage, "replaceAllLocalData"),
        stopIn(phone.storage, "writeDeviceRegistryEntries"),
        stopIn(phone.storage, "writePendingRegistryEntry"),
        stopIn(phone.storage, "writeSyncPreferencesRecord"),
        stopIn(phone.keyStore, "addDeviceKeySeeds"),
        stopIn(phone.keyStore, "updateRegistryTrust"),
        stopIn(phone.secretStore, "writeSyncSecrets"),
        stopIn(phone.client, "attachDevice"),
        stopIn(phone.client, "writeState"),
      ];

      const first = await phone.recover().catch(() => ({ ok: false, errorCode: "threw" }));
      undo.forEach((restore) => restore());
      const days = await phone.days();
      const errorCode = "errorCode" in first ? first.errorCode : "joined";
      seen.add(errorCode);
      isDone = count <= stopAt;
      const isTaken = errorCode === "joined" || errorCode === "join_unfinished_diary_taken";
      expect(days).toEqual([isTaken ? BACKUP_DAY : OWN_DAY]);

      if (errorCode !== "joined") {
        expect(await phone.recover()).toMatchObject({ ok: true });
      }
      expect(await phone.days()).toEqual([BACKUP_DAY]);
      expect(idsOf(server)).toEqual([owner.context.deviceID, await phone.ownID()]);
      expect(server.state.entries).toHaveLength(2);
      await expectJoined(phone);
    }
    expect([...seen]).toEqual(
      expect.arrayContaining(["join_unfinished", "join_unfinished_diary_taken", "joined"]),
    );
  });
});

describe("a phone that belongs to another account", () => {
  it("gives up its place there only after the yes, and takes a new id and a new key", async () => {
    const first = await createAccount();
    const phone = await createOwnPhone(first.server);
    await phone.recover();
    const before = (await phone.secretStore.readSyncSecrets())!;
    const other = await createAccount({ phrase: OTHER_PHRASE });
    await backUpAgain(other.owner, "2026-04-04");
    first.server.state = other.server.state;
    phone.client.login.mockResolvedValue({
      ok: true,
      auth: { accountID: "account-2", sessionToken: "session-2" },
    } as never);
    const held = await phone.state();

    phone.ask.mockResolvedValueOnce(null);
    expect(await phone.recover(OTHER_PHRASE)).toEqual(refusal("join_declined"));
    expect(await phone.state()).toEqual(held);
    expect(await phone.recover()).toEqual(refusal("phrase_of_other_account"));

    expect(await phone.recover(OTHER_PHRASE)).toMatchObject({
      ok: true,
      preferences: { accountId: "account-2" },
    });
    expect(questions(phone).at(-1)).toMatchObject({ leavesOldPlace: true, diary: "replaced" });
    const after = (await phone.secretStore.readSyncSecrets())!;
    expect(after.device.deviceID).not.toBe(before.device.deviceID);
    expect(after.masterKeyHex).not.toBe(before.masterKeyHex);
    expect(await phone.days()).toEqual(["2026-04-04"]);
    await expectJoined(phone);
  });

  it("takes a new id and a new key also where it was in no list", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.signIn();
    const before = (await phone.secretStore.readSyncSecrets())!;
    phone.client.login.mockResolvedValue({
      ok: true,
      auth: { accountID: "account-2", sessionToken: "session-2" },
    } as never);

    expect(await phone.recover()).toMatchObject({ ok: true });
    const after = (await phone.secretStore.readSyncSecrets())!;
    expect(after.device.deviceID).not.toBe(before.device.deviceID);
    expect(after.masterKeyHex).not.toBe(before.masterKeyHex);
    await expectJoined(phone);
  });

  it("stops, and can go on, when the keys of the earlier place cannot be removed", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    server.state = (await createAccount({ phrase: OTHER_PHRASE })).server.state;
    phone.client.login.mockResolvedValue({
      ok: true,
      auth: { accountID: "account-2", sessionToken: "session-2" },
    } as never);
    jest.spyOn(phone.keyStore, "clearDeviceKeys").mockRejectedValueOnce(new Error("locked"));

    expect(await phone.recover(OTHER_PHRASE)).toMatchObject(refusal("join_unfinished"));
    expect(phone.client.writeState).toHaveBeenCalledTimes(1);
    expect(await phone.adopt(OTHER_PHRASE)).toMatchObject({ ok: true });
    await expectJoined(phone);
  });

  it("goes on through the earlier protocol where the other account has nothing yet", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.recover();
    phone.client.login.mockResolvedValue({
      ok: true,
      auth: { accountID: "account-2", sessionToken: "session-2" },
    } as never);
    const empty = { entries: [], deliveries: [], recoveryPackage: null, blob: null };

    server.state = empty;
    expect(await phone.recover()).toEqual(refusal("recovery_package_not_found"));
    server.state = { ...empty, blob: earlierBlob };
    expect(await phone.recover()).toEqual(refusal("backup_from_earlier_version"));
    server.state = empty;
    server.intercept("getBlob", lostRequest);
    phone.client.getBlob.mockImplementation(server.api.getBlob);
    expect(await phone.recover()).toEqual(refusal("network_failed"));
    expect(await phone.days()).toEqual([BACKUP_DAY]);
  });
});

/** Every text inside a value, also the ones inside base64, as a server can read it. */
function textsOf(value: unknown, depth = 0): string[] {
  if (typeof value === "string") {
    const inside: string[] = [value];
    if (depth < 3 && /^[A-Za-z0-9+/]{8,}={0,2}$/.test(value) && value.length % 4 === 0) {
      const text = Array.from(toByteArray(value), (byte) => String.fromCharCode(byte)).join("");
      inside.push(text);
      for (const [quoted] of text.matchAll(/[A-Za-z0-9+/]{8,}={0,2}/g)) {
        inside.push(...textsOf(quoted, depth + 1));
      }
    }
    return inside;
  }
  return value !== null && typeof value === "object"
    ? Object.values(value).flatMap((part) => textsOf(part, depth))
    : [];
}

describe("the code that this phone shows for the next one", () => {
  const show = async (phone: OwnPhone, isScreenOpen = () => true) =>
    readSyncDeviceCode(
      phone.storage,
      phone.secretStore,
      await phone.storage.readSyncPreferencesRecord(),
      { deviceKeyStore: phone.keyStore, isScreenOpen },
      ...phone.clients,
    );
  const codeOf = async (phone: OwnPhone) => {
    const shown = await show(phone);
    expect(shown).toMatchObject({ ok: true });
    return shown as Extract<typeof shown, { ok: true }>;
  };

  it("keeps this phone when another one joins, and changes nothing by being shown", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    expect(await phone.recover()).toMatchObject({ ok: true });
    const before = await phone.state();
    const first = await codeOf(phone);
    const { code, isCurrentList } = await codeOf(phone);
    expect(isCurrentList).toBe(true);
    expect(code).not.toBe(first.code);
    expect(await phone.state()).toEqual(before);

    const next = await createOwnPhone(server);
    next.ask.mockResolvedValue({ keepCodes: [code] });
    expect(await next.recover()).toMatchObject({ ok: true });
    expect(idsOf(server)).toEqual(
      expect.arrayContaining([await phone.ownID(), await next.ownID()]),
    );
    expect(idsOf(server)).toHaveLength(2);
  });

  it("is there without an answer of the server, and says that the list can be older", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    expect(await phone.recover()).toMatchObject({ ok: true });
    phone.client.getCapabilities.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    const { code, isCurrentList } = await codeOf(phone);
    expect(isCurrentList).toBe(false);
    expect(findDeviceByCode(registryOf(server.state.entries)!, code)).toEqual({
      ok: true,
      deviceID: await phone.ownID(),
    });
  });

  it("is none for a phone that has not joined, offline neither", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    await phone.signIn();
    expect(await show(phone)).toEqual(refusal("device_not_listed"));
    phone.client.getCapabilities.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    expect(await show(phone)).toMatchObject(refusal("network_failed"));
  });

  it("is none for a phone that another one left out", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    expect(await phone.recover()).toMatchObject({ ok: true });
    const next = await createOwnPhone(server);
    next.ask.mockResolvedValue({ keepCodes: [] });
    expect(await next.recover()).toMatchObject({ ok: true });
    expect(await show(phone)).toEqual(refusal("device_not_listed"));
  });

  it("is none while a change by this phone waits", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    expect(await phone.recover()).toMatchObject({ ok: true });
    jest.spyOn(ownCode, "readOwnDeviceCode").mockResolvedValue({ status: "change_waiting" });
    expect(await show(phone)).toEqual(refusal("device_change_waiting"));
  });

  it.each([
    ["the account is empty", { leftBehind: null }, "device_not_listed"],
    ["the server lost the list", { leftBehind: {} }, "device_list_shortened"],
    ["the list is refused", { status: "list_refused", reason: "broken" }, "device_list_refused"],
  ])("is none when %s", async (_name, found, errorCode) => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    expect(await phone.recover()).toMatchObject({ ok: true });
    jest.spyOn(ownCode, "readOwnDeviceCode").mockResolvedValue({
      status: "no_list",
      own: null,
      isEarlierVersion: false,
      ...found,
    } as never);
    expect(await show(phone)).toEqual(refusal(errorCode));
  });

  it("is none before a sign-in, and no server is asked", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    const asked = server.requests.length;
    const result = await readSyncDeviceCode(
      phone.storage,
      phone.secretStore,
      await phone.storage.readSyncPreferencesRecord(),
      { deviceKeyStore: phone.keyStore, isScreenOpen: () => true },
    );
    expect(result).toMatchObject({ ok: false });
    expect(server.requests).toHaveLength(asked);
  });

  it("is not read for a screen that was closed", async () => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server);
    expect(await phone.recover()).toMatchObject({ ok: true });
    phone.client.getCapabilities.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    expect(await show(phone, () => false)).toMatchObject({ ok: false });
  });
});

describe("the name of the device", () => {
  it.each(["self_hosted", "managed"] as const)("reaches no server, %s", async (mode) => {
    const { server } = await createAccount();
    const phone = await createOwnPhone(server, mode);
    expect(await phone.recover()).toMatchObject({ ok: true });
    expect(await phone.upload()).toMatchObject({ ok: true });
    await phone.signIn();

    const calls = [phone.client, phone.cloud].flatMap((api) =>
      Object.values(api).flatMap((method) => (jest.isMockFunction(method) ? method.mock.calls : [])),
    );
    const sent = textsOf([calls, server.requests]).map((text) => text.toLowerCase());
    const bytes = utf8ToBytes(NAME);
    for (const form of [NAME.toLowerCase(), bytesToHex(bytes), fromByteArray(bytes).toLowerCase()]) {
      expect(sent.filter((text) => text.includes(form))).toEqual([]);
    }
    const labels = phone.client.attachDevice.mock.calls.map(([, { deviceLabel }]) => deviceLabel);
    expect(new Set(labels)).toEqual(new Set(["device"]));
    // The search finds a name where there is one.
    expect(textsOf({ body: fromByteArray(utf8ToBytes(`{"label":"${NAME}"}.`)) }).join()).toContain(
      NAME,
    );
  });
});
