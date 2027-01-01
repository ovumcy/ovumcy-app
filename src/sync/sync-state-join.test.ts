import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";

import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import * as backupEnvelope from "../security/protocol-v2-backup-envelope";
import { createDeviceCode } from "../security/protocol-v2-device-code";
import * as keyDelivery from "../security/protocol-v2-key-delivery";
import {
  type BuiltEntry,
  changePhrase,
  createRegistry,
  joinRegistry,
  removeDevices,
  renameDevice,
} from "../security/protocol-v2-registry-builder";
import type { VerifiedRegistry } from "../security/protocol-v2-registry";
import type { SignedObject } from "../security/protocol-v2-signed-object";
import {
  built,
  deviceNamed,
  keysNamed,
  otherPhrase,
  phrase,
  PHRASE_FINGERPRINT,
  signedEntries,
} from "../test/registry-fixture";
import {
  createPhone as createServerPhone,
  createSyncStateServer,
  earlierBlob,
  LOST,
  lostAnswer,
  lostRequest,
  type Phone,
  registryOf,
  sealedBlob,
  sealWrongKey,
  type SyncStateServer,
  writeEntry,
} from "../test/sync-state-server";
import { loadDeviceRegistry, savePendingEntry } from "./device-registry-state";
import type { SyncStateWrite } from "./sync-api-client";
import { type OpenedBackup, sendStateChange, type StateChange } from "./sync-state-change";
import {
  findChoiceRefusal,
  joinAccount,
  type JoinContext,
  keepAsDiary,
  leaveOldPlace,
  openAccount,
  type OpenedAccount,
  trustAccount,
} from "./sync-state-join";
import {
  openServerBackup,
  readPresentState,
  type ReadyState,
  runSyncState,
} from "./sync-state-read";
import { createFirstState, saveNextBackup } from "./sync-state-write";

const MAX_BLOB_BYTES = 1 << 20;

// Three of the tests set up many accounts, or a list of many devices.
jest.setTimeout(60_000);

const diary = (text: string) => utf8ToBytes(JSON.stringify({ text }));

type JoiningPhone = Phone & { context: JoinContext };
const createPhone = (server: Pick<SyncStateServer, "api">, name: string, changes = {}) =>
  createServerPhone(server, name, changes) as JoiningPhone;

const save = (phone: Phone, text: string) =>
  saveNextBackup(phone.context, {
    readSnapshot: async () => diary(text),
    maxBlobBytes: MAX_BLOB_BYTES,
  });

async function setUp() {
  const server = createSyncStateServer();
  const phone = createPhone(server, "phone");
  expect(
    await createFirstState(phone.context, {
      label: "Phone",
      recovery: phrase,
      phraseFingerprint: PHRASE_FINGERPRINT,
      snapshot: diary("first"),
      maxBlobBytes: MAX_BLOB_BYTES,
    }),
  ).toMatchObject({ status: "created" });
  return { server, phone };
}

async function open(phone: JoiningPhone, recovery = phrase): Promise<OpenedAccount> {
  const opening = await openAccount(phone.context, recovery);
  expect(opening).toMatchObject({ status: "opened" });
  return (opening as Extract<typeof opening, { status: "opened" }>).account;
}

/** What the app does once the person has agreed. */
async function takeDiary(phone: JoiningPhone, account: OpenedAccount) {
  expect(await leaveOldPlace(phone.context, account)).toEqual({ status: "left" });
  const trusted = await trustAccount(phone.context, account);
  expect(trusted).toMatchObject({ status: "trusted" });
  const kept = trusted as Extract<typeof trusted, { status: "trusted" }>;
  expect(await keepAsDiary(phone.context, kept, account)).toEqual({ status: "kept" });
}

/** What the devices show that trust the newest entry of the shown list. */
const codesOf = ({ registry }: OpenedAccount, deviceIDs: readonly string[]) =>
  deviceIDs.map((deviceID) => createDeviceCode(registry.newest.hash, deviceID));

const send = (
  phone: JoiningPhone,
  account: OpenedAccount,
  leaveOut: string[] = [],
  maxBlobBytes = MAX_BLOB_BYTES,
) =>
  joinAccount(phone.context, {
    account,
    label: "New phone",
    keepCodes: codesOf(
      account,
      account.registry.newest.body.devices
        .map(({ device_id }) => device_id)
        .filter((id) => !leaveOut.includes(id)),
    ),
    readSnapshot: async () => diary("own"),
    maxBlobBytes,
  });

async function join(phone: JoiningPhone, leaveOut: string[] = []): Promise<ReadyState> {
  const account = await open(phone);
  await takeDiary(phone, account);
  const joined = await send(phone, account, leaveOut);
  expect(joined).toMatchObject({ status: "joined" });
  return (joined as Extract<typeof joined, { status: "joined" }>).state;
}

const kept = ({ context }: Phone) => loadDeviceRegistry(context.stores);
const writes = (server: SyncStateServer) => server.sent("writeState") as SyncStateWrite[];
const idsOf = (server: SyncStateServer) =>
  registryOf(server.state.entries)!.newest.body.devices.map(({ device_id }) => device_id);

const keysOf = async ({ context }: Phone) => {
  const { stores, deviceID, wipeEpoch } = context;
  return (await ensureDeviceKeys(
    stores.keyStore,
    deviceID,
    wipeEpoch,
  )) as unknown as StoredDeviceKeys;
};

async function epochKeyOf(phone: Phone) {
  const state = (await readPresentState(phone.context)) as ReadyState;
  return state.epochKey!;
}

/** The same, without asking the server. */
async function epochKeyBeside(phone: Phone) {
  const { anchor } = (await kept(phone)) as Extract<
    Awaited<ReturnType<typeof kept>>,
    { anchor: unknown }
  >;
  return anchor.trust.epochKey!;
}

