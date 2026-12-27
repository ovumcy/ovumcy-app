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
| Device secret (`deviceSecretHex`) | 32 random bytes | secure storage | never; no code reads it (see decision DEC-3) |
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

**Partner projection.** Plaintext `{ schemaVersion: 1, generatedAt, generation, accessLevel, ownerAccountID, grantID, profile, dayLogs, symptomRecords, summarySnapshot? }`, sealed under `K_grant`; uploaded with `schema_version`, an HMAC digest as `checksum_sha256`, `ciphertext_base64`, `ciphertext_size` and `source_invite_id`.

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

## Part 2: Target protocol (v2)

### 2.1 Goals and invariants

The v2 protocol keeps every v1 confidentiality property and adds integrity and authorization properties that hold against a malicious operator. Each invariant names the stage that establishes it (see [REMEDIATION_ROADMAP.md](REMEDIATION_ROADMAP.md)).

| Id | Invariant | Stage |
| --- | --- | --- |
| INV-1 | The server never holds a key, phrase or plaintext that decrypts health data. | v1, kept |
| INV-2 | A device is authorized only by a signature from an already-authorized device or from the recovery key. Server rows are not an authority. | D |
| INV-3 | A revoked device and a holder of a superseded recovery phrase receive no key of any later epoch. | R |
| INV-4 | Every snapshot is signed by an authorized device, names its predecessor, and carries a strictly increasing counter. A device never accepts a state older than the newest it has verified. | C |
| INV-5 | Two devices that exchange checkpoints detect any divergence of the history they were shown. | F |
| INV-6 | Ciphertext length reveals the snapshot size only to within the padding bucket; no server-visible field carries wall-clock time chosen by the client or a user-entered label. | M |
| INV-7 | Every hash or KDF input is domain-separated and keyed where it covers secret or low-entropy data; the one exception is `recovery_key_id` (section 2.5), an unkeyed tag that is safe only because the phrase has 128 bits of entropy. No unused secret is generated or stored. | H |
| INV-8 | The password never reaches the server, and a server-side account compromise cannot authorize a device, rotate an epoch or replace a recovery package. | A (with D, R) |
| INV-9 | The party that sees the payment cannot link it to the storage account, and the storage server cannot learn the payment identity. | U |
| INV-10 | A client never silently downgrades: a protocol version or security feature it has seen in use for an account is required from then on. | all |

Non-goals: preventing the operator from withholding or deleting data (availability), hiding that an account exists or when it syncs at coarse granularity, and protecting data that a device or phrase holder legitimately had before it was revoked.

### 2.2 Primitives (v2)

| Purpose | Choice | Status |
| --- | --- | --- |
| AEAD | XChaCha20-Poly1305 (unchanged) | in use |
| KDF, MAC | HKDF-SHA256, HMAC-SHA256 | in use |
| Device and recovery signatures | Ed25519 (RFC 8032), strict verification | verification in use; signing new |
| Key delivery to devices and to the recovery key | HPKE (RFC 9180) base mode, `DHKEM(X25519, HKDF-SHA256)`, `HKDF-SHA256`, `ChaCha20Poly1305`; each delivery is also signed by the sending device | candidate |
| Password authentication | OPAQUE (RFC 9807), ristretto255 + SHA-512, Argon2id as the key-stretching function | candidate, client and both servers |
| Unlinkable entitlement | Privacy Pass (RFC 9576, 9577, 9578), publicly verifiable token type `0x0002` (blind RSA, RFC 9474) | candidate; Ovumcy Cloud issues, sync server verifies |
| Padding | Padmé | candidate |
| Canonical encoding of signed JSON | RFC 8785 (JSON Canonicalization Scheme) | candidate |

No custom primitive is introduced. A library moves from "candidate" to "in use" only after its review status (published third-party audits, conformance to the RFC test vectors, maintenance, React Native support) is recorded in the evidence register. Device signatures and HPKE are classical; the entitlement signature stays post-quantum; the recovery phrase keeps its 128-bit entropy, which remains the narrowest post-quantum margin.

### 2.3 Key hierarchy

```
recovery phrase (BIP-39, 128-bit)
  seed = BIP-39 seed (PBKDF2-HMAC-SHA512, 2048)
    recovery_sig_sk  = Ed25519 seed  HKDF(seed, salt="ovumcy/v2", info="ovumcy/v2/recovery-sig")
    recovery_kem_sk  = X25519 sk     HKDF(seed, salt="ovumcy/v2", info="ovumcy/v2/recovery-kem")

device (per install)
  device_sig_sk  Ed25519, random
  device_kem_sk  X25519, random

epoch key K_e (32 random bytes, one per epoch)
  K_blob   = HKDF(K_e, salt=scope_id, info="ovumcy/v2/blob")
  K_label  = HKDF(K_e, salt=scope_id, info="ovumcy/v2/device-label")
```

