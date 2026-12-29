import { scryptAsync } from "@noble/hashes/scrypt.js";

import { ScryptError, type ScryptParameters } from "./scrypt-error";

export async function scryptBytes(
  password: Uint8Array,
  salt: Uint8Array,
  { N, r, p, length }: ScryptParameters,
): Promise<Uint8Array> {
  try {
    return await scryptAsync(password, salt, { N, r, p, dkLen: length });
  } catch (error) {
    // Browsers report a failed allocation of a typed array as a RangeError.
    throw new ScryptError(error instanceof RangeError ? "insufficient-memory" : "unavailable");
  }
}
