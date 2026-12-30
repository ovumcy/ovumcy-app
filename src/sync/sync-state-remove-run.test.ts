import { utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import { createEmptyDayLogRecord } from "../models/day-log";
import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import { parseBackupEnvelope } from "../security/protocol-v2-backup-envelope";
import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import {
  type BuiltEntry,
  changePhrase,
  removeDevices,
  renameDevice,
} from "../security/protocol-v2-registry-builder";
import type { StoredEpochKey } from "../security/registry-trust-record";
import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createSyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { built, PHRASE_FINGERPRINT } from "../test/registry-fixture";
import { createInMemorySecureStoreBackend } from "../test/secure-store-inventory";
import {
  createPhone,
  createSyncStateServer,
  joinWithPhrase,
  LOST,
  lostAnswer,
  lostRequest,
  type Phone,
  registryOf,
  sealedBlob,
  sealWrongKey,
  writeEntry,
} from "../test/sync-state-server";
import { loadDeviceRegistry, saveGivenUpBackup } from "./device-registry-state";
import type { SyncStateWrite } from "./sync-api-client";
import { createDefaultSyncPreferencesRecord } from "./sync-contract";
import { decodeSyncSnapshot } from "./sync-snapshot-service";
import { openServerBackup, readPresentState, type ReadyState } from "./sync-state-read";
import type { RemovalAnswer, RemovalQuestion } from "./sync-state-removal-question";
import * as engine from "./sync-state-remove";
import {
  type CopyQuestion,
  runStateDevices,
  runStatePackage,
  runStatePhraseAnswer,
  runStateRemoval,
} from "./sync-state-remove-run";
import { runStateRestore, runStateUpload, type StateRunInput } from "./sync-state-run";
import { createFirstState, saveNextBackup } from "./sync-state-write";

const NOW = new Date("2026-03-20T08:10:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const MAX_BLOB_BYTES = 1 << 20;
const own = createSyncSecretsRecord("Phone", NOW);
const other = createSyncSecretsRecord("Tablet", NOW);
const FIRST_PHRASE = deriveRecoveryKeys(own.recoveryPhrase);
const OTHER_PHRASE = deriveRecoveryKeys(other.recoveryPhrase);

const keysOf = async ({ context: { stores, deviceID, wipeEpoch } }: Phone) =>
  (await ensureDeviceKeys(stores.keyStore, deviceID, wipeEpoch)) as unknown as StoredDeviceKeys;
const read = async ({ context }: Phone) => (await readPresentState(context)) as ReadyState;
const textOf = async (phone: Phone) =>
  new TextDecoder().decode(openServerBackup(await read(phone))!);

afterEach(() => jest.restoreAllMocks());

/** The phone began the account with the first phrase, and the tablet joined with it. */
async function setUp() {
  const server = createSyncStateServer();
  const { deviceID } = own.record.device;
  const phone = createPhone(server, "phone", { deviceID });
  const { storage, keyStore } = phone.context.stores;
  await createFirstState(phone.context, {
    label: "Phone",
    recovery: FIRST_PHRASE,
    phraseFingerprint: PHRASE_FINGERPRINT,
    snapshot: utf8ToBytes("first"),
    maxBlobBytes: MAX_BLOB_BYTES,
  });
  const tablet = createPhone(server, "tablet");
  const { epochKey } = await joinWithPhrase(tablet, server, FIRST_PHRASE);

  const preferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted" as const,
    endpointInput: "https://sync.example.test",
    normalizedEndpoint: "https://sync.example.test",
  };
  const diary = storage as LocalAppStorage;
  await diary.writeSyncPreferencesRecord(preferences);
  await diary.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-03-01"), isPeriod: true });
  const secretStore = createSyncSecretStore(createInMemorySecureStoreBackend());
  await secretStore.writeSyncSecrets(own.record);

  const attached = new Set([deviceID, tablet.context.deviceID]);
  const client = {
    ...server.api,
    getCapabilities: async () => ({
      ok: true,
      capabilities: { protocolVersions: [1, 2], maxBlobBytes: MAX_BLOB_BYTES },
    }),
    listDevices: jest.fn(async () => ({
      ok: true,
      devices: [...attached].map((id) => ({ deviceID: id })),
    })),
    removeDevice: jest.fn(async (_: string, input: { deviceID: string }): Promise<unknown> => {
      attached.delete(input.deviceID);
      return { ok: true };
    }),
  };
  const screen = { isOpen: true };
  const input: StateRunInput = {
    storage: storage as StateRunInput["storage"],
    secretStore,
    keyStore: keyStore as StateRunInput["keyStore"],
    preferences,
    connect: async () => ({
      ok: true,
      baseURL: "https://sync.example.test",
      sessionToken: "session",
      secrets: await secretStore.readSyncSecrets(),
    }),
    createClient: () => client as never,
    isScreenOpen: () => screen.isOpen,
  };
  const askAboutRemoval = jest.fn(
    async (question: RemovalQuestion): Promise<RemovalAnswer | null> => ({
      stays: Object.fromEntries(question.letIn.map(({ deviceID: id }) => [id, false])),
      phrase: question.phrase && "change_later",
    }),
  );
  const askAboutCopy = jest.fn(async (_: CopyQuestion) => false);
  const remove = (id = tablet.context.deviceID) =>
    runStateRemoval({ ...input, deviceID: id, now: NOW, askAboutRemoval, askAboutCopy });
  return {
    server,
    phone,
    tablet,
    epochKey,
    client,
    attached,
    screen,
    input,
    remove,
    askAboutRemoval,
    askAboutCopy,
  };
}

type Setup = Awaited<ReturnType<typeof setUp>>;

const writes = ({ server }: Setup) => server.sent("writeState") as SyncStateWrite[];
const isListed = ({ server }: Setup, { context }: Phone) =>
  registryOf(server.state.entries)!.newest.body.devices.some(
    ({ device_id: id }) => id === context.deviceID,
  );
const epochOf = ({ server }: Setup) => registryOf(server.state.entries)!.newest.body.epoch;

async function saveAs({ context }: Phone, text: string): Promise<void> {
  const input = { readSnapshot: async () => utf8ToBytes(text), maxBlobBytes: MAX_BLOB_BYTES };
  const asked = await saveNextBackup(context, input);
  if (asked.status === "ask_first") {
    expect(await saveNextBackup(context, { ...input, agreed: asked.shown })).toMatchObject({
      status: "saved",
    });
  } else {
    expect(asked).toMatchObject({ status: "saved" });
  }
}

/** The tablet sets another phrase, with the backup `text` under the new key. */
async function setPhraseOnTablet({ server, tablet, epochKey }: Setup): Promise<BuiltEntry> {
  const signer = await keysOf(tablet);
  const registry = registryOf(server.state.entries)!;
  const entry = built(changePhrase({ registry, signer, epochKey, newPhrase: OTHER_PHRASE }));
  const { generation, ciphertextBase64 } = server.state.blob!;
  const { envelope } = parseBackupEnvelope(toByteArray(ciphertextBase64)) as {
    envelope: { head: Uint8Array };
  };
  const blob = sealedBlob({
    registry: entry.registry,
    author: signer,
    epochKey: entry.epochKey as StoredEpochKey,
    counter: generation + 1,
    snapshot: utf8ToBytes("from the tablet"),
    prevHead: envelope.head,
  });
  await writeEntry(server, entry, signer, blob);
  return entry;
}

/** Then a laptop joins with the phrase that the tablet set. */
async function letLaptopIn(setup: Setup): Promise<Phone> {
  await setPhraseOnTablet(setup);
  const laptop = createPhone(setup.server, "laptop");
  await joinWithPhrase(laptop, setup.server, OTHER_PHRASE);
  setup.attached.add(laptop.context.deviceID);
  return laptop;
}

const damage = ({ server }: Setup) => {
  const { blob } = server.state;
  const bytes = toByteArray(blob!.ciphertextBase64);
  bytes[bytes.length - 1]! ^= 1;
  server.state = {
    ...server.state,
    blob: { ...blob!, ciphertextBase64: fromByteArray(bytes) },
  };
};

const hasOwnDay = async (phone: Phone) =>
  decodeSyncSnapshot(openServerBackup(await read(phone))!).dayLogs.some(
    ({ date }) => date === "2026-03-01",
  );

describe("removing a device", () => {
  it("starts a new key, encrypts the server's backup again and ends its session", async () => {
    const setup = await setUp();
    const { phone, tablet, server, remove, client, askAboutRemoval, askAboutCopy } = setup;
    await saveAs(tablet, "newer than the diary here");
    const before = writes(setup).length;
    expect(await remove()).toEqual({
      ok: true,
      status: "removed",
      removed: [{ deviceID: tablet.context.deviceID, name: expect.any(String) }],
      sessions: "ended",
      openSessions: [],
      hasOpenPhrase: false,
      usedOwnDiary: false,
      hasOtherBackup: true,
    });
    expect(isListed(setup, tablet)).toBe(false);
    expect(epochOf(setup)).toBe(2);
    expect(writes(setup)).toHaveLength(before + 1);
    expect(server.state.deliveries).toHaveLength(1);
    expect(await textOf(phone)).toBe("newer than the diary here");
    expect(client.removeDevice.mock.calls).toEqual([
      ["session", { deviceID: tablet.context.deviceID }],
    ]);
    expect(askAboutRemoval).toHaveBeenCalledTimes(1);
    expect(askAboutCopy).not.toHaveBeenCalled();
    expect(await readPresentState(tablet.context)).toMatchObject({ isListed: false });
  });

  it("keeps the diary here as the one the backup is based on, where it was", async () => {
    const setup = await setUp();
    expect(await setup.remove()).toMatchObject({ ok: true, hasOtherBackup: false });
    expect((await read(setup.phone)).backup).toMatchObject({ status: "newest", isDiary: true });
  });

  it("sends nothing without an answer, or without anybody to ask", async () => {
    const setup = await setUp();
    const before = writes(setup).length;
    setup.askAboutRemoval.mockResolvedValueOnce(null);
    const declined = { ok: false, errorCode: "removal_declined" };
    expect(await setup.remove()).toEqual(declined);
    const { input, tablet } = setup;
    const nobody = { deviceID: tablet.context.deviceID, now: NOW };
    expect(
      await runStateRemoval({
        ...input,
        ...nobody,
        askAboutRemoval: undefined,
        askAboutCopy: undefined,
      }),
    ).toEqual(declined);
    expect(writes(setup)).toHaveLength(before);
    expect(setup.client.removeDevice).not.toHaveBeenCalled();
    expect(await loadDeviceRegistry(input)).toMatchObject({
      anchor: { trust: { pending: null } },
    });
  });

  it("does not remove this device", async () => {
    const setup = await setUp();
    expect(await setup.remove(setup.phone.context.deviceID)).toEqual({
      ok: false,
      errorCode: "removes_this_device",
    });
    expect(setup.askAboutRemoval).not.toHaveBeenCalled();
  });

  it("asks nothing about a device that has gone already", async () => {
    const setup = await setUp();
    await setup.remove();
    const before = writes(setup).length;
    expect(await setup.remove()).toMatchObject({ ok: true, status: "already_gone", removed: [] });
    expect(setup.askAboutRemoval).toHaveBeenCalledTimes(1);
    expect(writes(setup)).toHaveLength(before);
  });

  it("asks again over the list that changed while the question was open", async () => {
    const setup = await setUp();
    const { server, tablet, epochKey, askAboutRemoval, remove } = setup;
    askAboutRemoval.mockImplementationOnce(async () => {
      const signer = await keysOf(tablet);
      const registry = registryOf(server.state.entries)!;
      const { deviceID } = signer;
      const label = "Another name";
      const entry = built(renameDevice({ registry, signer, deviceID, label, epochKey }));
      await writeEntry(server, entry, signer);
      return { stays: {}, phrase: null };
    });
    expect(await remove()).toMatchObject({ ok: true, status: "removed" });
    expect(askAboutRemoval.mock.calls.map(([{ problem }]) => problem)).toEqual([
      null,
      "list_changed",
    ]);
  });

  it("encrypts the backup that another phone stored just before the write", async () => {
    const setup = await setUp();
    const { server, phone, tablet, remove, askAboutRemoval } = setup;
    server.intercept("writeState", async (send) => {
      await saveAs(tablet, "stored in between");
      return send();
    });
    expect(await remove()).toMatchObject({ ok: true, status: "removed" });
    expect(await textOf(phone)).toBe("stored in between");
    expect(epochOf(setup)).toBe(2);
    expect(askAboutRemoval).toHaveBeenCalledTimes(1);
  });
});

describe("what the removed device let in", () => {
  it("is asked one by one, and the phrase it set beside it", async () => {
    const setup = await setUp();
    const laptop = await letLaptopIn(setup);
    const { deviceID } = laptop.context;
    setup.askAboutRemoval.mockResolvedValueOnce({ stays: {}, phrase: "change_later" });
    expect(await setup.remove()).toMatchObject({
      ok: true,
      hasOpenPhrase: true,
      removed: [{ deviceID: setup.tablet.context.deviceID }, { deviceID }],
    });
    const [[first], [second]] = setup.askAboutRemoval.mock.calls as [
      [RemovalQuestion],
      [RemovalQuestion],
    ];
    expect(first).toMatchObject({
      letIn: [
        { deviceID, letIn: { how: "with_set_phrase", by: setup.tablet.context } },
      ].map(({ letIn: { how, by }, ...device }) => ({
        ...device,
        letIn: { how, by: { deviceID: by.deviceID } },
      })),
      phrase: {
        setBy: { deviceID: setup.tablet.context.deviceID },
        onlyWithoutDeviceID: null,
        canChangeLater: true,
      },
      problem: null,
    });
    expect(second.problem).toBe("devices_unanswered");
    expect(isListed(setup, laptop)).toBe(false);
    expect(setup.client.removeDevice).toHaveBeenCalledTimes(2);
  });

  it("stays where the person says so, and gets the new key", async () => {
    const setup = await setUp();
    const laptop = await letLaptopIn(setup);
    setup.askAboutRemoval.mockResolvedValueOnce({
      stays: { [laptop.context.deviceID]: true },
      phrase: "change_later",
    });
    expect(await setup.remove()).toMatchObject({ ok: true, hasOpenPhrase: true });
    expect(isListed(setup, laptop)).toBe(true);
    expect(await textOf(laptop)).toBe("from the tablet");
  });

  it("keeps its phrase only when it is typed and the person set it themselves", async () => {
    const setup = await setUp();
    await setPhraseOnTablet(setup);
    const before = writes(setup).length;
    const answer = (recoveryPhrase: string, setItMyself: boolean) => ({
      stays: {},
      phrase: { recoveryPhrase, setItMyself },
    });
    setup.askAboutRemoval
      .mockResolvedValueOnce({ stays: {}, phrase: null })
      .mockResolvedValueOnce(answer(own.recoveryPhrase, true))
      .mockResolvedValueOnce(answer(other.recoveryPhrase, false))
      .mockImplementationOnce(async () => {
        expect(writes(setup)).toHaveLength(before);
        return answer(other.recoveryPhrase, true);
      });
    expect(await setup.remove()).toMatchObject({ ok: true, hasOpenPhrase: false });
    expect(setup.askAboutRemoval.mock.calls.map(([{ problem }]) => problem)).toEqual([
      null,
      "phrase_unanswered",
      "phrase_wrong",
      "phrase_not_own",
    ]);
    expect(await runStateDevices(setup.input)).toMatchObject({ hasOpenPhrase: false });
  });

  it("leaves the open point visible until the person has answered for the phrase", async () => {
    const setup = await setUp();
    await setPhraseOnTablet(setup);
    await setup.remove();
    expect(await runStateDevices(setup.input)).toMatchObject({ ok: true, hasOpenPhrase: true });
    const answer = (recoveryPhrase: string, setItMyself: boolean) =>
      runStatePhraseAnswer({ ...setup.input, recoveryPhrase, setItMyself });
    expect(await answer("no phrase", true)).toEqual({ ok: false, errorCode: "phrase_wrong" });
    expect(await answer(other.recoveryPhrase, false)).toEqual({
      ok: false,
      errorCode: "phrase_not_own",
    });
    expect(await runStateDevices(setup.input)).toMatchObject({ hasOpenPhrase: true });
    expect(await answer(other.recoveryPhrase, true)).toEqual({ ok: true });
    expect(await runStateDevices(setup.input)).toMatchObject({ hasOpenPhrase: false });
  });
});

describe("the recovery package of this device", () => {
  /** The phone has replaced the tablet's package, and the server shows that one again. */
  async function setUpReturned() {
    const setup = await setUp();
    const { server, phone } = setup;
    await setPhraseOnTablet(setup);
    const { recoveryPackage } = server.state;
    await read(phone);
    const putBack = () => {
      server.state = { ...server.state, recoveryPackage };
    };
    putBack();
    return { ...setup, putBack, replacements: () => server.sent("replaceRecoveryPackage") };
  }

  it("is told with the list, a restore and an upload, and sent once for one yes", async () => {
    const { input, replacements, putBack } = await setUpReturned();
    expect(await runStateDevices(input)).toMatchObject({
      hasReturnedPackage: true,
      canSendPackage: true,
    });
    const uploadOverBackupGuard = { confirmUploadOverExistingBackup: async () => true };
    const upload = () => runStateUpload({ ...input, now: NOW, uploadOverBackupGuard });
    const restore = () => runStateRestore({ ...input, reminderScheduler: undefined });
    expect(await upload()).toMatchObject({ ok: true, hasReturnedPackage: true });
    expect(await restore()).toMatchObject({ ok: true, hasReturnedPackage: true });
    expect(replacements()).toHaveLength(1);

    expect(await runStatePackage(input)).toEqual({ ok: true });
    expect(replacements()).toHaveLength(2);
    expect(await runStateDevices(input)).toMatchObject({ hasReturnedPackage: false });
    expect(await upload()).toMatchObject({ ok: true, hasReturnedPackage: false });
    expect(await restore()).toMatchObject({ ok: true, hasReturnedPackage: false });
    putBack();
    expect(await runStateDevices(input)).toMatchObject({ hasReturnedPackage: true });
    expect(replacements()).toHaveLength(2);
  });

  it.each([
    ["invalid_json", { ok: false, errorCode: "package_not_supported" }],
    ["recovery_package_conflict", { ok: false, errorCode: "sync_state_changed" }],
    ["registry_conflict", { ok: false, errorCode: "sync_state_changed" }],
    ["managed_account_step_up", { ok: false, errorCode: "sync_not_available_yet" }],
    ["invalid_recovery_package", { ok: false, errorCode: "generic" }],
  ])("says why it was not sent: %s", async (errorCode, failure) => {
    const { input, server } = await setUpReturned();
    server.intercept("replaceRecoveryPackage", async () => ({ ok: false, errorCode }));
    expect(await runStatePackage(input)).toEqual(failure);
    expect(await runStateDevices(input)).toMatchObject({ hasReturnedPackage: true });
  });

  it("passes on how long a server wants to be left alone", async () => {
    const { input, server } = await setUpReturned();
    const refusal = { ok: false, errorCode: "rate_limited", retryAfterSeconds: 60 };
    server.intercept("replaceRecoveryPackage", async () => refusal);
    expect(await runStatePackage(input)).toEqual(refusal);
  });

  it("is not offered or sent without the newest key, and not by a removed device", async () => {
    const setup = await setUp();
    const { server, phone, tablet, input, epochKey } = setup;
    await setPhraseOnTablet(setup);
    const { deliveries } = server.state;
    server.state = { ...server.state, deliveries: [] };
    expect(await runStateDevices(input)).toMatchObject({ ok: true, canSendPackage: false });
    expect(await runStatePackage(input)).toEqual({ ok: false, errorCode: "device_key_missing" });

    server.state = { ...server.state, deliveries };
    const signer = await keysOf(tablet);
    const current = (await read(phone)).epochKey ?? epochKey;
    const removal = built(
      removeDevices({
        registry: registryOf(server.state.entries)!,
        signer,
        deviceIDs: [phone.context.deviceID],
        epochKey: current,
      }),
    );
    await writeEntry(server, removal, signer);
    const { length } = server.sent("replaceRecoveryPackage");
    expect(await runStatePackage(input)).toEqual({ ok: false, errorCode: "device_removed" });
    expect(server.sent("replaceRecoveryPackage")).toHaveLength(length);
  });

  it("is not offered for a list last seen", async () => {
    const { input, client } = await setUpReturned();
    await runStateDevices(input);
    client.getCapabilities = async () => LOST as never;
    expect(await runStateDevices(input)).toMatchObject({
      ok: true,
      isCurrentList: false,
      hasReturnedPackage: false,
      canSendPackage: false,
    });
  });
});

describe("a removal that was interrupted", () => {
  /** The next start sends the same entry, so there is no second key. */
  async function finishes(setup: Setup, before: number) {
    const [first] = writes(setup).slice(before);
    setup.screen.isOpen = true;
    expect(await setup.remove()).toMatchObject({
      ok: true,
      status: "removed",
      removed: [{ deviceID: setup.tablet.context.deviceID }],
      sessions: "ended",
    });
    expect(setup.askAboutRemoval).toHaveBeenCalledTimes(1);
    const sent = writes(setup).slice(before);
    if (first) {
      expect(sent.every(({ entries }) => entries[0]!.body === first.entries[0]!.body)).toBe(true);
    }
    expect(epochOf(setup)).toBe(2);
    expect(await textOf(setup.phone)).toBe("kept");
    expect(await loadDeviceRegistry(setup.input)).toMatchObject({
      pendingEntry: null,
      anchor: { trust: { pending: null } },
    });
  }

  async function begin() {
    const setup = await setUp();
    await saveAs(setup.tablet, "kept");
    return { setup, before: writes(setup).length };
  }

  it("before anything is stored asks again and starts one key", async () => {
    const { setup, before } = await begin();
    jest
      .spyOn(setup.phone.context.stores.storage, "writePendingRegistryEntry")
      .mockRejectedValueOnce(new Error("disk full"));
    expect(await setup.remove()).toMatchObject({ ok: false });
    expect(writes(setup)).toHaveLength(before);
    setup.askAboutRemoval.mockClear();
    await finishes(setup, before);
  });

  it("between the entry and its key asks again and starts one key", async () => {
    const { setup, before } = await begin();
    const { storage, keyStore } = setup.phone.context.stores;
    const write = storage.writePendingRegistryEntry.bind(storage);
    jest
      .spyOn(storage, "writePendingRegistryEntry")
      .mockImplementationOnce(async (...input) => {
        const isWritten = await write(...input);
        jest
          .spyOn(keyStore, "updateRegistryTrust")
          .mockRejectedValueOnce(new Error("keychain locked"));
        return isWritten;
      });
    expect(await setup.remove()).toMatchObject({ ok: false });
    expect(writes(setup)).toHaveLength(before);
    setup.askAboutRemoval.mockClear();
    await finishes(setup, before);
  });

  it("before the request sends the stored entry", async () => {
    const { setup, before } = await begin();
    setup.server.intercept("writeState", async () => {
      setup.screen.isOpen = false;
      return LOST;
    });
    expect(await setup.remove()).toMatchObject({ ok: false });
    await finishes(setup, before);
  });

  it("while both requests are lost keeps it, and sends the same one later", async () => {
    const { setup, before } = await begin();
    setup.server.intercept("writeState", lostRequest);
    setup.server.intercept("writeState", lostRequest);
    expect(await setup.remove()).toEqual({ ok: false, errorCode: "network_failed" });
    expect(isListed(setup, setup.tablet)).toBe(true);
    await finishes(setup, before);
  });

  it("while the answer is lost finds the entry in the list", async () => {
    const { setup, before } = await begin();
    setup.server.intercept("writeState", lostAnswer);
    expect(await setup.remove()).toMatchObject({ ok: true, status: "removed" });
    expect(writes(setup)).toHaveLength(before + 1);
    expect(epochOf(setup)).toBe(2);
  });

  it("after the server stored it says so at the next start, and ends the session", async () => {
    const { setup, before } = await begin();
    setup.server.intercept("writeState", async (send) => {
      await send();
      setup.screen.isOpen = false;
      return LOST;
    });
    expect(await setup.remove()).toMatchObject({ ok: false });
    expect(setup.client.removeDevice).not.toHaveBeenCalled();
    await finishes(setup, before);
    expect(writes(setup)).toHaveLength(before + 1);
  });

  it("before the session ended says so, and ends it the next time", async () => {
    const { setup } = await begin();
    setup.client.removeDevice.mockResolvedValueOnce(LOST);
    expect(await setup.remove()).toMatchObject({ status: "removed", sessions: "unknown" });
    setup.client.removeDevice.mockResolvedValueOnce({
      ok: false,
      errorCode: "invalid_current_password",
    });
    expect(await setup.remove()).toMatchObject({
      sessions: "needs_credentials",
      openSessions: [setup.tablet.context.deviceID],
    });
    expect(await setup.remove()).toMatchObject({
      status: "already_gone",
      sessions: "ended",
      openSessions: [],
    });
    expect(setup.attached.has(setup.tablet.context.deviceID)).toBe(false);
  });

  it("names every session that is left when the server asks for the password half way", async () => {
    const setup = await setUp();
    const laptop = await letLaptopIn(setup);
    setup.client.removeDevice
      .mockResolvedValueOnce(LOST)
      .mockResolvedValueOnce({ ok: false, errorCode: "invalid_current_password" });
    expect(await setup.remove()).toMatchObject({
      sessions: "needs_credentials",
      openSessions: [setup.tablet.context.deviceID, laptop.context.deviceID],
    });
  });

  describe("and needs an answer about the backup now", () => {
    const upload = ({ input }: Setup) =>
      runStateUpload({
        ...input,
        now: NOW,
        uploadOverBackupGuard: { confirmUploadOverExistingBackup: async () => true },
      });

    async function leaveWaiting() {
      const { setup } = await begin();
      setup.server.intercept("writeState", lostRequest);
      setup.server.intercept("writeState", lostRequest);
      await setup.remove();
      return { setup, before: writes(setup).length };
    }

    it("holds back the next backup and says so, and the list leads to it", async () => {
      const { setup, before } = await leaveWaiting();
      const { deviceID } = setup.tablet.context;
      damage(setup);
      expect(await upload(setup)).toEqual({ ok: false, errorCode: "removal_waiting" });
      expect(writes(setup)).toHaveLength(before);
      expect(await runStateDevices(setup.input)).toMatchObject({ waitingRemoval: [{ deviceID }] });

      setup.askAboutCopy.mockResolvedValue(true);
      expect(await setup.remove()).toMatchObject({ ok: true, status: "removed" });
      expect(setup.askAboutRemoval).toHaveBeenCalledTimes(1);
      expect(setup.askAboutCopy).toHaveBeenCalledWith(
        expect.objectContaining({ finishesEarlierRemoval: true }),
      );
      expect(await runStateDevices(setup.input)).toMatchObject({ waitingRemoval: [] });
      expect(await upload(setup)).toMatchObject({ ok: true });
    });

    it("says why the backup on the server can never be replaced", async () => {
      const { setup, before } = await leaveWaiting();
      const { blob } = setup.server.state;
      setup.server.state = { ...setup.server.state, blob: { ...blob!, schemaVersion: 5 } };
      expect(await upload(setup)).toEqual({ ok: false, errorCode: "backup_from_earlier_version" });
      expect(writes(setup)).toHaveLength(before);
    });
  });

  it("is finished by the next backup too", async () => {
    const { setup, before } = await begin();
    setup.server.intercept("writeState", lostRequest);
    setup.server.intercept("writeState", lostRequest);
    await setup.remove();
    const confirm = jest.fn(async () => true);
    const uploaded = await runStateUpload({
      ...setup.input,
      now: NOW,
      uploadOverBackupGuard: { confirmUploadOverExistingBackup: confirm },
    });
    expect(uploaded).toMatchObject({ ok: true });
    expect(isListed(setup, setup.tablet)).toBe(false);
    expect(epochOf(setup)).toBe(2);
    expect(new Set(writes(setup).slice(before).map(({ entries }) => entries[0]!.body)).size).toBe(1);
    // The diary here was not based on that backup, and the person was asked.
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(setup.client.removeDevice).toHaveBeenCalledTimes(1);
  });

  it.each(["the removal", "the backup"])(
    "arrives before the next one is asked about, and a no about %s still reports it",
    async (about) => {
      const { setup } = await begin();
      const { server, tablet, askAboutRemoval, askAboutCopy } = setup;
      const laptop = createPhone(server, "laptop");
      await joinWithPhrase(laptop, server, FIRST_PHRASE);
      server.intercept("writeState", lostRequest);
      server.intercept("writeState", lostRequest);
      await setup.remove();
      askAboutRemoval.mockImplementationOnce(async () => {
        if (about === "the removal") {
          return null;
        }
        damage(setup);
        return { stays: {}, phrase: null };
      });
      expect(await setup.remove(laptop.context.deviceID)).toMatchObject({
        ok: true,
        status: "kept",
        removed: [{ deviceID: tablet.context.deviceID }],
        sessions: "ended",
        usedOwnDiary: false,
      });
      expect(askAboutCopy).toHaveBeenCalledTimes(about === "the removal" ? 0 : 1);
      expect([isListed(setup, tablet), isListed(setup, laptop)]).toEqual([false, true]);
      expect(setup.attached.has(tablet.context.deviceID)).toBe(false);
    },
  );

  it("is not told as kept while the chosen device's own removal still waits", async () => {
    const { setup } = await begin();
    const { server, askAboutRemoval, askAboutCopy } = setup;
    const laptop = createPhone(server, "laptop");
    await joinWithPhrase(laptop, server, FIRST_PHRASE);
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    await setup.remove();
    askAboutRemoval.mockImplementationOnce(async () => {
      server.intercept("writeState", async () => {
        damage(setup);
        return LOST;
      });
      return { stays: {}, phrase: null };
    });
    const { deviceID } = laptop.context;
    expect(await setup.remove(deviceID)).toEqual({ ok: false, errorCode: "removal_declined" });
    expect(askAboutCopy).toHaveBeenCalledWith(
      expect.objectContaining({ finishesEarlierRemoval: true }),
    );
    expect(await runStateDevices(setup.input)).toMatchObject({ waitingRemoval: [{ deviceID }] });
  });

  it("gives way to a removal by another phone, and starts no second key", async () => {
    const { setup, before } = await begin();
    const { server, tablet, epochKey, askAboutRemoval } = setup;
    const laptop = createPhone(server, "laptop");
    await joinWithPhrase(laptop, server, FIRST_PHRASE);
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    await setup.remove();
    const signer = await keysOf(laptop);
    const registry = registryOf(server.state.entries)!;
    const deviceIDs = [tablet.context.deviceID];
    await writeEntry(server, built(removeDevices({ registry, signer, deviceIDs, epochKey })), signer);
    expect(await setup.remove()).toMatchObject({ ok: true, status: "already_gone" });
    expect(epochOf(setup)).toBe(2);
    expect(askAboutRemoval).toHaveBeenCalledTimes(1);
    expect(before).toBeGreaterThan(0);
  });
});

describe("a backup that does not open", () => {
  it("is asked about on its own, and a no sends nothing", async () => {
    const setup = await setUp();
    damage(setup);
    const before = writes(setup).length;
    const { blob } = setup.server.state;
    expect(await setup.remove()).toEqual({ ok: false, errorCode: "removal_declined" });
    expect(setup.askAboutCopy.mock.calls).toEqual([
      [
        {
          isLost: false,
          finishesEarlierRemoval: false,
          dropsKept: false,
          wrongKeyFrom: null,
          devices: [
            expect.objectContaining({ deviceID: setup.phone.context.deviceID }),
            expect.objectContaining({ deviceID: setup.tablet.context.deviceID }),
          ],
        },
      ],
    ]);
    expect(writes(setup)).toHaveLength(before);
    expect(setup.server.state.blob).toBe(blob);
    expect(await setup.input.storage.readGivenUpBackup()).toBeNull();
  });

  it("gives way to the diary here after a yes, and is kept here for some days", async () => {
    const setup = await setUp();
    damage(setup);
    const { blob } = setup.server.state;
    setup.askAboutCopy.mockResolvedValue(true);
    expect(await setup.remove()).toMatchObject({
      ok: true,
      status: "removed",
      usedOwnDiary: true,
      hasOtherBackup: false,
    });
    expect(await hasOwnDay(setup.phone)).toBe(true);
    expect(setup.server.state.blob!.generation).toBe(blob!.generation + 1);
    expect(await setup.input.storage.readGivenUpBackup()).toEqual(blob);
    const trustOf = async () => {
      const state = await loadDeviceRegistry(setup.input);
      return "anchor" in state ? state.anchor.trust : null;
    };
    expect((await trustOf())!.givenUp).toMatchObject({ epochKey: { epoch: 1 } });

    const now = Date.now();
    const clock = jest.spyOn(Date, "now").mockReturnValue(now + 13 * DAY);
    await runStateDevices(setup.input);
    expect(await setup.input.storage.readGivenUpBackup()).toEqual(blob);
    clock.mockReturnValue(now + 15 * DAY);
    await runStateDevices(setup.input);
    expect(await setup.input.storage.readGivenUpBackup()).toBeNull();
    expect((await trustOf())!.givenUp).toBeNull();
  });

  it("goes after its time without a server too", async () => {
    const setup = await setUp();
    damage(setup);
    setup.askAboutCopy.mockResolvedValue(true);
    await setup.remove();
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 15 * DAY);
    const connect = async () => ({ ok: false, errorCode: "network_failed" }) as const;
    await runStateDevices({ ...setup.input, connect });
    expect(await setup.input.storage.readGivenUpBackup()).toBeNull();
  });

  it.each([true, false])("says that the one kept before goes for it (yes: %s)", async (isYes) => {
    const setup = await setUp();
    damage(setup);
    const { blob: first } = setup.server.state;
    const second = { ...first!, ciphertextBase64: "AAAA", checksumSHA256: "1".repeat(64) };
    setup.server.intercept("writeState", async () => {
      setup.server.state = { ...setup.server.state, blob: second };
      return LOST;
    });
    setup.askAboutCopy.mockResolvedValueOnce(true).mockResolvedValueOnce(isYes);
    expect(await setup.remove()).toMatchObject({ ok: isYes });
    expect(setup.askAboutCopy.mock.calls.map(([{ dropsKept }]) => dropsKept)).toEqual([
      false,
      true,
    ]);
    const kept = await setup.input.storage.readGivenUpBackup();
    expect(kept).toEqual(isYes ? second : first);
  });

  it("keeps the first one and its key, unless told that it goes", async () => {
    const setup = await setUp();
    damage(setup);
    const { blob } = setup.server.state;
    setup.askAboutCopy.mockResolvedValue(true);
    await setup.remove();
    const { stores, wipeEpoch } = setup.phone.context;
    const writer = { device: await keysOf(setup.phone), wipeEpoch };
    const keep = (one: typeof blob, dropsKept: boolean) =>
      saveGivenUpBackup(stores, writer, one!, Date.now(), dropsKept);
    // The same one again, under the key of the next epoch.
    expect(await keep(blob, false)).toMatchObject({
      status: "saved",
      trust: { epochKey: { epoch: 2 }, givenUp: { epochKey: { epoch: 1 } } },
    });
    const another = { ...blob!, ciphertextBase64: "AAAA" };
    expect(await keep(another, false)).toEqual({ status: "other_kept" });
    expect(await stores.storage.readGivenUpBackup()).toEqual(blob);
    expect(await keep(another, true)).toMatchObject({
      status: "saved",
      trust: { givenUp: { epochKey: { epoch: 2 } } },
    });
    expect(await stores.storage.readGivenUpBackup()).toEqual(another);
    // The bytes are gone, and the record still names them.
    await stores.storage.writeGivenUpBackup(null, () => true);
    expect(await keep(blob, false)).toMatchObject({ status: "saved" });
    expect(await stores.storage.readGivenUpBackup()).toEqual(blob);

    // What cannot be read or written says so, and nothing is given up for it.
    const { storage, keyStore } = stores;
    const failure = new Error("disk full");
    jest.spyOn(storage, "readGivenUpBackup").mockRejectedValueOnce(failure);
    expect(await keep(another, true)).toEqual({ status: "chain_not_stored" });
    jest.spyOn(keyStore, "updateRegistryTrust").mockResolvedValueOnce({ status: "wiped" });
    expect(await keep(another, true)).toEqual({ status: "wiped" });
    expect(await storage.readGivenUpBackup()).toEqual(blob);
    jest.spyOn(storage, "writeGivenUpBackup").mockRejectedValueOnce(failure);
    expect(await keep(another, true)).toEqual({ status: "chain_not_stored" });
  });

  it("needs no question when the server has none and the diary here is the newest", async () => {
    const setup = await setUp();
    setup.server.state = { ...setup.server.state, blob: null };
    expect(await setup.remove()).toMatchObject({ ok: true, status: "removed" });
    expect(setup.askAboutCopy).not.toHaveBeenCalled();
    expect(await hasOwnDay(setup.phone)).toBe(true);
  });

  it("does not replace the one kept before with bytes that only claim to be it", async () => {
    const setup = await setUp();
    damage(setup);
    const { blob } = setup.server.state;
    setup.server.intercept("writeState", async () => {
      const claimed = { ...blob!, ciphertextBase64: "AAAA" };
      setup.server.state = { ...setup.server.state, blob: claimed };
      return LOST;
    });
    setup.askAboutCopy.mockResolvedValue(true);
    expect(await setup.remove()).toEqual({ ok: false, errorCode: "sync_state_changed" });
    expect(await setup.input.storage.readGivenUpBackup()).toEqual(blob);
  });

  it("leaves no copy without a term when the removal stops before its record", async () => {
    const setup = await setUp();
    damage(setup);
    setup.askAboutCopy.mockResolvedValue(true);
    const { storage, keyStore } = setup.input;
    const write = storage.writeGivenUpBackup.bind(storage);
    jest.spyOn(storage, "writeGivenUpBackup").mockImplementationOnce(async (...input) => {
      jest
        .spyOn(keyStore, "updateRegistryTrust")
        .mockRejectedValueOnce(new Error("keychain locked"));
      return write(...input);
    });
    const before = writes(setup).length;
    expect(await setup.remove()).toMatchObject({ ok: false });
    expect(writes(setup)).toHaveLength(before);
    expect(await storage.readGivenUpBackup()).not.toBeNull();
    await runStateDevices(setup.input);
    expect(await storage.readGivenUpBackup()).toBeNull();
  });

  it("is asked about again when another one took its place meanwhile", async () => {
    const setup = await setUp();
    damage(setup);
    setup.askAboutCopy.mockImplementationOnce(async () => {
      const { blob } = setup.server.state;
      const checksumSHA256 = "0".repeat(64);
      setup.server.state = { ...setup.server.state, blob: { ...blob!, checksumSHA256 } };
      return true;
    });
    expect(await setup.remove()).toMatchObject({ ok: false, errorCode: "removal_declined" });
    expect(setup.askAboutCopy).toHaveBeenCalledTimes(2);
    expect(isListed(setup, setup.tablet)).toBe(true);
  });

  it("is read once more before the question", async () => {
    const setup = await setUp();
    const { blob } = setup.server.state;
    setup.server.intercept("getBlob", async (send) => {
      damage(setup);
      const answer = await send();
      setup.server.state = { ...setup.server.state, blob };
      return answer;
    });
    expect(await setup.remove()).toMatchObject({ ok: true, usedOwnDiary: false });
    expect(setup.askAboutCopy).not.toHaveBeenCalled();
  });

  it("is asked about when the server has lost it", async () => {
    const setup = await setUp();
    await saveAs(setup.tablet, "lost");
    await read(setup.phone);
    setup.server.state = { ...setup.server.state, blob: null };
    setup.askAboutCopy.mockResolvedValue(true);
    expect(await setup.remove()).toMatchObject({ ok: true, usedOwnDiary: true });
    expect(setup.askAboutCopy).toHaveBeenCalledWith(expect.objectContaining({ isLost: true }));
  });

  it("names the device that sealed a wrong key, which can then be removed", async () => {
    const setup = await setUp();
    const { server, phone, tablet } = setup;
    await setPhraseOnTablet(setup);
    const { keys } = await keysOf(phone);
    const signer = await keysOf(tablet);
    server.state = {
      ...server.state,
      deliveries: server.state.deliveries.map((one) => sealWrongKey(one, keys, signer)),
    };
    const named = { deviceID: tablet.context.deviceID };
    expect(await runStateDevices(setup.input)).toMatchObject({ wrongKeyFrom: named });
    setup.askAboutCopy.mockResolvedValue(true);
    expect(await setup.remove()).toMatchObject({ ok: true, usedOwnDiary: true });
    expect(setup.askAboutCopy).toHaveBeenCalledWith(
      expect.objectContaining({ wrongKeyFrom: expect.objectContaining(named) }),
    );
    expect(epochOf(setup)).toBe(3);
    expect(await hasOwnDay(phone)).toBe(true);
  });

  it("is never replaced by a diary that a stopped restore left incomplete", async () => {
    const setup = await setUp();
    damage(setup);
    const { storage, preferences } = setup.input;
    await storage.writeSyncPreferencesRecord(preferences, { restoreInProgress: true });
    setup.askAboutCopy.mockResolvedValue(true);
    expect(await setup.remove()).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(setup.askAboutCopy).not.toHaveBeenCalled();
  });

  it("ends the run when every read before the write shows another one", async () => {
    const setup = await setUp();
    damage(setup);
    const { api } = setup.server;
    const getBlob = api.getBlob;
    let reads = 0;
    setup.askAboutCopy.mockImplementationOnce(async () => {
      // From here on: the read of the state, twice for its retry, then the one before the write.
      setup.client.getBlob = async (token) => {
        const answer = await getBlob(token);
        reads += 1;
        return reads % 3 === 0 && answer.ok
          ? { ...answer, blob: { ...answer.blob, checksumSHA256: "0".repeat(64) } }
          : answer;
      };
      return true;
    });
    const before = writes(setup).length;
    expect(await setup.remove()).toEqual({ ok: false, errorCode: "sync_state_changed" });
    expect(reads).toBe(9);
    expect(writes(setup)).toHaveLength(before);
    expect(setup.askAboutCopy).toHaveBeenCalledTimes(1);
  });

  it("is never replaced when nothing signs a number far above the known one", async () => {
    const setup = await setUp();
    setup.askAboutCopy.mockResolvedValue(true);
    damage(setup);
    const { blob } = setup.server.state;
    const generation = Number.MAX_SAFE_INTEGER - 1;
    setup.server.state = { ...setup.server.state, blob: { ...blob!, generation } };
    expect(await setup.remove()).toEqual({ ok: false, errorCode: "backup_refused" });
    expect(setup.askAboutCopy).not.toHaveBeenCalled();
  });

  it("is never replaced when an earlier version of the app made it", async () => {
    const setup = await setUp();
    const { blob } = setup.server.state;
    setup.server.state = { ...setup.server.state, blob: { ...blob!, schemaVersion: 5 } };
    expect(await setup.remove()).toEqual({ ok: false, errorCode: "backup_from_earlier_version" });
    expect(setup.askAboutCopy).not.toHaveBeenCalled();
  });
});

