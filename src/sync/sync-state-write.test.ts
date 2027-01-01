import { utf8ToBytes } from "@noble/hashes/utils.js";

import { ensureDeviceKeys } from "../security/device-keys";
import * as backupEnvelope from "../security/protocol-v2-backup-envelope";
import { removeDevices, renameDevice } from "../security/protocol-v2-registry-builder";
import { acceptRegistryWithPhrase } from "../security/protocol-v2-registry-trust";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  built,
  OTHER_PHRASE_FINGERPRINT,
  otherPhrase,
  phrase,
  PHRASE_FINGERPRINT,
} from "../test/registry-fixture";
import {
  createPhone,
  createSyncStateServer,
  earlierBlob,
  joinWithPhrase,
  lostAnswer,
  lostRequest,
  LOST,
  type Phone,
  registryOf,
  sealedBlob,
  type SyncStateServer,
  writeEntry,
} from "../test/sync-state-server";
import {
  loadDeviceRegistry,
  resumePendingEntry,
  savePendingEntry,
  saveVerifiedBackup,
} from "./device-registry-state";
import { PROTOCOL_V2_ENABLED } from "./protocol-v2-switch";
import type { SyncBackupUpload, SyncStateWrite } from "./sync-api-client";
import {
  openServerBackup,
  readPresentState,
  type ReadyState,
  type ServerBackup,
} from "./sync-state-read";
import {
  createFirstState,
  saveNextBackup,
  type ShownBackup,
  type WriteContext,
} from "./sync-state-write";
import { readSyncWipeEpoch, runSyncWipe } from "./sync-wipe-epoch";

const MAX_BLOB_BYTES = 1 << 20;
const diary = (text: string) => utf8ToBytes(JSON.stringify({ text }));

const create = (
  phone: Phone,
  text = "first",
  recovery: typeof phrase | null = phrase,
  phraseFingerprint = recovery === otherPhrase ? OTHER_PHRASE_FINGERPRINT : PHRASE_FINGERPRINT,
  agreedEntry?: string,
  mayFinishStartOver = true,
) =>
  createFirstState(phone.context, {
    label: "Phone",
    recovery,
    phraseFingerprint,
    ...(agreedEntry === undefined ? {} : { agreedEntry }),
    ...(mayFinishStartOver ? { mayFinishStartOver } : {}),
    snapshot: diary(text),
    maxBlobBytes: MAX_BLOB_BYTES,
  });
const save = (phone: Phone, text: string, agreed?: ShownBackup) =>
  saveNextBackup(phone.context, {
    readSnapshot: async () => diary(text),
    maxBlobBytes: MAX_BLOB_BYTES,
    ...(agreed ? { agreed } : {}),
  });

async function readReady({ context }: Phone): Promise<ReadyState> {
  const state = await readPresentState(context);
  expect(state).toMatchObject({ status: "ready" });
  return state as ReadyState;
}

async function expectBackup(phone: Phone, text: string, isDiary = true) {
  const state = await readReady(phone);
  expect(state.backup).toMatchObject({ status: "newest", isDiary });
  expect(openServerBackup(state)).toEqual(diary(text));
  return state;
}

const newestOf = ({ backup }: { backup: ServerBackup }) =>
  backup as Extract<ServerBackup, { status: "newest" }>;

async function setUp(name = "phone") {
  const server = createSyncStateServer();
  const phone = createPhone(server, name);
  expect(await create(phone)).toMatchObject({ status: "created" });
  return { server, phone };
}

async function setUpTwo() {
  const { server, phone } = await setUp();
  const tablet = createPhone(server, "tablet");
  await joinWithPhrase(tablet, server);
  await readReady(phone);
  return { server, phone, tablet };
}

/** Everything the phone keeps, to compare before and after. */
const kept = ({ context }: Phone) => loadDeviceRegistry(context.stores);

const uploads = (server: SyncStateServer) =>
  server.sent("putBackup") as { blob: SyncBackupUpload }[];
const writes = (server: SyncStateServer) => server.sent("writeState") as SyncStateWrite[];

it("is not switched on", () => {
  expect(PROTOCOL_V2_ENABLED).toBe(false);
});