Devices hold the recovery public keys only. A device can therefore seal a new epoch key to the recovery key without knowing the phrase, and a revoked device that kept a public key learns nothing from it. `scope_id` is 16 random bytes chosen at genesis; it names the account's cryptographic state independently of any server account id.

### 2.4 Domain-separation table (v2)

Every label is ASCII, prefixed `ovumcy/v2/`, and used for exactly one purpose. A label is never reused across primitives.

| Label | Primitive | Input bound |
| --- | --- | --- |
| `ovumcy/v2/recovery-sig` | HKDF info | recovery signing seed |
| `ovumcy/v2/recovery-kem` | HKDF info | recovery KEM key |
| `ovumcy/v2/blob` | HKDF info | snapshot key from `K_e` |
| `ovumcy/v2/device-label` | HKDF info | device label key from `K_e` |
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
| `ovumcy/v2/label-aad` | AEAD AAD prefix | encrypted device label, bound to `scope_id ‖ device_id` |
| `ovumcy/v2/partner-grant` | HKDF salt | partner grant key (replaces `ovumcy-partner-share-grant-v1` at the next partner format) |

Integers are big-endian at the stated width. A variable-length byte string inside a hash or signature input is prefixed with its 4-byte length.

### 2.5 Objects (v2)

**Device keys.** Generated on the device at first v2 sync and kept in OS secure storage with the existing this-device-only class. `device_id` stays 16 random bytes and is the identifier the server already uses. `deviceSecretHex` is removed.

**Signed device registry.** An append-only chain of entries. Each entry is a JSON object canonicalized with RFC 8785:

```
{
  "format": 1,
  "scope_id": <hex 16>,
  "seq": <uint64, genesis = 0>,
  "prev": <hex 32 of the previous entry hash; zeros at genesis>,
  "epoch": <uint32>,
  "min_protocol": 2,
  "recovery_sig_pk": <hex 32>,
  "recovery_kem_pk": <hex 32>,
  "devices": [
    { "device_id": <hex 16>, "sig_pk": <hex 32>, "kem_pk": <hex 32>,
      "added_seq": <uint64>, "label_ct": <base64 AEAD of the label under K_label> }
  ],
  "revoked": [<device_id>, ...],
  "signer": <device_id or "recovery">,
  "cosigner": <"recovery" or absent>,
  "sig": <hex 64>,
  "cosig": <hex 64 or absent>
}
```

`entry_hash = SHA-256("ovumcy/v2/registry-hash" ‖ JCS(entry without sig, cosig))`. `sig` and `cosig` are Ed25519 over `"ovumcy/v2/registry-sig" ‖ entry_hash`. Rules:

1. Genesis is signed by the recovery key and lists the creating device.
2. A later entry is valid if `prev` is the hash of the entry at `seq − 1`, its signer is a device listed and not revoked in the entry at `seq − 1` (or the recovery key), and its change is one of: add a device; revoke devices and advance the epoch (rule 5); change the recovery keys and advance the epoch (rule 3); replace the device set with the recovering device and advance the epoch (rule 4); advance the epoch alone. Any other combination is invalid.
3. A recovery-key change (phrase change) carries a `cosig` by the new recovery key and advances the epoch.
4. A device that recovers with a phrase never trusts the device set it is shown: it appends an entry signed by the recovery key that lists only itself, revokes every other device and advances the epoch. Other devices are then re-admitted one by one. A revocation the server withheld therefore cannot leave a revoked device with the new epoch key.
5. Revoking a device advances the epoch in the same entry.
6. Genesis records the v1 phrase fingerprint and the last v1 generation the creating device knew, so a later device can tell a genuine first genesis from a second one and never falls back to the v1 package.
7. The server stores entries and serves them in order; it never creates one.

**Epoch and key delivery.** On every epoch advance the rotating device draws `K_{e+1}`, re-encrypts the snapshot under it, and for each listed device produces

```
delivery = { scope_id, epoch, recipient_id, registry_hash, enc, ct, sender_id, sig }
enc, ct  = HPKE.Seal(pk = recipient kem_pk,
                     info = "ovumcy/v2/epoch-delivery" ‖ scope_id ‖ epoch ‖ recipient_id,
                     aad  = registry_hash, pt = K_{e+1})
sig      = Ed25519(sender sig_sk, "ovumcy/v2/epoch-delivery-sig" ‖ SHA-256(JCS(delivery without sig)))
```

The **recovery package v2** is the same object addressed to the recovery key (recipient id `"recovery"`, `info` prefix `ovumcy/v2/recovery-package`). Its server-visible tag `recovery_key_id = SHA-256(recovery_kem_pk)[0..16]` replaces the v1 phrase fingerprint as the compare-and-swap value. Like the v1 fingerprint it is a deterministic function of the phrase and is safe only because the phrase has 128 bits of entropy. Because the sync server keeps one blob per account and the blob is re-encrypted at every epoch, only the current epoch key is needed to read current data.