describe("the list of devices", () => {
  it("shows the list as last read when the server does not answer", async () => {
    const setup = await setUp();
    await read(setup.phone);
    expect(await runStateDevices(setup.input)).toMatchObject({
      isCurrentList: true,
      waitingRemoval: [],
    });
    setup.server.intercept("getRegistry", lostRequest);
    const offline = await runStateDevices(setup.input);
    expect(offline).toMatchObject({ ok: true, isCurrentList: false, waitingRemoval: [] });
    expect((offline as { devices: readonly unknown[] }).devices).toMatchObject([
      { isThisDevice: true, letIn: { by: null, how: "with_first_phrase" } },
      { isThisDevice: false, letIn: { by: null, how: "with_first_phrase" } },
    ]);
  });

  it("shows nothing from here when the list was lost on this device too", async () => {
    const setup = await setUp();
    await read(setup.phone);
    await setup.input.storage.writeDeviceRegistryEntries([], () => true);
    setup.server.intercept("getRegistry", lostRequest);
    expect(await runStateDevices(setup.input)).toEqual({ ok: false, errorCode: "network_failed" });
  });
});

describe("a phone that another one has removed", () => {
  async function setUpRemoved() {
    const setup = await setUp();
    const { server, phone, tablet, epochKey } = setup;
    const registry = registryOf(server.state.entries)!;
    const signer = await keysOf(tablet);
    const deviceIDs = [phone.context.deviceID];
    await writeEntry(server, built(removeDevices({ registry, signer, deviceIDs, epochKey })), signer);
    return setup;
  }
  const refused = { ok: false, errorCode: "device_removed" };

  it("removes nobody and answers for no phrase", async () => {
    const setup = await setUpRemoved();
    expect(await setup.remove()).toEqual(refused);
    expect(setup.askAboutRemoval).not.toHaveBeenCalled();
    const answer = { recoveryPhrase: own.recoveryPhrase, setItMyself: true };
    expect(await runStatePhraseAnswer({ ...setup.input, ...answer })).toEqual(refused);
  });

  it("shows no list, with a server or without", async () => {
    const setup = await setUpRemoved();
    expect(await runStateDevices(setup.input)).toEqual(refused);
    setup.server.intercept("getRegistry", lostRequest);
    expect(await runStateDevices(setup.input)).toEqual({ ok: false, errorCode: "network_failed" });
  });
});