describe("the first state of an account", () => {
  it("stores the list and the first backup, there and here", async () => {
    const { server, phone } = await setUp();

    const state = await expectBackup(phone, "first");
    expect(state.trust).toMatchObject({ pending: null, upload: null });
    expect(state.trust.backup).toMatchObject({ counter: 1, epoch: 1, registrySeq: 0 });
    expect(state.registry.newest.body.devices).toHaveLength(1);
    expect(server.state.recoveryPackage).not.toBeNull();
    expect(writes(server)).toHaveLength(1);
  });

  it("keeps the entry, its key and the upload before the request goes out", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    let before: unknown;
    server.intercept("writeState", async (send) => {
      before = await kept(phone);
      return send();
    });
    await create(phone);

    const [{ entries, blob }] = writes(server) as [SyncStateWrite];
    expect(before).toMatchObject({
      pendingEntry: entries[0],
      anchor: {
        trust: {
          trusted: null,
          pending: { seq: 0, epoch: 1, expectedEntry: null, expectedGeneration: 0 },
          upload: { counter: 1, checksum: blob?.checksumSHA256 },
        },
      },
    });
  });

  it("finds its own entry when only the answer was lost", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("writeState", lostAnswer);

    expect(await create(phone)).toMatchObject({
      status: "created",
      state: { backup: { status: "newest", isDiary: true } },
    });
    expect(writes(server)).toHaveLength(1);
  });

  it("sends the same bytes again when the request was lost", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("writeState", lostRequest);

    expect(await create(phone)).toMatchObject({ status: "created" });
    const [lost, repeated] = writes(server);
    expect(repeated).toEqual(lost);
  });

  it("goes on after a restart with the same entry, without the phrase", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    expect(await create(phone)).toEqual({ status: "unconfirmed", errorCode: "network_failed" });

    expect(await create(phone, "later", null)).toMatchObject({ status: "created" });
    const [lost, , resumed] = writes(server);
    expect(resumed?.entries).toEqual(lost?.entries);
    await expectBackup(phone, "later");
  });

  it("takes a backup of an earlier attempt that arrived for one to ask about", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    await create(phone);
    const [late] = writes(server) as [SyncStateWrite];
    // The first request arrives when the next attempt has read an empty account.
    server.intercept("writeState", async (send) => {
      await server.api.writeState("session", late);
      return send();
    });

    expect(await create(phone, "later", null)).toMatchObject({
      status: "created",
      state: { trust: { pending: null }, backup: { status: "newest", isDiary: false } },
    });
    expect(await save(phone, "later")).toMatchObject({ status: "ask_first" });
  });

  describe("of an attempt that can still arrive", () => {
    async function attempt(phraseFingerprint = PHRASE_FINGERPRINT) {
      const server = createSyncStateServer();
      const phone = createPhone(server, "phone");
      server.intercept("writeState", lostRequest);
      server.intercept("writeState", lostRequest);
      await create(phone, "first", phrase, phraseFingerprint);
      const state = await kept(phone);
      const { hash } = (state as Extract<typeof state, { anchor: unknown }>).anchor.trust.pending!;
      const sent = writes(server).length;
      return { server, phone, state, sent, ask: { status: "other_phrase_waiting", entryHash: hash } };
    }

    it.each([
      ["with the keys of the later phrase", otherPhrase],
      ["without a phrase", null],
    ])("asks before it goes out under an earlier phrase, %s", async (_, recovery) => {
      const { server, phone, state, sent, ask } = await attempt();
      const go = (agreed?: string) =>
        create(phone, "first", recovery, OTHER_PHRASE_FINGERPRINT, agreed);

      expect(await go()).toEqual(ask);
      expect(await go("cd".repeat(32))).toEqual(ask);
      expect(await kept(phone)).toEqual(state);
      expect(writes(server)).toHaveLength(sent);

      // Still the earlier one after an attempt that the person agreed to.
      server.intercept("writeState", lostRequest);
      server.intercept("writeState", lostRequest);
      expect(await go(ask.entryHash)).toMatchObject({ status: "unconfirmed" });
      expect(await go()).toEqual(ask);

      expect(await go(ask.entryHash)).toMatchObject({ status: "created" });
      expect(acceptRegistryWithPhrase(server.state.entries, phrase)).toMatchObject({ ok: true });
    });

    it("goes out unasked under the phrase that the device still has", async () => {
      for (const recovery of [phrase, null]) {
        const { phone } = await attempt();
        expect(await create(phone, "first", recovery)).toMatchObject({ status: "created" });
      }
    });

    it("asks when nothing says which phrase it was, until the phrase is entered", async () => {
      const unreadable = "not a fingerprint";
      const { phone, ask } = await attempt(unreadable);
      expect(ask.entryHash).toBeDefined();
      expect(await create(phone, "first", null, unreadable)).toEqual(ask);
      expect(await create(phone, "first", null)).toEqual(ask);
      expect(await create(phone, "first", phrase)).toMatchObject({ status: "created" });
    });
  });

  it("builds a new entry when the database lost the waiting one", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    await create(phone);
    const { storage } = phone.context.stores;
    await storage.writePendingRegistryEntry(null, () => true);

    expect(await create(phone, "first", null)).toEqual({ status: "phrase_needed" });
    expect(await create(phone, "first", otherPhrase)).toMatchObject({ status: "created" });
    expect(await readReady(phone)).toMatchObject({ trust: { pending: null } });
  });

  it.each([
    ["backup", null],
    ["list", "cd".repeat(32)],
  ])("sends the waiting entry again when the %s that it expected is gone", async (_, list) => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("writeState", lostRequest);
    server.intercept("writeState", lostRequest);
    await create(phone);
    const { stores, wipeEpoch } = phone.context;
    const state = await kept(phone);
    const { anchor, device, pendingEntry } = state as Extract<typeof state, { anchor: unknown }>;
    const waitingAtRead = anchor.trust.pending!;
    const waiting = resumePendingEntry(null, waitingAtRead, pendingEntry!)!;
    // The person agreed to replace what the server held at that time.
    const earlier = {
      expectedEntry: list,
      expectedGeneration: 7,
      expectedChecksum: "ab".repeat(32),
    };
    expect(
      await savePendingEntry(stores, { device, wipeEpoch }, waiting, earlier, {
        waitingAtRead,
        agreed: earlier,
        phraseFingerprint: waitingAtRead.phraseFingerprint,
      }),
    ).toMatchObject({ status: "saved" });

    // In the cloud, where that can come back, this is not the way to send it.
    const sent = writes(server).length;
    const inCloud = create(phone, "later", phrase, PHRASE_FINGERPRINT, anchor.trust.pending!.hash, false);
    expect(await inCloud).toEqual({ status: "list_shortened" });
    expect(writes(server)).toHaveLength(sent);

    // The repeat names in the request what the record holds for it, not what came before.
    const recorded: unknown[] = [];
    const recordAndLose = async () => {
      const { anchor: now } = (await kept(phone)) as typeof state & { anchor: typeof anchor };
      recorded.push(now.trust.pending);
      return LOST;
    };
    server.intercept("writeState", recordAndLose);
    server.intercept("writeState", recordAndLose);
    expect(await create(phone, "later", null)).toMatchObject({ status: "unconfirmed" });
    const named = { expectedEntry: null, expectedGeneration: 0, expectedChecksum: null };
    expect(recorded).toMatchObject([named, named]);
    expect(writes(server).slice(-2)).toMatchObject([
      { entries: [waiting.entry], expectedEntry: null, replaced: null },
      { entries: [waiting.entry], expectedEntry: null, replaced: null },
    ]);

    expect(await create(phone, "later", null)).toMatchObject({ status: "created" });
    await expectBackup(phone, "later");
    expect(await readReady(phone)).toMatchObject({ trust: { pending: null } });
  });

  it("begins a list when the one that this phone was joining is gone", async () => {
    const { server } = await setUp();
    const tablet = createPhone(server, "tablet");
    server.intercept("writeState", async () => ({ ok: true }));
    await joinWithPhrase(tablet, server);
    expect(await kept(tablet)).toMatchObject({ anchor: { trust: { pending: { seq: 1 } } } });
    server.state = createSyncStateServer().state;

    expect(await create(tablet, "tablet", null)).toEqual({ status: "phrase_needed" });
    // An entry for a list of others is no start-over, so the cloud takes this list too.
    const inCloud = create(tablet, "tablet", phrase, PHRASE_FINGERPRINT, undefined, false);
    expect(await inCloud).toMatchObject({ status: "created" });
    await expectBackup(tablet, "tablet");
    expect(await readReady(tablet)).toMatchObject({ trust: { pending: null } });
  });

  it("does nothing for an account that has its list", async () => {
    const { server, phone } = await setUp();
    expect(await create(phone)).toMatchObject({ status: "exists" });
    expect(await create(phone, "first", null)).toMatchObject({ status: "exists" });
    expect(await create(phone, "first", otherPhrase)).toMatchObject({
      status: "other_phrase_stored",
    });
    expect(writes(server)).toHaveLength(1);
  });

  it("is created also when another run read a longer list before the answer", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("writeState", async (send) => {
      const answer = await send();
      await joinWithPhrase(createPhone(server, "tablet"), server);
      await readReady(phone);
      return answer;
    });
    expect(await create(phone)).toMatchObject({
      status: "created",
      state: { registry: { newest: { body: { seq: 1 } } }, backup: { isDiary: true } },
    });
    expect(server.state.entries).toHaveLength(2);
  });

  it.each([
    ["wiped", { status: "stopped" }],
    ["write_failed", { status: "not_stored", reason: "write_failed" }],
    ["damaged", { status: "no_keys", reason: "damaged" }],
  ])("sends nothing when new keys are not stored: %s", async (status, expected) => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    const { stores } = phone.context;
    const addDeviceKeySeeds = async () =>
      (status === "damaged" ? { status: "kept", found: { status } } : { status }) as Awaited<
        ReturnType<typeof stores.keyStore.addDeviceKeySeeds>
      >;
    const keyStore = { ...stores.keyStore, addDeviceKeySeeds };
    const context = { ...phone.context, stores: { ...stores, keyStore } };
    expect(await create({ context })).toEqual(expected);
    expect(writes(server)).toHaveLength(0);
  });

  it.each(["parseBackupEnvelope", "checkBackupEnvelope", "openBackupEnvelope"] as const)(
    "is not sent when %s refuses what was sealed",
    async (step) => {
      const server = createSyncStateServer();
      const phone = createPhone(server, "phone");
      const refusal = jest
        .spyOn(backupEnvelope, step)
        .mockReturnValue({ ok: false, reason: "malformed" } as never);
      const result = await create(phone);
      refusal.mockRestore();
      expect(result).toEqual({ status: "seal_failed" });
      expect(writes(server)).toHaveLength(0);
      expect(await kept(phone)).toMatchObject({ anchor: { trust: { pending: null } } });
    },
  );

  it("asks a phone without a place in the list for the phrase, and stores nothing", async () => {
    const { server } = await setUp();
    const stranger = createPhone(server, "stranger");
    expect(await create(stranger, "other", otherPhrase)).toEqual({ status: "not_member" });
    expect(await kept(stranger)).toEqual({ status: "absent" });
  });

  it("lets one of two phones win, and stores nothing of the other as trusted", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    const tablet = createPhone(server, "tablet");
    server.intercept("writeState", async (send) => {
      expect(await create(tablet, "tablet", otherPhrase)).toMatchObject({ status: "created" });
      return send();
    });

    expect(await create(phone)).toEqual({ status: "not_member" });
    await expectBackup(tablet, "tablet");
    expect(await kept(phone)).toMatchObject({ anchor: { trust: { trusted: null } } });
  });

  it("recognises a protocol 1 backup and leaves it in place", async () => {
    const server = createSyncStateServer();
    server.state = { ...server.state, blob: earlierBlob };
    const phone = createPhone(server, "phone");

    expect(await create(phone)).toMatchObject({
      status: "occupied",
      state: { isEarlierVersion: true, leftBehind: { generation: earlierBlob.generation } },
    });
    expect(writes(server)).toHaveLength(0);
    expect(server.state.blob).toBe(earlierBlob);
  });

  it("meets a protocol 1 backup that came in between", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("writeState", async (send) => {
      server.state = { ...server.state, blob: earlierBlob };
      return send();
    });
    expect(await create(phone)).toMatchObject({ status: "occupied" });
    expect(server.state.blob).toBe(earlierBlob);
  });

  it.each(["managed_account_step_up", "rate_limited", "registry_entry_unsupported"] as const)(
    "reports %s and can go on later",
    async (errorCode) => {
      const server = createSyncStateServer();
      const phone = createPhone(server, "phone");
      server.intercept("writeState", async () => ({
        ok: false,
        errorCode,
        ...(errorCode === "rate_limited" ? { retryAfterSeconds: 30 } : {}),
      }));

      expect(await create(phone)).toEqual({
        status: "failed",
        errorCode,
        ...(errorCode === "rate_limited" ? { retryAfterSeconds: 30 } : {}),
      });
      expect(writes(server)).toHaveLength(1);
      expect(await create(phone, "first", null)).toMatchObject({ status: "created" });
    },
  );

  it.each([
    ["another entry", { newest: { seq: 0, entryHash: "00".repeat(32) }, generation: 1 }],
    ["another counter", { newest: null, generation: 2 }],
  ])("does not take an answer that names %s", async (_, answer) => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    const forged = async () => {
      const { entries } = writes(server).at(-1)!;
      const newest = answer.newest ?? {
        seq: 0,
        entryHash: registryOf(entries)!.newest.hash,
      };
      return { ok: true, newest, generation: answer.generation };
    };
    server.intercept("writeState", forged);
    server.intercept("writeState", forged);

    expect(await create(phone)).toEqual({
      status: "unconfirmed",
      errorCode: "invalid_response",
    });
    expect(await kept(phone)).toMatchObject({ anchor: { trust: { trusted: null, backup: null } } });
  });

  it("refuses a diary that is too large before anything is stored", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    const result = await createFirstState(phone.context, {
      label: "Phone",
      recovery: phrase,
      phraseFingerprint: PHRASE_FINGERPRINT,
      snapshot: new Uint8Array(4096),
      maxBlobBytes: 4096,
    });
    expect(result).toEqual({ status: "backup_too_large" });
    expect(server.requests).toHaveLength(0);
    expect(await kept(phone)).toEqual({ status: "absent" });
  });

  it("does not use keys that were made for another device id", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    // Another run stores them after this one has found none.
    server.intercept("getBlob", async (send) => {
      const { keyStore } = phone.context.stores;
      await ensureDeviceKeys(keyStore, "ab".repeat(16), readSyncWipeEpoch());
      return send();
    });
    expect(await create(phone)).toEqual({ status: "other_device_keys" });
    expect(writes(server)).toHaveLength(0);
  });
});

