import { createEmptyDayLogRecord } from "../models/day-log";
import { createDeviceKeyStore } from "../security/device-key-store";
import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import { removeDevices } from "../security/protocol-v2-registry-builder";
import { acceptRegistryWithPhrase } from "../security/protocol-v2-registry-trust";
import { wrapMasterKeyWithRecoveryPhrase } from "../security/sync-crypto";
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
  type Phone,
  writeEntry,
} from "../test/sync-state-server";
import {
  countConfirmedPhraseDrops,
  dropConfirmedPhraseKeys,
  readConfirmedPhraseKeys,
} from "./confirmed-phrase-keys";
import * as registryState from "./device-registry-state";
import { loadDeviceRegistry } from "./device-registry-state";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient, SyncStateWrite } from "./sync-api-client";
import {
  changeSignedRecoveryPhrase,
  connectSyncAccount,
  makeFirstRecoveryPhrase,
  readSignedDevices,
  readUntoldPhraseNews,
  runSyncRestore,
  runSyncUpload,
  type UploadOverBackupGuard,
} from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncMode,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import { prepareSyncSetup } from "./sync-setup-service";
import * as snapshotService from "./sync-snapshot-service";
import { buildSyncSnapshot, encodeSyncSnapshot } from "./sync-snapshot-service";
import { confirmRecoveryPhrase } from "./sync-state-phrase";
import { createFirstState, saveNextBackup } from "./sync-state-write";
import {
  readSyncWipeEpoch,
  runSyncRestoreWrite,
  runSyncWipe,
  writeSyncSecretsUnlessWiped,
} from "./sync-wipe-epoch";

jest.mock("./protocol-v2-switch", () => ({ PROTOCOL_V2_ENABLED: true }));
jest.mock("./sync-state-load", () => ({
  loadStateRun: async () => jest.requireActual("./sync-state-run"),
  loadStateRemoveRun: async () => jest.requireActual("./sync-state-remove-run"),
  loadStateFirstPhrase: async () => jest.requireActual("./sync-state-first-phrase"),
}));

const mockDeviceKeys = createDeviceKeyStore(createInMemorySecureStoreBackend());
jest.mock("./app-wipe-scope-secret-stores", () => ({
  get deviceKeyStore() {
    return mockDeviceKeys;
  },
}));

const NOW = new Date("2026-03-20T08:10:00.000Z");
const PASSWORD = "very-secure-pass";
const ENDED = { ok: false as const, errorCode: "unauthorized" as const };

const capabilities = {
  mode: "self_hosted" as const,
  syncEnabled: true,
  recoverySupported: true,
  pushSupported: false,
  portalSupported: false,
  advancedCloudInsights: false,
  maxDevices: 5,
  maxBlobBytes: 1 << 20,
  protocolVersions: [1, 2],
};

type Changes = Partial<Record<keyof SyncAPIClient, unknown>>;

/** A phone whose person has made a key, seen its phrase and signed up. */
async function signUp(
  mode: SyncMode = "self_hosted",
  changes: Changes = {},
  phraseIs?: "confirmed before",
) {
  await mockDeviceKeys.clearDeviceKeys();
  dropConfirmedPhraseKeys();
  const server = createSyncStateServer();
  const auth = { accountID: "account-1", sessionToken: "session-1", sessionExpiresAt: "" };
  const session = {
    accountID: "account-1",
    login: "a3f9-0c12-77be-4d01",
    entitlement: { syncAllowed: true },
  };
  const client = {
    ...server.api,
    register: async () => ({ ok: true, auth }),
    login: async () => ({ ok: true, auth: { ...auth, accountID: "account-2" } }),
    attachDevice: async () => ({ ok: true }),
    getCapabilities: jest.fn(async () => ({ ok: true, capabilities })),
    getRecoveryKey: jest.fn(),
    putRecoveryKey: jest.fn(),
    putBlob: jest.fn(),
    rekey: jest.fn(),
    ...changes,
  } as unknown as jest.Mocked<SyncAPIClient>;
  const cloud = {
    register: async () => ({ ok: true, auth: { ...auth, ...session, sessionToken: "cloud-1" } }),
    getSession: jest.fn(async () => ({ ok: true, session })),
    createSyncSession: jest.fn(async () => ({ ok: true, auth })),
  } as unknown as jest.Mocked<ManagedCloudAPIClient>;
  const clients = [() => client, () => cloud] as const;

  const storage = createVolatileWebAppStorage();
  const secretStore = createSyncSecretStore(createInMemorySecureStoreBackend());
  const prepared = await prepareSyncSetup(
    storage,
    secretStore,
    {
      ...createDefaultSyncPreferencesRecord(),
      mode,
      endpointInput: mode === "self_hosted" ? "https://sync.example.test" : "",
      deviceLabel: "Pixel 7",
    },
    NOW,
    true,
    mockDeviceKeys,
  );
  if (!prepared.ok) {
    throw new Error(prepared.errorCode);
  }
  const confirmPhrase = () => confirmRecoveryPhrase(secretStore, prepared.recoveryPhrase);
  if (phraseIs === "confirmed before") {
    expect(await confirmPhrase()).toBe("confirmed");
  }
  const signIn = async (preferences: SyncPreferencesRecord, how: "register" | "login") => {
    const connected = await connectSyncAccount(
      storage,
      secretStore,
      preferences,
      { login: "person", password: PASSWORD },
      how,
      NOW,
      ...clients,
      { confirmAccountKeyReplacement: async () => true },
    );
    if (!connected.ok) {
      throw new Error(connected.errorCode);
    }
    return connected.preferences;
  };
  const preferences = await signIn(prepared.preferences, "register");

  const isScreenOpen = jest.fn(() => true);
  return {
    server,
    client,
    cloud,
    storage,
    secretStore,
    preferences,
    signIn,
    isScreenOpen,
    recoveryPhrase: prepared.recoveryPhrase,
    confirmPhrase,
    keep: (date: `${number}-${number}-${number}`) =>
      storage.writeDayLogRecord({ ...createEmptyDayLogRecord(date), isPeriod: true }),
    hasDay: async (date: `${number}-${number}-${number}`) =>
      (await storage.readStoredDayLogRecord(date)) !== null,
    upload: (guard?: UploadOverBackupGuard["confirmUploadOverExistingBackup"]) =>
      runSyncUpload(
        storage,
        secretStore,
        preferences,
        NOW,
        ...clients,
        guard && { confirmUploadOverExistingBackup: guard },
        undefined,
        { isScreenOpen, deviceKeyStore: mockDeviceKeys },
      ),
    restore: () =>
      runSyncRestore(storage, secretStore, preferences, ...clients, undefined, undefined, {
        isScreenOpen,
        deviceKeyStore: mockDeviceKeys,
      }),
  };
}

