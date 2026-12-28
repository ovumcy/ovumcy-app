import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

/**
 * What the device keeps beside its keys about the signed device registry
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, rule 5
 * and "State write"). The three parts share one secure-storage value, so that
 * an accepted list and the key that goes with it are stored together or not at
 * all. Like the store itself, this module loads no v2 cryptography.
 */
export type RegistryTrust = {
  /** The newest entry this device has verified; null before it has joined. */
  trusted: TrustedEntry | null;
  /** The key of the epoch of that entry; null until its delivery is opened. */
  epochKey: StoredEpochKey | null;
  /** An entry this device built and sent, until the registry settles it. */
  pending: PendingEntry | null;
};

/** `hash` is the entry hash in lowercase hex. */
export type TrustedEntry = { seq: number; hash: string };

export type StoredEpochKey = { epoch: number; key: Uint8Array };

/** The epoch and the epoch key are the ones the entry leads to. */
export type PendingEntry = TrustedEntry & StoredEpochKey;

export const NO_REGISTRY_TRUST: RegistryTrust = {
  trusted: null,
  epochKey: null,
  pending: null,
};

const HEX_32_BYTES = /^[0-9a-f]{64}$/;
const MAX_U32 = 0xffffffff;

type TrustMembers = { trusted: unknown; epoch_key: unknown; pending: unknown };

export function encodeRegistryTrust({
  trusted,
  epochKey,
  pending,
}: RegistryTrust): TrustMembers {
  return {
    trusted: trusted && encodeEntry(trusted),
    epoch_key: epochKey && encodeKey(epochKey),
    pending: pending && { ...encodeEntry(pending), ...encodeKey(pending) },
  };
}

/**
 * Null when a member is missing or damaged. A missing one is not read as "none":
 * the device would then take any chain for its own.
 */
export function decodeRegistryTrust(
  members: Record<string, unknown>,
): RegistryTrust | null {
  const trusted = nullable(members.trusted, decodeEntry);
  const epochKey = nullable(members.epoch_key, decodeKey);
  const pending = nullable(members.pending, (value) => {
    const entry = decodeEntry(value);
    const key = decodeKey(value);
    return entry && key && { ...entry, ...key };
  });
  return trusted === undefined || epochKey === undefined || pending === undefined
    ? null
    : { trusted, epochKey, pending };
}

function encodeEntry({ seq, hash }: TrustedEntry) {
  return { seq, hash };
}

function encodeKey({ epoch, key }: StoredEpochKey) {
  return { epoch, key: bytesToHex(key) };
}

function decodeEntry({ seq, hash }: Record<string, unknown>): TrustedEntry | null {
  return isInteger(seq, 0, Number.MAX_SAFE_INTEGER) && isHex(hash) ? { seq, hash } : null;
}

function decodeKey({ epoch, key }: Record<string, unknown>): StoredEpochKey | null {
  return isInteger(epoch, 1, MAX_U32) && isHex(key) ? { epoch, key: hexToBytes(key) } : null;
}

/** Null stays null; undefined stands for a damaged value. */
function nullable<T>(
  value: unknown,
  decode: (value: Record<string, unknown>) => T | null,
): T | null | undefined {
  if (value === null) {
    return null;
  }
  return typeof value === "object"
    ? (decode(value as Record<string, unknown>) ?? undefined)
    : undefined;
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
}

function isHex(value: unknown): value is string {
  return typeof value === "string" && HEX_32_BYTES.test(value);
}