/** Changes the list as another device does it. */
async function change(
  server: SyncStateServer,
  by: Phone,
  make: (input: {
    registry: NonNullable<ReturnType<typeof registryOf>>;
    signer: StoredDeviceKeys;
    epochKey: Awaited<ReturnType<typeof epochKeyOf>>;
  }) => ReturnType<typeof removeDevices>,
): Promise<BuiltEntry> {
  const signer = await keysOf(by);
  const registry = registryOf(server.state.entries)!;
  const entry = built(make({ registry, signer, epochKey: await epochKeyOf(by) }));
  await writeEntry(server, entry, signer);
  return entry;
}

const addTablet = (server: SyncStateServer, by: Phone, name = "stranger") =>
  change(server, by, ({ registry, epochKey }) =>
    joinRegistry({
      registry,
      device: deviceNamed(name),
      label: name,
      recovery: phrase,
      removeDeviceIDs: [],
      epochKey,
    }),
  );

describe("opening an account with the phrase", () => {
  it("opens the list, the key and the backup, and stores nothing", async () => {
    const { server, phone } = await setUp();
    await save(phone, "second");
    const tablet = createPhone(server, "tablet");

    const account = await open(tablet);
    expect(account).toMatchObject({
      isDiary: false,
      needsNewIdentity: false,
      leaves: null,
      waiting: null,
      backup: { state: { counter: 2 }, snapshot: diary("second") },
    });
    expect(await kept(tablet)).toEqual({ status: "absent" });
    expect(writes(server)).toHaveLength(1);
  });

  it("says that a member needs no phrase", async () => {
    const { phone, server } = await setUp();
    expect(await openAccount(phone.context, otherPhrase)).toMatchObject({ status: "member" });
    expect(server.sent("getRecoveryPackage")).toEqual([]);
  });

  it("tells a phrase that was replaced from one of another account", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    expect(await openAccount(tablet.context, otherPhrase)).toEqual({
      status: "phrase_refused",
      reason: "phrase_unknown",
      isOtherList: false,
    });
    await change(server, phone, ({ registry, signer, epochKey }) =>
      changePhrase({ registry, signer, epochKey, newPhrase: keysNamed("next phrase") }),
    );
    expect(await openAccount(tablet.context, phrase)).toEqual({
      status: "phrase_refused",
      reason: "phrase_replaced",
      isOtherList: false,
    });
  });

  it.each([
    ["the right", phrase],
    ["a wrong", otherPhrase],
  ])("says that the backup is of protocol 1, with %s phrase", async (_, recovery) => {
    const server = createSyncStateServer();
    server.state = { ...server.state, blob: earlierBlob };
    const phone = createPhone(server, "phone");
    expect(await openAccount(phone.context, recovery)).toMatchObject({
      status: "no_list",
      isEarlierVersion: true,
    });
    expect(await kept(phone)).toEqual({ status: "absent" });
    expect(server.state.blob).toBe(earlierBlob);
  });

  it("names the sender of a wrong key, after a second look, and never the phrase", async () => {
    const { server, phone } = await setUp();
    const recoveryPackage = sealWrongKey(
      server.state.recoveryPackage!,
      phrase,
      await keysOf(phone),
    );
    server.state = { ...server.state, recoveryPackage };
    const tablet = createPhone(server, "tablet");

    expect(await openAccount(tablet.context, phrase)).toEqual({
      status: "key_refused",
      reason: "wrong_key",
      senderID: phone.context.deviceID,
      epochSignerID: "recovery",
      // A new device has no key that opens the names.
      sender: { name: null, number: 1 },
    });
    expect(server.sent("getRecoveryPackage")).toHaveLength(2);
  });

  it("names the sender of a wrong key as a device knows it that was in the list", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    await join(tablet);
    await change(server, phone, ({ registry, signer, epochKey }) =>
      removeDevices({ registry, signer, epochKey, deviceIDs: [tablet.context.deviceID] }),
    );
    const recoveryPackage = sealWrongKey(server.state.recoveryPackage!, phrase, await keysOf(phone));
    server.state = { ...server.state, recoveryPackage };

    expect(await openAccount(tablet.context, phrase)).toMatchObject({
      status: "key_refused",
      sender: { name: "Phone", number: 1 },
    });
  });

  it("names nobody for a package that is none", async () => {
    const { server } = await setUp();
    server.state = { ...server.state, recoveryPackage: { made: "up" } as never };
    const tablet = createPhone(server, "tablet");
    expect(await openAccount(tablet.context, phrase)).toEqual({
      status: "key_refused",
      reason: "malformed",
    });
  });

  it("goes on when the second look finds the right key", async () => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    server.intercept("getRecoveryPackage", async () => ({
      ok: false,
      errorCode: "recovery_package_not_found",
    }));
    expect(await openAccount(tablet.context, phrase)).toMatchObject({ status: "opened" });
  });

  it("says that the phrase is right and the backup does not open", async () => {
    const { server, phone } = await setUp();
    const signer = await keysOf(phone);
    server.state = {
      ...server.state,
      blob: sealedBlob({
        registry: registryOf(server.state.entries)!,
        author: signer,
        epochKey: { epoch: 1, key: new Uint8Array(32).fill(7) },
        counter: 2,
        snapshot: diary("lost"),
        prevHead: new Uint8Array(32).fill(1),
      }),
    };
    const tablet = createPhone(server, "tablet");
    expect(await openAccount(tablet.context, phrase)).toMatchObject({
      status: "copy_refused",
      backup: { reason: "not_opened" },
    });
    expect(await kept(tablet)).toEqual({ status: "absent" });
  });

  it.each([
    ["getRegistry"],
    ["getRecoveryPackage"],
    ["getBlob"],
  ] as const)("changes nothing when %s gets no answer", async (method) => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    server.intercept(method, async () => LOST);
    expect(await openAccount(tablet.context, phrase)).toEqual({
      status: "failed",
      errorCode: "network_failed",
    });
    expect(await kept(tablet)).toEqual({ status: "absent" });
  });
});