type SignedUp = Awaited<ReturnType<typeof signUp>>;

/** The same with a first backup on the server. */
async function backUp(mode?: SyncMode, changes?: Changes): Promise<SignedUp> {
  const phone = await signUp(mode, changes);
  await phone.keep("2026-03-01");
  expect(await phone.confirmPhrase()).toBe("confirmed");
  expect(await phone.upload()).toMatchObject({ ok: true });
  return phone;
}

const OTHER_PHRASE =
  "legal winner thank year wave sausage worth useful legal winner thank yellow";
const lostRequest = async () => ({ ok: false, errorCode: "network_failed" });

/** Another phrase for the same key, as after a rotation. */
async function changePhrase({ secretStore }: SignedUp): Promise<void> {
  const secrets = (await secretStore.readSyncSecrets())!;
  const wrappedKey = wrapMasterKeyWithRecoveryPhrase(OTHER_PHRASE, secrets.masterKeyHex);
  await secretStore.writeSyncSecrets({ ...secrets, wrappedKey });
}

const confirmOther = ({ secretStore }: SignedUp) =>
  confirmRecoveryPhrase(secretStore, OTHER_PHRASE);

/** The phone is bound to another account, by a flow that the run does not see. */
async function changeAccount({ storage }: SignedUp): Promise<void> {
  const stored = await storage.readSyncPreferencesRecord();
  await storage.writeSyncPreferencesRecord({ ...stored, accountId: "account-9" });
}

/** A second phone on the list, with a newer backup of its own. */
async function backUpElsewhere(
  { server, recoveryPhrase }: SignedUp,
  change: (snapshot: Awaited<ReturnType<typeof buildSyncSnapshot>>) => unknown = (own) => own,
): Promise<Phone> {
  const tablet = createPhone(server, "tablet");
  await joinWithPhrase(tablet, server, deriveRecoveryKeys(recoveryPhrase));
  const storage = createVolatileWebAppStorage();
  await storage.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-03-09"), isPeriod: true });
  const snapshot = encodeSyncSnapshot(change(await buildSyncSnapshot(storage, NOW)) as never);
  const input = { readSnapshot: async () => snapshot, maxBlobBytes: 1 << 20 };
  const asked = await saveNextBackup(tablet.context, input);
  const { shown } = asked as Extract<typeof asked, { status: "ask_first" }>;
  expect(await saveNextBackup(tablet.context, { ...input, agreed: shown })).toMatchObject({
    status: "saved",
  });
  return tablet;
}

const refusal = (errorCode: string) => ({ ok: false, errorCode });
const writes = ({ server }: SignedUp) =>
  server.requests.filter(({ method }) => method === "putBackup" || method === "writeState");

describe("the first backup", () => {
  it("waits for a phrase that the person has confirmed, and stores nothing of protocol 1", async () => {
    const phone = await signUp();
    await phone.keep("2026-03-01");

    expect(await phone.upload()).toEqual(refusal("recovery_phrase_needed"));
    expect(writes(phone)).toEqual([]);

    expect(await phone.confirmPhrase()).toBe("confirmed");
    const uploaded = await phone.upload();
    expect(uploaded).toMatchObject({
      ok: true,
      preferences: { setupStatus: "connected", lastSyncedAt: NOW.toISOString() },
    });
    expect(phone.server.state.entries).toHaveLength(1);
    expect(phone.server.state.blob).toMatchObject({ schemaVersion: 6, generation: 1 });
    const { putRecoveryKey, putBlob, rekey, getRecoveryKey } = phone.client;
    for (const call of [putRecoveryKey, putBlob, rekey, getRecoveryKey]) {
      expect(call).not.toHaveBeenCalled();
    }
    // The keys of the phrase have served.
    expect(readConfirmedPhraseKeys((await phone.secretStore.readSyncSecrets())!)).toBeNull();
    expect(await phone.storage.readSyncPreferencesRecord()).toMatchObject({
      lastRemoteGeneration: null,
    });

    await phone.keep("2026-03-02");
    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(phone.server.state.blob).toMatchObject({ generation: 2 });
  });

  it("goes on after a restart without the phrase, once the first request was sent", async () => {
    const phone = await signUp();
    await phone.confirmPhrase();
    phone.server.intercept("writeState", lostRequest);
    phone.server.intercept("writeState", lostRequest);
    expect(await phone.upload()).toEqual(refusal("network_failed"));
    dropConfirmedPhraseKeys();

    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(phone.server.state.entries).toHaveLength(1);
  });

  it("finds a first backup whose answer was lost", async () => {
    const phone = await signUp();
    await phone.confirmPhrase();
    phone.server.intercept("writeState", lostAnswer);

    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(phone.server.state.entries).toHaveLength(1);
  });

  it("does not take the backup of an earlier attempt that arrived late for its own", async () => {
    const phone = await signUp();
    await phone.confirmPhrase();
    phone.server.intercept("writeState", lostRequest);
    phone.server.intercept("writeState", lostRequest);
    expect(await phone.upload()).toEqual(refusal("network_failed"));
    const [late] = writes(phone);
    await phone.keep("2026-03-02");
    phone.server.intercept("writeState", async (send) => {
      await phone.server.api.writeState("session", late!.input as SyncStateWrite);
      return send();
    });

    const guard = jest.fn(async () => true);
    expect(await phone.upload(guard)).toMatchObject({ ok: true });
    expect(guard).toHaveBeenCalledTimes(1);
    expect(phone.server.state.blob).toMatchObject({ generation: 2 });
  });

  it("shows a new session to the cloud afterwards, and stands without it", async () => {
    const phone = await signUp("managed");
    await phone.confirmPhrase();
    phone.cloud.createSyncSession
      .mockImplementationOnce(phone.cloud.createSyncSession.getMockImplementation()!)
      .mockRejectedValueOnce(new Error("offline"));

    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(phone.cloud.createSyncSession).toHaveBeenCalledTimes(2);
  });

  it("clears the keys of an earlier identity first", async () => {
    const phone = await signUp();
    await ensureDeviceKeys(mockDeviceKeys, "ab".repeat(16), readSyncWipeEpoch());
    await phone.confirmPhrase();

    expect(await phone.upload()).toMatchObject({ ok: true });
    const { device } = (await phone.secretStore.readSyncSecrets())!;
    expect(
      await loadDeviceRegistry({ keyStore: mockDeviceKeys, storage: phone.storage }),
    ).toMatchObject({ device: { deviceID: device.deviceID } });
  });
});

