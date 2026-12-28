import { bytesToHex, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";

import { renameDevice } from "../security/protocol-v2-registry-builder";
import { sealEpochDeliveries } from "../security/protocol-v2-key-delivery";
import { built, phrase } from "../test/registry-fixture";
import { createPhone, LOST } from "../test/sync-state-server";
import { savePendingEntry } from "./device-registry-state";
import { createSyncAPIClient, type SyncAPIClient } from "./sync-api-client";
import {
  openServerBackup,
  readPresentState,
  type ReadyState,
  type SyncStateContext,
} from "./sync-state-read";
import { createFirstState, saveNextBackup } from "./sync-state-write";

/**
 * Protocol v2 against a running ovumcy-sync-community that knows it, named by
 * OVUMCY_SYNC_LIVE_BASE_URL. Not part of `test:live:sync`: that suite also runs
 * against the oldest supported server, which has no protocol v2.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));

const liveBaseURL = process.env.OVUMCY_SYNC_LIVE_BASE_URL ?? "";
const describeIfLive = liveBaseURL ? describe : describe.skip;
const MAX_BLOB_BYTES = 16 << 20;

jest.setTimeout(60_000);

async function register(client: SyncAPIClient): Promise<string> {
  const result = await client.register({
    login: `v2-${bytesToHex(randomBytes(8))}@example.test`,
    password: "CorrectHorseBattery42!",
  });
  if (!result.ok) {
    throw new Error(result.errorCode);
  }
  return result.auth.sessionToken;
}

describeIfLive("protocol v2 on a real server", () => {
  const client = createSyncAPIClient(liveBaseURL);

  async function setUp(changes: Partial<SyncStateContext["api"]> = {}) {
    const session = await register(client);
    const api = { ...client, ...changes };
    const phone = createPhone({ api }, "phone", { callSync: (call) => call(session) });
    const create = (text = "first") =>
      createFirstState(phone.context, {
        deviceID: phone.deviceID,
        label: "Phone",
        recovery: phrase,
        snapshot: utf8ToBytes(text),
        maxBlobBytes: MAX_BLOB_BYTES,
      });
    const save = (text: string) =>
      saveNextBackup(phone.context, {
        readSnapshot: async () => utf8ToBytes(text),
        maxBlobBytes: MAX_BLOB_BYTES,
      });
    return { session, phone, create, save };
  }

  it("takes the first state, a change of the list and the next backups", async () => {
    const { session, phone, create, save } = await setUp();
    expect(await create()).toMatchObject({ status: "created" });
    expect(await create()).toMatchObject({ status: "exists" });

    const { registry, trust, device, backup } = (await readPresentState(
      phone.context,
    )) as ReadyState;
    const renamed = built(
      renameDevice({
        registry,
        signer: device,
        deviceID: device.deviceID,
        label: "Renamed",
        epochKey: trust.epochKey!,
      }),
    );
    const { stores, wipeEpoch } = phone.context;
    await savePendingEntry(stores, { device, wipeEpoch }, renamed, {
      expectedEntry: registry.newest.hash,
      expectedGeneration: 1,
    });
    expect(
      await client.writeState(session, {
        operation: "append",
        entries: [renamed.entry],
        deliveries: sealEpochDeliveries({
          registry: renamed.registry,
          sender: device,
          epochKey: renamed.epochKey,
        }),
        recoveryPackage: null,
        blob: null,
        expectedEntry: registry.newest.hash,
        replaced: (backup as { stored: { generation: number; checksumSHA256: string } }).stored,
      }),
    ).toMatchObject({ ok: true, generation: 1 });

    expect(await save("second")).toMatchObject({ status: "saved" });
    expect(await save("third")).toMatchObject({ status: "saved" });
    const state = (await readPresentState(phone.context)) as ReadyState;
    expect(state).toMatchObject({
      status: "ready",
      registry: { newest: { body: { seq: 1 } } },
      trust: { pending: null, backup: { counter: 3 } },
      backup: { status: "newest", isDiary: true },
    });
    expect(openServerBackup(state)).toEqual(utf8ToBytes("third"));
  });

  it("finds its writes after lost answers", async () => {
    let lose = true;
    const loseFirst = async <R>(send: Promise<R>) => {
      const answer = await send;
      const isLost = lose;
      lose = false;
      return isLost ? (LOST as { ok: false; errorCode: "network_failed" }) : answer;
    };
    const writeState = jest.fn((...input: Parameters<SyncAPIClient["writeState"]>) =>
      loseFirst(client.writeState(...input)),
    );
    const putBackup = jest.fn((...input: Parameters<SyncAPIClient["putBackup"]>) =>
      loseFirst(client.putBackup(...input)),
    );
    const { create, save } = await setUp({ writeState, putBackup });

    expect(await create()).toMatchObject({ status: "created" });
    lose = true;
    expect(await save("second")).toMatchObject({ status: "saved" });
    expect(writeState).toHaveBeenCalledTimes(1);
    expect(putBackup).toHaveBeenCalledTimes(1);
  });

  it("answers a repeated first state as a conflict that the own list explains", async () => {
    const twice = async (...input: Parameters<SyncAPIClient["writeState"]>) => {
      await client.writeState(...input);
      return client.writeState(...input);
    };
    const { create } = await setUp({ writeState: twice });
    expect(await create()).toMatchObject({ status: "created" });
  });

  it("shows a phone without a place in the list that it is no member", async () => {
    const { session, create } = await setUp();
    await create();
    const other = createPhone({ api: client }, "other", { callSync: (call) => call(session) });
    expect(await readPresentState(other.context)).toEqual({ status: "not_member" });
  });

  it("keeps a protocol 1 backup from being replaced", async () => {
    const { session, create } = await setUp();
    const stored = await client.putBlob(session, {
      schemaVersion: 5,
      generation: 1,
      checksumSHA256: "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
      ciphertextBase64: "AQID",
      expectedGeneration: 0,
    });
    expect(stored).toMatchObject({ ok: true });
    expect(await create()).toMatchObject({
      status: "occupied",
      state: { isEarlierVersion: true },
    });
  });
});