describe("joining", () => {
  it("adds the device alone, in the same epoch and beside the same backup", async () => {
    const { server, phone } = await setUp();
    const { blob } = server.state;
    const tablet = createPhone(server, "tablet");

    const state = await join(tablet);
    expect(state).toMatchObject({ isListed: true, backup: { status: "newest", isDiary: true } });
    expect(openServerBackup(state)).toEqual(diary("first"));
    expect(idsOf(server)).toEqual([phone.context.deviceID, tablet.context.deviceID]);
    expect(server.state.blob).toBe(blob);
    expect(writes(server).at(-1)).toMatchObject({ blob: null, recoveryPackage: null });
    expect(writes(server).at(-1)!.deliveries).toHaveLength(1);

    expect(await save(tablet, "from the tablet")).toMatchObject({ status: "saved" });
    // The other phone's own delivery is still there, and its diary asks before it replaces.
    expect(server.state.deliveries).toHaveLength(2);
    expect(await save(phone, "older")).toMatchObject({ status: "ask_first" });
  });

  it("counts the phrase that was typed as known, whoever set it", async () => {
    const { server, phone } = await setUp();
    const { hash } = (
      await change(server, phone, (input) => changePhrase({ ...input, newPhrase: otherPhrase }))
    ).registry.newest;
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet, otherPhrase);
    const { storage } = tablet.context.stores;
    const saveList = jest.spyOn(storage, "writeDeviceRegistryEntries");
    const saveNote = jest.spyOn(storage, "writePhraseNote");
    await takeDiary(tablet, account);
    expect(await storage.readPhraseNote()).toEqual({ known: hash, attempt: null, follows: null });
    // After a stop between the two the list alone would tell of a change.
    expect(saveNote.mock.invocationCallOrder[0]).toBeLessThan(
      saveList.mock.invocationCallOrder.at(-1)!,
    );
  });

  it("still knows that sessions beside a list it put there can be open", async () => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    const { storage } = tablet.context.stores;
    const replacing = "ab".repeat(32);
    const earlier = "cd".repeat(32);
    const note = { known: earlier, attempt: earlier, follows: earlier, replacing };
    await storage.writePhraseNote(note, () => true);
    const account = await open(tablet, phrase);
    await takeDiary(tablet, account);
    expect(await storage.readPhraseNote()).toEqual({
      known: account.registry.newest.hash,
      attempt: null,
      follows: null,
      replacing,
    });
  });

  it("leaves devices out, advances the epoch and seals the server's backup again", async () => {
    const { server, phone } = await setUp();
    await addTablet(server, phone);
    await save(phone, "second");
    const tablet = createPhone(server, "tablet");
    const stranger = deviceNamed("stranger").deviceID;

    const state = await join(tablet, [stranger]);
    expect(idsOf(server)).toEqual([phone.context.deviceID, tablet.context.deviceID]);
    expect(state.registry.newest.body).toMatchObject({ epoch: 2, signer: "recovery" });
    expect(state).toMatchObject({ backup: { status: "newest", isDiary: true } });
    expect(openServerBackup(state)).toEqual(diary("second"));
    expect(writes(server).at(-1)!.deliveries).toHaveLength(2);
    // A further phone still comes in with the phrase.
    expect(await open(createPhone(server, "laptop"))).toMatchObject({
      backup: { snapshot: diary("second") },
    });
  });

  it("seals the backup that is there now, not the diary that was imported", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    await save(phone, "newer");

    expect(await send(tablet, account, [phone.context.deviceID])).toMatchObject({
      status: "joined",
      state: { backup: { isDiary: false } },
    });
    const state = (await readPresentState(tablet.context)) as ReadyState;
    expect(openServerBackup(state)).toEqual(diary("newer"));
    expect(await save(tablet, "older")).toMatchObject({ status: "ask_first" });
  });

  it("sends the own diary where the server holds no backup", async () => {
    const { server, phone } = await setUp();
    server.state = { ...server.state, blob: null };
    const tablet = createPhone(server, "tablet");
    const state = await join(tablet, [phone.context.deviceID]);
    expect(openServerBackup(state)).toEqual(diary("own"));
    expect(state).toMatchObject({ backup: { isDiary: true } });
  });

  it("sends nothing over another list than the one that was shown", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    await addTablet(server, phone);
    const { length } = writes(server);

    const answer = await send(tablet, account);
    expect(answer).toMatchObject({ status: "list_changed" });
    expect(writes(server)).toHaveLength(length);
    const { account: shown } = answer as Extract<typeof answer, { status: "list_changed" }>;
    expect(await send(tablet, shown)).toMatchObject({ status: "joined" });
  });

  it.each([
    ["sealEpochDeliveries", keyDelivery.sealEpochDeliveries],
    ["sealRecoveryPackage", keyDelivery.sealRecoveryPackage],
  ] as const)(
    "sends nothing when what %s made does not open",
    async (seal, sealed) => {
      const { server, phone } = await setUp();
      const tablet = createPhone(server, "tablet");
      const account = await open(tablet);
      await takeDiary(tablet, account);
      const { length } = writes(server);
      const damaged = (source: Parameters<typeof keyDelivery.sealRecoveryPackage>[0]) => {
        const honest = sealed(source);
        const spoil = (one: SignedObject) => ({ ...one, sig: "00".repeat(64) });
        return Array.isArray(honest) ? honest.map(spoil) : spoil(honest);
      };
      const spy = jest.spyOn(keyDelivery, seal).mockImplementation(damaged as never);
      const result = await send(tablet, account, [phone.context.deviceID]);
      spy.mockRestore();
      expect(result).toEqual({ status: "seal_failed" });
      expect(writes(server)).toHaveLength(length);
      expect(await kept(tablet)).toMatchObject({ anchor: { trust: { pending: null } } });
    },
  );

  it("says that the server takes no backup of this size, and sends nothing", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    const { length } = writes(server);
    expect(await send(tablet, account, [phone.context.deviceID], 16)).toEqual({
      status: "backup_too_large",
    });
    expect(writes(server)).toHaveLength(length);
  });

  const keeping = (phone: JoiningPhone, account: OpenedAccount, keepCodes: string[]) =>
    joinAccount(phone.context, {
      account,
      label: "New phone",
      keepCodes,
      readSnapshot: async () => diary("own"),
      maxBlobBytes: MAX_BLOB_BYTES,
    });

  it("knows before anything is given up which choice it would refuse", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    const { length } = server.requests;
    const choice = (keepCodes: string[], shown = account) =>
      findChoiceRefusal(shown, { label: "New phone", keepCodes });
    const all = codesOf(account, [phone.context.deviceID]);

    expect(choice(all)).toBeNull();
    expect(choice([])).toBeNull();
    expect(choice([...all, "1"])).toEqual({ status: "code_refused", reason: "mistyped" });
    const { registry } = account;
    const entries = Array(512).fill(registry.newest) as typeof registry.entries;
    expect(choice([], { ...account, registry: { ...registry, entries } })).toEqual({
      status: "not_built",
      reason: "chain_full",
    });
    const waiting = { built: {} as BuiltEntry, leavesOut: [phone.context.deviceID] };
    expect(choice([], { ...account, waiting })).toBeNull();
    expect(choice(all, { ...account, waiting })).toEqual({ status: "other_choice_waiting" });
    expect(server.requests).toHaveLength(length);
    expect(await kept(tablet)).toEqual({ status: "absent" });
  });

  it("keeps no device whose code was not entered, and takes no id in its place", async () => {
    const { server, phone } = await setUp();
    await addTablet(server, phone);
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    const { length } = writes(server);
    const { deviceID } = phone.context;
    const [code] = codesOf(account, [deviceID]);
    const [unlisted] = codesOf(account, ["ab".repeat(16)]);
    // A device the person has named must not be left out without a word.
    for (const [text, reason] of [
      [deviceID, "mistyped"],
      [deviceID.slice(0, 28), "mistyped"],
      [unlisted!, "not_in_list"],
    ] as const) {
      expect(await keeping(tablet, account, [code!, text])).toEqual({
        status: "code_refused",
        reason,
      });
    }
    expect(writes(server)).toHaveLength(length);
    expect(await keeping(tablet, account, [code!, code!])).toMatchObject({
      status: "joined",
      stillListed: [],
    });
    expect(idsOf(server)).toEqual([deviceID, tablet.context.deviceID]);
    const laptop = createPhone(server, "laptop");
    const next = await open(laptop);
    await takeDiary(laptop, next);
    expect(await keeping(laptop, next, [])).toMatchObject({ status: "joined", stillListed: [] });
    expect(idsOf(server)).toEqual([laptop.context.deviceID]);
  });

  it("does not keep a stranger who took the id of the device that showed the code", async () => {
    const { server, phone } = await setUp();
    await addTablet(server, phone);
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    const { length } = writes(server);
    const { deviceID } = phone.context;
    const [code] = codesOf(account, [deviceID]);

    // No valid list can hold this: rule 4 lets no id return. The code is the second lock.
    const { newest, entries } = account.registry;
    const { devices } = newest.body;
    const honest = devices.find(({ device_id }) => device_id === deviceID)!;
    const { signingPublicKey, kemPublicKey } = keysNamed("thief");
    const stranger = {
      ...honest,
      sig_pk: bytesToHex(signingPublicKey),
      kem_pk: fromByteArray(kemPublicKey),
    };
    const others = devices.filter((device) => device !== honest);
    const entryWith = (listed: typeof devices, hash: string) => ({
      ...newest,
      hash,
      body: { ...newest.body, devices: listed },
    });
    const removed = entryWith(others, "01".repeat(32));
    const returned = entryWith([...others, stranger], "02".repeat(32));
    const hostile = {
      ...account,
      registry: {
        entries: [...entries, removed, returned],
        newest: returned,
      } as unknown as VerifiedRegistry,
    };
    expect(await keeping(tablet, hostile, [code!])).toEqual({
      status: "code_refused",
      reason: "not_in_list",
    });
    expect(writes(server)).toHaveLength(length);
  });

  it("does not take the place of an entry that another flow stored meanwhile", async () => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    const { stores, wipeEpoch } = tablet.context;
    const device = await keysOf(tablet);
    const first = createRegistry({ device, label: "Tablet", recovery: phrase });
    const nothing = { expectedEntry: null, expectedGeneration: 0, expectedChecksum: null };
    server.intercept("getRecoveryPackage", async (sendRequest) => {
      await savePendingEntry(stores, { device, wipeEpoch }, first, nothing);
      return sendRequest();
    });
    expect(await send(tablet, account)).toEqual({ status: "not_stored", reason: "unsettled" });
    expect(await kept(tablet)).toMatchObject({
      anchor: { trust: { pending: { hash: first.registry.newest.hash } } },
    });
  });

  it("changes nothing once the screen or the sign-in is gone", async () => {
    const { phone } = await setUp();
    const other = await setUp();
    const moved = createPhone(other.server, "phone");
    const context = { ...phone.context, api: moved.context.api };
    const account = await open({ context });
    const before = await kept(phone);
    const gone = { ...context, isCurrent: () => false };
    const stopped = { status: "stopped" };

    expect(account.leaves).not.toBeNull();
    expect(await leaveOldPlace(gone, account)).toEqual(stopped);
    expect(await trustAccount(gone, account)).toEqual(stopped);
    const { device, trust } = account.leaves!;
    expect(await keepAsDiary(gone, { status: "trusted", device, trust }, account)).toEqual(stopped);
    expect(await kept(phone)).toEqual(before);
  });

  it("passes on a refusal of the server, and does not try again", async () => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    const { length } = writes(server);
    server.intercept("getRecoveryPackage", async () => LOST);
    expect(await send(tablet, account)).toEqual({ status: "failed", errorCode: "network_failed" });
    expect(writes(server)).toHaveLength(length);
    server.intercept("writeState", async () => ({ ok: false, errorCode: "registry_full" }));
    expect(await send(tablet, account)).toEqual({ status: "failed", errorCode: "registry_full" });
    expect(writes(server)).toHaveLength(length + 1);
  });

  it("goes in with the phrase when the list has no room, by leaving others out", async () => {
    const { server, phone } = await setUp();
    const epochKey = await epochKeyOf(phone);
    const names: string[] = [];
    let registry = registryOf(server.state.entries)!;
    for (;;) {
      const name = `device ${names.length}`;
      const device = deviceNamed(name);
      const next = joinRegistry({
        registry,
        device,
        label: name,
        recovery: phrase,
        removeDeviceIDs: [],
        epochKey,
      });
      if (!next.ok) {
        break;
      }
      names.push(name);
      ({ registry } = next);
    }
    server.state = { ...server.state, entries: signedEntries(registry) };
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);

    expect(await send(tablet, account)).toEqual({ status: "not_built", reason: "entry_too_large" });
    expect(await send(tablet, account, [deviceNamed(names[0]!).deviceID])).toMatchObject({
      status: "joined",
    });
  });
});

