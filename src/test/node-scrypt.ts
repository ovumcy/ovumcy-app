import type { ScryptParameters } from "../security/scrypt-error";

/**
 * In place of `scryptBytes` where a test runs against a real server: the same function
 * with the same cost, from Node, because the one in JavaScript takes too long under jest.
 */
export function scryptBytes(
  password: Uint8Array,
  salt: Uint8Array,
  { N, r, p, length }: ScryptParameters,
): Promise<Uint8Array> {
  const { scrypt } = jest.requireActual<typeof import("node:crypto")>("node:crypto");
  return new Promise((resolve, reject) =>
    scrypt(password, salt, length, { N, r, p, maxmem: 256 * N * r }, (error, output) =>
      error ? reject(error) : resolve(Uint8Array.from(output)),
    ),
  );
}
