# Cryptographic test vectors

`crypto-vectors.v1.json` holds one vector per cryptographic format the app writes or reads, with
every input (key, nonce, associated data, plaintext) and the exact output. All values are
synthetic; the recovery phrase is the published BIP-39 reference vector for entropy `0x7f` × 16.

| Kind | Format | Where the app uses it |
|---|---|---|
| `payload_aead` | XChaCha20-Poly1305 envelope `{algorithm, nonceHex, ciphertextHex}` | every AEAD call (`src/security/payload-crypto.ts`) |
| `local_data` | stored row: the envelope as JSON, AAD `ovumcy-local-v1\|table\|rowKey` | on-device encrypted rows |
| `sync_snapshot` | snapshot envelope under the v3 AAD `ovumcy-sync-v3\|schema\|generation`, and the legacy v2 and v1 AADs a restore still opens; `blob` is what the server stores (`ciphertextBase64`, `checksumSHA256`) | sync upload and restore |
| `recovery_wrap` | master key wrapped under the recovery phrase (BIP-39 seed → HKDF-SHA256), with the phrase fingerprint | the recovery package on the server |
| `partner_share` | invite key, per-grant key and the projection envelope with its keyed digest, in the form from before padding, which readers still open; the app now adds trailing spaces to the payload, up to a stepped size | partner sharing |

`negative` lists mutations of those vectors that every reader must refuse: a flipped ciphertext
byte, another row key, a relabelled generation, another device id for a v1 blob, another recovery
phrase, a changed access level, a wrong digest.

## Protocol v2

`crypto-vectors.v2.json` covers the primitives of the target protocol, sections 2.3 to 2.5 of the
[specification](../protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md). The app does not use these formats
yet. Another repository copies the file unchanged; `madeBy` in it says how it was made.

| Kind | What a reader checks |
|---|---|
| `recovery_keys` | phrase → BIP-39 seed → signing and KEM seeds → public keys and `recovery_key_id` |
| `device_keys` | public keys from the two seeds |
| `epoch_keys` | `K_blob` and `K_label` from an epoch key and `scope_id`, and the `epoch_key_commit` of that key for `epoch` |
| `registry_entry` | `bodyUtf8` is the exact signed text; its entry hash, the signed message, the signature and the co-signature. The four entries form a chain: genesis, a second device, a phrase change with a new epoch, and the removal of the second device. `label_ct` holds filler bytes, not a sealed label |
| `registry_late_entry` | the same members, for four entries with `seq` 446 to 449 that follow each other. The entries before them are not in the file, so a reader takes the first one as its newest entry and checks the others against it: a device changes a name in the last ordinary place, a device revokes another one and changes the phrase in the first of the last places, and the recovery key adds a device after that |
| `device_label` | `labelCt` opens under `K_label` of `epochKeyHex` with `aadHex` to `paddedHex`, which holds `openedUtf8`. The other two cut a name that is too long: one of two bytes a character, and one of four, where three bytes stay unused |
| `epoch_delivery` | the signature, and opening `enc` and `ct` from the body with `recipientKemSeedHex`, `infoHex` and `aadHex`. `encapsulationRandomHex` (ML-KEM part first) repeats the sealing where a library allows it |
| `package_replacement` | the replacement of the recovery package without an entry (section 2.5, "Replacing the recovery package alone"): `storedPackage` and `newPackage` name two `epoch_delivery` vectors, the first by device A and the second by device B. `replacesHex` is the SHA-256 of the stored one's body, and `signedMessageHex` is what device B signed |
| `backup_envelope` | `envelopeHex` is the whole v5 envelope. Its header holds the listed values, `headHex` is its state head, `signedMessageHex` is what the author signed, and it opens to `snapshotUtf8` under `K_blob` of `epochKeyHex`; `paddedLength` counts the bytes under the cipher without the tag. The two form a chain: the first backup, and the next one by another device |

Every reader refuses each case in `negative`:

- `signature`: complete inputs. Two of them carry a public key of small order, which
  `crypto/ed25519` of the Go standard library accepts; `note` marks them.
- `package_replacement_signature`: the vector named by `against` with this `signatureHex` instead. Each is
  a genuine signature over something else, or by another listed device than the sender of the package.
- `sealing_key`: a complete X-Wing public key. In two of them the X25519 part, the last 32 bytes, is
  a second encoding of a point: the top bit set, or a value at or above 2^255 − 19. X25519 libraries
  accept both, so a reader compares the bytes itself. To the other three nobody can seal: the X25519
  part is of low order, or an ML-KEM coefficient is not below the modulus.
- `registry_chain`: an entry that may not follow the entries named by `after`, oldest first; an empty
  `after` makes it a first entry. It is signed and right in everything but `rule`, the app's name for
  the broken rule. Where `after` names late entries, the first of them is taken as it is.
  `chain-known-device-and-replaced-phrase-in-one-entry` breaks two rules, and `rule` is the one that
  section 2.5, rule 4, names first.
- `signed_object`: `objectUtf8` is a whole object as it travels, in place of a registry entry. Its `body`
  is missing, no text, or spelled in another letter case, and `reason` is always `malformed`.
- `epoch_delivery_key`: the members of `epoch_delivery`. The signature is right and the delivery opens to
  `epochKeyHex`, which is not the key that `registry-phrase-changed` commits to. A server cannot see it.
- `device_label_open`: a `labelCt` that does not open to a name for `deviceIdHex`, with the epoch key
  and `scope_id` of the `device_label` vectors. An entry that carries it stays valid.