describe("another phrase before the first backup", () => {
  /** After a restart nobody has the phrase that the keys were made with. */
  async function restarted(mode?: SyncMode) {
    const phone = await signUp(mode);
    await phone.keep("2026-03-01");
    dropConfirmedPhraseKeys();
    const { storage, secretStore, preferences, client, cloud, isScreenOpen } = phone;
    const shown: string[] = [];
    const showNewPhrase = jest.fn(async (recoveryPhrase: string) => {
      shown.push(recoveryPhrase);
      return true;
    });
    const source = {
      storage,
      secretStore,
      preferences,
      apiClientFactory: () => client,
      managedClientFactory: () => cloud,
      stateRun: { isScreenOpen, deviceKeyStore: mockDeviceKeys },
    };
    const another = () => makeFirstRecoveryPhrase({ ...source, showNewPhrase });
    return { ...phone, source, shown, showNewPhrase, another };
  }
  const opens = (phone: SignedUp, recoveryPhrase: string) =>
    acceptRegistryWithPhrase(phone.server.state.entries, deriveRecoveryKeys(recoveryPhrase)).ok;

  it.each(["self_hosted", "managed"] as const)(
    "opens the first backup, and the one from the sign-up nothing, %s",
    async (mode) => {
      const phone = await restarted(mode);
      expect(await phone.upload()).toEqual(refusal("recovery_phrase_needed"));
      const before = (await phone.secretStore.readSyncSecrets())!;

      expect(await phone.another()).toEqual({ ok: true });
      expect(writes(phone)).toEqual([]);
      const after = (await phone.secretStore.readSyncSecrets())!;
      expect({ ...after, wrappedKey: null }).toEqual({ ...before, wrappedKey: null });
      expect(JSON.stringify(after)).not.toContain(phone.shown[0]!);

      // Confirmed with its showing, so that the backup does not ask for it.
      expect(await phone.upload()).toMatchObject({ ok: true });
      expect(opens(phone, phone.shown[0]!)).toBe(true);
      expect(opens(phone, phone.recoveryPhrase)).toBe(false);
    },
  );

  it.each(["self_hosted", "managed"] as const)(
    "is what the list and a change of the phrase lead to, %s",
    async (mode) => {
      const { source, showNewPhrase, server } = await restarted(mode);
      const ask = jest.fn();
      const change = {
        ...source,
        now: NOW,
        askBeforePhraseChange: ask,
        askAboutCopy: ask,
        phraseQuestions: { showNewPhrase, askForCredentials: ask },
      };
      const needed = { ok: false, errorCode: "first_backup_needed" };
      expect(await readSignedDevices(source)).toMatchObject(needed);
      expect(await changeSignedRecoveryPhrase(change)).toMatchObject(needed);
      expect(await readUntoldPhraseNews(source)).toBeNull();
      expect(ask).not.toHaveBeenCalled();
      expect(showNewPhrase).not.toHaveBeenCalled();
      expect(server.state.entries).toEqual([]);
    },
  );

  it("changes nothing after a no, or an app that ends while it is shown", async () => {
    const phone = await restarted();
    const before = JSON.stringify(await phone.secretStore.readSyncSecrets());
    phone.showNewPhrase.mockImplementationOnce(async () => {
      expect(JSON.stringify(await phone.secretStore.readSyncSecrets())).toBe(before);
      return false;
    });
    expect(await phone.another()).toEqual({ ok: false, errorCode: "first_phrase_declined" });
    expect(JSON.stringify(await phone.secretStore.readSyncSecrets())).toBe(before);
    expect(await phone.confirmPhrase()).toBe("confirmed");
    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(opens(phone, phone.recoveryPhrase)).toBe(true);
  });

  it("is refused once there is a backup, also one that came while it was shown", async () => {
    const phone = await restarted();
    const before = JSON.stringify(await phone.secretStore.readSyncSecrets());
    phone.showNewPhrase.mockImplementationOnce(async () => {
      const other = createPhone(phone.server, "tablet");
      const created = await createFirstState(other.context, {
        label: "Tablet",
        recovery: deriveRecoveryKeys(OTHER_PHRASE),
        phraseFingerprint: "ab".repeat(32),
        snapshot: new Uint8Array(8),
        maxBlobBytes: 1 << 20,
      });
      expect(created).toMatchObject({ status: "created" });
      return true;
    });
    expect(await phone.another()).toMatchObject({ ok: false });
    expect(JSON.stringify(await phone.secretStore.readSyncSecrets())).toBe(before);
    phone.showNewPhrase.mockClear();
    expect(await phone.another()).toMatchObject({ ok: false });
    expect(phone.showNewPhrase).not.toHaveBeenCalled();
  });

  it("is refused while the first backup can still arrive under the earlier one", async () => {
    const phone = await restarted();
    await phone.confirmPhrase();
    phone.server.intercept("writeState", lostRequest);
    phone.server.intercept("writeState", lostRequest);
    expect(await phone.upload()).toEqual(refusal("network_failed"));
    expect(await phone.another()).toEqual(refusal("other_recovery_phrase_valid"));
    expect(phone.showNewPhrase).not.toHaveBeenCalled();
  });

  it("is refused where the cloud knows the phrase of the account already", async () => {
    const phone = await restarted("managed");
    const minted = await phone.cloud.createSyncSession("cloud-1");
    phone.cloud.createSyncSession.mockResolvedValue({
      ...minted,
      recoveryPhraseFingerprintHex: "ab".repeat(32),
    } as typeof minted);
    expect(await phone.another()).toEqual(refusal("recovery_phrase_needed"));
    expect(phone.showNewPhrase).not.toHaveBeenCalled();
  });

  /** Once for each read of the secrets after the yes, with `change` during that read. */
  async function atEachRead(
    change: (secretStore: SignedUp["secretStore"], held: SyncSecretsRecord) => Promise<unknown>,
    check: (
      result: Awaited<ReturnType<typeof makeFirstRecoveryPhrase>>,
      stored: SyncSecretsRecord | null,
    ) => void,
  ) {
    let moment = 0;
    for (let isReached = true; isReached; ) {
      moment += 1;
      const phone = await restarted();
      const { secretStore } = phone;
      const read = secretStore.readSyncSecrets.bind(secretStore);
      isReached = false;
      phone.showNewPhrase.mockImplementationOnce(async () => {
        let reads = 0;
        jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
          const held = await read();
          reads += 1;
          if (reads === moment && held) {
            isReached = true;
            await change(secretStore, held);
          }
          return held;
        });
        return true;
      });
      const result = await phone.another();
      if (isReached) {
        check(result, await read());
      } else {
        expect(result).toEqual({ ok: true });
      }
    }
    expect(moment).toBeGreaterThan(2);
  }

  it("keeps a session that is renewed at any moment before it is stored", () =>
    atEachRead(
      (secretStore, held) =>
        writeSyncSecretsUnlessWiped(
          secretStore,
          { ...held, managedRefreshToken: "made-up-renewed" },
          readSyncWipeEpoch(),
        ),
      (result, stored) => {
        expect(result).toEqual({ ok: true });
        expect(stored?.managedRefreshToken).toBe("made-up-renewed");
      },
    ));

  it("brings no keys back that are wiped at any moment before it is stored", () =>
    atEachRead(
      (secretStore) => runSyncWipe(() => secretStore.clearSyncSecrets()),
      (_result, stored) => expect(stored).toBeNull(),
    ));

  it("is refused where this phone has made the first backup already", async () => {
    const phone = await restarted();
    await phone.confirmPhrase();
    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(await phone.another()).toEqual(refusal("sync_state_changed"));
    expect(phone.showNewPhrase).not.toHaveBeenCalled();
  });

  it("is not stored over keys that were wiped while it was shown", async () => {
    const phone = await restarted();
    phone.showNewPhrase.mockImplementationOnce(async () => {
      await runSyncWipe(() => phone.secretStore.clearSyncSecrets());
      return true;
    });
    expect(await phone.another()).toMatchObject({ ok: false });
    expect(await phone.secretStore.readSyncSecrets()).toBeNull();
  });
});

