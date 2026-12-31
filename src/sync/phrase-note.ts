import { type DeviceRegistryStores, writeUnlessStored } from "./device-registry-state";
import { serializedRegistryState } from "./device-registry-clear";
import type { PhraseNote } from "./sync-contract";

/**
 * What the person has been told about the recovery phrase on this device, so that a
 * change of it is told once, also after a restart, and whether sessions of a replaced
 * list are still to be ended. It holds hashes of list entries, and nothing of a phrase.
 *
 * It lies in the local database, because the record beside the keys has no room. The two
 * can be lost apart. Without the note a change by another device is told once more, and
 * one begun here shows only once it is in the list. Without the record this is a new
 * device, which joins with the phrase in force and writes the note anew.
 */

const HASH = /^[0-9a-f]{64}$/;

/** A note that cannot be read counts as lost. */
export async function readPhraseNote({
  storage,
}: Pick<DeviceRegistryStores, "storage">): Promise<PhraseNote> {
  const note = await storage.readPhraseNote().catch(() => null);
  const replacing = hashOrNull(note?.replacing);
  return {
    known: hashOrNull(note?.known),
    attempt: hashOrNull(note?.attempt),
    follows: hashOrNull(note?.follows),
    ...(replacing !== null && { replacing }),
  };
}

/** Resolves to whether the note is stored. */
export function updatePhraseNote(
  stores: Pick<DeviceRegistryStores, "storage">,
  wipeEpoch: number,
  change: (note: PhraseNote) => PhraseNote,
): Promise<boolean> {
  return serializedRegistryState(async () => {
    const next = change(await readPhraseNote(stores));
    const stored = await writeUnlessStored(
      async () => {
        const { known, attempt, follows, replacing } = await readPhraseNote(stores);
        return (
          known === next.known &&
          attempt === next.attempt &&
          follows === next.follows &&
          replacing === next.replacing
        );
      },
      (isCurrent) => stores.storage.writePhraseNote(next, isCurrent),
      wipeEpoch,
    );
    return stored === "stored";
  });
}

function hashOrNull(value: unknown): string | null {
  return typeof value === "string" && HASH.test(value) ? value : null;
}
