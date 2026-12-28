import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import {
  DEVICE_ID_BYTES,
  KEM_SUITE_XWING,
  MAX_EPOCH,
  REGISTRY_HASH_BYTES,
  SEALED_EPOCH_KEY_BYTES,
} from "./protocol-v2-epoch-seal";
import { XWING_CIPHERTEXT_BYTES, XWING_PUBLIC_KEY_BYTES } from "./protocol-v2-hpke";
import { EPOCH_KEY_COMMIT_BYTES, SCOPE_ID_BYTES } from "./protocol-v2-keys";

/**
 * Bodies of signed JSON objects
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5).
 *
 * One value has one encoding: members in the order written here, no white
 * space, lowercase hex, standard base64, integers below 2^53. A reader encodes
 * what it read again and refuses the body unless the bytes are identical.
 * Whether an entry may follow another one is not decided here.
 */

const SIGNING_PUBLIC_KEY_BYTES = 32;
const LABEL_BYTES = 104;
/** The protocol this reader implements. */
const PROTOCOL = 2;
/** Every format of an entry starts with these bytes, a number and a comma. */
const FORMAT_PREFIX = utf8ToBytes('{"format":');
const DIGIT_0 = 0x30;
const COMMA = 0x2c;

export type RegistryDevice = {
  device_id: string;
  sig_pk: string;
  kem_suite: 1;
  kem_pk: string;
  label_ct: string;
};

export type RegistryEntryBody = {
  format: 1;
  scope_id: string;
  seq: number;
  prev: string;
  epoch: number;
  epoch_key_commit: string;
  min_protocol: number;
  recovery_sig_pk: string;
  recovery_kem_suite: 1;
  recovery_kem_pk: string;
  devices: RegistryDevice[];
  signer: string;
  cosigner: "recovery" | null;
};

export type EpochDeliveryBody = {
  format: 1;
  scope_id: string;
  epoch: number;
  recipient_id: string;
  registry_hash: string;
  kem_suite: 1;
  enc: string;
  ct: string;
  sender_id: string;
};

export function encodeRegistryEntryBody(body: RegistryEntryBody): Uint8Array {
  return encode(registryEntry(body));
}

/** The strict parse of format 1 alone; an entry from elsewhere goes through `readRegistryEntryBody`. */
export function decodeRegistryEntryBody(bytes: Uint8Array): RegistryEntryBody {
  return decode(bytes, registryEntry);
}

/**
 * Tells an entry of a later version from a damaged one. The format comes from
 * the leading bytes and not from a JSON parser: parsers disagree about repeated
 * and differently cased names, and the server has to give the same answer.
 */
export function readRegistryEntryBody(
  bytes: Uint8Array,
): RegistryEntryBody | "malformed" | "unsupported" {
  if (hasLaterFormat(bytes)) {
    return "unsupported";
  }
  try {
    const body = decodeRegistryEntryBody(bytes);
    return body.min_protocol > PROTOCOL ? "unsupported" : body;
  } catch {
    return "malformed";
  }
}

/** False also for a body that shows no format at all. */
export function hasLaterFormat(bytes: Uint8Array): boolean {
  if (!FORMAT_PREFIX.every((byte, index) => bytes[index] === byte)) {
    return false;
  }
  let end = FORMAT_PREFIX.length;
  while (isDigit(bytes[end])) {
    end += 1;
  }
  const digits = bytes.subarray(FORMAT_PREFIX.length, end);
  return (
    digits.length > 0 &&
    digits[0] !== DIGIT_0 &&
    bytes[end] === COMMA &&
    !(digits.length === 1 && digits[0] === DIGIT_0 + 1)
  );
}

function isDigit(byte: number | undefined): boolean {
  return byte !== undefined && byte >= DIGIT_0 && byte <= DIGIT_0 + 9;
}

export function encodeEpochDeliveryBody(body: EpochDeliveryBody): Uint8Array {
  return encode(epochDelivery(body));
}

export function decodeEpochDeliveryBody(bytes: Uint8Array): EpochDeliveryBody {
  return decode(bytes, epochDelivery);
}

function encode(body: object): Uint8Array {
  return utf8ToBytes(JSON.stringify(body));
}