**Blob envelope v5 (binary).** Sent base64-encoded in the existing `ciphertext_base64` field, with `schema_version` set to 6 (snapshot schema 5 is already in use, and a v1 client refuses any value above the one it knows as "from a newer app"). The `format` byte in the header numbers this envelope and is separate from `schema_version`.

```
header:
  format          u8      = 5
  suite           u8      = 1   (XChaCha20-Poly1305, Ed25519, SHA-256, Padmé)
  scope_id        [16]
  epoch           u32
  counter         u64     strictly increasing; the first v5 blob uses the stored v1 generation + 1
  registry_seq    u64     registry entry the author had verified
  prev_head       [32]    zeros for the first v5 blob
  author_id       [16]
nonce             [24]
ciphertext        AEAD(K_blob, nonce, aad = "ovumcy/v2/blob-aad" ‖ header, pt = padded)
signature         [64]    Ed25519(author sig_sk, "ovumcy/v2/blob-sig" ‖ head)

padded = u32 plaintext_length ‖ snapshot bytes ‖ zero bytes up to Padmé(4 + plaintext_length)
head   = SHA-256("ovumcy/v2/head" ‖ header ‖ nonce ‖ SHA-256(ciphertext))
```

The wire `generation` carries `counter`; the server's strictly-greater check is unchanged and its clock ceiling does not apply to v5 blobs. The snapshot schema version moves inside the plaintext. A reader rejects the blob unless the signature verifies, the author is listed and not revoked in the newest registry entry the reader has verified, `registry_seq` and `epoch` are not lower than those of the predecessor blob, and `epoch` is the current epoch of that newest entry. Checkpoints signed by a revoked device are ignored.

**State head and checkpoint.** Besides the current blob, the sync server keeps the append-only list of v5 headers with their nonce, `SHA-256(ciphertext)` and signature (about 170 bytes each). A device holding head `h_n` accepts a new head `h_m` only after fetching headers `n + 1` to `m` and checking every link, signature and registry reference. A checkpoint is

```
{ scope_id, device_id, counter, head, registry_seq, registry_hash, epoch, sig }
sig = Ed25519(device sig_sk, "ovumcy/v2/checkpoint-sig" ‖ SHA-256(JCS(fields without sig)))
```

Each device posts its latest checkpoint after every verified upload or restore, and on every sync fetches the others' and checks that each head lies on the chain it has verified, fetching headers back to that counter when needed. A mismatch is a detected fork: the app stops syncing for the account and tells the user. The app can also show a short code derived from the latest checkpoint so two devices can be compared by eye.

**Encrypted device label.** `label_ct = AEAD(K_label, aad = "ovumcy/v2/label-aad" ‖ scope_id ‖ device_id, label)`. The entry that advances the epoch re-encrypts every listed label under the new `K_label`, so a device admitted later can read them. The plaintext `device_label` field is sent as a fixed placeholder until the server drops it.

**Partner share.** The key schedule is kept. The next partner format adds the owner's device signature over each projection, replaces the grant HKDF salt with `ovumcy/v2/partner-grant`, removes the unkeyed digest fallback, and pads projections with Padmé.

### 2.6 Authentication (v2)

- **OPAQUE** replaces the password field on registration, sign-in, step-up and password change on both servers. The server stores the OPAQUE registration record and never sees the password or a password-equivalent hash. The OPAQUE export key derives no data key: health-data keys stay independent of the password.
- **Data-affecting changes need device signatures.** Attaching a device, advancing the epoch and replacing the recovery package take effect on other devices only when signed as in 2.5. A server-side account takeover (stolen password, leaked recovery code, operator) can still delete or withhold data, but cannot make a device trust a new member or a new key.
- **TOTP** stays a second factor against outside attackers. It is not an operator bound and is not described as one. Stage A decides how its secret is held apart from the database environment.
- **Certificate pinning** covers the hosted hosts on both platforms with a fail-safe expiry policy, and the trust-on-first-use pin for self-hosted endpoints is enforced.
- **Entitlement tokens** are verified with production keys and `sub` bound to the active account until stage U replaces `sub` with an unlinkable token.

### 2.7 Unlinkable subscription (v2)

1. The account service verifies a store purchase as today and, for an active period, issues Privacy Pass tokens (type `0x0002`) through the blind issuance protocol. It learns that a paying account received tokens, not the token values.
2. The app redeems a token at the sync server to create or renew a **storage account** with its own credentials and no account-service id. The sync server checks the token against the issuer public key and learns only that it is valid and unspent.
3. The two services stop sharing an account id. The bridge keeps issuer-key distribution and abuse controls that carry no per-user identifier.

