/**
 * Whether this build sets up and backs up with protocol v2. A constant of the
 * source and not of the build environment, so that no build turns it on by a
 * setting. It stays off until the servers that go with it are deployed
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, Part 3).
 */
export const PROTOCOL_V2_ENABLED: boolean = false;
