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
| `partner_share` | invite key, per-grant key and the projection envelope with its keyed digest | partner sharing |

`negative` lists mutations of those vectors that every reader must refuse: a flipped ciphertext
byte, another row key, a relabelled generation, another device id for a v1 blob, another recovery
phrase, a changed access level, a wrong digest.

## Checks

`src/security/crypto-test-vectors.test.ts` (part of `npm test`, so every pull request) rebuilds the
file through the app's own encrypt functions with the nonces fixed and requires it to match byte
for byte, opens every vector through the app's decrypt functions, and requires each negative case
to be refused.

A format change that keeps old data readable leaves this file unchanged. A deliberate new format
version adds a new file (`crypto-vectors.v2.json`) beside this one, so readers of the old version
stay tested; `OVUMCY_WRITE_CRYPTO_VECTORS=1` regenerates a file from the test.

## Servers

ovumcy-sync-community and ovumcy-managed store these blobs and packages without opening them. They
do not read this file yet; a server-side check of the `blob` checksum and of package shapes
against it is open in the security program.