describe("the confirmed phrase", () => {
  it("is taken only when it is the one of this phone's key", async () => {
    const phone = await signUp();
    const { secretStore } = phone;
    expect(await confirmRecoveryPhrase(secretStore, OTHER_PHRASE)).toBe("wrong_phrase");
    expect(await confirmRecoveryPhrase(secretStore, "not a phrase")).toBe("wrong_phrase");
    expect(await phone.upload()).toEqual(refusal("recovery_phrase_needed"));

    await secretStore.clearSyncSecrets();
    expect(await phone.confirmPhrase()).toBe("not_prepared");
  });

  it("serves no other identity, which cannot drop it either, and no wipe leaves it", async () => {
    const phone = await signUp();
    const secrets = (await phone.secretStore.readSyncSecrets())!;
    await phone.confirmPhrase();
    const device = { ...secrets.device, deviceID: "cd".repeat(16) };
    expect(readConfirmedPhraseKeys({ ...secrets, device })).toBeNull();
    expect(readConfirmedPhraseKeys(secrets)).not.toBeNull();

    await runSyncWipe(async () => undefined);
    expect(readConfirmedPhraseKeys(secrets)).toBeNull();
  });

  it("goes when new keys are made on the device", async () => {
    const phone = await signUp();
    await phone.confirmPhrase();
    const before = countConfirmedPhraseDrops();
    const stored = await phone.storage.readSyncPreferencesRecord();
    expect(
      await prepareSyncSetup(phone.storage, phone.secretStore, stored, NOW, true, mockDeviceKeys),
    ).toMatchObject({ ok: true });
    expect(countConfirmedPhraseDrops()).toBe(before + 1);
  });

  it("does not outlive a change of the phrase that keeps the key", async () => {
    const phone = await signUp();
    await phone.confirmPhrase();
    await changePhrase(phone);

    expect(await phone.upload()).toEqual(refusal("recovery_phrase_needed"));
    expect(writes(phone)).toEqual([]);
  });

  it("does not replace the one that an earlier attempt can still set", async () => {
    const phone = await signUp();
    await phone.confirmPhrase();
    phone.server.intercept("writeState", lostRequest);
    phone.server.intercept("writeState", lostRequest);
    await phone.upload();
    await changePhrase(phone);
    const { length } = writes(phone);

    for (const confirm of [async () => undefined, confirmOther]) {
      await confirm(phone);
      expect(await phone.upload()).toEqual(refusal("upload_over_backup_declined"));
      const no = jest.fn(async () => false);
      expect(await phone.upload(no)).toEqual(refusal("upload_over_backup_declined"));
      expect(no.mock.calls).toEqual([[expect.stringMatching(/^[0-9a-f]{64}$/), "earlier_phrase"]]);
      expect(writes(phone)).toHaveLength(length);
    }

    const yes = jest.fn(async () => true);
    expect(await phone.upload(yes)).toMatchObject({ ok: true });
    expect(yes).toHaveBeenCalledTimes(1);
    const own = deriveRecoveryKeys(phone.recoveryPhrase);
    expect(acceptRegistryWithPhrase(phone.server.state.entries, own)).toMatchObject({ ok: true });
    // The keys of the later phrase open nothing there.
    expect(readConfirmedPhraseKeys((await phone.secretStore.readSyncSecrets())!)).toBeNull();
  });

  it("does not stop an agreed list that arrives while the question is open", async () => {
    const phone = await signUp();
    await phone.confirmPhrase();
    phone.server.intercept("writeState", lostRequest);
    phone.server.intercept("writeState", lostRequest);
    await phone.upload();
    const [late] = writes(phone);
    await changePhrase(phone);
    await confirmOther(phone);

    const yes = jest.fn(async () => {
      await phone.server.api.writeState("session", late!.input as SyncStateWrite);
      return true;
    });
    expect(await phone.upload(yes)).toMatchObject({ ok: true });
    expect(phone.server.state.entries).toHaveLength(1);
  });

  it.each(["self_hosted", "managed"] as const)(
    "serves the first backup when it was confirmed before the sign-up, %s",
    async (mode) => {
      const phone = await signUp(mode, {}, "confirmed before");
      expect(await phone.upload()).toMatchObject({ ok: true });
      expect(phone.server.state.entries).toHaveLength(1);
    },
  );

  it("goes when an own server has ended the session", async () => {
    const phone = await signUp();
    await phone.confirmPhrase();
    phone.server.intercept("getRegistry", async () => ENDED);

    expect(await phone.upload()).toEqual(refusal("unauthorized"));
    expect(readConfirmedPhraseKeys((await phone.secretStore.readSyncSecrets())!)).toBeNull();
  });

  it("makes no list when the cloud names another phrase of the account", async () => {
    const phone = await signUp("managed");
    await phone.confirmPhrase();
    const minted = await phone.cloud.createSyncSession("cloud-1");
    phone.cloud.createSyncSession.mockResolvedValue({
      ...minted,
      recoveryPhraseFingerprintHex: "ab".repeat(32),
    } as typeof minted);

    expect(await phone.upload()).toEqual(refusal("managed_recovery_key_overwrite"));
    expect(writes(phone)).toEqual([]);
  });
});

