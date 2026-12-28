import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToNumberLE } from "@noble/curves/utils.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";

import {
  AEAD_TAG_BYTES,
  hpkeXwingOpen,
  hpkeXwingSeal,
  XWING_CIPHERTEXT_BYTES,
  XWING_PUBLIC_KEY_BYTES,
  XWING_SEED_BYTES,
} from "./protocol-v2-hpke";
import { EPOCH_KEY_BYTES, SCOPE_ID_BYTES } from "./protocol-v2-keys";

/**
 * An epoch key sealed to a device or to the recovery key
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5).
 */

export const KEM_SUITE_XWING = 1;
export const DEVICE_ID_BYTES = 16;
export const REGISTRY_HASH_BYTES = 32;
export const MAX_EPOCH = 0xffffffff;
export const SEALED_EPOCH_KEY_BYTES = EPOCH_KEY_BYTES + AEAD_TAG_BYTES;

const X25519_PUBLIC_KEY_BYTES = 32;
const DELIVERY_INFO = utf8ToBytes("ovumcy/v2/epoch-delivery");
const RECOVERY_INFO = utf8ToBytes("ovumcy/v2/recovery-package");

export type EpochKeyContext = {
  scopeId: Uint8Array;
  epoch: number;
  registryHash: Uint8Array;
  /** A 16-byte device id, or the recovery key. */
  recipient: Uint8Array | "recovery";
};

export type SealedEpochKey = {
  kemSuite: number;
  enc: Uint8Array;
  ct: Uint8Array;
};

/**
 * One of the sealing-key checks of rule 8: X25519 ignores the top bit and
 * reduces the rest, so it would accept several encodings of one public key.
 * The other two, an ML-KEM coefficient outside the modulus and a point of low
 * order, are made by the library when it seals.
 */
export function hasCanonicalX25519Part(kemPublicKey: Uint8Array): boolean {
  return (
    kemPublicKey.length === XWING_PUBLIC_KEY_BYTES &&
    bytesToNumberLE(kemPublicKey.subarray(-X25519_PUBLIC_KEY_BYTES)) <
      ed25519.Point.Fp.ORDER
  );
}

export function sealEpochKey(
  recipientKemPublicKey: Uint8Array,
  epochKey: Uint8Array,
  context: EpochKeyContext,
): SealedEpochKey {
  if (
    recipientKemPublicKey.length !== XWING_PUBLIC_KEY_BYTES ||
    epochKey.length !== EPOCH_KEY_BYTES
  ) {
    throw new Error("invalid_v2_input_length");
  }
  if (!hasCanonicalX25519Part(recipientKemPublicKey)) {
    throw new Error("invalid_sealing_key");
  }
  const { enc, ct } = hpkeXwingSeal(
    recipientKemPublicKey,
    buildEpochKeyInfo(context),
    context.registryHash,
    epochKey,
  );
  return { kemSuite: KEM_SUITE_XWING, enc, ct };
}

/** Throws the same error whatever part of the input is wrong. */
export function openEpochKey(
  recipientKemSeed: Uint8Array,
  sealed: SealedEpochKey,
  context: EpochKeyContext,
): Uint8Array {
  if (
    recipientKemSeed.length === XWING_SEED_BYTES &&
    sealed.kemSuite === KEM_SUITE_XWING &&
    sealed.enc.length === XWING_CIPHERTEXT_BYTES &&
    sealed.ct.length === SEALED_EPOCH_KEY_BYTES
  ) {
    try {
      return hpkeXwingOpen(
        recipientKemSeed,
        sealed,
        buildEpochKeyInfo(context),
        context.registryHash,
      );
    } catch {
      // Falls through to the uniform error.
    }
  }
  throw new Error("epoch_key_not_opened");
}

function buildEpochKeyInfo(context: EpochKeyContext): Uint8Array {
  const { scopeId, epoch, registryHash, recipient } = context;
  if (
    scopeId.length !== SCOPE_ID_BYTES ||
    registryHash.length !== REGISTRY_HASH_BYTES ||
    !Number.isInteger(epoch) ||
    epoch < 1 ||
    epoch > MAX_EPOCH
  ) {
    throw new Error("invalid_epoch_key_context");
  }
  const epochBytes = new Uint8Array(4);
  new DataView(epochBytes.buffer).setUint32(0, epoch);

  if (recipient === "recovery") {
    return concatBytes(RECOVERY_INFO, scopeId, epochBytes);
  }
  if (recipient.length !== DEVICE_ID_BYTES) {
    throw new Error("invalid_epoch_key_context");
  }
  return concatBytes(DELIVERY_INFO, scopeId, epochBytes, recipient);
}
