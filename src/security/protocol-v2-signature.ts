import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * Signatures of protocol v2 over the exact bytes of a signed JSON body
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.4 and 2.5).
 */

const PUBLIC_KEY_BYTES = 32;
const SIGNATURE_BYTES = 64;
const REGISTRY_HASH_PREFIX = utf8ToBytes("ovumcy/v2/registry-hash");
const REGISTRY_SIGNATURE_PREFIX = utf8ToBytes("ovumcy/v2/registry-sig");
const DELIVERY_SIGNATURE_PREFIX = utf8ToBytes("ovumcy/v2/epoch-delivery-sig");
const REPLACEMENT_SIGNATURE_PREFIX = utf8ToBytes("ovumcy/v2/package-replace-sig");
const SCOPE_ID_BYTES = 16;
const HASH_BYTES = 32;

export function hashRegistryEntry(body: Uint8Array): Uint8Array {
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, body.length);
  return sha256(concatBytes(REGISTRY_HASH_PREFIX, length, body));
}

/** Also the co-signature of a phrase change: both cover the same bytes. */
export function signRegistryEntry(
  signingSeed: Uint8Array,
  body: Uint8Array,
): Uint8Array {
  return ed25519.sign(registryMessage(body), signingSeed);
}

export function verifyRegistryEntrySignature(
  publicKey: Uint8Array,
  body: Uint8Array,
  signature: Uint8Array,
): boolean {
  return verifyEd25519Strict(publicKey, registryMessage(body), signature);
}

/** Device deliveries and the recovery package, which is the same object. */
export function signEpochDelivery(
  signingSeed: Uint8Array,
  body: Uint8Array,
): Uint8Array {
  return ed25519.sign(deliveryMessage(body), signingSeed);
}

export function verifyEpochDeliverySignature(
  publicKey: Uint8Array,
  body: Uint8Array,
  signature: Uint8Array,
): boolean {
  return verifyEd25519Strict(publicKey, deliveryMessage(body), signature);
}

/** What a replacement of the recovery package without an entry is bound to. */
export type PackageReplacement = {
  /** 16 bytes, of the newest registry entry. */
  scopeId: Uint8Array;
  /** 32 bytes, of the newest registry entry. */
  entryHash: Uint8Array;
  /** Body of the package that the server stores now. */
  storedBody: Uint8Array;
  newBody: Uint8Array;
};

export function signPackageReplacement(
  signingSeed: Uint8Array,
  replacement: PackageReplacement,
): Uint8Array {
  if (!hasFixedLengths(replacement)) {
    throw new Error("invalid_package_replacement");
  }
  return ed25519.sign(replacementMessage(replacement), signingSeed);
}

export function verifyPackageReplacementSignature(
  publicKey: Uint8Array,
  replacement: PackageReplacement,
  signature: Uint8Array,
): boolean {
  return (
    hasFixedLengths(replacement) &&
    verifyEd25519Strict(publicKey, replacementMessage(replacement), signature)
  );
}

/** Never throws: a wrong length or a malformed point reads as invalid. */
export function verifyEd25519Strict(
  publicKey: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array,
): boolean {
  if (
    publicKey.length !== PUBLIC_KEY_BYTES ||
    signature.length !== SIGNATURE_BYTES
  ) {
    return false;
  }
  // The library's default (ZIP-215) accepts non-canonical points and a
  // small-order key, under which one signature fits every message.
  return ed25519.verify(signature, message, publicKey, { zip215: false });
}

function registryMessage(body: Uint8Array): Uint8Array {
  return concatBytes(REGISTRY_SIGNATURE_PREFIX, hashRegistryEntry(body));
}

function deliveryMessage(body: Uint8Array): Uint8Array {
  return concatBytes(DELIVERY_SIGNATURE_PREFIX, sha256(body));
}

/**
 * The message carries no lengths, so parts of other lengths could make two
 * different replacements read the same.
 */
function hasFixedLengths({ scopeId, entryHash }: PackageReplacement): boolean {
  return scopeId.length === SCOPE_ID_BYTES && entryHash.length === HASH_BYTES;
}

function replacementMessage(replacement: PackageReplacement): Uint8Array {
  const { scopeId, entryHash, storedBody, newBody } = replacement;
  return concatBytes(
    REPLACEMENT_SIGNATURE_PREFIX,
    scopeId,
    entryHash,
    sha256(storedBody),
    sha256(newBody),
  );
}
