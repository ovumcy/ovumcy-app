import { utf8ToBytes } from "@noble/hashes/utils.js";

import * as backupEnvelope from "../security/protocol-v2-backup-envelope";
import { MAX_REGISTRY_ENTRIES } from "../security/protocol-v2-registry";
import { type BuiltEntry, renameDevice } from "../security/protocol-v2-registry-builder";
import { built, otherPhrase, phrase } from "../test/registry-fixture";
import {
  createPhone,
  createSyncStateServer,
  earlierBlob,
  joinWithPhrase,
  type Phone,
  registryOf,
  sealedBlob,
  type SyncStateServer,
  writeEntry,
} from "../test/sync-state-server";
import { loadDeviceRegistry, savePendingEntry } from "./device-registry-state";
import type { SyncStateErrorCode } from "./sync-api-client";
import {
  openServerBackup,
  readPresentState,
  type ReadyState,
  type SyncStateContext,
} from "./sync-state-read";
import { createFirstState, saveNextBackup } from "./sync-state-write";

const diary = (text: string) => utf8ToBytes(text);

async function create(phone: Phone, recovery = phrase) {
  expect(
    await createFirstState(phone.context, {
      deviceID: phone.deviceID,
      label: "Phone",
      recovery,
      snapshot: diary("first"),
      maxBlobBytes: 1 << 20,
    }),
  ).toMatchObject({ status: "created" });
}

async function save(phone: Phone, text: string) {
  expect(
    await saveNextBackup(phone.context, { snapshot: diary(text), maxBlobBytes: 1 << 20 }),
  ).toMatchObject({ status: "saved" });
}

async function setUp(options?: { pageSize: number }) {
  const server = createSyncStateServer(options);
  const phone = createPhone(server, "phone");
  await create(phone);
  return { server, phone };
}

const read = ({ context }: Phone) => readPresentState(context);
const kept = ({ context }: Phone) => loadDeviceRegistry(context.stores);

async function rename(server: SyncStateServer, phone: Phone, label: string): Promise<BuiltEntry> {
  const { registry, device, trust } = (await read(phone)) as ReadyState;
  const entry = built(
    renameDevice({
      registry,
      signer: device,
      deviceID: device.deviceID,
      label,
      epochKey: trust.epochKey!,
    }),
  );
  await writeEntry(server, entry, device);
  return entry;
}

/** Whatever the server shows, nothing the phone keeps moves and nothing blames the phrase. */
async function expectRefused(phone: Phone, expected: object) {
  const before = await kept(phone);
  const state = await read(phone);
  expect(state).toMatchObject(expected);
  expect(JSON.stringify(state)).not.toContain("phrase");
  expect(await kept(phone)).toEqual(before);
}

describe("a server that shows another list", () => {
  it("cannot take entries back", async () => {
    const { server, phone } = await setUp();
    const older = server.state.entries;
    await rename(server, phone, "Renamed");
    await read(phone);
    server.state = { ...server.state, entries: older };
    await expectRefused(phone, { status: "list_shortened" });
  });

  it("cannot hide the list", async () => {
    const { server, phone } = await setUp();
    server.state = { ...server.state, entries: [], blob: null };
    await expectRefused(phone, { status: "list_shortened" });
  });

  it("cannot show another list, even one of the same phrase", async () => {
    const { server, phone } = await setUp();
    const other = await setUp();
    server.state = other.server.state;
    await expectRefused(phone, { status: "list_refused" });
  });

  it("cannot show a list that parted from this one", async () => {
    const { server, phone } = await setUp();
    const before = server.state;
    await rename(server, phone, "One");
    const taken = server.state;
    server.state = before;
    const fork = createPhone(server, "tablet");
    await joinWithPhrase(fork, server);
    const forked = server.state;

    server.state = taken;
    await read(phone);
    server.state = forked;
    await expectRefused(phone, { status: "list_refused" });
  });

  it("cannot change an entry", async () => {
    const { server, phone } = await setUp();
    await rename(server, phone, "Renamed");
    const [first, second] = server.state.entries;
    server.intercept("getRegistry", async () => ({
      ok: true,
      newest: { seq: 1, entryHash: registryOf(server.state.entries)!.newest.hash },
      entries: [first, { ...second, sig: first!.sig }],
    }));
    await expectRefused(phone, { status: "list_refused" });
  });

  it("shows a phone without a place in it that joining takes the phrase", async () => {
    const { server } = await setUp();
    const stranger = createPhone(server, "stranger");
    expect(await read(stranger)).toEqual({ status: "not_member" });
  });

  it("is told from an account that holds nothing", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    expect(await read(phone)).toEqual({
      status: "no_list",
      own: null,
      leftBehind: null,
      isEarlierVersion: false,
    });
    server.state = { ...server.state, blob: earlierBlob };
    expect(await read(phone)).toMatchObject({ status: "no_list", isEarlierVersion: true });
  });
});

