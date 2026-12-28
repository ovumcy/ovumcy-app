import type {
  DeviceKeySeeds,
  DeviceKeySeedsFound,
  DeviceKeyStore,
  DeviceKeysWithheld,
} from "./device-key-store";
import {
  createDeviceKeys,
  keysFromSeeds,
  type ProtocolV2Keys,
} from "./protocol-v2-keys";

/**
 * This device's protocol v2 keys, as stored. No screen or service uses them
 * yet: the first v2 sync creates them.
 */
export type StoredDeviceKeys = { deviceID: string; keys: ProtocolV2Keys };

export type DeviceKeysReadResult =
  | ({ status: "present" } & StoredDeviceKeys)
  | { status: "absent" }
  | DeviceKeysWithheld;

export type DeviceKeysEnsureResult =
  | ({ status: "present"; created: boolean } & StoredDeviceKeys)
  | DeviceKeysWithheld
  | { status: "wiped" | "write_failed" };

export async function readDeviceKeys(
  store: Pick<DeviceKeyStore, "readDeviceKeySeeds">,
): Promise<DeviceKeysReadResult> {
  const found = await store.readDeviceKeySeeds();
  return found.status === "present"
    ? { status: "present", ...storedKeysOf(found.seeds) }
    : found;
}

/**
 * Returns the stored keys, or creates and stores new ones when this device has
 * none. Any other state is returned as it is and changes nothing.
 *
 * Stored keys come back with the device id they were made for, which the
 * caller compares with its own. `wipeEpoch` is `readSyncWipeEpoch()` from
 * before the caller's first read, so that a flow that outlives a wipe puts no
 * keys back.
 */
export async function ensureDeviceKeys(
  store: Pick<DeviceKeyStore, "addDeviceKeySeeds" | "readDeviceKeySeeds">,
  deviceID: string,
  wipeEpoch: number,
): Promise<DeviceKeysEnsureResult> {
  const found = await store.readDeviceKeySeeds();
  if (found.status !== "absent") {
    return keptResult(found);
  }

  const keys = createDeviceKeys();
  const added = await store.addDeviceKeySeeds(
    { deviceID, signingSeed: keys.signingSeed, kemSeed: keys.kemSeed },
    wipeEpoch,
  );
  switch (added.status) {
    case "added":
      return { status: "present", created: true, deviceID, keys };
    case "kept":
      return keptResult(added.found);
    default:
      return added;
  }
}

function keptResult(found: DeviceKeySeedsFound): DeviceKeysEnsureResult {
  return found.status === "present"
    ? { status: "present", created: false, ...storedKeysOf(found.seeds) }
    : found;
}

function storedKeysOf(seeds: DeviceKeySeeds): StoredDeviceKeys {
  return {
    deviceID: seeds.deviceID,
    keys: keysFromSeeds(seeds.signingSeed, seeds.kemSeed),
  };
}
