import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import type { SyncSecretStore } from "../security/sync-secret-store";
import { readManagedEstablishCount } from "./managed-session-refresh-service";
import type { SyncSecretsRecord } from "./sync-contract";
import {
  readSyncSecretsRevision,
  readSyncWipeEpoch,
  whenSyncSecretsSettled,
  writeSyncSecretsUnlessWiped,
} from "./sync-wipe-epoch";

/**
 * What a sign-in or a recovery started from. A two-factor sign-in carries it
 * from the password to the code, in memory only.
 */
export type SyncSecretsStart = {
  wipeEpoch: number;
  establishCount: number;
  // A digest, so the holder never keeps the key; null when there was no key.
  keyTag: string | null;
};

/**
 * `wiped`: a local reset ran since the start. `superseded`: the device holds
 * another key now, or another sign-in was stored.
 */
export type SyncSecretsRefusal = "wiped" | "superseded";

const START_KEY_TAG_INFO = "ovumcy-sign-in-start-key-tag|";

function tagKey(masterKeyHex: string): string {
  return bytesToHex(sha256(utf8ToBytes(`${START_KEY_TAG_INFO}${masterKeyHex}`)));
}

function keyTagOf(secrets: SyncSecretsRecord | null): string | null {
  return secrets ? tagKey(secrets.masterKeyHex) : null;
}

/** Whether the device held a key at `start`, and another one than this. */
export function replacesStartKey(start: SyncSecretsStart, masterKeyHex: string): boolean {
  return start.keyTag !== null && start.keyTag !== tagKey(masterKeyHex);
}

export async function readSyncSecretsStart(
  secretStore: Pick<SyncSecretStore, "readSyncSecrets">,
): Promise<{ start: SyncSecretsStart; secrets: SyncSecretsRecord | null }> {
  const wipeEpoch = readSyncWipeEpoch();
  const establishCount = readManagedEstablishCount();
  const secrets = await secretStore.readSyncSecrets();
  return { start: { wipeEpoch, establishCount, keyTag: keyTagOf(secrets) }, secrets };
}

function refusalOf(
  start: SyncSecretsStart,
  current: SyncSecretsRecord | null,
): SyncSecretsRefusal | null {
  if (readSyncWipeEpoch() !== start.wipeEpoch) {
    return "wiped";
  }
  return keyTagOf(current) !== start.keyTag ||
    readManagedEstablishCount() !== start.establishCount
    ? "superseded"
    : null;
}

/** Null while the key and the sign-in of `start` are still the current ones. */
export async function readSyncSecretsRefusal(
  secretStore: Pick<SyncSecretStore, "readSyncSecrets">,
  start: SyncSecretsStart,
): Promise<SyncSecretsRefusal | null> {
  return refusalOf(start, await secretStore.readSyncSecrets());
}

/**
 * Stores what `change` makes of the record held now, unless `start` is no
 * longer current. The key compared is the one the request started with, never
 * one it brings. Another write during the read (a token refresh, a rename)
 * only repeats the read: it keeps the key, so it never refuses. `write` runs in
 * the step that made the check, so an establish it records moves the count
 * before any other writer can pass the same check. A null from `change` writes
 * nothing and refuses as superseded.
 */
export async function changeSyncSecretsSince(
  secretStore: SyncSecretStore,
  start: SyncSecretsStart,
  change: (current: SyncSecretsRecord | null) => SyncSecretsRecord | null,
  write: typeof writeSyncSecretsUnlessWiped = writeSyncSecretsUnlessWiped,
): Promise<SyncSecretsRefusal | null> {
  for (;;) {
    await whenSyncSecretsSettled();
    const revision = readSyncSecretsRevision();
    const current = await secretStore.readSyncSecrets();
    const refusal = refusalOf(start, current);
    if (refusal) {
      return refusal;
    }
    if (revision === readSyncSecretsRevision()) {
      const next = change(current);
      if (!next) {
        return "superseded";
      }
      return (await write(secretStore, next, start.wipeEpoch)) ? null : "wiped";
    }
  }
}