describe("the next backup", () => {
  it("follows the one before it", async () => {
    const { server, phone } = await setUp();
    const { trust } = await readReady(phone);
    expect(await save(phone, "second")).toMatchObject({
      status: "saved",
      state: { trust: { backup: { counter: 2 }, upload: null } },
    });

    const state = await expectBackup(phone, "second");
    expect(newestOf(state).envelope.prevHead).toEqual(trust.backup?.head);
    expect(await save(phone, "third")).toMatchObject({ status: "saved" });
    expect(uploads(server).map(({ blob }) => blob.generation)).toEqual([2, 3]);
  });

  it("knows its own backup when only the answer was lost", async () => {
    const { server, phone } = await setUp();
    server.intercept("putBackup", lostAnswer);
    expect(await save(phone, "second")).toMatchObject({ status: "saved" });
    expect(uploads(server)).toHaveLength(1);
    await expectBackup(phone, "second");
  });

  it("sends the same bytes again when the request was lost", async () => {
    const { server, phone } = await setUp();
    server.intercept("putBackup", lostRequest);
    expect(await save(phone, "second")).toMatchObject({ status: "saved" });
    const [lost, repeated] = uploads(server);
    expect(repeated).toEqual(lost);
  });

  it("knows its own backup after a restart that came before the answer", async () => {
    const { server, phone } = await setUp();
    server.intercept("putBackup", lostAnswer);
    server.intercept("getRegistry", (send) => send());
    server.intercept("getRegistry", async () => LOST);
    expect(await save(phone, "second")).toEqual({
      status: "failed",
      errorCode: "network_failed",
    });

    await expectBackup(phone, "second");
    expect(await save(phone, "third")).toMatchObject({ status: "saved" });
  });

  describe("after the local database was lost", () => {
    const loseDatabase = ({ context }: Phone): Phone => ({
      context: {
        ...context,
        stores: { ...context.stores, storage: createVolatileWebAppStorage() },
      },
    });

    it.each<[string, () => Promise<{ server: SyncStateServer; phone: Phone }>, string]>([
      ["everything was confirmed", setUp, "first"],
      [
        "an upload had no answer yet",
        async () => {
          const { server, phone } = await setUp();
          server.intercept("putBackup", lostAnswer);
          server.intercept("getRegistry", (send) => send());
          server.intercept("getRegistry", async () => LOST);
          expect(await save(phone, "second")).toMatchObject({ status: "failed" });
          return { server, phone };
        },
        "second",
      ],
      [
        "the first list had no answer yet",
        async () => {
          const server = createSyncStateServer();
          const phone = createPhone(server, "phone");
          server.intercept("writeState", lostAnswer);
          server.intercept("getRegistry", (send) => send());
          server.intercept("getRegistry", async () => LOST);
          expect(await create(phone)).toMatchObject({ status: "failed" });
          return { server, phone };
        },
        "first",
      ],
    ])("asks before it replaces the backup: %s", async (_name, begin, text) => {
      const { server, phone: before } = await begin();
      const phone = loseDatabase(before);
      const sent = uploads(server).length;

      // Also when a run that only read has brought the list back before.
      await expectBackup(phone, text, false);
      const asked = await save(phone, "empty");
      expect(asked).toMatchObject({ status: "ask_first" });
      expect(uploads(server)).toHaveLength(sent);
      await expectBackup(phone, text, false);

      const { shown } = asked as { shown: ShownBackup };
      server.intercept("putBackup", lostAnswer);
      expect(await save(phone, "empty", shown)).toMatchObject({ status: "saved" });
      expect(await save(phone, "next")).toMatchObject({ status: "saved" });
    });

    it("sends nothing while that cannot be written down", async () => {
      const { server, phone: before } = await setUp();
      const phone = loseDatabase(before);
      const write = jest
        .spyOn(phone.context.stores.keyStore, "updateRegistryTrust")
        .mockResolvedValue({ status: "write_failed" });
      expect(await save(phone, "empty")).toEqual({
        status: "failed",
        errorCode: "local_read_failed",
      });
      write.mockRestore();
      expect(await save(phone, "empty")).toMatchObject({ status: "ask_first" });
      expect(uploads(server)).toHaveLength(0);
    });

    it("asks nothing any more once the backup was restored", async () => {
      const { phone: before } = await setUp();
      const phone = loseDatabase(before);
      const { device, registry, trust } = await readReady(phone);
      const { stores, wipeEpoch } = phone.context;
      await saveVerifiedBackup(stores, { device, wipeEpoch }, registry, trust.backup!, true);
      expect(await save(phone, "second")).toMatchObject({ status: "saved" });
    });
  });

  it("is unconfirmed when nothing arrives", async () => {
    const { server, phone } = await setUp();
    server.intercept("putBackup", lostRequest);
    server.intercept("putBackup", lostRequest);
    expect(await save(phone, "second")).toEqual({
      status: "unconfirmed",
      errorCode: "network_failed",
    });
    await expectBackup(phone, "first");
    expect(await save(phone, "second")).toMatchObject({ status: "saved" });
  });

  it("does not replace what another phone saved, before it was shown", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const asked = await save(tablet, "tablet");
    expect(asked).toMatchObject({ status: "ask_first" });
    const { shown } = asked as { shown: ShownBackup };
    expect(shown.checksum).toBe(server.state.blob?.checksumSHA256);
    expect(uploads(server)).toHaveLength(0);

    // Another backup than the one that was shown.
    expect(await save(phone, "second")).toMatchObject({ status: "saved" });
    expect(await save(tablet, "tablet", shown)).toMatchObject({ status: "ask_first" });
    await expectBackup(phone, "second");
  });

  it("asks again when the list changed after the backup was shown", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const { shown } = (await save(tablet, "tablet")) as { shown: ShownBackup };
    const { registry, trust, device } = await readReady(phone);
    const renamed = built(
      renameDevice({
        registry,
        signer: device,
        deviceID: device.deviceID,
        label: "Renamed",
        epochKey: trust.epochKey!,
      }),
    );
    await writeEntry(server, renamed, device);
    expect(await save(tablet, "tablet", shown)).toMatchObject({
      status: "ask_first",
      shown: { checksum: shown.checksum },
    });
    expect(uploads(server)).toHaveLength(0);
  });

  it("replaces the backup that was shown", async () => {
    const { phone, tablet } = await setUpTwo();
    const { shown } = (await save(tablet, "tablet")) as { shown: ShownBackup };
    expect(await save(tablet, "tablet", shown)).toMatchObject({ status: "saved" });
    expect(await save(tablet, "again")).toMatchObject({ status: "saved" });
    await expectBackup(phone, "again", false);
  });

  it("asks when another phone was faster", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const { shown } = (await save(tablet, "tablet")) as { shown: ShownBackup };
    server.intercept("putBackup", async (send) => {
      expect(await save(phone, "second")).toMatchObject({ status: "saved" });
      return send();
    });
    expect(await save(tablet, "tablet", shown)).toMatchObject({ status: "ask_first" });
    await expectBackup(phone, "second");
  });

  it("holds a restore that finished while the run was starting", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const { shown } = (await save(tablet, "tablet")) as { shown: ShownBackup };
    expect(await save(tablet, "tablet", shown)).toMatchObject({ status: "saved" });

    let local = "phone";
    server.intercept("getRegistry", async (send) => {
      const restored = await readReady(phone);
      const { device, registry, trust } = restored;
      const writer = { device, wipeEpoch: phone.context.wipeEpoch };
      local = "tablet and phone";
      await saveVerifiedBackup(phone.context.stores, writer, registry, trust.backup!, true);
      return send();
    });
    expect(
      await saveNextBackup(phone.context, {
        readSnapshot: async () => diary(local),
        maxBlobBytes: MAX_BLOB_BYTES,
      }),
    ).toMatchObject({ status: "saved" });
    await expectBackup(phone, "tablet and phone");
  });

  it.each([
    ["is too large", async () => new Uint8Array(MAX_BLOB_BYTES), { status: "backup_too_large" }],
    [
      "cannot be read",
      async () => Promise.reject(new Error("locked")),
      { status: "failed", errorCode: "local_read_failed" },
    ],
    [
      "does not fit in memory",
      async () => Promise.reject(new RangeError("allocation failed")),
      { status: "failed", errorCode: "out_of_memory" },
    ],
  ])("sends nothing when the diary %s", async (_, readSnapshot, expected) => {
    const { phone, server } = await setUp();
    const before = await kept(phone);
    expect(
      await saveNextBackup(phone.context, { readSnapshot, maxBlobBytes: MAX_BLOB_BYTES }),
    ).toEqual(expected);
    expect(uploads(server)).toHaveLength(0);
    expect(await kept(phone)).toEqual(before);
  });

  it("is saved also when another run read a newer list during the upload", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const { registry, trust, device } = await readReady(tablet);
    const renamed = built(
      renameDevice({
        registry,
        signer: device,
        deviceID: device.deviceID,
        label: "Renamed",
        epochKey: trust.epochKey!,
      }),
    );
    server.intercept("putBackup", async (send) => {
      const answer = await send();
      await writeEntry(server, renamed, device);
      await readReady(phone);
      return answer;
    });
    expect(await save(phone, "second")).toMatchObject({
      status: "saved",
      state: { registry: { newest: { body: { seq: 2 } } } },
    });
    expect(uploads(server)).toHaveLength(1);
  });

  it("leaves a busy server alone for as long as it asks", async () => {
    const { phone, server } = await setUp();
    const busy = { ok: false, errorCode: "server_busy", retryAfterSeconds: 5 };
    const stopped = { status: "failed", errorCode: "server_busy", retryAfterSeconds: 5 };
    server.intercept("putBackup", async () => busy);
    expect(await save(phone, "second")).toEqual(stopped);
    expect(uploads(server)).toHaveLength(1);

    const empty = createSyncStateServer();
    const other = createPhone(empty, "other");
    empty.intercept("writeState", async () => busy);
    expect(await create(other)).toEqual(stopped);
    expect(writes(empty)).toHaveLength(1);
    expect(await create(other, "first", null)).toMatchObject({ status: "created" });
  });

  it("goes on in a list that another phone has changed", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const { registry, trust, device } = await readReady(tablet);
    const renamed = built(
      renameDevice({
        registry,
        signer: device,
        deviceID: device.deviceID,
        label: "Renamed",
        epochKey: trust.epochKey!,
      }),
    );
    server.intercept("putBackup", async (send) => {
      await writeEntry(server, renamed, device);
      return send();
    });
    expect(await save(phone, "second")).toMatchObject({ status: "saved" });
    expect(await save(phone, "third")).toMatchObject({
      status: "saved",
      state: { trust: { backup: { registrySeq: 2 } } },
    });
  });

  it("uploads nothing from a phone that was removed", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const { registry, trust, device } = await readReady(phone);
    const removal = built(
      removeDevices({
        registry,
        signer: device,
        deviceIDs: [tablet.context.deviceID],
        epochKey: trust.epochKey!,
      }),
    );
    const snapshot = diary("after");
    const blob = sealedBlob({
      registry: removal.registry,
      author: device,
      epochKey: removal.epochKey,
      counter: 2,
      snapshot,
      prevHead: trust.backup!.head,
    });
    await writeEntry(server, removal, device, blob);

    expect(await save(tablet, "tablet")).toMatchObject({ status: "not_listed" });
    // This phone takes the key of the new epoch from its delivery, and then asks.
    expect(await save(phone, "phone")).toMatchObject({
      status: "ask_first",
      state: { epochKey: { epoch: 2 } },
    });
    expect(uploads(server)).toHaveLength(0);
  });

  it("waits for a change of the list that has no answer yet", async () => {
    const { phone, server } = await setUp();
    const { registry, trust, device } = await readReady(phone);
    const renamed = built(
      renameDevice({
        registry,
        signer: device,
        deviceID: device.deviceID,
        label: "Renamed",
        epochKey: trust.epochKey!,
      }),
    );
    await savePendingEntry(
      phone.context.stores,
      { device, wipeEpoch: phone.context.wipeEpoch },
      renamed,
      {
        expectedEntry: registry.newest.hash,
        expectedGeneration: 1,
        expectedChecksum: undefined,
      },
    );
    expect(await save(phone, "second")).toMatchObject({ status: "change_waiting" });
    // The person gives up the one that they were shown, and no other.
    const input = {
      readSnapshot: async () => new Uint8Array(1),
      maxBlobBytes: 1 << 20,
      givesUp: registry.newest.hash,
    };
    expect(await saveNextBackup(phone.context, input)).toMatchObject({ status: "change_waiting" });
    expect(uploads(server)).toHaveLength(0);
    const { hash } = renamed.registry.newest;
    expect(await saveNextBackup(phone.context, { ...input, givesUp: hash })).toMatchObject({
      status: "saved",
    });
  });

  it("saves above the lost one when the server has no backup any more", async () => {
    const { phone, server } = await setUp();
    await save(phone, "second");
    server.state = { ...server.state, blob: null };
    expect(await save(phone, "third")).toMatchObject({
      status: "saved",
      state: { trust: { backup: { counter: 3 } } },
    });
  });

  it("refuses an older backup of a restored server, and replaces it on a yes", async () => {
    const { phone, server } = await setUp();
    const older = server.state.blob;
    await save(phone, "second");
    server.state = { ...server.state, blob: older };

    const before = await kept(phone);
    const asked = await save(phone, "third");
    expect(asked).toMatchObject({
      status: "ask_first",
      state: { backup: { status: "refused", reason: "rollback" } },
    });
    expect(await kept(phone)).toEqual(before);

    const { shown } = asked as { shown: ShownBackup };
    server.intercept("putBackup", lostAnswer);
    expect(await save(phone, "third", shown)).toMatchObject({
      status: "saved",
      state: { trust: { backup: { counter: 3 } } },
    });
    await expectBackup(phone, "third");
  });

  it("lets a restored server's newer history win only on a yes", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const older = server.state.blob;
    await save(phone, "second");
    // The tablet never saw that one, and goes on from the older.
    server.state = { ...server.state, blob: older };
    const { shown } = (await save(tablet, "tablet")) as { shown: ShownBackup };
    expect(await save(tablet, "tablet", shown)).toMatchObject({ status: "saved" });

    const asked = await save(phone, "third");
    expect(asked).toMatchObject({
      status: "ask_first",
      state: { backup: { status: "refused", reason: "diverged" } },
    });
    // It follows the refused one, and is known for the own one all the same.
    server.intercept("putBackup", lostAnswer);
    const replaced = await save(phone, "third", (asked as { shown: ShownBackup }).shown);
    expect(replaced).toMatchObject({ status: "saved", state: { trust: { backup: { counter: 3 } } } });
    await expectBackup(tablet, "third", false);
  });

  it("replaces no other backup that took the same number during the upload", async () => {
    const { phone, tablet, server } = await setUpTwo();
    const older = server.state.blob;
    await save(phone, "second");
    const second = server.state.blob;
    server.state = { ...server.state, blob: older };
    const { shown } = (await save(tablet, "tablet")) as { shown: ShownBackup };
    await save(tablet, "tablet", shown);
    const other = server.state.blob;
    expect(other!.generation).toBe(second!.generation);

    // The restore and the tablet's upload come after the phone has read its own backup.
    server.state = { ...server.state, blob: second };
    const answers: unknown[] = [];
    server.intercept("putBackup", async (send) => {
      server.state = { ...server.state, blob: other };
      answers.push(await send());
      return answers[0];
    });
    expect(await save(phone, "third")).toMatchObject({
      status: "ask_first",
      shown: { checksum: other!.checksumSHA256 },
      state: { backup: { status: "refused", reason: "diverged" } },
    });
    expect(answers).toEqual([{ ok: false, errorCode: "stale_generation" }]);
    expect(server.state.blob).toEqual(other);
  });

  it("replaces no backup that is damaged", async () => {
    const { phone, server } = await setUp();
    const { blob } = server.state;
    server.state = { ...server.state, blob: { ...blob!, ciphertextBase64: "AAAA" } };
    const shown = {
      entryHash: registryOf(server.state.entries)!.newest.hash,
      checksum: blob!.checksumSHA256,
    };
    expect(await save(phone, "second", shown)).toMatchObject({
      status: "backup_refused",
      state: { backup: { status: "refused", reason: "malformed" } },
    });
    expect(uploads(server)).toHaveLength(0);
  });

  it("is the first one of a list that has none", async () => {
    const { server } = await setUp();
    server.state = { ...server.state, blob: null };
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server);
    expect(await save(tablet, "tablet")).toMatchObject({
      status: "saved",
      state: { trust: { backup: { counter: 1 } } },
    });
    expect(uploads(server)).toMatchObject([{ replaced: null }]);
  });

  it("asks a phone that has saved nothing before it goes above a refused backup", async () => {
    const { server } = await setUp();
    const { blob } = server.state;
    server.state = { ...server.state, blob: null };
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server);
    server.state = { ...server.state, blob };
    expect(await save(tablet, "tablet")).toMatchObject({ status: "ask_first" });
    expect(uploads(server)).toHaveLength(0);
  });

  it("ends with the last counter there is", async () => {
    const { phone, server } = await setUp();
    const { registry, device, epochKey, trust } = await readReady(phone);
    const blob = sealedBlob({
      registry,
      author: device,
      epochKey: epochKey!,
      counter: Number.MAX_SAFE_INTEGER,
      snapshot: diary("last"),
      prevHead: trust.backup!.head,
    });
    server.state = { ...server.state, blob };
    const { shown } = (await save(phone, "next")) as { shown: ShownBackup };
    expect(await save(phone, "next", shown)).toMatchObject({ status: "counter_used_up" });
    expect(uploads(server)).toHaveLength(0);
  });

  it("is not sent when what was sealed does not open again", async () => {
    const { phone, server } = await setUp();
    const open = jest
      .spyOn(backupEnvelope, "openBackupEnvelope")
      .mockReturnValue({ ok: false, reason: "wrong_key" } as never);
    const result = await save(phone, "second");
    open.mockRestore();
    expect(result).toEqual({ status: "seal_failed" });
    expect(uploads(server)).toHaveLength(0);
  });

  it("ends at a refusal that a second request would only repeat", async () => {
    const { phone, server } = await setUp();
    server.intercept("putBackup", async () => ({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 30,
    }));
    expect(await save(phone, "second")).toEqual({
      status: "failed",
      errorCode: "rate_limited",
      retryAfterSeconds: 30,
    });
    expect(uploads(server)).toHaveLength(1);
  });

  it.each([
    ["counter", { generation: 9 }],
    ["checksum", { checksumSHA256: "00".repeat(32) }],
  ])("does not take an answer with another %s", async (_, change) => {
    const { phone, server } = await setUp();
    const forged = async () => ({ ok: true, blob: { ...uploads(server).at(-1)!.blob, ...change } });
    server.intercept("putBackup", forged);
    server.intercept("putBackup", forged);
    expect(await save(phone, "second")).toEqual({
      status: "unconfirmed",
      errorCode: "invalid_response",
    });
    expect(await readReady(phone)).toMatchObject({ trust: { backup: { counter: 1 } } });
  });

  it("sends an envelope that names this device and the newest entry", async () => {
    const { phone, tablet, server } = await setUpTwo();
    await save(phone, "second");
    const parsed = backupEnvelope.parseBackupEnvelope(
      Uint8Array.from(Buffer.from(uploads(server)[0]!.blob.ciphertextBase64, "base64")),
    );
    expect(parsed).toMatchObject({ ok: true, envelope: { registrySeq: 1, counter: 2 } });
    await expectBackup(tablet, "second", false);
  });
});