Limits: timing correlation between issuance and redemption (reduced by batch issuance and redemption at a random later time within the period), a small anonymity set while the user base is small, network addresses unless the user hides them, and the store itself knowing the purchaser.

### 2.8 Version negotiation and downgrade rules (v2)

1. The capability document gains `protocol_versions` (list of integers) and `features` (list of strings). A v2 client requires `2` in the list for any account whose registry exists.
2. `min_protocol` in the signed registry is authoritative: once an account has a registry, a client refuses v3 blobs, v1 packages and the v1 AAD fallbacks for it, whatever the capability document says.
3. Compare-and-swap, atomic re-key and a stored recovery package are required for a v2 account. A server that lacks any of them is reported to the user as incompatible.
4. A v2 client never writes a v3 blob or a v1 package for an account, and treats a server that reports no registry for an account whose genesis it has seen as incompatible.
5. Unknown `format`, `suite` or `min_protocol` values are refused, never parsed best-effort.

### 2.9 Limits of a fresh install and of a device with no trusted state

- **Recovery from the phrase alone.** The phrase anchors the registry, and the recovering device starts a fresh device set and epoch (rule 4 in 2.5), so it cannot be given a forged device set or a key a revoked device knows. The other devices must be re-admitted afterwards. It cannot know the newest counter: the server can present an older genuine head. The device learns of a newer state only when another device's checkpoint reaches it, or when the user compares checkpoint codes between devices.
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
| DEC-5 | Recovery uses asymmetric keys derived from the phrase. | Devices seal new epochs to the recovery key without the phrase; a revoked device learns nothing from the public key. | A symmetric wrap as in v1, at the cost of needing the phrase at every rotation. |
| DEC-6 | Signed JSON objects use RFC 8785; the blob header is fixed-width binary. | Registry entries and checkpoints are small and inspectable; the blob is large and hashed. | Deterministic CBOR in a later registry `format`. |
| DEC-7 | Padmé padding. | Leaks O(log log L) bits with at most about 12 % overhead and needs no bucket table. | Power-of-two buckets in a later `suite`. |

## Part 3: Migration plan

No step deletes user data. Each step ships separately on each side with a migration test, and states its rollback.

| Step | Change | Data handling | Rollback |
| --- | --- | --- | --- |
| MIG-0 | Servers store opaque registry entries, deliveries, headers and checkpoints; the capability document lists `protocol_versions`; the server refuses blob writes with `schema_version` below 5 for an account that has a registry. | Additive tables and routes; v1 clients unaffected until their account has a registry. | Remove the routes; the tables are ignored. |
| MIG-1 | Client creates device keys and drops `deviceSecretHex`. | Secrets record gains keys; nothing uploaded. | An older client ignores the new fields. |
| MIG-2 | Genesis: the first v2 device asks the user to type the current phrase (or to create a new one if it is lost), derives the recovery keys, writes the registry genesis, draws `K_1`, and uploads the v5 blob and a recovery package v2. The v1 package stays until MIG-5. | The v3 blob is replaced by a v5 blob of the same data; the device keeps its local database throughout. | A v2 client never writes v3 again (2.8, rule 4). Until MIG-5 the v1 package and master key still exist, so a release that withdraws v2 can restore the account to v1 from any device's local data; that is a release rollback, not a client fallback. |
| MIG-3 | Other devices verify the registry on their next sync and are admitted by a signed entry (from a device that approves them, or from the recovery key after the user types the phrase), then receive `K_1`. | A device that has not upgraded sees blob format 5, refuses it as from a newer app and reports that an update is required; its local data is untouched. | As MIG-2. |
| MIG-4 | Rollback floor and generation move to counter semantics, checked against the header chain. | The local floor is replaced by the verified head. | Keep the old floor until MIG-5. |
| MIG-5 | Once every listed device has upgraded, or the user confirms, the client deletes the v1 package and sets `min_protocol` 2 for the account. | The v1 master key is erased from secure storage. | None: from here the account is v2 only. The app announces the step before it runs. |
| MIG-6 | OPAQUE registration at the next sign-in; the server keeps the bcrypt hash until the OPAQUE record exists, then deletes it. | Accounts that never sign in again keep the bcrypt hash. | Before deletion, fall back to the hash; after, OPAQUE only. |
| MIG-7 | Storage accounts redeemed with Privacy Pass tokens; existing hosted accounts are offered a move that creates a storage account and re-uploads under it. | The old storage account is purged only after the new one holds a verified blob. | Keep the bridge-minted account until the user confirms. |

A device with unsynced local changes always keeps them: every step that replaces remote state first checks that the local database is the newest known state, or asks the user, as the v1 upload-over-backup confirmation does.
