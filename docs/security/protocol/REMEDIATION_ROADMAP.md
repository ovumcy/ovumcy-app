# Remediation Roadmap

_Part of the [Ovumcy security policy](../../../SECURITY.md). Formats referenced here are defined in [CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md](CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md); threats and invariants in [THREAT_MODEL.md](THREAT_MODEL.md)._

The hardening work is split into stages, each identified by a letter. A stage lands as PR-sized units in each repository it touches, in the order listed. Every stage follows the same cycle: threat-model rows and invariants → implementation in every touched repository → positive, negative and adversarial tests → migration check → security review → documentation → residual risks written back to the threat model. Changes to authentication, persistent schema or a public interface state their plan and rollback before the first such change.

Repositories: **app** (`ovumcy-app`), **sync** (`ovumcy-sync-community`), **cloud** (the Ovumcy Cloud account service).

## Order

```
S0 (this specification)
 ├─ V  verification harness
 ├─ foundation: D, R, P and C1 (one blob format, with padding) ── first release of the app
 │    ├─> C2, C3  header log ──> F  fork consistency
 │    └─> M, H  metadata, hash and legacy cleanup
 ├─ A  authentication ──> U  unlinkable subscription
 └─ B  verifiable builds (independent)
all stages ──> reassessment ──> published per-release evidence
```

The foundation comes before the first release: the phrase-derived keys, the signed genesis and the blob format are cheap while nobody holds a backup, and each would later need every person to act with the phrase in hand. The other stages change neither keys nor backups and can follow the release.

C1 comes before D3 is used and before R4: a device checks the author of a blob and re-encrypts under a new epoch only in the v5 format. Otherwise the blob format would change twice.

### Foundation, in order

One pull request each. The app part stays behind a build switch that is off until the last step.

| Step | Repo | Units | Content | After |
| --- | --- | --- | --- | --- |
| 1 | app | S0 | This specification, the threat model and this roadmap corrected. | |
| 2 | app | R1 | Primitives and fixed test vectors, not wired. | 1 |
| 3 | sync | D2 | Registry entries and deliveries: storage, routes, admission checks, `protocol_versions`. | 1 |
| 4 | sync | R2 | The state write; v1 blobs and packages refused for a v2 account; start-over. | 3 |
| 5 | sync | R3 | Bridge: `recovery_key_id`, newest entry, one-use permission; account purge covers the new tables. | 4 |
| 6 | sync | D5 | Device rows serve sessions only. | 3 |
| 7 | cloud | D4 | `recovery_key_id` and the newest entry stored and named at the mint. | 5 |
| 8 | cloud | R3 | Password and code check that issues the permission. | 5 |
| 9 | app | D1 | Device keys in their own secure-storage entry. | 2 |
| 10 | app | D3, M2 | Registry: build, verify, store; encrypted labels. | 2, 9 |
| 11 | app | C1 | Blob envelope v5. | 2 |
| 12 | app | P1 | Setup and uploads in v2. | 4, 7, 10, 11 |
| 13 | app | P2 | A new device with the phrase; receiving a newer epoch. | 12 |
| 14 | app | R4 | Removing a device changes the key. | 6, 13 |
| 15 | app | R5 | A phrase change changes the key. | 8, 14 |
| 16 | app | P3 | Lost server state, start-over, request to update the server. | 4, 8, 13 |
| 17 | app | P4 | Device list screen, texts, trust model, privacy text. | 14, 15, 16 |
| 18 | app | P5 | Adversarial and two-device runs. | 17 |
| 19 | app | P6 | Switch on; v1 writer and reader deleted. | 18, both servers deployed |

## Units

### V: Verification harness

| # | Repo | Unit |
| --- | --- | --- |
| V1 | app | Malicious-server test double for the sync and account APIs that can replay, reorder, fork, strip capability flags and reject fields. |
| V2 | app | Known-answer test vectors for every v1 label in the specification section 1.3, so later changes are caught. |
| V3 | app | Network capture test with canary records: no canary value appears in any request. |

### D: Device keys and signed registry

| # | Repo | Unit |
| --- | --- | --- |
| D1 | app | Device signing and KEM keys in a secure-storage entry of their own; remove `deviceSecretHex`. |
| D2 | sync | Store and serve registry entries as exact bytes, ordered and append-only; check size, order and signatures on arrival, for admission only; list `protocol_versions`. |
| D3 | app | Registry genesis, entry creation and verification (rules 1 to 6, 8 and 9 of section 2.5); a device refuses blobs whose author is not in the verified registry. |
| D4 | cloud | Session mint carries `recovery_key_id` and the newest registry entry, and implies no device authority. The app sends registry entries directly to the sync server; the account service does not carry them. |
| D5 | sync | Server device rows serve sessions only; the row limit does not block a recovery. |

### R: Key epochs and recovery package v2

