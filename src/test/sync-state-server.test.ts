import { utf8ToBytes } from "@noble/hashes/utils.js";

import type { SyncBackupUpload, SyncStateWrite } from "../sync/sync-api-client";
import { readPresentState, type ReadyState } from "../sync/sync-state-read";
import { createFirstState } from "../sync/sync-state-write";
import { deviceNamed, phrase, twoDevices } from "./registry-fixture";
import {
  createPhone,
  createSyncStateServer,
  earlierBlob,
  joinWithPhrase,
  sealedBlob,
} from "./sync-state-server";

/** The refusals of the real server that the tests of the sync state lean on. */

async function setUp() {
  const server = createSyncStateServer();
  const phone = createPhone(server, "phone");
  await createFirstState(phone.context, {
    label: "Phone",
    recovery: phrase,
    snapshot: utf8ToBytes("first"),
    maxBlobBytes: 1 << 20,
  });
  const [write] = server.sent("writeState") as [SyncStateWrite];
  const { registry, device, epochKey, trust } = (await readPresentState(
    phone.context,
  )) as ReadyState;
  const seal = (changes: Partial<Parameters<typeof sealedBlob>[0]> = {}) =>
    sealedBlob({
      registry,
      author: device,
      epochKey: epochKey!,
      counter: 2,
      snapshot: utf8ToBytes("second"),
      prevHead: trust.backup!.head,
      ...changes,
    });
  return { server, write, device, seal };
}

describe("the server of the sync state tests", () => {
  it("takes a backup only for a list, and only of a device in it", async () => {
    const { server, device, seal } = await setUp();
    const put = (blob: SyncBackupUpload) =>
      server.api.putBackup("session", { blob, replaced: server.state.blob });

    const stranger = deviceNamed("stranger");
    const forged = { ...stranger, deviceID: device.deviceID };
    for (const [blob, errorCode] of [
      [seal({ author: stranger }), "blob_registry_mismatch"],
      [seal({ author: forged }), "invalid_blob"],
      [seal({ registry: twoDevices().first.registry }), "blob_registry_mismatch"],
      [{ ...seal(), generation: 3 }, "invalid_blob"],
      [{ ...seal(), schemaVersion: 5 }, "invalid_blob"],
      [earlierBlob, "invalid_blob"],
    ] as const) {
      expect(await put(blob)).toEqual({ ok: false, errorCode });
    }
    expect(
      await server.api.putBackup("session", { blob: seal(), replaced: null }),
    ).toEqual({ ok: false, errorCode: "stale_generation" });
    expect(await put(seal())).toMatchObject({ ok: true, blob: { generation: 2 } });

    const empty = createSyncStateServer();
    expect(
      await empty.api.putBackup("session", { blob: seal(), replaced: null }),
    ).toEqual({ ok: false, errorCode: "invalid_blob" });
  });

  it("judges a state write in the order of the real one", async () => {
    const { write, seal } = await setUp();
    const server = createSyncStateServer();
    const send = (changes: Partial<SyncStateWrite>) =>
      server.api.writeState("session", { ...write, ...changes });
    const refused = (errorCode: string) => ({ ok: false, errorCode });

    expect(await send({ expectedEntry: "ab" })).toEqual(refused("registry_conflict"));
    expect(await send({ replaced: seal() })).toEqual(refused("stale_generation"));
    expect(await send({ entries: [] })).toEqual(refused("invalid_registry_entry"));
    expect(await send({ blob: earlierBlob })).toEqual(refused("invalid_blob"));
    server.state = { ...server.state, blob: earlierBlob };
    expect(await send({})).toEqual(refused("start_over_required"));

    server.state = { ...server.state, blob: null };
    expect(await send({ blob: null, recoveryPackage: null })).toMatchObject({
      ok: true,
      generation: 0,
    });
    expect(server.state).toMatchObject({ blob: null, recoveryPackage: null });
  });

  it("lets a phone join a list without a backup", async () => {
    const { server } = await setUp();
    server.state = { ...server.state, blob: null };
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server);
    expect(await readPresentState(tablet.context)).toMatchObject({
      status: "ready",
      isListed: true,
      trust: { backup: null },
      backup: { status: "none" },
    });
  });
});
