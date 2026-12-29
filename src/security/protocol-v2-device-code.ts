import { bytesToNumberBE, numberToBytesBE } from "@noble/curves/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { getRandomBytes } from "expo-crypto";

import { findListedDevice, isSameDevice, type VerifiedRegistry } from "./protocol-v2-registry";

/**
 * The code by which a person keeps a device in the list
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5 "Device
 * code"). The device shows it, and the person types it on the one that joins:
 *
 *   version (5 bits) | salt (24) | tag (96) | check (15)
 *
 * The tag binds the device and the entry it trusts. The code is no secret and
 * opens nothing.
 */

const VERSION = 1;
const SALT_BYTES = 3;
const TAG_BYTES = 12;
const CHECK_BITS = 15n;
const TAG_BITS = 96n;
const SALT_BITS = 24n;
const SYMBOL_BITS = 5n;
/** 140 bits fill the symbols: no bit is left over that a second spelling could use. */
const SYMBOLS = 28;
const GROUP = 4;
/** Crockford's base32, without I, L, O and U. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** With the letters that are read as digits, and without U. */
const TYPED = new RegExp(`^[0-9A-TV-Za-tv-z]{${SYMBOLS}}$`);
/** What a person or a keyboard puts between the groups, long dashes included. */
const SEPARATORS = /[\s\-\u2010-\u2015\u2212]/g;
const TAG_PREFIX = utf8ToBytes("ovumcy/v2/device-code");
const CHECK_PREFIX = utf8ToBytes("ovumcy/v2/device-code-check");

/**
 * The code of the device in the entry it trusts. Every call draws a new salt, so
 * call it once each time the code is shown: nobody can then prepare a second list
 * that fits a code before it exists.
 */
export function createDeviceCode(entryHash: string, deviceID: string): string {
  const salt = getRandomBytes(SALT_BYTES);
  const tag = tagOf(salt, entryHash, deviceID);
  const content = (bytesToNumberBE(salt) << TAG_BITS) | bytesToNumberBE(tag);
  let bits =
    (((BigInt(VERSION) << (SALT_BITS + TAG_BITS)) | content) << CHECK_BITS) |
    checkOf(VERSION, salt, tag);
  const symbols: string[] = [];
  for (let index = 0; index < SYMBOLS; index += 1) {
    symbols.unshift(ALPHABET[Number(bits & lowest(SYMBOL_BITS))]!);
    bits >>= SYMBOL_BITS;
  }
  return symbols.join("").replace(new RegExp(`.{${GROUP}}(?=.)`, "g"), "$&-");
}

export type DeviceCodeRefusal = {
  ok: false;
  reason:
    /** Not a code, or one with a typing error: compare it with the other screen. */
    | "mistyped"
    /** A later version of the app made it. */
    | "unsupported"
    /**
     * The list holds no such device, or no longer: another account, a list the device
     * does not follow, a device that has left, or one that has read a newer list than
     * this one.
     */
    | "not_in_list";
};

/**
 * The device in this list that shows the code. This is the only way from what the
 * person enters to a device that stays: a name is what any listed device wrote, and
 * an id alone does not say whose keys stand beside it.
 */
export function findDeviceByCode(
  { entries }: VerifiedRegistry,
  text: string,
): { ok: true; deviceID: string } | DeviceCodeRefusal {
  const code = readDeviceCode(text);
  if (!code.ok) {
    return code;
  }
  const { salt, tag } = code;
  const named = entries.flatMap(({ hash, body }, index) =>
    body.devices
      .filter(({ device_id: deviceID }) => bytesToHex(tagOf(salt, hash, deviceID)) === tag)
      .map((device) => ({ device, index })),
  );
  const [found] = named;
  // The rules of the list let no id return with other keys (2.5, rules 2 and 4). A new
  // epoch key would be sealed to those keys, so it is checked here as well.
  const isStillThere =
    found !== undefined &&
    named.length === 1 &&
    entries
      .slice(found.index)
      .every(({ body }) =>
        isSameDevice(found.device, findListedDevice(body, found.device.device_id)),
      );
  return isStillThere
    ? { ok: true, deviceID: found.device.device_id }
    : { ok: false, reason: "not_in_list" };
}

/** One spelling for every code: what does not reduce to it is refused. */
function readDeviceCode(
  text: string,
): { ok: true; salt: Uint8Array; tag: string } | DeviceCodeRefusal {
  const symbols = text.replace(SEPARATORS, "");
  // Before the change of case, which turns some other letters into these.
  if (!TYPED.test(symbols)) {
    return { ok: false, reason: "mistyped" };
  }
  const values = [...symbols.toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0")].map(
    (symbol) => ALPHABET.indexOf(symbol),
  );
  const bits = values.reduce((sum, value) => (sum << SYMBOL_BITS) | BigInt(value), 0n);
  const content = bits >> CHECK_BITS;
  const salt = numberToBytesBE((content >> TAG_BITS) & lowest(SALT_BITS), SALT_BYTES);
  const tag = numberToBytesBE(content & lowest(TAG_BITS), TAG_BYTES);
  const version = values[0]!;
  // Before the version: a wrong first character is an error, not a later version.
  if ((bits & lowest(CHECK_BITS)) !== checkOf(version, salt, tag)) {
    return { ok: false, reason: "mistyped" };
  }
  return version === VERSION
    ? { ok: true, salt, tag: bytesToHex(tag) }
    : { ok: false, reason: "unsupported" };
}

function tagOf(salt: Uint8Array, entryHash: string, deviceID: string): Uint8Array {
  const id = hexToBytes(deviceID);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, id.length);
  return sha256(concatBytes(TAG_PREFIX, salt, hexToBytes(entryHash), length, id)).subarray(
    0,
    TAG_BYTES,
  );
}

function checkOf(version: number, salt: Uint8Array, tag: Uint8Array): bigint {
  const hash = sha256(concatBytes(CHECK_PREFIX, Uint8Array.of(version), salt, tag));
  return bytesToNumberBE(hash.subarray(0, 2)) >> 1n;
}

function lowest(bits: bigint): bigint {
  return (1n << bits) - 1n;
}
