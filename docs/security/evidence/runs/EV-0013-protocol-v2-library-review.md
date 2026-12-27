# EV-0013: library choice for the protocol v2 primitives

Read on 2026-12-28 from the npm registry, the projects' README files and the installed packages.
The question: what implements Ed25519 signing and `kem_suite` 1 (HPKE base mode with X-Wing,
HKDF-SHA256 and ChaCha20Poly1305) in the app.

## Choice

`@noble/post-quantum` 0.7.1 for X-Wing (`ml_kem768_x25519` in `hybrid.js`), `@noble/curves` for
Ed25519, `@noble/hashes` and `@noble/ciphers` for the rest. All four were installed already, so there
is no new dependency. The HPKE key schedule (RFC 9180 section 5.1, base mode, one message) is about
40 lines on top of the HKDF of `@noble/hashes`, in `src/security/protocol-v2-hpke.ts`. It is the only
construction written here, and it is held to the vectors of RFC 9180 and draft-ietf-hpke-pq-05.

**`@noble/post-quantum` has no independent audit.** Its README says so. The combined KEM limits what
that costs: a fault in ML-KEM alone leaves X25519 in place. A fault in the code that combines the two
is not covered that way; the published X-Wing vectors and the Go cross-check of EV-0014 test it.

## Comparison

| | `@noble/*` with the key schedule here | `@hpke/core` 1.10.1 with `@hpke/hybridkem-x-wing` 0.7.1 and `@hpke/chacha20poly1305` 1.8.1 | `hpke` 1.1.10 with `@panva/hpke-noble` 1.1.9 |
|---|---|---|---|
| Licence | MIT | MIT | MIT |
| Independent audit | `curves`: Trail of Bits 2023 and 2026 (2.3.0), Cure53 2024, Kudelski 2023. `ciphers`: Cure53 2024 (1.0.0). `hashes`: Cure53 2022 (1.0.0). `post-quantum`: none | None: "has not been formally audited". The X-Wing package is marked experimental | None stated |
| X-Wing comes from | `@noble/post-quantum` | `mlkem` 2.7, same author as `@hpke/*`, a second ML-KEM in the app | WebCrypto where the runtime has it, otherwise `@noble/post-quantum`, the same code as in the first column |
| Test vectors | RFC 8032, RFC 9180, X-Wing draft 11 and draft-ietf-hpke-pq-05 A.5, all run in this repository | RFC 9180 and Wycheproof, in its own repository | Those of its specifications, in its own repository |
| Maintenance | Active; one main author; latest 0.8.1 of 2026-12-22 | Active; one main author; X-Wing package of 2026-11-08 | Active; one main author; 2026-11-20 |
| New packages | 0 | 5 (`core`, `common`, `hybridkem-x-wing`, `chacha20poly1305`, `mlkem`) | 2 |
| Added size | 36.9 KB minified, 13.0 KB gzip, once the app imports it | Not measured; unpacked packages 0.9 MB without `mlkem` | Not measured; unpacked packages 0.35 MB |
| Hermes | Plain JavaScript. Randomness is passed in from `expo-crypto`, because the default needs `globalThis.crypto` | Not listed as supported | Not listed; built on Web Cryptography, which Hermes lacks, so it needs the noble package |

The two HPKE packages would replace the 40 lines and bring modes the protocol does not use. Neither
has an audit that would outweigh the new packages, and one of them ends in the same X-Wing code.

## X-Wing draft version

Drafts 10 (2026-03-02) and 11 (2026-09-23) differ in dates, one line break and one affiliation. The
algorithm text and all three test vectors are identical, so the specification pins version 11.
draft-ietf-hpke-pq-05 names the same KEM MLKEM768-X25519 and keeps its HPKE id, `0x647a`.

## Limits

- Speed under Hermes was not measured. Under Node on a busy desktop one X-Wing operation took 5 to
  18 ms and one Ed25519 operation 4 to 10 ms; an engine without a JIT compiler is slower.
- JavaScript gives no constant-time guarantee; the library says the same.
- `@noble/post-quantum` 0.8.x reports a several times faster ML-KEM. Moving to it is a separate
  change, and these vectors show whether the bytes stay the same.
