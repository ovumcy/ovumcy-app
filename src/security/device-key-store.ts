import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

import { readSyncWipeEpoch } from "../sync/sync-wipe-epoch";

/**
 * Secure-storage entry of this device's protocol v2 keys
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5
 * "Device keys"). It is an entry of its own, so that the sync secrets record
 * stays well below the value size some iOS keychain releases refused.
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
  | { status: "present"; seeds: DeviceKeySeeds }
  | DeviceKeysWithheld;

/** `absent` alone means that this device has no keys. */
export type DeviceKeySeedsReadResult = DeviceKeySeedsFound | { status: "absent" };

export type DeviceKeySeedsAddResult =
  | { status: "added" }
  // An entry was already there, or could not be ruled out; it is unchanged.
  | { status: "kept"; found: DeviceKeySeedsFound }
  // A local wipe ran since the caller read the epoch, or is running.
  | { status: "wiped" }
  // Secure storage reported a failure. The entry may still have been written:
  // read again before using other keys.
  | { status: "write_failed" };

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
}

// One queue for every store instance, as they share one entry: two adds cannot
// both find it absent, and a clear always runs after an add already under way.
let storeQueue: Promise<unknown> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const run = storeQueue.then(operation, operation);
  storeQueue = run.catch(() => undefined);
  return run;
}

function encodeEntry(seeds: DeviceKeySeeds): string {
  const value = JSON.stringify({
    format: DEVICE_KEY_ENTRY_FORMAT,
    device_id: seeds.deviceID,
    signing_seed: bytesToHex(seeds.signingSeed),
    kem_seed: bytesToHex(seeds.kemSeed),
  });
  if (decodeEntry(value).status !== "present") {
    throw new Error("invalid_device_key_seeds");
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

  const { device_id: deviceID, signing_seed: signingSeed, kem_seed: kemSeed } = entry;
  if (
    typeof deviceID !== "string" ||
    !DEVICE_ID_HEX.test(deviceID) ||
    typeof signingSeed !== "string" ||
    !SEED_HEX.test(signingSeed) ||
    typeof kemSeed !== "string" ||
    !SEED_HEX.test(kemSeed)
  ) {
    return { status: "damaged" };
  }
  return {
    status: "present",
    seeds: {
      deviceID,
      signingSeed: hexToBytes(signingSeed),
      kemSeed: hexToBytes(kemSeed),
    },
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

  return {
    async addDeviceKeySeeds(seeds, wipeEpoch) {
      const value = encodeEntry(seeds);
      return serialized(async (): Promise<DeviceKeySeedsAddResult> => {
        const found = await read();
        if (found.status !== "absent") {
          return { status: "kept", found };
        }
        // Checked in the step that starts the write: a wipe that begins later
        // queues its clear behind this write.
        if (readSyncWipeEpoch() !== wipeEpoch) {
          return { status: "wiped" };
        }
        try {
          await backend.setItem(DEVICE_KEY_STORE_KEY, value);
        } catch {
          return { status: "write_failed" };
        }
        // A wipe that began during the write deletes the entry next.
        return readSyncWipeEpoch() === wipeEpoch
          ? { status: "added" }
          : { status: "wiped" };
      });
    },

    clearDeviceKeys() {
      return serialized(() => backend.deleteItem(DEVICE_KEY_STORE_KEY));
    },

    readDeviceKeySeeds() {
      return serialized(read);
    },
  };
}
