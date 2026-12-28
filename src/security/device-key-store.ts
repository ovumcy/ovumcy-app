import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

import { readSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import {
  decodeRegistryTrust,
  encodeRegistryTrust,
  NO_REGISTRY_TRUST,
  type RegistryTrust,
} from "./registry-trust-record";

/**
 * Secure-storage entry of this device's protocol v2 keys
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5
 * "Device keys"), with what the device trusts of the signed registry beside
 * them. It is an entry of its own, so that the sync secrets record stays well
 * below the value size some iOS keychain releases refused.
 *
 * The app creates no such entry yet; the wipe paths already delete it. This
 * module therefore loads no v2 cryptography: it stores the two seeds, and
 * `device-keys.ts` derives the public keys from them.
 */

const DEVICE_KEY_STORE_KEY = "ovumcy.device-keys-v2";
const DEVICE_KEY_ENTRY_FORMAT = 1;

const DEVICE_ID_HEX = /^[0-9a-f]{32}$/;
const SEED_HEX = /^[0-9a-f]{64}$/;

export type DeviceKeySeeds = {
  // The device id the keys were made for. Sync secrets that name another id
  // belong to another device identity, and these keys are not its keys.
  deviceID: string;
  signingSeed: Uint8Array;
  kemSeed: Uint8Array;
};

/**
 * There are no keys to use, and that does not mean that this device has none:
 * - `unreadable`: secure storage did not answer. The keys may well be there;
 *   try again later.
 * - `damaged`: an entry is there and holds no usable keys.
 * - `unsupported`: another version of the app wrote the entry.
 *
 * New keys would cost the device its place in the signed device list, so
 * nothing here replaces or deletes such an entry.
 */
export type DeviceKeysWithheld = {
  status: "unreadable" | "damaged" | "unsupported";
};

export type DeviceKeySeedsFound =
  | { status: "present"; seeds: DeviceKeySeeds; trust: RegistryTrust }
  | DeviceKeysWithheld;

/** `absent` alone means that this device has no keys. */
export type DeviceKeySeedsReadResult = DeviceKeySeedsFound | { status: "absent" };

type StoreWriteFailure =
  // A local wipe ran since the caller read the epoch, or is running.
  | { status: "wiped" }
  // Secure storage reported a failure. The entry may still have been written:
  // read again before relying on either state.
  | { status: "write_failed" };

export type DeviceKeySeedsAddResult =
  | { status: "added" }
  // An entry was already there, or could not be ruled out; it is unchanged.
  | { status: "kept"; found: DeviceKeySeedsFound }
  | StoreWriteFailure;

export type RegistryTrustUpdateResult =
  | { status: "updated" }
  // `update` returned null.
  | { status: "unchanged" }
  // The entry holds the keys of another device id.
  | { status: "other_device" }
  | { status: "absent" }
  | DeviceKeysWithheld
  | StoreWriteFailure;

export interface DeviceKeyStoreBackend {
  deleteItem(key: string): Promise<void>;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface DeviceKeyStore {
  /**
   * Stores the seeds only when no entry exists. `wipeEpoch` is
   * `readSyncWipeEpoch()` from before the caller's first read.
   */
  addDeviceKeySeeds(
    seeds: DeviceKeySeeds,
    wipeEpoch: number,
  ): Promise<DeviceKeySeedsAddResult>;
  clearDeviceKeys(): Promise<void>;
  readDeviceKeySeeds(): Promise<DeviceKeySeedsReadResult>;
  /**
   * Changes what this device trusts of the registry, and never its keys. The
   * read, `update` and the write are one step in the queue; `update` returns
   * null to change nothing. `wipeEpoch` as in `addDeviceKeySeeds`.
   */
  updateRegistryTrust(
    deviceID: string,
    update: (stored: RegistryTrust) => RegistryTrust | null,
    wipeEpoch: number,
  ): Promise<RegistryTrustUpdateResult>;
}

// One queue for every store instance, as they share one entry: two adds cannot
// both find it absent, and a clear always runs after an add already under way.
let storeQueue: Promise<unknown> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const run = storeQueue.then(operation, operation);
  storeQueue = run.catch(() => undefined);
  return run;
}

function encodeEntry(seeds: DeviceKeySeeds, trust: RegistryTrust): string {
  const value = JSON.stringify({
    format: DEVICE_KEY_ENTRY_FORMAT,
    device_id: seeds.deviceID,
    signing_seed: bytesToHex(seeds.signingSeed),
    kem_seed: bytesToHex(seeds.kemSeed),
    ...encodeRegistryTrust(trust),
  });
  if (decodeEntry(value).status !== "present") {
    throw new Error("invalid_device_key_entry");
  }
  return value;
}

function decodeEntry(value: string): DeviceKeySeedsReadResult {
  let entry: Record<string, unknown> | null;
  try {
    entry = JSON.parse(value) as Record<string, unknown> | null;
  } catch {
    return { status: "damaged" };
  }
  const format = entry?.format;
  if (!entry || !Number.isSafeInteger(format)) {
    return { status: "damaged" };
  }
  if (format !== DEVICE_KEY_ENTRY_FORMAT) {
    return { status: "unsupported" };
  }

  const seeds = decodeSeeds(entry);
  const trust = decodeRegistryTrust(entry);
  return seeds === null || trust === null
    ? { status: "damaged" }
    : { status: "present", seeds, trust };
}

function decodeSeeds(entry: Record<string, unknown>): DeviceKeySeeds | null {
  const { device_id: deviceID, signing_seed: signingSeed, kem_seed: kemSeed } = entry;
  if (
    typeof deviceID !== "string" ||
    !DEVICE_ID_HEX.test(deviceID) ||
    typeof signingSeed !== "string" ||
    !SEED_HEX.test(signingSeed) ||
    typeof kemSeed !== "string" ||
    !SEED_HEX.test(kemSeed)
  ) {
    return null;
  }
  return {
    deviceID,
    signingSeed: hexToBytes(signingSeed),
    kemSeed: hexToBytes(kemSeed),
  };
}

export function createDeviceKeyStore(
  backend: DeviceKeyStoreBackend,
): DeviceKeyStore {
  async function read(): Promise<DeviceKeySeedsReadResult> {
    let value: string | null;
    try {
      value = await backend.getItem(DEVICE_KEY_STORE_KEY);
    } catch {
      return { status: "unreadable" };
    }
    return value === null ? { status: "absent" } : decodeEntry(value);
  }

  /** Null once the value is stored and no wipe has begun since `wipeEpoch`. */
  async function write(
    value: string,
    wipeEpoch: number,
  ): Promise<StoreWriteFailure | null> {
    // Checked in the step that starts the write: a wipe that begins later
    // queues its clear behind this write.
    if (readSyncWipeEpoch() !== wipeEpoch) {
      return { status: "wiped" };
    }
    try {
      await backend.setItem(DEVICE_KEY_STORE_KEY, value);
      // Read back: a request is sent, or a pending key given up, on the word of
      // this write.
      if ((await backend.getItem(DEVICE_KEY_STORE_KEY)) !== value) {
        return { status: "write_failed" };
      }
    } catch {
      return { status: "write_failed" };
    }
    // A wipe that began during the write deletes the entry next.
    return readSyncWipeEpoch() === wipeEpoch ? null : { status: "wiped" };
  }

  return {
    async addDeviceKeySeeds(seeds, wipeEpoch) {
      const value = encodeEntry(seeds, NO_REGISTRY_TRUST);
      return serialized(async (): Promise<DeviceKeySeedsAddResult> => {
        const found = await read();
        if (found.status !== "absent") {
          return { status: "kept", found };
        }
        return (await write(value, wipeEpoch)) ?? { status: "added" };
      });
    },

    clearDeviceKeys() {
      return serialized(() => backend.deleteItem(DEVICE_KEY_STORE_KEY));
    },

    readDeviceKeySeeds() {
      return serialized(read);
    },

    updateRegistryTrust(deviceID, update, wipeEpoch) {
      return serialized(async (): Promise<RegistryTrustUpdateResult> => {
        const found = await read();
        if (found.status !== "present") {
          return found;
        }
        if (found.seeds.deviceID !== deviceID) {
          return { status: "other_device" };
        }
        const trust = update(found.trust);
        if (trust === null) {
          return { status: "unchanged" };
        }
        const failure = await write(encodeEntry(found.seeds, trust), wipeEpoch);
        return failure ?? { status: "updated" };
      });
    },
  };
}
