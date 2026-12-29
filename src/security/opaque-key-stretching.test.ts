import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

import vectors from "../../docs/security/test-vectors/opaque-vectors.v1.json";
import {
  OPAQUE_STRETCH_FLOOR,
  OPAQUE_STRETCH_PROFILES,
  selectStretchProfile,
  stretchOprfOutput,
} from "./opaque-key-stretching";
import { scryptBytes } from "./platform-scrypt";

jest.mock("./platform-scrypt", () => ({ scryptBytes: jest.fn() }));

const scrypt = scryptBytes as jest.MockedFunction<typeof scryptBytes>;
const { scryptBytes: webScrypt } = jest.requireActual<typeof import("./platform-scrypt.web")>(
  "./platform-scrypt.web",
);

beforeEach(() => {
  scrypt.mockReset().mockImplementation(webScrypt);
});

describe("stretching the OPRF output", () => {
  it.each(vectors.stretch)(
    "gives the fixed value of profile 1 for $oprfOutputHex",
    async ({ oprfOutputHex, outputHex }) => {
      const output = await stretchOprfOutput(1, hexToBytes(oprfOutputHex));
      expect(bytesToHex(output)).toBe(outputHex);
    },
    // Several seconds each: 32 MiB in JavaScript, slower still under Jest.
    60_000,
  );

  it("has the profiles of the vector file and no others", () => {
    const table = Object.fromEntries(
      [...OPAQUE_STRETCH_PROFILES].map(([number, { saltLength, ...parameters }]) => [
        number,
        { function: "scrypt", ...parameters, saltHex: "00".repeat(saltLength) },
      ]),
    );
    expect(table).toEqual(vectors.suite.ksfProfiles);
  });

  it.each([0, 2, -1, 1.5, Number.NaN, "1" as unknown as number])(
    "refuses profile %p before any work",
    async (profile) => {
      await expect(stretchOprfOutput(profile, new Uint8Array(32))).rejects.toMatchObject({
        code: "unsupported-profile",
      });
      expect(scrypt).not.toHaveBeenCalled();
    },
  );

  it("refuses a profile below the floor although it is known", () => {
    const profile = { N: 2, r: 1, p: 1, length: 32, saltLength: 16 };
    const known = new Map([[1, profile], [2, profile]]);
    expect(OPAQUE_STRETCH_FLOOR).toBe(1);
    expect(() => selectStretchProfile(1, known, 2)).toThrow(
      expect.objectContaining({ code: "unsupported-profile" }),
    );
    expect(selectStretchProfile(2, known, 2)).toBe(profile);
  });

  it.each([0, 31, 33, 64])("refuses an input of %i bytes", async (length) => {
    await expect(stretchOprfOutput(1, new Uint8Array(length))).rejects.toMatchObject({
      code: "invalid-input",
    });
    expect(scrypt).not.toHaveBeenCalled();
  });

  it("passes lowercase hex and a zero salt, and overwrites its copy of the input afterwards", async () => {
    const oprfOutput = Uint8Array.from({ length: 32 }, (_, index) => index * 8 + 5);
    const expected = utf8ToBytes(bytesToHex(oprfOutput));
    const seen: { input?: Uint8Array; copy?: Uint8Array } = {};
    scrypt.mockImplementation(async (input, salt) => {
      seen.input = input;
      seen.copy = input.slice();
      expect(salt).toEqual(new Uint8Array(16));
      return new Uint8Array(32);
    });

    await stretchOprfOutput(1, oprfOutput);
    expect(seen.copy).toEqual(expected);
    expect(seen.input).toEqual(new Uint8Array(64));
    expect(oprfOutput[0]).toBe(5);
  });

  it("runs one at a time, passes a failure on and overwrites the input of the failed run", async () => {
    const memory = Object.assign(new Error("memory"), { code: "insufficient-memory" });
    const inputs: Uint8Array[] = [];
    let running = 0;
    let most = 0;
    scrypt.mockImplementation(async (input) => {
      inputs.push(input);
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      if (inputs.length === 1) throw memory;
      return new Uint8Array(32).fill(inputs.length);
    });

    const results = await Promise.allSettled(
      [1, 2, 3].map(() => stretchOprfOutput(1, new Uint8Array(32).fill(9))),
    );
    expect(results).toEqual([
      { status: "rejected", reason: memory },
      { status: "fulfilled", value: new Uint8Array(32).fill(2) },
      { status: "fulfilled", value: new Uint8Array(32).fill(3) },
    ]);
    expect(most).toBe(1);
    for (const input of inputs) expect(input).toEqual(new Uint8Array(64));
  });
});
