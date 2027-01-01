import { scrypt } from "@noble/hashes/scrypt.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import published from "../../docs/security/test-vectors/opaque-published.json";
import vectors from "../../docs/security/test-vectors/opaque-vectors.v1.json";
import { acceptedPassword } from "../test/accepted-password";
import { answerRandomBytes, randomForBlind } from "../test/opaque-random";
import {
  finishRegistration,
  finishSignIn,
  startRegistration,
  startSignIn,
} from "./opaque-protocol";
import { type OpaqueServer, type ProofPurposes, startNewRecord, startProof } from "./opaque-sign-in";
import { scryptBytes } from "./platform-scrypt";

// The client half against docs/security/test-vectors (README there): the vectors of
// RFC 9807 and the products' own exchanges with key-stretching profile 1.

jest.mock("expo-crypto", () => ({ getRandomBytes: jest.fn() }));
jest.mock("./platform-scrypt", () => ({ scryptBytes: jest.fn() }));
// What a phone has in place of the browser's class.
const { URL: PhoneURL } = jest.requireActual<{ URL: typeof URL }>("whatwg-url-minimum");

const random = getRandomBytes as jest.Mock;
const base64 = (hex: string) => fromByteArray(hexToBytes(hex));

describe("published vectors through the client half", () => {
  it.each(published.rfc9807.map((vector) => ({ id: vector.id, vector })))(
    "RFC 9807 $id",
    async ({ vector }) => {
      const read = (name: string) => hexToBytes((vector as Record<string, string>)[name]!);
      const config = {
        context: read("Context"),
        stretch: async (oprfOutput: Uint8Array) => oprfOutput.slice(),
        clientIdentity: "client_identity" in vector ? read("client_identity") : undefined,
        serverIdentity: "server_identity" in vector ? read("server_identity") : undefined,
      };
      answerRandomBytes(random, [
        randomForBlind(read("blind_registration")),
        read("envelope_nonce"),
        read("client_nonce"),
        read("client_keyshare_seed"),
        randomForBlind(read("blind_login")),
      ]);
      const registration = startRegistration(read("password"));
      expect(bytesToHex(registration.request)).toBe(vector.registration_request);
      const record = await finishRegistration(config, registration, read("registration_response"));
      expect(bytesToHex(record)).toBe(vector.registration_upload);

      const signIn = startSignIn(read("password"));
      expect(bytesToHex(signIn.ke1)).toBe(vector.KE1);
      const { ke3, sessionKey } = await finishSignIn(config, signIn, read("KE2"));
      expect(bytesToHex(ke3)).toBe(vector.KE3);
      expect(bytesToHex(sessionKey)).toBe(vector.session_key);
    },
  );
});

