import { bytesToNumberBE, numberToBytesBE } from "@noble/curves/utils.js";

const BLIND_RANDOM_BYTES = 48;

/** The random bytes from which noble makes this blind: (value mod (order - 1)) + 1. */
export const randomForBlind = (blind: Uint8Array): Uint8Array =>
  numberToBytesBE(bytesToNumberBE(blind) - 1n, BLIND_RANDOM_BYTES);

/** Answers a mocked `getRandomBytes` with these values, in this order and in their lengths. */
export function answerRandomBytes(mock: jest.Mock, values: Uint8Array[]): void {
  const left = [...values];
  mock.mockImplementation((length: number) => {
    const next = left.shift();
    expect(next).toHaveLength(length);
    return next!.slice();
  });
}
