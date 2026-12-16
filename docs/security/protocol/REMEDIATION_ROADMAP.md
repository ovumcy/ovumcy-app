# Remediation Roadmap

_Part of the [Ovumcy security policy](../../../SECURITY.md). Formats referenced here are defined in [CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md](CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md); threats and invariants in [THREAT_MODEL.md](THREAT_MODEL.md)._

The hardening work is split into stages, each identified by a letter. A stage lands as PR-sized units in each repository it touches, in the order listed. Every stage follows the same cycle: threat-model rows and invariants → implementation in every touched repository → positive, negative and adversarial tests → migration check → security review → documentation → residual risks written back to the threat model. Changes to authentication, persistent schema or a public interface state their plan and rollback before the first such change.

Repositories: **app** (`ovumcy-app`), **sync** (`ovumcy-sync-community`), **cloud** (the Ovumcy Cloud account service).

## Order

```
S0 (this specification)
 ├─ V  verification harness ─┐
 ├─ D  device keys ──────────┼─> R  key epochs ──> F  fork consistency
 │                           └─> M  (device-label part)
 ├─ C  state chain ─(one blob format with M padding)─> F
 ├─ H  hash and legacy cleanup
 ├─ A  authentication ──> U  unlinkable subscription
 └─ B  verifiable builds (independent)
all stages ──> reassessment ──> published per-release evidence
```

C and the padding part of M share the v5 blob format: one migration, not two.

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
| D1 | app | Device Ed25519 and X25519 keys in secure storage; remove `deviceSecretHex` (migration of the secrets record). |
| D2 | sync | Store and serve registry entries as opaque, ordered, append-only objects (`seq` must equal stored length; no server signature checks). |
| D3 | app | Registry genesis, entry creation and verification (RFC 8785, rules 1 to 5 of section 2.5); a device refuses blobs whose author is not in the verified registry. |
| D4 | cloud | Pass registry routes through for hosted accounts; session mint no longer implies device authority. |
| D5 | sync | Server device rows become advisory: deletion and listing follow the signed registry. |

### R: Key epochs and recovery package v2

| # | Repo | Unit |
| --- | --- | --- |
| R1 | app | Recovery key derivation (`ovumcy/v2/recovery-sig`, `ovumcy/v2/recovery-kem`); HPKE seal and open of deliveries; known-answer tests. |
| R2 | sync | Store deliveries and the recovery package v2 atomically with the blob and the registry entry that advances the epoch (extends the atomic re-key route); compare-and-swap on `recovery_key_id`. |
| R3 | cloud | Recovery-key route and fingerprint record switch to `recovery_key_id`; session mint carries it. |
| R4 | app | Epoch advance on device revocation and on phrase change; re-encryption of the blob under `K_{e+1}`; tests that a revoked device and a superseded phrase cannot open the next epoch. |

### C: Authenticated state chain

| # | Repo | Unit |
| --- | --- | --- |
| C1 | app | Blob envelope v5 writer and reader (header, signature, Padmé), counter semantics, header-chain verification. |
| C2 | sync | Header log per account (append-only, served by range); counter accepted without the clock ceiling for format 5. |
| C3 | app | Rollback floor replaced by the verified head; migration from the v1 floor. |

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
| H4 | app | Remove v1 and v2 snapshot AAD fallbacks after migration step MIG-5 of the specification. |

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

A stage is done when its invariant holds under the adversarial test named in the threat model, its migration test passes from the previous format, its residual risks are written into the threat model, and the public documents that describe the changed behaviour say what the code does.