- `signed_body`: replace the first `find` in the `bodyUtf8` of the vector named by `against`.
  Encoding the parsed value again catches the changes of form; lengths, alphabets and allowed values
  need checks of their own. `reason` is `malformed`, or `unsupported` for an entry of a later format or
  protocol, which a reader has to tell apart (section 2.5, "A later format of an entry").
- `epoch_delivery_open`: open the named vector with the values in `change`, or after `edit`.
- `backup_envelope`: a complete envelope, read by a device whose newest registry entry is
  `registry-phrase-changed` and whose newest verified backup is the vector named by
  `newestBackup`. `refusedAt` and `reason` are the app's step and result. A server has no epoch key
  and does not know what a device has verified: it refuses the cases with `publicCheckRefuses` true,
  which the format, `scope_id`, `epoch`, the author, a `registry_seq` above the newest entry's `seq` and
  the signature show on their own, given a declared generation equal to the counter in the header.

`src/security/protocol-v2-vectors.test.ts` keeps the file equal to what the code produces.
`src/security/protocol-v2-published-vectors.test.ts` runs the published vectors of RFC 8032, RFC 9180,
the X-Wing draft and draft-ietf-hpke-pq, stored with their sources in
`src/security/__fixtures__/protocol-v2-published-vectors.json`.

## Sign-in without sending the password

Three files cover section 2.6.1 of the specification. The app and the servers do not use it yet. A
server copies the files unchanged and runs its half against them.

| File | Content |
|---|---|
| `opaque-published.json` | RFC 9807, C.1.5 and C.1.6 (P-256 with SHA-256) and C.2.3 (a name without an account); three scrypt vectors of RFC 7914. `sources` names the origin |
| `opaque-vectors.v1.json` | the products' own values with key-stretching profile 1 |
| `opaque-cases.v1.json` | 300 cases with inputs of many lengths, also ones that the products do not use |

In `opaque-vectors.v1.json`:

| Member | What a reader checks |
|---|---|
| `stretch` | profile 1: `scryptInputUtf8` is the lowercase hex of the OPRF output and goes in as text |
| `registrations` | the request, response and record from the listed random values; `typedPassphrase` becomes `passphraseBytesHex` by NFC (one is typed with a combining mark); `storedValue` is the text in the server's database, with `1` as the key id |
| `signIns` | KE1, KE2, KE3 and the session key; `confirmHex` over `purpose`, `target` and the bytes of `bodyUtf8`. With `result` `name_or_password_wrong` the app stops at the envelope and sends no KE3; `unknown-name` is answered from a record that belongs to nobody |
| `newRecordAnswers` | `registration_mac` of a password change: the session key of `signIn` over the request and response of `registration` |
| `contexts`, `recordTickets` | the label of every purpose, a context with the `serverName` beside it |
| `serverNames` | the name that the app sends and computes with for each `url`; a server takes each `name` as it is |
| `points` | one valid point, and nine encodings that both halves refuse |

A row of `opaque-cases.v1.json` holds the values named by `columns`, in hex apart from the first two.
An empty identity means that the public key stands in its place. `record` differs from `upload` only
for `unknown_name`. `stretch` is `none` (the OPRF output itself) or `scrypt_4096_8_3_raw` (its raw
bytes, a salt of 16 zero bytes, 32 bytes). `export` is empty where the sign-in fails.

`src/security/opaque-vectors.test.ts` makes the two generated files with the test-only code in
`src/test/opaque-reference.ts` and checks all three on every run; of the 300 cases it takes every
tenth, because one takes about 0.4 s.

The client half of the app runs against the same files in every pull request:

- `src/security/opaque-client-cases.test.ts`: all 300 cases;
- `src/security/opaque-client-vectors.test.ts`: RFC 9807, C.1.5 and C.1.6, and `opaque-vectors.v1.json`.
  C.2.3 holds nothing that a client computes. The export key is not compared, because the app does not
  derive it;
- `src/security/opaque-checks.test.ts`: a test for every check that the specification asks of the app,
  and a run without each check, which that test has to notice.

On 2026-12-29 `github.com/bytemare/opaque`, a third implementation in Go, recomputed the 300 cases, a
separate Go program recomputed the server's half of both files, and OpenSSL's scrypt gave the same
profile 1 and RFC 7914 values. None of this is a review by somebody outside the project.

`stretch` and the RFC 7914 vectors also run through the code of the app. The unit tests use the web
engine (`src/security/opaque-key-stretching.test.ts`, `src/security/platform-scrypt.test.ts`).
`.github/workflows/scrypt-device.yml` uses the native one: it builds the small app in
`e2e/android-scrypt` and runs it on emulators with Android 7 and 14, whenever the module, the version
of Conscrypt or one of the two vector files changes. That takes about a quarter of an hour, so it is
not a required check.

## Checks

`src/security/crypto-test-vectors.test.ts` (part of `npm test`, so every pull request) rebuilds
`crypto-vectors.v1.json` through the app's own encrypt functions with the nonces fixed and requires it to match byte
for byte, opens every vector through the app's decrypt functions, and requires each negative case
to be refused.

A format change that keeps old data readable leaves a file unchanged. A deliberate new format
version adds a new file beside the old ones, so readers of the old version stay tested;
`OVUMCY_WRITE_CRYPTO_VECTORS=1` regenerates a file from its test.

## Servers

ovumcy-sync-community and ovumcy-managed store these blobs and packages without opening them. They
do not read `crypto-vectors.v1.json` yet; a server-side check of the `blob` checksum and of package
shapes against it is open in the security program. ovumcy-sync-community keeps a copy of
`crypto-vectors.v2.json` and runs its registry checks against it.
