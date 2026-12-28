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
  containsTrusted,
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
  type PendingEntry,
  type RegistryTrust,
  type StoredEpochKey,
} from "../security/registry-trust-record";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { serializedRegistryState } from "./device-registry-clear";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

/**
 * The device registry as this device keeps it: the chain and the signed entry it
 * is sending in the local database, and the entry it trusts, with the epoch key,
 * beside its keys in secure storage. No screen or service uses it yet.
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
    | "readPendingRegistryEntry"
    | "writeDeviceRegistryEntries"
    | "writePendingRegistryEntry"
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
    return {
      status: registry === null ? "chain_missing" : "ready",
      device,
      anchor: { trust, registry },
      pendingEntry: trust.pending && (await readPending(storage, trust.pending)),
    };
  });
}

/**
 * Stores a chain that `acceptRegistry` or `acceptRegistryWithPhrase` returned,
 * and settles the pending entry by it. `readAfterBackup` as in `settleTrust`.
 * After any result but `saved`, load again before the next list is accepted: the
 * chain can be stored already, and only a load counts its last part.
 */
export function saveDeviceRegistry(
  stores: DeviceRegistryStores,
  writer: DeviceRegistryWriter,
  registry: VerifiedRegistry,
  readAfterBackup = 0,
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
      ? settle(stores, writer, registry, readAfterBackup)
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
 * ever: a start-over that expects another newest entry than the waiting request
 * does, and any entry once the database has lost the waiting one, which can then
 * not be sent again. Read the registry before either.
 */
export function savePendingEntry(
  { keyStore, storage }: DeviceRegistryStores,
  writer: DeviceRegistryWriter,
  { entry, registry, epochKey }: BuiltEntry,
  expected: ExpectedServerState,
): Promise<DeviceRegistryWriteResult> {
  const { body, hash } = registry.newest;
  const built = { seq: body.seq, hash, ...epochKey };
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
    const waiting = found.trust.pending;
    const isLost = waiting !== null && (await readPending(storage, waiting)) === null;
    const pending = takePlace(waiting, isLost, built, expected);
    if (pending === null) {
      return { status: "unsettled" };
    }
    const stored = await writePending(storage, entry, writer.wipeEpoch);
    return stored === "stored"
      ? changeTrust(keyStore, writer, (trust) =>
          follows(trust) ? { ...trust, pending } : null,
        )
      : { status: stored };
  });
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
 */
export function saveEpochKey(
  { keyStore }: Pick<DeviceRegistryStores, "keyStore">,
  writer: DeviceRegistryWriter,
  { newest }: VerifiedRegistry,
  epochKey: StoredEpochKey,
): Promise<DeviceRegistryWriteResult> {
  return serializedRegistryState(() =>
    changeTrust(keyStore, writer, (trust) =>
      trust.trusted?.hash === newest.hash && isKeyOfEntry(epochKey, newest.body)
        ? { ...trust, epochKey }
        : null,
    ),
  );
}

/** A device that trusts an entry never takes a chain without it. */
function mayFollow(registry: VerifiedRegistry, trust: RegistryTrust): boolean {
  return trust.trusted === null || containsTrusted(registry, trust);
}

/** The record for the built entry; null while another one keeps the place. */
function takePlace(
  waiting: PendingEntry | null,
  isLost: boolean,
  built: Omit<PendingEntry, keyof ExpectedServerState>,
  expected: ExpectedServerState,
): PendingEntry | null {
  if (waiting?.hash === built.hash) {
    // An earlier request with this entry can still be on its way.
    const expectedGeneration = Math.max(
      waiting.expectedGeneration,
      expected.expectedGeneration,
    );
    return { ...built, ...expected, expectedGeneration };
  }
  const leavesOldList =
    built.seq === 0 &&
    expected.expectedEntry !== waiting?.expectedEntry &&
    expected.expectedEntry !== waiting?.hash;
  return waiting === null || isLost || leavesOldList ? { ...built, ...expected } : null;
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
  readAfterBackup?: number,
): Promise<DeviceRegistryWriteResult> {
  let waited = false;
  const result = await changeTrust(keyStore, writer, (trust) => {
    waited = trust.pending !== null;
    return mayFollow(registry, trust) ? settleTrust(trust, registry, readAfterBackup) : null;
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
async function writeUnlessStored(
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
