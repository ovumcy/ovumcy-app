import { bytesToHex } from "@noble/hashes/utils.js";

import type {
  DeviceKeyStore,
  RegistryTrustUpdateResult,
} from "../security/device-key-store";
import { readDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import {
  continueRegistry,
  isKeyOfEntry,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "../security/protocol-v2-registry";
import type { BuiltEntry } from "../security/protocol-v2-registry-builder";
import {
  type ChainReadOrder,
  containsTrusted,
  isSameWait,
  type RegistryAnchor,
  restoreStoredRegistry,
  settleTrust,
} from "../security/protocol-v2-registry-trust";
import { hashRegistryEntry } from "../security/protocol-v2-signature";
import {
  isSameSignedObject,
  MAX_ENTRY_BODY_BYTES,
  readSignedBody,
  type SignedObject,
} from "../security/protocol-v2-signed-object";
import {
  encodeRegistryTrust,
  type ExpectedServerState,
  hasLostDiary,
  isSameExpected,
  LOST_DIARY_HEAD,
  type PackageTrace,
  type PendingEntry,
  type RegistryTrust,
  type StoredBackupState,
  type StoredEpochKey,
} from "../security/registry-trust-record";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { clearDeviceRegistry, serializedRegistryState } from "./device-registry-clear";
import type { SyncBlobRecord } from "./sync-contract";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

/**
 * The device registry as this device keeps it: the chain and the signed entry it
 * is sending in the local database, and the entry it trusts, with the epoch key,
 * beside its keys in secure storage. The state engine uses it (`sync-state-read.ts`).
 *
 * The two cannot be written together, so the database is always written first. A
 * stop in between leaves a chain that goes on past the trusted entry; the next
 * load verifies its last part again and finishes the step. The other order would
 * leave a trusted entry whose chain this device does not have.
 *
 * A read that fails is no answer. Where secure storage fails the result says so,
 * and where the database fails the call rejects: neither means "nothing there".
 */

export type DeviceRegistryStores = {
  keyStore: Pick<DeviceKeyStore, "readDeviceKeySeeds" | "updateRegistryTrust">;
  storage: Pick<
    LocalAppStorage,
    | "readDeviceRegistryEntries"
    | "readGivenUpBackup"
    | "readPendingRegistryEntry"
    | "readPhraseNote"
    | "writeDeviceRegistryEntries"
    | "writeGivenUpBackup"
    | "writePendingRegistryEntry"
    | "writePhraseNote"
  >;
};

export type DeviceRegistryState =
  | {
      status:
        /** This device trusts no entry and has sent none. */
        | "not_joined"
        /**
         * It trusts or has sent an entry, and has no chain that leads to it. The
         * chain comes from the server, measured against `anchor` as always.
         */
        | "chain_missing"
        | "ready";
      device: StoredDeviceKeys;
      anchor: RegistryAnchor;
      /**
       * The signed entry of `anchor.trust.pending`, for `resumePendingEntry`.
       * Null without one, and when the database lost it: the entry can then not be
       * sent again, and stays pending until the server's list settles it or
       * another entry takes its place.
       */
      pendingEntry: SignedObject | null;
    }
  /** No keys to use, as `readDeviceKeys` reports it. */
  | { status: "absent" | "unreadable" | "damaged" | "unsupported" };

export type DeviceRegistryWriteResult =
  | { status: "saved"; trust: RegistryTrust }
  /**
   * Another flow has moved the trusted entry past what this one holds. Nothing
   * changed: load again.
   */
  | { status: "outdated" }
  /**
   * Another entry of this device waits for its answer. Nothing changed: send
   * that one again, or read the registry, before this one is built anew.
   */
  | { status: "unsettled" }
  /**
   * The start-over would replace another list or another backup than the person
   * agreed to. Nothing changed: show what the server holds now, ask, and pass that
   * state as `agreed`.
   */
  | { status: "ask_first" }
  /** The local database did not keep the chain or the entry. The trust did not move. */
  | { status: "chain_not_stored" }
  | Exclude<RegistryTrustUpdateResult, { status: "updated" | "unchanged" }>;

/** The keys the write is for, and `readSyncWipeEpoch()` from before the first read. */
export type DeviceRegistryWriter = { device: StoredDeviceKeys; wipeEpoch: number };

export function loadDeviceRegistry(
  stores: DeviceRegistryStores,
): Promise<DeviceRegistryState> {
  const { keyStore, storage } = stores;
  return serializedRegistryState(async (): Promise<DeviceRegistryState> => {
    const wipeEpoch = readSyncWipeEpoch();
    const found = await readDeviceKeys(keyStore);
    if (found.status !== "present") {
      return found;
    }
    const { status: _, trust: stored, ...device } = found;
    if (stored.trusted === null && stored.pending === null) {
      const anchor = { trust: stored, registry: null };
      return { status: "not_joined", device, anchor, pendingEntry: null };
    }
    const registry = restoreStoredRegistry(
      await storage.readDeviceRegistryEntries(),
      stored,
    );
    let trust = stored;
    if (registry !== null && registry.newest.hash !== stored.trusted?.hash) {
      // It counts also when the write fails again: measured against the older
      // entry, a list that parted after it would be taken for this one.
      trust = settleTrust(stored, registry);
      await settle(stores, { device, wipeEpoch }, registry);
    }
    const pendingEntry = trust.pending && (await readPending(storage, trust.pending));
    // Stored since the loss, if there was one: a first entry, or that of a start-over.
    const isBeginning =
      pendingEntry !== null && (trust.trusted === null || trust.pending?.seq === 0);
    if (registry === null && !isBeginning) {
      // The diary goes in the same wipe as the chain, and the server brings only the
      // chain back: once that is stored, nothing else tells that the diary was lost.
      const marked = await changeTrust(keyStore, { device, wipeEpoch }, (latest) => ({
        ...latest,
        diaryHead: LOST_DIARY_HEAD,
      }));
      if (marked.status !== "saved") {
        throw new Error("lost_diary_not_marked");
      }
      ({ trust } = marked);
    }
    return {
      status: registry === null ? "chain_missing" : "ready",
      device,
      anchor: { trust, registry },
      pendingEntry,
    };
  });
}

/**
 * Stores a chain that `acceptRegistry` or `acceptRegistryWithPhrase` returned,
 * and settles the pending entry by it. A chain that contains the entry settles it
 * always; without `order` no other one does, so pass it for every chain that was
 * read from a server. The chain has to be judged by a load from before that read.
 * After any result but `saved`, load and read again: the chain can be stored
 * already, and only a load counts its last part.
 */
export function saveDeviceRegistry(
  stores: DeviceRegistryStores,
  writer: DeviceRegistryWriter,
  registry: VerifiedRegistry,
  order: ChainReadOrder | null = null,
): Promise<DeviceRegistryWriteResult> {
  return serializedRegistryState(async (): Promise<DeviceRegistryWriteResult> => {
    const found = await readTrust(stores.keyStore, writer);
    if (found.status !== "present") {
      return found;
    }
    if (!mayFollow(registry, found.trust)) {
      return { status: "outdated" };
    }
    const chain = registry.entries.map(({ signed }) => signed);
    const stored = await writeChain(stores.storage, chain, writer.wipeEpoch);
    return stored === "stored"
      ? settle(stores, writer, registry, order)
      : { status: stored };
  });
}

/**
 * Stores an entry this device built, and what it leads to, before the request
 * that sends it. After a lost answer the device then knows the entry for its own
 * and can send the same one again, with new deliveries and a new backup.
 *
 * There is one pending entry, and a different one is `unsettled` until the server
 * has shown what became of it: it may have taken the first, whose key would be
 * gone. Two cases are let through, because the device could otherwise wait for
 * ever:
 * - The server shows another newest entry than the waiting request expects, so
 *   it cannot take that one. This counts only for a list that was read after the
 *   waiting entry was stored. `waitingAtRead` proves it: `anchor.trust.pending`
 *   of a load from before that read. The new entry starts a list, or follows one
 *   that `saveDeviceRegistry` stored.
 * - The database has lost the waiting entry, which can then not be sent again.
 *   Read the registry before this too.
 *
 * A stop between the two writes leaves the waiting record, with its key, beside
 * the new entry. The waiting one then reads as lost: it is still settled by a
 * list that contains it, and the new change can be stored again or built anew.
 *
 * A start-over replaces only what the person agreed to lose: `agreed` is the
 * server's state as it was shown to them. Without it only a first list where
 * nothing is stored is taken, or the request that waits already, for the same
 * newest entry and the same backup. Any other backup is `ask_first`, also one with
 * the same or a lower generation. Another entry needs a new answer only when it
 * puts the own diary in the place of a backup that cannot be used.
 *
 * `phraseFingerprint` goes with a first list: see `PendingEntry`.
 */
export function savePendingEntry(
  { keyStore, storage }: DeviceRegistryStores,
  writer: DeviceRegistryWriter,
  built: BuiltEntry,
  expected: ExpectedServerState,
  {
    waitingAtRead = null,
    agreed = null,
    phraseFingerprint = null,
  }: {
    waitingAtRead?: PendingEntry | null;
    agreed?: ExpectedServerState | null;
    phraseFingerprint?: string | null;
  } = {},
): Promise<DeviceRegistryWriteResult> {
  const { entry, registry, epochKey } = built;
  const { body, hash } = registry.newest;
  const follows = (trust: RegistryTrust) =>
    isKeyOfEntry(epochKey, body) && (body.seq === 0 || mayFollow(registry, trust));
  return serializedRegistryState(async (): Promise<DeviceRegistryWriteResult> => {
    const found = await readTrust(keyStore, writer);
    if (found.status !== "present") {
      return found;
    }
    if (!follows(found.trust)) {
      return { status: "outdated" };
    }
    const { trusted, pending: waiting } = found.trust;
    if (
      waiting !== null &&
      !isSameRequest(waiting, registry, expected) &&
      !(
        isFreed(waiting, registry, expected, waitingAtRead) &&
        (body.seq === 0 || trusted !== null)
      ) &&
      // A read that fails rejects, and changes nothing.
      (await readPending(storage, waiting)) !== null
    ) {
      return { status: "unsettled" };
    }
    const answered = waiting?.hash === hash ? waiting : NOTHING_STORED;
    if (
      body.seq === 0 &&
      !isSameExpected(answered, expected) &&
      !(agreed && isSameExpected(agreed, expected))
    ) {
      return { status: "ask_first" };
    }
    const pending = { ...recordOf(built, expected, waiting), phraseFingerprint };
    const stored = await writePending(storage, entry, writer.wipeEpoch);
    return stored === "stored"
      ? changeTrust(keyStore, writer, (trust) =>
          follows(trust) ? { ...trust, pending } : null,
        )
      : { status: stored };
  });
}

/**
 * Gives up this device's place in its list, to join `registry`, another list of
 * the account, as a new device. Only after the backup of that list was opened with
 * the phrase and the person has confirmed. Afterwards no keys are there: a stop
 * before the join leaves a new device, which asks for the phrase again.
 *
 * This is the one case in which a pending entry goes although no list has settled
 * it, so the rules for its place are asked here: `registry` was read after the
 * entry was stored, does not contain it, and ends with another entry than its
 * request expects, unless the database has lost it. `loaded` proves the order:
 * `anchor.trust` of a load from before that read. For the same reason a trusted
 * entry stored since makes the list `outdated`.
 *
 * Rejects when a store cannot be read, or the keys may still be there.
 */
export function leaveDeviceRegistry(
  stores: DeviceRegistryStores & { keyStore: Pick<DeviceKeyStore, "clearDeviceKeys"> },
  writer: DeviceRegistryWriter,
  { entries, newest }: VerifiedRegistry,
  loaded: RegistryTrust,
): Promise<{ status: "left" } | Exclude<DeviceRegistryWriteResult, { status: "saved" }>> {
  const { keyStore, storage } = stores;
  const findRefusal = async () => {
    const found = await readTrust(keyStore, writer);
    if (found.status !== "present") {
      return found;
    }
    if (readSyncWipeEpoch() !== writer.wipeEpoch) {
      return { status: "wiped" } as const;
    }
    const { trusted, pending: waiting } = found.trust;
    if (trusted?.hash !== loaded.trusted?.hash) {
      return { status: "outdated" } as const;
    }
    const isFree =
      waiting === null ||
      (isSameWait(waiting, loaded.pending) &&
        entries[waiting.seq]?.hash !== waiting.hash &&
        (newest.hash !== waiting.expectedEntry ||
          (await readPending(storage, waiting)) === null));
    return isFree ? null : ({ status: "unsettled" } as const);
  };
  return clearDeviceRegistry(keyStore, storage, findRefusal).then(
    (refusal) => refusal ?? { status: "left" },
  );
}

/**
 * The pending entry as it was built, to be sent again after a restart: the
 * deliveries, the recovery package and the backup are made anew for it. For an
 * entry that joins or changes a list `registry` is that list, as accepted and
 * without the entry. Null when the entry does not follow it, or the stored key
 * is not the one it commits to.
 */
export function resumePendingEntry(
  registry: VerifiedRegistry | null,
  { seq, hash, epoch, key }: PendingEntry,
  entry: SignedObject,
): BuiltEntry | null {
  const checked =
    seq === 0 ? verifyRegistryChain([entry]) : registry && continueRegistry(registry, [entry]);
  if (!checked?.ok) {
    return null;
  }
  const { newest } = checked.registry;
  const epochKey = { epoch, key };
  return newest.hash === hash && isKeyOfEntry(epochKey, newest.body)
    ? { ok: true, entry, registry: checked.registry, epochKey }
    : null;
}

/**
 * Stores the current epoch key from the delivery made for this device. A key
 * that the list does not commit to is never stored, nor one for another entry
 * than the trusted one: both are `outdated`.
 *
 * Such a key comes from another device's change, whose recovery package this device
 * cannot check. In the same write it is stored that it owes one of its own.
 */
export function saveEpochKey(
  { keyStore }: Pick<DeviceRegistryStores, "keyStore">,
  writer: DeviceRegistryWriter,
  { newest }: VerifiedRegistry,
  epochKey: StoredEpochKey,
): Promise<DeviceRegistryWriteResult> {
  const packageTrace: PackageTrace = { step: "due", replaced: null };
  return serializedRegistryState(() =>
    changeTrust(keyStore, writer, (trust) =>
      trust.trusted?.hash === newest.hash && isKeyOfEntry(epochKey, newest.body)
        ? { ...trust, epochKey, packageTrace }
        : null,
    ),
  );
}

/** Stores what this device did about the recovery package, for the entry it was read with. */
export function savePackageTrace(
  { keyStore }: Pick<DeviceRegistryStores, "keyStore">,
  writer: DeviceRegistryWriter,
  { newest }: VerifiedRegistry,
  packageTrace: PackageTrace,
): Promise<DeviceRegistryWriteResult> {
  return serializedRegistryState(() =>
    changeTrust(keyStore, writer, (trust) =>
      trust.trusted?.hash === newest.hash ? { ...trust, packageTrace } : null,
    ),
  );
}

/**
 * Stores what is about to be sent from the local diary, before the request. A
 * backup found at the server later is known for this one by its head.
 */
export function saveUpload(
  { keyStore }: Pick<DeviceRegistryStores, "keyStore">,
  writer: DeviceRegistryWriter,
  upload: StoredBackupState,
): Promise<DeviceRegistryWriteResult> {
  return serializedRegistryState(() =>
    changeTrust(keyStore, writer, (trust) => ({
      ...trust,
      upload,
      // Made from the diary that is here now, so it counts again.
      diaryHead: hasLostDiary(trust) ? null : trust.diaryHead,
    })),
  );
}

/**
 * Stores the newest backup of the list `registry` ends: one that opened, or one
 * that the server confirmed. The state never goes back within a list, so an
 * older backup than the stored one, or another one under its counter, is
 * `outdated`. `isDiary` says that the local diary now holds what this backup
 * holds, as after a restore; for the backup this device sent last it is known, unless
 * the database was lost since.
 */
export function saveVerifiedBackup(
  { keyStore }: Pick<DeviceRegistryStores, "keyStore">,
  writer: DeviceRegistryWriter,
  { newest }: VerifiedRegistry,
  backup: StoredBackupState,
  isDiary = false,
): Promise<DeviceRegistryWriteResult> {
  return serializedRegistryState(() =>
    changeTrust(keyStore, writer, (trust) => {
      const { backup: stored, upload } = trust;
      const goesOn =
        stored === null ||
        stored.counter < backup.counter ||
        (stored.counter === backup.counter && isSameHead(stored.head, backup.head));
      if (trust.trusted?.hash !== newest.hash || !goesOn) {
        return null;
      }
      const isUpload = upload !== null && isSameHead(upload.head, backup.head);
      return isDiary || (isUpload && !hasLostDiary(trust))
        ? { ...trust, backup, diaryHead: backup.head, upload: null }
        : { ...trust, backup, upload: isUpload ? null : upload };
    }),
  );
}

/** The person typed the phrase that this entry set, and set it themselves. */
export function saveOwnPhrase(
  { keyStore }: Pick<DeviceRegistryStores, "keyStore">,
  writer: DeviceRegistryWriter,
  ownPhraseEntry: string,
): Promise<DeviceRegistryWriteResult> {
  return serializedRegistryState(() =>
    changeTrust(keyStore, writer, (trust) => ({ ...trust, ownPhraseEntry })),
  );
}

/** How long a backup stays that the own diary has replaced. */
export const GIVEN_UP_BACKUP_DAYS = 14;

/**
 * Keeps a backup that cannot be used, before the own diary takes its place at the
 * server, with the key held now. The place takes one: `other_kept` says that another
 * one is there, which only goes with `dropsKept`.
 */
export function saveGivenUpBackup(
  { keyStore, storage }: DeviceRegistryStores,
  writer: DeviceRegistryWriter,
  blob: SyncBlobRecord,
  now: number,
  dropsKept: boolean,
): Promise<DeviceRegistryWriteResult | { status: "other_kept" }> {
  const until = now + GIVEN_UP_BACKUP_DAYS * 24 * 60 * 60 * 1000;
  const isStored = async () =>
    (await storage.readGivenUpBackup())?.ciphertextBase64 === blob.ciphertextBase64;
  return serializedRegistryState(async () => {
    let kept: SyncBlobRecord | null;
    try {
      kept = await storage.readGivenUpBackup();
    } catch {
      return { status: "chain_not_stored" };
    }
    if (kept?.ciphertextBase64 !== blob.ciphertextBase64) {
      let isOther = false;
      // Its key goes first: after a stop it must not stand beside the new bytes.
      const cleared = await changeTrust(keyStore, writer, (trust) => {
        // The reset after a lost local-data key takes the bytes and leaves the record.
        isOther = kept !== null && trust.givenUp !== null && !dropsKept;
        return isOther ? null : { ...trust, givenUp: null };
      });
      if (cleared.status !== "saved") {
        return isOther ? { status: "other_kept" } : cleared;
      }
    }
    const stored = await writeUnlessStored(
      isStored,
      (isCurrent) => storage.writeGivenUpBackup(blob, isCurrent),
      writer.wipeEpoch,
    );
    return stored === "stored"
      ? changeTrust(keyStore, writer, (trust) => ({
          ...trust,
          // For the same bytes the key held then: the one held now can be of a later epoch.
          givenUp: { epochKey: trust.givenUp?.epochKey ?? trust.epochKey, until },
        }))
      : { status: stored };
  });
}

/** Removes that backup and its key once the time is over. A failure is tried again. */
export function dropGivenUpBackup(
  { keyStore, storage }: DeviceRegistryStores,
  wipeEpoch: number,
  now: number,
): Promise<void> {
  return serializedRegistryState(async () => {
    const found = await keyStore.readDeviceKeySeeds();
    if (found.status !== "present") {
      return;
    }
    const { givenUp } = found.trust;
    // Bytes without a term are of a removal that stopped before it sent anything.
    const isOver = givenUp ? now >= givenUp.until : (await storage.readGivenUpBackup()) !== null;
    if (!isOver) {
      return;
    }
    // The bytes first: the record says that there is something to remove.
    const isCurrent = () => readSyncWipeEpoch() === wipeEpoch;
    if ((await storage.writeGivenUpBackup(null, isCurrent)) && givenUp) {
      await keyStore.updateRegistryTrust(
        found.seeds.deviceID,
        (trust) => ({ ...trust, givenUp: null }),
        wipeEpoch,
      );
    }
  }).catch(() => undefined);
}

export function isSameHead(left: Uint8Array | null, right: Uint8Array): boolean {
  return left !== null && bytesToHex(left) === bytesToHex(right);
}

/** There is nothing to lose, so nothing to ask. */
const NOTHING_STORED: ExpectedServerState = {
  expectedEntry: null,
  expectedGeneration: 0,
  expectedChecksum: null,
};

/** A device that trusts an entry never takes a chain without it. */
function mayFollow(registry: VerifiedRegistry, trust: RegistryTrust): boolean {
  return trust.trusted === null || containsTrusted(registry, trust);
}

/** The waiting entry, for the same newest entry at the server. */
function isSameRequest(
  waiting: PendingEntry,
  { newest }: VerifiedRegistry,
  { expectedEntry }: ExpectedServerState,
): boolean {
  return waiting.hash === newest.hash && waiting.expectedEntry === expectedEntry;
}

/**
 * Whether the server held another newest entry than the waiting request expects,
 * in a list that was read after that request was stored. A list that contains
 * the waiting entry settles it first.
 */
function isFreed(
  waiting: PendingEntry,
  { entries, newest }: VerifiedRegistry,
  { expectedEntry }: ExpectedServerState,
  waitingAtRead: PendingEntry | null,
): boolean {
  const isTaken =
    expectedEntry === waiting.hash ||
    (newest.hash !== waiting.hash && entries[waiting.seq]?.hash === waiting.hash);
  return (
    isSameWait(waiting, waitingAtRead) &&
    expectedEntry !== waiting.expectedEntry &&
    !isTaken
  );
}

function recordOf(
  { registry: { newest }, epochKey }: BuiltEntry,
  expected: ExpectedServerState,
  waiting: PendingEntry | null,
): Omit<PendingEntry, "phraseFingerprint"> {
  const { hash } = newest;
  const highestGeneration = Math.max(
    waiting?.hash === hash ? waiting.highestGeneration : 0,
    expected.expectedGeneration,
  );
  return { seq: newest.body.seq, hash, ...epochKey, ...expected, highestGeneration };
}

async function readTrust(
  keyStore: DeviceRegistryStores["keyStore"],
  { device }: DeviceRegistryWriter,
) {
  const found = await keyStore.readDeviceKeySeeds();
  return found.status === "present" && found.seeds.deviceID !== device.deviceID
    ? ({ status: "other_device" } as const)
    : found;
}

/** The chain is stored already. The signed entry goes last, once nothing names it. */
async function settle(
  { keyStore, storage }: DeviceRegistryStores,
  writer: DeviceRegistryWriter,
  registry: VerifiedRegistry,
  order: ChainReadOrder | null = null,
): Promise<DeviceRegistryWriteResult> {
  let waited = false;
  const result = await changeTrust(keyStore, writer, (trust) => {
    waited = trust.pending !== null;
    return mayFollow(registry, trust) ? settleTrust(trust, registry, order) : null;
  });
  if (waited && result.status === "saved" && result.trust.pending === null) {
    // An entry left behind is replaced by the next one, and read by nothing.
    await storage
      .writePendingRegistryEntry(null, () => readSyncWipeEpoch() === writer.wipeEpoch)
      .catch(() => false);
  }
  return result;
}

type DatabaseWrite = "stored" | "wiped" | "chain_not_stored";

function writeChain(
  storage: DeviceRegistryStores["storage"],
  chain: readonly SignedObject[],
  wipeEpoch: number,
): Promise<DatabaseWrite> {
  return writeUnlessStored(
    async () => isSameChain(await storage.readDeviceRegistryEntries(), chain),
    (isCurrent) => storage.writeDeviceRegistryEntries(chain, isCurrent),
    wipeEpoch,
  );
}

function writePending(
  storage: DeviceRegistryStores["storage"],
  entry: SignedObject,
  wipeEpoch: number,
): Promise<DatabaseWrite> {
  return writeUnlessStored(
    async () => {
      const stored = await storage.readPendingRegistryEntry();
      return stored !== null && isSameSignedObject(stored, entry);
    },
    (isCurrent) => storage.writePendingRegistryEntry(entry, isCurrent),
    wipeEpoch,
  );
}

/** Read back after the write: a request is sent, or a key given up, on its word. */
export async function writeUnlessStored(
  isStored: () => Promise<boolean>,
  write: (isCurrent: () => boolean) => Promise<boolean>,
  wipeEpoch: number,
): Promise<DatabaseWrite> {
  const isCurrent = () => readSyncWipeEpoch() === wipeEpoch;
  try {
    if ((await isStored()) || ((await write(isCurrent)) && (await isStored()))) {
      return "stored";
    }
  } catch {
    // Not stored, as below.
  }
  return isCurrent() ? "chain_not_stored" : "wiped";
}

/** A stop between two writes can leave another entry there than the record names. */
async function readPending(
  storage: DeviceRegistryStores["storage"],
  { hash }: PendingEntry,
): Promise<SignedObject | null> {
  const entry = await storage.readPendingRegistryEntry();
  const body = readSignedBody(entry, MAX_ENTRY_BODY_BYTES);
  return body !== null && bytesToHex(hashRegistryEntry(body)) === hash ? entry : null;
}

function isSameChain(
  left: readonly SignedObject[],
  right: readonly SignedObject[],
): boolean {
  return (
    left.length === right.length &&
    left.every((entry, index) => {
      const other = right[index];
      return other !== undefined && isSameSignedObject(entry, other);
    })
  );
}

/** `change` returns null when the stored trust has moved past the caller's. */
async function changeTrust(
  keyStore: Pick<DeviceKeyStore, "updateRegistryTrust">,
  { device, wipeEpoch }: DeviceRegistryWriter,
  change: (trust: RegistryTrust) => RegistryTrust | null,
): Promise<DeviceRegistryWriteResult> {
  let changed: RegistryTrust | null = null;
  const result = await keyStore.updateRegistryTrust(
    device.deviceID,
    (trust) => {
      changed = change(trust);
      return changed !== null && isSameTrust(changed, trust) ? null : changed;
    },
    wipeEpoch,
  );
  if (result.status !== "updated" && result.status !== "unchanged") {
    return result;
  }
  return changed === null ? { status: "outdated" } : { status: "saved", trust: changed };
}

function isSameTrust(left: RegistryTrust, right: RegistryTrust): boolean {
  return (
    JSON.stringify(encodeRegistryTrust(left)) === JSON.stringify(encodeRegistryTrust(right))
  );
}