describe("a run that something else crosses", () => {
  /** The next run finds no list, and the first one arrives before it sends its own. */
  const arriveLate = async (phone: SignedUp) => {
    await phone.confirmPhrase();
    phone.server.intercept("writeState", lostRequest);
    phone.server.intercept("writeState", lostRequest);
    await phone.upload();
    const [late] = writes(phone);
    phone.server.intercept("getRegistry", (send) => send());
    phone.server.intercept("getRegistry", async (send) => {
      await phone.server.api.writeState("session", late!.input as SyncStateWrite);
      return send();
    });
  };

  it("goes on when an earlier first list arrives before its own", async () => {
    const phone = await signUp();
    await arriveLate(phone);

    expect(await phone.upload(async () => true)).toMatchObject({ ok: true });
    expect(phone.server.state.entries).toHaveLength(1);
    expect(phone.server.state.blob).toMatchObject({ generation: 2 });
  });

  it("says so when that list names the phrase from before a change", async () => {
    const phone = await signUp();
    await arriveLate(phone);
    await changePhrase(phone);
    await confirmRecoveryPhrase(phone.secretStore, OTHER_PHRASE);

    expect(await phone.upload(async () => true)).toEqual(refusal("other_recovery_phrase_valid"));
    expect(phone.server.state.blob).toMatchObject({ generation: 1 });
  });

  it("refuses when the screen shows another connection than is stored", async () => {
    const phone = await backUp();
    const stored = await phone.storage.readSyncPreferencesRecord();
    const other = "https://other.example.test";
    await phone.storage.writeSyncPreferencesRecord({
      ...stored,
      endpointInput: other,
      normalizedEndpoint: other,
    });
    expect(await phone.upload()).toEqual(refusal("connection_replaced"));
  });

  it("keeps nothing for an account that was bound meanwhile", async () => {
    const phone = await backUp();
    phone.server.intercept("putBackup", async (send) => {
      await changeAccount(phone);
      return send();
    });
    expect(await phone.upload()).toEqual(refusal("sync_not_prepared"));

    const other = await backUp();
    await other.keep("2026-03-02");
    other.server.intercept("getBlob", async (send) => {
      await changeAccount(other);
      return send();
    });
    expect(await other.restore()).toEqual(refusal("sync_not_prepared"));
    expect(await other.hasDay("2026-03-02")).toBe(true);
  });

  it("stops when the secrets can no longer be read", async () => {
    const phone = await backUp();
    phone.server.intercept("getRegistry", async (send) => {
      jest.spyOn(phone.secretStore, "readSyncSecrets").mockRejectedValueOnce(new Error("locked"));
      return send();
    });
    expect(await phone.upload()).toEqual(refusal("sync_not_prepared"));
  });

  it("sends nothing under the session of a sign-in that replaced it", async () => {
    const phone = await backUp("managed");
    const sent = phone.server.requests.length;
    phone.server.intercept("getRegistry", async () => ENDED);
    const minted = await phone.cloud.createSyncSession("cloud-1");
    phone.cloud.createSyncSession.mockResolvedValueOnce(minted).mockImplementationOnce(async () => {
      await changePhrase(phone);
      return {
        ok: true,
        auth: { accountID: "account-1", sessionToken: "session-2", sessionExpiresAt: "" },
      } as typeof minted;
    });

    expect(await phone.upload()).toEqual(refusal("sync_not_prepared"));
    expect(phone.server.requests).toHaveLength(sent + 1);
  });

  it("renews no session after a sign-in replaced it", async () => {
    const phone = await backUp("managed");
    phone.cloud.createSyncSession.mockClear();
    phone.server.intercept("getRegistry", async () => {
      await changePhrase(phone);
      return ENDED;
    });

    expect(await phone.upload()).toEqual(refusal("sync_not_prepared"));
    expect(phone.cloud.createSyncSession).toHaveBeenCalledTimes(1);
  });

  it("asks for no new session after the first list when a sign-in came between", async () => {
    const phone = await signUp("managed");
    await phone.confirmPhrase();
    const { writeDeviceRegistryEntries: write } = phone.storage;
    jest.spyOn(phone.storage, "writeDeviceRegistryEntries").mockImplementation(async (...args) => {
      await changePhrase(phone);
      return write(...args);
    });

    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(phone.cloud.createSyncSession).toHaveBeenCalledTimes(1);
  });

  it("keeps a mark to ask first that something else set meanwhile", async () => {
    const phone = await backUp();
    phone.server.intercept("putBackup", async (send) => {
      const stored = await phone.storage.readSyncPreferencesRecord();
      await phone.storage.writeSyncPreferencesRecord(stored, { probeBeforeUpload: true });
      return send();
    });

    expect(await phone.upload()).toMatchObject({ ok: true });
    expect((await phone.storage.readSyncPreferencesRecord()).probeBeforeUpload).toBe(true);
  });

  it("makes no list when a renewal shows that the phrase of the account changed", async () => {
    const phone = await signUp("managed");
    await phone.confirmPhrase();
    const minted = await phone.cloud.createSyncSession("cloud-1");
    phone.server.intercept("getRegistry", async () => ENDED);
    phone.cloud.createSyncSession.mockResolvedValueOnce(minted).mockResolvedValue({
      ok: true,
      auth: { accountID: "account-1", sessionToken: "session-2", sessionExpiresAt: "" },
      recoveryPhraseFingerprintHex: "ab".repeat(8),
    } as typeof minted);

    expect(await phone.upload()).toEqual(refusal("sync_state_changed"));
    expect(await phone.upload()).toEqual(refusal("managed_recovery_key_overwrite"));
    expect(writes(phone)).toEqual([]);
  });

  it("says that the keys of an earlier identity could not be removed", async () => {
    const phone = await signUp();
    await ensureDeviceKeys(mockDeviceKeys, "ab".repeat(16), readSyncWipeEpoch());
    await phone.confirmPhrase();
    jest.spyOn(mockDeviceKeys, "clearDeviceKeys").mockRejectedValueOnce(new Error("locked"));

    expect(await phone.upload()).toEqual(refusal("device_state_unavailable"));
    expect(writes(phone)).toEqual([]);
  });

  it("passes on what the server says instead of its capabilities", async () => {
    const answer = {
      ok: false as const,
      errorCode: "rate_limited" as const,
      retryAfterSeconds: 30,
    };
    const phone = await signUp();
    phone.client.getCapabilities.mockResolvedValueOnce(answer);
    expect(await phone.upload()).toEqual(answer);
  });
});

