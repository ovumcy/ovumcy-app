import type { SyncSecretStore } from "../security/sync-secret-store";
import type { WipeMarkStore } from "../security/wipe-mark-store";
import {
  clearWipeScopeSecrets,
  type WipeScopeSecretStores,
} from "../security/wipe-scope-secrets";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { runSyncWipe } from "../sync/sync-wipe-epoch";

export const WIPE_MARK_READ_TIMEOUT_MS = 10_000;

export type MarkedWipeStores = WipeScopeSecretStores & { wipeMarkStore: WipeMarkStore };

/**
 * Runs a wipe under a mark written before its first deletion, so that a wipe
 * the system ends half way is run again by `finishInterruptedWipe` at the next
 * start. A wipe that comes to its end takes the mark away even when a part
 * failed: a later start must not delete what was stored since.
 *
 * `markCleared` is false when the mark could not be deleted. A mark that cannot
 * be written does not stop the wipe.
 */
export async function runMarkedWipe<T>(
  wipeMarkStore: WipeMarkStore,
  wipe: () => Promise<T>,
): Promise<{ result: T; markCleared: boolean }> {
  return runSyncWipe(async () => {
    await succeeds(() => wipeMarkStore.markWipe());
    const result = await wipe();
    return { result, markCleared: await succeeds(() => wipeMarkStore.clearWipeMark()) };
  });
}

/**
 * Finishes a wipe that was ended half way. Runs at launch before any screen.
 * One that is ended too is run again at the next start; one that comes to its
 * end is not, whatever it could not delete. Never throws.
 */
export async function finishInterruptedWipe(
  storage: LocalAppStorage,
  secretStore: Pick<SyncSecretStore, "clearSyncSecrets">,
  stores: MarkedWipeStores,
): Promise<void> {
  if (!(await isWipeMarkedInTime(stores.wipeMarkStore))) {
    return;
  }
  await runMarkedWipe(stores.wipeMarkStore, async () => {
    await succeeds(() => storage.clearAllLocalData());
    await succeeds(() => clearWipeScopeSecrets(secretStore, stores));
  });
}

// Every start waits for this read, so one that hangs must not hold the app back.
async function isWipeMarkedInTime(wipeMarkStore: WipeMarkStore): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      wipeMarkStore.isWipeMarked(),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), WIPE_MARK_READ_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function succeeds(step: () => Promise<void>): Promise<boolean> {
  try {
    await step();
    return true;
  } catch {
    return false;
  }
}
