# Cryptographic Protocol Specification

_Part of the [Ovumcy security policy](../../../SECURITY.md). Companion documents: [THREAT_MODEL.md](THREAT_MODEL.md), [DATA_FLOW_MAP.md](DATA_FLOW_MAP.md), [DATA_INVENTORY.csv](DATA_INVENTORY.csv), [REMEDIATION_ROADMAP.md](REMEDIATION_ROADMAP.md)._

This document specifies the sync, recovery and partner-share protocol between the Ovumcy app, the sync server (`ovumcy-sync-community`, self-hosted or hosted) and the hosted account service (Ovumcy Cloud). Part 1 describes the protocol as built at the baseline revisions below. Part 2 specifies the target protocol (v2) that the hardening stages implement. Part 3 is the migration plan.

It is a design document written by the project. It is not an independent audit, a certification, or a statement of compliance with any standard. Statements about current behaviour are read from source at the baseline revisions; a statement in Part 2 is a design target until the stage that implements it lands with its tests.

## Baseline

| Component | Revision |
| --- | --- |
| ovumcy-app | `49a07c88` |
| ovumcy-sync-community | `2d54399` (API version 0.4.6) |
| Ovumcy Cloud account service | `79a8761` |

Parts 2 and 3 were checked again on 2026-12-27 against ovumcy-app `9ec74bd8`, ovumcy-sync-community `0397429` and the account service at `fa9340f`. Section 1.8 lists where v1 differs from the baseline at those revisions.

Terms:

- **Operator**: whoever runs a server, including its database, environment and TLS terminator. For the hosted product the same operator runs both the sync server and the account service.
- **Master key**: the 32-byte key that encrypts the sync snapshot.
- **Recovery phrase**: the 12-word BIP-39 phrase that wraps the master key for recovery on a new device.
- **Recovery code**: a separate 128-bit server-account secret used to reset a password. It has no role in encryption.

## Part 1: Current protocol (v1)

### 1.1 Primitives

| Purpose | Primitive | Library |
| --- | --- | --- |
| Every AEAD (local rows, sync snapshot, recovery wrap, partner projection) | XChaCha20-Poly1305, 32-byte key, random 24-byte nonce, 16-byte tag | `@noble/ciphers` |
| Key derivation | HKDF-SHA256 | `@noble/hashes` |
| Hashes, checksums | SHA-256; HMAC-SHA256 for the partner digest | `@noble/hashes` |
| Recovery phrase | BIP-39, 128-bit entropy, 12 English words; seed by PBKDF2-HMAC-SHA512, 2048 iterations, empty passphrase | `@scure/bip39` |
| Entitlement token verification | Composite ML-DSA-65 + Ed25519 (RFC 10073, `id-MLDSA65-Ed25519-SHA512`) | `@noble/post-quantum`, `@noble/curves` |
| Randomness | Platform CSPRNG | `expo-crypto` |

The app has no signing key of its own and no asymmetric key agreement. Every key below is symmetric.

### 1.2 Keys

| Key | Generated | Stored | Leaves the device |
| --- | --- | --- | --- |
| Local-data key | first launch, 32 random bytes | OS secure storage, this-device-only | never |
| Master key | sync setup, 32 random bytes | OS secure storage, this-device-only | only wrapped under the recovery phrase |
| Recovery phrase | sync setup, 16 random bytes of entropy | not stored; shown once | never |
| Wrapping key | `HKDF-SHA256(IKM = BIP-39 seed, salt = none, info = "ovumcy-sync-wrap", L = 32)` | derived on use | never |
| Phrase fingerprint | `HKDF-SHA256(IKM = BIP-39 seed, salt = none, info = "ovumcy-sync-fingerprint", L = 8)` | in the recovery package | yes, as package metadata |
| Device id | 16 random bytes | secure storage | yes, in the device registry |
| Device secret (`deviceSecretHex`) | 32 random bytes | secure storage | never; no code reads it (removed since, see 1.8 and decision DEC-3) |
| Partner invite secret `S` | 32 random bytes per invite | not stored after the link is built | only in the invite link fragment |
| `K_invite`, `K_grant` | HKDF, see 1.5 | secure storage | never |

The master key is used directly as the snapshot AEAD key; no subkey is derived from it.

### 1.3 Domain-separation strings (v1)

| String | Kind | Use |
| --- | --- | --- |
| `ovumcy-local-v1\|<table>\|<rowKey>` | AAD | local row envelope |
| `<namespace>:<localDataKeyHex>:<value>`, namespace `day_log` or `symptom` | SHA-256 preimage | opaque local row key |
| `ovumcy-sync-v3\|<schemaVersion>\|<generation>` | AAD | sync snapshot (written) |
| `ovumcy-sync-v2\|<schemaVersion>` | AAD | sync snapshot, legacy, read only |
| `ovumcy-sync-v1\|<deviceID>` | AAD | sync snapshot, legacy, read only |
| `ovumcy-sync-wrap` | HKDF info | wrapping key |
| `ovumcy-sync-fingerprint` | HKDF info | phrase fingerprint |
| `ovumcy-sync-wrap-v1\|<phraseFingerprintHex>\|<mnemonicWordCount>` | AAD | recovery wrap |
| `ovumcy-partner-share-v2` | HKDF salt; info prefix `ovumcy-partner-share-v2\|<inviteToken>` | `K_invite` |
| `ovumcy-partner-share-grant-v1` | HKDF salt; info `<grantID>\|<ownerAccountID>\|<sourceInviteID>` | `K_grant` |
| `ovumcy-partner-share-v1\|<grantID>\|<accessLevel>\|<schemaVersion>` | AAD | partner projection |
| `ovumcy-partner-share-digest-v1` / `ovumcy-partner-share-payload-digest-v1` | HKDF salt / info | partner digest key |
| `ovumcy-partner-share-fingerprint-v1` / `ovumcy-partner-share-content-fingerprint-v1` | HKDF salt / info | key of the on-device push fingerprint, never sent |
| `CompositeAlgorithmSignatures2025`, `COMPSIG-MLDSA65-Ed25519-SHA512` | RFC 10073 prefix and label | entitlement token |
| `ovumcy-managed` / `ovumcy-app` | JWT `iss` / `aud` | entitlement token |

Server-side field encryption (TOTP secrets and, on Ovumcy Cloud, retained store purchase tokens) uses AES-256-GCM under a key derived by HKDF from an operator-held environment key, with per-service salt and info labels. That key is the operator's, so this encryption protects against database-only exposure, not against the operator.

### 1.4 Objects

**Envelope.** `{ "algorithm": "xchacha20poly1305", "nonceHex": <48 hex>, "ciphertextHex": <hex of ciphertext ‖ tag> }`. No version field, no length prefix, no padding. The version is carried by the AAD label and the outer `schemaVersion`.

**Sync blob.** The plaintext is `JSON.stringify(snapshot)` of the whole local database (snapshot schema version 5; versions 1 to 4 are still decoded). The envelope JSON is UTF-8 encoded and sent as `ciphertext_base64`. `PUT /sync/blob` carries `schema_version`, `generation`, `checksum_sha256` (unkeyed SHA-256 of the envelope bytes), `ciphertext_base64` and an optional `expected_generation`. The server keeps one blob per account. The AAD binds the schema version and generation only, not an account or a device.

**Generation.** Wall-clock milliseconds chosen by the uploading device: `max(now, floor + 1)`, raised above a probed remote generation that is at most 15 minutes ahead. The server accepts a generation strictly greater than the stored one and at most 15 minutes ahead of its own clock. `expected_generation` is an optional compare-and-swap; `0` means "create only if absent".

**Rollback floor.** Each device stores the highest generation it has uploaded or restored, inside its encrypted local preferences. Restore asks for confirmation when the sealed generation is below the floor or the blob is a legacy format with no sealed generation. The floor is reset when the account or the endpoint changes, and on recovery.

**Recovery package.** `{ algorithm: "xchacha20poly1305", kdf: "bip39_seed_hkdf_sha256", mnemonic_word_count: 12, wrap_nonce_hex, wrapped_master_key_hex, phrase_fingerprint_hex }`. The server validates the shape only. The fingerprint is checked before the AEAD is attempted.

**Device registry.** `POST /sync/devices { device_id, device_label }`. The label is user-entered plaintext. The server stores the rows and is the only authority over which devices exist; a session binds to the first device id it attaches. Removing a device revokes the sessions bound to it.

**Partner projection.** Plaintext `{ schemaVersion: 1, generatedAt, generation, accessLevel, ownerAccountID, grantID, profile, dayLogs, symptomRecords, summarySnapshot? }`, padded with trailing spaces to 4, 8, 16, 32, 64, 128, 256, 512 or 760 KiB (a longer one is not padded), sealed under `K_grant`; uploaded with `schema_version`, an HMAC digest as `checksum_sha256`, `ciphertext_base64`, `ciphertext_size` and `source_invite_id`.

**Entitlement token.** Compact JWS, `alg` `MLDSA65-Ed25519`, claims `iss`, `aud`, `sub` (the account id), `iat`, `exp` (24 hours), `entitlements`. Release builds trust only keys provided at build time. The token unlocks local premium features; it is not a data-protection control.

### 1.5 Flows

**Setup.** The device generates the phrase, the master key and a device id, wraps the master key, and shows the phrase once. Self-hosted: register or sign in with login and password, read capabilities, attach the device and, on registration, upload the package with a password step-up. Ovumcy Cloud: register with a password (the service draws the sign-in Account ID), then for each sync call obtain a sync-server session from the account service, which mints it over its bridge to the sync server.

**Upload.** Build the snapshot, choose the generation, encrypt, checksum, read capabilities, make sure the package is current, then `PUT /sync/blob` or, when the package changes, `PUT /sync/rekey` (package and blob in one transaction, `expected_generation` required).

**Restore and new device.** Sign in (password, plus TOTP when enrolled), fetch the package, derive the wrapping key from the typed phrase, check the fingerprint, unwrap, attach a new device id, fetch and decrypt the blob. The phrase never leaves the device.

**Phrase change.** Self-hosted key regeneration creates a new master key and phrase and re-uploads through `/sync/rekey`. On Ovumcy Cloud a phrase change replaces the recovery package through the account service, with a compare-and-swap on the expected fingerprint. Neither path has key epochs.

**Password reset.** Login plus recovery code yields a 30-minute reset token; the reset sets a new password, rotates the recovery code, turns TOTP off and revokes every session. Encryption keys are untouched.

**Authentication.** The password is sent in the TLS-protected request body and hashed by the server with bcrypt (cost 12). There is no PAKE. TOTP (RFC 6238, SHA-1, 6 digits, 30 s) is verified server-side against a secret the server can decrypt. Sessions are random bearer tokens stored as SHA-256.

**Partner share.** The owner asks the account service for an invite, derives `K_invite = HKDF(S, salt = "ovumcy-partner-share-v2", info = "ovumcy-partner-share-v2|" ‖ token)` and shares `https://invite.ovumcy.cloud/backup-sync?invite_token=<token>#k=<S>`. The partner (signed in or as a guest) accepts with the token, receives the grant `(grantID, ownerAccountID, sourceInviteID)` and derives `K_grant`. The owner derives the same key when it sees the grant, uploads projections under it, and refuses a second grant on the same invite. Revocation deletes the owner's key; past projections stay readable to the partner.

### 1.6 Version negotiation (v1)

`GET /sync/capabilities` returns `mode, sync_enabled, premium_active, recovery_supported, push_supported, portal_supported, advanced_cloud_insights, max_devices, max_blob_bytes` and, on newer servers, `atomic_rekey` and `blob_create_if_absent`. It has no protocol version and no cipher-suite field. Features are negotiated by the presence of flags that the server asserts. The client refuses a snapshot schema newer than it knows and any unknown package algorithm, KDF or word count. It still reads the v2 and v1 snapshot AAD labels and the legacy unkeyed partner digest.