describe("a backup that this app cannot restore", () => {
  it.each([
    ["a later format", () => ({ schemaVersion: 99 }), "backup_from_newer_app"],
    [
      "content of a later app",
      <S extends { dayLogs: object[] }>(own: S) => ({
        ...own,
        dayLogs: own.dayLogs.map((day) => ({ ...day, laterField: 1 })),
      }),
      "backup_from_newer_app",
    ],
    ["another shape", () => ({ schemaVersion: 1 }), "invalid_payload"],
  ])("leaves the diary alone: %s", async (_, change, errorCode) => {
    const phone = await backUp();
    await backUpElsewhere(phone, change);

    expect(await phone.restore()).toEqual(refusal(errorCode));
    expect(await phone.hasDay("2026-03-01")).toBe(true);
  });

  it("says that the memory did not suffice", async () => {
    const phone = await backUp();
    jest.spyOn(snapshotService, "decodeSyncSnapshot").mockImplementationOnce(() => {
      throw new RangeError("Array buffer allocation failed");
    });
    expect(await phone.restore()).toEqual(refusal("out_of_memory"));
  });
});

describe("a restore", () => {
  it("puts the backup in the place of the diary, which is then its basis", async () => {
    const phone = await backUp();
    await phone.storage.deleteDayLogRecord("2026-03-01");
    await phone.keep("2026-03-02");

    expect(await phone.restore()).toMatchObject({
      ok: true,
      entriesLeftOut: 0,
      preferences: { setupStatus: "connected" },
    });
    expect(await phone.hasDay("2026-03-01")).toBe(true);
    expect(await phone.hasDay("2026-03-02")).toBe(false);
    expect(await phone.upload()).toMatchObject({ ok: true });
  });

  it("takes another phone's newer backup, and the next upload asks nothing", async () => {
    const phone = await backUp();
    await backUpElsewhere(phone);

    expect(await phone.restore()).toMatchObject({ ok: true });
    expect(await phone.hasDay("2026-03-09")).toBe(true);
    const guard = jest.fn(async () => true);
    expect(await phone.upload(guard)).toMatchObject({ ok: true });
    expect(guard).not.toHaveBeenCalled();
  });

  it("says that there is no backup, and has the next upload ask", async () => {
    const phone = await signUp();
    const stored = await phone.storage.readSyncPreferencesRecord();
    await phone.storage.writeSyncPreferencesRecord(stored, { restoreInProgress: true });
    await phone.confirmPhrase();

    expect(await phone.upload()).toEqual(refusal("sync_not_prepared"));
    expect(await phone.restore()).toEqual(refusal("blob_not_found"));
    const guard = jest.fn(async () => false);
    expect(await phone.upload(guard)).toEqual(refusal("upload_over_backup_declined"));
    expect(writes(phone)).toEqual([]);
    guard.mockResolvedValue(true);
    expect(await phone.upload(guard)).toMatchObject({ ok: true });
    expect((await phone.storage.readSyncPreferencesRecord()).probeBeforeUpload).not.toBe(true);
  });

  it("reports a missing backup that it could not write down", async () => {
    const phone = await signUp();
    jest
      .spyOn(phone.storage, "updateSyncPreferencesRecord")
      .mockRejectedValueOnce(new Error("disk"));
    expect(await phone.restore()).toEqual(refusal("sync_not_prepared"));
  });

  it("stands when the basis is not kept, and has the next upload ask", async () => {
    const phone = await backUp();
    await backUpElsewhere(phone);
    const save = registryState.saveVerifiedBackup;
    const spy = jest.spyOn(registryState, "saveVerifiedBackup");
    spy.mockImplementation((...input) =>
      input[4] ? Promise.reject(new Error("disk")) : save(...input),
    );

    expect(await phone.restore()).toMatchObject({ ok: true });
    spy.mockRestore();
    expect(await phone.hasDay("2026-03-09")).toBe(true);
    expect(await phone.upload(async () => false)).toEqual(refusal("upload_over_backup_declined"));
  });

  it("keeps the diary when the backup was altered", async () => {
    const phone = await backUp();
    const blob = phone.server.state.blob!;
    phone.server.state = {
      ...phone.server.state,
      blob: { ...blob, checksumSHA256: "0".repeat(64) },
    };
    await phone.keep("2026-03-02");

    expect(await phone.restore()).toEqual(refusal("backup_refused"));
    expect(await phone.upload()).toEqual(refusal("backup_refused"));
    expect(await phone.hasDay("2026-03-02")).toBe(true);
  });
});

