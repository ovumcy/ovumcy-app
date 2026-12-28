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
import type { RegistryTrust } from "./registry-trust-record";

declare const storedTogether: unique symbol;

/**
 * This device's protocol v2 keys, as stored. No screen or service uses them
 * yet: the first v2 sync creates them.
 *
 * Only this module makes one, so whoever asks for it (the registry builder)
 * never gets keys together with the device id of someone else.
 */
export type StoredDeviceKeys = {
  readonly deviceID: string;
  readonly keys: ProtocolV2Keys;
  readonly [storedTogether]: true;
};

export type DeviceKeysReadResult =
  | ({ status: "present"; trust: RegistryTrust } & StoredDeviceKeys)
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
    ? { status: "present", trust: found.trust, ...storedKeysOf(found.seeds) }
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

  const { signingSeed, kemSeed } = createDeviceKeys();
  const seeds = { deviceID, signingSeed, kemSeed };
  const added = await store.addDeviceKeySeeds(seeds, wipeEpoch);
  switch (added.status) {
    case "added":
      return { status: "present", created: true, ...storedKeysOf(seeds) };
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
  } as StoredDeviceKeys;
}
