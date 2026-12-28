import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * A v5 backup envelope written straight from the specification, without the
 * module under test. It takes values that module refuses to write, so tests
 * can sign and seal what a dishonest author could.
 */
export type CraftedEnvelope = {
  format?: number;
  suite?: number;
  scopeId: Uint8Array;
  epoch: number;
  counter: bigint;
  registrySeq: bigint;
  prevHead: Uint8Array;
  authorId: Uint8Array;
  nonce: Uint8Array;
  /** The bytes under the cipher, length prefix and padding included. */
  padded: Uint8Array;
  blobKey: Uint8Array;
  signingSeed: Uint8Array;
  signatureLabel?: string;
};

export function craftBackupEnvelope(parts: CraftedEnvelope): Uint8Array {
  const header = concatBytes(
    Uint8Array.of(parts.format ?? 5, parts.suite ?? 1),
    parts.scopeId,
    bigEndian(BigInt(parts.epoch), 4),
    bigEndian(parts.counter, 8),
    bigEndian(parts.registrySeq, 8),
    parts.prevHead,
    parts.authorId,
  );
  const aad = concatBytes(utf8ToBytes("ovumcy/v2/blob-aad"), header);
  const ciphertext = xchacha20poly1305(parts.blobKey, parts.nonce, aad).encrypt(
    parts.padded,
  );
  return signCraftedEnvelope(
    concatBytes(header, parts.nonce, ciphertext),
    parts.signingSeed,
    parts.signatureLabel,
  );
}

/** Signs whatever stands before the signature, fitting or not. */
export function signCraftedEnvelope(
  unsigned: Uint8Array,
  signingSeed: Uint8Array,
  signatureLabel = "ovumcy/v2/blob-sig",
): Uint8Array {
  const head = sha256(
    concatBytes(
      utf8ToBytes("ovumcy/v2/head"),
      unsigned.subarray(0, 110),
      sha256(unsigned.subarray(110)),
    ),
  );
  const message = concatBytes(utf8ToBytes(signatureLabel), head);
  return concatBytes(unsigned, ed25519.sign(message, signingSeed));
}

/** `u32 length ‖ snapshot ‖ zeros` up to a total length the caller names. */
export function padSnapshot(
  snapshot: Uint8Array,
  totalLength: number,
  declaredLength = snapshot.length,
): Uint8Array {
  const padded = new Uint8Array(totalLength);
  padded.set(bigEndian(BigInt(declaredLength), 4));
  padded.set(snapshot, 4);
  return padded;
}

function bigEndian(value: bigint, byteLength: number): Uint8Array {
  const out = new Uint8Array(byteLength);
  let rest = value;
  for (let index = byteLength - 1; index >= 0; index -= 1) {
    out[index] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
}
