import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import { commitToEpochKey, type ProtocolV2Keys } from "./protocol-v2-keys";
import { isUsableSealingKey, isUsableSigningKey } from "./protocol-v2-public-keys";
import { hashRegistryEntry, verifyRegistryEntrySignature } from "./protocol-v2-signature";
import {
  hasLaterFormat,
  readRegistryEntryBody,
  type RegistryDevice,
  type RegistryEntryBody,
} from "./protocol-v2-signed-json";
import {
  MAX_ENTRY_BODY_BYTES,
  readSignedBody,
  readSignedObject,
  type SignedObject,
  type SignedObjectParts,
} from "./protocol-v2-signed-object";
import type { StoredEpochKey } from "./registry-trust-record";

/**
 * The signed device registry
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, rules 1
 * to 4, 8 and 9): whether a chain of entries is valid in itself. A valid chain
 * can still be another account's or an older one; which chain this device
 * trusts is decided in `protocol-v2-registry-trust.ts`.
 *
 * The sync server applies the same rules in the same order.
 */

/** A protocol constant, not a server setting (rule 9). */
export const MAX_REGISTRY_ENTRIES = 512;

/** From this `seq` on a device may only remove devices, so there is always room for that. */
export const FIRST_OF_LAST_PLACES = MAX_REGISTRY_ENTRIES - 64;

/** `prev` of the first entry. */
export const NO_ENTRY_HASH = "00".repeat(32);

export type RegistryEntry = {
  /** As received, to be stored and sent again unchanged. */
  signed: SignedObject;
  body: RegistryEntryBody;
  /** Lowercase hex, as `prev` and `registry_hash` carry it. */
  hash: string;
};

declare const verified: unique symbol;

/** At least one entry, oldest first; an entry's index is its `seq`. */
export type VerifiedRegistry = {
  readonly entries: readonly RegistryEntry[];
  readonly newest: RegistryEntry;
  readonly [verified]: true;
};

/** The rule an entry breaks. The names carry nothing from the entry. */
export type RegistryRule =
  | "scope"
  | "sequence"
  | "genesis"
  | "signer"
  | "signature"
  | "cosignature"
  | "unusable_key"
  | "devices"
  /** A device may only remove devices there. */
  | "last_places"
  | "known_device"
  | "recovery_keys"
  | "known_recovery"
  | "epoch"
  | "epoch_key"
  | "no_change";

export type RegistryChainRefusal =
  | { reason: "empty" }
  /** More entries than any chain may hold. */
  | { reason: "too_long" }
  /** Entry `index` is no registry entry. */
  | { reason: "malformed"; index: number }
  /**
   * Entry `index` was written for a later version of the app. The caller stops,
   * keeps what is stored, uploads nothing and asks for an update. It is no sign
   * of damage, of an attack or of a wrong phrase.
   */
  | { reason: "unsupported"; index: number }
  /** Entry `index` may not follow the ones before it. */
  | { reason: "broken"; index: number; rule: RegistryRule };

export type RegistryResult<Refusal> =
  | { ok: true; registry: VerifiedRegistry }
  | ({ ok: false } & Refusal);

/** Checks a whole chain, from its first entry on. */
export function verifyRegistryChain(
  chain: readonly unknown[],
): RegistryResult<RegistryChainRefusal> {
  return checkEntries([], chain);
}

/** Checks only the entries that follow a chain this device has verified. */
export function continueRegistry(
  registry: VerifiedRegistry,
  following: readonly unknown[],
): RegistryResult<RegistryChainRefusal> {
  return following.length === 0
    ? { ok: true, registry }
    : checkEntries(registry.entries, following);
}

/**
 * Rebuilds the chain up to the entry with this hash from entries that this
 * device verified before it stored them. The hash covers the body of every
 * entry up to it, so no signature is checked again. Null when the stored
 * entries do not lead to it. Never for entries that come from a server: their
 * signatures are outside the hash.
 */
export function restoreRegistry(
  stored: readonly unknown[],
  hash: string,
): VerifiedRegistry | null {
  const entries: RegistryEntry[] = [];
  for (const value of stored.slice(0, MAX_REGISTRY_ENTRIES)) {
    const read = readEntry(value);
    if (typeof read === "string" || !followsInSequence(read.entry, entries.at(-1))) {
      return null;
    }
    const { entry } = read;
    entries.push(entry);
    if (entry.hash === hash) {
      return asVerified(entries);
    }
  }
  return null;
}

export function findListedDevice(
  body: RegistryEntryBody,
  deviceID: string,
): RegistryDevice | undefined {
  return body.devices.find((device) => device.device_id === deviceID);
}

