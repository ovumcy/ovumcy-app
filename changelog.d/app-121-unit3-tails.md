### Fixed

- **Premium unlocks survive a throttled check.** A rate-limited or unconfigured entitlement mint no longer discards the cached entitlement token.
- **Ended partner shares say so.** Opening a revoked or unavailable share shows that the share ended instead of a generic error.
- **A sync outage is not reported as offline.** When Ovumcy Cloud is reachable but cannot open sync, the upload says the server is busy.
- **Safer uploads around a target change.** An upload no longer writes an old sync target back as connected, probes the server again when the device's sync floor was reset meanwhile, and forgets its write record when the server refused the write outright.

### Internal

- Billing and entitlement `invalid_request` / `account_not_found` answers map to their own codes; the cross-repo check byte-compares the entitlement signature vectors with ovumcy-managed.