describe("a server that shows another backup", () => {
  it("cannot show an older one of the same key", async () => {
    const { server, phone } = await setUp();
    const { blob: older } = server.state;
    await save(phone, "second");
    server.state = { ...server.state, blob: older };
    await expectRefused(phone, {
      status: "ready",
      backup: { status: "refused", reason: "rollback", replaceable: { counter: 1 } },
    });
  });

  it.each([
    ["cut", (text: string) => text.slice(0, 200), "malformed"],
    ["no base64", () => "%%%%", "malformed"],
    ["empty", () => "", "malformed"],
  ])("does not count what is %s", async (_, change, reason) => {
    const { server, phone } = await setUp();
    const blob = server.state.blob!;
    server.state = {
      ...server.state,
      blob: { ...blob, ciphertextBase64: change(blob.ciphertextBase64) },
    };
    await expectRefused(phone, { backup: { status: "refused", reason, replaceable: null } });
  });

  it("cannot give it another counter", async () => {
    const { server, phone } = await setUp();
    server.state = { ...server.state, blob: { ...server.state.blob!, generation: 9 } };
    await expectRefused(phone, { backup: { status: "refused", reason: "malformed" } });
  });

  it("cannot show one that no listed device signed", async () => {
    const { server, phone } = await setUp();
    const { registry, epochKey, device, trust } = (await read(phone)) as ReadyState;
    const stranger = createPhone(createSyncStateServer(), "stranger");
    await create(stranger);
    const { device: other } = (await read(stranger)) as ReadyState;
    const forge = (author: typeof device) =>
      sealedBlob({
        registry,
        author,
        epochKey: epochKey!,
        counter: 2,
        snapshot: diary("forged"),
        prevHead: trust.backup!.head,
      });

    server.state = { ...server.state, blob: forge(other) };
    await expectRefused(phone, { backup: { reason: "unknown_author", replaceable: null } });
    server.state = { ...server.state, blob: forge({ ...other, deviceID: device.deviceID }) };
    await expectRefused(phone, { backup: { reason: "bad_signature", replaceable: null } });
  });

  it("cannot pass off a protocol 1 backup for one of the list", async () => {
    const { server, phone } = await setUp();
    server.state = { ...server.state, blob: earlierBlob };
    await expectRefused(phone, { backup: { status: "earlier_version" } });
  });

  it("does not make a signed backup that will not open the newest one", async () => {
    const { server, phone } = await setUp();
    const { registry, device, trust } = (await read(phone)) as ReadyState;
    server.state = {
      ...server.state,
      blob: sealedBlob({
        registry,
        author: device,
        epochKey: { epoch: 1, key: new Uint8Array(32).fill(7) },
        counter: 2,
        snapshot: diary("other key"),
        prevHead: trust.backup!.head,
      }),
    };
    await expectRefused(phone, {
      backup: { status: "refused", reason: "not_opened", replaceable: null },
    });
  });
});

describe("a change between the list and the backup", () => {
  async function setUpTwo() {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server);
    const { shown } = (await saveNextBackup(tablet.context, {
      snapshot: diary("tablet"),
      maxBlobBytes: 1 << 20,
    })) as { shown: { entryHash: string; checksum: string } };
    return { server, phone, tablet, shown };
  }

  it("has the list read once more", async () => {
    const { server, phone, tablet, shown } = await setUpTwo();
    const before = { ...server.state, entries: server.state.entries.slice(0, 1) };
    const after = server.state;
    server.state = before;
    server.intercept("getBlob", async (send) => {
      server.state = after;
      await saveNextBackup(tablet.context, {
        snapshot: diary("tablet"),
        maxBlobBytes: 1 << 20,
        agreed: shown,
      });
      return send();
    });

    const state = (await read(phone)) as ReadyState;
    expect(state).toMatchObject({ status: "ready", backup: { status: "newest", isDiary: false } });
    expect(openServerBackup(state)).toEqual(diary("tablet"));
  });

  it("is a refusal when the list stays behind", async () => {
    const { server, phone, tablet, shown } = await setUpTwo();
    await saveNextBackup(tablet.context, {
      snapshot: diary("tablet"),
      maxBlobBytes: 1 << 20,
      agreed: shown,
    });
    server.state = { ...server.state, entries: server.state.entries.slice(0, 1) };
    const { length } = server.sent("getRegistry");
    await expectRefused(phone, {
      backup: { status: "refused", reason: "registry_behind", replaceable: null },
    });
    expect(server.sent("getRegistry")).toHaveLength(length + 2);
  });
});

