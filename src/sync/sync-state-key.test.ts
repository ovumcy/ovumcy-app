import { utf8ToBytes } from "@noble/hashes/utils.js";
import { toByteArray } from "base64-js";

import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import { parseBackupEnvelope } from "../security/protocol-v2-backup-envelope";
import {
  type BuiltEntry,
  changePhrase,
  removeDevices,
} from "../security/protocol-v2-registry-builder";
import type { SignedObject } from "../security/protocol-v2-signed-object";
import type { StoredEpochKey } from "../security/registry-trust-record";
import { built, keysNamed, phrase, PHRASE_FINGERPRINT } from "../test/registry-fixture";
import {
  createPhone,
  createSyncStateServer,
  joinWithPhrase,
  LOST,
  type Phone,
  registryOf,
  sealedBlob,
  sealWrongKey,
  type SyncStateServer,
  writeEntry,
} from "../test/sync-state-server";
import * as registryState from "./device-registry-state";
import { openAccount } from "./sync-state-join";
import { openServerBackup, readPresentState, type ReadyState } from "./sync-state-read";
import { refusalOf } from "./sync-state-refusal";
import { createFirstState, saveNextBackup } from "./sync-state-write";

const MAX_BLOB_BYTES = 1 << 20;

const read = async ({ context }: Phone) => (await readPresentState(context)) as ReadyState;
const save = ({ context }: Phone, text: string) =>
  saveNextBackup(context, {
    readSnapshot: async () => utf8ToBytes(text),
    maxBlobBytes: MAX_BLOB_BYTES,
  });
const keysOf = async ({ context: { stores, deviceID, wipeEpoch } }: Phone) =>
  (await ensureDeviceKeys(stores.keyStore, deviceID, wipeEpoch)) as unknown as StoredDeviceKeys;

/** A phone, and a tablet of the same list, which then changes the list without it. */
async function setUp() {
  const server = createSyncStateServer();
  const phone = createPhone(server, "phone");
  expect(
    await createFirstState(phone.context, {
      label: "Phone",
      recovery: phrase,
      phraseFingerprint: PHRASE_FINGERPRINT,
      snapshot: utf8ToBytes("first"),
      maxBlobBytes: MAX_BLOB_BYTES,
    }),
  ).toMatchObject({ status: "created" });
  const tablet = createPhone(server, "tablet");
  const { epochKey } = await joinWithPhrase(tablet, server);
  expect(await read(phone)).toMatchObject({ epochKey: { epoch: 1 }, keyRefusal: null });
  return { server, phone, tablet, signer: await keysOf(tablet), epochKey };
}

/** The tablet starts a new epoch, with a backup that holds `text`. */
async function startEpoch(
  server: SyncStateServer,
  signer: StoredDeviceKeys,
  epochKey: StoredEpochKey,
  text: string,
): Promise<BuiltEntry> {
  const entry = built(
    changePhrase({
      registry: registryOf(server.state.entries)!,
      signer,
      epochKey,
      newPhrase: keysNamed(`phrase of ${text}`),
    }),
  );
  const { generation, ciphertextBase64 } = server.state.blob!;
  const { envelope } = parseBackupEnvelope(toByteArray(ciphertextBase64)) as {
    envelope: { head: Uint8Array };
  };
  const blob = sealedBlob({
    registry: entry.registry,
    author: signer,
    epochKey: entry.epochKey,
    counter: generation + 1,
    snapshot: utf8ToBytes(text),
    prevHead: envelope.head,
  });
  await writeEntry(server, entry, signer, blob);
  return entry;
}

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

it("leaves the recovery package of another device's change as it is, and sends nothing", async () => {
  const { server, phone, tablet, signer, epochKey } = await setUp();
  const { epochKey: next } = await startEpoch(server, signer, epochKey, "second");
  const newPhrase = keysNamed("phrase of second");
  const wrong = sealWrongKey(server.state.recoveryPackage!, newPhrase, signer);
  server.state = { ...server.state, recoveryPackage: wrong };

  const { length } = server.requests;
  expect(await read(phone)).toMatchObject({ epochKey: next, keyRefusal: null });
  expect(server.state.recoveryPackage).toBe(wrong);
  const sent = new Set(server.requests.slice(length).map(({ method }) => method));
  expect([...sent].sort()).toEqual(["getBlob", "getEpochDelivery", "getRegistry"]);

  // It shows only where the phrase is needed.
  const laptop = createPhone(server, "laptop");
  expect(await openAccount(laptop.context, newPhrase)).toMatchObject({
    status: "key_refused",
    reason: "wrong_key",
    senderID: tablet.context.deviceID,
  });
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
