import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import { acceptedPassword } from "../test/accepted-password";
import {
  answerRegistration,
  answerSignIn,
  authenticateNewRecordAnswer,
  buildCredentialIdentifier,
  buildOpaqueContext,
  deriveOpaqueKeyPair,
  finishRegistration,
  type OpaqueServerKind,
  startRegistration,
} from "../test/opaque-reference";
import { OpaqueError } from "./opaque-error";
import { type PendingProof, type ProofAnswer, startProof } from "./opaque-sign-in";

// Answers put together from two genuine exchanges, and callers that finish a
// step twice. Every value is random, unlike in opaque-checks.test.ts.

jest.mock("expo-crypto", () => ({
  getRandomBytes: (length: number) =>
    jest
      .requireActual<typeof import("@noble/hashes/utils.js")>("@noble/hashes/utils.js")
      .randomBytes(length),
}));
jest.mock("./platform-scrypt", () => ({
  scryptBytes: async (input: Uint8Array) =>
    jest.requireActual<typeof import("@noble/hashes/sha2.js")>("@noble/hashes/sha2.js").sha256(input),
}));

type Bytes = Uint8Array;
type Purpose = "sign-in" | "change-password" | "delete-account";

const PASSWORD = "seven quiet lanterns";
const PROFILE = 1;
const stretch = (oprfOutput: Bytes) => sha256(utf8ToBytes(bytesToHex(oprfOutput)));

function createServer(kind: OpaqueServerKind) {
  const { secretKey, publicKey } = deriveOpaqueKeyPair(randomBytes(32));
  const keys = { oprfSeed: randomBytes(32), privateKey: secretKey, publicKey };
  const identifierOf = (name: string) => utf8ToBytes(buildCredentialIdentifier(name));
  return {
    register(name: string, password: string): Bytes {
      const typed = utf8ToBytes(password);
      const { blind, request } = startRegistration(typed);
      const response = answerRegistration(keys, identifierOf(name), request);
      const config = { context: new Uint8Array(0), stretch };
      return finishRegistration(config, typed, blind, response, randomBytes(32)).record;
    },
    answer(name: string, record: Bytes, purpose: Purpose, pending: PendingProof): ProofAnswer {
      const context = buildOpaqueContext(kind, PROFILE, purpose, pending.serverName);
      const { ke2, sessionKey } = answerSignIn(
        { context: utf8ToBytes(context), stretch },
        keys,
        identifierOf(name),
        record,
        toByteArray(pending.ke1),
        { maskingNonce: randomBytes(32), nonce: randomBytes(32), seed: randomBytes(32) },
      );
      const answer = { ke2: fromByteArray(ke2), ksfProfile: PROFILE };
      if (pending.registrationRequest === undefined) return answer;
      const request = toByteArray(pending.registrationRequest);
      const response = answerRegistration(keys, identifierOf(name), request);
      const mac = authenticateNewRecordAnswer(sessionKey, { profile: PROFILE, request, response });
      return {
        ...answer,
        registrationResponse: fromByteArray(response),
        registrationMac: fromByteArray(mac),
      };
    },
  };
}

const start = (
  purpose: Purpose,
  server: OpaqueServerKind = "sync",
  serverUrl = "https://sync.example.org",
) =>
  startProof({
    server,
    purpose,
    serverUrl,
    password: PASSWORD,
    ...(purpose === "change-password" ? { newPassword: acceptedPassword("eight quiet lanterns") } : {}),
  });
const outcomeOf = (finished: Promise<unknown>): Promise<string> =>
  finished.then(
    () => "accepted",
    (error: OpaqueError) => error.code,
  );

const sync = createServer("sync");
const account = createServer("account");
const anna = sync.register("anna", PASSWORD);

const PARTS = [
  ["evaluated element", 0, 33],
  ["masking nonce", 33, 32],
  ["masked response", 65, 97],
  ["server nonce", 162, 32],
  ["server key share", 194, 33],
  ["server MAC", 227, 32],
] as const;