### 1.7 Security properties at baseline

| Property | State |
| --- | --- |
| Confidentiality of health data against the server | Provided: the server stores ciphertext and a wrapped key only. |
| Integrity of a single blob | Provided by the AEAD under the master key. |
| Authorization of devices | Server-asserted. No device holds a key the server cannot imitate. |
| Master-key rotation | Not provided. |
| Rollback protection | Partial: per-device floor and generation in the AAD; none on a device with no floor. |
| Fork (split-view) detection | Not provided. |
| Metadata minimisation | Partial: no IP address or User-Agent stored by the services; blob size, upload times, device labels and account linkage remain visible. |
| Password secrecy from the server | Not provided: the server sees the password at each sign-in. |
| Operator-proof second factor | Not provided: the operator can read TOTP secrets. |
| Unlinkability of payment and storage | Not provided on Ovumcy Cloud: one account id joins them. |
| Release verifiability | Server images are signed with provenance and SBOM; the app build is not reproducible; the hosted service cannot be verified by users. |

### 1.8 Changes since the baseline

| Section | Change |
| --- | --- |
| 1.2 | `deviceSecretHex` is removed ahead of the switch-on. New records do not hold it; a record of an earlier build is read without it and loses it at its next write. No build has ever read the value, so an earlier build accepts a record without it. |
| 1.4 | `PUT /sync/blob` requires `expected_generation` (sync server, after 0.4.7, not in a release yet). |
| 1.5, password reset | On an account with TOTP, a reset without a current TOTP code is held for 48 hours by default and can be cancelled from a signed-in device. With a code it applies at once and TOTP stays on. |
| 1.5, phrase change | On Ovumcy Cloud the package changes only through the bridge. The sync server refuses a changed package sent from a hosted session. |
| 1.5, restore | Entering the phrase on another device leaves the existing devices connected. A hosted sign-in attaches no device row; a recovery does. The device id is renewed on recovery and on a change of account, so server rows do not list the account's devices reliably. |

## Part 2: Target protocol (v2)

### 2.1 Goals and invariants

The v2 protocol keeps every v1 confidentiality property and adds integrity and authorization properties that hold against a malicious operator. Each invariant names the stage that establishes it (see [REMEDIATION_ROADMAP.md](REMEDIATION_ROADMAP.md)).

| Id | Invariant | Stage |
| --- | --- | --- |
| INV-1 | The server never holds a key, phrase or plaintext that decrypts health data. | v1, kept |
| INV-2 | A device is authorized only by a signature from an already-authorized device or from the recovery key. Server rows are not an authority. | D |
| INV-3 | A revoked device and a holder of a superseded recovery phrase receive no key of any later epoch. A device that the revoked one let in, or a phrase that it set, is a recipient of its own; the removal asks about both ("Removing a device" in 2.5). | R |
| INV-4 | Every snapshot is signed by an authorized device, names its predecessor, and carries a strictly increasing counter. A device never accepts a state older than the newest it has verified. | C |
| INV-5 | Two devices that exchange checkpoints detect any divergence of the history they were shown. | F |
| INV-6 | Ciphertext length reveals the snapshot size only to within the padding bucket; no server-visible field carries wall-clock time chosen by the client or a user-entered label. | M |
| INV-7 | Every hash or KDF input is domain-separated and keyed where it covers secret or low-entropy data; the one exception is `recovery_key_id` (section 2.5), an unkeyed tag that is safe only because the phrase has 128 bits of entropy. No unused secret is generated or stored. | H |
| INV-8 | The password never reaches the server; whoever holds the server's database and its key can only guess it, one run of the key stretching a guess. A server-side account compromise cannot authorize a device, rotate an epoch or replace a recovery package. | A (with D, R) |
| INV-9 | The party that sees the payment cannot link it to the storage account, and the storage server cannot learn the payment identity. | U |
| INV-10 | A client never silently downgrades: a protocol version or security feature it has seen in use for an account is required from then on. | all |

Non-goals: preventing the operator from withholding or deleting data (availability), hiding that an account exists or when it syncs at coarse granularity, and protecting data that a device or phrase holder legitimately had before it was revoked, and moving a v1 backup to v2 (DEC-8).

### 2.2 Primitives (v2)