describe("our own vectors through the client half", () => {
  // The real function with the real parameters, once for each input: a run takes seconds.
  const stretched = new Map<string, Uint8Array>();
  beforeAll(() => {
    (scryptBytes as jest.Mock).mockImplementation(
      async (
        input: Uint8Array,
        salt: Uint8Array,
        { N, r, p, length }: Record<"N" | "r" | "p" | "length", number>,
      ) => {
        const key = [bytesToHex(input), bytesToHex(salt), N, r, p, length].join();
        const output = stretched.get(key) ?? scrypt(input, salt, { N, r, p, dkLen: length });
        stretched.set(key, output);
        return output.slice();
      },
    );
  });

  it.each(vectors.registrations)(
    "registration $id",
    async (vector) => {
      answerRandomBytes(random, [
        randomForBlind(hexToBytes(vector.blindHex)),
        hexToBytes(vector.envelopeNonceHex),
      ]);
      const pending = await startNewRecord(acceptedPassword(vector.typedPassphrase));
      expect(pending.registrationRequest).toBe(base64(vector.requestHex));
      const record = await pending.finish({
        registrationResponse: base64(vector.responseHex),
        ksfProfile: vector.ksfProfile,
      });
      expect(record).toBe(base64(vector.recordHex));
      expect(vector.storedValue.endsWith(`$${record}`)).toBe(true);
    },
    60_000,
  );

  const signInRandom = (vector: (typeof vectors.signIns)[number]) => ({
    share: [hexToBytes(vector.clientNonceHex), hexToBytes(vector.clientSeedHex)],
    blind: randomForBlind(hexToBytes(vector.blindHex)),
  });

  it.each(vectors.signIns.filter(({ purpose }) => purpose !== "change-password"))(
    "proof $id",
    async (vector) => {
      const { share, blind } = signInRandom(vector);
      answerRandomBytes(random, [...share, blind]);
      const pending = await startProof({
        server: vector.server as OpaqueServer,
        purpose: vector.purpose as ProofPurposes["sync"] & ProofPurposes["account"],
        serverUrl: `https://${vector.serverName}/`,
        password: vector.typedPassphrase,
      });
      expect(pending.ke1).toBe(base64(vector.ke1Hex));
      const finished = pending.finish({
        ke2: base64(vector.ke2Hex),
        ksfProfile: vector.ksfProfile,
      });
      if (vector.result !== "signed_in") {
        await expect(finished).rejects.toMatchObject({ code: "name-or-password-wrong" });
        return;
      }
      const header = (await finished).buildHeader({
        ticket: "dGlja2V0",
        target: vector.target!,
        body: utf8ToBytes(vector.bodyUtf8!),
      });
      expect(header).toBe(
        `dGlja2V0.${base64(vector.expectedKe3Hex)}.${base64(vector.confirmHex!)}`,
      );
    },
    60_000,
  );

  it.each([["browser", URL], ["phone", PhoneURL]] as const)(
    "names of servers, %s",
    async (_, implementation) => {
      const own = globalThis.URL;
      random.mockReset().mockImplementation((length: number) => new Uint8Array(length).fill(1));
      globalThis.URL = implementation;
      try {
        const nameOf = async (serverUrl: string) => {
          const request = { server: "sync", purpose: "sign-in", password: "x", serverUrl } as const;
          const pending = await startProof(request);
          pending.discard();
          return pending.serverName;
        };
        for (const { url, name } of vectors.serverNames) expect(await nameOf(url)).toBe(name);
        for (const url of ["", "sync.example.org", "file:///"]) {
          await expect(nameOf(url)).rejects.toMatchObject({ code: "invalid-input" });
        }
      } finally {
        globalThis.URL = own;
      }
    },
  );

  it("password change", async () => {
    const [answer] = vectors.newRecordAnswers;
    const vector = vectors.signIns.find(({ id }) => id === answer!.signIn)!;
    const registration = vectors.registrations.find(({ id }) => id === answer!.registration)!;
    const { share, blind } = signInRandom(vector);
    answerRandomBytes(random, [
      ...share,
      randomForBlind(hexToBytes(registration.blindHex)),
      blind,
      hexToBytes(registration.envelopeNonceHex),
    ]);
    const pending = await startProof({
      server: "account",
      purpose: "change-password",
      serverUrl: `https://${vector.serverName}/`,
      password: vector.typedPassphrase,
      newPassword: acceptedPassword(registration.typedPassphrase),
    });
    expect(pending.ke1).toBe(base64(vector.ke1Hex));
    expect(pending.registrationRequest).toBe(base64(registration.requestHex));
    const proof = await pending.finish({
      ke2: base64(vector.ke2Hex),
      ksfProfile: vector.ksfProfile,
      registrationResponse: base64(registration.responseHex),
      registrationMac: base64(answer!.registrationMacHex),
    });
    expect(proof.registrationRecord).toBe(base64(registration.recordHex));
    const header = proof.buildHeader({
      ticket: "dGlja2V0",
      target: "",
      body: utf8ToBytes(vector.bodyUtf8!),
    });
    expect(header.split(".").slice(1)).toEqual([
      base64(vector.expectedKe3Hex),
      base64(vector.confirmHex!),
    ]);
  }, 60_000);
});
