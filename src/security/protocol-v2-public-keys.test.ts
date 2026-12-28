import { ed25519 } from "@noble/curves/ed25519.js";
import { numberToBytesLE } from "@noble/curves/utils.js";

import { phone } from "../test/registry-fixture";
import { isUsableSealingKey, isUsableSigningKey } from "./protocol-v2-public-keys";

const { Fp } = ed25519.Point;

describe("a signing key", () => {
  it("of a device is usable", () => {
    expect(isUsableSigningKey(phone.keys.signingPublicKey)).toBe(true);
  });

  it.each<[string, Uint8Array]>([
    ["is the neutral point", ed25519.Point.ZERO.toBytes()],
    ["has order two", numberToBytesLE(Fp.ORDER - 1n, 32)],
    // y = 3 names a point of the curve; p + 3 is its second encoding.
    ["is a second encoding of a point", numberToBytesLE(Fp.ORDER + 3n, 32)],
    ["is not on the curve", numberToBytesLE(2n, 32)],
    ["is one byte short", phone.keys.signingPublicKey.subarray(1)],
  ])("is refused when it %s", (_name, key) => {
    expect(isUsableSigningKey(key)).toBe(false);
  });

  it("is refused for its encoding alone when the point is a good one", () => {
    expect(isUsableSigningKey(numberToBytesLE(3n, 32))).toBe(true);
  });
});

describe("the ML-KEM part of a sealing key", () => {
  // Two coefficients of 12 bits share three bytes: 3328 is the largest one.
  it.each([
    ["first", [0x00, 0x0d, 0x00], [0x01, 0x0d, 0x00]],
    ["second", [0x00, 0x00, 0xd0], [0x00, 0x10, 0xd0]],
  ])("may hold 3328 and not 3329 as the %s of a pair", (_name, largest, over) => {
    const withPairAt = (offset: number, bytes: number[]) => {
      const key = phone.keys.kemPublicKey.slice();
      key.set(bytes, offset);
      return key;
    };
    for (const offset of [0, 1149]) {
      expect(isUsableSealingKey(withPairAt(offset, largest))).toBe(true);
      expect(isUsableSealingKey(withPairAt(offset, over))).toBe(false);
    }
    // The 32 bytes after the coefficients are a seed and may be anything.
    expect(isUsableSealingKey(withPairAt(1152, [0xff, 0xff, 0xff]))).toBe(true);
  });
});