describe("a stop between two writes", () => {
  type Stores = WriteContext["stores"];

  /** The storage stops after `writes` writes, as a killed app does. */
  function stopAfter(phone: Phone, allowed: number): { phone: Phone; count: () => number } {
    let count = 0;
    const { keyStore, storage } = phone.context.stores;
    const guard = <A extends unknown[], R>(write: (...input: A) => Promise<R>) =>
      async (...input: A): Promise<R> => {
        count += 1;
        if (count > allowed) {
          throw new Error("killed");
        }
        return write(...input);
      };
    const stores: Stores = {
      keyStore: {
        readDeviceKeySeeds: keyStore.readDeviceKeySeeds,
        addDeviceKeySeeds: guard(keyStore.addDeviceKeySeeds),
        updateRegistryTrust: guard(keyStore.updateRegistryTrust),
      },
      storage: {
        ...storage,
        writeDeviceRegistryEntries: guard(storage.writeDeviceRegistryEntries.bind(storage)),
        writePendingRegistryEntry: guard(storage.writePendingRegistryEntry.bind(storage)),
      },
    };
    return {
      phone: { ...phone, context: { ...phone.context, stores } },
      count: () => count,
    };
  }

  const attempt = async (run: Promise<unknown>) => {
    try {
      return await run;
    } catch (error) {
      expect((error as Error).message).toBe("killed");
      return null;
    }
  };

  async function countWrites(run: (phone: Phone) => Promise<unknown>, phone: Phone) {
    const counted = stopAfter(phone, Infinity);
    await run(counted.phone);
    return counted.count();
  }

  it("lets the first state be finished from every one of them", async () => {
    const total = await countWrites(create, createPhone(createSyncStateServer(), "phone"));
    expect(total).toBeGreaterThan(4);
    for (let allowed = 0; allowed < total; allowed += 1) {
      const server = createSyncStateServer();
      const phone = createPhone(server, "phone");
      await attempt(create(stopAfter(phone, allowed).phone));

      const again = await create(phone);
      expect(["created", "exists"]).toContain((again as { status: string }).status);
      const state = await expectBackup(phone, "first");
      expect(state.trust.pending).toBeNull();
      expect(server.state.entries).toHaveLength(1);
    }
  });

  it("lets the next backup be finished from every one of them", async () => {
    const total = await countWrites((phone) => save(phone, "second"), (await setUp()).phone);
    expect(total).toBeGreaterThan(1);
    for (let allowed = 0; allowed < total; allowed += 1) {
      const { phone } = await setUp();
      await attempt(save(stopAfter(phone, allowed).phone, "second"));

      expect(await save(phone, "third")).toMatchObject({ status: "saved" });
      await expectBackup(phone, "third");
    }
  });
});

