import { p256 } from "@noble/curves/nist.js";
import { bytesToNumberBE, numberToBytesBE } from "@noble/curves/utils.js";

const BLIND_RANDOM_BYTES = 48;

/** The random bytes from which noble makes this blind: (value mod (order - 1)) + 1. */
export function randomForBlind(blind: Uint8Array): Uint8Array {
  const value = bytesToNumberBE(blind);
  if (value === 0n || value >= p256.Point.Fn.ORDER) throw new Error("no blind");
  return numberToBytesBE(value - 1n, BLIND_RANDOM_BYTES);
}

/** Answers a mocked `getRandomBytes` with these values, in this order and in their lengths. */
export function answerRandomBytes(mock: jest.Mock, values: Uint8Array[]): void {
  const left = [...values];
  mock.mockImplementation((length: number) => {
    const next = left.shift();
    if (next?.length !== length) throw new Error(`no random value of ${length} bytes prepared`);
    return next.slice();
  });
}
