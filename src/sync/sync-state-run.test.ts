import { createEmptyDayLogRecord } from "../models/day-log";
import { createDeviceKeyStore } from "../security/device-key-store";
import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import { removeDevices } from "../security/protocol-v2-registry-builder";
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
import { loadDeviceRegistry } from "./device-registry-state";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { SyncAPIClient, SyncStateWrite } from "./sync-api-client";
import {
  connectSyncAccount,
  runSyncRestore,
  runSyncUpload,
  type UploadOverBackupGuard,
} from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncMode,
  type SyncPreferencesRecord,
} from "./sync-contract";
import { prepareSyncSetup } from "./sync-setup-service";
import { buildSyncSnapshot, encodeSyncSnapshot } from "./sync-snapshot-service";
import {
  confirmRecoveryPhrase,
  dropConfirmedPhraseKeys,
  readConfirmedPhraseKeys,
} from "./sync-state-phrase";
import { saveNextBackup } from "./sync-state-write";
import { runSyncRestoreWrite, runSyncWipe } from "./sync-wipe-epoch";

jest.mock("./protocol-v2-switch", () => ({ PROTOCOL_V2_ENABLED: true }));
jest.mock("./sync-state-load", () => ({
  loadStateRun: async () => jest.requireActual("./sync-state-run"),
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
async function signUp(mode: SyncMode = "self_hosted", changes: Changes = {}) {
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
    confirmPhrase: () => confirmRecoveryPhrase(secretStore, prepared.recoveryPhrase),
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

/** A second phone on the list, with a newer backup of its own. */
async function backUpElsewhere({ server, recoveryPhrase }: SignedUp): Promise<Phone> {
  const tablet = createPhone(server, "tablet");
  await joinWithPhrase(tablet, server, deriveRecoveryKeys(recoveryPhrase));
  const storage = createVolatileWebAppStorage();
  await storage.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-03-09"), isPeriod: true });
  const snapshot = encodeSyncSnapshot(await buildSyncSnapshot(storage, NOW));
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
    const { device } = (await phone.secretStore.readSyncSecrets())!;
    expect(readConfirmedPhraseKeys(device.deviceID)).toBeNull();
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
    const lostRequest = async () => ({ ok: false, errorCode: "network_failed" });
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
    const lostRequest = async () => ({ ok: false, errorCode: "network_failed" });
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
    await ensureDeviceKeys(mockDeviceKeys, "ab".repeat(16), 0);
    await phone.confirmPhrase();

    expect(await phone.upload()).toMatchObject({ ok: true });
    const { device } = (await phone.secretStore.readSyncSecrets())!;
    expect(
      await loadDeviceRegistry({ keyStore: mockDeviceKeys, storage: phone.storage }),
    ).toMatchObject({ device: { deviceID: device.deviceID } });
  });
});

describe("the confirmed phrase", () => {
  it("is taken only when it is the one of this phone's key", async () => {
    const phone = await signUp();
    const other = "legal winner thank year wave sausage worth useful legal winner thank yellow";
    expect(await confirmRecoveryPhrase(phone.secretStore, other)).toBe("wrong_phrase");
    expect(await confirmRecoveryPhrase(phone.secretStore, "not a phrase")).toBe("wrong_phrase");
    expect(await phone.upload()).toEqual(refusal("recovery_phrase_needed"));
  });

  it("does not outlive a wipe or another identity", async () => {
    const phone = await signUp();
    const { device } = (await phone.secretStore.readSyncSecrets())!;
    await phone.confirmPhrase();
    expect(readConfirmedPhraseKeys(device.deviceID)).not.toBeNull();
    expect(readConfirmedPhraseKeys("cd".repeat(16))).toBeNull();
    expect(readConfirmedPhraseKeys(device.deviceID)).toBeNull();

    await phone.confirmPhrase();
    await runSyncWipe(async () => undefined);
    expect(readConfirmedPhraseKeys(device.deviceID)).toBeNull();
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
});