describe("a run that is left", () => {
  it("sends nothing once the account is another", async () => {
    const { server, phone } = await setUp();
    let isCurrent = true;
    const left = { ...phone, context: { ...phone.context, isCurrent: () => isCurrent } };
    server.intercept("getBlob", async (send) => {
      isCurrent = false;
      return send();
    });
    expect(await save(left, "second")).toEqual({ status: "stopped" });
    expect(uploads(server)).toHaveLength(0);
  });

  it("stores nothing of an answer that comes after the account changed", async () => {
    const { server, phone } = await setUp();
    let isCurrent = true;
    const left = { ...phone, context: { ...phone.context, isCurrent: () => isCurrent } };
    server.intercept("putBackup", async (send) => {
      isCurrent = false;
      return send();
    });
    expect(await save(left, "second")).toEqual({ status: "stopped" });
    expect(await kept(phone)).toMatchObject({
      anchor: { trust: { backup: { counter: 1 }, upload: { counter: 2 } } },
    });
  });

  it("stores nothing after a wipe during the request", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    const { keyStore, storage } = phone.context.stores;
    server.intercept("writeState", async (send) => {
      const answer = await send();
      await runSyncWipe(async () => {
        await storage.writePendingRegistryEntry(null, () => true);
      });
      return answer;
    });

    expect(await create(phone)).toEqual({ status: "stopped" });
    expect(await storage.readDeviceRegistryEntries()).toEqual([]);
    expect(await keyStore.readDeviceKeySeeds()).toMatchObject({ trust: { trusted: null } });
  });

  it("does not create keys after a wipe", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    server.intercept("getBlob", async (send) => {
      await runSyncWipe(async () => undefined);
      return send();
    });
    expect(await create(phone)).toEqual({ status: "stopped" });
    expect(await kept(phone)).toEqual({ status: "absent" });
    expect(writes(server)).toHaveLength(0);
  });
});
