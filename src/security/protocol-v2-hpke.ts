import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { expand, extract } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { getRandomBytes } from "expo-crypto";

/**
 * HPKE (RFC 9180) base mode, one message per context, for `kem_suite` 1:
 * X-Wing (draft-connolly-cfrg-xwing-kem-11), HKDF-SHA256, ChaCha20Poly1305.
 */

export const XWING_KEM_ID = 0x647a;
export const XWING_SEED_BYTES = 32;
export const XWING_PUBLIC_KEY_BYTES = 1216;
export const XWING_CIPHERTEXT_BYTES = 1120;
export const AEAD_TAG_BYTES = 16;

const XWING_ENCAPSULATION_RANDOM_BYTES = 64;
const KDF_HKDF_SHA256 = 0x0001;
const AEAD_CHACHA20_POLY1305 = 0x0003;
const AEAD_KEY_BYTES = 32;
const AEAD_NONCE_BYTES = 12;
const MODE_BASE = Uint8Array.of(0);
const HPKE_VERSION = utf8ToBytes("HPKE-v1");
const EMPTY = new Uint8Array(0);

export type HpkeSealed = { enc: Uint8Array; ct: Uint8Array };

/** RFC 9180 section 5.1, `KeySchedule` with mode_base and no PSK. */
export function hpkeBaseKeySchedule(
  kemId: number,
  sharedSecret: Uint8Array,
  info: Uint8Array,
): { key: Uint8Array; baseNonce: Uint8Array } {
  const suiteId = concatBytes(
    utf8ToBytes("HPKE"),
    uint16(kemId),
    uint16(KDF_HKDF_SHA256),
    uint16(AEAD_CHACHA20_POLY1305),
  );
  const labeledExtract = (salt: Uint8Array, label: string, ikm: Uint8Array) =>
    extract(
      sha256,
      concatBytes(HPKE_VERSION, suiteId, utf8ToBytes(label), ikm),
      salt,
    );
  const context = concatBytes(
    MODE_BASE,
    labeledExtract(EMPTY, "psk_id_hash", EMPTY),
    labeledExtract(EMPTY, "info_hash", info),
  );
  const secret = labeledExtract(sharedSecret, "secret", EMPTY);
  const labeledExpand = (label: string, length: number) =>
    expand(
      sha256,
      secret,
      concatBytes(
        uint16(length),
        HPKE_VERSION,
        suiteId,
        utf8ToBytes(label),
        context,
      ),
      length,
    );

  return {
    key: labeledExpand("key", AEAD_KEY_BYTES),
    baseNonce: labeledExpand("base_nonce", AEAD_NONCE_BYTES),
  };
}

export function xwingPublicKey(seed: Uint8Array): Uint8Array {
  return ml_kem768_x25519.getPublicKey(seed);
}

export function hpkeXwingSeal(
  recipientPublicKey: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array,
  plaintext: Uint8Array,
): HpkeSealed {
  // The library's own default needs `globalThis.crypto`, which Hermes lacks.
  const { cipherText, sharedSecret } = ml_kem768_x25519.encapsulate(
    recipientPublicKey,
    getRandomBytes(XWING_ENCAPSULATION_RANDOM_BYTES),
  );
  const { key, baseNonce } = hpkeBaseKeySchedule(
    XWING_KEM_ID,
    sharedSecret,
    info,
  );
  return {
    enc: cipherText,
    ct: chacha20poly1305(key, baseNonce, aad).encrypt(plaintext),
  };
}

export function hpkeXwingOpen(
  recipientSeed: Uint8Array,
  sealed: HpkeSealed,
  info: Uint8Array,
  aad: Uint8Array,
): Uint8Array {
  const sharedSecret = ml_kem768_x25519.decapsulate(sealed.enc, recipientSeed);
  const { key, baseNonce } = hpkeBaseKeySchedule(
    XWING_KEM_ID,
    sharedSecret,
    info,
  );
  return chacha20poly1305(key, baseNonce, aad).decrypt(sealed.ct);
}

function uint16(value: number): Uint8Array {
  return Uint8Array.of(value >>> 8, value & 0xff);
}
