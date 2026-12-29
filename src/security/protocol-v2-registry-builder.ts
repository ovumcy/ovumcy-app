import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import type { StoredDeviceKeys } from "./device-keys";
import { sealDeviceLabel } from "./protocol-v2-device-label";
import { readDeviceNames } from "./protocol-v2-device-names";
import {
  commitToEpochKey,
  createDeviceKeys,
  EPOCH_KEY_BYTES,
  type ProtocolV2Keys,
  SCOPE_ID_BYTES,
} from "./protocol-v2-keys";
import {
  continueRegistry,
  findListedDevice,
  isKeyOfEntry,
  isListedWithKeys,
  MAX_REGISTRY_ENTRIES,
  NO_ENTRY_HASH,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "./protocol-v2-registry";
import { signRegistryEntry } from "./protocol-v2-signature";
import {
  encodeRegistryEntryBody,
  type RegistryDevice,
  type RegistryEntryBody,
} from "./protocol-v2-signed-json";
import {
  MAX_ENTRY_BODY_BYTES,
  type SignedObject,
  writeSignedObject,
} from "./protocol-v2-signed-object";
import type { StoredEpochKey } from "./registry-trust-record";

/**
 * Entries of the signed device registry
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5). Every
 * entry passes the verifier before it is returned. An entry that removes a
 * device or changes the phrase starts a new epoch, with a key drawn here and
 * every name sealed again under it. It can be made `WithoutCurrentKey`: a listed
 * device can commit to a key that it gives to nobody, and has to be removable all
 * the same.
 *
 * What a person or another device can cause comes back as a refusal. An input
 * that only a fault in the caller can produce throws.
 */

export type BuiltEntry = {
  ok: true;
  entry: SignedObject;
  /** The chain with the new entry; trusted only once the server has stored it. */
  registry: VerifiedRegistry;
  /** The key of the epoch the entry leads to: stored as pending before the request. */
  epochKey: StoredEpochKey;
};

export type BuildRefusal = {
  ok: false;
  reason:
    /** No chain takes a further entry: only a start-over goes on. */
    | "chain_full"
    /** The chain is almost full: a device can only remove devices, the phrase can still do all. */
    | "last_places"
    /** Too many devices for one entry. */
    | "entry_too_large"
    /** This device is not in the list, or not with these keys. */
    | "signer_not_listed"
    /** A device to remove or rename is not in the list. */
    | "device_not_listed"
    /** The joining device was listed before: it needs a new id and new keys. */
    | "device_known"
    /** The entry stays in its epoch, and this device does not hold the key of it. */
    | "epoch_key_missing";
};

/**
 * In the place of the current key: the caller read the list and the delivery
 * again, still has no key that fits, and the person agreed. The stored backup is
 * given up with it, so a key that is only not opened yet is no reason. Names
 * come from the newest entry of the epoch of `earlierKey`; a device that joined
 * later has none.
 */
export type WithoutCurrentKey = {
  withoutCurrentKey: true;
  earlierKey: StoredEpochKey | null;
};

/** `id` is a device id or `"recovery"`. */
type Signer = { id: string; keys: ProtocolV2Keys };

type EntryChange = {
  signer: Signer;
  remove?: readonly string[];
  newPhrase?: ProtocolV2Keys;
  /** Turns the devices that stay into the new list; they stay as they are without it. */
  list?: (staying: RegistryDevice[], epochKey: StoredEpochKey) => RegistryDevice[];
};

/** The first entry of a new scope: this device alone, signed with the phrase. */
export function createRegistry(input: {
  device: StoredDeviceKeys;
  label: string;
  recovery: ProtocolV2Keys;
}): BuiltEntry {
  const { device, label, recovery } = input;
  const scopeID = bytesToHex(getRandomBytes(SCOPE_ID_BYTES));
  const epochKey = drawEpochKey(1);
  const entry = signEntry(
    {
      format: 1,
      scope_id: scopeID,
      seq: 0,
      prev: NO_ENTRY_HASH,
      epoch: epochKey.epoch,
      epoch_key_commit: commitmentTo(epochKey, scopeID),
      min_protocol: 2,
      ...recoveryPublicKeys(recovery),
      devices: [listDevice(device, label, { scopeID, epochKey })],
      signer: "recovery",
      cosigner: null,
    },
    recovery,
  );
  const checked = verifyRegistryChain([entry]);
  if (!checked.ok) {
    throw invalidEntry();
  }
  return { ok: true, entry, registry: checked.registry, epochKey };
}

/**
 * The entry with which a device joins on the word of the phrase. It adds the
 * device and removes the ones the person did not keep, in one step.
 */
export function joinRegistry(input: {
  registry: VerifiedRegistry;
  device: StoredDeviceKeys;
  label: string;
  recovery: ProtocolV2Keys;
  removeDeviceIDs: readonly string[];
  epochKey: StoredEpochKey | WithoutCurrentKey;
}): BuiltEntry | BuildRefusal {
  const { registry, device, label, recovery, removeDeviceIDs } = input;
  const { scope_id: scopeID } = registry.newest.body;
  return buildNextEntry(registry, input.epochKey, {
    signer: { id: "recovery", keys: recovery },
    remove: removeDeviceIDs,
    list: (staying, epochKey) => [
      ...staying,
      listDevice(device, label, { scopeID, epochKey }),
    ],
  });
}

/**
 * What `joinRegistry` would refuse, for a device that has no keys yet: the entry is
 * built for keys drawn here, which are as long as any others, and goes nowhere.
 */
export function findJoinRefusal(
  input: Omit<Parameters<typeof joinRegistry>[0], "device">,
): BuildRefusal["reason"] | null {
  const deviceID = bytesToHex(getRandomBytes(16));
  const device = { deviceID, keys: createDeviceKeys() } as StoredDeviceKeys;
  const built = joinRegistry({ ...input, device });
  return built.ok ? null : built.reason;
}

export function removeDevices(input: {
  registry: VerifiedRegistry;
  signer: StoredDeviceKeys;
  deviceIDs: readonly string[];
  epochKey: StoredEpochKey | WithoutCurrentKey;
}): BuiltEntry | BuildRefusal {
  return buildNextEntry(input.registry, input.epochKey, {
    signer: signerOf(input.signer),
    remove: input.deviceIDs,
  });
}

export function renameDevice(input: {
  registry: VerifiedRegistry;
  signer: StoredDeviceKeys;
  deviceID: string;
  label: string;
  epochKey: StoredEpochKey;
}): BuiltEntry | BuildRefusal {
  const { registry, signer, deviceID, label } = input;
  const { body } = registry.newest;
  if (!findListedDevice(body, deviceID)) {
    return { ok: false, reason: "device_not_listed" };
  }
  return buildNextEntry(registry, input.epochKey, {
    signer: signerOf(signer),
    list: (staying, epochKey) =>
      staying.map((device) =>
        device.device_id === deviceID ? withLabel(device, label, body.scope_id, epochKey) : device,
      ),
  });
}

/**
 * Signed by this device and co-signed with the new phrase. In the last places of
 * a chain it has to remove a device as well.
 */
export function changePhrase(input: {
  registry: VerifiedRegistry;
  signer: StoredDeviceKeys;
  newPhrase: ProtocolV2Keys;
  removeDeviceIDs?: readonly string[];
  epochKey: StoredEpochKey | WithoutCurrentKey;
}): BuiltEntry | BuildRefusal {
  return buildNextEntry(input.registry, input.epochKey, {
    signer: signerOf(input.signer),
    remove: input.removeDeviceIDs ?? [],
    newPhrase: input.newPhrase,
  });
}

function buildNextEntry(
  registry: VerifiedRegistry,
  givenKey: StoredEpochKey | WithoutCurrentKey,
  { signer, remove = [], newPhrase, list }: EntryChange,
): BuiltEntry | BuildRefusal {
  const { body: previous, hash } = registry.newest;
  // A key that is merely missing must never pass for the choice to go without it.
  if (!givenKey) {
    throw invalidEntry();
  }
  const isWithoutKey = "withoutCurrentKey" in givenKey;
  const currentKey = isWithoutKey ? null : givenKey;
  const nameKey = isWithoutKey ? givenKey.earlierKey : givenKey;
  if (currentKey !== null && !isKeyOfEntry(currentKey, previous)) {
    throw invalidEntry();
  }
  const refusal = findRefusal(registry, signer, remove);
  if (refusal !== null) {
    return { ok: false, reason: refusal };
  }

  const startsEpoch = remove.length > 0 || newPhrase !== undefined;
  const epochKey = startsEpoch ? drawEpochKey(previous.epoch + 1) : currentKey;
  if (epochKey === null) {
    return { ok: false, reason: "epoch_key_missing" };
  }
  const kept = previous.devices.filter(({ device_id }) => !remove.includes(device_id));
  const staying = startsEpoch ? sealNamesAgain(kept, registry, nameKey, epochKey) : kept;
  const body: RegistryEntryBody = {
    ...previous,
    ...(newPhrase && recoveryPublicKeys(newPhrase)),
    seq: previous.seq + 1,
    prev: hash,
    epoch: epochKey.epoch,
    epoch_key_commit: commitmentTo(epochKey, previous.scope_id),
    devices: list ? list(staying, epochKey) : staying,
    signer: signer.id,
    cosigner: newPhrase ? "recovery" : null,
  };
  if (encodeRegistryEntryBody(body).length > MAX_ENTRY_BODY_BYTES) {
    return { ok: false, reason: "entry_too_large" };
  }

  const entry = signEntry(body, signer.keys, newPhrase);
  const checked = continueRegistry(registry, [entry]);
  if (checked.ok) {
    return { ok: true, entry, registry: checked.registry, epochKey };
  }
  if (checked.reason === "broken" && checked.rule === "known_device") {
    return { ok: false, reason: "device_known" };
  }
  if (checked.reason === "broken" && checked.rule === "last_places") {
    return { ok: false, reason: "last_places" };
  }
  throw invalidEntry();
}

function findRefusal(
  { entries, newest }: VerifiedRegistry,
  signer: Signer,
  remove: readonly string[],
): BuildRefusal["reason"] | null {
  if (entries.length >= MAX_REGISTRY_ENTRIES) {
    return "chain_full";
  }
  if (signer.id !== "recovery" && !isListedWithKeys(newest.body, signer.id, signer.keys)) {
    return "signer_not_listed";
  }
  return remove.every((id) => findListedDevice(newest.body, id)) ? null : "device_not_listed";
}

function signEntry(
  body: RegistryEntryBody,
  signer: ProtocolV2Keys,
  cosigner?: ProtocolV2Keys,
): SignedObject {
  const bytes = encodeRegistryEntryBody(body);
  return writeSignedObject(
    bytes,
    signRegistryEntry(signer.signingSeed, bytes),
    cosigner && signRegistryEntry(cosigner.signingSeed, bytes),
  );
}

function signerOf({ deviceID, keys }: StoredDeviceKeys): Signer {
  return { id: deviceID, keys };
}

function commitmentTo({ epoch, key }: StoredEpochKey, scopeID: string): string {
  return commitToEpochKey(key, hexToBytes(scopeID), epoch);
}

function drawEpochKey(epoch: number): StoredEpochKey {
  return { epoch, key: getRandomBytes(EPOCH_KEY_BYTES) };
}

function recoveryPublicKeys(recovery: ProtocolV2Keys) {
  return {
    recovery_sig_pk: bytesToHex(recovery.signingPublicKey),
    recovery_kem_suite: 1,
    recovery_kem_pk: fromByteArray(recovery.kemPublicKey),
  } as const;
}

function listDevice(
  { deviceID, keys }: StoredDeviceKeys,
  label: string,
  entry: { scopeID: string; epochKey: StoredEpochKey },
): RegistryDevice {
  return {
    device_id: deviceID,
    sig_pk: bytesToHex(keys.signingPublicKey),
    kem_suite: 1,
    kem_pk: fromByteArray(keys.kemPublicKey),
    label_ct: sealDeviceLabel(label, {
      epochKey: entry.epochKey.key,
      scopeID: entry.scopeID,
      deviceID,
    }),
  };
}

function withLabel(
  device: RegistryDevice,
  label: string,
  scopeID: string,
  { key }: StoredEpochKey,
): RegistryDevice {
  const context = { epochKey: key, scopeID, deviceID: device.device_id };
  return { ...device, label_ct: sealDeviceLabel(label, context) };
}

/**
 * Takes the names that `nameKey` opens. One that does not open cannot be carried
 * over: the device goes on without one.
 */
function sealNamesAgain(
  devices: readonly RegistryDevice[],
  registry: VerifiedRegistry,
  nameKey: StoredEpochKey | null,
  next: StoredEpochKey,
): RegistryDevice[] {
  const nameOf = readDeviceNames(registry, nameKey);
  const { scope_id: scopeID } = registry.newest.body;
  return devices.map((device) =>
    withLabel(device, nameOf(device.device_id) ?? "", scopeID, next),
  );
}

function invalidEntry(): Error {
  return new Error("invalid_registry_change");
}
