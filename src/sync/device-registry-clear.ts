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
 * Removes this device's keys, what it trusts, its chain, its pending entry, a
 * backup that its diary has replaced and the note about the phrase.
 * Outside a full wipe nothing removes the keys alone. Rejects when the keys may
 * still be there. A chain that could not be removed is left behind without a
 * word: it leads to nothing the device trusts.
 *
 * The server may still take a pending entry, and its key goes here. So the caller
 * says why that does not matter:
 * - `identity_gone`: the sync secrets that name this device go in the same step,
 *   or went before, and the entry is of no use to the next ones.
 * - Otherwise a function that returns what speaks against it, or null. It runs in
 *   the same step, and nothing is removed while it returns anything. To join
 *   another list of the same account call `leaveDeviceRegistry`, which has it.
 */
export function clearDeviceRegistry<Refusal = never>(
  keyStore: Pick<DeviceKeyStore, "clearDeviceKeys">,
  storage: Pick<
    LocalAppStorage,
    | "writeDeviceRegistryEntries"
    | "writeGivenUpBackup"
    | "writePendingRegistryEntry"
    | "writePhraseNote"
  >,
  why: "identity_gone" | (() => Promise<Refusal | null>),
): Promise<Refusal | null> {
  return serializedRegistryState(async () => {
    const refusal = why === "identity_gone" ? null : await why();
    if (refusal !== null) {
      return refusal;
    }
    await keyStore.clearDeviceKeys();
    try {
      await storage.writeDeviceRegistryEntries([], () => true);
      await storage.writePendingRegistryEntry(null, () => true);
    } catch {
      // See above.
    }
    // Its key went with the others.
    await storage.writeGivenUpBackup(null, () => true).catch(() => undefined);
    // Names entries of the list that this device has left.
    await storage.writePhraseNote(null, () => true).catch(() => undefined);
    return null;
  });
}
