import { ed25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { mnemonicToSeedSync } from "@scure/bip39";
import { getRandomBytes } from "expo-crypto";

import {
  XWING_PUBLIC_KEY_BYTES,
  XWING_SEED_BYTES,
  xwingPublicKey,
} from "./protocol-v2-hpke";
import { isValidRecoveryPhrase, normalizeRecoveryPhrase } from "./sync-crypto";

/**
 * Key hierarchy of protocol v2
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.3 to 2.5).
 */

export const SCOPE_ID_BYTES = 16;
export const EPOCH_KEY_BYTES = 32;
export const EPOCH_KEY_COMMIT_BYTES = 32;

const ED25519_SEED_BYTES = 32;
const DERIVED_KEY_BYTES = 32;
const RECOVERY_KEY_ID_BYTES = 16;
const RECOVERY_SALT = utf8ToBytes("ovumcy/v2");
const RECOVERY_SIGNING_INFO = utf8ToBytes("ovumcy/v2/recovery-sig");
const RECOVERY_KEM_INFO = utf8ToBytes("ovumcy/v2/recovery-kem");
const BLOB_KEY_INFO = utf8ToBytes("ovumcy/v2/blob");
const DEVICE_LABEL_KEY_INFO = utf8ToBytes("ovumcy/v2/device-label");
const EPOCH_KEY_COMMIT_INFO = utf8ToBytes("ovumcy/v2/epoch-key-commit");

/** The two seeds are secret; the two public keys go into the registry. */
export type ProtocolV2Keys = {
  signingSeed: Uint8Array;
  signingPublicKey: Uint8Array;
  kemSeed: Uint8Array;
  kemPublicKey: Uint8Array;
};

export type EpochSubkeys = {
  blobKey: Uint8Array;
  deviceLabelKey: Uint8Array;
};

export function createDeviceKeys(): ProtocolV2Keys {
  return keysFromSeeds(
    getRandomBytes(ED25519_SEED_BYTES),
    getRandomBytes(XWING_SEED_BYTES),
  );
}

export function deriveRecoveryKeys(recoveryPhrase: string): ProtocolV2Keys {
  if (!isValidRecoveryPhrase(recoveryPhrase)) {
    throw new Error("invalid_recovery_phrase");
  }
  const seed = mnemonicToSeedSync(normalizeRecoveryPhrase(recoveryPhrase));
  return keysFromSeeds(
    hkdf(sha256, seed, RECOVERY_SALT, RECOVERY_SIGNING_INFO, ED25519_SEED_BYTES),
    hkdf(sha256, seed, RECOVERY_SALT, RECOVERY_KEM_INFO, XWING_SEED_BYTES),
  );
}

/** Server-visible tag; a deterministic function of the phrase. */
export function buildRecoveryKeyId(recoveryKemPublicKey: Uint8Array): string {
  requireLength(recoveryKemPublicKey, XWING_PUBLIC_KEY_BYTES);
  return bytesToHex(
    sha256(recoveryKemPublicKey).subarray(0, RECOVERY_KEY_ID_BYTES),
  );
}

export function deriveEpochSubkeys(
  epochKey: Uint8Array,
  scopeId: Uint8Array,
): EpochSubkeys {
  requireLength(epochKey, EPOCH_KEY_BYTES);
  requireLength(scopeId, SCOPE_ID_BYTES);
  return {
    blobKey: hkdf(sha256, epochKey, scopeId, BLOB_KEY_INFO, DERIVED_KEY_BYTES),
    deviceLabelKey: hkdf(
      sha256,
      epochKey,
      scopeId,
      DEVICE_LABEL_KEY_INFO,
      DERIVED_KEY_BYTES,
    ),
  };
}

/**
 * What a registry entry shows of its epoch key, in lowercase hex: whoever holds
 * the key can tell it from another one. The epoch is an input, so the value also
 * changes when an epoch starts with the key of the one before.
 */
export function commitToEpochKey(
  epochKey: Uint8Array,
  scopeId: Uint8Array,
  epoch: number,
): string {
  requireLength(epochKey, EPOCH_KEY_BYTES);
  requireLength(scopeId, SCOPE_ID_BYTES);
  const info = new Uint8Array(EPOCH_KEY_COMMIT_INFO.length + 4);
  info.set(EPOCH_KEY_COMMIT_INFO);
  new DataView(info.buffer).setUint32(EPOCH_KEY_COMMIT_INFO.length, epoch);
  return bytesToHex(hkdf(sha256, epochKey, scopeId, info, EPOCH_KEY_COMMIT_BYTES));
}

export function keysFromSeeds(
  signingSeed: Uint8Array,
  kemSeed: Uint8Array,
): ProtocolV2Keys {
  return {
    signingSeed,
    signingPublicKey: ed25519.getPublicKey(signingSeed),
    kemSeed,
    kemPublicKey: xwingPublicKey(kemSeed),
  };
}

function requireLength(value: Uint8Array, length: number): void {
  if (value.length !== length) {
    throw new Error("invalid_v2_input_length");
  }
}