describe("a stop on the way", () => {
  it.each([
    ["the request", lostRequest],
    ["the answer", lostAnswer],
  ])("sends one entry when %s is lost once", async (_, lose) => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    server.intercept("writeState", lose);
    await join(tablet);
    expect(server.state.entries).toHaveLength(2);
    const sent = writes(server).slice(1);
    expect(new Set(sent.map(({ entries }) => JSON.stringify(entries))).size).toBe(1);
  });

  it("needs no phrase after a lost answer, once the list contains the entry", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    server.intercept("writeState", async (sendRequest) => {
      await sendRequest();
      server.intercept("getRegistry", async () => LOST);
      server.intercept("getRegistry", async () => LOST);
      return LOST;
    });
    expect(await send(tablet, account)).toEqual({ status: "failed", errorCode: "network_failed" });
    const { length } = writes(server);
    expect(await openAccount(tablet.context, otherPhrase)).toMatchObject({
      status: "member",
      state: { isListed: true, backup: { isDiary: true } },
    });
    expect(await send(tablet, account)).toMatchObject({ status: "joined", stillListed: [] });
    expect(writes(server)).toHaveLength(length);

    // Nobody has named the one that came in since.
    await addTablet(server, phone);
    expect(await send(tablet, account)).toMatchObject({
      status: "joined",
      stillListed: [deviceNamed("stranger").deviceID],
    });
  });

  it("has the current key when another device changed it before the answer came", async () => {
    const { server, phone } = await setUp();
    await addTablet(server, phone);
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    server.intercept("writeState", async (sendRequest) => {
      await sendRequest();
      await change(server, phone, ({ registry, signer, epochKey }) =>
        removeDevices({
          registry,
          signer,
          epochKey,
          deviceIDs: [deviceNamed("stranger").deviceID],
        }),
      );
      return LOST;
    });
    expect(await send(tablet, account)).toMatchObject({
      status: "joined",
      state: { epochKey: { epoch: 2 }, keyRefusal: null, backup: { status: "newest" } },
    });
  });

  it("sends the waiting entry again as it is, with the devices kept then", async () => {
    const { server, phone } = await setUp();
    await addTablet(server, phone);
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    const stranger = deviceNamed("stranger").deviceID;
    expect(await send(tablet, account, [stranger])).toMatchObject({ status: "unconfirmed" });

    const again = await open(tablet);
    expect(again).toMatchObject({ isDiary: true, waiting: { leavesOut: [stranger] } });
    expect(await send(tablet, again)).toMatchObject({ status: "other_choice_waiting" });
    expect(await send(tablet, again, [stranger])).toMatchObject({
      status: "joined",
      state: { backup: { isDiary: true } },
      stillListed: [],
    });
    expect(idsOf(server)).not.toContain(stranger);
  });

  it("never sends a waiting entry that keeps a device the person leaves out now", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    expect(await send(tablet, account)).toMatchObject({ status: "unconfirmed" });
    const [late] = writes(server).slice(-1);

    const again = await open(tablet);
    const { length } = writes(server);
    expect(await send(tablet, again, [phone.context.deviceID])).toMatchObject({
      status: "other_choice_waiting",
      account: { waiting: { leavesOut: [] } },
    });
    expect(writes(server)).toHaveLength(length);

    // It arrives after all: the person hears who is still there.
    await server.api.writeState("session", late!);
    expect(await send(tablet, again, [phone.context.deviceID])).toMatchObject({
      status: "joined",
      stillListed: [phone.context.deviceID],
    });
  });

  it("builds a new entry when another change took the place of the waiting one", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    await takeDiary(tablet, account);
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    expect(await send(tablet, account)).toMatchObject({ status: "unconfirmed" });
    await addTablet(server, phone);

    const again = await open(tablet);
    expect(again.waiting).toBeNull();
    expect(await send(tablet, again)).toMatchObject({ status: "joined" });
    expect(idsOf(server)).toHaveLength(3);
  });

  it("gives up its own first list, which waits, for the one that came first", async () => {
    const { server, phone } = await setUp();
    const { state } = server;
    server.state = { ...state, entries: [], blob: null, recoveryPackage: null, deliveries: [] };
    const tablet = createPhone(server, "tablet");
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    const first = await createFirstState(tablet.context, {
      label: "Tablet",
      recovery: phrase,
      phraseFingerprint: PHRASE_FINGERPRINT,
      snapshot: diary("own"),
      maxBlobBytes: MAX_BLOB_BYTES,
    });
    expect(first).toMatchObject({ status: "unconfirmed" });
    server.state = state;

    const account = await open(tablet);
    expect(account).toMatchObject({ isDiary: false, waiting: null, leaves: null });
    await takeDiary(tablet, account);
    expect(await send(tablet, account)).toMatchObject({
      status: "joined",
      state: { trust: { pending: null } },
    });
    expect(idsOf(server)).toEqual([phone.context.deviceID, tablet.context.deviceID]);
  });

  it("knows its waiting start-over for one until the joined list is stored", async () => {
    const { server } = await setUp();
    const { state } = server;
    server.state = { ...state, entries: [], blob: null, recoveryPackage: null, deliveries: [] };
    const tablet = createPhone(server, "tablet");
    const begin = () =>
      createFirstState(tablet.context, {
        label: "Tablet",
        recovery: phrase,
        phraseFingerprint: PHRASE_FINGERPRINT,
        snapshot: diary("own"),
        maxBlobBytes: MAX_BLOB_BYTES,
      });
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    expect(await begin()).toMatchObject({ status: "unconfirmed" });
    const { storage } = tablet.context.stores;
    const stored = await kept(tablet);
    const { hash } = (stored as Extract<typeof stored, { anchor: unknown }>).anchor.trust.pending!;
    // As a start-over over nothing leaves it: only the note says that the person agreed to one.
    await storage.writePhraseNote({ known: null, attempt: hash, follows: null }, () => true);
    const gone = server.state;
    server.state = state;

    const account = await open(tablet);
    const disk = jest
      .spyOn(storage, "writeDeviceRegistryEntries")
      .mockRejectedValue(new Error("disk full"));
    expect(await trustAccount(tablet.context, account)).not.toMatchObject({ status: "trusted" });
    disk.mockRestore();
    server.state = gone;
    const sent = writes(server).length;
    expect(await begin()).toEqual({ status: "list_shortened" });
    expect(writes(server)).toHaveLength(sent);

    server.state = state;
    await takeDiary(tablet, await open(tablet));
    expect(await storage.readPhraseNote()).toMatchObject({ attempt: null, follows: null });
  });

  it("knows the diary after a stop between the import and the entry", async () => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    await takeDiary(tablet, await open(tablet));

    const again = await open(tablet);
    expect(again.isDiary).toBe(true);
    // It follows the list and is no member: it uploads nothing.
    expect(await save(tablet, "own")).toMatchObject({ status: "not_listed" });
    expect(await send(tablet, again)).toMatchObject({ status: "joined" });
  });

  it("keeps both phones in agreement through generated failures", async () => {
    // A small generator of its own: the same cases in every run.
    let seed = 13;
    const next = (below: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    for (let round = 0; round < 8; round += 1) {
      const { server, phone } = await setUp();
      const tablet = createPhone(server, "tablet");
      let text = "first";
      let isJoined = false;
      for (let step = 0; step < 8 && !isJoined; step += 1) {
        const failure = [lostRequest, lostAnswer, null][next(3)];
        if (failure) {
          server.intercept("writeState", failure);
        }
        if (next(3) === 0) {
          text = `second ${step}`;
          expect(await save(phone, text)).toMatchObject({ status: "saved" });
        }
        const opening = await openAccount(tablet.context, phrase);
        if (opening.status === "opened") {
          const { account } = opening;
          if (!account.isDiary) {
            await takeDiary(tablet, account);
          }
          await send(tablet, account, next(2) === 0 ? [phone.context.deviceID] : []);
        }
        isJoined = (await openAccount(tablet.context, phrase)).status === "member";
      }
      expect(isJoined).toBe(true);
      const state = (await readPresentState(tablet.context)) as ReadyState;
      expect(openServerBackup(state)).toEqual(diary(text));
      expect(idsOf(server).filter((id) => id === tablet.context.deviceID)).toHaveLength(1);
      expect(server.state.entries).toHaveLength(2);
    }
  });

  it("reaches the same end after a stop before every single write", async () => {
    let stopAt = 0;
    for (let isDone = false; !isDone; stopAt += 1) {
      const { server, phone } = await setUp();
      await addTablet(server, phone);
      const leaveOut = [deviceNamed("stranger").deviceID];
      const tablet = createPhone(server, "tablet");
      const { stores } = tablet.context;
      let count = 0;
      const stopping = <F extends (...args: never[]) => Promise<unknown>>(write: F) =>
        (async (...args: Parameters<F>) => {
          count += 1;
          if (count > stopAt) {
            throw new Error("stopped");
          }
          return write(...args);
        }) as F;
      const context: JoinContext = {
        ...tablet.context,
        api: { ...tablet.context.api, writeState: stopping(tablet.context.api.writeState) },
        stores: {
          keyStore: {
            ...stores.keyStore,
            addDeviceKeySeeds: stopping(stores.keyStore.addDeviceKeySeeds),
            updateRegistryTrust: stopping(stores.keyStore.updateRegistryTrust),
          },
          storage: {
            ...stores.storage,
            writeDeviceRegistryEntries: stopping(stores.storage.writeDeviceRegistryEntries),
            writePendingRegistryEntry: stopping(stores.storage.writePendingRegistryEntry),
          },
        },
      };
      const attempt = async (on: JoiningPhone) => {
        const opening = await openAccount(on.context, phrase);
        if (opening.status !== "opened") {
          return opening;
        }
        const { account } = opening;
        const trusted = await trustAccount(on.context, account);
        if (trusted.status !== "trusted") {
          return trusted;
        }
        if (!account.isDiary) {
          await keepAsDiary(on.context, trusted, account);
        }
        return send(on, account, leaveOut);
      };

      const first = await attempt({ context }).catch(() => ({ status: "threw" }));
      isDone = first.status === "joined";
      const last = await attempt(tablet);
      expect(["joined", "member"]).toContain(last.status);
      const state = (await readPresentState(tablet.context)) as ReadyState;
      expect(state).toMatchObject({ isListed: true, backup: { status: "newest", isDiary: true } });
      expect(openServerBackup(state)).toEqual(diary("first"));
      expect(idsOf(server)).toEqual([phone.context.deviceID, tablet.context.deviceID]);
      expect(server.state.entries).toHaveLength(3);
    }
    expect(stopAt).toBeGreaterThan(5);
  });
});

