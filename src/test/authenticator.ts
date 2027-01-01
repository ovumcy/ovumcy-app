import { hmac } from "@noble/hashes/hmac.js";
import { sha1 } from "@noble/hashes/legacy.js";

/**
 * The authenticator app of a person: RFC 6238 over HMAC-SHA1, six digits, steps of 30
 * seconds, as both servers provision it. They take the code of the present step and of the
 * one before, never a later one, and no step twice.
 */

const STEP_MS = 30_000;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const stepAt = (now: number) => Math.floor(now / STEP_MS);

function decodeBase32(text: string): Uint8Array {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text.replace(/=+$/, "")) {
    const value = BASE32.indexOf(char);
    if (value < 0) {
      throw new Error("no base32 secret");
    }
    buffer = ((buffer << 5) | value) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}

/** A secret as a server shows it, for lengths that need no padding, such as 20 bytes. */
export function encodeBase32(bytes: Uint8Array): string {
  const bits = Array.from(bytes, (byte) => byte.toString(2).padStart(8, "0")).join("");
  return bits.replace(/.{5}/g, (five) => BASE32[Number.parseInt(five, 2)]!);
}

export function readCodeAt(secretBase32: string, now: number): string {
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0, BigInt(stepAt(now)));
  const digest = hmac(sha1, decodeBase32(secretBase32), counter);
  const offset = digest.at(-1)! & 0x0f;
  const number = new DataView(digest.buffer, digest.byteOffset).getUint32(offset) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, "0");
}

export function createAuthenticator(secretBase32: string) {
  let usedStep = -1;
  return {
    /** A code that was not read before. Waits for the next step where both are used. */
    async readCode(): Promise<string> {
      const step = Math.max(usedStep + 1, stepAt(Date.now()) - 1);
      while (stepAt(Date.now()) < step) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      usedStep = step;
      return readCodeAt(secretBase32, step * STEP_MS);
    },
    /** A code of no step that a server could take while a test runs. */
    async readWrongCode(): Promise<string> {
      const now = Date.now();
      const near = new Set(
        Array.from({ length: 21 }, (_, step) => readCodeAt(secretBase32, now + (step - 10) * STEP_MS)),
      );
      // One more than there are codes to avoid.
      const codes = Array.from({ length: near.size + 1 }, (_, code) => String(code).padStart(6, "0"));
      return codes.find((code) => !near.has(code))!;
    },
  };
}

export type Authenticator = ReturnType<typeof createAuthenticator>;
