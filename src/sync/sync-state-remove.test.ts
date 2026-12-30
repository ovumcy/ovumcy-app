import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import * as envelope from "../security/protocol-v2-backup-envelope";
import * as builder from "../security/protocol-v2-registry-builder";
import { changePhrase } from "../security/protocol-v2-registry-builder";
import { built, otherPhrase, phrase, PHRASE_FINGERPRINT } from "../test/registry-fixture";
import {
  createPhone,
  createSyncStateServer,
  joinWithPhrase,
  lostRequest,
  registryOf,
  writeEntry,
} from "../test/sync-state-server";
import type { RemovalAnswer } from "./sync-state-removal-question";
import {
  answerForPhrase,
  finishWaitingChange,
  type OpenedRemoval,
  openRemoval,
  sendRemoval,
} from "./sync-state-remove";
import { createFirstState, type ShownBackup } from "./sync-state-write";

/**
 * The run asks before each of these. Here nobody has: the call that sends has to
 * refuse by itself, whatever its caller forgot.
 */

const NO_ANSWER: RemovalAnswer = { stays: {}, phrase: null };

async function setUp() {
  const server = createSyncStateServer();
  const phone = createPhone(server, "phone");
  await createFirstState(phone.context, {
    label: "Phone",
    recovery: phrase,
    phraseFingerprint: PHRASE_FINGERPRINT,
    snapshot: utf8ToBytes("first"),
    maxBlobBytes: 1 << 20,
  });
  const tablet = createPhone(server, "tablet");
  const { epochKey } = await joinWithPhrase(tablet, server);
  const open = async (): Promise<OpenedRemoval> => {
    const result = await openRemoval(phone.context);
    expect(result).toMatchObject({ status: "opened" });
    return (result as Extract<typeof result, { status: "opened" }>).opened;
  };
  const send = async ({
    deviceID = tablet.context.deviceID,
    answer = NO_ANSWER,
    agreed = null as ShownBackup | null,
  } = {}) => {
    const readSnapshot = async () => utf8ToBytes("own");
    const input = { deviceID, answer, agreed, readSnapshot, maxBlobBytes: 1 << 20 };
    return sendRemoval(phone.context, await open(), input);
  };
  const { length } = server.sent("writeState");
  const sent = () => server.sent("writeState").length - length;
  return { server, phone, tablet, epochKey, open, send, sent };
}

it("never removes the device that signs", async () => {
  const { phone, send, sent } = await setUp();
  expect(await send({ deviceID: phone.context.deviceID })).toEqual({ status: "own_device" });
  expect(sent()).toBe(0);
});

it("sends nothing for a device that is not in the list", async () => {
  const { send, sent } = await setUp();
  expect(await send({ deviceID: "ab".repeat(16) })).toEqual({ status: "device_gone" });
  expect(sent()).toBe(0);
});

it("lets a waiting change go first", async () => {
  const { server, send, sent } = await setUp();
  server.intercept("writeState", lostRequest);
  expect(await send()).toMatchObject({ status: "unconfirmed" });
  expect(await send()).toEqual({ status: "change_waiting" });
  expect(sent()).toBe(1);
});

it("judges the answer once more over the list it is sent for", async () => {
  const { server, tablet, epochKey, open, phone, sent } = await setUp();
  const onTablet = await openRemoval(tablet.context);
  const { opened } = onTablet as Extract<typeof onTablet, { status: "opened" }>;
  const { device: signer } = opened.state;
  const registry = registryOf(server.state.entries)!;
  const entry = built(changePhrase({ registry, signer, epochKey, newPhrase: otherPhrase }));
  await writeEntry(server, entry, signer);
  const before = sent();
  const input = {
    deviceID: tablet.context.deviceID,
    answer: NO_ANSWER,
    agreed: null,
    readSnapshot: async () => utf8ToBytes("own"),
    maxBlobBytes: 1 << 20,
  };
  expect(await sendRemoval(phone.context, await open(), input)).toEqual({
    status: "answer_refused",
    problem: "phrase_unanswered",
  });
  expect(sent()).toBe(before);
});

it("gives up a backup only for a yes to that backup over that list", async () => {
  const { server, open, send, sent } = await setUp();
  const { blob } = server.state;
  const bytes = toByteArray(blob!.ciphertextBase64);
  bytes[bytes.length - 1]! ^= 1;
  const damaged = { ...blob!, ciphertextBase64: fromByteArray(bytes) };
  server.state = { ...server.state, blob: damaged };
  const { copy } = await open();
  const { shown } = copy as Extract<typeof copy, { status: "unusable" }>;
  for (const agreed of [
    null,
    { ...shown, checksum: "0".repeat(64) },
    { ...shown, checksum: null },
    { ...shown, entryHash: "0".repeat(64) },
  ]) {
    expect(await send({ agreed })).toEqual({ status: "ask_about_copy" });
  }
  expect(sent()).toBe(0);
  expect(await send({ agreed: shown })).toMatchObject({ status: "changed" });
});