describe("a device that was in a list before", () => {
  it("joins under a new id after it was removed", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    await join(tablet);
    await change(server, phone, ({ registry, signer, epochKey }) =>
      removeDevices({ registry, signer, epochKey, deviceIDs: [tablet.context.deviceID] }),
    );

    const account = await open(tablet);
    expect(account).toMatchObject({
      needsNewIdentity: true,
      leaves: { device: { deviceID: tablet.context.deviceID } },
    });
    expect(await leaveOldPlace(tablet.context, account)).toEqual({ status: "left" });
    expect(await kept(tablet)).toEqual({ status: "absent" });
    const renewed = createPhone(server, "tablet again");
    const context = { ...renewed.context, stores: tablet.context.stores };
    expect(await join({ context })).toMatchObject({ isListed: true });
  });

  it("joins under a new id after the secure storage lost its keys", async () => {
    const { server, phone } = await setUp();
    await phone.context.stores.keyStore.clearDeviceKeys();
    expect(await open(phone)).toMatchObject({ needsNewIdentity: true, leaves: null });
    expect(await trustAccount(phone.context, await open(phone))).toMatchObject({
      status: "trusted",
    });
    expect(await send(phone, await open(phone))).toEqual({
      status: "not_built",
      reason: "device_known",
    });
    expect(server.state.entries).toHaveLength(1);
  });

  it("goes on by itself after the database lost the list", async () => {
    const { phone } = await setUp();
    await phone.context.stores.storage.writeDeviceRegistryEntries([], () => true);
    expect(await openAccount(phone.context, otherPhrase)).toMatchObject({ status: "member" });
  });

  it("leaves its own list for another one of the same phrase only when that is asked", async () => {
    const { server, phone } = await setUp();
    const before = await kept(phone);
    const other = await setUp();
    server.state = other.server.state;

    const account = await open(phone);
    expect(account).toMatchObject({ isDiary: false, leaves: { trust: { trusted: { seq: 0 } } } });
    expect(await kept(phone)).toEqual(before);
    expect(await leaveOldPlace(phone.context, account)).toEqual({ status: "left" });
    expect(await kept(phone)).toEqual({ status: "absent" });
  });
});

