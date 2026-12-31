import type { SyncSecretStore } from "../security/sync-secret-store";
import type { WipeMark, WipeMarkStore } from "../security/wipe-mark-store";
import {
  clearWipeScopeSecrets,
  type WipeScopeSecretStores,
} from "../security/wipe-scope-secrets";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { runSyncWipe } from "../sync/sync-wipe-epoch";

export const WIPE_MARK_READ_TIMEOUT_MS = 10_000;

export type MarkedWipeStores = WipeScopeSecretStores & { wipeMarkStore: WipeMarkStore };

/**
 * Runs a wipe the person asked for under a mark written before its first
 * deletion, so that a wipe the system ends half way is finished by
 * `finishInterruptedWipe` at the next start. A wipe that comes to its end
 * takes the mark away even when a part failed: the person is told of that, and
 * a later start must not delete what they entered since.
 *
 * `markCleared` is false when the mark could not be deleted. A mark that cannot
 * be written does not stop the wipe.
 */
export async function runMarkedWipe<T>(
  wipeMarkStore: WipeMarkStore,
  wipe: () => Promise<T>,
): Promise<{ result: T; markCleared: boolean }> {
  return runSyncWipe(async () => {
    await succeeds(() => wipeMarkStore.writeWipeMark("all"));
    const result = await wipe();
    // Should the mark outlive the next line, it no longer asks for the diary.
    await succeeds(() => wipeMarkStore.writeWipeMark("secrets"));
    return { result, markCleared: await succeeds(() => wipeMarkStore.clearWipeMark()) };
  });
}

/**
 * Finishes a wipe that was ended half way. Runs at launch before any screen,
 * and keeps the mark for the next start while something is still left to
 * delete. Never throws.
 */
export async function finishInterruptedWipe(
  storage: LocalAppStorage,
  secretStore: Pick<SyncSecretStore, "clearSyncSecrets">,
  stores: MarkedWipeStores,
): Promise<void> {
  const mark = await readMarkInTime(stores.wipeMarkStore);
  if (mark === null) {
    return;
  }

  await runSyncWipe(async () => {
    const diaryCleared = mark === "secrets" || (await clearDiary(storage));
    if (diaryCleared && mark === "all") {
      await succeeds(() => stores.wipeMarkStore.writeWipeMark("secrets"));
    }
    const secretsCleared = await succeeds(() => clearWipeScopeSecrets(secretStore, stores));
    if (diaryCleared && secretsCleared) {
      await succeeds(() => stores.wipeMarkStore.clearWipeMark());
    }
  });
}

// Every start waits for this read, so one that hangs must not hold the app back.
async function readMarkInTime(wipeMarkStore: WipeMarkStore): Promise<WipeMark | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      wipeMarkStore.readWipeMark(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), WIPE_MARK_READ_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// A reset can fail after it emptied the database. Onboarding starts over then,
// and what is entered from here on is not the diary to be deleted.
async function clearDiary(storage: LocalAppStorage): Promise<boolean> {
  if (await succeeds(() => storage.clearAllLocalData())) {
    return true;
  }
  try {
    return !(await storage.readBootstrapState()).hasCompletedOnboarding;
  } catch {
    return false;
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