/** Whether the entry names this device with exactly these keys. */
export function isListedWithKeys(
  body: RegistryEntryBody,
  deviceID: string,
  keys: Pick<ProtocolV2Keys, "signingPublicKey" | "kemPublicKey">,
): boolean {
  const listed = findListedDevice(body, deviceID);
  return (
    listed?.sig_pk === bytesToHex(keys.signingPublicKey) &&
    listed.kem_pk === fromByteArray(keys.kemPublicKey)
  );
}

/**
 * Whether this is the key the entry's epoch runs on. Asked before a key from a
 * delivery is used or stored, and before a key is sent on.
 */
export function isKeyOfEntry(
  { epoch, key }: StoredEpochKey,
  { scope_id: scopeID, epoch: entryEpoch, epoch_key_commit: commitment }: RegistryEntryBody,
): boolean {
  return (
    epoch === entryEpoch && commitToEpochKey(key, hexToBytes(scopeID), epoch) === commitment
  );
}

function checkEntries(
  before: readonly RegistryEntry[],
  chain: readonly unknown[],
): RegistryResult<RegistryChainRefusal> {
  if (before.length + chain.length > MAX_REGISTRY_ENTRIES) {
    return { ok: false, reason: "too_long" };
  }
  const entries = [...before];
  const known = new Set(before.flatMap(({ body }) => namesInEntry(body)));
  for (const value of chain) {
    const index = entries.length;
    const read = readEntry(value);
    if (typeof read === "string") {
      return { ok: false, reason: read, index };
    }
    const rule = findBrokenRule(read, entries.at(-1), known);
    if (rule !== null) {
      return { ok: false, reason: "broken", index, rule };
    }
    namesInEntry(read.entry.body).forEach((name) => known.add(name));
    entries.push(read.entry);
  }
  return entries.length === 0
    ? { ok: false, reason: "empty" }
    : { ok: true, registry: asVerified(entries) };
}

function asVerified(entries: readonly RegistryEntry[]): VerifiedRegistry {
  return { entries, newest: entries.at(-1) } as VerifiedRegistry;
}

type ReadEntry = { entry: RegistryEntry; parts: SignedObjectParts };

function readEntry(value: unknown): ReadEntry | "malformed" | "unsupported" {
  const parts = readSignedObject(value, MAX_ENTRY_BODY_BYTES);
  if (parts === null) {
    // A later format may carry other signatures.
    const bytes = readSignedBody(value, MAX_ENTRY_BODY_BYTES);
    return bytes !== null && hasLaterFormat(bytes) ? "unsupported" : "malformed";
  }
  const body = readRegistryEntryBody(parts.body);
  if (typeof body === "string") {
    return body;
  }
  const hash = bytesToHex(hashRegistryEntry(parts.body));
  return { entry: { signed: parts.signed, body, hash }, parts };
}

function followsInSequence(
  entry: RegistryEntry,
  previous: RegistryEntry | undefined,
): boolean {
  return (
    entry.body.seq === (previous === undefined ? 0 : previous.body.seq + 1) &&
    entry.body.prev === (previous?.hash ?? NO_ENTRY_HASH)
  );
}

function findBrokenRule(
  { entry, parts }: ReadEntry,
  previous: RegistryEntry | undefined,
  known: ReadonlySet<string>,
): RegistryRule | null {
  const { body } = entry;
  if (previous !== undefined && body.scope_id !== previous.body.scope_id) {
    return "scope";
  }
  if (!followsInSequence(entry, previous)) {
    return "sequence";
  }
  const signingKey = findSigningKey(body, previous?.body);
  if (signingKey === null) {
    return "signer";
  }
  if (!isSignedBy(signingKey, parts.body, parts.sig)) {
    return "signature";
  }
  const rule =
    previous === undefined
      ? findGenesisFault(body, known)
      : findChangeFault(previous.body, body, known);
  return rule ?? findCosignatureFault(body, parts);
}

/** The first entry is signed with its own recovery key, a later one with a key of the entry before it. */
function findSigningKey(
  body: RegistryEntryBody,
  previous: RegistryEntryBody | undefined,
): string | null {
  if (body.signer === "recovery") {
    return (previous ?? body).recovery_sig_pk;
  }
  return (previous && findListedDevice(previous, body.signer)?.sig_pk) ?? null;
}

function isSignedBy(publicKey: string, body: Uint8Array, signature: Uint8Array): boolean {
  return verifyRegistryEntrySignature(hexToBytes(publicKey), body, signature);
}

function findCosignatureFault(
  body: RegistryEntryBody,
  { body: bytes, cosig }: SignedObjectParts,
): RegistryRule | null {
  const valid =
    body.cosigner === null
      ? cosig === null
      : cosig !== null && isSignedBy(body.recovery_sig_pk, bytes, cosig);
  return valid ? null : "cosignature";
}