describe("a hostile server", () => {
  it("cannot show an older list to a phone that has followed a newer one", async () => {
    const { server, phone } = await setUp();
    const older = server.state;
    await addTablet(server, phone);
    const tablet = createPhone(server, "tablet");
    await takeDiary(tablet, await open(tablet));

    server.state = older;
    expect(await openAccount(tablet.context, phrase)).toEqual({ status: "list_shortened" });
  });

  it("cannot lead a phone that follows a list onto a fork of it unasked", async () => {
    const { server, phone } = await setUp();
    const older = server.state;
    await addTablet(server, phone, "one");
    const tablet = createPhone(server, "tablet");
    await takeDiary(tablet, await open(tablet));
    const before = await kept(tablet);

    const registry = registryOf(older.entries)!;
    const fork = renameDevice({
      registry,
      signer: await keysOf(phone),
      deviceID: phone.context.deviceID,
      label: "Fork",
      epochKey: await epochKeyBeside(phone),
    });
    server.state = { ...older, entries: signedEntries(built(fork).registry) };
    // A restored server looks the same: the person hears that it is another list.
    const account = await open(tablet);
    expect(account).toMatchObject({ isDiary: false, leaves: { trust: { trusted: { seq: 1 } } } });
    expect(await send(tablet, account)).toEqual({ status: "not_stored", reason: "outdated" });
    expect(await kept(tablet)).toEqual(before);
    expect(server.state.entries).toHaveLength(2);
  });

  it("cannot pass a list of another phrase off as a wrong phrase of the person", async () => {
    const { server } = await setUp();
    const stranger = deviceNamed("stranger");
    const { entry } = createRegistry({ device: stranger, label: "x", recovery: otherPhrase });
    const phone = createPhone(server, "tablet");
    await join(phone);
    server.state = { ...server.state, entries: [entry] };
    // The phone follows a list already, and can say that this is another one.
    expect(await openAccount(phone.context, phrase)).toEqual({
      status: "phrase_refused",
      reason: "phrase_unknown",
      isOtherList: true,
    });
    expect(await readPresentState(phone.context)).toEqual({
      status: "list_refused",
      reason: "foreign",
    });
  });

  it("shows another list to a phone whose own first one still waits", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    for (let request = 0; request < 3; request += 1) {
      server.intercept("writeState", lostRequest);
    }
    await createFirstState(phone.context, {
      label: "Phone",
      recovery: phrase,
      phraseFingerprint: PHRASE_FINGERPRINT,
      snapshot: diary("first"),
      maxBlobBytes: MAX_BLOB_BYTES,
    });
    expect(await kept(phone)).toMatchObject({ anchor: { trust: { pending: { seq: 0 } } } });
    const stranger = deviceNamed("stranger");
    const { entry } = createRegistry({ device: stranger, label: "x", recovery: otherPhrase });
    server.state = { ...server.state, entries: [entry] };
    expect(await openAccount(phone.context, phrase)).toEqual({
      status: "phrase_refused",
      reason: "phrase_unknown",
      isOtherList: true,
    });
  });

  it("cannot make up a chain that the phrase accepts", async () => {
    const { server } = await setUp();
    const forged = { ...server.state.entries[0]!, sig: "00".repeat(64) };
    const getRegistry = async () => ({
      ok: true as const,
      newest: { seq: 0, entryHash: "ab".repeat(32) },
      entries: [forged],
    });
    const tablet = createPhone({ api: { ...server.api, getRegistry } }, "tablet");
    expect(await openAccount(tablet.context, phrase)).toMatchObject({ status: "list_refused" });
  });
});

