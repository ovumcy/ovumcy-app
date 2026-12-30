import { utf8ToBytes } from "@noble/hashes/utils.js";

import { removeDevices } from "../security/protocol-v2-registry-builder";
import type { SignedObject } from "../security/protocol-v2-signed-object";
import {
  keysOf,
  read,
  save,
  setUpTwoDevices as setUp,
  startEpoch,
} from "../test/epoch-change-fixture";
import { built } from "../test/registry-fixture";
import {
  LOST,
  registryOf,
  sealWrongKey,
  type SyncStateServer,
  writeEntry,
} from "../test/sync-state-server";
import * as registryState from "./device-registry-state";
import { openServerBackup } from "./sync-state-read";
import { refusalOf } from "./sync-state-refusal";

const change = (server: SyncStateServer, make: (one: SignedObject) => SignedObject) => {
  server.state = { ...server.state, deliveries: server.state.deliveries.map(make) };
};
const asked = (server: SyncStateServer) => server.sent("getEpochDelivery").length;

it("takes the newest key after several changes, and asks for it once", async () => {
  const { server, phone, signer, epochKey } = await setUp();
  let key = epochKey;
  for (const text of ["second", "third", "fourth"]) {
    ({ epochKey: key } = await startEpoch(server, signer, key, text));
  }
  const state = await read(phone);
  expect(state).toMatchObject({ epochKey: key, keyRefusal: null, isListed: true });
  expect(openServerBackup(state)).toEqual(utf8ToBytes("fourth"));
  expect(asked(server)).toBe(1);

  // It is stored: the next read asks for nothing, and the diary here asks first.
  await read(phone);
  expect(asked(server)).toBe(1);
  expect(await save(phone, "own")).toMatchObject({ status: "ask_first" });
});

it("names the sender of a wrong key, keeps the earlier one, and uploads nothing", async () => {
  const { server, phone, tablet, signer, epochKey } = await setUp();
  await startEpoch(server, signer, epochKey, "second");
  const { keys } = await keysOf(phone);
  change(server, (one) => sealWrongKey(one, keys, signer));

  const state = await read(phone);
  expect(state).toMatchObject({
    epochKey: null,
    keyRefusal: {
      reason: "wrong_key",
      senderID: tablet.context.deviceID,
      epochSignerID: tablet.context.deviceID,
    },
    trust: { epochKey },
    backup: { status: "key_missing" },
  });
  // The list and the delivery were both read once more before that.
  expect(asked(server)).toBe(2);
  expect(JSON.stringify(state.keyRefusal)).not.toContain("phrase");

  const { length } = server.requests;
  const saved = await save(phone, "own");
  expect(saved).toMatchObject({ status: "key_missing" });
  const sent = server.requests.slice(length).map(({ method }) => method);
  expect(sent).not.toContain("putBackup");
  expect(sent).not.toContain("writeState");
  expect(refusalOf(saved as Parameters<typeof refusalOf>[0]).failure).toEqual({
    ok: false,
    errorCode: "device_key_wrong_named",
    deviceName: "Second",
  });
});

it("names the sender of a delivery that does not open", async () => {
  const { server, phone, signer, epochKey } = await setUp();
  await startEpoch(server, signer, epochKey, "second");
  // Sealed for the tablet, and signed as the delivery of the phone.
  change(server, (one) => sealWrongKey(one, signer.keys, signer));
  const state = await read(phone);
  expect(state).toMatchObject({
    keyRefusal: { reason: "not_opened", senderID: signer.deviceID },
    trust: { epochKey },
  });
  expect(asked(server)).toBe(2);
  expect(refusalOf(state).failure).toMatchObject({
    errorCode: "device_key_wrong_named",
    deviceName: "Second",
  });
});

it("does not blame anyone when the second look finds the right key", async () => {
  const { server, phone, signer, epochKey } = await setUp();
  const { epochKey: next } = await startEpoch(server, signer, epochKey, "second");
  const { keys } = await keysOf(phone);
  server.intercept("getEpochDelivery", async (send) => {
    const { delivery } = (await send()) as { delivery: SignedObject };
    return { ok: true, delivery: sealWrongKey(delivery, keys, signer) };
  });
  expect(await read(phone)).toMatchObject({ epochKey: next, keyRefusal: null });
});

it.each([
  ["missing", () => []],
  [
    "bad_signature",
    (all: SignedObject[]) => all.map((one) => ({ ...one, sig: "00".repeat(64) })),
  ],
] as const)("says that no usable key came: %s", async (reason, make) => {
  const { server, phone, signer, epochKey } = await setUp();
  await startEpoch(server, signer, epochKey, "second");
  server.state = { ...server.state, deliveries: make(server.state.deliveries) };
  const state = await read(phone);
  expect(state).toMatchObject({ epochKey: null, keyRefusal: { reason }, trust: { epochKey } });
  expect(refusalOf(state).failure).toEqual({ ok: false, errorCode: "device_key_missing" });
});

it("takes no key of an epoch that is over", async () => {
  const { server, phone, signer, epochKey } = await setUp();
  const { epochKey: second } = await startEpoch(server, signer, epochKey, "second");
  const { deliveries } = server.state;
  await startEpoch(server, signer, second, "third");
  server.state = { ...server.state, deliveries };
  expect(await read(phone)).toMatchObject({
    epochKey: null,
    keyRefusal: { reason: "superseded" },
    trust: { epochKey },
  });
});

it("says that the connection failed, and takes the key the next time", async () => {
  const { server, phone, signer, epochKey } = await setUp();
  const { epochKey: next } = await startEpoch(server, signer, epochKey, "second");
  server.intercept("getEpochDelivery", async () => LOST);
  expect(await read(phone)).toEqual({ status: "failed", errorCode: "network_failed" });
  expect(await read(phone)).toMatchObject({ epochKey: next });
});

it("reads again when another flow moved the list while the key came", async () => {
  const { server, phone, signer, epochKey } = await setUp();
  const { epochKey: next } = await startEpoch(server, signer, epochKey, "second");
  const outdated = jest
    .spyOn(registryState, "saveEpochKey")
    .mockResolvedValueOnce({ status: "outdated" });
  expect(await read(phone)).toMatchObject({ epochKey: next, keyRefusal: null });
  outdated.mockRestore();
  expect(asked(server)).toBe(2);
});

it("asks for no key once it was removed", async () => {
  const { server, phone, signer, epochKey } = await setUp();
  const removal = built(
    removeDevices({
      registry: registryOf(server.state.entries)!,
      signer,
      deviceIDs: [phone.context.deviceID],
      epochKey,
    }),
  );
  await writeEntry(server, removal, signer);
  const state = await read(phone);
  expect(state).toMatchObject({ isListed: false, epochKey: null, keyRefusal: null });
  expect(asked(server)).toBe(0);
  expect(refusalOf(state).failure).toEqual({ ok: false, errorCode: "device_removed" });
});