function findGenesisFault(
  body: RegistryEntryBody,
  known: ReadonlySet<string>,
): RegistryRule | null {
  if (
    body.epoch !== 1 ||
    body.devices.length !== 1 ||
    body.cosigner !== null
  ) {
    return "genesis";
  }
  return hasUsableRecoveryKeys(body)
    ? findAddedDeviceFault(body.devices, body, known)
    : "unusable_key";
}

function findChangeFault(
  previous: RegistryEntryBody,
  body: RegistryEntryBody,
  known: ReadonlySet<string>,
): RegistryRule | null {
  // A device that the entry no longer names is removed by it.
  const staying = previous.devices.filter(({ device_id }) => findListedDevice(body, device_id));
  const kept = body.devices.slice(0, staying.length);
  if (
    body.devices.length === 0 ||
    !staying.every((device, index) => isSameDevice(device, kept[index]))
  ) {
    return "devices";
  }
  if (body.signer !== "recovery" && !findListedDevice(body, body.signer)) {
    return "signer";
  }
  const added = body.devices.slice(staying.length);
  const removes = staying.length < previous.devices.length;
  if (
    body.seq >= FIRST_OF_LAST_PLACES &&
    body.signer !== "recovery" &&
    (!removes || added.length > 0)
  ) {
    return "last_places";
  }
  return (
    findAddedDeviceFault(added, body, known) ??
    findRecoveryKeyFault(previous, body, known) ??
    findEpochFault(previous, body, {
      mustAdvance: removes || body.recovery_sig_pk !== previous.recovery_sig_pk,
      changed:
        added.length > 0 ||
        staying.some((device, index) => device.label_ct !== kept[index]?.label_ct),
    })
  );
}

function findEpochFault(
  previous: RegistryEntryBody,
  body: RegistryEntryBody,
  entry: { mustAdvance: boolean; changed: boolean },
): RegistryRule | null {
  const advances = body.epoch === previous.epoch + 1;
  if (!advances && (body.epoch !== previous.epoch || entry.mustAdvance)) {
    return "epoch";
  }
  if (advances === (body.epoch_key_commit === previous.epoch_key_commit)) {
    return "epoch_key";
  }
  return advances || entry.changed ? null : "no_change";
}

/**
 * Both keys come from one phrase, so they change together (rule 3), and neither
 * was in the chain before, for a phrase or a device (rule 4).
 */
function findRecoveryKeyFault(
  previous: RegistryEntryBody,
  body: RegistryEntryBody,
  known: ReadonlySet<string>,
): RegistryRule | null {
  const changed = body.recovery_sig_pk !== previous.recovery_sig_pk;
  if (changed !== (body.recovery_kem_pk !== previous.recovery_kem_pk)) {
    return "recovery_keys";
  }
  if (changed !== (body.cosigner !== null)) {
    return "cosignature";
  }
  if (!changed) {
    return null;
  }
  if (namesOfRecovery(body).some((name) => known.has(name))) {
    return "known_recovery";
  }
  return hasUsableRecoveryKeys(body) ? null : "unusable_key";
}

/**
 * Ids and keys must be new to the whole chain, not only to the entry before, and
 * no key may be a recovery key, of this entry either (rule 4).
 */
function findAddedDeviceFault(
  added: readonly RegistryDevice[],
  body: RegistryEntryBody,
  known: ReadonlySet<string>,
): RegistryRule | null {
  const names = added.flatMap(namesOfDevice);
  const recovery = namesOfRecovery(body);
  if (
    new Set(names).size !== names.length ||
    names.some((name) => known.has(name) || recovery.includes(name))
  ) {
    return "known_device";
  }
  return added.every((device) => hasUsableKeys(device.sig_pk, device.kem_pk))
    ? null
    : "unusable_key";
}

/** What never changes, repeats or returns. */
function namesInEntry(body: RegistryEntryBody): string[] {
  return [...namesOfRecovery(body), ...body.devices.flatMap(namesOfDevice)];
}

function namesOfDevice(device: RegistryDevice): string[] {
  return [`id:${device.device_id}`, `sig:${device.sig_pk}`, `kem:${device.kem_pk}`];
}

function namesOfRecovery(body: RegistryEntryBody): string[] {
  return [`sig:${body.recovery_sig_pk}`, `kem:${body.recovery_kem_pk}`];
}

export function isSameDevice(left: RegistryDevice, right: RegistryDevice | undefined): boolean {
  return (
    right !== undefined &&
    left.device_id === right.device_id &&
    left.sig_pk === right.sig_pk &&
    left.kem_pk === right.kem_pk
  );
}

function hasUsableRecoveryKeys(body: RegistryEntryBody): boolean {
  return hasUsableKeys(body.recovery_sig_pk, body.recovery_kem_pk);
}

function hasUsableKeys(signingKey: string, sealingKey: string): boolean {
  return (
    isUsableSigningKey(hexToBytes(signingKey)) && isUsableSealingKey(toByteArray(sealingKey))
  );
}