describe("a state that moves, or cannot be used, on the way", () => {
  /** The list as `chain` from the second read on. */
  const showingLater = (server: SyncStateServer, name: string, chain: SignedObject[]) => {
    let reads = 0;
    const api: SyncStateServer["api"] = {
      ...server.api,
      getRegistry: async (token, input) => {
        reads += 1;
        const newest = registryOf(chain)?.newest;
        return reads === 1
          ? server.api.getRegistry(token, input)
          : {
              ok: true,
              newest: newest ? { seq: newest.body.seq, entryHash: newest.hash } : null,
              entries: chain.slice(input.fromSeq),
            };
      },
    };
    return { api, name };
  };

  it("stops when the list is gone after it was there", async () => {
    const { server } = await setUp();
    const { api, name } = showingLater(server, "tablet", []);
    expect(await openAccount(createPhone({ api }, name).context, phrase)).toEqual({
      status: "failed",
      errorCode: "changed_meanwhile",
    });
  });

  it("stops when the list is shorter than the one it follows", async () => {
    const { server, phone } = await setUp();
    const older = server.state.entries;
    await addTablet(server, phone);
    const tablet = createPhone(server, "tablet");
    await takeDiary(tablet, await open(tablet));
    const { api } = showingLater(server, "tablet", older);
    expect(await openAccount({ ...tablet.context, api }, phrase)).toEqual({
      status: "failed",
      errorCode: "changed_meanwhile",
    });
  });

  it("says that a backup it knows does not open any more", async () => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    await takeDiary(tablet, await open(tablet));
    const opening = jest
      .spyOn(backupEnvelope, "openBackupEnvelope")
      .mockReturnValue({ ok: false, reason: "not_opened" } as never);
    const result = await openAccount(tablet.context, phrase);
    opening.mockRestore();
    expect(result).toMatchObject({ status: "copy_refused", backup: { reason: "not_opened" } });
  });

  it("does not give up a place that has moved since it was read", async () => {
    const { server, phone } = await setUp();
    server.state = (await setUp()).server.state;
    const account = await open(phone);
    const { device, trust } = account.leaves!;
    const moved = { ...account, leaves: { device, trust: { ...trust, trusted: null } } };
    expect(await leaveOldPlace(phone.context, moved)).toEqual({
      status: "not_stored",
      reason: "outdated",
    });
    expect(await kept(phone)).toMatchObject({ anchor: { trust: { trusted: { seq: 0 } } } });
  });

  it("stores nothing without usable keys of its own", async () => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    const account = await open(tablet);
    const { stores } = tablet.context;
    const damaged: JoinContext = {
      ...tablet.context,
      stores: {
        ...stores,
        keyStore: {
          ...stores.keyStore,
          addDeviceKeySeeds: async () => ({ status: "kept", found: { status: "damaged" } }),
        },
      },
    };
    const noKeys = { status: "no_keys", reason: "damaged" };
    expect(await trustAccount(damaged, account)).toEqual(noKeys);
    expect(await send({ context: damaged }, account)).toEqual(noKeys);
    expect(writes(server)).toHaveLength(1);

    await keysOf(createPhone(server, "tablet"));
    const other = createPhone(server, "laptop");
    expect(
      await trustAccount({ ...other.context, stores: tablet.context.stores }, account),
    ).toMatchObject({ status: "trusted" });
    expect(await trustAccount(tablet.context, account)).toEqual({ status: "other_device_keys" });
  });
});