function decode<T extends object>(
  bytes: Uint8Array,
  read: (value: unknown) => T,
): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw invalid();
  }
  const body = read(parsed);
  if (bytesToHex(encode(body)) !== bytesToHex(bytes)) {
    throw invalid();
  }
  return body;
}

// The member order of the literals below is the wire order.

function registryEntry(value: unknown): RegistryEntryBody {
  const source = record(value);
  return {
    format: literal(source.format, 1),
    scope_id: hex(source.scope_id, SCOPE_ID_BYTES),
    seq: integer(source.seq, 0, Number.MAX_SAFE_INTEGER),
    prev: hex(source.prev, REGISTRY_HASH_BYTES),
    epoch: integer(source.epoch, 1, MAX_EPOCH),
    epoch_key_commit: hex(source.epoch_key_commit, EPOCH_KEY_COMMIT_BYTES),
    min_protocol: integer(source.min_protocol, PROTOCOL, Number.MAX_SAFE_INTEGER),
    recovery_sig_pk: hex(source.recovery_sig_pk, SIGNING_PUBLIC_KEY_BYTES),
    recovery_kem_suite: literal(source.recovery_kem_suite, KEM_SUITE_XWING),
    recovery_kem_pk: base64(source.recovery_kem_pk, XWING_PUBLIC_KEY_BYTES),
    devices: list(source.devices).map(registryDevice),
    signer: deviceIdOrRecovery(source.signer),
    cosigner:
      source.cosigner === null ? null : literal(source.cosigner, "recovery"),
  };
}

function registryDevice(value: unknown): RegistryDevice {
  const source = record(value);
  return {
    device_id: hex(source.device_id, DEVICE_ID_BYTES),
    sig_pk: hex(source.sig_pk, SIGNING_PUBLIC_KEY_BYTES),
    kem_suite: literal(source.kem_suite, KEM_SUITE_XWING),
    kem_pk: base64(source.kem_pk, XWING_PUBLIC_KEY_BYTES),
    label_ct: base64(source.label_ct, LABEL_BYTES),
  };
}

function epochDelivery(value: unknown): EpochDeliveryBody {
  const source = record(value);
  return {
    format: literal(source.format, 1),
    scope_id: hex(source.scope_id, SCOPE_ID_BYTES),
    epoch: integer(source.epoch, 1, MAX_EPOCH),
    recipient_id: deviceIdOrRecovery(source.recipient_id),
    registry_hash: hex(source.registry_hash, REGISTRY_HASH_BYTES),
    kem_suite: literal(source.kem_suite, KEM_SUITE_XWING),
    enc: base64(source.enc, XWING_CIPHERTEXT_BYTES),
    ct: base64(source.ct, SEALED_EPOCH_KEY_BYTES),
    sender_id: hex(source.sender_id, DEVICE_ID_BYTES),
  };
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw invalid();
  }
  return value as Record<string, unknown>;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw invalid();
  }
  return value;
}

function literal<T extends string | number>(value: unknown, expected: T): T {
  if (value !== expected) {
    throw invalid();
  }
  return expected;
}

function integer(value: unknown, min: number, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw invalid();
  }
  return value;
}

function hex(value: unknown, byteLength: number): string {
  if (
    typeof value !== "string" ||
    value.length !== byteLength * 2 ||
    !/^[0-9a-f]*$/.test(value)
  ) {
    throw invalid();
  }
  return value;
}

function deviceIdOrRecovery(value: unknown): string {
  return value === "recovery" ? value : hex(value, DEVICE_ID_BYTES);
}

function base64(value: unknown, byteLength: number): string {
  const text = canonicalBase64(value);
  if (toByteArray(text).length !== byteLength) {
    throw invalid();
  }
  return text;
}

// The decoder also takes the URL alphabet, missing padding and stray bits in
// the last character, so the text has to survive a round trip.
function canonicalBase64(value: unknown): string {
  if (typeof value !== "string") {
    throw invalid();
  }
  let again: string;
  try {
    again = fromByteArray(toByteArray(value));
  } catch {
    throw invalid();
  }
  if (again !== value) {
    throw invalid();
  }
  return value;
}

function invalid(): Error {
  return new Error("invalid_signed_body");
}
