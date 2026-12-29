import type { LocalAppStorage } from "../storage/local/storage-contract";
import type { SyncPreferencesRecord } from "./sync-contract";
import { isSameSyncTarget } from "./sync-session-token";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

/**
 * A restore found no backup. SF-0004: that may be transient, so dropping the
 * unfinished-restore mark alone is not enough, and the rollback floor must stay:
 * a later restore of an older blob still asks against it. The next upload is made
 * to probe the server and ask before replacing any backup it finds instead, while
 * a genuinely empty account uploads as a first backup.
 *
 * One storage operation, so a wipe, a sign-in or a new restore cannot land between
 * the check and the write. Rejects when the record cannot be read or written.
 */
export async function settleRestoreWithoutBackup(
  storage: Pick<LocalAppStorage, "updateSyncPreferencesRecord">,
  preferences: SyncPreferencesRecord,
  accountId: string | null,
  wipeEpoch: number,
): Promise<void> {
  await storage.updateSyncPreferencesRecord((latest) =>
    latest.restoreInProgress === true &&
    readSyncWipeEpoch() === wipeEpoch &&
    isSameSyncTarget(latest, preferences) &&
    latest.accountId === accountId
      ? {
          record: latest,
          options: { restoreInProgress: false, probeBeforeUpload: true },
        }
      : null,
  );
}