describe("a change by a device of the list", () => {
  async function removal() {
    const { server, phone } = await setUp();
    await addTablet(server, phone);
    const state = (await readPresentState(phone.context)) as ReadyState;
    const { registry, device, trust, epochKey, backup } = state;
    const entry = built(
      removeDevices({
        registry,
        signer: device,
        deviceIDs: [deviceNamed("stranger").deviceID],
        epochKey: epochKey!,
      }),
    );
    const { stored } = backup as Extract<typeof backup, { status: "newest" }>;
    const input: StateChange = {
      device,
      trust,
      waitingAtRead: trust.pending,
      before: registry,
      built: entry,
      backup: { state: trust.backup!, snapshot: openServerBackup(state)! },
      recovery: null,
      readSnapshot: async () => diary("own"),
      maxBlobBytes: MAX_BLOB_BYTES,
    };
    expect(stored.generation).toBe(1);
    const change = (changes: Partial<StateChange> = {}) =>
      runSyncState(() => sendStateChange(phone.context, { ...input, ...changes }));
    return { server, phone, change, input };
  }

  it("goes out without the phrase, and the phrase still opens the result", async () => {
    const { server, phone, change } = await removal();
    expect(await change()).toMatchObject({
      status: "changed",
      state: { isListed: true, backup: { status: "newest", isDiary: true } },
    });
    expect(idsOf(server)).toEqual([phone.context.deviceID]);
    expect(await open(createPhone(server, "tablet"))).toMatchObject({
      backup: { snapshot: diary("first") },
    });
  });

  it("brings nothing but its entry when the epoch and the devices stay", async () => {
    const { server, phone, change, input } = await removal();
    const renamed = renameDevice({
      registry: input.before,
      signer: input.device,
      deviceID: phone.context.deviceID,
      label: "Renamed",
      epochKey: input.trust.epochKey!,
    });
    expect(await change({ built: built(renamed) })).toMatchObject({ status: "changed" });
    expect(writes(server).at(-1)).toMatchObject({
      deliveries: [],
      recoveryPackage: null,
      blob: null,
    });
  });

  it("is not sent when its backup does not open again", async () => {
    const { server, change } = await removal();
    const { length } = writes(server);
    const opening = jest
      .spyOn(backupEnvelope, "openBackupEnvelope")
      .mockReturnValue({ ok: false, reason: "not_opened" } as never);
    const result = await change();
    opening.mockRestore();
    expect(result).toEqual({ status: "seal_failed" });
    expect(writes(server)).toHaveLength(length);
  });

  it("is not sent when the account takes no further backup", async () => {
    const { server, change, input } = await removal();
    const { length } = writes(server);
    const { state, snapshot } = input.backup as OpenedBackup;
    const last = { state: { ...state, counter: Number.MAX_SAFE_INTEGER }, snapshot };
    expect(await change({ backup: last })).toEqual({ status: "no_further_backup" });
    expect(writes(server)).toHaveLength(length);
  });

  it("tells a busy server from a lost answer, and keeps the entry either way", async () => {
    const { server, phone, change } = await removal();
    const busy = { ok: false, errorCode: "server_busy", retryAfterSeconds: 7 } as const;
    server.intercept("writeState", async () => busy);
    expect(await change()).toEqual({
      status: "failed",
      errorCode: "server_busy",
      retryAfterSeconds: 7,
    });
    expect(await kept(phone)).toMatchObject({ anchor: { trust: { pending: { seq: 2 } } } });
    expect(await change()).toMatchObject({ status: "changed" });
  });
});
