import { ed25519 } from "@noble/curves/ed25519.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

/**
 * Composite ML-DSA verification for id-MLDSA65-Ed25519-SHA512 (RFC 10073).
 *
 * Both component signatures cover the same message representative
 *   M' = Prefix || Label || len(ctx) || ctx || SHA512(M)
 * ML-DSA-65 is verified with the Label as its FIPS 204 context; Ed25519 over
 * M' directly. The composite is valid only when BOTH components verify, so a
 * flaw in either library alone cannot accept a forgery.
 */

const PREFIX = utf8("CompositeAlgorithmSignatures2025");
const LABEL = utf8("COMPSIG-MLDSA65-Ed25519-SHA512");

export const MLDSA65_PUBLIC_KEY_BYTES = 1952;
export const MLDSA65_SIGNATURE_BYTES = 3309;
export const ED25519_PUBLIC_KEY_BYTES = 32;
export const ED25519_SIGNATURE_BYTES = 64;
export const COMPOSITE_PUBLIC_KEY_BYTES =
  MLDSA65_PUBLIC_KEY_BYTES + ED25519_PUBLIC_KEY_BYTES;
export const COMPOSITE_SIGNATURE_BYTES =
  MLDSA65_SIGNATURE_BYTES + ED25519_SIGNATURE_BYTES;

export function compositeMessageRepresentative(
  message: Uint8Array,
  ctx: Uint8Array = new Uint8Array(0),
): Uint8Array {
  if (ctx.length > 255) {
    throw new Error("composite ctx longer than 255 bytes");
  }
  const digest = sha512(message);
  const out = new Uint8Array(
    PREFIX.length + LABEL.length + 1 + ctx.length + digest.length,
  );
  let offset = 0;
  for (const part of [PREFIX, LABEL, Uint8Array.of(ctx.length), ctx, digest]) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Never throws: a wrong length or a malformed component reads as invalid. */
export function verifyCompositeMldsa65Ed25519(
  publicKey: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array,
  ctx: Uint8Array = new Uint8Array(0),
): boolean {
  if (
    publicKey.length !== COMPOSITE_PUBLIC_KEY_BYTES ||
    signature.length !== COMPOSITE_SIGNATURE_BYTES ||
    ctx.length > 255
  ) {
    return false;
  }
  try {
    const representative = compositeMessageRepresentative(message, ctx);
    const mldsaOk = ml_dsa65.verify(
      signature.subarray(0, MLDSA65_SIGNATURE_BYTES),
      representative,
      publicKey.subarray(0, MLDSA65_PUBLIC_KEY_BYTES),
      { context: LABEL },
    );
    if (mldsaOk !== true) {
      return false;
    }
    return (
      ed25519.verify(
        signature.subarray(MLDSA65_SIGNATURE_BYTES),
        representative,
        publicKey.subarray(MLDSA65_PUBLIC_KEY_BYTES),
        // RFC 8032 strict: ZIP-215 accepts a small-order key with a trivial
        // signature for every message.
        { zip215: false },
      ) === true
    );
  } catch {
    return false;
  }
}

function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}
