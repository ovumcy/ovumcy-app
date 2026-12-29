import { requireOptionalNativeModule } from "expo";

import { ScryptError, type ScryptParameters } from "./scrypt-error";

type OvumcyScryptModule = {
  scryptAsync(
    password: Uint8Array,
    salt: Uint8Array,
    n: number,
    r: number,
    p: number,
    length: number,
  ): Promise<Uint8Array>;
};

// modules/ovumcy-scrypt, Android only. There is no fallback to JavaScript: on
// Hermes one run would take most of a minute.
export async function scryptBytes(
  password: Uint8Array,
  salt: Uint8Array,
  { N, r, p, length }: ScryptParameters,
): Promise<Uint8Array> {
  const native = requireOptionalNativeModule<OvumcyScryptModule>("OvumcyScrypt");
  if (!native) throw new ScryptError("unavailable");
  let output: Uint8Array;
  try {
    output = await native.scryptAsync(password, salt, N, r, p, length);
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    throw new ScryptError(code === "ERR_SCRYPT_MEMORY" ? "insufficient-memory" : "unavailable");
  }
  // A short result would read as a wrong password further on.
  if (output instanceof Uint8Array) {
    if (output.length === length) return output;
    output.fill(0);
  }
  throw new ScryptError("unavailable");
}