describe("an upload over another phone's backup", () => {
  it("replaces it only after the person agreed to exactly this one", async () => {
    const phone = await backUp();
    await backUpElsewhere(phone);
    const { blob } = phone.server.state;
    const sent = writes(phone).length;

    const guard = jest.fn(async (_probe?: string, _reason?: string) => false);
    expect(await phone.upload(guard)).toEqual(refusal("upload_over_backup_declined"));
    expect(await phone.upload()).toEqual(refusal("upload_over_backup_declined"));
    expect(guard).toHaveBeenCalledWith(
      expect.stringContaining(blob!.checksumSHA256),
      "other_phone",
    );
    expect(writes(phone)).toHaveLength(sent);

    guard.mockResolvedValue(true);
    expect(await phone.upload(guard)).toMatchObject({ ok: true });
    expect(guard).toHaveBeenCalledTimes(2);
    expect(phone.server.state.blob).toMatchObject({ generation: 3 });
  });

  it("says when it is this phone that lost its records", async () => {
    const phone = await backUp();
    jest.spyOn(phone.storage, "readDeviceRegistryEntries").mockResolvedValueOnce([]);
    const guard = jest.fn(async (_probe?: string, _reason?: string) => false);
    expect(await phone.upload(guard)).toEqual(refusal("upload_over_backup_declined"));
    expect(guard.mock.calls).toEqual([[expect.any(String), "lost_diary"]]);
  });
});

