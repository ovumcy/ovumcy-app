import type { ListedDevice } from "../security/protocol-v2-device-names";
import { findListedDevice } from "../security/protocol-v2-registry";
import { readPhraseOrigin } from "../security/protocol-v2-registry-origins";
import type { BuiltEntry } from "../security/protocol-v2-registry-builder";
import type { PendingEntry } from "../security/registry-trust-record";
import type { DeviceRegistryStores } from "./device-registry-state";
import { readPhraseNote, updatePhraseNote } from "./phrase-note";
import type { PhraseNote, ToldPhrase } from "./sync-contract";
import type { ReadyState } from "./sync-state-read";
import { nameActor } from "./sync-state-removal-question";

/**
 * What the person has to be told about the recovery phrase
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5): how a change
 * begun here ended, and that another device has changed it. Each stays until
 * `keepPhraseNews` stores that it was told.
 */

export type PhraseNews =
  /**
   * A change begun here can still arrive. The earlier phrase opens the backup until it
   * does, and the one shown for it from then on: both are kept. Finishing the change
   * decides it, and so does an upload that gives it up.
   */
  | ({
      status: "undecided";
      /** The start-over sends a first backup: the one phrase is that confirmed for it. */
      isFirstBackup?: true;
    } & OfStartOver)
  | ({
      /** A change begun here has arrived. */
      status: "new_in_force";
      /**
       * Whether it is the last one. False: the phrase shown for it is in force, and the
       * one shown after it opens nothing.
       */
      isLastShown: boolean;
    } & OfStartOver &
      Told)
  /** The change begun here did not arrive. The earlier phrase stays. */
  | ({ status: "not_changed" } & Told)
  | ({
      status: "changed_elsewhere";
      /** Every device that changed it since the person last knew. Null for one that is gone. */
      changedBy: readonly (ListedDevice | null)[];
      /** A phrase shown on this device for a change of its own opens nothing either. */
      voidsOwnChange: boolean;
    } & Told);

/**
 * The phrase came with a start-over, which brings a list and a backup of its own. One that
 * waits is finished by `restartSignedState` alone.
 */
type OfStartOver = { isStartOver?: true };

const START_OVER = { isStartOver: true } as const;

type Told = {
  /** For `keepPhraseNews`, once the person has seen it. */
  told: ToldPhrase;
  /**
   * A change begun here did not arrive, and only the word of the server says that it no
   * longer will: its place in the list is still free. A server that lies can put it there
   * later, and the phrase shown for it is then the one in force. So the person keeps that
   * one too, as an unused phrase. False once another entry has the place.
   */
  canStillArrive: boolean;
};

/** The list is the one stored here: what the server holds now is not known. */
type ListOrigin = { isStored: boolean };

/** Null when there is nothing to tell. `waiting` is the entry that can still arrive. */
export function findPhraseNews(
  state: Pick<ReadyState, "registry" | "trust" | "device">,
  note: PhraseNote,
  waiting: BuiltEntry | null,
  { isStored }: ListOrigin = { isStored: false },
): PhraseNews | null {
  const { registry, trust, device } = state;
  const { known, attempt, follows } = note;
  const pending = trust.pending?.hash === attempt ? trust.pending : null;
  // A start-over that expects another list cannot take the place of the one at the server.
  const isElsewhere =
    !isStored && pending?.seq === 0 && pending.expectedEntry !== registry.newest.hash;
  if ((pending !== null && !isElsewhere) || (waiting !== null && changesPhrase(waiting))) {
    return pending?.seq === 0 ? undecidedStart(pending) : { status: "undecided" };
  }
  const { setBy, entryHash } = readPhraseOrigin(registry);
  const both = {
    told: { known: entryHash, attempt },
    canStillArrive: isElsewhere || registry.newest.hash === follows,
  };
  // It can arrive after the person was told that it did not: the note has forgotten it then.
  const isOwnLateStart =
    known !== null &&
    known !== entryHash &&
    findListedDevice(registry.entries[0]!.body, device.deviceID) !== undefined;
  if (setBy === null && (entryHash === attempt || isOwnLateStart)) {
    // A start-over from here: this list began with the phrase that was shown for it.
    const isLastShown = attempt === null || attempt === entryHash;
    return { status: "new_in_force", isLastShown, ...START_OVER, ...both };
  }
  if (entryHash === known) {
    return attempt === null ? null : { status: "not_changed", ...both };
  }
  if (setBy === device.deviceID) {
    const isLastShown = attempt === null || attempt === entryHash;
    return { status: "new_in_force", isLastShown, ...both };
  }
  const changedBy: (ListedDevice | null)[] = [];
  for (const { body, hash } of [...registry.entries].reverse()) {
    if (hash === known || (body.cosigner === "recovery" && body.signer === device.deviceID)) {
      break;
    }
    if (body.cosigner === "recovery") {
      changedBy.unshift(nameActor(state, body.signer));
    }
  }
  if (changedBy.length > 0) {
    return { status: "changed_elsewhere", changedBy, voidsOwnChange: attempt !== null, ...both };
  }
  // The phrase that the list began with.
  return attempt === null ? null : { status: "not_changed", ...both };
}

export async function readPhraseNews(
  stores: Pick<DeviceRegistryStores, "storage">,
  state: Pick<ReadyState, "registry" | "trust" | "device">,
  waiting: BuiltEntry | null,
  origin?: ListOrigin,
): Promise<PhraseNews | null> {
  return findPhraseNews(state, await readPhraseNote(stores), waiting, origin);
}

/**
 * For a device that holds no list with itself in it. A start-over begun there can still
 * arrive, and then only the phrase shown for it opens the backup.
 */
export async function readPhraseNewsWithoutList(
  stores: Pick<DeviceRegistryStores, "storage">,
  { pending }: Pick<ReadyState["trust"], "pending">,
): Promise<PhraseNews | null> {
  const { attempt } = await readPhraseNote(stores);
  return pending?.seq === 0 && pending.hash === attempt
    ? undecidedStart(pending)
    : null;
}

/** Only the entry of a first backup carries the fingerprint of its phrase. */
function undecidedStart({ phraseFingerprint }: PendingEntry): PhraseNews {
  return {
    status: "undecided",
    ...START_OVER,
    ...(phraseFingerprint !== null && { isFirstBackup: true }),
  };
}

/** A change that was begun after the person was told is not part of what they know. */
export function keepPhraseNews(
  stores: Pick<DeviceRegistryStores, "storage">,
  wipeEpoch: number,
  told: ToldPhrase,
): Promise<boolean> {
  return updatePhraseNote(stores, wipeEpoch, (note) => ({
    ...note,
    known: told.known,
    ...(note.attempt === told.attempt && { attempt: null, follows: null }),
  }));
}

/** The entry sets another phrase. Only such an entry carries a co-signature. */
export function changesPhrase({ registry }: BuiltEntry): boolean {
  return registry.newest.body.cosigner === "recovery";
}
