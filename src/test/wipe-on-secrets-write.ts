import type { SyncSecretStore } from "../security/sync-secret-store";
import { advanceSyncWipeEpoch } from "../sync/sync-wipe-epoch";

// Lands a local wipe while the sync secrets are written, after the wipe's own
// secret clear: the write still reaches the store and must not outlive it.
export function wipeOnSecretsWrite(secretStore: SyncSecretStore): void {
  const write = secretStore.writeSyncSecrets.bind(secretStore);
  jest.spyOn(secretStore, "writeSyncSecrets").mockImplementation(async (record) => {
    advanceSyncWipeEpoch();
    await write(record);
  });
}