describe("an entry that waits for its answer", () => {
  async function setUpWaiting() {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server);
    const { registry, device, trust } = (await read(phone)) as ReadyState;
    const waiting = built(
      renameDevice({
        registry,
        signer: device,
        deviceID: device.deviceID,
        label: "Waiting",
        epochKey: trust.epochKey!,
      }),
    );
    await savePendingEntry(
      phone.context.stores,
      { device, wipeEpoch: phone.context.wipeEpoch },
      waiting,
      { expectedEntry: registry.newest.hash, expectedGeneration: 1 },
    );
    return { server, phone, tablet, waiting, device };
  }

  it("is settled by the list that contains it", async () => {
    const { server, phone, waiting, device } = await setUpWaiting();
    expect(await read(phone)).toMatchObject({ trust: { pending: { hash: waiting.registry.newest.hash } } });
    await writeEntry(server, waiting, device);
    expect(await read(phone)).toMatchObject({ trust: { pending: null } });
  });

  it("stays while only a backup moved that was read after the list", async () => {
    const { server, phone, tablet } = await setUpWaiting();
    server.intercept("getBlob", async (send) => {
      const { shown } = (await saveNextBackup(tablet.context, {
        snapshot: diary("tablet"),
        maxBlobBytes: 1 << 20,
      })) as { shown: { entryHash: string; checksum: string } };
      await saveNextBackup(tablet.context, {
        snapshot: diary("tablet"),
        maxBlobBytes: 1 << 20,
        agreed: shown,
      });
      return send();
    });
    expect(await read(phone)).toMatchObject({ trust: { pending: { expectedGeneration: 1 } } });

    // The next run reads a list after that backup: the request can no longer be taken.
    expect(
      await saveNextBackup(phone.context, { snapshot: diary("phone"), maxBlobBytes: 1 << 20 }),
    ).toMatchObject({ status: "ask_first", state: { trust: { pending: null } } });
  });
});

describe("the pages of the list", () => {
  it("are read to the end", async () => {
    const { server, phone } = await setUp({ pageSize: 2 });
    for (const label of ["One", "Two", "Three", "Four"]) {
      await rename(server, phone, label);
    }
    const { length } = server.requests;
    expect(await read(phone)).toMatchObject({
      status: "ready",
      registry: { newest: { body: { seq: 4 } } },
    });
    const reads = server.requests.slice(length).filter(({ method }) => method === "getRegistry");
    expect(reads.map(({ input }) => input)).toEqual([
      { fromSeq: 0 },
      { fromSeq: 2 },
      { fromSeq: 4 },
    ]);
  });

  it("begin again when the list moved between two of them", async () => {
    const { server, phone } = await setUp({ pageSize: 1 });
    await rename(server, phone, "One");
    server.intercept("getRegistry", (send) => send());
    server.intercept("getRegistry", async (send) => {
      const { registry, device, trust } = moving;
      const next = built(
        renameDevice({
          registry,
          signer: device,
          deviceID: device.deviceID,
          label: "Two",
          epochKey: trust.epochKey!,
        }),
      );
      await writeEntry(server, next, device);
      return send();
    });
    const moving = (await readPresentState({
      ...phone.context,
      api: { ...phone.context.api, getRegistry: async () => wholeList(server) },
    })) as ReadyState;

    expect(await read(phone)).toMatchObject({ registry: { newest: { body: { seq: 2 } } } });
  });

  it("end the read when they bring nothing", async () => {
    const { server, phone } = await setUp();
    const head = { seq: 5, entryHash: "00".repeat(32) };
    server.intercept("getRegistry", async () => ({ ok: true, newest: head, entries: [] }));
    await expectRefused(phone, { status: "failed", errorCode: "invalid_response" });
  });

  it("end the read when they never end", async () => {
    const { server, phone } = await setUp();
    const [entry] = server.state.entries;
    const endless: SyncStateContext["api"]["getRegistry"] = async () => ({
      ok: true,
      newest: { seq: 1_000_000, entryHash: "00".repeat(32) },
      entries: Array.from({ length: 200 }, () => entry),
    });
    const getRegistry = jest.fn(endless);
    const context = { ...phone.context, api: { ...phone.context.api, getRegistry } };
    expect(await readPresentState(context)).toEqual({
      status: "failed",
      errorCode: "invalid_response",
    });
    expect(getRegistry).toHaveBeenCalledTimes(Math.ceil(MAX_REGISTRY_ENTRIES / 200));
  });

  it("give up when the list never holds still", async () => {
    const { phone } = await setUp();
    let reads = 0;
    const getRegistry: SyncStateContext["api"]["getRegistry"] = async () => {
      reads += 1;
      return { ok: true, newest: { seq: 9, entryHash: String(reads) }, entries: [{}] };
    };
    const context = { ...phone.context, api: { ...phone.context.api, getRegistry } };
    expect(await readPresentState(context)).toEqual({
      status: "failed",
      errorCode: "changed_meanwhile",
    });
  });
});

