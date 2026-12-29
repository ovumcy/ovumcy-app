import { scryptBytes } from "./platform-scrypt";
import { ScryptError, type ScryptParameters } from "./scrypt-error";

// Key stretching of the sign-in, section 2.6.1 of
// docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md.

type StretchProfile = ScryptParameters & Readonly<{ saltLength: number }>;

/** The only place with the parameters; the server names a profile by number. */
export const OPAQUE_STRETCH_PROFILES: ReadonlyMap<number, StretchProfile> = new Map([
  [1, { N: 2 ** 15, r: 8, p: 3, length: 32, saltLength: 16 }],
]);

/** No profile below this number is accepted, known or not. */
export const OPAQUE_STRETCH_FLOOR = 1;

const OPRF_OUTPUT_LENGTH = 32;

export function selectStretchProfile(
  profile: number,
  profiles: ReadonlyMap<number, StretchProfile> = OPAQUE_STRETCH_PROFILES,
  floor: number = OPAQUE_STRETCH_FLOOR,
): StretchProfile {
  const selected = profiles.get(profile);
  if (!selected || profile < floor) throw new ScryptError("unsupported-profile");
  return selected;
}

let previousRun: Promise<unknown> = Promise.resolve();

/**
 * Stretches the OPRF output with the profile that the server named. Runs go one
 * after another, so that two of them never need twice the memory. The caller
 * overwrites its own `oprfOutput` and the result. Rejects with a `ScryptError`.
 */
export async function stretchOprfOutput(
  profile: number,
  oprfOutput: Uint8Array,
): Promise<Uint8Array> {
  const { saltLength, ...parameters } = selectStretchProfile(profile);
  if (oprfOutput.length !== OPRF_OUTPUT_LENGTH) throw new ScryptError("invalid-input");
  const input = lowercaseHexBytes(oprfOutput);
  const run = previousRun
    .then(() => scryptBytes(input, new Uint8Array(saltLength), parameters))
    .finally(() => input.fill(0));
  previousRun = run.catch(() => undefined);
  return run;
}

// Into bytes and not through a string, which could not be overwritten.
function lowercaseHexBytes(bytes: Uint8Array): Uint8Array {
  const digit = (value: number) => value + (value < 10 ? 0x30 : 0x57);
  const hex = new Uint8Array(bytes.length * 2);
  bytes.forEach((byte, index) => {
    hex[index * 2] = digit(byte >> 4);
    hex[index * 2 + 1] = digit(byte & 15);
  });
  return hex;
}
