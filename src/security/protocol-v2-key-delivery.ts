import { hexToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import type { StoredDeviceKeys } from "./device-keys";
import {
  KEM_SUITE_XWING,
  openEpochKey,
  sealEpochKey,
} from "./protocol-v2-epoch-seal";
import type { ProtocolV2Keys } from "./protocol-v2-keys";
import {
  findListedDevice,
  isKeyOfEntry,
  isListedWithKeys,
  type RegistryEntry,
  type VerifiedRegistry,
} from "./protocol-v2-registry";
import { signEpochDelivery, verifyEpochDeliverySignature } from "./protocol-v2-signature";
import {
  decodeEpochDeliveryBody,
  encodeEpochDeliveryBody,
  type EpochDeliveryBody,
} from "./protocol-v2-signed-json";
import {
  MAX_DELIVERY_BODY_BYTES,
  readSignedObject,
  type SignedObject,
  writeSignedObject,
} from "./protocol-v2-signed-object";
import type { StoredEpochKey } from "./registry-trust-record";

/**
 * The epoch key on its way to a device, and to the recovery key as the recovery
 * package (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5
 * "Epoch and key delivery"). Both are made for the newest entry of a chain and
 * read against a chain this device has verified.
 */

type DeliverySource = {
  registry: VerifiedRegistry;
  /** Has to be in the newest entry, with these keys. */
  sender: StoredDeviceKeys;
  /** The key of the newest entry's epoch. */
  epochKey: StoredEpochKey;
};

export type DeliveryRefusal = {
  ok: false;
  reason:
    | "malformed"
    /**
     * Names an entry that is not in the verified chain. The registry may have
     * grown: read it again, and retry once.
     */
    | "unknown_entry"
    /** Claims another epoch than the entry it names. */
    | "wrong_epoch"
    /** Made for another device, or for one the entry does not list. */
    | "other_recipient"
    | "unknown_sender"
    | "bad_signature"
    /** Holds the key of an epoch that is over. */
    | "superseded";
};

/**
 * Validly signed for this reader, and without the key the list commits to: it holds
 * another one, or does not open at all. Not a bad backup and not a wrong phrase.
 * Read the list and the delivery again, once, before it counts.
 */
export type WrongKeyDelivery = {
  ok: false;
  reason: "wrong_key" | "not_opened";
  /** The device that signed the delivery: the only one this shows to be at fault. */
  senderID: string;
  /** Who signed the entry that began the epoch: a device id or `"recovery"`. */
  epochSignerID: string;
};

export type DeliveryResult =
  | { ok: true; epochKey: StoredEpochKey }
  | DeliveryRefusal
  | WrongKeyDelivery;

/** One delivery for each listed device, in the order of the list. */
export function sealEpochDeliveries(source: DeliverySource): SignedObject[] {
  return source.registry.newest.body.devices.map(({ device_id: deviceID }) =>
    sealEpochDelivery(source, deviceID),
  );
}

export function sealEpochDelivery(source: DeliverySource, deviceID: string): SignedObject {
  const device = findListedDevice(source.registry.newest.body, deviceID);
  if (!device) {
    throw new Error("invalid_delivery_source");
  }
  return seal(source, deviceID, device.kem_pk);
}

/** Needs no phrase: the recipient key is the one in the verified list. */
export function sealRecoveryPackage(source: DeliverySource): SignedObject {
  return seal(source, "recovery", source.registry.newest.body.recovery_kem_pk);
}

export function openEpochDelivery(
  delivery: unknown,
  registry: VerifiedRegistry,
  device: StoredDeviceKeys,
): DeliveryResult {
  return open(delivery, registry, {
    id: device.deviceID,
    keys: device.keys,
    isNamedIn: ({ body }) => isListedWithKeys(body, device.deviceID, device.keys),
  });
}

export function openRecoveryPackage(
  recoveryPackage: unknown,
  registry: VerifiedRegistry,
  recovery: ProtocolV2Keys,
): DeliveryResult {
  const kemPublicKey = fromByteArray(recovery.kemPublicKey);
  return open(recoveryPackage, registry, {
    id: "recovery",
    keys: recovery,
    isNamedIn: ({ body }) => body.recovery_kem_pk === kemPublicKey,
  });
}

/**
 * Whether this listed device sealed the package for the epoch in force. The server can
 * show one that the device signed for an earlier epoch: the phrase no longer opens it.
 */
export function isRecoveryPackageOf(
  { deviceID }: StoredDeviceKeys,
  registry: VerifiedRegistry,
  recoveryPackage: unknown,
): boolean {
  const delivery = readDelivery(recoveryPackage);
  return (
    delivery !== null &&
    delivery.body.sender_id === deviceID &&
    findRefusal(delivery, registry, { id: "recovery", isNamedIn: () => true }) === null
  );
}

function seal(
  { registry, sender, epochKey }: DeliverySource,
  recipientID: string,
  recipientKemPk: string,
): SignedObject {
  const { body: entry, hash } = registry.newest;
  if (
    !isListedWithKeys(entry, sender.deviceID, sender.keys) ||
    !isKeyOfEntry(epochKey, entry)
  ) {
    throw new Error("invalid_delivery_source");
  }
  const { enc, ct } = sealEpochKey(toByteArray(recipientKemPk), epochKey.key, {
    scopeId: hexToBytes(entry.scope_id),
    epoch: entry.epoch,
    registryHash: hexToBytes(hash),
    recipient: recipientOf(recipientID),
  });
  const body = encodeEpochDeliveryBody({
    format: 1,
    scope_id: entry.scope_id,
    epoch: entry.epoch,
    recipient_id: recipientID,
    registry_hash: hash,
    kem_suite: KEM_SUITE_XWING,
    enc: fromByteArray(enc),
    ct: fromByteArray(ct),
    sender_id: sender.deviceID,
  });
  return writeSignedObject(body, signEpochDelivery(sender.keys.signingSeed, body));
}

type Recipient = {
  id: string;
  keys: ProtocolV2Keys;
  isNamedIn: (entry: RegistryEntry) => boolean;
};

function open(
  value: unknown,
  registry: VerifiedRegistry,
  recipient: Recipient,
): DeliveryResult {
  const delivery = readDelivery(value);
  if (delivery === null) {
    return { ok: false, reason: "malformed" };
  }
  const { body } = delivery;
  const reason = findRefusal(delivery, registry, recipient);
  if (reason !== null) {
    return { ok: false, reason };
  }
  // A delivery for an epoch that is over was refused, so the newest entry
  // commits to the key of the named one.
  const { signer } = registry.entries.find((entry) => entry.body.epoch === body.epoch)!.body;
  const fault = { ok: false as const, senderID: body.sender_id, epochSignerID: signer };
  let key: Uint8Array;
  try {
    key = openEpochKey(
      recipient.keys.kemSeed,
      { kemSuite: body.kem_suite, enc: toByteArray(body.enc), ct: toByteArray(body.ct) },
      {
        scopeId: hexToBytes(body.scope_id),
        epoch: body.epoch,
        registryHash: hexToBytes(body.registry_hash),
        recipient: recipientOf(body.recipient_id),
      },
    );
  } catch {
    return { ...fault, reason: "not_opened" };
  }
  const epochKey = { epoch: body.epoch, key };
  return isKeyOfEntry(epochKey, registry.newest.body)
    ? { ok: true, epochKey }
    : { ...fault, reason: "wrong_key" };
}

type ReadDelivery = { bytes: Uint8Array; sig: Uint8Array; body: EpochDeliveryBody };

function readDelivery(value: unknown): ReadDelivery | null {
  const parts = readSignedObject(value, MAX_DELIVERY_BODY_BYTES);
  if (parts === null || parts.cosig !== null) {
    return null;
  }
  try {
    return {
      bytes: parts.body,
      sig: parts.sig,
      body: decodeEpochDeliveryBody(parts.body),
    };
  } catch {
    return null;
  }
}

function findRefusal(
  { bytes, sig, body }: ReadDelivery,
  { entries, newest }: VerifiedRegistry,
  recipient: Omit<Recipient, "keys">,
): DeliveryRefusal["reason"] | null {
  const entry = entries.find(({ hash }) => hash === body.registry_hash);
  if (!entry || body.scope_id !== entry.body.scope_id) {
    return "unknown_entry";
  }
  if (body.epoch !== entry.body.epoch) {
    return "wrong_epoch";
  }
  if (body.recipient_id !== recipient.id || !recipient.isNamedIn(entry)) {
    return "other_recipient";
  }
  const sender = findListedDevice(entry.body, body.sender_id);
  if (!sender) {
    return "unknown_sender";
  }
  if (!verifyEpochDeliverySignature(hexToBytes(sender.sig_pk), bytes, sig)) {
    return "bad_signature";
  }
  return body.epoch === newest.body.epoch ? null : "superseded";
}

function recipientOf(id: string): Uint8Array | "recovery" {
  return id === "recovery" ? id : hexToBytes(id);
}
