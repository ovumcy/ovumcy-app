import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";

// A canary is a synthetic value unique to one run, planted in a health record
// or a secret, so finding it anywhere outside the device proves a leak.
// A byte canary (a key) is matched by its raw bytes and their encodings.
export type Canary = { label: string; value: string | Uint8Array };

export type CanaryHit = { label: string; encoding: string; source: string };

type Needle = { label: string; encoding: string; bytes: Uint8Array };

export function makeCanaryToken(prefix: string): string {
  const random = new Uint8Array(12);
  globalThis.crypto.getRandomValues(random);
  return `${prefix}-${bytesToHex(random)}`;
}

// The base64 of a value depends on its offset in the encoded stream, so the
// value is encoded at all three alignments and the characters that also
// depend on the neighbouring bytes are dropped.
function base64Variants(bytes: Uint8Array): string[] {
  const variants: string[] = [];
  for (let pad = 0; pad < 3; pad += 1) {
    const shifted = new Uint8Array(pad + bytes.length);
    shifted.set(bytes, pad);
    const encoded = fromByteArray(shifted).replace(/=+$/, "");
    const start = pad === 0 ? 0 : Math.ceil((pad * 4) / 3);
    const tail = (pad + bytes.length) % 3 === 0 ? 0 : 1;
    const core = encoded.slice(start, encoded.length - tail);
    variants.push(core, core.replace(/\+/g, "-").replace(/\//g, "_"));
  }
  return [...new Set(variants)].filter((variant) => variant.length >= 8);
}

function utf16le(value: string): Uint8Array {
  const out = new Uint8Array(value.length * 2);
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    out[index * 2] = code & 0xff;
    out[index * 2 + 1] = code >> 8;
  }
  return out;
}

function needlesFor(canary: Canary): Needle[] {
  const value = canary.value;
  const raw = typeof value === "string" ? utf8ToBytes(value) : value;
  const digest = sha256(raw);
  const text = (encoding: string, encoded: string): Needle => ({
    label: canary.label,
    encoding,
    bytes: utf8ToBytes(encoded),
  });
  const textForms =
    typeof value === "string"
      ? [
          text("plain-lowercase", value.toLowerCase()),
          text("plain-uppercase", value.toUpperCase()),
          text("percent", encodeURIComponent(value)),
          { label: canary.label, encoding: "utf16le", bytes: utf16le(value) },
        ]
      : [];
  return [
    { label: canary.label, encoding: typeof value === "string" ? "plain" : "raw", bytes: raw },
    ...textForms,
    text("hex", bytesToHex(raw)),
    text("hex-upper", bytesToHex(raw).toUpperCase()),
    ...base64Variants(raw).map((variant) => text("base64", variant)),
    // A bare hash of a low-entropy health value lets the holder guess it.
    text("sha256-hex", bytesToHex(digest)),
    text("sha256-base64", fromByteArray(digest).replace(/=+$/, "")),
    { label: canary.label, encoding: "sha256-raw", bytes: digest },
  ];
}

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array): number {
  if (needle.length === 0 || needle.length > haystack.length) {
    return -1;
  }
  const first = needle[0];
  outer: for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    if (haystack[index] !== first) {
      continue;
    }
    for (let offset = 1; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) {
        continue outer;
      }
    }
    return index;
  }
  return -1;
}

const DOT = 0x2e;
const COLON = 0x3a;
const MASK = 0x23;
const CLOCK_DIGIT_OFFSETS = [1, 2, 4, 5, 7, 8];

function isDigit(byte: number | undefined): boolean {
  return byte !== undefined && byte >= 0x30 && byte <= 0x39;
}

// "36.79" is also how second 36 of a server timestamp reads, and no body
// temperature is longer or outside 0-59. Only the seconds of a full
// hh:mm:ss.fraction are blanked: the number anywhere else still matches.
function maskClockSeconds(data: Uint8Array): Uint8Array {
  let masked: Uint8Array | null = null;
  for (let dot = data.indexOf(DOT); dot >= 0; dot = data.indexOf(DOT, dot + 1)) {
    if (
      data[dot - 3] !== COLON ||
      data[dot - 6] !== COLON ||
      !CLOCK_DIGIT_OFFSETS.every((back) => isDigit(data[dot - back])) ||
      !isDigit(data[dot + 1])
    ) {
      continue;
    }
    let end = dot + 1;
    while (end <= dot + 9 && isDigit(data[end])) {
      end += 1;
    }
    masked ??= data.slice();
    masked.fill(MASK, dot - 2, end);
  }
  return masked ?? data;
}

export type CanaryScanner = {
  scan(source: string, data: Uint8Array | string): CanaryHit[];
};

export function createCanaryScanner(canaries: readonly Canary[]): CanaryScanner {
  const needles = canaries.flatMap(needlesFor);
  return {
    scan(source, data) {
      const haystack = maskClockSeconds(typeof data === "string" ? utf8ToBytes(data) : data);
      const hits: CanaryHit[] = [];
      for (const needle of needles) {
        if (indexOfBytes(haystack, needle.bytes) >= 0) {
          hits.push({ label: needle.label, encoding: needle.encoding, source });
        }
      }
      return hits;
    },
  };
}
