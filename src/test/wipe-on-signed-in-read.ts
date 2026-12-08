import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import type { SyncPreferencesRecord } from "../sync/sync-contract";
import { advanceSyncWipeEpoch } from "../sync/sync-wipe-epoch";

// Lands a local wipe on the stored-preferences reads after the sign-in stored
// its secrets: the read the signed-in preferences write awaits.
export function wipeOnSignedInRead(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  stored: SyncPreferencesRecord,
): void {
  const writeSecrets = jest.spyOn(secretStore, "writeSyncSecrets");
  jest.mocked(storage.readSyncPreferencesRecord).mockImplementation(async () => {
    if (writeSecrets.mock.calls.length > 0) {
      advanceSyncWipeEpoch();
    }
    return stored;
  });
}
