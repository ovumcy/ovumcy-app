import { createSyncSecretStore, type SyncSecretStore } from "../security/sync-secret-store";
import type { SyncSecretsRecord } from "../sync/sync-contract";

// A new token stored without its server's address would sign the device out,
// an address left beside no token would outlive its session, and a held token
// whose address is dropped or changed could go to a server that never issued
// it. A token that was already there may lack one, as on a record of an
// earlier build, and gains it once.
function assertTokenWrittenWithAddress(previous: string | null, next: string): void {
  const stored = previous ? (JSON.parse(previous) as SyncSecretsRecord) : null;
  const record = JSON.parse(next) as SyncSecretsRecord;
  const tokenIsNew =
    Boolean(record.authSessionToken) &&
    record.authSessionToken !== stored?.authSessionToken;
  if (
    (tokenIsNew && !record.authSessionBaseURL) ||
    (!record.authSessionToken && record.authSessionBaseURL)
  ) {
    throw new Error("The session token and its address must be written together");
  }
  if (
    record.authSessionToken &&
    !tokenIsNew &&
    stored?.authSessionBaseURL &&
    record.authSessionBaseURL !== stored.authSessionBaseURL
  ) {
    throw new Error("A held session token must keep its address");
  }
}

export function createSyncSecretStoreMock(
  initialRecord: SyncSecretsRecord | null = null,
): SyncSecretStore {
  let rawState = initialRecord ? JSON.stringify(initialRecord) : null;

  return createSyncSecretStore({
    async deleteItem(): Promise<void> {
      rawState = null;
    },

    async getItem(): Promise<string | null> {
      return rawState;
    },

    async setItem(_key: string, value: string): Promise<void> {
      assertTokenWrittenWithAddress(rawState, value);
      rawState = value;
    },
  });
}
