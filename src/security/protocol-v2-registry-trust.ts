import { bytesToHex } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";

import type { ProtocolV2Keys } from "./protocol-v2-keys";
import {
  continueRegistry,
  isKeyOfEntry,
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
import {
  hasLostDiary,
  isSameExpected,
  type PendingEntry,
  type RegistryTrust,
  type StoredEpochKey,
  type TrustedEntry,
} from "./registry-trust-record";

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
 * What a chain was read after. Only this shows that the server can no longer
 * take a pending entry: a chain or a backup from before the entry was stored can
 * be older than a restore of the server, after which the request still commits.
 */
export type ChainReadOrder = {
  /** `anchor.trust.pending` of a load from before the read; null without one. */
  waitingAtRead: PendingEntry | null;
  /**
   * Counter of a backup of this scope that was read after that load and verified
   * before the chain was read. One read after the chain can have come with the
   * pending entry.
   */
  readAfterBackup?: number;
};

/**
 * What the device trusts once it has accepted this chain. A pending entry in it
 * is settled and leaves its key. One that is not in it is dropped only when
 * `order` proves that the server can no longer take it; without `order` it stays.
 *
 * The key of an earlier epoch stays until the current one replaces it: if a
 * device gave that one to nobody, the earlier key still opens names and backups
 * of its epoch.
 */
export function settleTrust(
  stored: RegistryTrust,
  registry: VerifiedRegistry,
  order: ChainReadOrder | null = null,
): RegistryTrust {
  const { newest } = registry;
  const { pending } = stored;
  const trusted: TrustedEntry = { seq: newest.body.seq, hash: newest.hash };
  const goesOn = stored.trusted !== null && containsEntry(registry, stored.trusted);
  // The state of a backup belongs to one scope. An upload can be the first one of
  // the scope that begins here, and is known by its head alone.
  const backups = {
    backup: goesOn ? stored.backup : null,
    // A lost diary belongs to no scope: `upload` can be the first backup of this one.
    diaryHead: goesOn || hasLostDiary(stored) ? stored.diaryHead : null,
    upload: stored.upload,
    // One names its entry by hash, the other belongs to no list.
    ownPhraseEntry: stored.ownPhraseEntry,
    givenUp: stored.givenUp,
    // Belongs to one epoch, and epochs are counted from 1 in every scope.
    packageTrace:
      goesOn && stored.epochKey?.epoch === newest.body.epoch ? stored.packageTrace : null,
  };
  if (pending !== null && containsEntry(registry, pending)) {
    const epochKey = { epoch: pending.epoch, key: pending.key };
    return { trusted, epochKey, pending: null, ...backups };
  }
  return {
    trusted,
    epochKey: goesOn ? stored.epochKey : null,
    pending: pending && isTooLate(pending, registry, order) ? null : pending,
    ...backups,
  };
}

/** The key of the newest entry's epoch; null while the device holds an earlier one or none. */
export function currentEpochKey(
  { epochKey }: RegistryTrust,
  { newest }: VerifiedRegistry,
): StoredEpochKey | null {
  return epochKey && isKeyOfEntry(epochKey, newest.body) ? epochKey : null;
}

/**
 * Whether the server can no longer take the pending entry: in a chain read after
 * the entry was stored, the one its request expects has a successor, or a later
 * backup than any request with it expected. A chain without the expected entry
 * shows nothing: a start-over can expect a list that this device never accepted.
 */
function isTooLate(
  pending: PendingEntry,
  { entries, newest }: VerifiedRegistry,
  order: ChainReadOrder | null,
): boolean {
  if (order === null || !isSameWait(pending, order.waitingAtRead)) {
    return false;
  }
  const { expectedEntry, highestGeneration } = pending;
  return newest.hash === expectedEntry
    ? (order.readAfterBackup ?? 0) > highestGeneration
    : entries.some(({ hash }) => hash === expectedEntry);
}

/**
 * Whether the waiting request was already stored when `waitingAtRead` was loaded.
 * The same entry stored since for another backup is another request.
 */
export function isSameWait(
  waiting: PendingEntry,
  waitingAtRead: PendingEntry | null,
): boolean {
  return (
    waitingAtRead !== null &&
    waitingAtRead.hash === waiting.hash &&
    waitingAtRead.highestGeneration === waiting.highestGeneration &&
    isSameExpected(waitingAtRead, waiting)
  );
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

/** Whether these are the recovery keys that this entry names. */
export function hasRecoveryKeys(
  body: RegistryEntryBody,
  recovery: Pick<ProtocolV2Keys, "signingPublicKey" | "kemPublicKey">,
): boolean {
  return (
    body.recovery_sig_pk === bytesToHex(recovery.signingPublicKey) &&
    body.recovery_kem_pk === fromByteArray(recovery.kemPublicKey)
  );
}