describe("a removal that cannot go on", () => {
  it.each([
    [{ status: "not_built", reason: "chain_full" }, "device_list_full"],
    [{ status: "not_built", reason: "entry_too_large" }, "generic"],
    [{ status: "no_further_backup" }, "generic"],
  ] as const)("says why: %j", async (result, errorCode) => {
    const setup = await setUp();
    jest.spyOn(engine, "sendRemoval").mockResolvedValueOnce(result);
    expect(await setup.remove()).toEqual({ ok: false, errorCode });
    expect(isListed(setup, setup.tablet)).toBe(true);
  });

  it("does not know about the sessions when the server names none", async () => {
    const setup = await setUp();
    setup.client.listDevices.mockResolvedValueOnce(LOST as never);
    expect(await setup.remove()).toMatchObject({ ok: true, sessions: "unknown" });
    setup.client.listDevices.mockRejectedValueOnce(new Error("no answer"));
    expect(await setup.remove()).toMatchObject({ ok: true, sessions: "unknown" });
  });

  describe("ends the next backup", () => {
    async function uploadAfter(prepare: (setup: Setup) => void) {
      const setup = await setUp();
      setup.server.intercept("writeState", lostRequest);
      setup.server.intercept("writeState", lostRequest);
      await setup.remove();
      const { blob } = setup.server.state;
      prepare(setup);
      const uploadOverBackupGuard = { confirmUploadOverExistingBackup: async () => true };
      const result = await runStateUpload({ ...setup.input, now: NOW, uploadOverBackupGuard });
      expect(setup.server.state.blob).toBe(blob);
      return result;
    }

    it("when the list cannot be read", async () => {
      const result = await uploadAfter(() => {
        jest.spyOn(engine, "openRemoval").mockResolvedValueOnce({ status: "list_shortened" });
      });
      expect(result).toEqual({ ok: false, errorCode: "device_list_shortened" });
    });

    it("when the server refuses it", async () => {
      const refusal = { ok: false, errorCode: "rate_limited" };
      const result = await uploadAfter(({ server }) =>
        server.intercept("writeState", async () => refusal),
      );
      expect(result).toEqual(refusal);
    });

    it("when it gets no answer once more", async () => {
      const result = await uploadAfter(({ server }) => server.intercept("writeState", lostRequest));
      expect(result).toMatchObject({ ok: false });
    });

    it("when its entry is not found any more", async () => {
      const open = engine.openRemoval;
      const result = await uploadAfter(() => {
        jest.spyOn(engine, "openRemoval").mockImplementationOnce(async (context) => {
          const read = (await open(context)) as Extract<
            engine.OpenRemovalResult,
            { status: "opened" }
          >;
          return { ...read, opened: { ...read.opened, waiting: null } };
        });
      });
      expect(result).toMatchObject({ ok: false });
    });
  });
});
