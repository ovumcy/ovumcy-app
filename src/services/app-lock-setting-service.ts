import type { ProfileRecord } from "../models/profile";
import type { LocalAppStorage } from "../storage/local/storage-contract";

// Read-modify-write on the stored profile, so a stale screen copy cannot carry
// other fields back with it. Callers run the device check first.
export async function saveAppLockEnabled(
  storage: LocalAppStorage,
  enabled: boolean,
): Promise<ProfileRecord> {
  return storage.updateProfileRecord((stored) => ({ ...stored, appLockEnabled: enabled }));
}
