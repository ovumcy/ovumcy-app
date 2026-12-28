import { ed25519, x25519 } from "@noble/curves/ed25519.js";
import { bytesToNumberLE } from "@noble/curves/utils.js";

import { XWING_PUBLIC_KEY_BYTES } from "./protocol-v2-hpke";

/**
 * Which public keys a signed registry may hold
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5 rule 8).
 * The server refuses the same ones.
 */

const X25519_PUBLIC_KEY_BYTES = 32;
const ML_KEM_COEFFICIENT_BYTES = 1152;
const ML_KEM_MODULUS = 3329;
// Any valid scalar shows a point of low order. This one protects nothing.
const PROBE_SCALAR = new Uint8Array(32).fill(1);

/** False for a second encoding of a point and for a point of small order. */
export function isUsableSigningKey(publicKey: Uint8Array): boolean {
  try {
    return !ed25519.Point.fromBytes(publicKey, false).isSmallOrder();
  } catch {
    return false;
  }
}

/** False for an X-Wing key nobody can seal to, and for a second encoding. */
export function isUsableSealingKey(publicKey: Uint8Array): boolean {
  if (publicKey.length !== XWING_PUBLIC_KEY_BYTES) {
    return false;
  }
  const curvePart = publicKey.subarray(-X25519_PUBLIC_KEY_BYTES);
  return (
    hasReducedCoefficients(publicKey.subarray(0, ML_KEM_COEFFICIENT_BYTES)) &&
    // X25519 ignores the top bit and reduces the rest.
    bytesToNumberLE(curvePart) < ed25519.Point.Fp.ORDER &&
    !hasLowOrder(curvePart)
  );
}

/** FIPS 203, 7.2: two 12-bit coefficients in every three bytes. */
function hasReducedCoefficients(encoded: Uint8Array): boolean {
  for (let index = 0; index < encoded.length; index += 3) {
    const [first = 0, middle = 0, last = 0] = encoded.subarray(index, index + 3);
    const low = first | ((middle & 0x0f) << 8);
    const high = (middle >>> 4) | (last << 4);
    if (low >= ML_KEM_MODULUS || high >= ML_KEM_MODULUS) {
      return false;
    }
  }
  return true;
}

function hasLowOrder(curvePart: Uint8Array): boolean {
  try {
    x25519.getSharedSecret(PROBE_SCALAR, curvePart);
    return false;
  } catch {
    return true;
  }
}
