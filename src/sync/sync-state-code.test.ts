import { utf8ToBytes } from "@noble/hashes/utils.js";

import { findDeviceByCode } from "../security/protocol-v2-device-code";
import { renameDevice } from "../security/protocol-v2-registry-builder";
import { built, phrase, PHRASE_FINGERPRINT } from "../test/registry-fixture";
import {
  createPhone,
  createSyncStateServer,
  joinWithPhrase,
  LOST,
  lostRequest,
  type Phone,
  registryOf,
  type SyncStateServer,
  writeEntry,
} from "../test/sync-state-server";
import { loadDeviceRegistry, savePendingEntry } from "./device-registry-state";
import { readOwnDeviceCode } from "./sync-state-code";
import { joinAccount, type JoinContext, openAccount, trustAccount } from "./sync-state-join";
import { createFirstState } from "./sync-state-write";

const MAX_BLOB_BYTES = 1 << 20;

const create = (phone: Phone) =>
  createFirstState(phone.context, {
    label: "Phone",
    recovery: phrase,
    phraseFingerprint: PHRASE_FINGERPRINT,
    snapshot: utf8ToBytes("first"),
    maxBlobBytes: MAX_BLOB_BYTES,
  });

async function setUp() {
  const server = createSyncStateServer();
  const phone = createPhone(server, "phone");
  expect(await create(phone)).toMatchObject({ status: "created" });
  return { server, phone };
}

const codeOf = async ({ context }: Phone) => {
  const shown = await readOwnDeviceCode(context);
  expect(shown).toMatchObject({ status: "shown" });
  return shown as Extract<typeof shown, { status: "shown" }>;
};
const listOf = (server: SyncStateServer) => registryOf(server.state.entries)!;
const found = ({ context }: Phone) => ({ ok: true, deviceID: context.deviceID });

/** Opens the list and sends the entry; keeps the devices of these codes. */
async function joinKeeping({ context }: Phone, keepCodes: string[]) {
  const joining = context as JoinContext;
  const opening = await openAccount(joining, phrase);
  const { account } = opening as Extract<typeof opening, { status: "opened" }>;
  expect(await trustAccount(joining, account)).toMatchObject({ status: "trusted" });
  return joinAccount(joining, {
    account,
    label: "New phone",
    keepCodes,
    readSnapshot: async () => utf8ToBytes("own"),
    maxBlobBytes: MAX_BLOB_BYTES,
  });
}

describe("the code that a device shows", () => {
  it("keeps this device when another one joins", async () => {
    const { server, phone } = await setUp();
    const { code, isCurrentList } = await codeOf(phone);
    expect(isCurrentList).toBe(true);
    const tablet = createPhone(server, "tablet");
    expect(await joinKeeping(tablet, [code])).toMatchObject({ status: "joined", stillListed: [] });
    // The first phone has not read the list since, and its earlier code still fits.
    expect(findDeviceByCode(listOf(server), code)).toEqual(found(phone));
  });

  it("names the list as it is now, not as the device last saw it", async () => {
    const { server, phone } = await setUp();
    const before = listOf(server);
    await joinWithPhrase(createPhone(server, "tablet"), server);
    const { code } = await codeOf(phone);
    expect(findDeviceByCode(before, code)).toEqual({ ok: false, reason: "not_in_list" });
    expect(findDeviceByCode(listOf(server), code)).toEqual(found(phone));
  });

  it.each(["getRegistry", "getBlob"] as const)(
    "names the entry the device has when %s gets no answer",
    async (method) => {
      const { server, phone } = await setUp();
      server.intercept(method, lostRequest);
      const { code, isCurrentList } = await codeOf(phone);
      expect(isCurrentList).toBe(false);
      expect(findDeviceByCode(listOf(server), code)).toEqual(found(phone));
    },
  );

  it("is not shown by a device that was removed, offline neither", async () => {
    const { server, phone } = await setUp();
    expect(await joinKeeping(createPhone(server, "tablet"), [])).toMatchObject({
      status: "joined",
    });
    // Offline it cannot know yet, and the list on the other phone settles it.
    server.intercept("getRegistry", lostRequest);
    const { code } = await codeOf(phone);
    expect(findDeviceByCode(listOf(server), code)).toEqual({ ok: false, reason: "not_in_list" });

    expect(await readOwnDeviceCode(phone.context)).toEqual({ status: "not_listed" });
    server.intercept("getRegistry", lostRequest);
    expect(await readOwnDeviceCode(phone.context)).toEqual({ status: "not_listed" });
  });

  it("waits for a change of its own to settle", async () => {
    const { server, phone } = await setUp();
    const { stores, deviceID, wipeEpoch } = phone.context;
    const own = await loadDeviceRegistry(stores);
    const { device, anchor } = own as Extract<typeof own, { anchor: unknown }>;
    const renamed = built(
      renameDevice({
        registry: listOf(server),
        signer: device,
        deviceID,
        label: "Renamed",
        epochKey: anchor.trust.epochKey!,
      }),
    );
    const expected = {
      expectedEntry: listOf(server).newest.hash,
      expectedGeneration: 1,
      expectedChecksum: undefined,
    };
    const writer = { device, wipeEpoch };
    expect(await savePendingEntry(stores, writer, renamed, expected)).toMatchObject({
      status: "saved",
    });
    expect(await readOwnDeviceCode(phone.context)).toEqual({ status: "change_waiting" });
    server.intercept("getRegistry", lostRequest);
    expect(await readOwnDeviceCode(phone.context)).toEqual({ status: "change_waiting" });

    await writeEntry(server, renamed, device);
    expect(findDeviceByCode(listOf(server), (await codeOf(phone)).code)).toEqual(found(phone));
  });

  it("passes on why there is no list to name", async () => {
    const server = createSyncStateServer();
    const phone = createPhone(server, "phone");
    expect(await readOwnDeviceCode(phone.context)).toMatchObject({ status: "no_list" });
    server.intercept("getRegistry", lostRequest);
    const lost = { status: "failed", errorCode: "network_failed" };
    expect(await readOwnDeviceCode(phone.context)).toEqual(lost);
    // Keys of another identity show nothing, offline neither.
    expect(await create(phone)).toMatchObject({ status: "created" });
    const moved = { ...phone.context, deviceID: "cd".repeat(16) };
    server.intercept("getRegistry", lostRequest);
    expect(await readOwnDeviceCode(moved)).toEqual({ status: "other_device_keys" });
  });

  it("is not shown once the screen was left", async () => {
    const { server, phone } = await setUp();
    let isOpen = true;
    server.intercept("getRegistry", async () => {
      isOpen = false;
      return LOST;
    });
    const context = { ...phone.context, isCurrent: () => isOpen };
    expect(await readOwnDeviceCode(context)).toEqual({ status: "stopped" });
  });
});
