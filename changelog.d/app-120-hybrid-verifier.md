### Security

- **Post-quantum signature on the premium entitlement token.** The app now accepts only the hybrid `MLDSA65-Ed25519` token (RFC 10073 composite ML-DSA-65 + Ed25519, both signatures must verify) and refuses the classical `EdDSA` one, including under a legacy key entry; its base64url decoding is strict (one accepted encoding per byte string). The ~4.8 KB token is cached in secure storage in chunks under 2 KB. Production and preview builds are refused until the production composite public key is set in `eas.json`.

### Dependencies

- Added `@noble/post-quantum` 0.7.1 (pinned) for ML-DSA-65 verification.
