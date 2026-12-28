import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

/**
 * A registry entry or a delivery as it travels and as it is stored
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5 "Signed
 * JSON"): base64 of the exact signed bytes, and signatures in lowercase hex.
 * These strings are kept as they are, so an object can be sent again byte for
 * byte.
 */
export type SignedObject = { body: string; sig: string; cosig?: string };

/** Largest decoded body, rule 9. */
export const MAX_ENTRY_BODY_BYTES = 65_536;
export const MAX_DELIVERY_BODY_BYTES = 4_096;

const SIGNATURE_HEX = /^[0-9a-f]{128}$/;

export type SignedObjectParts = {
  signed: SignedObject;
  body: Uint8Array;
  sig: Uint8Array;
  cosig: Uint8Array | null;
};

/** Null for anything that is not such an object, or whose body is too large. */
export function readSignedObject(
  value: unknown,
  maxBodyBytes: number,
): SignedObjectParts | null {
  const bytes = readSignedBody(value, maxBodyBytes);
  if (bytes === null) {
    return null;
  }
  const { body, sig, cosig } = value as { body: string } & Record<string, unknown>;
  if (!isSignature(sig) || (cosig !== undefined && !isSignature(cosig))) {
    return null;
  }
  return {
    signed: cosig === undefined ? { body, sig } : { body, sig, cosig },
    body: bytes,
    sig: hexToBytes(sig),
    cosig: cosig === undefined ? null : hexToBytes(cosig),
  };
}

/** The body alone, whatever the signatures beside it look like. */
export function readSignedBody(value: unknown, maxBodyBytes: number): Uint8Array | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { body } = value as Record<string, unknown>;
  return typeof body === "string" ? decodeBody(body, maxBodyBytes) : null;
}

export function writeSignedObject(
  body: Uint8Array,
  sig: Uint8Array,
  cosig?: Uint8Array,
): SignedObject {
  const signed = { body: fromByteArray(body), sig: bytesToHex(sig) };
  return cosig === undefined ? signed : { ...signed, cosig: bytesToHex(cosig) };
}

export function isSameSignedObject(left: SignedObject, right: SignedObject): boolean {
  return left.body === right.body && left.sig === right.sig && left.cosig === right.cosig;
}

function isSignature(value: unknown): value is string {
  return typeof value === "string" && SIGNATURE_HEX.test(value);
}

function decodeBody(text: string, maxBytes: number): Uint8Array | null {
  // Before decoding, so an oversized text costs nothing.
  if (text.length > Math.ceil(maxBytes / 3) * 4) {
    return null;
  }
  try {
    const bytes = toByteArray(text);
    // The decoder also takes other spellings of the same bytes.
    return bytes.length <= maxBytes && fromByteArray(bytes) === text ? bytes : null;
  } catch {
    return null;
  }
}
