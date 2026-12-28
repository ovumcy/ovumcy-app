import type { DeviceKeyStore } from "../security/device-key-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";

/**
 * Removes the device registry of this device. Apart from
 * `device-registry-state.ts`, because the sync setup calls it and must not load
 * the v2 cryptography.
 */

// The writes of one change must not interleave with those of another.
let stateQueue: Promise<unknown> = Promise.resolve();

/** Runs one change of the stored registry state at a time. */
export function serializedRegistryState<T>(operation: () => Promise<T>): Promise<T> {
  const run = stateQueue.then(operation, operation);
  stateQueue = run.catch(() => undefined);
  return run;
}

/**
 * Removes this device's keys, what it trusts, its chain and its pending entry.
 * Outside a full wipe nothing removes the keys alone. Rejects when the keys may
 * still be there. A chain that could not be removed is left behind without a
 * word: it leads to nothing the device trusts.
 */
export function clearDeviceRegistry(
  keyStore: Pick<DeviceKeyStore, "clearDeviceKeys">,
  storage: Pick<
    LocalAppStorage,
    "writeDeviceRegistryEntries" | "writePendingRegistryEntry"
  >,
): Promise<void> {
  return serializedRegistryState(async () => {
    await keyStore.clearDeviceKeys();
    try {
      await storage.writeDeviceRegistryEntries([], () => true);
      await storage.writePendingRegistryEntry(null, () => true);
    } catch {
      // See above.
    }
  });
}