it.each([
  ["no number", { generation: 1.5 }],
  ["no checksum", { checksumSHA256: "none" }],
])("replaces no damaged backup whose server gives %s", async (_name, claim) => {
  const { server, open } = await setUp();
  const damaged = { ...server.state.blob!, ciphertextBase64: "AAAA", ...claim };
  server.state = { ...server.state, blob: damaged };
  expect((await open()).copy).toEqual({ status: "not_replaceable" });
});

it("replaces no backup of a later version of the app", async () => {
  const { server, open } = await setUp();
  const blob = server.state.blob!;
  const bytes = toByteArray(blob.ciphertextBase64);
  // The format of the envelope.
  bytes[0]! += 1;
  const later = {
    ciphertextBase64: fromByteArray(bytes),
    checksumSHA256: bytesToHex(sha256(bytes)),
  };
  server.state = { ...server.state, blob: { ...blob, ...later } };
  expect((await open()).copy).toEqual({ status: "not_replaceable" });
});

it("replaces no damaged backup when this device has verified none before", async () => {
  const { server, phone, open } = await setUp();
  const { stores, deviceID, wipeEpoch } = phone.context;
  await stores.keyStore.updateRegistryTrust(
    deviceID,
    (trust) => ({ ...trust, backup: null, diaryHead: null }),
    wipeEpoch,
  );
  const damaged = { ...server.state.blob!, ciphertextBase64: "AAAA" };
  server.state = { ...server.state, blob: damaged };
  expect((await open()).copy).toEqual({ status: "not_replaceable" });
});

it("sends no change over a backup that nothing may replace", async () => {
  const { server, phone, tablet, open, send, sent } = await setUp();
  server.intercept("writeState", lostRequest);
  await send();
  const { waiting, ...opened } = await open();
  const input = { agreed: null, readSnapshot: async () => utf8ToBytes("own"), maxBlobBytes: 9999 };
  const copy = { status: "not_replaceable" } as const;
  const finish = (one: OpenedRemoval["copy"]) =>
    finishWaitingChange(phone.context, { ...opened, waiting: waiting!, copy: one }, input);
  expect(await finish(copy)).toEqual(copy);
  const shown = { entryHash: "0".repeat(64), checksum: null };
  const diary = { replaced: null, place: null, dropsKept: false };
  expect(await finish({ status: "unusable", isLost: true, shown, diary })).toEqual({
    status: "ask_about_copy",
  });
  const removal = { ...input, deviceID: tablet.context.deviceID, answer: NO_ANSWER };
  expect(
    await sendRemoval(phone.context, { ...opened, waiting: null, copy }, removal),
  ).toEqual(copy);
  expect(sent()).toBe(1);
});

it("says why no entry can be built", async () => {
  const { send, sent } = await setUp();
  jest.spyOn(builder, "removeDevices").mockReturnValueOnce({ ok: false, reason: "chain_full" });
  expect(await send()).toEqual({ status: "not_built", reason: "chain_full" });
  expect(sent()).toBe(0);
});

it("opens nothing on a phone that has not joined", async () => {
  const { server } = await setUp();
  const laptop = createPhone(server, "laptop");
  expect(await openRemoval(laptop.context)).toEqual({ status: "not_member" });
  const answer = { recoveryPhrase: "words", setItMyself: true };
  expect(await answerForPhrase(laptop.context, answer)).toEqual({ status: "not_member" });
});

it.each([
  ["known", true],
  ["first", false],
])("goes on from the %s signed backup that does not open", async (_name, isKnown) => {
  const { server, phone, open } = await setUp();
  const { stores, deviceID, wipeEpoch } = phone.context;
  if (!isKnown) {
    await stores.keyStore.updateRegistryTrust(
      deviceID,
      (trust) => ({ ...trust, backup: null, diaryHead: null }),
      wipeEpoch,
    );
  }
  const refusal = { ok: false, reason: "not_opened" } as const;
  const opening = jest.spyOn(envelope, "openBackupEnvelope").mockReturnValue(refusal as never);
  const { copy } = await open();
  opening.mockRestore();
  expect(copy).toMatchObject({
    status: "unusable",
    diary: { place: { counter: server.state.blob!.generation + 1 } },
  });
});

it("counts on from a damaged backup whose number is above the known one", async () => {
  const { server, open } = await setUp();
  const damaged = { ...server.state.blob!, ciphertextBase64: "AAAA", generation: 9 };
  server.state = { ...server.state, blob: damaged };
  expect((await open()).copy).toMatchObject({ status: "unusable", diary: { place: { counter: 10 } } });
});