async function beginOther(kind: string): Promise<ProofAnswer> {
  switch (kind) {
    case "the same person once more":
      return sync.answer("anna", anna, "sign-in", await start("sign-in"));
    case "an earlier record":
      return sync.answer("anna", sync.register("anna", PASSWORD), "sign-in", await start("sign-in"));
    case "another name with the same password":
      return sync.answer("bella", sync.register("bella", PASSWORD), "sign-in", await start("sign-in"));
    case "another purpose":
      return sync.answer("anna", anna, "delete-account", await start("delete-account"));
    case "the same server under another address": {
      const pending = await start("sign-in", "sync", "https://other.example.org");
      return sync.answer("anna", anna, "sign-in", pending);
    }
    default: {
      const record = account.register("anna", PASSWORD);
      return account.answer("anna", record, "sign-in", await start("sign-in", "account"));
    }
  }
}

describe("an answer put together from two exchanges", () => {
  it.each([
    "the same person once more",
    "an earlier record",
    "another name with the same password",
    "another purpose",
    "the same server under another address",
    "the other kind of server",
  ])("is refused with any one part, or all but one, of %s", async (kind) => {
    for (const [name, at, size] of PARTS) {
      for (const onlyThisPart of [true, false]) {
        const pending = await start("sign-in");
        const mine = toByteArray(sync.answer("anna", anna, "sign-in", pending).ke2 as string);
        const theirs = toByteArray((await beginOther(kind)).ke2 as string);
        const [mixed, source] = onlyThisPart ? [mine, theirs] : [theirs, mine];
        mixed.set(source.subarray(at, at + size), at);
        const outcome = await outcomeOf(
          pending.finish({ ke2: fromByteArray(mixed), ksfProfile: PROFILE }),
        );
        expect([name, outcome]).toEqual([
          name,
          expect.stringMatching(/^(name-or-password-wrong|server-not-proven)$/),
        ]);
      }
    }
  }, 60_000);

  it("is refused for a new password, whichever half is replaced", async () => {
    const replaced: (keyof ProofAnswer)[][] = [
      ["registrationResponse"],
      ["registrationMac"],
      ["registrationResponse", "registrationMac"],
    ];
    for (const fields of replaced) {
      const pending = await start("change-password");
      const mine = sync.answer("anna", anna, "change-password", pending);
      const theirs = sync.answer("anna", anna, "change-password", await start("change-password"));
      const mixed = { ...mine, ...Object.fromEntries(fields.map((field) => [field, theirs[field]])) };
      expect(await outcomeOf(pending.finish(mixed))).toBe("server-not-proven");
    }
  });
});

describe("a proof that is finished more than once", () => {
  it.each(["sign-in", "change-password"] as const)("gives at most one: %s", async (purpose) => {
    const pending = await start(purpose);
    const answer = sync.answer("anna", anna, purpose, pending);
    const outcomes = await Promise.all([
      outcomeOf(pending.finish(answer)),
      outcomeOf(pending.finish(answer)),
    ]);
    expect(outcomes.filter((outcome) => outcome === "accepted").length).toBeLessThan(2);
    expect(await outcomeOf(pending.finish(answer))).toBe("already-used");
  });

  it("does not take the right answer after a broken one", async () => {
    const pending = await start("sign-in");
    const answer = sync.answer("anna", anna, "sign-in", pending);
    expect(await outcomeOf(pending.finish({ ...answer, ke2: "" }))).toBe("invalid-answer");
    expect(await outcomeOf(pending.finish(answer))).toBe("already-used");
  });
});

it("an error carries its code and its fixed text and nothing else", async () => {
  const pending = await start("sign-in");
  const answer = sync.answer("anna", anna, "sign-in", pending);
  const ke2 = toByteArray(answer.ke2 as string);
  ke2[ke2.length - 1]! ^= 1;
  const error: unknown = await pending
    .finish({ ...answer, ke2: fromByteArray(ke2) })
    .catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(OpaqueError);
  expect(Object.getOwnPropertyNames(error).sort()).toEqual(["code", "message", "name", "stack"]);
  expect(error).toMatchObject({
    code: "server-not-proven",
    message: "The server did not prove itself",
  });
});
