# Cryptography: Operation Inventory

_Part of the [Ovumcy security policy](../../SECURITY.md)._

This document is the structured inventory of every cryptographic operation in the app. It describes what each operation uses and where its key lives; the claims themselves are bound to named tests in the [Test Enforcement Matrix](../../SECURITY.md#test-enforcement-matrix), which this document links to instead of restating. The trust model behind the sync and partner-share operations is in [sync-trust-model.md](../sync-trust-model.md). The protocol across the app and both servers, its threat model and the planned v2 formats are in [protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md](protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md).

## Primitives and Libraries

| Primitive | Library | Used by |
| --- | --- | --- |
| XChaCha20-Poly1305 (AEAD) | `@noble/ciphers` | local-data, sync, partner-share envelopes, recovery wrap |
| HKDF-SHA256 | `@noble/hashes` | recovery wrapping key and fingerprint, partner-share keys |
| SHA-256 | `@noble/hashes` | partner-share and sync blob checksums; opaque row lookup keys for `day_logs` and `symptoms` |
| BIP-39 mnemonic and seed | `@scure/bip39` (English wordlist) | recovery phrase |
| Composite ML-DSA-65 + Ed25519 verification (RFC 10073) | `@noble/post-quantum` (ML-DSA-65), `@noble/curves` (Ed25519), `@noble/hashes` (SHA-512) | entitlement token |
| Random bytes | `expo-crypto` `getRandomBytes` | every key and nonce, the device id and secret, recovery-phrase entropy |

All AEAD calls go through `encryptPayload` / `decryptPayload` in `src/security/payload-crypto.ts`, which takes the associated data as a required argument. The recovery wrap is the one AEAD call that builds the cipher directly in `src/security/sync-crypto.ts`, with the same algorithm.

## Shared Envelope Shape

`EncryptedPayloadEnvelope` is `{ algorithm: "xchacha20poly1305", nonceHex, ciphertextHex }`: a 32-byte key, a fresh 24-byte nonce per encryption from `getRandomBytes`, and the 16-byte Poly1305 tag appended to the ciphertext. The envelope carries no version field. Format versioning is carried by the AAD label (`...-v1`, `ovumcy-sync-v3` for sync snapshots) and, for sync and partner-share, by the outer `schemaVersion`. A change to the format therefore fails authentication under the old label instead of being parsed ambiguously.

Keys are 32 random bytes held as 64-character lowercase hex strings.

## Inventory

### 1. Local-data at-rest envelope

| Aspect | Detail |
| --- | --- |
| Purpose | Confidentiality and integrity of every on-device health record in SQLite (`encrypted_payload` columns). |
| Algorithm / library | XChaCha20-Poly1305 via `src/security/local-data-crypto.ts`; payload is `JSON.stringify(record)`, stored as the JSON-serialized envelope. |
| Key source | `createLocalDataKeyHex()`: 32 random bytes, generated on first use by `resolveLocalDataKey` (`src/storage/local/sqlite-local-data-key.ts`). |
| Key storage | `expo-secure-store` under `ovumcy.local-data-key`, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` (`src/security/platform-local-data-key-store.native.ts`). On web preview the key is held in memory only. |
| Nonce | Random 24 bytes per write; never derived or reused deliberately. |
| AAD | `ovumcy-local-v1\|<table>\|<row key>`, built by `buildLocalDataAad`. Row key is the `id` value, `"1"` for singleton tables, or, for `day_log` and `symptom` rows, the opaque lookup key: hex SHA-256 of `<namespace>:<local-data key>:<day or id>` (`buildOpaqueLookupKey` in `src/storage/local/sqlite-app-storage.ts`), which is also the row's primary key so the plaintext date or id is not stored. Encrypt and decrypt sites build the identical string. |
| Envelope version | AAD label `ovumcy-local-v1`; no field in the envelope. |
| Rotation / rekey | There is no in-place rotation. When no sampled canary row authenticates under the stored key and at least one well-formed envelope fails authentication (the first row of each encrypted table, widened to up to nine rows of a table when the first does not authenticate), the stored key is not a 32-byte hex key, or a key is absent while encrypted rows exist, `resolveLocalDataKey` deletes every local table in one transaction, then generates a new key and writes it: a deterministic reset, never a crash. An unparseable canary envelope or a SQLite read error never triggers it. |
| Platform note | Native builds use SQLite with this envelope. Web preview uses volatile in-memory storage (`volatile-web-app-storage.ts`), which is not encrypted and is lost on reload. |

Enforcement rows: [Local-data encryption at rest](../../SECURITY.md#local-data-encryption-at-rest).

### 2. Sync envelope

| Aspect | Detail |
| --- | --- |
| Purpose | End-to-end encryption of the sync snapshot before upload, so the server stores ciphertext only. |
| Algorithm / library | XChaCha20-Poly1305 via `encryptSyncPayload` / `decryptSyncPayload` (`src/security/sync-crypto.ts`). The ciphertext uploaded is the base64 of the JSON-serialized envelope; `checksumSHA256` is SHA-256 over those bytes. |
| Key source | Master key: 32 random bytes from `createSyncSecretsRecord`, or recovered from the wrapped key on a new device. |
| Key storage | `SyncSecretsRecord` (master key, device identity, wrapped key, session tokens) as one JSON value in `expo-secure-store` under `ovumcy.sync-secrets`, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. On web preview, memory only. |
| Nonce | Random 24 bytes per upload. |
| AAD | `ovumcy-sync-v3\|<schemaVersion>\|<generation>`, built by `buildSyncPayloadAad` from the blob's `schemaVersion` and `generation`; no device id, so a recovered device with a fresh id opens a snapshot another device uploaded. The sealed generation is what restore's rollback floor compares (see [Restore Freshness](../sync-trust-model.md#restore-freshness)). Restore (`decryptSyncSnapshotPayload`) falls back to `ovumcy-sync-v2\|<schemaVersion>` and then to the legacy `ovumcy-sync-v1\|<deviceID>` built from the local device id, which opens only blobs this device wrote earlier; neither fallback seals a generation, and the next upload rewrites the blob under v3. Before a phrase replaces the phone's key, `isSnapshotSealedWithKey` tells a v1 blob of another device from one under another key by the fixed first plaintext bytes, without the tag; it returns only yes or no. |
| Envelope version | AAD label `ovumcy-sync-v3` (`ovumcy-sync-v2` and `ovumcy-sync-v1` read-only fallbacks); outer `schemaVersion` (currently 5; versions 1 to 4 are still read and upgraded, anything else is refused). |
| Rotation / rekey | Setting up sync again (`src/sync/sync-setup-service.ts`) generates a new master key, device identity and recovery phrase; the next upload encrypts under the new key. There is no re-encryption of an existing remote blob under a rotated key. |

Enforcement: the test matrix has no row for the sync envelope; its behaviour is covered by [src/security/sync-crypto.test.ts](../../src/security/sync-crypto.test.ts) and [src/sync/sync-client-service.test.ts](../../src/sync/sync-client-service.test.ts). The generic AEAD properties are pinned under [Local-data encryption at rest](../../SECURITY.md#local-data-encryption-at-rest).

### 3. Partner-share envelope

| Aspect | Detail |
| --- | --- |
| Purpose | Owner-to-partner read-only projection, opaque to the managed cloud. |
| Algorithm / library | XChaCha20-Poly1305 via `src/security/partner-share-crypto.ts`; envelope JSON is base64-encoded into `ciphertextBase64`; `checksumSHA256` is HMAC-SHA256 over the plaintext payload under a subkey derived from `K_grant` (`HKDF(K_grant, salt "ovumcy-partner-share-digest-v1", info "ovumcy-partner-share-payload-digest-v1")`, a separate key from the AEAD key), so the managed cloud, which stores the field, cannot confirm a guessed payload by hashing it. It is re-checked after decryption, and no other form is accepted. The payload is padded with trailing spaces to a stepped size before both ([Partner-Share Payload Digest](../sync-trust-model.md#partner-share-payload-digest-and-summary-snapshot)). |
| Key source | Two-step derivation, both HKDF-SHA256: `K_invite = HKDF(IKM invite secret, salt "ovumcy-partner-share-v2", info "ovumcy-partner-share-v2\|<invite token>")`, then `K_grant = HKDF(K_invite, salt "ovumcy-partner-share-grant-v1", info "<grantID>\|<ownerAccountID>\|<sourceInviteID>")`. The invite secret is 32 CSPRNG bytes generated on the owner device and carried only in the invite link's fragment (`#k=<64 hex>`), appended only to a link on the app's own pinned bases, so the managed cloud, which knows the token and the grant context, cannot derive either key. Projections are encrypted under `K_grant`. The invite token must be at least 22 characters after trimming; a missing or malformed secret and empty context fields are refused. |
| Key storage | `PartnerShareSecretsRecord` (grant keys, pending invite keys, consumed-invite markers, generation counters, and per grant the fingerprint of the last pushed content: HMAC-SHA256 truncated to 128 bits under `HKDF(K_grant, salt "ovumcy-partner-share-fingerprint-v1", info "ovumcy-partner-share-content-fingerprint-v1")`, never sent) in `expo-secure-store` under `ovumcy.partner-share-secrets-v2`, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`; memory only on web preview. The retired `ovumcy.partner-share-secrets` entry (token-only keys) is never read and is deleted on first access and by every clear. The invite secret itself is not persisted: the owner keeps only `K_invite` under the pending invite keys until the grant is reconciled, and the partner holds the secret in memory with the token until accept, then discards `K_invite` as soon as `K_grant` is derived. |
| Nonce | Random 24 bytes per upload. |
| AAD | `ovumcy-partner-share-v1\|<grantID>\|<accessLevel>\|<schemaVersion>`. After decryption the inner payload's `grantID` and `accessLevel` must equal the envelope's, and `generation` must be an integer at or above the initial generation. |
| Envelope version | AAD label `ovumcy-partner-share-v1` plus `PARTNER_SHARE_SCHEMA_VERSION`; a mismatching `schemaVersion` is refused. |
| Rotation / rekey | Invite key to grant key rotation at accept time; `consumedInviteIDs` prevents a second grant from being keyed from the same invite. A new grant derives a new key. Freshness is protected by a monotonic owner `generation` inside the encrypted payload and a partner-side last-seen marker scoped to the invite it was seen under (a re-share under a reused grant id starts a new floor). |

Enforcement rows: [Partner-share crypto and projection privacy](../../SECURITY.md#partner-share-crypto-and-projection-privacy). Rotation and replay rationale: [Partner-Share Key Rotation](../sync-trust-model.md#partner-share-key-rotation).

### 4. Recovery phrase and key derivation

| Aspect | Detail |
| --- | --- |
| Purpose | Backs up the sync master key so a new device can recover it. Covered by [src/security/sync-crypto.test.ts](../../src/security/sync-crypto.test.ts); the test matrix has no row for it. |
| Algorithm / library | 16 random bytes encoded as a 12-word BIP-39 English mnemonic (`@scure/bip39`). Wrapping key = `HKDF-SHA256(BIP-39 seed, no salt, info "ovumcy-sync-wrap", 32 bytes)`. The master key is wrapped with XChaCha20-Poly1305. The only stretching is the BIP-39 seed derivation itself (PBKDF2-HMAC-SHA512, 2048 rounds, inside `@scure/bip39`); the app chooses no KDF parameters of its own, and the phrase carries 128 bits of entropy. |
| Key source | The phrase is generated on device and shown to the user. It is not written to SecureStore or SQLite; it stays in screen state until acknowledged, and the optional recovery-phrase export writes it to a transient `ovumcy-private-export-*` file that follows the [export artifact cleanup](../../SECURITY.md#export-and-import-artifact-cleanup) lifecycle. |
| Key storage | The wrapped key metadata (`algorithm`, `kdf: "bip39_seed_hkdf_sha256"`, `mnemonicWordCount`, `wrapNonceHex`, `wrappedMasterKeyHex`, `phraseFingerprintHex`) is part of `SyncSecretsRecord` and is uploaded to the sync server where the backend supports recovery-key storage. |
| Nonce | Random 24 bytes per wrap. |
| AAD | `ovumcy-sync-wrap-v1\|<phraseFingerprintHex>\|<mnemonicWordCount>`. The fingerprint is `HKDF-SHA256(seed, info "ovumcy-sync-fingerprint", 8 bytes)` and is compared before the unwrap attempt. |
| Envelope version | `ovumcy-sync-wrap-v1` label; unwrap refuses metadata whose `algorithm`, `kdf` or word count differ from the single supported value. |
| Rotation / rekey | A new phrase is created only when sync keys are created again; the old wrapped key stays valid for the old master key. Regenerating keys when sync secrets already exist sits behind a confirm dialog and device authentication (see [Sensitive-action re-authentication](../../SECURITY.md#sensitive-action-re-authentication)). The phrase shown at first-time setup, and its export while still on screen, are not behind a separate challenge. |

### 5. Entitlement token signature verification

| Aspect | Detail |
| --- | --- |
| Purpose | Verify a managed-cloud signed entitlement token before any claim is trusted. Verification only; the app never signs. |
| Algorithm / library | Compact JWS, `alg` must be `MLDSA65-Ed25519` (`EdDSA` and every other value is refused, so a stripped classical token cannot pass). The signature is RFC 10073 `id-MLDSA65-Ed25519-SHA512` with an empty application ctx: both components sign M' = `"CompositeAlgorithmSignatures2025"` ‖ `"COMPSIG-MLDSA65-Ed25519-SHA512"` ‖ `0x00` ‖ SHA-512(`<header>.<payload>` as received), ML-DSA-65 with the label as its FIPS 204 context. The segment is `mldsa65_sig (3309 B) ‖ ed25519_sig (64 B)`; the token is valid only when BOTH verify (`src/security/composite-mldsa65-ed25519.ts`), so a flaw in one library alone cannot accept a forgery. `@noble/post-quantum` is pinned exactly and is not independently audited; a wrong reject fails closed to the billing snapshot, and the RFC 10073 Appendix E vector pins the construction against an independent implementation. Claims checked: `iss = "ovumcy-managed"`, `aud = "ovumcy-app"`, non-empty `sub` (and equal to the active session when `expectedSub` is supplied), numeric `exp` strictly after now, string-array `entitlements`. Every failure returns `{ valid: false, reason }` without throwing. |
| Key source | Composite public keys by `kid` (unpadded base64url of `mldsa65_pk (1952 B) ‖ ed25519_pk (32 B)`; kid = hex of the first 8 bytes of SHA-256 over those 1984 bytes) from `EXPO_PUBLIC_ENTITLEMENT_PUBKEYS`, falling back to the embedded map in `src/security/entitlement-token.ts`. The embedded entry is a test placeholder; `scripts/verify-entitlement-pubkeys.mjs` fails production builds that would ship it. |
| Key storage | Public keys are build-time constants, not secrets. The token itself (~4.8 KB) is cached in `expo-secure-store`, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, in chunks of at most 1800 characters under `ovumcy.entitlement-token.<n>` with the chunk count under `ovumcy.entitlement-token`, written last, so no value approaches the ~2 KB limit some iOS keychain releases enforced. A torn write reads back as a token whose signature fails, which counts as no token. |
| Nonce / AAD | Not applicable (signature, not AEAD). |
| Envelope version | JWS header `alg` and `kid`; an unknown `kid` is refused. |
| Rotation | Ship two `kid` entries (current and next), let the signer move to the next, retire the old one in a later release. |
| Scope | The gate is built on the production premium-features path (`loadManagedPremiumFeaturesForCurrentSession`, `settings-state-service`), but it is inert until the managed cloud issues tokens: with no fetched or cached token it falls back to the managed billing snapshot, which decides premium today. Verification is bypassable by a forked client by design. See the Accepted Residual Risks and the *Policy / Planned* list in [SECURITY.md](../../SECURITY.md). |

Enforcement rows: [Signed entitlement-token verification](../../SECURITY.md#signed-entitlement-token-verification-purely-local-premium).

### 6. TOTP

The app performs no TOTP computation. There is no HMAC-SHA1 or code-generation code and no TOTP library in the dependency list. The sync server generates the shared secret and validates codes. Client-side behaviour is limited to:

- receiving `secretBase32` and the `otpauth://` provisioning URI once at enrollment (`src/sync/sync-totp-service.ts`) for display, QR handoff, and a one-tap `otpauth://` handoff to an authenticator app on the same device (a link the app builds from that secret; the server URI is never opened; `src/security/totp-authenticator-handoff.ts`);
- submitting the six-digit code the user types: with the challenge id on login, alone on enable, and with the current password on disable;
- not persisting the secret or codes in SecureStore or local storage.

Server-side secret storage and replay protection are described in [two-factor.md](../two-factor.md). Client validation rows: [Client TOTP validation, challenge, and replay handling](../../SECURITY.md#client-totp-validation-challenge-and-replay-handling).

### 7. Protocol v2 primitives, not used yet

`src/security/protocol-v2-*.ts` holds the keys, signatures and key sealing of the [target protocol](protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md#part-2-target-protocol-v2): Ed25519 signing and strict verification (`@noble/curves`), HPKE with X-Wing (`@noble/post-quantum`, which has no independent audit, with the RFC 9180 key schedule on `@noble/hashes`), the reader and writer of signed JSON, the signed device registry with its key deliveries (`protocol-v2-registry*.ts`, `protocol-v2-key-delivery.ts`; device names are sealed with XChaCha20-Poly1305 and padded to one size), and the v5 backup envelope (`protocol-v2-backup-envelope.ts`: XChaCha20-Poly1305 with the header as associated data, Padmé padding, and the author's signature over the state head). No screen or service imports them, so nothing the app stores or sends uses them. `src/security/device-keys.ts`, equally unused, creates this device's signing and sealing keys; `src/security/device-key-store.ts` keeps their two seeds in the secure-storage entry `ovumcy.device-keys-v2`, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, together with the trusted registry entry and the epoch keys. `src/sync/device-registry-state.ts`, unused as well, keeps the registry itself in the encrypted local database. The app already calls that store to delete the entry: on "Clear local data", account deletion, a changed sync mode or server, and new sync keys. The library comparison is [EV-0013](evidence/runs/EV-0013-protocol-v2-library-review.md); the vectors are in [test-vectors](test-vectors/README.md).

`src/security/opaque-key-stretching.ts`, unused as well, is the key stretching of the [sign-in without sending the password](protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md#261-sign-in-with-a-password): scrypt (RFC 7914) with the parameters of a numbered profile. On Android the local module `modules/ovumcy-scrypt` calls the bundled Conscrypt, away from the JavaScript thread; on web it is `@noble/hashes`; iOS has none yet and reports it as unavailable. Too little memory is an error of its own. The copies of the input that this code makes are overwritten after use, and the caller has to do the same with its input and the result; the copies that Conscrypt makes inside, and the returned array on the Java side, stay until the garbage collector takes them.

The client half of the sign-in that keeps the password on the device is in use towards a self-hosted sync server, for registration, sign-in and every action that asks for the password; Ovumcy Cloud still gets the password. It is `src/security/opaque-protocol.ts` (OPAQUE-3DH of RFC 9807 on P-256, HKDF, HMAC and SHA-256 of `@noble/curves` and `@noble/hashes`) and `src/security/opaque-sign-in.ts` (the labels, the proof header and the authenticated answer of a password change). The project wrote it itself, and nobody outside the project has reviewed it. `src/security/opaque-password-rules.ts` holds the rules for a new password and the type of one that passed them, the only type that a new record is made from; `src/security/common-passwords.json` is the servers' list of common passwords. The rules are in use for both servers: every place that sets an account password checks it with them, through `src/sync/new-password-check.ts`. `src/sync/password-proof.ts` carries the steps over the network: it starts once more by itself after the server's `proof_expired`, except for a registration, a reset, a password change, the deletion of the account and the cancelling of a reset, and repeats nothing else. It looks right before the action whether the caller still wants it. The byte arrays with secrets that these files hold are overwritten when a step ends, fails or is given up; the copies that the curve library makes for itself, of the password too, stay until the garbage collector takes them. The typed password is a string and the library computes with big integers, and JavaScript can overwrite neither. It promises no constant time either.

### 8. Randomness source

Security-relevant randomness comes from `getRandomBytes` of `expo-crypto`, the platform CSPRNG, imported in `src/security/payload-crypto.ts` and `src/security/sync-crypto.ts` (and in the unused modules of item 7). It supplies every AEAD nonce, the local-data key, the sync master key and device id, and the recovery-phrase entropy. Non-secret record ids (pregnancy, postpartum, screening, contraction sessions) use `crypto.randomUUID()`, with a time-and-counter fallback where it is unavailable; they are identifiers, not key material. `Math.random` does not appear anywhere under `src/`.

## Post-Quantum Posture

The threat that matters today is *record now, decrypt later*: traffic captured now and broken once a cryptographically relevant quantum computer exists. It affects public-key key exchange and long-lived signatures. Server authentication is safe from it, because forging a certificate later does not unlock a session recorded earlier. Symmetric primitives are not broken by Shor's algorithm; Grover's search at most halves their key strength.

| Operation | Post-quantum status | Detail |
| --- | --- | --- |
| Entitlement token signature (item 5) | Hybrid | ML-DSA-65 + Ed25519 composite (RFC 10073 `id-MLDSA65-Ed25519-SHA512`); both halves must verify, so a forgery needs both broken. |
| TLS key exchange, Android | Hybrid when the server agrees | Bundled Conscrypt (`plugins/withAndroidConscryptProvider.js`) is the first JCA provider and offers X25519MLKEM768 on every supported Android version. Connections opened before `Application.onCreate`, and WebView (Chromium's own stack), are outside it. |
| TLS key exchange, iOS 26 and later | Hybrid when the server agrees | The system TLS stack (URLSession) offers X25519MLKEM768 by default. |
| TLS key exchange, iOS before 26 | Classical | X25519/ECDHE only; the platform offers no hybrid group and the app adds no TLS stack of its own. Accepted until those releases age out. |
| TLS key exchange, web builds | Browser's choice | Browser TLS, outside the app. |
| TLS server authentication and pins | Classical | WebPKI certificates (RSA/ECDSA) chaining to the pinned ISRG roots. Not exposed to record-now-decrypt-later; it moves when the WebPKI does. |
| Local-data, sync, partner-share envelopes; recovery wrap (items 1–4) | Symmetric only | XChaCha20-Poly1305 with 256-bit keys, HKDF-SHA256, SHA-256. No public-key exchange: the partner invite secret travels in the link fragment, never through the server. The recovery phrase carries 128 bits of entropy, the narrowest margin under a Grover-style search. |

The hybrid TLS groups are offered, not required: a server or middlebox without them negotiates a classical group, and the connection still succeeds. Whether a release actually negotiates X25519MLKEM768 against the managed host is a pre-release check (the `OvumcyPqProbe` line in [sync-trust-model.md](../sync-trust-model.md#pre-release-checklist)).

## Related Non-Cryptographic Secret Handling

- Managed session and refresh tokens live inside `SyncSecretsRecord` (item 2).
- `src/security/cert-pin-store.ts` defines a store for pinned certificate fingerprints, but no production code wires it to a storage backend and pinning is not enforced at runtime; see [sync-trust-model.md](../sync-trust-model.md).
- `keychainAccessible` is an iOS Keychain option; its value is the same for every store listed above.
