import { bytesToHex } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";

import type { ProtocolV2Keys } from "./protocol-v2-keys";
import {
  continueRegistry,
  MAX_REGISTRY_ENTRIES,
  type RegistryChainRefusal,
  type RegistryEntry,
  type RegistryResult,
  restoreRegistry,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "./protocol-v2-registry";
import type { RegistryEntryBody } from "./protocol-v2-signed-json";
import { isSameSignedObject, type SignedObject } from "./protocol-v2-signed-object";
import type { PendingEntry, RegistryTrust, TrustedEntry } from "./registry-trust-record";

/**
 * Which valid chain this device takes for its account's
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, rules 5
 * and 6, and "Lost or shortened server state").
 */

/** What this device holds, and measures a chain from the server against. */
export type RegistryAnchor = {
  trust: RegistryTrust;
  /** The device's own chain; null when the local database lost it. */
  registry: VerifiedRegistry | null;
};

export type RegistryPlaceRefusal =
  /**
   * A first part of the device's own chain, or nothing at all: the server lost
   * entries, or hides them. With its own chain the device can send them again.
   */
  | { reason: "shorter" }
  /** A valid chain, and not this device's: started over elsewhere, or swapped. */
  | { reason: "foreign" }
  /**
   * A valid chain, and this device holds too little to say whether it is
   * `shorter` or `foreign`.
   */
  | { reason: "unplaced" };

export type RegistryPhraseRefusal =
  /** The phrase was this chain's until a later entry changed it. */
  | { reason: "phrase_replaced" }
  /** No entry carries the keys of this phrase. */
  | { reason: "phrase_unknown" };

/**
 * Takes a chain that contains what this device trusts already (rule 5). No
 * refusal says anything about the phrase, and none moves what is stored.
 */
export function acceptRegistry(
  received: readonly unknown[],
  anchor: RegistryAnchor,
): RegistryResult<RegistryChainRefusal | RegistryPlaceRefusal> {
  const own = anchor.registry?.entries ?? [];
  if (received.length > MAX_REGISTRY_ENTRIES) {
    return { ok: false, reason: "too_long" };
  }
  // Entries equal to verified ones, signatures included, are not verified
  // again. The ones after them are checked against the whole chain.
  const same = countSameEntries(own, received);
  if (anchor.registry !== null && same === own.length) {
    return continueRegistry(anchor.registry, received.slice(same));
  }
  const holdsChain = anchor.registry !== null || anchor.trust.trusted !== null;
  if (same === received.length) {
    return { ok: false, reason: holdsChain ? "shorter" : "empty" };
  }

  const checked = verifyRegistryChain(received);
  if (!checked.ok || containsTrusted(checked.registry, anchor.trust)) {
    return checked;
  }
  return { ok: false, reason: findPlace(checked.registry, anchor) };
}

/** Takes a chain on the word of the phrase alone, for a device without a trusted entry (rule 6). */
export function acceptRegistryWithPhrase(
  received: readonly unknown[],
  recovery: Pick<ProtocolV2Keys, "signingPublicKey" | "kemPublicKey">,
): RegistryResult<RegistryChainRefusal | RegistryPhraseRefusal> {
  const checked = verifyRegistryChain(received);
  if (!checked.ok) {
    return checked;
  }
  // The entry that brought these keys in is signed or co-signed with them: a
  // chain without that signature is not valid.
  const { entries, newest } = checked.registry;
  if (hasRecoveryKeys(newest.body, recovery)) {
    return checked;
  }
  const replaced = entries.some(({ body }) => hasRecoveryKeys(body, recovery));
  return { ok: false, reason: replaced ? "phrase_replaced" : "phrase_unknown" };
}

/**
 * The stored chain as this device left it, or null when it does not lead to an
 * entry the device trusts. Entries after that one were stored before the trust
 * moved to them; they are checked again and kept when they are valid.
 */
export function restoreStoredRegistry(
  stored: readonly SignedObject[],
  trust: RegistryTrust,
): VerifiedRegistry | null {
  const anchors = [trust.trusted?.hash, anchoringPending(trust)?.hash];
  for (const hash of anchors) {
    const trusted = hash === undefined ? null : restoreRegistry(stored, hash);
    if (trusted !== null) {
      const whole = continueRegistry(trusted, stored.slice(trusted.entries.length));
      return whole.ok ? whole.registry : trusted;
    }
  }
  return null;
}

/**
 * What the device trusts once it has accepted this chain. The pending key
 * becomes the current one when its entry is in the chain and no later entry
 * changed the key; it is dropped once the server can no longer take its entry.
 * With `epochKey` null the device takes the current key from its delivery.
 *
 * `readAfterBackup` is the counter of a backup of this scope that the device
 * verified before it read this chain, 0 without one. The order matters: a backup
 * read after the chain can be one that came with the pending entry.
 */
export function settleTrust(
  stored: RegistryTrust,
  registry: VerifiedRegistry,
  readAfterBackup = 0,
): RegistryTrust {
  const { newest } = registry;
  const { pending } = stored;
  const trusted: TrustedEntry = { seq: newest.body.seq, hash: newest.hash };
  const goesOn = stored.trusted !== null && containsEntry(registry, stored.trusted);
  // The state of a backup belongs to one scope.
  const backup = goesOn ? stored.backup : null;
  if (pending !== null && containsEntry(registry, pending)) {
    const isCurrent = pending.epoch === newest.body.epoch;
    return {
      trusted,
      epochKey: isCurrent ? { epoch: pending.epoch, key: pending.key } : null,
      pending: null,
      backup,
    };
  }
  const keepsKey = goesOn && stored.epochKey?.epoch === newest.body.epoch;
  const canStillCome =
    pending !== null &&
    pending.expectedGeneration >= readAfterBackup &&
    canStillFollow(pending, newest, stored.trusted);
  return {
    trusted,
    epochKey: keepsKey ? stored.epochKey : null,
    pending: canStillCome ? pending : null,
    backup,
  };
}

/** Whether the server can take the pending entry while this is the newest one there. */
function canStillFollow(
  pending: PendingEntry,
  { body, hash }: RegistryEntry,
  trusted: TrustedEntry | null,
): boolean {
  if (pending.seq > 0 && trusted !== null) {
    return pending.seq > body.seq;
  }
  // A start-over names the entry it replaces. That can be another list's: the
  // device's own list then stands where it did, and shows nothing. A device that
  // joins trusts no list yet, so a place in this one says nothing about its entry.
  return hash === pending.expectedEntry || hash === trusted?.hash;
}

/** Whether the chain contains what the device trusts already (rule 5). */
export function containsTrusted(registry: VerifiedRegistry, trust: RegistryTrust): boolean {
  const pending = anchoringPending(trust);
  return (
    (trust.trusted !== null && containsEntry(registry, trust.trusted)) ||
    (pending !== null && containsEntry(registry, pending))
  );
}

/**
 * The entry this device built itself and sent, when that entry starts its trust:
 * the first entry of a new scope, or the one with which it joined. Any other
 * pending entry follows the trusted one, and must not stand in for it: a server
 * could show it after the device has moved on to another entry in its place.
 */
function anchoringPending({ trusted, pending }: RegistryTrust): PendingEntry | null {
  return pending !== null && (trusted === null || pending.seq === 0) ? pending : null;
}

function containsEntry(registry: VerifiedRegistry, { seq, hash }: TrustedEntry): boolean {
  return registry.entries[seq]?.hash === hash;
}

function findPlace(
  received: VerifiedRegistry,
  { trust, registry }: RegistryAnchor,
): RegistryPlaceRefusal["reason"] {
  if (registry !== null) {
    // The same entries under other valid signatures.
    const { seq } = received.newest.body;
    return registry.entries[seq]?.hash === received.newest.hash ? "shorter" : "foreign";
  }
  const reachesTrusted =
    trust.trusted !== null && received.entries.length > trust.trusted.seq;
  return reachesTrusted ? "foreign" : "unplaced";
}

function countSameEntries(
  own: readonly RegistryEntry[],
  received: readonly unknown[],
): number {
  const differs = own.findIndex(
    ({ signed }, index) => !isSameAsStored(signed, received[index]),
  );
  return differs === -1 ? own.length : differs;
}

function isSameAsStored(signed: SignedObject, received: unknown): boolean {
  return (
    typeof received === "object" &&
    received !== null &&
    isSameSignedObject(signed, received as SignedObject)
  );
}

function hasRecoveryKeys(
  body: RegistryEntryBody,
  recovery: Pick<ProtocolV2Keys, "signingPublicKey" | "kemPublicKey">,
): boolean {
  return (
    body.recovery_sig_pk === bytesToHex(recovery.signingPublicKey) &&
    body.recovery_kem_pk === fromByteArray(recovery.kemPublicKey)
  );
}