describe("what ends a run", () => {
  it.each([
    ["self_hosted", "sync_server_update_required"],
    ["managed", "sync_not_available_yet"],
  ] as const)("asks a server without protocol 2 for nothing more (%s)", async (mode, code) => {
    const { protocolVersions: _, ...older } = capabilities;
    const getCapabilities = async () => ({ ok: true, capabilities: older });
    const phone = await signUp(mode, { getCapabilities });
    await phone.confirmPhrase();

    expect(await phone.upload()).toEqual(refusal(code));
    expect(await phone.restore()).toEqual(refusal(code));
    expect(phone.server.requests).toEqual([]);
  });

  it("leaves a backup of protocol 1 as it is", async () => {
    const phone = await signUp();
    phone.server.state = { ...phone.server.state, blob: earlierBlob };
    await phone.confirmPhrase();
    const guard = jest.fn(async () => true);

    expect(await phone.upload(guard)).toEqual(refusal("backup_from_earlier_version"));
    expect(await phone.restore()).toEqual(refusal("backup_from_earlier_version"));
    expect(guard).not.toHaveBeenCalled();
    expect(writes(phone)).toEqual([]);
  });

  it("says that a cloud account cannot begin yet", async () => {
    const phone = await signUp("managed");
    await phone.confirmPhrase();
    phone.server.intercept("writeState", async () => refusal("managed_account_step_up"));

    expect(await phone.upload()).toEqual(refusal("sync_not_available_yet"));
  });

  it("knows a list without this phone from one that lost entries", async () => {
    const phone = await backUp();
    const full = phone.server.state;
    phone.server.state = { ...full, entries: [] };
    expect(await phone.upload()).toEqual(refusal("device_list_shortened"));
    expect(await phone.restore()).toEqual(refusal("device_list_shortened"));

    phone.server.state = full;
    await mockDeviceKeys.clearDeviceKeys();
    expect(await phone.upload()).toEqual(refusal("device_not_joined"));
    expect(await phone.restore()).toEqual(refusal("device_not_joined"));
  });

  it("tells a phone that another one has taken off the list", async () => {
    const phone = await backUp();
    const { context } = await backUpElsewhere(phone);
    const { device, anchor } = (await loadDeviceRegistry(context.stores)) as Extract<
      Awaited<ReturnType<typeof loadDeviceRegistry>>,
      { anchor: unknown }
    >;
    const removal = built(
      removeDevices({
        registry: anchor.registry!,
        signer: device as StoredDeviceKeys,
        deviceIDs: [(await phone.secretStore.readSyncSecrets())!.device.deviceID],
        epochKey: anchor.trust.epochKey!,
      }),
    );
    await writeEntry(phone.server, removal, device);

    expect(await phone.upload()).toEqual(refusal("device_removed"));
    expect(await phone.restore()).toEqual(refusal("device_removed"));
  });

  it("does not begin while a restore writes, and stops when one began meanwhile", async () => {
    const phone = await backUp();
    const sent = writes(phone).length;
    await runSyncRestoreWrite(async () => {
      expect(await phone.upload()).toEqual(refusal("sync_not_prepared"));
    });
    phone.server.intercept("getBlob", async (send) => {
      await runSyncRestoreWrite(async () => undefined);
      return send();
    });
    expect(await phone.upload()).toEqual(refusal("sync_not_prepared"));
    expect(writes(phone)).toHaveLength(sent);
  });

  it("sends nothing after the screen was closed", async () => {
    const phone = await backUp("managed");
    const { requests } = phone.server;
    const sent = requests.length;
    phone.server.intercept("getRegistry", async (send) => {
      phone.isScreenOpen.mockReturnValue(false);
      return send();
    });
    expect(await phone.upload()).toEqual(refusal("sync_not_prepared"));
    expect(requests).toHaveLength(sent + 1);

    phone.isScreenOpen.mockReturnValue(true);
    phone.cloud.createSyncSession.mockClear();
    const answer = await phone.cloud.getSession("cloud-1");
    phone.cloud.getSession.mockImplementationOnce(async () => {
      phone.isScreenOpen.mockReturnValue(false);
      return answer;
    });
    expect(await phone.restore()).toEqual(refusal("sync_not_prepared"));
    expect(phone.cloud.createSyncSession).not.toHaveBeenCalled();
    expect(requests).toHaveLength(sent + 1);
  });

  it("lets one run end before the next begins", async () => {
    const phone = await backUp();
    await phone.keep("2026-03-02");
    const [uploaded, restored] = await Promise.all([phone.upload(), phone.restore()]);

    expect([uploaded.ok, restored.ok]).toEqual([true, true]);
    expect(phone.server.requests.slice(-4).map(({ method }) => method)).toEqual([
      "getBlob",
      "putBackup",
      "getRegistry",
      "getBlob",
    ]);
    expect(await phone.hasDay("2026-03-02")).toBe(true);
  });
});

describe("a session the server has ended", () => {
  it("is made anew once in the cloud, and the request sent again", async () => {
    const phone = await backUp("managed");
    phone.cloud.createSyncSession.mockResolvedValueOnce({
      ok: true,
      auth: { accountID: "account-1", sessionToken: "session-2", sessionExpiresAt: "" },
    } as Awaited<ReturnType<ManagedCloudAPIClient["createSyncSession"]>>);
    phone.cloud.createSyncSession.mockClear();
    phone.server.intercept("putBackup", async () => ENDED);

    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(phone.cloud.createSyncSession).toHaveBeenCalledTimes(2);
  });

  it("reports why no new one was given, not a sign-out", async () => {
    const phone = await backUp("managed");
    phone.server.intercept("getRegistry", async () => {
      phone.cloud.createSyncSession.mockResolvedValueOnce({
        ok: false,
        errorCode: "rate_limited",
        retryAfterSeconds: 30,
      });
      return ENDED;
    });

    expect(await phone.upload()).toEqual({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 30,
    });
  });

  it("ends the run against an own server, without a second request", async () => {
    const phone = await backUp();
    const sent = phone.server.requests.length;
    phone.server.intercept("getRegistry", async () => ENDED);

    expect(await phone.upload()).toEqual(refusal("unauthorized"));
    expect(phone.server.requests).toHaveLength(sent + 1);
  });
});

describe("a sign-in to another account", () => {
  it("removes the list and the keys of this phone in the old one", async () => {
    const phone = await backUp();
    const stores = { keyStore: mockDeviceKeys, storage: phone.storage };
    expect(await loadDeviceRegistry(stores)).toHaveProperty("anchor");

    await phone.signIn(phone.preferences, "login");
    expect(await loadDeviceRegistry(stores)).toEqual({ status: "absent" });
    expect(await phone.storage.readDeviceRegistryEntries()).toEqual([]);
  });

  it("stands when they cannot be removed", async () => {
    const phone = await backUp();
    jest.spyOn(mockDeviceKeys, "clearDeviceKeys").mockRejectedValueOnce(new Error("locked"));

    const preferences = await phone.signIn(phone.preferences, "login");
    expect(preferences.accountId).toBe("account-2");
    const { storage, secretStore, client, cloud } = phone;
    expect(
      await runSyncUpload(storage, secretStore, preferences, NOW, () => client, () => cloud),
    ).toEqual(refusal("device_not_joined"));
  });
});
