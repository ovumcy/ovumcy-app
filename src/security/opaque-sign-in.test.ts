import { hexToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import vectors from "../../docs/security/test-vectors/opaque-vectors.v1.json";
import { acceptedPassword } from "../test/accepted-password";
import { answerRandomBytes, randomForBlind } from "../test/opaque-random";
import { checkNewPassword } from "./opaque-password-rules";
import { prepareSignIn, startNewRecord, startProof } from "./opaque-sign-in";
import { scryptBytes } from "./platform-scrypt";
import { ScryptError } from "./scrypt-error";

// How the steps of a proof behave around the protocol. The checks on received
// values are in opaque-checks.test.ts, the vectors in opaque-client-vectors.test.ts.

jest.mock("expo-crypto", () => ({ getRandomBytes: jest.fn() }));
jest.mock("./platform-scrypt", () => ({ scryptBytes: jest.fn() }));

// The byte arrays made from a text, and everything of the length of a record.
type Made = { text?: string; bytes: Uint8Array };
jest.mock("@noble/hashes/utils.js", () => {
  const actual = jest.requireActual<typeof import("@noble/hashes/utils.js")>(
    "@noble/hashes/utils.js",
  );
  const made: Made[] = [];
  return {
    ...actual,
    made,
    utf8ToBytes(text: string) {
      const bytes = actual.utf8ToBytes(text);
      made.push({ text, bytes });
      return bytes;
    },
    concatBytes(...parts: Uint8Array[]) {
      const bytes = actual.concatBytes(...parts);
      if (bytes.length === 129) made.push({ bytes });
      return bytes;
    },
  };
});
const { made } = jest.requireMock<{ made: Made[] }>("@noble/hashes/utils.js");

const random = getRandomBytes as jest.Mock;
const scrypt = scryptBytes as jest.Mock;
const base64 = (hex: string) => fromByteArray(hexToBytes(hex));

const signIn = vectors.signIns.find(({ id }) => id === "sign-in")!;
const registration = vectors.registrations.find(({ id }) => id === "register-self-hosted")!;
const answer = { ke2: base64(signIn.ke2Hex), ksfProfile: signIn.ksfProfile };
const nonce = hexToBytes(signIn.clientNonceHex);
const seed = hexToBytes(signIn.clientSeedHex);
const blind = randomForBlind(hexToBytes(signIn.blindHex));
const NEW_PASSWORD = acceptedPassword("eight quiet lanterns");

const begin = (change: Partial<Parameters<typeof startProof<"sync">>[0]> = {}) =>
  startProof({
    server: "sync",
    purpose: "sign-in",
    serverUrl: `https://${signIn.serverName}`,
    password: signIn.typedPassphrase,
    ...change,
  });

/** Keeps the arrays that were handed out, to see whether they are overwritten. */
function watchRandomBytes(): Uint8Array[] {
  const handedOut: Uint8Array[] = [];
  random.mockImplementation((length: number) => {
    const bytes = new Uint8Array(length).fill(handedOut.length + 1);
    handedOut.push(bytes);
    return bytes;
  });
  return handedOut;
}
const isZero = (bytes: Uint8Array) => bytes.every((byte) => byte === 0);

beforeEach(() => {
  random.mockReset();
  scrypt.mockReset().mockResolvedValue(new Uint8Array(32));
});

describe("the preparation of a sign-in", () => {
  it("makes the key before the password is there, and the proof uses it once", async () => {
    answerRandomBytes(random, [nonce, seed, blind, nonce, seed, blind]);
    const prepared = prepareSignIn();
    await prepared.ready;
    expect(random).toHaveBeenCalledTimes(2);
    expect((await begin({ prepared })).ke1).toBe(base64(signIn.ke1Hex));
    expect(random).toHaveBeenCalledTimes(3);
    // The second proof makes a key of its own.
    expect((await begin({ prepared })).ke1).toBe(base64(signIn.ke1Hex));
    expect(random).toHaveBeenCalledTimes(6);
  });

  it("lets key presses through between its pieces", async () => {
    answerRandomBytes(random, [nonce, seed]);
    const prepared = prepareSignIn();
    const keyMadeAtPress: boolean[] = [];
    for (let press = 0; press < 3; press++) {
      keyMadeAtPress.push(random.mock.calls.length > 0);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    // Before the work, between the table and the key, and after both.
    expect(keyMadeAtPress).toEqual([false, false, true]);
    await prepared.ready;
  });

  it("does not hold up a proof that comes before it is done", async () => {
    answerRandomBytes(random, [nonce, seed, blind]);
    const prepared = prepareSignIn();
    expect((await begin({ prepared })).ke1).toBe(base64(signIn.ke1Hex));
    await prepared.ready;
    expect(random).toHaveBeenCalledTimes(3);
  });

  it("deletes the key when the screen closes, and makes none after that", async () => {
    const handedOut = watchRandomBytes();
    const prepared = prepareSignIn();
    await prepared.ready;
    const [, privateSeed] = handedOut;
    prepared.discard();
    expect(isZero(privateSeed!)).toBe(true);
    expect(prepared.take()).toBeUndefined();

    const closedAtOnce = prepareSignIn();
    closedAtOnce.discard();
    await closedAtOnce.ready;
    const closedAfterTable = prepareSignIn();
    await new Promise((resolve) => setTimeout(resolve, 0));
    closedAfterTable.discard();
    await closedAfterTable.ready;
    expect(handedOut).toHaveLength(2);
  });

  it("leaves a failure to the proof, which reports it", async () => {
    random.mockImplementation(() => {
      throw new Error("no random bytes");
    });
    const prepared = prepareSignIn();
    await expect(prepared.ready).resolves.toBeUndefined();
    await expect(begin({ prepared })).rejects.toThrow("no random bytes");
  });
});

describe("the steps of a proof", () => {
  it.each(["insufficient-memory", "unavailable"] as const)(
    "does not report %s as a wrong password",
    async (code) => {
      scrypt.mockRejectedValue(new ScryptError(code));
      answerRandomBytes(random, [nonce, seed, blind]);
      await expect((await begin()).finish(answer)).rejects.toEqual(new ScryptError(code));
      answerRandomBytes(random, [randomForBlind(hexToBytes(registration.blindHex))]);
      const newRecord = await startNewRecord(acceptedPassword(registration.typedPassphrase));
      await expect(
        newRecord.finish({
          registrationResponse: base64(registration.responseHex),
          ksfProfile: 1,
        }),
      ).rejects.toEqual(new ScryptError(code));
    },
  );

  it("reports a wrong password and an unknown name with one and the same error", async () => {
    const errors: unknown[] = [];
    for (const id of ["wrong-password", "unknown-name"]) {
      const vector = vectors.signIns.find((entry) => entry.id === id)!;
      answerRandomBytes(random, [
        hexToBytes(vector.clientNonceHex),
        hexToBytes(vector.clientSeedHex),
        randomForBlind(hexToBytes(vector.blindHex)),
      ]);
      const pending = await begin({ password: vector.typedPassphrase });
      await pending
        .finish({ ke2: base64(vector.ke2Hex), ksfProfile: 1 })
        .catch((error: Error) => errors.push({ ...error, text: String(error) }));
    }
    expect(errors).toHaveLength(2);
    expect(errors[0]).toEqual(errors[1]);
    expect(errors[0]).toMatchObject({ code: "name-or-password-wrong" });
  });

  it("takes a new password for a password change and for nothing else", async () => {
    await expect(begin({ newPassword: NEW_PASSWORD })).rejects.toMatchObject({
      code: "invalid-input",
    });
    await expect(begin({ purpose: "change-password" })).rejects.toMatchObject({
      code: "invalid-input",
    });
    expect(random).not.toHaveBeenCalled();
  });

  it.each([
    ["present", { password: "a".repeat(1025) }],
    ["new", { purpose: "change-password", newPassword: acceptedPassword("a".repeat(1025)) }],
    ["present, beside a new one,", {
      purpose: "change-password",
      password: "a".repeat(1025),
      newPassword: NEW_PASSWORD,
    }],
  ] as const)("deletes its secrets when the %s password is too long", async (_, change) => {
    const handedOut = watchRandomBytes();
    made.length = 0;
    await expect(begin(change)).rejects.toMatchObject({ code: "password-too-long" });
    const tooLong = made.filter(({ text }) => text === "a".repeat(1025));
    expect(tooLong.map(({ bytes }) => isZero(bytes))).toEqual([true]);
    const [, ...secrets] = handedOut;
    expect(secrets.length).toBeGreaterThan(0);
    expect(secrets.every(isZero)).toBe(true);
  });

  it("deletes the secrets when no answer comes", async () => {
    const handedOut = watchRandomBytes();
    const pending = await begin({
      purpose: "change-password",
      newPassword: NEW_PASSWORD,
    });
    const newRecord = await startNewRecord(NEW_PASSWORD);
    const [, ...secrets] = handedOut;
    expect(secrets).toHaveLength(4);
    expect(secrets.some(isZero)).toBe(false);
    pending.discard();
    newRecord.discard();
    expect(secrets.every(isZero)).toBe(true);
    await expect(
      pending.finish({
        ...answer,
        registrationResponse: base64(registration.responseHex),
        registrationMac: base64("00".repeat(32)),
      }),
    ).rejects.toMatchObject({ code: "already-used" });
    await expect(
      newRecord.finish({ registrationResponse: base64(registration.responseHex), ksfProfile: 1 }),
    ).rejects.toMatchObject({ code: "already-used" });
  });

  it("deletes the bytes of the passwords and of the record", async () => {
    watchRandomBytes();
    made.length = 0;
    const typed = "eight quiet lanterns";
    const check = checkNewPassword(typed, { signInName: "anna" });
    if (!check.ok) throw new Error(check.problem);
    await begin({ purpose: "change-password", newPassword: check.password });
    const newRecord = await startNewRecord(check.password);
    const record = await newRecord.finish({
      registrationResponse: base64(registration.responseHex),
      ksfProfile: 1,
    });
    expect(record).toHaveLength(172);
    const present = signIn.typedPassphrase.normalize("NFC");
    // The new password in the rules, the change and the new record, and the record.
    for (const [text, count] of [[typed, 3], [present, 1], [undefined, 1]] as const) {
      const copies = made.filter((entry) => entry.text === text);
      expect(copies).toHaveLength(count);
      expect(copies.filter(({ bytes }) => !isZero(bytes))).toEqual([]);
    }
  });

  it("deletes the secrets when the answer is refused at once", async () => {
    for (const [refused, code] of [
      [{ ...answer, ksfProfile: 7 }, "unsupported-profile"],
      // JSON that is not an object.
      [null, "invalid-answer"],
      [undefined, "invalid-answer"],
      ["", "invalid-answer"],
    ] as const) {
      const handedOut = watchRandomBytes();
      const pending = await begin();
      const newRecord = await startNewRecord(NEW_PASSWORD);
      const [, ...secrets] = handedOut;
      expect(secrets).toHaveLength(3);
      await expect(pending.finish(refused as typeof answer)).rejects.toMatchObject({ code });
      await expect(newRecord.finish(refused as never)).rejects.toMatchObject({ code });
      expect(secrets.every(isZero)).toBe(true);
    }
  });
});
