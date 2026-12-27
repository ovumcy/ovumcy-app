import { xchacha20, xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { entropyToMnemonic, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist as englishWordlist } from "@scure/bip39/wordlists/english.js";
import { fromByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import type {
  EncryptedSyncEnvelope,
  SyncDeviceIdentity,
  SyncSecretsRecord,
  WrappedSyncKeyMetadata,
} from "../sync/sync-contract";
import { NO_SESSION_TOKEN } from "../sync/sync-session-token";
import { decryptPayload, encryptPayload } from "./payload-crypto";

const DEVICE_ID_BYTE_LENGTH = 16;
const DEVICE_SECRET_BYTE_LENGTH = 32;
const MASTER_KEY_BYTE_LENGTH = 32;
const RECOVERY_ENTROPY_BYTE_LENGTH = 16;
const RECOVERY_MNEMONIC_WORD_COUNT = 12;
const XCHACHA_NONCE_BYTE_LENGTH = 24;

const RECOVERY_WRAP_INFO = utf8ToBytes("ovumcy-sync-wrap");
const RECOVERY_FINGERPRINT_INFO = utf8ToBytes("ovumcy-sync-fingerprint");
const RECOVERY_WRAP_AAD_VERSION = "ovumcy-sync-wrap-v1";
const SYNC_PAYLOAD_AAD_VERSION = "ovumcy-sync-v3";
const LEGACY_V2_SYNC_PAYLOAD_AAD_VERSION = "ovumcy-sync-v2";
const LEGACY_SYNC_PAYLOAD_AAD_VERSION = "ovumcy-sync-v1";
// What `encodeSyncSnapshot` has written first since snapshot version 1.
const SNAPSHOT_PLAINTEXT_START = utf8ToBytes('{"schemaVersion":');
// RFC 8439: block 0 keys the tag, the payload starts at block 1.
const AEAD_PAYLOAD_BLOCK_COUNTER = 1;

const MANAGED_SESSION_TAG_BYTE_LENGTH = 16;

export function createManagedSessionTag(): string {
  return bytesToHex(getRandomBytes(MANAGED_SESSION_TAG_BYTE_LENGTH));
}

const RETRY_KEY_BYTE_LENGTH = 32;

// 32 random bytes, unpadded base64url: the `retry_key` shape `POST /auth/refresh`
// and the guest invite accept both take.
export function createRetryKey(): string {
  return fromByteArray(getRandomBytes(RETRY_KEY_BYTE_LENGTH))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function createRecoveryPhrase(): string {
  return entropyToMnemonic(
    getRandomBytes(RECOVERY_ENTROPY_BYTE_LENGTH),
    englishWordlist,
  );
}

export function isValidRecoveryPhrase(value: string): boolean {
  return validateMnemonic(normalizeRecoveryPhrase(value), englishWordlist);
}

export function isValidSyncGeneration(generation: unknown): generation is number {
  return Number.isSafeInteger(generation) && (generation as number) >= 0;
}

/**
 * Builds the AAD for a sync snapshot envelope. Upload and restore construct
 * the same string from the blob's schema version and generation, so a device
 * that recovered the account key (and therefore holds a fresh device id) can
 * still open a snapshot another device uploaded. The account-wide sync key
 * scopes the blob; the schema version binds the envelope to its declared
 * format; the generation makes a server-reported generation trustworthy once
 * the open succeeds, which is what restore's rollback floor compares.
 */
export function buildSyncPayloadAad(
  schemaVersion: number,
  generation: number,
): Uint8Array {
  if (!isValidSyncGeneration(generation)) {
    throw new Error("invalid_sync_generation");
  }
  return utf8ToBytes(`${SYNC_PAYLOAD_AAD_VERSION}|${schemaVersion}|${generation}`);
}

/**
 * Builds the v2 snapshot AAD, which seals no generation. Only the restore
 * fallback uses it; the next upload rewrites the blob under the current AAD.
 */
export function buildLegacyV2SyncPayloadAad(schemaVersion: number): Uint8Array {
  return utf8ToBytes(`${LEGACY_V2_SYNC_PAYLOAD_AAD_VERSION}|${schemaVersion}`);
}

/**
 * Builds the pre-v2 snapshot AAD, bound to the uploading device. Only the
 * restore fallback uses it, for blobs a same-device client wrote earlier;
 * the next upload rewrites them under the current AAD.
 */
export function buildLegacySyncPayloadAad(deviceID: string): Uint8Array {
  return utf8ToBytes(`${LEGACY_SYNC_PAYLOAD_AAD_VERSION}|${deviceID}`);
}

export function createSyncSecretsRecord(
  deviceLabel: string,
  now: Date,
): {
  recoveryPhrase: string;
  record: SyncSecretsRecord;
} {
  const recoveryPhrase = createRecoveryPhrase();
  const masterKey = getRandomBytes(MASTER_KEY_BYTE_LENGTH);
  const deviceSecret = getRandomBytes(DEVICE_SECRET_BYTE_LENGTH);
  const wrappedKey = wrapMasterKeyWithRecoveryPhrase(
    recoveryPhrase,
    bytesToHex(masterKey),
  );

  return {
    recoveryPhrase,
    record: {
      device: createDeviceIdentity(deviceLabel, now),
      masterKeyHex: bytesToHex(masterKey),
      deviceSecretHex: bytesToHex(deviceSecret),
      wrappedKey,
      ...NO_SESSION_TOKEN,
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    },
  };
}

export function createRecoveredSyncSecretsRecord(
  recoveryPhrase: string,
  wrappedKey: WrappedSyncKeyMetadata,
  deviceLabel: string,
  now: Date,
): SyncSecretsRecord {
  const masterKeyHex = unwrapMasterKeyWithRecoveryPhrase(recoveryPhrase, wrappedKey);

  return {
    device: createDeviceIdentity(deviceLabel, now),
    masterKeyHex,
    deviceSecretHex: bytesToHex(getRandomBytes(DEVICE_SECRET_BYTE_LENGTH)),
    wrappedKey,
    ...NO_SESSION_TOKEN,
    managedAuthSessionToken: null,
    managedAuthSessionExpiresAt: null,
    managedRefreshToken: null,
    managedRefreshTokenExpiresAt: null,
  };
}

export function wrapMasterKeyWithRecoveryPhrase(
  recoveryPhrase: string,
  masterKeyHex: string,
): WrappedSyncKeyMetadata {
  const normalizedPhrase = normalizeRecoveryPhrase(recoveryPhrase);
  if (!isValidRecoveryPhrase(normalizedPhrase)) {
    throw new Error("invalid_recovery_phrase");
  }

  const wrappingKey = deriveRecoveryWrappingKey(normalizedPhrase);
  const wrapNonce = getRandomBytes(XCHACHA_NONCE_BYTE_LENGTH);
  const phraseFingerprintHex = buildRecoveryPhraseFingerprint(normalizedPhrase);
  const aad = buildRecoveryWrapAad(
    phraseFingerprintHex,
    RECOVERY_MNEMONIC_WORD_COUNT,
  );
  const wrappedMasterKey = xchacha20poly1305(wrappingKey, wrapNonce, aad).encrypt(
    hexToBytes(masterKeyHex),
  );

  return {
    algorithm: "xchacha20poly1305",
    kdf: "bip39_seed_hkdf_sha256",
    mnemonicWordCount: RECOVERY_MNEMONIC_WORD_COUNT,
    wrapNonceHex: bytesToHex(wrapNonce),
    wrappedMasterKeyHex: bytesToHex(wrappedMasterKey),
    phraseFingerprintHex,
  };
}

export function unwrapMasterKeyWithRecoveryPhrase(
  recoveryPhrase: string,
  wrappedKey: WrappedSyncKeyMetadata,
): string {
  const normalizedPhrase = normalizeRecoveryPhrase(recoveryPhrase);
  if (!isValidRecoveryPhrase(normalizedPhrase)) {
    throw new Error("invalid_recovery_phrase");
  }
  validateWrappedSyncKeyMetadata(wrappedKey);
  if (
    buildRecoveryPhraseFingerprint(normalizedPhrase) !==
    wrappedKey.phraseFingerprintHex
  ) {
    throw new Error("invalid_recovery_phrase");
  }

  const wrappingKey = deriveRecoveryWrappingKey(normalizedPhrase);
  const aad = buildRecoveryWrapAad(
    wrappedKey.phraseFingerprintHex,
    wrappedKey.mnemonicWordCount,
  );
  const masterKey = xchacha20poly1305(
    wrappingKey,
    hexToBytes(wrappedKey.wrapNonceHex),
    aad,
  ).decrypt(hexToBytes(wrappedKey.wrappedMasterKeyHex));

  return bytesToHex(masterKey);
}

export function encryptSyncPayload(
  masterKeyHex: string,
  payload: Uint8Array,
  aad: Uint8Array,
): EncryptedSyncEnvelope {
  return encryptPayload(masterKeyHex, payload, aad);
}

export function decryptSyncPayload(
  masterKeyHex: string,
  envelope: EncryptedSyncEnvelope,
  aad: Uint8Array,
): Uint8Array {
  return decryptPayload(masterKeyHex, envelope, aad);
}

/**
 * Opens a snapshot envelope under the current AAD first, then under the
 * legacy device-bound AAD built from the local device id. A legacy blob
 * written by another device fails every AAD and throws. Only a v3 open
 * reports a sealed generation; an invalid reported generation throws before
 * any open is attempted.
 */
export function decryptSyncSnapshotPayload(
  masterKeyHex: string,
  envelope: EncryptedSyncEnvelope,
  schemaVersion: number,
  generation: number,
  localDeviceID: string,
): { payload: Uint8Array; sealedGeneration: number | null } {
  const currentAad = buildSyncPayloadAad(schemaVersion, generation);
  try {
    return {
      payload: decryptSyncPayload(masterKeyHex, envelope, currentAad),
      sealedGeneration: generation,
    };
  } catch {
    // Fall through to the legacy AADs, which seal no generation.
  }
  try {
    return {
      payload: decryptSyncPayload(
        masterKeyHex,
        envelope,
        buildLegacyV2SyncPayloadAad(schemaVersion),
      ),
      sealedGeneration: null,
    };
  } catch {
    return {
      payload: decryptSyncPayload(
        masterKeyHex,
        envelope,
        buildLegacySyncPayloadAad(localDeviceID),
      ),
      sealedGeneration: null,
    };
  }
}

/**
 * Whether this key sealed the envelope, asked once no AAD opened it: a backup
 * in the device-bound format that another device wrote fails every AAD, like
 * one under another key. Every app version starts the plaintext with the same
 * bytes, which another key yields with a chance of 2^-136. The tag is not
 * checked here, so a yes vouches for the key alone, never for the content, and
 * no byte of the content is returned.
 */
export function isSnapshotSealedWithKey(
  masterKeyHex: string,
  envelope: EncryptedSyncEnvelope,
): boolean {
  const start = xchacha20(
    hexToBytes(masterKeyHex),
    hexToBytes(envelope.nonceHex),
    hexToBytes(envelope.ciphertextHex.slice(0, SNAPSHOT_PLAINTEXT_START.length * 2)),
    undefined,
    AEAD_PAYLOAD_BLOCK_COUNTER,
  );
  return bytesToHex(start) === bytesToHex(SNAPSHOT_PLAINTEXT_START);
}

function createDeviceIdentity(deviceLabel: string, now: Date): SyncDeviceIdentity {
  return {
    deviceID: bytesToHex(getRandomBytes(DEVICE_ID_BYTE_LENGTH)),
    deviceLabel: deviceLabel.trim(),
    createdAt: now.toISOString(),
  };
}

function deriveRecoveryWrappingKey(recoveryPhrase: string): Uint8Array {
  return hkdf(
    sha256,
    mnemonicToSeedSync(recoveryPhrase),
    undefined,
    RECOVERY_WRAP_INFO,
    MASTER_KEY_BYTE_LENGTH,
  );
}

function buildRecoveryPhraseFingerprint(recoveryPhrase: string): string {
  return bytesToHex(
    hkdf(
      sha256,
      mnemonicToSeedSync(recoveryPhrase),
      undefined,
      RECOVERY_FINGERPRINT_INFO,
      8,
    ),
  );
}

function buildRecoveryWrapAad(
  phraseFingerprintHex: string,
  mnemonicWordCount: number,
): Uint8Array {
  return utf8ToBytes(
    `${RECOVERY_WRAP_AAD_VERSION}|${phraseFingerprintHex}|${mnemonicWordCount}`,
  );
}

function validateWrappedSyncKeyMetadata(
  wrappedKey: WrappedSyncKeyMetadata,
): void {
  if (
    wrappedKey.algorithm !== "xchacha20poly1305" ||
    wrappedKey.kdf !== "bip39_seed_hkdf_sha256" ||
    wrappedKey.mnemonicWordCount !== RECOVERY_MNEMONIC_WORD_COUNT
  ) {
    throw new Error("invalid_wrapped_key_metadata");
  }
}

export function normalizeRecoveryPhrase(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .join(" ");
}
