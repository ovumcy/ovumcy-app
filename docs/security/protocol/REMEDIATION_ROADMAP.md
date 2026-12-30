# Remediation Roadmap

_Part of the [Ovumcy security policy](../../../SECURITY.md). Formats referenced here are defined in [CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md](CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md); threats and invariants in [THREAT_MODEL.md](THREAT_MODEL.md)._

The hardening work is split into stages, each identified by a letter. A stage lands as PR-sized units in each repository it touches, in the order listed. Every stage follows the same cycle: threat-model rows and invariants → implementation in every touched repository → positive, negative and adversarial tests → migration check → security review → documentation → residual risks written back to the threat model. Changes to authentication, persistent schema or a public interface state their plan and rollback before the first such change.

Repositories: **app** (`ovumcy-app`), **sync** (`ovumcy-sync-community`), **cloud** (the Ovumcy Cloud account service).

## Order

```
S0 (this specification)
 ├─ V  verification harness
 ├─ foundation: D, R, P and C1 (one blob format, with padding), and O of stage A ── first release of the app
 │    ├─> C2, C3  header log ──> F  fork consistency
 │    └─> M, H  metadata, hash and legacy cleanup
 ├─ A  rest of authentication ──> U  unlinkable subscription
 └─ B  verifiable builds (independent)
all stages ──> reassessment ──> published per-release evidence
```

The foundation comes before the first release: the phrase-derived keys, the signed genesis and the blob format are cheap while nobody holds a backup, and each would later need every person to act with the phrase in hand. The sign-in without sending the password (units O0 to O9 of stage A) belongs to it for the same reason: later every person would have to reset the password, and the app would need code that still sends it. The other stages change neither keys nor backups and can follow the release.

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
| 19 | app | P6 | Switch on; v1 writer and reader deleted. | 18, O0 to O6, OR and O9 of stage A, both servers deployed, the five conditions below |

The units of stage A run beside these steps; O6 goes in after steps 15 and 16, whose requests also prove the password. It deletes the old way to sign in, so no build is released from the merge of O6 until step 19.

**Conditions of the switch-on.** The protocol code of the sign-in is the project's own and has no independent review. It is switched on only with all five:

1. The 300 cases that a third implementation has judged, and the tests that remove each check, run in the CI of all three repositories.
2. A session that wrote none of the code has attacked the protocol part (unit OR), and its findings are settled. This is the project's own second look and is never called independent.
3. The specification, the evidence register and `SECURITY.md` say that the code is written by the project without an independent review, and ask for reports.
4. The package for reviewers (unit O9) is public: the code, the vectors, the 300 cases and the list of checks. The authors of RFC 9807 and of the curve library are asked for an opinion; the release does not wait for an answer.
5. A date is set on which the missing review is decided again: six months after the switch-on, or the first finding in this code, whichever comes first.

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
| R2 | sync | The state write: registry entries, deliveries, recovery package v2 and blob in one transaction, with the expected newest entry and generation; signatures checked on arrival, also for later blob writes; the recovery package replaced without an entry, signed over the one it replaces; start-over; v1 blobs and packages refused for an account with a registry. |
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
| A2 | cloud | Entitlement tokens issued with production keys. |
| A3 | app | Entitlement verification live with `sub` bound to the active account. |
| A4 | sync, cloud | Second-factor secret custody apart from the database environment; bridge authorization scoped per operation. |
| A5 | app | Certificate pinning of the hosted hosts completed with fail-safe expiry handling. |

A1 and the sign-in parts of A2 and A3 are replaced by the units below: sign-in without sending the password (specification, section 2.6.1).

| # | Repo | Unit | After |
| --- | --- | --- | --- |
| O0 | app | The specification, the fixed vectors, and a measurement on a phone. The aim was 3 seconds for the whole sign-in; what was measured and accepted is below the table. | |
| O1 | app | Native scrypt on Android behind one interface, `@noble/hashes` on web; a CI job that runs the scrypt vectors on an Android emulator. | O0 |
| O2 | app | The client half and the password rules, called by nothing yet: published and own vectors, the 300 cases, each check removed once. | O0 |
| O3 | sync | The server half, the tables for keys and used tickets, the record for unknown names: the same vectors and cases, fuzzing, restore on a clean server, a lost key. | O0 |
| O4 | sync | The two routes, the proof on every action that takes a password, the held reset. The password fields stay beside them. | O3 |
| O5 | cloud | O3 and O4 for the account service. The shared package is compared by hash. | O4 |
| OR | all | A session that wrote none of the code attacks the protocol part in the app and in the servers. | O2, O3, O4 |
| O6 | app | Both API clients use the proof; every line that sends a password is deleted; a check that no request type has a password field. | O1, O2, O4, O5, OR, steps 15 and 16 |
| O7 | app | Native scrypt on iOS, before the first iPhone release. | O1 |
| O8 | sync, cloud | Password fields refused for everyone with one answer. | O6, the project's own accounts moved |
| O9 | all | The package for reviewers made public; the evidence register says "no independent review". | O6, before step 19 |

**Time of a sign-in on the phone**, without the network, settled on 2026-12-29:

- Measured on a Samsung SM-S911B with Android 17 (Hermes, release build): the first sign-in took 637 ms, later ones 365 ms, a password change 755 ms. Every value matched the vectors.
- Estimated from published Geekbench 6 single-core results, not measured: a cheap phone (Helio G85) needs about 3.1 s for the first sign-in and 1.8 s for later ones, one of the oldest (Helio A22) about 6.6 s and 3.8 s.
- Accepted: P-256 and `p = 3` stay, although the oldest phones miss the aim of 3 seconds. In return the app does the part that needs no password while the person is still typing (O2).
- Missing: a measurement on a real weak phone, and one on any phone with the preparation of O2. O6 brings the second.

O1, O2 and O3 run side by side. O3 and O4 ship in the sync server release that brings protocol 2, so a self-hosted server is updated once. O3, O4, O5, O6 and O8 change authentication, schema or a public interface.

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