| Purpose | Choice | Status |
| --- | --- | --- |
| AEAD | XChaCha20-Poly1305 (unchanged) | in use |
| KDF, MAC | HKDF-SHA256, HMAC-SHA256 | in use |
| Device and recovery signatures | Ed25519 (RFC 8032), strict verification: a non-canonical encoding of a key or signature and a public key of small order are refused; the app checks the cofactored equation, so a verifier without the cofactor (Go's `crypto/ed25519`) refuses some signatures that only a dishonest signer can make | implemented, not used yet (EV-0013, EV-0014) |
| Key delivery to devices and to the recovery key (`kem_suite` 1) | HPKE (RFC 9180) base mode with the X-Wing KEM (ML-KEM-768 combined with X25519; an Internet-Draft, not an RFC, pinned to draft-connolly-cfrg-xwing-kem-11), `HKDF-SHA256`, `ChaCha20Poly1305`; HPKE ids `0x647a`, `0x0001`, `0x0003`; each delivery is also signed by the sending device | implemented, not used yet; the X-Wing library has no independent audit (EV-0013, EV-0014) |
| Password authentication | OPAQUE-3DH (RFC 9807) with P256-SHA256 (RFC 9497), HKDF-SHA-256, HMAC-SHA-256 and SHA-256; key stretching by scrypt (RFC 7914), profile 1 of section 2.6.1 | implemented in the sync server, the account service and the app; the app uses it towards a self-hosted server only; protocol code written by the project, no independent review |
| Unlinkable entitlement | Privacy Pass (RFC 9576, 9577, 9578), publicly verifiable token type `0x0002` (blind RSA, RFC 9474) | candidate; Ovumcy Cloud issues, sync server verifies |
| Padding | Padmé (section 2.5) | implemented, not used yet |
| Signed JSON | the signature covers the exact bytes that are sent and stored (section 2.5) | new |

No custom primitive is introduced. A library moves from "candidate" to "in use" only after its review status (published third-party audits, conformance to the RFC test vectors, maintenance, React Native support) is recorded in the evidence register. A candidate without a published third-party audit is recorded as such.

Post-quantum position:

- v1 wraps the master key symmetrically, so a stored v1 backup does not depend on elliptic curves. An X25519-only delivery would have made stored v2 backups weaker than that against an attacker who copies them now and has a quantum computer later. The combined KEM avoids it: opening a delivery needs both ML-KEM-768 and X25519 to be broken.
- Device and recovery signatures are classical (Ed25519). Forging one needs a quantum computer while the account is in use; an old copy gains nothing from it.
- The entitlement signature stays post-quantum.
- The recovery phrase keeps its 128-bit entropy.

### 2.3 Key hierarchy

```
recovery phrase (BIP-39, 128-bit)
  seed = BIP-39 seed (PBKDF2-HMAC-SHA512, 2048)
    recovery_sig_sk  = Ed25519 seed  HKDF(seed, salt="ovumcy/v2", info="ovumcy/v2/recovery-sig")
    recovery_kem_sk  = X-Wing seed   HKDF(seed, salt="ovumcy/v2", info="ovumcy/v2/recovery-kem")

device (per install)
  device_sig_sk  Ed25519, random
  device_kem_sk  X-Wing seed, random

epoch key K_e (32 random bytes, one per epoch)
  K_blob   = HKDF(K_e, salt=scope_id, info="ovumcy/v2/blob")
  K_label  = HKDF(K_e, salt=scope_id, info="ovumcy/v2/device-label")
  epoch_key_commit = HKDF(K_e, salt=scope_id, info="ovumcy/v2/epoch-key-commit" ‖ u32 epoch)   public
```

Every value above is 32 bytes; an X-Wing public key is 1216 bytes and its ciphertext 1120 bytes. Devices hold the recovery public keys only. A device can therefore seal a new epoch key to the recovery key without knowing the phrase, and a revoked device that kept a public key learns nothing from it. `scope_id` is 16 random bytes chosen at genesis; it names the account's cryptographic state independently of any server account id. A start-over (section 2.5) draws a new one.

### 2.4 Domain-separation table (v2)

Every label is ASCII, prefixed `ovumcy/v2/`, and used for exactly one purpose. A label is never reused across primitives.

| Label | Primitive | Input bound |
| --- | --- | --- |
| `ovumcy/v2/recovery-sig` | HKDF info | recovery signing seed |
| `ovumcy/v2/recovery-kem` | HKDF info | recovery KEM seed |
| `ovumcy/v2/blob` | HKDF info | snapshot key from `K_e` |
| `ovumcy/v2/device-label` | HKDF info | device label key from `K_e` |
| `ovumcy/v2/epoch-key-commit` | HKDF info | commitment to `K_e` in a registry entry; followed by `epoch` |
| `ovumcy/v2/local-lookup` | HKDF info | HMAC key for opaque local row keys (replaces the v1 SHA-256 preimage) |
| `ovumcy/v2/blob-aad` | AEAD AAD prefix | blob header |
| `ovumcy/v2/head` | SHA-256 prefix | state head |
| `ovumcy/v2/blob-sig` | Ed25519 message prefix | snapshot signature over the head |
| `ovumcy/v2/registry-sig` | Ed25519 message prefix | registry entry |
| `ovumcy/v2/registry-hash` | SHA-256 prefix | registry entry hash |
| `ovumcy/v2/checkpoint-sig` | Ed25519 message prefix | checkpoint |
| `ovumcy/v2/epoch-delivery` | HPKE `info` prefix | device key delivery; followed by `scope_id ‖ epoch ‖ recipient_id` |
| `ovumcy/v2/recovery-package` | HPKE `info` prefix | epoch key sealed to the recovery key; followed by `scope_id ‖ epoch` |
| `ovumcy/v2/epoch-delivery-sig` | Ed25519 message prefix | signature over a delivery |
| `ovumcy/v2/package-replace-sig` | Ed25519 message prefix | replacement of the recovery package without an entry; followed by `scope_id ‖ entry_hash` and the SHA-256 of the replaced and of the new package body |
| `ovumcy/v2/label-aad` | AEAD AAD prefix | encrypted device label, bound to `scope_id ‖ device_id` |
| `ovumcy/v2/device-code` | SHA-256 prefix | tag of a device code (2.5, "Device code") |
| `ovumcy/v2/device-code-check` | SHA-256 prefix | check part of a device code |
| `ovumcy/v2/partner-grant` | HKDF salt | partner grant key (replaces `ovumcy-partner-share-grant-v1` at the next partner format) |

Integers are big-endian at the stated width. A variable-length byte string inside a hash or signature input is prefixed with its 4-byte length; a hash of one whole byte string, such as `SHA-256(body)`, is not. Outside JSON, identifiers, keys and hashes are raw bytes, `epoch` is a u32 and a device's `recipient_id` is its 16-byte id. The labels of the sign-in are in section 2.6.1.

### 2.5 Objects (v2)

**Device keys.** Generated on the device at first v2 sync and kept in OS secure storage with the existing this-device-only class, in an entry of their own: added to the existing secrets record they would bring it close to the size some iOS versions refuse. They are software keys, encrypted at rest by the platform. `device_id` stays 16 random bytes; the entry names the one its keys were made for. An entry that cannot be read at the moment, is damaged, or has a format the app does not know is not the same as no entry: the app neither replaces nor deletes it by itself, because a device with new keys is a new device (rule 4). `deviceSecretHex` is removed.

**Signed JSON.** Registry entries, deliveries and checkpoints are JSON objects that travel as `{ body, sig, cosig? }`, where `body` is the base64 of the exact bytes that were signed, and `sig` and `cosig` are the 64 signature bytes in lowercase hex; `cosig` is left out when there is none. A reader finds `body` by exactly that name: a member `Body` is not it. An object whose `body` is missing or is no text is malformed, whatever else it holds. The server stores and returns those bytes unchanged. A writer emits the members in the order shown here, with no white space, lowercase hex, standard base64 and integers below 2^53. A reader decodes `body`, encodes the result again by the same rules and refuses the object unless the bytes are identical, which also excludes unknown, missing and repeated members. No general canonicalization scheme is needed.

**Signed device registry.** An append-only chain of entries. The body of an entry:

```
{
  "format": 1,
  "scope_id": <hex 16>,
  "seq": <integer, genesis = 0>,
  "prev": <hex 32 of the previous entry hash; zeros at genesis>,
  "epoch": <integer, genesis = 1>,
  "epoch_key_commit": <hex 32, section 2.3>,
  "min_protocol": 2,
  "recovery_sig_pk": <hex 32>,
  "recovery_kem_suite": 1,
  "recovery_kem_pk": <base64, length fixed by the suite>,
  "devices": [
    { "device_id": <hex 16>, "sig_pk": <hex 32>, "kem_suite": 1, "kem_pk": <base64>,
      "label_ct": <base64 of the label sealed under K_label, 104 bytes> }
  ],
  "signer": <device_id or "recovery">,
  "cosigner": <"recovery" or null>
}
```

`entry_hash = SHA-256("ovumcy/v2/registry-hash" ‖ u32 length(body) ‖ body)`. `sig` and `cosig` are Ed25519 over `"ovumcy/v2/registry-sig" ‖ entry_hash`. A device is revoked by an entry when the entry before lists it and this one does not. The entry says so nowhere else, and the `seq` at which a device was added is that of the first entry that lists it.

The app and the server apply the same rules and refuse the same entries:

1. Genesis is signed by the recovery key, lists exactly one device (the creating one), has a null `cosigner`, and starts epoch 1.
2. A later entry is valid if `scope_id` is unchanged, `prev` is the hash of the entry at `seq − 1`, and its signer is a device listed in the entry at `seq − 1` or the recovery key of that entry. It may add devices, revoke devices, change the recovery keys, advance the epoch by one and rewrite labels. Everything else stays as it was. A device that signs is still listed afterwards, at least one device is listed, and an entry that changes nothing is invalid. The devices of the entry before whose ids the entry still names come first, in the same order and with the same `sig_pk`, `kem_suite` and `kem_pk`. Every device after them is an added one.
3. An entry that revokes a device or changes the recovery keys advances the epoch. `recovery_sig_pk` and `recovery_kem_pk` change together or not at all: both come from one phrase, and `recovery_key_id` covers only the sealing key, so a changed signing key alone would go unnoticed. `cosigner` is `"recovery"`, with a `cosig` by the new recovery key, exactly when they change (phrase change), and null otherwise. `epoch_key_commit` stays as it was while the epoch stays, and differs from the one before when the epoch advances.
4. Nothing returns. The id and the two keys of an added device stand in no earlier entry of the chain, for that device, another one or the recovery phrase, do not repeat among the devices the entry adds, and are not recovery keys of the entry itself; the last holds for genesis too. The two new keys of a phrase change stand in no earlier entry either, as recovery keys or as keys of a device. This check needs the whole chain; the newest entry shows only who is listed now. So a revoked id and its keys never return, and neither does a replaced phrase; a device that comes back is a new device with new keys. Keys are compared as encoded public keys. An entry can break this rule with an added device and with the new phrase at once; the result then names the added device, in the app and in the server. The rule makes a returning device create new keys; it cannot show that a signer deliberately reuses a secret, and that signer could as well add a fresh key.
5. A device keeps the hash and `seq` of the newest entry it has verified (its trusted entry) beside its keys, and the full chain in its local database. It accepts a chain only if the chain contains the trusted entry.
   - One entry can stand in for the trusted one: an entry the device built itself and stored as pending before it sent it ("State write" below), when that entry is the genesis of a start-over, or when the device trusts no entry yet because it is joining. Otherwise a device that lost the answer to its own start-over would call its own list a foreign one. No other pending entry counts: the device may have trusted another entry in its place since. A pending start-over is kept while the entry it replaces is the newest one, because a slow server can still commit it, and dropped once a chain with a further entry after that one is accepted that was read after the start-over was stored: the request can then no longer succeed. The entry it replaces can stand in a list that the device never accepted. The device's own old list then shows nothing about the start-over, however far it goes on.
   - The device loads what it trusts before it reads the list, and judges the list by that. When its trust has changed since, it reads again. A list counts as foreign only when it was read after the trusted entry was stored.
   - The old trusted entry goes before the pending join is stored, and in the same write the epoch key and any pending record of the old membership. The device's own keys go as well, and it joins with new ones. This is the one case in which a record goes although no list has settled or ended it, and before a new chain is stored; the rules for the one pending place apply before it. What the local database still holds of the old membership counts no longer, and the join replaces it. After a stop between the two the device is a new one, and the app asks for the phrase again.
   - Entries that equal the ones the device has verified, signatures included, are not verified again. The entries after them are checked against the whole chain, as rule 4 requires.
   - The chain is written to the local database first, and the trusted entry after it. A stop between the two leaves a chain that goes on past the trusted entry; the part after it is verified again when the chain is read. The other order would leave a trusted entry whose chain the device does not have. A device that lost its chain all the same reads it from the server and measures it against the trusted entry.
6. A device that has only the phrase derives the recovery keys from it. It accepts a chain only if every entry is valid, the newest entry carries those keys, and the entry that introduced them (genesis, or the latest phrase change) is signed or co-signed with them.
7. The server never creates an entry. It checks an arriving entry before storing it: size limits, `scope_id`, `seq`, `prev`, and the signatures against the keys in the stored predecessor. The check keeps a stolen session from filling an append-only list with rubbish. It is not an authority: a device trusts only its own verification.
8. The app and the server check every key an entry brings in, of a device or of the recovery phrase, and refuse the same ones. A signing key of small order or in a non-canonical encoding is refused: a signature check with the first can pass for anyone, and the second would let one key count as two. A sealing key is refused when its ML-KEM part holds a coefficient that is not below the modulus, or when its X25519 part is of low order: no epoch key could be sealed to it safely, and the next rotation would fail for every device. It is also refused when the X25519 part, the last 32 bytes read as a little-endian number, has its top bit set or is not below 2^255 − 19. X25519 itself accepts such a value as a second form of another key; here one public key has one encoding.
9. The decoded `body` of an entry holds at most 64 KB (65,536 bytes) and the decoded `body` of a delivery at most 4 KB (4,096 bytes). A chain holds at most 512 entries, genesis included (`seq` 0 to 511). The limits bound what a reader has to download and check. They are constants of the protocol and not settings of a server: a chain that one server accepted has to be accepted when a device sends it again to another.
   - A full chain takes no further entry, so no device can be removed from it and the phrase cannot be changed, except by starting over. The server answers it with an error code of its own, apart from the one for a body that is too large, so that the app can offer the start-over.
   - An entry takes 1,929 bytes for each listed device and about 2.1 KB for the rest, so 64 KB holds 32 devices. An entry does not grow with the devices that left.
10. The last 64 places of a chain, `seq` 448 to 511, are kept for removals. There an entry whose `signer` is a device revokes at least one device and adds none; a `cosig` by the recovery key does not change that. So a phrase change signed by a device revokes a device in the same entry. An entry signed by the recovery key may use every place for every change.
    - The rule has a result of its own, so the app can say that a list is almost full while a removal is still possible.
    - Devices alone can use up at most one place fewer than devices are listed there, so a removal always finds a place. This holds against devices and not against someone who has the phrase.
    - A removal by a device also always fits into 64 KB, a phrase change in the same entry included: every member but the list has a fixed length, or grows by a few bytes at most, and a device that leaves gives back 1,929.

**The commitment to the epoch key.** Without it a listed device could send one key to some devices and another to the rest, or seal a useless one into the recovery package, and each would see only that its backup does not open. `epoch_key_commit` fixes the key for everybody. It gives nothing away, because `K_e` is 32 random bytes.

- A device compares the key with the commitment before it seals the key for anyone. Whoever opens a delivery or the recovery package compares before the key is used or stored. A mismatch has a result of its own, "wrong key". It is no bad backup and no wrong phrase. The device that signed the delivery is at fault, and the result names it. The result also names the signer of the entry that began the epoch, because the two can differ; a wrong delivery is no evidence against that one.
- The epoch is part of the input, so the value differs after every advance even when the key is the same. A new value therefore does not prove a new key; only a device that holds both keys can compare them.
- The server can check the form and rule 3, and nothing else.

**A later format of an entry.** A reader takes these steps in this order, and the app and the server give the same answer:

1. The size limit of rule 9. A later format therefore cannot have larger entries for a reader of this one.
2. The format, from the first bytes of `body` alone: exactly `{"format":`, then a decimal number of any length whose first digit is 1 to 9, then `,`. Anything else is malformed. Any number but 1 is "not supported", whatever follows it, and whatever `sig` and `cosig` look like. A general JSON parser must not decide this step: parsers disagree about repeated names and about letter case, so `{"format":1,"Format":2}` would get two answers.
3. The signatures' form and the strict reading of format 1 ("Signed JSON" above).
4. `min_protocol`, an integer from 2 to 2^53 − 1. A value above the reader's own protocol is "not supported".

On "not supported" a device stops. It keeps everything it has stored, uploads nothing and asks for an update of the app. It never speaks of damage, an attack or a wrong phrase. The answer does not prove that a later version exists, because these steps come before any signature: a server can cause it too, and gains no more than by withholding the list. The server refuses to store such an entry, with an error of its own, so that the app can ask for an update of the server. One listed device can then not lock the others out by naming a huge number.

For later versions: `format` and `min_protocol` never go down along a chain. A later version starts its format with an entry that a listed device or the recovery key signs, and readers of format 1 need no more than this rule. An entry of an earlier format is read, kept and sent again byte for byte for ever: a later version adds entries and never rewrites them.

**A new device with the phrase.** The device verifies the chain by rule 6, opens the recovery package with the phrase, restores the backup, and shows the list of devices with their labels. On every path that takes a phrase, a key or diary already on the device is replaced only after the backup has been opened and the person has confirmed. To keep another device, the person enters a code that this other device shows ("Device code" below). The code binds that device and the entry it trusts, and with the entry the `scope_id` and `seq`. The chain from the server has to contain exactly one such entry that lists such a device, and the newest entry has to list the device too, with the same keys. The app finds the device from the code; the person never picks it by its name. A device whose code was not entered is removed and may join again. The new device then appends one entry signed by the recovery key: it adds itself, or adds itself, revokes the devices that were not kept and advances the epoch. Until that entry is stored the device is not a member, and it uploads nothing. If the app stops before the answer, the restored diary stays, and the next attempt first reads the chain. When the chain contains the pending entry ("State write" below), the device is a member and needs no phrase; otherwise the app asks for the phrase again. The single entry also lets a full device list be shortened by the device that joins.

A server can present an older genuine chain in which a device that was removed later is still listed. Together with that device it can also present entries the device signed after its removal: they follow the older entry by every rule, and the removed device chose the names, the epoch key and the backup in them. The phrase alone cannot show this. That is why the list is shown and never accepted silently, and why a device is kept by its code and not by its name, which is only what a listed device wrote: a device kept by mistake receives the current epoch key.

**Device code.** 28 characters in seven groups of four, typed by hand; the app has no scanner.

```
code  = version (5 bits) ‖ salt (24) ‖ tag (96) ‖ check (15)
tag   = SHA-256("ovumcy/v2/device-code" ‖ salt ‖ entry_hash ‖ u32 length(device_id) ‖ device_id)[0..12]
check = the first 15 bits of SHA-256("ovumcy/v2/device-code-check" ‖ u8 version ‖ salt ‖ tag)
```

- The 140 bits, the highest first, are written five at a time in Crockford's base32 (digits and capital letters without I, L, O and U). They fill the 28 characters, so no bit is left over and a code has one form. A reader ignores the case of letters, white space, hyphens and dashes, takes I and L as 1 and O as 0, and refuses everything else. `version` is 1.
- A wrong length, another character or a `check` that does not fit is a typing error, and the app says so. A typing error passes the check once in 32,768 times; the tag then still finds no device. A later version keeps the length, the place of `version` and the check, so that a mistyped first character is not taken for a later version. A code with a right check and an unknown version asks for an update of the app.
- The reader computes the tag for every device in every entry of the verified chain. Exactly one pair has to fit. That device has to be listed, with the same `sig_pk` and `kem_pk`, in each entry from that one to the newest. Rules 2 and 4 say the same for a valid chain. It is checked here once more, because the new epoch key is sealed to the keys that stand beside the `device_id` in the newest entry. In every other case the code belongs to no device of this list, and nothing is sent.
- A device shows its code only while the entry it trusts lists it and no change of its own is waiting. It reads the list first; when the server cannot be read, it uses the entry it has, and the reader finds out whether that device is still listed.
- The salt is drawn from the secure random source each time the code is shown. Without it a listed device could prepare two entries with the same tag before the code exists, one for the device that shows the code and one for a chain with a stranger's device.
- Strength: finding another entry or device for a code that is known takes 2^96 hashes. A pair prepared in advance takes about 2^48 hashes for one salt, and fits a code that is shown with a chance of one in 2^24.
- The code is no password: it opens nothing, and the server learns nothing from it. It says which device stays, so it has to come from the device in the person's own hands and never from a message. Both screens say this.

**Removing a device** revokes it and advances the epoch in one entry. The recovery phrase stays valid, because the new epoch key is sealed to the recovery public key. The app offers a phrase change afterwards and does not require one, except as described under "The phrase of a removed device" below.

While a stranger held a listed phone, it can have let in another device or set a phrase of its own. Both outlast its removal, and the new key would be sealed for both. The entries are valid, so no rule of the registry refuses them; the app has to ask.

*Devices that it let in.* The chain shows who let a device in: the device that signed the entry that added it. When the recovery key signed that entry, it is the device that had set the phrase in force there, which is the signer of the latest phrase change before it. A phrase change signed by the recovery key was made with the phrase before it and counts as made by a device that is not listed. The phrase of the genesis was set by no device in this sense.

- The list of devices and the removal say for each device who let it in.
- The removal names every device that the removed one let in, directly or through another, and every device let in by one that is no longer listed. It asks about each of them whether it stays. No answer is chosen beforehand, and closing the question removes nobody and sends nothing. The devices that do not stay leave in the same entry.
- The removal follows the list that was shown. When the server has a newer one, the app shows that list and asks again.

*The phrase of a removed device.* This concerns a phrase in force that was set, in the same sense, by a device that the removal takes out or by one that is no longer listed.

- The app says so before the removal and asks for that phrase. Typed correctly, it shows that the person knows it, and not that nobody else does: whoever set it knows it as well. So the app also asks whether the person set it on that device themselves. It stays only when the phrase fits and the answer is yes. Each device asks for itself and stops after its own answer. In every other case the removal changes the phrase in the same entry, with the fresh credentials of 2.6.
- When those credentials are not at hand, the removal can go out at once without the change. The app says plainly that the holder of that phrase can still open the backup and join again. Every device can read this from the chain and shows it until the phrase is changed or the two questions above are answered there. That change asks about devices in the same way as a removal, because the phrase can have let in others meanwhile.
- The removal goes out without the change only while the list has a place for it afterwards that is not kept for removals (rule 10), so with a `seq` of at most 446. Later the change could not follow, and the removal waits for the credentials. The place is not certain even so: until the change, the holder of that phrase can use every place of the list with entries signed by the recovery key, also with ones that only rewrite a label and leave no device behind to remove. A device can then change the phrase only by removing one that should stay, and in a full list the way on is a start-over.
- A device that accepts a phrase change made by another device says so and names that device.

The app cannot see who read a phrase while it was shown or typed on a phone that somebody else controlled. The removal screen says this and gives it as the reason to change the phrase.

**When the stored backup cannot be used.** The backup can be refused, or not open, or be sealed under a key this device does not hold. A listed device can cause the last case: it commits an entry to a key that it gives to nobody. A device whose delivery does not fit the commitment reads the list and the delivery again, once. If the key is still a wrong one, the device trusts the list as before, because its entries are valid. It keeps the epoch key it had, with its epoch, and uploads nothing. It names the device that sent the delivery and offers to remove it. When another device signed the entry that began the epoch, the app does not accuse that one.

- Before such a removal the device reads the list again and opens its own delivery again, once. If the backup still cannot be used, the app says so, says that the copy may hold more entries than this device, and asks. After the answer the device sends the removal with its own diary in the place of the copy; the counter and `prev_head` follow "After a rollback or a divergence" below. The refused bytes and the old key stay on the device for some days.
- An entry that starts a new epoch can be made without the current epoch key, and only after that answer: a key that is merely not opened yet is no reason. The names come from the newest entry of the epoch whose key the device still holds. A device listed only later has none until it is named again, and with no earlier key every name is lost. An entry that stays in its epoch needs the current key.
- A device that has the phrase and no diary of its own never puts an empty diary in the place of the copy as if nothing were lost. It says so first, and points to a device that still has the diary.

**Epoch and key delivery.** On every epoch advance the rotating device draws `K_{e+1}`, re-encrypts the backup under it, and seals the key to each listed device, itself included. The first entry of a list, also after a start-over, comes with such a delivery to the device that made it. An entry that only adds a device comes with a delivery of the current epoch key to that device. The body of a delivery:

```
{ "format": 1, "scope_id", "epoch", "recipient_id", "registry_hash", "kem_suite", "enc", "ct", "sender_id" }

enc, ct = HPKE.Seal(pk = recipient kem_pk,
                    info = "ovumcy/v2/epoch-delivery" ‖ scope_id ‖ epoch ‖ recipient_id,
                    aad  = registry_hash, pt = K_e)
sig     = Ed25519(sender sig_sk, "ovumcy/v2/epoch-delivery-sig" ‖ SHA-256(body))
```

A recipient accepts a delivery only if `registry_hash` names an entry in the chain it has verified, that entry has the same `epoch`, and lists the sender and the recipient with the keys in use, and if the key inside is the one that entry commits to. A delivery whose epoch is over in the newest entry is genuine and no longer of use; the reader says so apart from the other refusals.

The **recovery package v2** is the same object addressed to the recovery key (recipient id `"recovery"`, `info` prefix `ovumcy/v2/recovery-package`). Its server-visible tag `recovery_key_id = SHA-256(recovery_kem_pk)[0..16]` (32 hex characters) replaces the 16-character v1 phrase fingerprint as the compare-and-swap value, in columns of its own. Like the v1 fingerprint it is a deterministic function of the phrase and is safe only because the phrase has 128 bits of entropy. Because the sync server keeps one blob per account and the blob is re-encrypted at every epoch, only the current epoch key is needed to read current data.

**State write.** Every change of the registry is one request that the server commits in one transaction or not at all:

```
{ operation, entries, deliveries, recovery_package?, blob?, expected_registry_hash, expected_generation, expected_checksum_sha256? }
```

One more request changes the recovery package and no entry ("Replacing the recovery package alone" below).

- `operation` is `append` or `start_over`. `expected_registry_hash` is `null` when no registry is stored, and `expected_generation` is `0` when no blob is stored.
- `expected_checksum_sha256` is the SHA-256 of the stored envelope that the write replaces, over the bytes that `ciphertext_base64` decodes to, in 64 lowercase hex characters. A request that brings a blob carries it: `null` when its `expected_generation` is 0, the checksum otherwise. A request without a blob leaves the field out, and so does its record. Every `PUT /sync/blob` on an account with a registry carries it too. A server restored from an old copy can reach the same generation again with another backup, so the number does not say which backup a write replaces.

- When the entries advance the epoch, the request must bring a blob, a recovery package and one delivery per listed device for the newest entry; the server refuses it otherwise. Earlier entries in the same request (a chain that is sent again) need none.
- Before it stores anything the server checks every object in the request, and every later `PUT /sync/blob`: the signature, that the author or sender is listed in the newest entry, and that `scope_id`, `epoch` and `counter` fit that entry and the declared generation. A stolen session without a device key can then neither overwrite the backup nor replace the recovery package. As with rule 7 this is admission only.
- The write commits only while the stored newest entry and the stored generation equal the expected values, and, when the request brings a blob, the stored envelope is the one that `expected_checksum_sha256` names. The server compares all of them in the transaction of the write. The same holds for every `PUT /sync/blob` on an account with a registry: the server refuses it unless the stored generation and the stored envelope are the ones it names, compared in the transaction of the write. Of two devices that write at once, one wins; the other reads the new state and repeats.
- A rotation re-encrypts the plaintext of the blob the server currently holds, never the device's own database, which may be older. The device's own snapshot is used only when the server holds no blob, or holds one that cannot be used and the person has agreed ("When the stored backup cannot be used" above).
- A device keeps two values apart: the newest blob it has verified, and the blob its local diary is based on. Rotating over another device's newer backup moves the first and not the second, so a later upload still asks for a restore first. When the local database is lost, the diary is based on no blob any more, although the keys and the trusted entry are still there; the device writes this down before it stores the list from the server again, and an upload asks first. A blob that was sent before the loss is then known as the device's own, and never as one that holds the diary of today.
- Before it sends, the device opens its own delivery and the new blob from the bytes it is about to send. When the phrase is in memory (setup, start-over, phrase change) it also opens the recovery package with the phrase.
- The entry is stored as pending before the request. The signed entry goes into the local database first. Its hash and `seq`, the epoch key it leads to, and the `expected_registry_hash`, `expected_generation` and `expected_checksum_sha256` of the request go into the secure-storage value that also holds the trusted entry and the current epoch key. The request is sent only after both were read back.
- After a lost reply, also after a restart, the device reads the registry and compares, or sends the same entry again with new deliveries, a new recovery package and a new backup. Its own delivery is the second way back to the key.
- The hash of the pending entry settles it, never an epoch number: every scope counts its epochs from 1, so epochs are compared inside one scope only. An accepted chain that contains the entry settles it, and its key takes the place of the stored one. It is the current key unless a later entry started another epoch. The key of an earlier epoch stays stored until the current one replaces it.
- An accepted chain without the entry ends the record in two cases, because the server can then no longer commit the request. The chain has a further entry after `expected_registry_hash`. Or it ends with that entry, and the scope has a verified backup with a counter above `expected_generation`. The order is: save the record, read and verify the backup, read the list again, then decide. A list or a backup from a read that began before the record was saved ends nothing: the server can have been restored to an older state since, and the request then still commits. A backup read after the list can be the one that came with the entry. When that second read fails, the record stays. A chain that does not contain `expected_registry_hash` ends nothing, and neither does finishing a stopped write at a start. A list that contains the entry settles it whenever it was read.
- One entry can be pending. The device stores and sends no other one before that entry is settled, because the server may have taken it and its key would be lost. There are two exceptions, because the device could otherwise wait for ever.
  - The server shows another newest entry than the waiting request expects, or none, and its list does not contain the waiting entry. The order is: the record is saved, the list is read after that, then the device decides. A list from a read that began earlier frees nothing, because the server may have committed the request since. A start-over may take the place over any such list, also over one that the device does not accept. Any other change, a join included, may take it once the device has accepted and stored the list that the change follows. A list alone never empties the record: only the new entry, once it is stored, replaces it.
  - The local database has lost the signed entry, which can then not be sent again. Lost means that a read worked and found no entry, one that cannot be decrypted, or another one than the record names. A read that fails is not a loss. The device reads the registry before this too.
- The same start-over can be sent again for another newest entry, by the first exception, or for another backup, whatever its generation. It then replaces another list or backup than the person agreed to. The app shows what it would replace and asks again. Without a new answer only the same request goes out again, with one exception: while the person sets sync up again and a self-hosted server stores neither a list nor a backup of any version, the start-over goes out with nothing expected. It can replace nothing, because the server commits it only while it is still empty. On a hosted account there is no exception. The account service can still name the newest entry of the lost list, no read tells the device whether it does, and the start-over would replace that entry too. Another device that holds the whole list could then no longer put it back without credentials. So the app asks again, with the typed word and the device's own lock, and says first that another device may bring everything back. Nor does that start-over go out there as the first list of the next ordinary backup: the backup stops, and the app leads to this question. A first backup that became a start-over where the server showed nothing has the same record as an ordinary one. There the local database keeps a note that names the start-over, until it has arrived or another list is stored, and a note that is there but cannot be read, decrypted or authenticated counts as naming it. What this does not cover: a database that has lost the whole row of that note and nothing else.
- Any other entry needs no new answer for a higher generation, because the change re-encrypts the backup that the server holds now. One case differs: a removal that puts the device's own diary in the place of a copy that cannot be used. There the device reads the newer backup first, and asks again if that one cannot be used either.
- The request carries the generation the server shows now. The record keeps two generations: the highest one it has held for the entry, which decides when the record ends, and the one the last request carried, with its checksum, which the same request uses when it goes out again. The highest one stays because an earlier request can still be on its way.
- When a new entry takes the place, it is written to the local database before the record is replaced. After a stop between the two, the record names the first entry and still holds its key, and the database holds the new one. A list that contains the first entry still settles it. Otherwise the first counts as lost, and the new change is stored again or made anew.
- If the server had taken a replaced entry after all, a list that contains the trusted entry goes on with the key from the device's own delivery, and any other list is joined again with the phrase. This can also happen to a waiting start-over that went out again for another newest entry, because the record names only the entry that its last request expects: when the server is then restored to the first one, the place counts as free although the first request can still be committed. The device then no longer has the key of its own list. The way back is the phrase of that start-over, or one more start-over.
- The record goes only after the new chain was stored and read back. A stop between the two writes is finished at the next start. A read that fails means "unknown", never "nothing pending".
- A new phrase is shown and confirmed before the request that makes it valid. After an interruption the registry says which phrase is current, and the app names it.
- A first list that waits for its answer names the phrase the device had when it was made, and the person can change the phrase on the device meanwhile. The record therefore keeps the device's own 16-character fingerprint of that phrase (section 1.2). When the device has another phrase now, or the record does not say which one it was, the app says that only the earlier phrase will open the backup, and asks before the entry goes out again. The answer holds for that entry alone. No answer is needed once the person has entered the phrase that the entry names.

**Replacing the recovery package alone.** Only the phrase opens the recovery package, so a device cannot see whether the package that another device sealed holds the right key. It can seal the current epoch key for the recovery key once more and bring that package without an entry:

```
{ operation: "append", entries: [], deliveries: [], recovery_package, package_replacement, expected_registry_hash, expected_generation }

package_replacement = { "replaces", "sig" }
replaces = SHA-256(body of the stored recovery package)
sig      = Ed25519(sender sig_sk, "ovumcy/v2/package-replace-sig" ‖ scope_id ‖ entry_hash ‖ replaces ‖ SHA-256(body of the new package))
```

- `scope_id` and `entry_hash` are those of the newest entry. Every part of the signed message has a fixed length. In the request `replaces` is 64 lowercase hex characters and `sig` 128.
- It is the only request without an entry. It brings neither a delivery nor a blob, and its `expected_registry_hash` is never `null`. A request with an entry carries no `package_replacement`: there the entry names the state that the write follows. The server refuses every other combination.
- The server checks the new package as in any state write, and `sig` under the signing key of the device that the package names as its sender. The write commits only while the newest entry, the generation and the stored package are the ones the request names, compared in the transaction of the write. When the server stores another package, or none, it answers with an error of its own, and the device reads the stored package again before it decides.
- It needs no password, no code and no permission of a hosted account. While the server lacks an entry that the account service remembers, it refuses this write like any other that does not bring the entry.
- **An earlier request does not work twice.** It names the package it replaced, and that one is no longer stored. A stolen session without a device key can therefore not put an earlier package back. An earlier request fits again only when both the newest entry and the stored package are the earlier ones again. One way is that a listed device signs the way back to exactly those bytes; a device that follows this text never does, because every sealing draws new random values. Another is a server that was restored from a copy of that time. The request then repeats what a listed device signed for that very state.
- A whole earlier state can also come back, its package included, and this write changes nothing about that. Every session of the account can read the signed objects. It can send them again to a server that holds nothing for the account. While the server holds the same list this takes two start-overs, to another `scope_id` and back, and each needs the password or a permission. When the account service of a hosted account remembers an entry that the server lacks, that state has to contain it, or a permission has to allow the start-over.
- Before it seals, the device checks that its epoch key is the one that the newest entry commits to (`epoch_key_commit`). Nobody else can see a wrong key in the package.
- A device replaces a package at most once for each epoch, and never because another device replaced it: two devices that each trust only their own package would otherwise replace each other's for ever. The person can ask for one more replacement.
- After a lost answer the device reads the stored package and compares it with the one it sent. Sending the request again has no second effect. Before it sends, the device keeps the hash of the package that is to be replaced. When another package is stored afterwards than that one, the device has had its turn, whoever sealed it. A replacement that the person asked for is not sent again without them.
- The device keeps the hash of the package it replaced for as long as that epoch is the newest. When the server shows exactly that package again, the server went back to an earlier state, or an earlier request was sent again there. The device then sends nothing by itself: it tells the person and offers to send its own package once more. One yes is one request. The hash is kept with the other sealed state of the list, never leaves the device outside the request itself and appears in no log.
- Neither the newest entry nor the generation changes, so an entry that waits for its answer, on this device or another one, is not affected.
- **Limits.** A listed device can replace the package without leaving an entry in the list and without using one of its places. Only `sender_id` in the stored package names that device, and only until the next replacement. Before this write a listed device could bring a useless package too, together with an entry. Another device can see that the stored package is not the one it sent, and who sent it, but not whether the phrase opens it. As with every check on arrival, the signature holds against a stolen session and not against the operator of the server.

**Lost or shortened server state.** The server can lose the registry without malice: a lapsed hosted account is erased, a self-hosted server can remove inactive accounts, and an operator can restore an old database. When the server holds nothing, or only the first part of a device's verified chain, the device sends the missing entries again byte for byte, seals the current epoch key again for the recovery key and each listed device, and uploads its backup with a counter above the highest it has verified. The phrase is not needed. When the server holds an older backup, or the device's diary is not based on the newest backup it has verified, it asks the person first. It also asks first when a hosted account holds no entry at all: the device's chain can then be behind the lost one, and nothing on the server shows it. Put back, an older chain lets a removed device in again and brings an earlier phrase back into force. The question says so, and says to bring the backup back on the device that made the later change. Over an empty self-hosted server the device does not ask for this reason. A chain that neither contains nor is a first part of the device's own is refused, with a message of its own and never as a wrong phrase. A device that has the trusted entry and lost its chain cannot tell the two apart while the server shows a valid chain that ends before the place of that entry. It has nothing to send again, so it claims neither and says that the list does not reach the one it knows.

For hosted accounts the sync server reports its newest entry to the account service at each session mint, and the account service names the last one it was told at the next mint. While the chain it holds does not contain the named entry, the sync server accepts only a write after which it does, so a removed device cannot plant or extend a shorter chain after an erase or a restored database. A chain sent again can contain an earlier phrase change. When it reaches the named entry, that change needs no new permission; a self-hosted server asks for the password. When no device is left to send the chain, the account begins again through a start-over, which also replaces the named entry. A self-hosted server has no second record. There the other devices refuse the shorter chain, and starting over is the way out.

**Start-over.** Replaces the whole stored state (registry, deliveries, recovery package, blob, and any v1 package and blob) with a new genesis under a new `scope_id`, a new phrase and a first blob, in one state write. It is never an erase followed by an upload. The server accepts a genesis as a plain `append` only when it stores nothing for the account; over any stored state, a v1 package or blob included, only `start_over` with its credentials is accepted. It names the state it replaces, so a newer backup from another device is not dropped unseen. A start-over carries a whole chain of a new scope, oldest entry first: the first entry is a genesis entry, and each later one is checked as in an append. Its deliveries, recovery package and backup belong to the newest entry. A hosted account needs a permission for it, unless the server lacks the entry that the account service remembers and the chain contains that entry; a phrase change after that entry needs its own permission. It requires fresh account credentials (section 2.6), the device's own lock and a typed word. The diary on the device is not changed. Every other device sees a foreign chain, stops syncing and says that the backup was started over elsewhere or that the server shows a different one; it joins the new state only as a new device, with the new phrase.

**Accounts that hold a v1 backup.** A v2 client does not open v1 packages or blobs. It recognises them, says that an earlier version made the backup, overwrites nothing, and offers a start-over only when the local diary has records. On an empty device the stored backup may be the last copy, and an earlier version can still open it.

Records on the device do not prove that it holds everything: a diary of two days could replace a backup of two years, and the v2 client cannot compare them. The start-over screen therefore says that the old backup will be gone for good, that it may hold more than this device, and that an earlier version of the app can still open it and export a file.

A person who enters the phrase on a new device and meets a v1 backup is told that an earlier version made it, that nothing was lost or changed, and how to get the diary out. The client does not judge the phrase in this case and never calls it wrong.

Over a v2 backup that nobody can open any more, because the devices and the phrase are lost, a start-over from an empty device stays possible after a separate warning.

**Blob envelope v5 (binary).** Sent base64-encoded in the existing `ciphertext_base64` field, with `schema_version` set to 6 (snapshot schema 5 is already in use, and a v1 client refuses any value above the one it knows as "from a newer app"). The `format` byte in the header numbers this envelope and is separate from `schema_version`.

```
header:
  format          u8      = 5
  suite           u8      = 1   (XChaCha20-Poly1305, Ed25519, SHA-256, Padmé)
  scope_id        [16]
  epoch           u32
  counter         u64     strictly increasing within a scope; the first v5 blob uses 1
  registry_seq    u64     registry entry the author had verified
  prev_head       [32]    zeros for the first v5 blob
  author_id       [16]
nonce             [24]
ciphertext        AEAD(K_blob, nonce, aad = "ovumcy/v2/blob-aad" ‖ header, pt = padded)
signature         [64]    Ed25519(author sig_sk, "ovumcy/v2/blob-sig" ‖ head)

padded = u32 plaintext_length ‖ snapshot bytes ‖ zero bytes up to Padmé(4 + plaintext_length)
head   = SHA-256("ovumcy/v2/head" ‖ header ‖ nonce ‖ SHA-256(ciphertext))
```

`Padmé(L)` rounds `L` up to a multiple of `2^(E − S)`, where `E = floor(log2 L)` and `S = floor(log2 E) + 1`; lengths from 4 to 7 stay as they are. A reader refuses a plaintext whose padded length is not exactly `Padmé(4 + plaintext_length)` or whose padding holds a byte other than zero.

The wire `generation` carries `counter`; the server's strictly-greater check is unchanged, and `expected_generation` is always sent. `counter` and `registry_seq` stay below 2^53, so JSON carries them exactly. A device writes the counter of the newest blob it has verified plus one, and 1 when the scope has none. After 2^53 − 1 there is no next counter, and only a start-over goes on. The sync server takes a counter above its own clock in milliseconds only as the successor of a stored one that is already above it. With an honest server one dishonest device can therefore move the counter ahead and not use it up. A hostile server together with a listed device can reach the limit, and a start-over is then the way out; such a server can withhold the backup anyway. `prev_head` is zero exactly when `counter` is 1, and a reader refuses any other blob. The snapshot schema version moves inside the plaintext.

A reader rejects the blob unless all of this holds:

- The signature verifies, and the author is listed in the newest registry entry the reader has verified.
- `scope_id` is the reader's, and `epoch` is the current epoch of that newest entry.
- `registry_seq` is not higher than the `seq` of that entry. A higher value means that the reader has to read the registry again and retry once. If the list still ends below the value, the refusal of that blob is final; a server that hides the newest entry gives the same picture. Without this bound one listed device could write the largest number, and every later honest blob would then fail the next rule.
- `registry_seq` and `epoch` are not lower than those of the newest blob the reader has verified.
- `counter` is not below the newest verified one. A lower counter is a rollback.
- The history does not diverge. A blob with the newest verified counter has the same head, and a blob with the counter after it names that head in `prev_head`. Until the server keeps the header list below, `prev_head` is not checked across a larger step. An honest server that was restored from an old database can cause a divergence too, so the app does not call it an attack.

Each refusal has a result of its own, and none of them is reported as a wrong phrase. A refused blob moves nothing the device has stored: not the counter, the head, `registry_seq` or the epoch.

After a rollback or a divergence the device can put its own diary in the place of the refused blob once the person confirms. The new blob takes a counter above both the refused one and the newest verified one, and its `prev_head` names the refused blob when that one's counter is at least the newest verified one, else the newest verified one. If the new blob always named the device's own newest one, two devices would refuse each other's backups for ever after an honest server was restored from an old database. The device does not go back to 1 within the scope.

**State head and checkpoint.** Besides the current blob, the sync server keeps the append-only list of v5 headers with their nonce, `SHA-256(ciphertext)` and signature (206 bytes each). The list starts with the first blob stored after the server gains it, keeps the newest 1,024 headers of the account and begins anew with a new scope; links before its first header cannot be checked. A device holding head `h_n` accepts a new head `h_m` only after fetching headers `n + 1` to `m` and checking every link, signature and registry reference.

A database restored from an older copy leaves a gap: the list lacks headers that a device has already verified, or a header in it names a predecessor that the list does not hold. The app shows this once, as "the server was restored from an older copy", and a gap never blocks a backup. A server that cuts headers off looks the same, which is why the app says it at all. A header that contradicts a verified one with the same counter is not a gap but the divergence above.

The body of a checkpoint is

```
{ "format": 1, "scope_id", "device_id", "counter", "head", "registry_seq", "registry_hash", "epoch" }
sig = Ed25519(device sig_sk, "ovumcy/v2/checkpoint-sig" ‖ SHA-256(body))
```

Checkpoints signed by a revoked device are ignored.

Each device posts its latest checkpoint after every verified upload or restore, and on every sync fetches the others' and checks that each head lies on the chain it has verified, fetching headers back to that counter when needed. A mismatch is a detected fork: the app stops syncing for the account and tells the user. The app can also show a short code derived from the latest checkpoint so two devices can be compared by eye.

**Encrypted device label.** `label_ct = nonce ‖ AEAD(K_label, nonce, aad = "ovumcy/v2/label-aad" ‖ scope_id ‖ device_id, padded)`, where `padded` is always 64 bytes: `u8 length ‖ UTF-8 text ‖ zeros`. `label_ct` is therefore always 104 bytes (nonce 24, padded text 64, tag 16), and its size says nothing about the name. The text takes at most 63 bytes of UTF-8. A longer name is cut after the last code point that fits whole, never inside one, so fewer than 63 bytes can be used. An entry whose `label_ct` has another length is malformed; otherwise a listed device could fill entries with it. What is inside never makes an entry or a chain invalid: a server and a device without the epoch key cannot see it, so the readers would disagree about the chain. A device whose label does not open is shown without a name, and gets an empty label at the next change of the key. The entry that advances the epoch re-encrypts every listed label under the new `K_label`, so a device admitted later can read them. The plaintext `device_label` field is sent as a fixed placeholder until the server drops it.

**Partner share.** Partner keys are not derived from the backup key, so an epoch advance does not change them. Taking a share away from a lost device means ending the share and inviting again, and the removal screen says so. The key schedule is kept. The next partner format adds the owner's device signature over each projection, replaces the grant HKDF salt with `ovumcy/v2/partner-grant`, and pads projections with Padmé in place of the stepped sizes of the present format. The unkeyed digest fallback is already removed.

### 2.6 Authentication (v2)

- **OPAQUE** (RFC 9807) replaces every password field on both servers: registration, sign-in, password change, reset, and each action that asks for the password again. The server stores a registration record and never receives the password. The export key of OPAQUE is not used and is deleted: health-data keys stay independent of the password. Section 2.6.1 has the details.
- **Data-affecting changes need device signatures.** Attaching a device, advancing the epoch and replacing the recovery package take effect on other devices only when signed as in 2.5. A server-side account takeover (stolen password, leaked recovery code, operator) can still delete or withhold data, but cannot make a device trust a new member or a new key.
- **Phrase change and start-over need fresh account credentials**, so that a stolen session alone cannot start either. A self-hosted server checks the proof of the password (2.6.1), and the TOTP code when enrolled, in the request itself. For a hosted account the account service checks them and gives the sync server a permission over the bridge: one use, short-lived, bound to the account, the operation and the new `recovery_key_id`. The device then sends the state write itself, directly to the sync server; the account service never carries a registry entry, delivery or blob. The permission decides only whether the server accepts the write. Other devices still require the signatures.
- **Adding or removing a device** needs a valid signature and a session, and no password. A removal that also changes the phrase (2.5, "The phrase of a removed device") is a phrase change and needs the fresh credentials above. A device whose lock the person can open can therefore remove the others; the phrase survives a removal that does not change it, so its holder can come back and remove that device in turn.
- **Server device rows** serve sessions only. The app shows the signed registry and nothing else as the list of devices, and the row limit never blocks a recovery.
- **TOTP** stays a second factor against outside attackers. It is not an operator bound and is not described as one. Stage A decides how its secret is held apart from the database environment.
- **Certificate pinning** covers the hosted hosts on both platforms with a fail-safe expiry policy. For a self-hosted endpoint the app trusts the certificates the phone trusts and keeps no pin of its own (DEC-26).
- **Entitlement tokens** are verified with production keys and `sub` bound to the active account until stage U replaces `sub` with an unlinkable token.

#### 2.6.1 Sign-in with a password

The app uses this towards a self-hosted sync server: every request of section "Self-hosted sync server" in the [data flow map](DATA_FLOW_MAP.md). Towards the account service it still sends the password inside TLS. The protocol code is written by the project on existing curve and hash libraries. Nobody outside the project has reviewed it, and no release is built with it before the conditions in the [roadmap](REMEDIATION_ROADMAP.md) are met.

**Suite.** OPAQUE-3DH with P256-SHA256 (RFC 9497, base mode), HKDF-SHA-256, HMAC-SHA-256, SHA-256 and P-256. This is a configuration that RFC 9807, section 7, recommends, with one change: scrypt runs with `p = 3` in place of 1. Client and server identity are left empty, so the public keys stand in their place.

**Key stretching** runs on the phone. The server names a profile by number. The app knows the numbers below, refuses any other and never accepts a weaker one than profile 1.

| Profile | Function |
| --- | --- |
| 1 | scrypt (RFC 7914) with N = 2^15, r = 8, p = 3, a salt of 16 zero bytes, 32 bytes of output. Its input is the OPRF output as 64 characters of lowercase hex, because the library on Android takes text |

One run takes 32 MiB. A phone that cannot give it says so, and never says "wrong password". Before a second profile exists, it has to be settled which profile a name without an account answers with.

**Names and labels.** All are ASCII but for the name inside the first one.

| Value | Content |
| --- | --- |
| `credential_identifier` | `ovumcy/v2/opaque-name/<name>`: the sign-in name after the server's normalisation, in UTF-8; for a hosted account its Account ID |
| context | `ovumcy/v2/opaque-context/<server>/<profile>/<purpose>/<server name>` |
| `confirm` | `HMAC-SHA256(session_key, "ovumcy/v2/opaque-confirm" ‖ u32 length ‖ purpose ‖ u32 length ‖ target ‖ SHA-256(body))` |
| `registration_mac` | `HMAC-SHA256(session_key, "ovumcy/v2/opaque-new-record" ‖ u8 profile ‖ registration_request ‖ registration_response)` |
| AAD of a ticket | `ovumcy/v2/opaque-ticket/<server>/<purpose>` |
| AAD of the stored server keys | `ovumcy/v2/opaque-server-key/<key id>` |

`<server>` is `sync` or `account`. The purposes of a proof:

- both: `sign-in`, `change-password`, `recovery-code`, `totp-enroll`, `totp-disable`, `delete-account`, `cancel-reset`, and `recovery-key` for the v1 package;
- `sync` only: `remove-device`, `state-write`, and `rekey` of v1;
- `account` only: `state-permission`.

The two v1 purposes go away with their routes. A ticket for a new record has the purpose `register` or `reset`, on the account service also `upgrade` (a guest account that gets a password).

**Server name.** The context holds the name of the server that the app connected to, so an answer is good only for that name. It is the host of the address as the URL standard writes it: lower case, an international name as `xn--`, an IPv4 address as four decimal numbers, an IPv6 address in brackets. The port is left out, and one dot at the end. The app sends the name as `server_name` in the body of `start` and computes with it, never with a name that the server gives.

- The server computes with the name exactly as it arrived. A name in another form is refused (`invalid_proof`).
- A server that knows its names computes with one of them only. A self-hosted server has them in `ALLOWED_HOSTS`, where an entry with a port counts by its name. Any other name, `localhost` and addresses included, is refused at `start` with `server_name_not_allowed`. The server does not take the name from the `Host` header, which a proxy may change.
- A self-hosted server without `ALLOWED_HOSTS` does not know its names and computes with any.
- There is no answer without a name, and none that says "not bound".
- The name is not in the record. A server can move to another address, and nobody needs a new password.

**Messages** are the byte strings of RFC 9807, sent as standard base64 with padding: registration request 33 bytes, registration response 66, record 129, KE1 98, KE2 259, KE3 32.

**Requests.**

| Step | Request | Answer |
| --- | --- | --- |
| New record | `POST /auth/opaque/register`: the name (self-hosted), the reset token or the session, and `registration_request` | `registration_response`, `ksf_profile`, `ticket`; at a hosted registration the new Account ID, which is stored only with the account |
| | the registration, upgrade or reset of today with `ticket` and `registration_record` in place of the password | as today |
| Proof | `POST /auth/opaque/start`: the name or the session, `purpose`, `server_name`, `ke1`, the device id where the limits use it, and `registration_request` for a password change | `ke2`, `ksf_profile`, `ticket`; for a password change also `registration_response` and `registration_mac` |
| | the action of today without its password field and with the header below; a password change carries `registration_record` | as today, second factor included |

A name that is taken is reported by the registration itself, as today, and never by `POST /auth/opaque/register`.

```
Ovumcy-Proof: <ticket>.<KE3>.<confirm>
```

The proof is a header, so that `confirm` can cover the exact bytes of the body; a state write is large, and only its hash is needed. `target` is the identifier in the path where the path names one (the device id of `remove-device`), otherwise empty. The path itself is left out because a proxy in front of a self-hosted server may change it. A request with this header has no `Content-Encoding`. The header is a credential: it is never logged, and browsers get it allowed in the servers' CORS answer.

**Ticket.** The server keeps nothing between the two requests. It seals its state with AES-256-GCM under a random key that lives as long as the process: a random ticket id, the expected KE3, the session key, a digest of the stored credential, the account or a random value of the same length, purpose, the key id of the stored record, the key id for a new record, profile and expiry. A ticket has one length for every name, and the app treats it as opaque text.

- It is valid for two minutes and for its purpose. A request that proves nothing writes nothing to the database.
- A right KE3 uses the ticket up, whatever comes of the request. The server stores the ticket id by itself, before it reads the body, and goes on only when that write has succeeded: of two requests with one ticket exactly one goes on. The action's own transaction checks again that the stored credential is the one that `start` used.
- A request with a session carries a ticket of the same account. Otherwise a stolen session could be used with the password of another account.
- A ticket for a new record holds the name, the reset token or the session that asked for it, the key id and the profile. It works only in a request with the same one. It needs no proof.
- The server checks the ticket and KE3 before it reads the body, so a made-up proof costs it no more than a header.
- The stored credential has to be the one that `start` used. When a reset or another change came in between, the ticket has expired, the server was restarted, or the ticket id could not be stored, the answer is one fixed code, and the app starts again by itself once. It does not for a registration, a reset, a password change, a deletion of the account and the cancelling of a reset: a party inside the TLS connection could let the action through and give this answer, and a second run would then fail for a reason that hides it.
- A ticket that is used already has a code of its own. The first request with it may still be running or may have done its work, so the app does not start again by itself.

**Two additions to the RFC.** `confirm` ties the proof to one action, so whoever sits inside the TLS connection cannot put another record or another body beside a genuine KE3. `registration_mac` does the same for the server's half of a password change: without it such a party could answer the request for the new password with an element of its own and use the record to guess that password offline. The app checks `registration_mac` after the server has proved itself and before it makes the new record. Both are one HMAC under the session key, which OPAQUE hands out for such a use.

**Checks on received values.** This list is the contract for both halves. A test removes each check alone and has to notice. P-256 points travel compressed: 33 bytes, prefix `02` or `03`, coordinate below the field prime, on the curve, not the identity. "Point check" below means all of it.

| Side | Received | Check | Source |
| --- | --- | --- | --- |
| both | every message | exact length; base64 that encodes back to the same text | RFC 9807, 9.3 |
| both | context, identities, name, password | not longer than the length field, for the OPRF input below 2^16 − 1 bytes | RFC 9807, 6.4.2.1; RFC 9497, 5.1 |
| app | profile | known, and not below the floor | this section |
| app | evaluated element | point check, before the stretching | RFC 9497, 3.3.1 and 4.3 |
| app | server key at registration | point check | RFC 9807, 10.7 |
| app | server key share in KE2 | point check, before the stretching, so that a bad answer costs no time | RFC 9807, 10.7 |
| app | envelope | tag compared before any key exchange; after a wrong one every intermediate value is deleted | RFC 9807, 4.1.3 and 9.1 |
| app | server key in KE2 | point check, after the envelope tag | RFC 9807, 10.7 |
| app | the three shared secrets | not the identity | RFC 9807, 10.7 |
| app | server MAC | compared before KE3, the session key or anything made of them leaves the function | RFC 9807, 6.4.3 |
| app | `registration_mac` | compared before the new record is made | this section |
| server | blinded element, client key share, client key in a record | point check at registration, and again at sign-in | RFC 9497, 3.3.1; RFC 9807, 10.7 |
| server | the three shared secrets | not the identity | RFC 9807, 10.7 |
| server | server name | not empty, in the form above, and one of the server's own where it knows them | this section |
| server | ticket of a proof | opens under the purpose of the route, not expired, not used, credential unchanged; its account is the account of the session, where the request has one | this section |
| server | ticket for a new record | opens under the purpose of the route, not expired; same name, reset token or session as in the request | this section |
| server | KE3 | length and constant-time comparison, before the body is read; no session key is used before it, with one exception: `registration_mac` in the answer to the `start` of a password change | RFC 9807, 6.4.4; the exception: this section |
| server | `confirm` | constant-time comparison over the bytes that arrived, before the action reads them | this section |

A curve library may accept more than one form of a point, so the length of 33 bytes is a check of its own. The server reduces a hash to a scalar in constant time (RFC 9497, 7.4).

**Guessing.** The app learns whether the password was right before the server does. Every `start` therefore counts as a failed attempt in the limits that the action has today, for names without an account too, and the first request with a valid proof gives the attempt back (RFC 9807, 9.2).

What has to be counted is every evaluation of an element under the key of a name. With one KE2 in hand, each further evaluation tests one more guess, whichever route gives it. So `POST /auth/opaque/register` counts in the sign-in limits of the name as well, whether the name is taken or not and also with a reset token, and gives the attempt back only when the new record is stored. Once the limit of the name is spent, a request with a valid reset token counts in a limit of that token instead, so that nobody who knows the name can keep its owner from the reset. A `start` for a password change evaluates two elements and counts twice.

**Names without an account.** The server makes one record at its first start and keeps it: a random client public key, a random masking key and an envelope of zeros (RFC 9807, 6.3.2.2). It answers for every unknown name on the same path, with the same lengths and the same limits. An account that has only a bcrypt hash answers at sign-in like an unknown name. With a session of such an account, `start` answers with a fixed code that asks for a reset with the recovery code.

**What is stored.** The text `opaque1$<key id>$<profile>$<base64 of the record>` takes the place of the bcrypt hash in the same column, also for a held reset. A server that does not know it refuses the sign-in. New are a table for the server's keys and one for used tickets.

**Server keys.** The OPRF seed and the private key, 32 bytes each, are made at the first start and stored encrypted under `FIELD_ENCRYPTION_KEY`. A database without that key gives nothing to guess against.

- A self-hosted server without the variable stores them unencrypted, says so at every start, and encrypts them once it is set.
- A server that cannot open its keys does not start, names the variable and makes no new keys by itself. A separate command makes them. Nobody can then sign in with the old password; each person resets it with the recovery code. A record whose key id no longer exists answers at sign-in like an unknown name, and with a session like an account that has only a bcrypt hash. Open sessions and the diary are not affected.
- A backup consists of the database and the key together.
- The keys are not changed on a schedule. Each record names its key id. After a change, unknown names answer with the newest key, so an account that still has a record under an older one can be told apart from them.

**Password rules** are checked in the app when a password is set, since the server cannot see it. For a password change the app asks a self-hosted server for the sign-in name and changes nothing without it. That answer is protected by TLS alone: a party inside the connection can name another text and learn, one guess for each try of the person, whether the new password holds it. This is accepted; the server itself learns nothing that its record does not already let it guess. They follow the rules of the servers today and are one set for both, applied after NFC:

- at least 12 code points, not counting white space at both ends, and at most 1,024 bytes of UTF-8 in all;
- trimmed and in lower case not on the servers' list of common passwords;
- in lower case not containing `ovumcy` or the normalised sign-in name, neither as typed nor with white space, `-` and `_` removed. A sign-in name shorter than four code points is not looked for. The two small forms of the Greek sigma count as one letter here, and `İ` in lower case is `i`;
- no unpaired surrogates;
- the new password of a change differs from the present one. For a reset nobody can tell.

The password goes into OPAQUE as typed after NFC, white space at the ends included. At sign-in only NFC and the length limit apply. A changed app can set a weak password for its own account.

**Reset.** The recovery code gives a reset token as today. The new record is made when the reset is asked for. A held reset keeps it for its 48 hours and applies it in one transaction with the new recovery code.

**No way back to a password field.** The app has no code that sends a password to a self-hosted server; for the account service this follows with the rest of unit O6. A missing route, a page or broken JSON in place of the answer means "update your server" or "no connection".

**Limits.**

- Registration and reset rely on TLS (RFC 9807, 10.10): nothing earlier vouches for the server's key there.
- The server name protects as far as the server knows its names: not without `ALLOWED_HOSTS`, and not between two servers that share a name, be it another port or path, or a name that belongs to nobody, such as `192.168.1.5` or `localhost`.
- Whoever holds both the database and its key can guess passwords offline, one scrypt run a guess. No scheme with a single server avoids it (RFC 9807, 10.11).
- Whoever sits inside the TLS connection still sees the session token in the answer and can use it.
- JavaScript promises no constant time and cannot overwrite strings or big integers. The app deletes the byte arrays that it holds.
- In the web build the page itself comes from the server, so a dishonest server can read the password as it is typed.

### 2.7 Unlinkable subscription (v2)

1. The account service verifies a store purchase as today and, for an active period, issues Privacy Pass tokens (type `0x0002`) through the blind issuance protocol. It learns that a paying account received tokens, not the token values.
2. The app redeems a token at the sync server to create or renew a **storage account** with its own credentials and no account-service id. The sync server checks the token against the issuer public key and learns only that it is valid and unspent.
3. The two services stop sharing an account id. The bridge keeps issuer-key distribution and abuse controls that carry no per-user identifier.

Limits: timing correlation between issuance and redemption (reduced by batch issuance and redemption at a random later time within the period), a small anonymity set while the user base is small, network addresses unless the user hides them, and the store itself knowing the purchaser.

### 2.8 Version negotiation and downgrade rules (v2)

1. The capability document gains `protocol_versions` (list of integers) and `features` (list of strings). A v2 client requires `2` in the list before it sets up, uploads or restores anything. A server without it gets a request to update; the diary keeps working and nothing is sent.
2. A v2 client neither writes nor opens v3 blobs, v1 packages and the v1 AAD fallbacks, whatever the capability document says. It recognises them only to explain what they are.
3. Compare-and-swap, the state write and a stored recovery package are part of protocol 2. A server that advertises `2` and lacks one of them is reported to the user as incompatible.
4. A server that reports no registry for an account whose chain the device has verified has lost state, or hides it. The device sends its chain again (section 2.5) and never falls back to v1.
5. Once an account has a registry, the server refuses blob writes with `schema_version` below 6 and every v1 package for it, so the account does not depend on an old client behaving well.
6. Unknown `format`, `suite`, `kem_suite` or `min_protocol` values are refused, never parsed best-effort. A registry entry of a later format or protocol is "not supported" and not malformed (2.5, "A later format of an entry").
7. The app never sends a password, so no answer of a server makes it fall back to one. A server without the routes of section 2.6.1 gets the request to update of rule 1. A key-stretching profile that the app does not know is refused.

### 2.9 Limits of a fresh install and of a device with no trusted state

- **Recovery from the phrase alone.** The phrase anchors the registry, so the server cannot add a device of its own. The recovering device cannot know the newest state: the server can present an older genuine chain and backup, including one from before a device was removed, and with the help of that device one that it continued itself (2.5). The person sees the list and decides; a removed device that is kept there by mistake receives the new keys. The device learns of a newer state only when another device's checkpoint reaches it, or when the user compares checkpoint codes between devices.
- **A list continued by a removed device.** A server that hides the removal can, together with the removed device, add entries to the older list. They are valid by every rule. A device that has verified the removal refuses that list, because its trusted entry is not in it. A device that has not yet seen the removal, such as one that was offline, cannot tell and follows the older list: it takes the epoch keys and backups made there, and its own uploads can be read by the removed device. It learns of the split only from another device's checkpoint or a compared code. This is why the app asks to open it on every device that stays after a removal.
- **Phone and phrase both lost.** The backup cannot be opened by anyone. A start-over makes a new one.
- **A single-device user** gets rollback protection relative to that device's own history and no fork detection, because there is nothing to compare with.
- **A device offline for a long time** detects divergence only for the part of history that another device's checkpoint covers.
- **Fork detection depends on the relay.** The operator relays checkpoints and can withhold them. The guarantee is fork consistency: once the devices exchange any checkpoint, a split is detected. An independent witness or transparency log would remove the dependence on the operator's relay (decision DEC-4).
- **Data a revoked device or a superseded phrase already had** stays exposed. Rotation protects later epochs only.
- **A fresh install with no account** has no remote state and no trust decision to make; local tracking never depends on sync.

### 2.10 Decisions

| Id | Decision | Why | Reversible by |
| --- | --- | --- | --- |
| DEC-1 | The device label leaves the server-visible fields and moves, encrypted under `K_label`, into the signed registry. | Labels are user-entered text visible to the operator; the registry is where devices are named. | Keeping a server-visible label field if operator-side support by name is needed. |
| DEC-2 | The generation becomes a counter. | Wall-clock values leak timing and can be pushed ahead of real time; ordering needs only monotonicity. | The wire field stays an integer; a later format can carry time again inside the ciphertext. |
| DEC-3 | `deviceSecretHex` is removed, not given a role. | Device signing and KEM keys are generated separately; an unused secret beside the master key adds exposure and no function. | Re-adding a field to the secrets record. |
| DEC-4 | Fork detection uses device-to-device checkpoints relayed by the sync server, plus an optional checkpoint code compared by eye; no independent witness or transparency log yet. | No new infrastructure or third party; a witness has no demonstrated advantage for multi-device users that outweighs a new dependency. It is the next step if single-device or long-offline users need more. | Adding a witness that countersigns checkpoints; the checkpoint already carries what a witness would sign. |
| DEC-5 | Recovery uses asymmetric keys derived from the phrase, with the combined KEM of DEC-13. | Devices seal new epochs to the recovery key without the phrase; a revoked device learns nothing from the public key. | A symmetric wrap as in v1, at the cost of needing the phrase at every rotation. |
| DEC-6 | Signed JSON is signed and stored as exact bytes, with one fixed way to write it; the blob header is fixed-width binary. This replaces RFC 8785. | The app and the server are written in different languages, and two canonicalizers that disagree on one input would break a chain that cannot be repaired. | Another encoding in a later registry `format`, behind the leading bytes that every format has (2.5). |
| DEC-7 | Padmé padding. | Leaks O(log log L) bits with at most about 12 % overhead and needs no bucket table. | Power-of-two buckets in a later `suite`. |
| DEC-8 | No v1 account is moved to v2, and the v2 client has no v1 reader. | The app has no release, and no install outside the project is known. A move would be the riskiest code in the program and would keep the old format alive. | Before the first release only: adding a one-time move with the phrase. |
| DEC-9 | A device that joins with the phrase shows the verified list and asks which devices to keep. | It fits both a stolen phone and a second phone. Always revoking the others disconnects the first phone each time a second is added. | Revoking all others by default; the entry format allows both. |
| DEC-10 | Removing a device changes the key and only offers a phrase change. The exception is a phrase that the removed device set, or one that is no longer listed: it stays only when the person types it and says that they set it themselves. | The phrase is not on the device, and a forced change leaves outdated paper copies. A phrase that a stranger set would open every later key. | Requiring the change in the app; no format change. |
| DEC-11 | A server without protocol 2 is refused with a request to update. | One format to support, and no silent downgrade. | Not planned; it would need a v1 writer. |
| DEC-12 | A start-over exists, behind fresh credentials, the device lock and a typed word. | Without it, damaged server state could be left only by deleting the account. | Removing the route; no format depends on it. |
| DEC-13 | Keys are sealed with a combined post-quantum and classical KEM from the first v2 blob. | A backup copied today cannot be protected later. The cost is about 1.6 KB per listed device in each entry. | A later `kem_suite`; copies already taken keep the protection they had. |
| DEC-14 | The server checks signatures on arrival, for admission only: registry entries, deliveries, the recovery package and blobs. | An append-only list that accepts rubbish can be blocked for good by one stolen session, and a stolen session could overwrite the backup. | Dropping the check; clients do not rely on it. |
| DEC-15 | A chain ends at 512 entries, and entries and deliveries have a fixed largest size. | A new device downloads and checks the whole chain, and without a limit a member device could make it grow for ever. Ordinary use makes a few entries a year. | Raising a number before the first release; afterwards a server that accepts more first, then the app. |
| DEC-16 | An entry commits to its epoch key. | One dishonest device could otherwise give the devices different keys, or lock the phrase out, and nobody could tell which key is right. | A later `format` without the member. |
| DEC-17 | In the last 64 places of a chain a device can only remove devices. | A device could otherwise fill the chain, and it could then not be removed any more. | Changing the number before the first release; a later `format` afterwards. |
| DEC-18 | An entry holds no list of revoked ids and no `seq` of a device's first entry. | Both follow from the chain, and the list of ids made every later entry larger. | A later `format` with the members. |
| DEC-19 | The sign-in uses P-256 with SHA-256 in place of ristretto255 with SHA-512. | Go's own cryptography rests on the same P-256 arithmetic, and one hash serves the whole suite. | Another suite before the switch-on; afterwards every person sets the password again. |
| DEC-20 | The protocol code of the sign-in is the project's own, on existing curve and hash libraries, without an independent review. Two Go modules are added to the servers: `filippo.io/nistec` v0.0.4 and `filippo.io/bigmod` v0.1.0. | No maintained library covers both the app's engine and the servers. The code is small, follows fixed vectors, and is compared with a third implementation. | The conditions of the switch-on in the roadmap; the missing review is decided again six months after the switch-on or at the first finding in this code, whichever comes first. |
| DEC-21 | The password is stretched by scrypt with 32 MiB and `p = 3` (profile 1). | It runs in the library that the Android app already contains, and a phone with 2 GB of memory can give 32 MiB. More memory would fail exactly there. | A later profile; the record names its own. |
| DEC-22 | An account from before sets its password once more with the recovery code. There is no change at the next sign-in. | A bcrypt hash cannot become a record. Sending the password a last time would leave code in the app that a dishonest server could ask for. | Before the switch-on only. |
| DEC-23 | The server's state between the two requests travels as a sealed ticket. | An unproven request then writes nothing, and a flood of them fills no table. | A table with short-lived rows; the app does not look inside the ticket. |
| DEC-24 | The proof is a header and covers the exact body; a new record of a password change is authenticated in both directions. | Inside the body the proof could not cover the body's bytes. Without the second part somebody inside the TLS connection could guess the new password offline. | Before the servers ship the routes. |
| DEC-25 | Client and server identity stay empty, and the name goes into the OPRF key and not into the OPRF input, where RFC 9807, 9.1, would like to see it as well. | A self-hosted server can move to another address without new passwords. Each name and each server has an OPRF key of its own, which keeps them apart. | Another context label with new records. |
| DEC-26 | No trust-on-first-use pin for self-hosted servers. | A certificate that renews every few weeks would raise an alarm each time, and people would learn to dismiss it. | Adding a pin that the person enters. |
| DEC-27 | Android first; the iPhone gets the native key stretching before its first release. | No iPhone build is planned for the first release. | Doing that unit earlier. |
| DEC-28 | A device can replace the recovery package without an entry, with a signature that also covers the package it replaces. | A wrong package from one device would otherwise leave the phrase useless until the next change of the list, and an entry for each replacement uses up places. Without that signature a stolen session could put an earlier package back. | Removing the request before the server ships it; no stored format depends on it. |
| DEC-29 | The name of the server that the app connected to is part of the context of a sign-in, not of the record. | An answer is then good for one server, and a server can still move. The app sends the name because a proxy may change the `Host` header. | Before the switch-on only. |

## Part 3: Migration plan

v1 accounts are not moved (DEC-8). No step touches the diary on a device, and a stored v1 backup is replaced only by a start-over that the person asks for. The client part stays behind a build switch until every step before it is deployed.

| Step | Change | Data handling | Rollback |
| --- | --- | --- | --- |
| MIG-0 | Sync server: tables and routes for registry entries, deliveries and the recovery package v2; the state write; `protocol_versions` in the capability document. It refuses blob writes with `schema_version` below 6, and v1 packages, for an account that has a registry. | Additive. v1 routes and accounts work as before until the last v1 client is gone. | Remove the routes; the tables are ignored. An older server refuses a newer database, so going back also means restoring its backup. |
| MIG-1 | Account service: stores `recovery_key_id` and the newest entry, issues the permission for a phrase change and a start-over. | New columns, empty until an account uses v2. | Revert; the columns are ignored. |
| MIG-2 | Client switched on: the first v2 sync creates the device keys in their own entry, setup and start-over write v2 only, the v1 writer and reader are deleted. `deviceSecretHex` is already gone (section 1.8). | v1 key material on a device counts as "backup not set up". Setting it up creates new keys and a new phrase. | A build without the switch, for accounts still without v2 state. An account that has v2 state cannot go back. |
| MIG-3, MIG-4, MIG-5 | Withdrawn. They admitted devices to a moved account, converted the v1 rollback floor and deleted the v1 package. | None: v2 counters start at 1 in a new scope. | n/a |
| MIG-6 | Sign-in without sending the password (section 2.6.1). The servers offer the new routes beside the password fields. An account from before resets its password once with the recovery code, and the record takes the place of the bcrypt hash. Later the servers refuse every password field with one fixed answer. | The password may stay the same. The reset ends all sessions and gives a new recovery code; with a second factor and no current code it waits 48 hours. An account that never resets keeps its bcrypt hash and cannot sign in from the new build. | None for an account that has a record: a build or a server from before cannot sign it in. A server goes back only together with its database backup. |
| MIG-7 | Storage accounts redeemed with Privacy Pass tokens; existing hosted accounts are offered a move that creates a storage account and re-uploads under it. | The old storage account is purged only after the new one holds a verified blob. | Keep the bridge-minted account until the user confirms. |

A device with unsynced local changes always keeps them: every step that replaces remote state first checks that the local database is the newest known state, or asks the user, as the v1 upload-over-backup confirmation does.

### 3.1 Before installing the first v2 build over an early build

The v2 build does not open a v1 backup, and uninstalling the app deletes the diary; on Android the app opts out of the platform's own backup. On every device that holds a diary:

1. If the diary exists only as a server backup, restore it with the early build first.
2. Export a JSON file with the range set to all records, and keep it off the device. The export covers only the chosen range.
3. Check the file in the import preview.
4. Have the recovery code of the account at hand, or make a new one in the early build. The new build signs in only after a password reset with that code (MIG-6). Without the code a new account is needed; the diary stays on the phone.
5. Install the new build over the old one. A build signed with another key cannot be installed that way; the old app then has to be removed, and the file is the only way to carry the diary over.
6. Start the backup over from the device with the fullest diary. A device that joins later receives that backup in place of its own diary.

An import adds day records, symptoms and pregnancy records. On a device that has been through onboarding it does not restore cycle settings, reminders and preferences.

An early build that meets a v2 account refuses to restore it as made by a newer app, and the server refuses its uploads. Its local diary is untouched.
