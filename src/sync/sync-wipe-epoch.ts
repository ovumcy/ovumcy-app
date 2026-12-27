import type { SyncSecretStore } from "../security/sync-secret-store";
import type { SyncSecretsRecord } from "./sync-contract";

// Advanced by a destructive local reset (clear local data, account deletion).
// A sync flow captures it before its network call and writes nothing when it
// moved: a response arriving after the wipe must not put the pre-wipe secrets,
// preferences or restored records back.
let wipeEpoch = 0;
let wipesInProgress = 0;

/**
 * Changes whenever a wipe starts or finishes on this device. NaN while a wipe
 * runs, so neither an epoch read mid-wipe nor a check made mid-wipe ever
 * matches: a flow that read the secrets during a wipe could otherwise write
 * them back after the wipe's clear and before its closing advance.
 */
export function readSyncWipeEpoch(): number {
  return wipesInProgress > 0 ? Number.NaN : wipeEpoch;
}

/** Marks every sync flow begun before this call as superseded by a wipe. */
export function advanceSyncWipeEpoch(): void {
  wipeEpoch += 1;
}

/**
 * Runs a destructive local reset as one wipe: the epoch advances before and
 * after it, and reads as NaN in between, also when the reset throws.
 */
export async function runSyncWipe<T>(wipe: () => Promise<T>): Promise<T> {
  wipeEpoch += 1;
  wipesInProgress += 1;
  try {
    return await wipe();
  } finally {
    wipesInProgress -= 1;
    wipeEpoch += 1;
  }
}

// Advanced when a restore starts and ends replacing the local data. A restore
// keeps the session, so it is not a wipe; an upload that overlapped one would
// seal a half-restored database over the backup.
let restoreEpoch = 0;
let restoresInProgress = 0;

/** Changes whenever a restore write starts or finishes; NaN while one runs. */
export function readSyncRestoreEpoch(): number {
  return restoresInProgress > 0 ? Number.NaN : restoreEpoch;
}

/** Runs a restore's replacement of the local data under the restore epoch. */
export async function runSyncRestoreWrite<T>(write: () => Promise<T>): Promise<T> {
  restoreEpoch += 1;
  restoresInProgress += 1;
  try {
    return await write();
  } finally {
    restoresInProgress -= 1;
    restoreEpoch += 1;
  }
}

// Advanced when a write or a clear of the sync secrets starts and when it
// ends, so a read-then-write that must not put an earlier record back can tell
// that nothing changed the record since its read.
let secretsRevision = 0;
let secretsChangesInProgress = 0;
let settledWaiters: (() => void)[] = [];

/** Changes with every write or clear of the secrets; NaN while one runs. */
export function readSyncSecretsRevision(): number {
  return secretsChangesInProgress > 0 ? Number.NaN : secretsRevision;
}

/** Resolves once no write or clear of the secrets is running. */
export function whenSyncSecretsSettled(): Promise<void> {
  return secretsChangesInProgress === 0
    ? Promise.resolve()
    : new Promise((resolve) => {
        settledWaiters.push(resolve);
      });
}

async function changeSyncSecrets(change: () => Promise<void>): Promise<void> {
  secretsRevision += 1;
  secretsChangesInProgress += 1;
  try {
    await change();
  } finally {
    secretsChangesInProgress -= 1;
    secretsRevision += 1;
    if (secretsChangesInProgress === 0) {
      const waiters = settledWaiters;
      settledWaiters = [];
      waiters.forEach((resolve) => resolve());
    }
  }
}

/** Clears the sync secrets under the revision; a wipe has its own epoch. */
export function clearStoredSyncSecrets(
  secretStore: Pick<SyncSecretStore, "clearSyncSecrets">,
): Promise<void> {
  return changeSyncSecrets(() => secretStore.clearSyncSecrets());
}

/**
 * Writes the sync secrets unless a wipe moved the epoch since `epoch` was
 * read, or one is running; false when it did. A wipe whose secret clear
 * finished before this write landed would otherwise leave the written record
 * behind, so a move seen once the write lands clears the sync secrets again.
 * A failing clear still answers false: the wipe reports its own clear failure.
 */
export async function writeSyncSecretsUnlessWiped(
  secretStore: Pick<SyncSecretStore, "writeSyncSecrets" | "clearSyncSecrets">,
  record: SyncSecretsRecord,
  epoch: number,
): Promise<boolean> {
  if (readSyncWipeEpoch() !== epoch) {
    return false;
  }
  await changeSyncSecrets(() => secretStore.writeSyncSecrets(record));
  if (readSyncWipeEpoch() === epoch) {
    return true;
  }
  await clearStoredSyncSecrets(secretStore).catch(() => undefined);
  return false;
}
