import type { ScryptParameters } from "./scrypt-error";

/**
 * scrypt (RFC 7914). `password` is ASCII bytes. Rejects with a `ScryptError`:
 * `insufficient-memory` or `unavailable`.
 */
export declare function scryptBytes(
  password: Uint8Array,
  salt: Uint8Array,
  parameters: ScryptParameters,
): Promise<Uint8Array>;
