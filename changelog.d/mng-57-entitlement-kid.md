### Changed

- **Premium features unlock from Ovumcy Cloud's signed entitlement.** Production and preview builds now carry the live cloud's entitlement signing key (key id `c609881d781aa780`, hybrid ML-DSA-65 + Ed25519), so the app verifies the cloud's signed entitlement token instead of falling back to the billing snapshot.
