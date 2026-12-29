import { scrypt } from "@noble/hashes/scrypt.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { getRandomBytes } from "expo-crypto";

import file from "../../docs/security/test-vectors/opaque-cases.v1.json";
import { answerRandomBytes, randomForBlind } from "../test/opaque-random";
import {
  finishRegistration,
  finishSignIn,
  startRegistration,
  startSignIn,
} from "./opaque-protocol";

// All 300 cases of docs/security/test-vectors/opaque-cases.v1.json through the
// client half of the app. The servers run their half against the same file.
// Its `export` column is left out: the app does not derive that key.

jest.mock("expo-crypto", () => ({ getRandomBytes: jest.fn() }));

const random = getRandomBytes as jest.Mock;
const GROUP = 25;

const STRETCHES: Record<string, (oprfOutput: Uint8Array) => Uint8Array> = {
  none: (oprfOutput) => oprfOutput.slice(),
  scrypt_4096_8_3_raw: (oprfOutput) =>
    scrypt(oprfOutput, new Uint8Array(16), { N: 2 ** 12, r: 8, p: 3, dkLen: 32 }),
};

const cases = file.cases.map((row) =>
  Object.fromEntries(file.columns.map((column, at) => [column, row[at] ?? ""])),
);

async function runCase(row: Record<string, string>) {
  const read = (column: string) => hexToBytes(row[column]!);
  const stretch = STRETCHES[row.stretch!]!;
  const config = {
    context: read("context"),
    stretch: async (oprfOutput: Uint8Array) => stretch(oprfOutput),
    clientIdentity: row.clientIdentity ? read("clientIdentity") : undefined,
    serverIdentity: row.serverIdentity ? read("serverIdentity") : undefined,
  };
  answerRandomBytes(random, [
    randomForBlind(read("registrationBlind")),
    read("envelopeNonce"),
    read("clientNonce"),
    read("clientSeed"),
    randomForBlind(read("signInBlind")),
  ]);

  const registration = startRegistration(read("registeredInput"));
  const upload = await finishRegistration(config, registration, read("response"));
  const signIn = startSignIn(read("signInInput"));
  const result = await finishSignIn(config, signIn, read("ke2")).then(
    ({ ke3, sessionKey }) => ({ ke3: bytesToHex(ke3), session: bytesToHex(sessionKey) }),
    (error: { code?: string }) => error.code,
  );
  return {
    request: bytesToHex(registration.request),
    upload: bytesToHex(upload),
    ke1: bytesToHex(signIn.ke1),
    result,
  };
}

describe("300 cases through the client half", () => {
  it("reads all of them", () => {
    expect(cases).toHaveLength(300);
    expect(new Set(cases.map((row) => row.ke1)).size).toBe(300);
  });

  it.each(Array.from({ length: cases.length / GROUP }, (_, group) => group * GROUP))(
    "25 cases from %i on",
    async (first) => {
      for (const row of cases.slice(first, first + GROUP)) {
        expect(await runCase(row)).toEqual({
          request: row.request,
          upload: row.upload,
          ke1: row.ke1,
          result:
            row.kind === "signed_in"
              ? { ke3: row.expectedKe3, session: row.session }
              : "name-or-password-wrong",
        });
      }
    },
    60_000,
  );
});
