import type { SyncSecretStore } from "../security/sync-secret-store";
import type { SyncSecretsRecord } from "./sync-contract";

// Advanced by a destructive local reset (clear local data, account deletion).
// A sync flow captures it before its network call and writes nothing when it
// moved: a response arriving after the wipe must not put the pre-wipe secrets,
// preferences or restored records back.
let wipeEpoch = 0;

/** Changes whenever a wipe starts or finishes on this device. */
export function readSyncWipeEpoch(): number {
  return wipeEpoch;
}

/** Marks every sync flow begun before this call as superseded by a wipe. */
export function advanceSyncWipeEpoch(): void {
  wipeEpoch += 1;
}

/**
 * Writes the sync secrets unless a wipe moved the epoch since `epoch` was
 * read; false when it did. A wipe whose secret clear finished before this
 * write landed would otherwise leave the written record behind, so a move seen
 * once the write lands clears the sync secrets again. A failing clear still
 * answers false: the wipe reports its own clear failure.
 */
export async function writeSyncSecretsUnlessWiped(
  secretStore: Pick<SyncSecretStore, "writeSyncSecrets" | "clearSyncSecrets">,
  record: SyncSecretsRecord,
  epoch: number,
): Promise<boolean> {
  if (wipeEpoch !== epoch) {
    return false;
  }
  await secretStore.writeSyncSecrets(record);
  if (wipeEpoch === epoch) {
    return true;
  }
  await secretStore.clearSyncSecrets().catch(() => undefined);
  return false;
}
