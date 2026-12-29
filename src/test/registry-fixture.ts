import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import type { StoredDeviceKeys } from "../security/device-keys";
import { keysFromSeeds, type ProtocolV2Keys } from "../security/protocol-v2-keys";
import type { VerifiedRegistry } from "../security/protocol-v2-registry";
import {
  type BuildRefusal,
  type BuiltEntry,
  createRegistry,
  joinRegistry,
} from "../security/protocol-v2-registry-builder";
import { signRegistryEntry } from "../security/protocol-v2-signature";
import {
  encodeRegistryEntryBody,
  type RegistryEntryBody,
} from "../security/protocol-v2-signed-json";
import {
  type SignedObject,
  writeSignedObject,
} from "../security/protocol-v2-signed-object";
import type { ExpectedServerState } from "../security/registry-trust-record";

const seed = (text: string) => sha256(utf8ToBytes(`registry-fixture|${text}`));

const keysByName = new Map<string, ProtocolV2Keys>();

/** Keys that depend on the name alone. */
export function keysNamed(name: string): ProtocolV2Keys {
  const keys =
    keysByName.get(name) ?? keysFromSeeds(seed(`${name}|signing`), seed(`${name}|kem`));
  keysByName.set(name, keys);
  return keys;
}

export function deviceNamed(name: string): StoredDeviceKeys {
  return {
    deviceID: bytesToHex(seed(`${name}|id`)).slice(0, 32),
    keys: keysNamed(name),
  } as StoredDeviceKeys;
}

export function built(result: BuiltEntry | BuildRefusal): BuiltEntry {
  expect(result).toMatchObject({ ok: true });
  return result as BuiltEntry;
}

export function signedEntries({ entries }: VerifiedRegistry): SignedObject[] {
  return entries.map(({ signed }) => signed);
}

/**
 * What the request with this entry expects at the server; a start-over names
 * `replaced`. `backup` tells backups under one generation apart.
 */
export function expectedFor(
  { registry }: BuiltEntry,
  replaced: BuiltEntry | null = null,
  expectedGeneration = 0,
  backup = "backup",
): ExpectedServerState {
  const { seq, prev } = registry.newest.body;
  const expectedEntry = seq === 0 ? (replaced?.registry.newest.hash ?? null) : prev;
  const expectedChecksum =
    expectedGeneration === 0 ? null : bytesToHex(seed(`${backup}|${expectedGeneration}`));
  return { expectedEntry, expectedGeneration, expectedChecksum };
}

/** Signs any body, also one that no builder makes. */
export function craftEntry(
  body: RegistryEntryBody,
  signer: ProtocolV2Keys,
  cosigner?: ProtocolV2Keys,
): SignedObject {
  const bytes = encodeRegistryEntryBody(body);
  return writeSignedObject(
    bytes,
    signRegistryEntry(signer.signingSeed, bytes),
    cosigner && signRegistryEntry(cosigner.signingSeed, bytes),
  );
}

export const phone = deviceNamed("phone");
export const tablet = deviceNamed("tablet");
export const laptop = deviceNamed("laptop");
export const phrase = keysNamed("phrase");
export const otherPhrase = keysNamed("other phrase");
/** What the sync secrets of a device call the two phrases. */
export const PHRASE_FINGERPRINT = "a1".repeat(8);
export const OTHER_PHRASE_FINGERPRINT = "b2".repeat(8);

/** The phone starts the list, and the tablet joins it with the phrase. */
export function twoDevices(): { first: BuiltEntry; second: BuiltEntry } {
  const first = createRegistry({ device: phone, label: "Phone", recovery: phrase });
  const second = built(
    joinRegistry({
      registry: first.registry,
      device: tablet,
      label: "Tablet",
      recovery: phrase,
      removeDeviceIDs: [],
      epochKey: first.epochKey,
    }),
  );
  return { first, second };
}