function wholeList(server: SyncStateServer) {
  const { entries } = server.state;
  const { newest } = registryOf(entries)!;
  return {
    ok: true as const,
    newest: { seq: newest.body.seq, entryHash: newest.hash },
    entries,
  };
}

describe("a read that fails", () => {
  it.each<SyncStateErrorCode>(["network_failed", "server_busy", "generic"])(
    "is no empty account: %s",
    async (errorCode) => {
      for (const method of ["getRegistry", "getBlob"] as const) {
        const { server, phone } = await setUp();
        server.intercept(method, async () => ({ ok: false, errorCode }));
        await expectRefused(phone, { status: "failed", errorCode });
      }
    },
  );

  it("passes on how long to wait", async () => {
    const { server, phone } = await setUp();
    server.intercept("getBlob", async () => ({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 12,
    }));
    expect(await read(phone)).toEqual({
      status: "failed",
      errorCode: "rate_limited",
      retryAfterSeconds: 12,
    });
  });

  it("leaves an ended session to the caller's renewal", async () => {
    const { server, phone } = await setUp();
    const tokens: string[] = [];
    let session = "ended";
    const context: SyncStateContext = {
      ...phone.context,
      api: {
        ...server.api,
        getRegistry: async (token, input) => {
          tokens.push(token);
          return token === "ended"
            ? { ok: false, errorCode: "unauthorized" }
            : server.api.getRegistry(token, input);
        },
      },
      callSync: async (call) => {
        const result = await call(session);
        if ((result as { errorCode?: string }).errorCode !== "unauthorized") {
          return result;
        }
        session = "renewed";
        return call(session);
      },
    };
    expect(await readPresentState(context)).toMatchObject({ status: "ready" });
    expect(tokens).toEqual(["ended", "renewed"]);

    const cannotRenew = {
      ...context,
      callSync: async () => ({ ok: false as const, errorCode: "unauthorized" as const }),
    };
    expect(await readPresentState(cannotRenew)).toEqual({
      status: "failed",
      errorCode: "unauthorized",
    });
  });

  it("does not take a full memory for a bad backup", async () => {
    const { server, phone } = await setUp();
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server);
    await read(phone);
    await save(phone, "second");
    const before = await kept(tablet);
    const open = jest.spyOn(backupEnvelope, "openBackupEnvelope").mockImplementation(() => {
      throw new RangeError("Array buffer allocation failed");
    });
    expect(await read(tablet)).toEqual({ status: "failed", errorCode: "out_of_memory" });
    open.mockRestore();
    expect(await kept(tablet)).toEqual(before);
    expect(await read(tablet)).toMatchObject({ backup: { status: "newest" } });
  });

  it("reports a database that cannot be read", async () => {
    const { server, phone } = await setUp();
    const { stores } = phone.context;
    const storage = {
      ...stores.storage,
      readDeviceRegistryEntries: async () => {
        throw new Error("locked");
      },
    };
    const { length } = server.requests;
    expect(
      await readPresentState({ ...phone.context, stores: { ...stores, storage } }),
    ).toEqual({ status: "failed", errorCode: "local_read_failed" });
    expect(server.requests).toHaveLength(length);
  });

  it("reports a list that storage did not keep", async () => {
    const { server, phone } = await setUp();
    await rename(server, phone, "Renamed");
    const { stores } = phone.context;
    const storage = { ...stores.storage, writeDeviceRegistryEntries: async () => false };
    expect(
      await readPresentState({ ...phone.context, stores: { ...stores, storage } }),
    ).toEqual({ status: "not_stored", reason: "chain_not_stored" });
    expect(await read(phone)).toMatchObject({ status: "ready" });
  });
});

it("tells a phone of another phrase nothing about the phrase", async () => {
  const { server } = await setUp();
  const stranger = createPhone(createSyncStateServer(), "stranger");
  await create(stranger, otherPhrase);
  await expectRefused(
    { ...stranger, context: { ...stranger.context, api: server.api } },
    { status: "list_refused" },
  );
});