| # | Repo | Unit |
| --- | --- | --- |
| R1 | app | Recovery key derivation (`ovumcy/v2/recovery-sig`, `ovumcy/v2/recovery-kem`); signing; seal and open of deliveries with the combined KEM; the library choice recorded; known-answer tests. |
| R2 | sync | The state write: registry entries, deliveries, recovery package v2 and blob in one transaction, with the expected newest entry and generation; signatures checked on arrival, also for later blob writes; start-over; v1 blobs and packages refused for an account with a registry. |
| R3 | sync, cloud | Phrase change and start-over for hosted accounts: the account service checks the password and code and issues a one-use permission over the bridge; `recovery_key_id` in columns of its own beside the v1 fingerprint. |
| R4 | app | Epoch advance on device revocation, also from the list a new device shows; re-encryption of the server's current blob under `K_{e+1}`; resumption after an interruption at any step; a test that a revoked device cannot open the next epoch. |
| R5 | app | Epoch advance on phrase change, self-hosted and hosted; a test that the superseded phrase cannot open the next epoch. |

### P: Switch to protocol 2

| # | Repo | Unit |
| --- | --- | --- |
| P1 | app | New accounts: genesis at setup, uploads in v2; a stored v1 backup is recognised and never overwritten. |
| P2 | app | A device that joins with the phrase: verify, restore, show the list, ask which devices to keep; receiving a newer epoch. |
| P3 | app | Lost or shortened server state put back; start-over, also over a v1 backup; a server without protocol 2 is asked to update. |
| P4 | app | Device list screen, texts in every language, trust model and privacy text. |
| P5 | app | Malicious-server cases and two-device runs against a real server; the oldest supported server in CI moves to the first one with protocol 2. |
| P6 | app | Switch on; the v1 writer and reader are deleted, with the v1 and v2 snapshot AAD fallbacks. |

### C: Authenticated state chain

| # | Repo | Unit |
| --- | --- | --- |
| C1 | app | Blob envelope v5 writer and reader (header, signature, Padmé), counter semantics, the link to the verified head when the blob directly follows it. |
| C2 | sync | Header log per account (append-only, served by range), from the first blob stored after it ships. |
| C3 | app | Header-chain verification between the verified head and a newer blob. |

### F: Fork consistency

| # | Repo | Unit |
| --- | --- | --- |
| F1 | sync | Store and serve the latest checkpoint per device. |
| F2 | app | Post own checkpoint; verify others' against the header chain; stop and report on mismatch; checkpoint code for comparison by eye. |

### M: Metadata minimisation

| # | Repo | Unit |
| --- | --- | --- |
| M1 | app | Before-measurement of every server-visible field (size distribution, timing, identifiers), using V3. |
| M2 | app | Encrypted device labels in the registry; placeholder in the legacy field. |
| M3 | sync | Drop the plaintext label once clients send the placeholder; coarsen stored activity times. |
| M4 | cloud | Coarsen partner activity times; size buckets for projections; minimise billing-event payloads. |
| M5 | app | Partner projection padding and decorrelation; after-measurement against M1. |

### H: Hash and legacy cleanup

| # | Repo | Unit |
| --- | --- | --- |
| H1 | app | Local lookup keys move to HMAC under `ovumcy/v2/local-lookup` with a local migration. |
| H2 | app | Remove the unkeyed partner digest fallback once no supported version writes it. |
| H3 | cloud | Remove the legacy plaintext projection checksum path. |

### A: Authentication

| # | Repo | Unit |
| --- | --- | --- |
| A1 | sync | OPAQUE registration and login for self-hosted accounts, alongside bcrypt during migration. |
| A2 | cloud | OPAQUE for Ovumcy Cloud accounts; entitlement tokens issued with production keys. |
| A3 | app | OPAQUE client; entitlement verification live with `sub` bound to the active account. |
| A4 | sync, cloud | Second-factor secret custody apart from the database environment; bridge authorization scoped per operation. |
| A5 | app | Certificate pinning completed: fail-safe expiry handling and the self-hosted trust-on-first-use pin enforced. |

### U: Unlinkable subscription

| # | Repo | Unit |
| --- | --- | --- |
| U1 | cloud | Privacy Pass issuer (type `0x0002`) for paying accounts. |
| U2 | sync | Token-redeemed storage accounts with no account-service id. |
| U3 | app | Token issuance, storage and redemption; move of existing hosted accounts (specification step MIG-7). |

### B: Verifiable builds

| # | Repo | Unit |
| --- | --- | --- |
| B1 | app | Reproducible Android build, provenance, SBOM and signatures. |
| B2 | sync | Reproducible image and CI security gates. |
| B3 | cloud | Build provenance and a statement of what users can verify about the running service. |

## Done for a stage

A stage is done when its invariant holds under the adversarial test named in the threat model, its migration test passes from the previous format where the stage has one, its residual risks are written into the threat model, and the public documents that describe the changed behaviour say what the code does.
