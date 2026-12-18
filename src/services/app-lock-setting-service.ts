import type { ProfileRecord } from "../models/profile";
import type { LocalAppStorage } from "../storage/local/storage-contract";

// Read-modify-write on the stored profile, so a stale screen copy cannot carry
// other fields back with it. Callers run the device check first.
export async function saveAppLockEnabled(
  storage: LocalAppStorage,
  enabled: boolean,
): Promise<ProfileRecord> {
  const profile = await storage.readProfileRecord();
  const nextProfile: ProfileRecord = { ...profile, appLockEnabled: enabled };
  await storage.writeProfileRecord(nextProfile);
  return nextProfile;
}
