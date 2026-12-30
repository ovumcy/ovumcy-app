import { utf8ToBytes } from "@noble/hashes/utils.js";
import { toByteArray } from "base64-js";

import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import { parseBackupEnvelope } from "../security/protocol-v2-backup-envelope";
import { type BuiltEntry, changePhrase } from "../security/protocol-v2-registry-builder";
import type { StoredEpochKey } from "../security/registry-trust-record";
import { readPresentState, type ReadyState } from "../sync/sync-state-read";
import { createFirstState, saveNextBackup } from "../sync/sync-state-write";
import { built, keysNamed, phrase, PHRASE_FINGERPRINT } from "./registry-fixture";
import {
  createPhone,
  createSyncStateServer,
  joinWithPhrase,
  type Phone,
  registryOf,
  sealedBlob,
  type SyncStateServer,
  writeEntry,
} from "./sync-state-server";

/** Two devices of one list, and an epoch that one of them starts without the other. */

const MAX_BLOB_BYTES = 1 << 20;

export const read = async ({ context }: Phone) =>
  (await readPresentState(context)) as ReadyState;
export const save = ({ context }: Phone, text: string) =>
  saveNextBackup(context, {
    readSnapshot: async () => utf8ToBytes(text),
    maxBlobBytes: MAX_BLOB_BYTES,
  });
export const keysOf = async ({ context: { stores, deviceID, wipeEpoch } }: Phone) =>
  (await ensureDeviceKeys(stores.keyStore, deviceID, wipeEpoch)) as unknown as StoredDeviceKeys;

/** A phone, and a tablet of the same list, which then changes the list without it. */
export async function setUpTwoDevices() {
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

/** The phrase that `startEpoch` sets with the backup `text`. */
export const phraseOf = (text: string) => keysNamed(`phrase of ${text}`);

/** The tablet starts a new epoch, with a backup that holds `text`. */
export async function startEpoch(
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
      newPhrase: phraseOf(text),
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
