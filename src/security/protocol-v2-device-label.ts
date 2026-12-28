import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import { AEAD_TAG_BYTES } from "./protocol-v2-hpke";
import { deriveEpochSubkeys } from "./protocol-v2-keys";

/**
 * Device names in the signed registry
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5
 * "Encrypted device label"): one length byte, the UTF-8 text and zeros, always
 * 64 bytes under the cipher, so the size says nothing about the name.
 */

const NONCE_BYTES = 24;
const PADDED_BYTES = 64;
const MAX_TEXT_BYTES = PADDED_BYTES - 1;
const SEALED_BYTES = NONCE_BYTES + PADDED_BYTES + AEAD_TAG_BYTES;
const AAD_PREFIX = utf8ToBytes("ovumcy/v2/label-aad");

export type DeviceLabelContext = {
  epochKey: Uint8Array;
  /** Lowercase hex, as in the registry entry. */
  scopeID: string;
  deviceID: string;
};

/** Returns `label_ct`. A longer name is cut at a whole character. */
export function sealDeviceLabel(label: string, context: DeviceLabelContext): string {
  const text = cutToBytes(label, MAX_TEXT_BYTES);
  const padded = new Uint8Array(PADDED_BYTES);
  padded[0] = text.length;
  padded.set(text, 1);
  const nonce = getRandomBytes(NONCE_BYTES);
  return fromByteArray(concatBytes(nonce, cipherFor(context, nonce).encrypt(padded)));
}

/**
 * Null when the label does not open or has another form. The entry that carries
 * it stays valid: the device is then shown without a name.
 */
export function openDeviceLabel(
  labelCt: string,
  context: DeviceLabelContext,
): string | null {
  try {
    const sealed = toByteArray(labelCt);
    if (sealed.length !== SEALED_BYTES) {
      return null;
    }
    const nonce = sealed.subarray(0, NONCE_BYTES);
    return readPadded(cipherFor(context, nonce).decrypt(sealed.subarray(NONCE_BYTES)));
  } catch {
    return null;
  }
}

function cipherFor({ epochKey, scopeID, deviceID }: DeviceLabelContext, nonce: Uint8Array) {
  const scopeId = hexToBytes(scopeID);
  const { deviceLabelKey } = deriveEpochSubkeys(epochKey, scopeId);
  const aad = concatBytes(AAD_PREFIX, scopeId, hexToBytes(deviceID));
  return xchacha20poly1305(deviceLabelKey, nonce, aad);
}

function readPadded(padded: Uint8Array): string | null {
  const [length = 0] = padded;
  if (length > MAX_TEXT_BYTES || padded.subarray(1 + length).some((byte) => byte !== 0)) {
    return null;
  }
  const bytes = padded.subarray(1, 1 + length);
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  // The decoder replaces what is not UTF-8 instead of refusing it.
  const again = utf8ToBytes(text);
  const isUtf8 =
    again.length === length && again.every((byte, index) => byte === bytes[index]);
  return isUtf8 ? text : null;
}

function cutToBytes(text: string, maxBytes: number): Uint8Array {
  let kept = "";
  let size = 0;
  for (const character of text) {
    size += utf8ToBytes(character).length;
    if (size > maxBytes) {
      break;
    }
    kept += character;
  }
  return utf8ToBytes(kept);
}
