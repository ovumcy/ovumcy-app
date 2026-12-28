import type {
  DeviceKeyStore,
  RegistryTrustUpdateResult,
} from "../security/device-key-store";
import { readDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import type { VerifiedRegistry } from "../security/protocol-v2-registry";
import type { BuiltEntry } from "../security/protocol-v2-registry-builder";
import {
  containsTrusted,
  type RegistryAnchor,
  restoreStoredRegistry,
  settleTrust,
} from "../security/protocol-v2-registry-trust";
import { isSameSignedObject, type SignedObject } from "../security/protocol-v2-signed-object";
import {
  encodeRegistryTrust,
  type RegistryTrust,
  type StoredEpochKey,
} from "../security/registry-trust-record";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

/**
 * The device registry as this device keeps it: the chain in the local database,
 * and the entry it trusts, with the epoch key, beside its keys in secure
 * storage. No screen or service uses it yet.
 *
 * The two cannot be written together, so the chain is always written first. A
 * stop in between leaves a chain that goes on past the trusted entry; its last
 * part is verified again when it is loaded. The other order would leave a
 * trusted entry whose chain this device does not have.
 */

export type DeviceRegistryStores = {
  keyStore: Pick<DeviceKeyStore, "readDeviceKeySeeds" | "updateRegistryTrust">;
  storage: Pick<
    LocalAppStorage,
    "readDeviceRegistryEntries" | "writeDeviceRegistryEntries"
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
  /** The local database refused the chain. The trusted entry did not move. */
  | { status: "chain_not_stored" }
  | Exclude<RegistryTrustUpdateResult, { status: "updated" | "unchanged" }>;

/** The keys the write is for, and `readSyncWipeEpoch()` from before the first read. */
export type DeviceRegistryWriter = { device: StoredDeviceKeys; wipeEpoch: number };

// The two writes of one change must not interleave with those of another.
let stateQueue: Promise<unknown> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const run = stateQueue.then(operation, operation);
  stateQueue = run.catch(() => undefined);
  return run;
}

export function loadDeviceRegistry({
  keyStore,
  storage,
}: DeviceRegistryStores): Promise<DeviceRegistryState> {
  return serialized(async (): Promise<DeviceRegistryState> => {
    const found = await readDeviceKeys(keyStore);
    if (found.status !== "present") {
      return found;
    }
    const { status: _, trust, ...device } = found;
    if (trust.trusted === null && trust.pending === null) {
      return { status: "not_joined", device, anchor: { trust, registry: null } };
    }
    const registry = restoreStoredRegistry(
      await storage.readDeviceRegistryEntries(),
      trust,
    );
    return {
      status: registry === null ? "chain_missing" : "ready",
      device,
      anchor: { trust, registry },
    };
  });
}

/** Stores a chain that `acceptRegistry` or `acceptRegistryWithPhrase` returned. */
export function saveDeviceRegistry(
  { keyStore, storage }: DeviceRegistryStores,
  { device, wipeEpoch }: DeviceRegistryWriter,
  registry: VerifiedRegistry,
): Promise<DeviceRegistryWriteResult> {
  return serialized(async (): Promise<DeviceRegistryWriteResult> => {
    const found = await keyStore.readDeviceKeySeeds();
    if (found.status !== "present") {
      return found;
    }
    if (found.seeds.deviceID !== device.deviceID) {
      return { status: "other_device" };
    }
    if (!mayFollow(registry, found.trust)) {
      return { status: "outdated" };
    }
    const chain = registry.entries.map(({ signed }) => signed);
    const stored = await writeChain(storage, chain, wipeEpoch);
    return stored === "stored"
      ? changeTrust(keyStore, { device, wipeEpoch }, (trust) =>
          mayFollow(registry, trust) ? settleTrust(trust, registry) : null,
        )
      : { status: stored };
  });
}

/**
 * Stores what an entry this device built leads to, before the request that sends
 * it: after a lost answer the device then knows the entry for its own.
 *
 * There is one pending entry. A caller that got no answer reads the registry, or
 * sends the same entry again, before it builds another one: the server may have
 * taken the first, and its key would be gone. An entry built on a pending one is
 * `outdated` until `saveDeviceRegistry` has settled that one.
 */
export function savePendingEntry(
  { keyStore }: Pick<DeviceRegistryStores, "keyStore">,
  writer: DeviceRegistryWriter,
  { registry, epochKey }: BuiltEntry,
): Promise<DeviceRegistryWriteResult> {
  const { body, hash } = registry.newest;
  const before = registry.entries.slice(0, -1);
  return serialized(() =>
    changeTrust(keyStore, writer, (trust) =>
      (body.seq === 0 || mayFollow(registry, trust)) &&
      !before.some((entry) => entry.hash === trust.pending?.hash)
        ? { ...trust, pending: { seq: body.seq, hash, ...epochKey } }
        : null,
    ),
  );
}

/**
 * Stores the current epoch key from the delivery made for this device. A key
 * the device holds already stays, also against another one: any listed device
 * can sign a delivery. The result then holds the key that stayed.
 */
export function saveEpochKey(
  { keyStore }: Pick<DeviceRegistryStores, "keyStore">,
  writer: DeviceRegistryWriter,
  { newest }: VerifiedRegistry,
  epochKey: StoredEpochKey,
): Promise<DeviceRegistryWriteResult> {
  return serialized(() =>
    changeTrust(keyStore, writer, (trust) =>
      trust.trusted?.hash === newest.hash && epochKey.epoch === newest.body.epoch
        ? { ...trust, epochKey: trust.epochKey ?? epochKey }
        : null,
    ),
  );
}

/** A device that trusts an entry never takes a chain without it. */
function mayFollow(registry: VerifiedRegistry, trust: RegistryTrust): boolean {
  return trust.trusted === null || containsTrusted(registry, trust);
}

async function writeChain(
  storage: DeviceRegistryStores["storage"],
  chain: readonly SignedObject[],
  wipeEpoch: number,
): Promise<"stored" | "wiped" | "chain_not_stored"> {
  try {
    if (isSameChain(await storage.readDeviceRegistryEntries(), chain)) {
      return "stored";
    }
    const written = await storage.writeDeviceRegistryEntries(
      chain,
      () => readSyncWipeEpoch() === wipeEpoch,
    );
    return written ? "stored" : "wiped";
  } catch {
    return "chain_not_stored";
  }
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
