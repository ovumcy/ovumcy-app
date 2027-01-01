import { readFileSync } from "node:fs";
import { join } from "node:path";

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";
import ts from "typescript";

import vectors from "../../docs/security/test-vectors/opaque-vectors.v1.json";
import { acceptedPassword } from "../test/accepted-password";
import {
  answerRegistration,
  answerSignIn,
  authenticateNewRecordAnswer,
  buildOpaqueContext,
  confirmAction,
  deriveMaskingKey,
  deriveOpaqueKeyPair,
  envelopeKeys,
  finishRegistration as referenceFinishRegistration,
  type OpaqueConfig,
  randomizePassword,
  startRegistration as referenceStartRegistration,
} from "../test/opaque-reference";
import { selectStretchProfile } from "./opaque-key-stretching";
import * as protocol from "./opaque-protocol";
import * as signIn from "./opaque-sign-in";
import { scryptBytes } from "./platform-scrypt";

/**
 * The table "Checks on received values" in section 2.6.1 of the protocol
 * specification, app side. Every check has a test below, and REMOVED takes each
 * check out of the source alone and expects that test to fail. A new check needs
 * a line in both lists.
 */

jest.mock("expo-crypto", () => ({ getRandomBytes: jest.fn() }));
jest.mock("./platform-scrypt", () => ({ scryptBytes: jest.fn() }));

// Every secret value that the client half makes on its way, to see what it leaves
// behind: from HKDF, HMAC, the key pairs, the key exchanges and the unmasking, and
// the two joined inputs of the key derivation, which their lengths tell apart.
const mockSecrets: Uint8Array[] = [];
// Functions, because the modules below already join bytes while they load.
function mockRecord(output: Uint8Array): Uint8Array {
  mockSecrets.push(output);
  return output;
}
function mockIsJoined({ length }: Uint8Array): boolean {
  return length === 32 + 32 || length === 3 * 33;
}
jest.mock("@noble/hashes/hkdf.js", () => {
  const actual = jest.requireActual<typeof import("@noble/hashes/hkdf.js")>(
    "@noble/hashes/hkdf.js",
  );
  return {
    ...actual,
    extract: (...input: Parameters<typeof actual.extract>) => mockRecord(actual.extract(...input)),
    expand: (...input: Parameters<typeof actual.expand>) => mockRecord(actual.expand(...input)),
  };
});
jest.mock("@noble/hashes/hmac.js", () => {
  const { hmac } = jest.requireActual<typeof import("@noble/hashes/hmac.js")>(
    "@noble/hashes/hmac.js",
  );
  const recorded = (...input: Parameters<typeof hmac>) => mockRecord(hmac(...input));
  return { hmac: Object.assign(recorded, { create: hmac.create }) };
});
jest.mock("@noble/hashes/utils.js", () => {
  const actual = jest.requireActual<typeof import("@noble/hashes/utils.js")>(
    "@noble/hashes/utils.js",
  );
  const concatBytes = (...parts: Uint8Array[]) => {
    const joined = actual.concatBytes(...parts);
    // The library joins bytes of its own to the same lengths.
    const isOurs = mockIsJoined(joined) && parts.every((part) => mockSecrets.includes(part));
    return isOurs ? mockRecord(joined) : joined;
  };
  return { ...actual, concatBytes };
});

// Counts the key exchanges and can give one of them the identity as its result,
// which no valid point does. The point type itself is frozen.
const mockExchanges = { count: 0, identityAt: -1 };
jest.mock("@noble/curves/nist.js", () => {
  const actual = jest.requireActual<typeof import("@noble/curves/nist.js")>(
    "@noble/curves/nist.js",
  );
  const { Point } = actual.p256;
  const fromBytes = (encoded: Uint8Array) => {
    const point = Point.fromBytes(encoded);
    return {
      assertValidity: () => point.assertValidity(),
      multiply(scalar: bigint) {
        const isIdentity = mockExchanges.count++ === mockExchanges.identityAt;
        const shared = isIdentity ? Point.ZERO : point.multiply(scalar);
        return { is0: () => shared.is0(), toBytes: () => mockRecord(shared.toBytes()) };
      },
    };
  };
  const { oprf } = actual.p256_oprf;
  const deriveKeyPair = (...input: Parameters<typeof oprf.deriveKeyPair>) => {
    const pair = oprf.deriveKeyPair(...input);
    mockRecord(pair.secretKey);
    return pair;
  };
  return {
    p256: { Point: Object.create(Point, { fromBytes: { value: fromBytes } }) },
    p256_oprf: { ...actual.p256_oprf, oprf: { ...oprf, deriveKeyPair } },
  };
});

type Bytes = Uint8Array;
type Client = typeof import("./opaque-protocol") &
  typeof import("./opaque-sign-in") &
  Pick<typeof import("./opaque-key-stretching"), "selectStretchProfile">;

// The client half with one check taken out of its source.

const FILES = ["opaque-protocol", "opaque-sign-in", "opaque-key-stretching"] as const;
type File = (typeof FILES)[number];
type Edit = readonly [find: string, replace: string];

const sources = Object.fromEntries(
  FILES.map((file) => [
    file,
    readFileSync(join(__dirname, `${file}.ts`), "utf8").replace(/\r\n/g, "\n"),
  ]),
) as Record<File, string>;

function applyEdits(source: string, edits: readonly Edit[]): string {
  return edits.reduce((text, [find, replace]) => {
    if (text.split(find).length !== 2) throw new Error(`not found exactly once: ${find}`);
    return text.replace(find, () => replace);
  }, source);
}

function loadEdited(changed: File, edits: readonly Edit[]): Client {
  const loaded = new Map<string, object>();
  const load = (id: string): object => {
    const file = FILES.find((name) => id === `./${name}`);
    // Through Jest, so that the mocks above apply.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    if (!file) return require(id) as object;
    const known = loaded.get(file);
    if (known) return known;
    const exported = {};
    loaded.set(file, exported);
    const { outputText } = ts.transpileModule(
      file === changed ? applyEdits(sources[file], edits) : sources[file],
      { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
    );
    new Function("exports", "require", outputText)(exported, load);
    return exported;
  };
  return Object.assign({}, ...FILES.map((file) => load(`./${file}`))) as Client;
}

// A server from the test-only reference. The random values are the same in every
// run, so KE1 is too, and one answer serves all tests.

const PROFILE = 1;
const PASSWORD = "seven quiet lanterns";
const NEW_PASSWORD = "eight quiet lanterns";
const IDENTIFIER = utf8ToBytes("ovumcy/v2/opaque-name/anna");
const SERVER_KEY_AT = 33;
const SERVER_SHARE_AT = 33 + 32 + 97 + 32;

const fixed = (label: string, length = 32): Bytes => {
  const block = sha256(utf8ToBytes(`checks|${label}`));
  return concatBytes(block, sha256(block)).slice(0, length);
};
const randomBytes = getRandomBytes as jest.Mock;
const scrypt = scryptBytes as jest.Mock;
const stretchFast = (input: Bytes) => sha256(concatBytes(utf8ToBytes("stretch"), input));

const keyPair = deriveOpaqueKeyPair(fixed("server-key"));
const server = {
  oprfSeed: fixed("oprf-seed"),
  privateKey: keyPair.secretKey,
  publicKey: keyPair.publicKey,
};
const SERVER = { server: "sync", serverUrl: "https://sync.example.org" } as const;
const configFor = (purpose: string): OpaqueConfig => ({
  context: utf8ToBytes(buildOpaqueContext("sync", PROFILE, purpose, "sync.example.org")),
  // As opaque-key-stretching.ts hands it to scrypt: as lowercase hex.
  stretch: (oprfOutput) => stretchFast(utf8ToBytes(bytesToHex(oprfOutput))),
});

function memo<Result>(make: (...input: string[]) => Result): (...input: string[]) => Result {
  const known = new Map<string, Result>();
  return (...input) => {
    const key = JSON.stringify(input);
    if (!known.has(key)) known.set(key, make(...input));
    return known.get(key)!;
  };
}

const record = memo(() => {
  const password = utf8ToBytes(PASSWORD);
  const { blind, request } = referenceStartRegistration(password);
  const response = answerRegistration(server, IDENTIFIER, request);
  return referenceFinishRegistration(
    configFor("unused"),
    password,
    blind,
    response,
    fixed("envelope"),
  ).record;
});

const serverRandom = {
  maskingNonce: fixed("masking"),
  nonce: fixed("server-nonce"),
  seed: fixed("server-seed"),
};
const answerProof = memo((ke1Hex: string, purpose = "sign-in") =>
  answerSignIn(
    configFor(purpose),
    server,
    IDENTIFIER,
    record(),
    hexToBytes(ke1Hex),
    serverRandom,
  ),
);
const answerNewRecord = memo((requestHex: string) =>
  answerRegistration(server, IDENTIFIER, hexToBytes(requestHex)),
);

const decode = (text: string) => new Uint8Array(Buffer.from(text, "base64"));
const put = (message: Bytes, at: number, value: Bytes) => {
  const changed = message.slice();
  changed.set(value, at);
  return changed;
};
const flip = (message: Bytes, at: number) =>
  put(message, at, Uint8Array.of((message.at(at) ?? 0) ^ 1));
const badPoints = vectors.points.refused
  .map(({ id, pointHex }) => ({ id, point: hexToBytes(pointHex) }))
  .filter(({ point }) => point.length === 33);
const otherLengths = (message: Bytes) => [
  new Uint8Array(0),
  message.slice(0, -1),
  concatBytes(message, Uint8Array.of(0)),
];

const refusedAs = (code: string) => expect.objectContaining({ code });

/** A proof up to the answer of the server; `finish` runs it with changes to that answer. */
async function begin(client: Client, password = PASSWORD) {
  const pending = await client.startProof({ ...SERVER, purpose: "sign-in", password });
  const { ke2, sessionKey, expectedKe3 } = answerProof(bytesToHex(decode(pending.ke1)));
  return {
    ke2,
    sessionKey,
    expectedKe3,
    finish: (change: { ke2?: unknown; ksfProfile?: number } = {}) =>
      pending.finish({ ke2: fromByteArray(ke2), ksfProfile: PROFILE, ...change }),
  };
}

async function beginChange(client: Client) {
  const purpose = "change-password";
  const pending = await client.startProof({
    ...SERVER,
    purpose,
    password: PASSWORD,
    newPassword: acceptedPassword(NEW_PASSWORD),
  });
  const request = decode(pending.registrationRequest!);
  const { ke2, sessionKey } = answerProof(bytesToHex(decode(pending.ke1)), purpose);
  const response = answerNewRecord(bytesToHex(request));
  const macOf = (answer: Bytes) =>
    authenticateNewRecordAnswer(sessionKey, { profile: PROFILE, request, response: answer });
  return {
    response,
    mac: macOf(response),
    macOf,
    finish: (change: { registrationResponse?: unknown; registrationMac?: unknown } = {}) =>
      pending.finish({
        ke2: fromByteArray(ke2),
        ksfProfile: PROFILE,
        registrationResponse: fromByteArray(response),
        registrationMac: fromByteArray(macOf(response)),
        ...change,
      }),
  };
}

async function beginRecord(client: Client) {
  const pending = await client.startNewRecord(acceptedPassword(PASSWORD));
  const response = answerNewRecord(bytesToHex(decode(pending.registrationRequest)));
  return {
    response,
    finish: (change: { registrationResponse?: unknown; ksfProfile?: number } = {}) =>
      pending.finish({
        registrationResponse: fromByteArray(response),
        ksfProfile: PROFILE,
        ...change,
      }),
  };
}

/** Straight at the protocol, stopped in the stretching until `finish` is called. */
function runProtocol(client: Client, password: string) {
  const stretched: Bytes[] = [];
  const config = configFor("sign-in");
  const step = client.startSignIn(utf8ToBytes(password));
  const { ke2 } = answerProof(bytesToHex(step.ke1));
  mockSecrets.length = 0;
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  const result = client.finishSignIn(
    {
      ...config,
      stretch: async (oprfOutput) => {
        await opened;
        const output = config.stretch(oprfOutput);
        stretched.push(mockRecord(oprfOutput), mockRecord(output));
        return output;
      },
    },
    step,
    ke2,
  );
  const finish = () => {
    open();
    return result;
  };
  return { step, stretched, finish };
}

const isZero = (bytes: Bytes) => bytes.every((byte) => byte === 0);

const CHECKS: Record<string, (client: Client) => Promise<void>> = {
  "an honest exchange works": async (client) => {
    const { finish, sessionKey, expectedKe3 } = await begin(client);
    const action = { target: "device", body: utf8ToBytes("{}") };
    const header = (await finish()).buildHeader({ ticket: "dGlja2V0", ...action });
    const confirm = confirmAction(sessionKey, { purpose: "sign-in", ...action });
    expect(header).toBe(`dGlja2V0.${fromByteArray(expectedKe3)}.${fromByteArray(confirm)}`);
    const proof = await (await beginChange(client)).finish();
    expect(decode(proof.registrationRecord!)).toHaveLength(129);
  },

  "every message has exactly its length": async (client) => {
    for (const index of [0, 1, 2]) {
      const proof = await begin(client);
      await expect(
        proof.finish({ ke2: fromByteArray(otherLengths(proof.ke2)[index]!) }),
      ).rejects.toEqual(refusedAs("invalid-answer"));
      const newRecord = await beginRecord(client);
      const registrationResponse = fromByteArray(otherLengths(newRecord.response)[index]!);
      await expect(newRecord.finish({ registrationResponse })).rejects.toEqual(
        refusedAs("invalid-answer"),
      );
      const change = await beginChange(client);
      const registrationMac = fromByteArray(otherLengths(change.mac)[index]!);
      await expect(change.finish({ registrationMac })).rejects.toEqual(
        refusedAs("invalid-answer"),
      );
    }
    expect(scrypt).not.toHaveBeenCalled();
  },

  "a message has one text only": async (client) => {
    const { ke2 } = await begin(client);
    const text = fromByteArray(ke2);
    expect(text.endsWith("==")).toBe(true);
    const lastDigit = text.at(-3)!;
    const nextDigit = String.fromCharCode(lastDigit.charCodeAt(0) + 1);
    for (const other of [
      text.replace("==", ""),
      `${text.slice(0, -3)}${nextDigit}==`,
      text.replace(/[+/]/, (digit) => (digit === "+" ? "-" : "_")),
      `${text}\n`,
      `${text.slice(0, 4)}\n${text.slice(4)}`,
      [...ke2],
      { length: text.length },
      null,
      undefined,
    ]) {
      const { finish } = await begin(client);
      await expect(finish({ ke2: other })).rejects.toEqual(refusedAs("invalid-answer"));
    }
    expect(scrypt).not.toHaveBeenCalled();
  },

  "context and identities fit their length field": async (client) => {
    const step = () => client.startSignIn(utf8ToBytes(PASSWORD));
    const first = step();
    const { ke2 } = answerProof(bytesToHex(first.ke1));
    const base = configFor("sign-in");
    const config = { ...base, stretch: async (output: Bytes) => base.stretch(output) };
    const tooLong = new Uint8Array(0x10000);
    for (const change of [
      { context: tooLong },
      { clientIdentity: tooLong },
      { serverIdentity: tooLong },
    ]) {
      const finished = client.finishSignIn({ ...config, ...change }, step(), ke2);
      // An identity is under the envelope's tag, so it is refused before that.
      await expect(finished).rejects.toEqual(refusedAs("invalid-input"));
    }
  },

  "a password fits the OPRF input": async (client) => {
    const share = client.createKeyShare();
    expect(() => client.startSignIn(new Uint8Array(0xffff), share)).toThrow(
      refusedAs("invalid-input"),
    );
    expect(isZero(share.privateKey)).toBe(true);
    expect(() => client.startRegistration(new Uint8Array(0xffff))).toThrow(
      refusedAs("invalid-input"),
    );
    expect(client.startRegistration(new Uint8Array(0xfffe)).request).toHaveLength(33);
  },

  "an unknown profile is refused before any work, at sign-in": async (client) => {
    for (const ksfProfile of [0, 2, "1" as unknown as number]) {
      const { ke2, finish } = await begin(client);
      const badAnswer = fromByteArray(put(ke2, 0, badPoints[0]!.point));
      await expect(finish({ ksfProfile, ke2: badAnswer })).rejects.toEqual(
        refusedAs("unsupported-profile"),
      );
    }
  },

  "an unknown profile is refused before any work, for a new record": async (client) => {
    for (const ksfProfile of [0, 2, "1" as unknown as number]) {
      const { finish } = await beginRecord(client);
      await expect(finish({ ksfProfile, registrationResponse: "" })).rejects.toEqual(
        refusedAs("unsupported-profile"),
      );
    }
  },

  "a known profile below the floor is refused": async (client) => {
    const profile = { N: 2, r: 1, p: 1, length: 32, saltLength: 16 };
    const known = new Map([[1, profile], [2, profile]]);
    expect(client.selectStretchProfile(2, known, 2)).toBe(profile);
    expect(() => client.selectStretchProfile(1, known, 2)).toThrow(
      refusedAs("unsupported-profile"),
    );
  },

  "the evaluated element is a point, at sign-in": async (client) => {
    for (const { point } of badPoints) {
      const { ke2, finish } = await begin(client);
      await expect(finish({ ke2: fromByteArray(put(ke2, 0, point)) })).rejects.toEqual(
        refusedAs("invalid-answer"),
      );
    }
    expect(scrypt).not.toHaveBeenCalled();
  },

  "the key share of the server is a point, before the stretching": async (client) => {
    for (const { point } of badPoints) {
      const { ke2, finish } = await begin(client);
      const changed = fromByteArray(put(ke2, SERVER_SHARE_AT, point));
      await expect(finish({ ke2: changed })).rejects.toEqual(refusedAs("invalid-answer"));
    }
    expect(scrypt).not.toHaveBeenCalled();
  },

  "the evaluated element is a point, for a new record": async (client) => {
    for (const { point } of badPoints) {
      const { response, finish } = await beginRecord(client);
      const registrationResponse = fromByteArray(put(response, 0, point));
      await expect(finish({ registrationResponse })).rejects.toEqual(refusedAs("invalid-answer"));
    }
    expect(scrypt).not.toHaveBeenCalled();
  },

  "the server key of a new record is a point": async (client) => {
    for (const { point } of badPoints) {
      const { response, finish } = await beginRecord(client);
      const registrationResponse = fromByteArray(put(response, SERVER_KEY_AT, point));
      await expect(finish({ registrationResponse })).rejects.toEqual(refusedAs("invalid-answer"));
    }
    expect(scrypt).not.toHaveBeenCalled();
  },

  "a wrong envelope tag ends the sign-in": async (client) => {
    const wrongPassword = await begin(client, "seven quiet lantern");
    await expect(wrongPassword.finish()).rejects.toEqual(refusedAs("name-or-password-wrong"));
    // The right password, answered under the key of another name.
    const step = client.startSignIn(utf8ToBytes(PASSWORD));
    const config = configFor("sign-in");
    const otherName = answerSignIn(
      config,
      server,
      utf8ToBytes("ovumcy/v2/opaque-name/berta"),
      record(),
      step.ke1,
      serverRandom,
    );
    await expect(
      client.finishSignIn(
        { ...config, stretch: async (output) => config.stretch(output) },
        step,
        otherName.ke2,
      ),
    ).rejects.toEqual(refusedAs("name-or-password-wrong"));
    // The right password and a record that is not the person's own.
    for (const at of [33 + 32, 33 + 32 + 33, SERVER_SHARE_AT - 33]) {
      const { ke2, finish } = await begin(client);
      await expect(finish({ ke2: fromByteArray(flip(ke2, at)) })).rejects.toEqual(
        refusedAs("name-or-password-wrong"),
      );
    }
  },

  "no key exchange before the envelope tag is right": async (client) => {
    const { finish, stretched } = runProtocol(client, "seven quiet lantern");
    mockExchanges.count = 0;
    await expect(finish()).rejects.toEqual(refusedAs("name-or-password-wrong"));
    expect(stretched).toHaveLength(2);
    expect(mockExchanges.count).toBe(0);
  },

  "nothing is left after a sign-in, right or wrong": async (client) => {
    const unmask = jest.spyOn(Uint8Array.prototype, "map");
    try {
      for (const password of ["seven quiet lantern", PASSWORD]) {
        randomBytes.mockClear();
        unmask.mockClear();
        const { step, stretched, finish } = runProtocol(client, password);
        const results: Bytes[] = await finish().then(Object.values, () => []);
        expect(results).toHaveLength(password === PASSWORD ? 2 : 0);
        expect(stretched).toHaveLength(2);
        // Without the first value, which is the nonce and public.
        const random = randomBytes.mock.results.slice(1).map(({ value }) => value as Bytes);
        expect(random.map(({ length }) => length)).toEqual([32, 48]);
        const unmasked = unmask.mock.results.map(({ value }) => value as Bytes);
        expect(unmasked.map(({ length }) => length)).toEqual([97]);
        const joined = mockSecrets.filter(mockIsJoined);
        expect(joined).toHaveLength(password === PASSWORD ? 2 : 1);
        const secrets = [
          ...random,
          ...unmasked,
          ...mockSecrets,
          step.password,
          step.blind,
          step.privateKey,
        ];
        expect(secrets.filter((secret) => !results.includes(secret) && !isZero(secret))).toEqual(
          [],
        );
      }
    } finally {
      unmask.mockRestore();
    }
  },

  "nothing is left after a new record": async (client) => {
    const { stretch } = configFor("unused");
    const step = client.startRegistration(utf8ToBytes(PASSWORD));
    const response = answerNewRecord(bytesToHex(step.request));
    mockSecrets.length = 0;
    await client.finishRegistration(
      { stretch: async (oprfOutput) => mockRecord(stretch(mockRecord(oprfOutput))) },
      step,
      response,
    );
    expect(mockSecrets.filter(mockIsJoined)).toHaveLength(1);
    const secrets = [...mockSecrets, step.password, step.blind];
    expect(secrets.filter((secret) => !isZero(secret))).toEqual([]);
  },

  "no session key is left after a proof": async (client) => {
    const action = { target: "", body: new Uint8Array(0) };
    const ends: ((proof: signIn.Proof) => unknown)[] = [
      (proof) => proof.buildHeader({ ticket: "dGlja2V0", ...action }),
      (proof) => expect(() => proof.buildHeader({ ticket: "", ...action })).toThrow(),
      (proof) => proof.discard(),
    ];
    for (const end of ends) {
      const { finish, sessionKey } = await begin(client);
      mockSecrets.length = 0;
      const proof = await finish();
      const left = () =>
        mockSecrets.filter((secret) => bytesToHex(secret) === bytesToHex(sessionKey)).length;
      expect(left()).toBe(1);
      end(proof);
      expect(left()).toBe(0);
    }
  },

  "a proof that is given up while it runs is not made": async (client) => {
    for (const purpose of ["sign-in", "change-password"] as const) {
      const pending = await client.startProof({
        ...SERVER,
        purpose,
        password: PASSWORD,
        ...(purpose === "sign-in" ? {} : { newPassword: acceptedPassword(NEW_PASSWORD) }),
      });
      const { ke2, sessionKey } = answerProof(bytesToHex(decode(pending.ke1)), purpose);
      const request = decode(pending.registrationRequest ?? "");
      const response = purpose === "sign-in" ? request : answerNewRecord(bytesToHex(request));
      const mac = authenticateNewRecordAnswer(sessionKey, { profile: PROFILE, request, response });
      // In the last stretching, after which nothing else would notice.
      const last = scrypt.mock.calls.length + (purpose === "sign-in" ? 1 : 2);
      scrypt.mockImplementation(async (input: Bytes) => {
        const output = stretchFast(input);
        await Promise.resolve();
        if (scrypt.mock.calls.length === last) pending.discard();
        return output;
      });
      mockSecrets.length = 0;
      const finished = pending.finish({
        ke2: fromByteArray(ke2),
        ksfProfile: PROFILE,
        registrationResponse: fromByteArray(response),
        registrationMac: fromByteArray(mac),
      });
      await expect(finished).rejects.toEqual(refusedAs("already-used"));
      const left = mockSecrets.filter((secret) => bytesToHex(secret) === bytesToHex(sessionKey));
      expect(left).toEqual([]);
    }
  },

  "the server key under a right envelope is a point": async (client) => {
    const config = configFor("sign-in");
    const password = utf8ToBytes(PASSWORD);
    const { blind, request } = referenceStartRegistration(password);
    const evaluated = answerRegistration(server, IDENTIFIER, request).slice(0, 33);
    const randomized = randomizePassword(config, password, blind, evaluated);
    for (const { point } of badPoints) {
      const envelope = envelopeKeys(config, randomized, fixed("envelope"), point);
      const hostileRecord = concatBytes(
        envelope.keys.publicKey,
        deriveMaskingKey(randomized),
        fixed("envelope"),
        envelope.tag,
      );
      const step = client.startSignIn(password);
      const { ke2 } = answerSignIn(
        config,
        { ...server, publicKey: point },
        IDENTIFIER,
        hostileRecord,
        step.ke1,
        serverRandom,
      );
      const finished = client.finishSignIn(
        { ...config, stretch: async (output) => config.stretch(output) },
        step,
        ke2,
      );
      await expect(finished).rejects.toEqual(refusedAs("invalid-answer"));
    }
  },

  "no shared secret is the identity": async (client) => {
    for (const identityAt of [0, 1, 2]) {
      const { finish } = runProtocol(client, PASSWORD);
      Object.assign(mockExchanges, { count: 0, identityAt });
      await expect(finish()).rejects.toEqual(refusedAs("invalid-answer"));
      expect(mockExchanges.count).toBe(identityAt + 1);
    }
  },

  "the server proves itself": async (client) => {
    for (const change of [
      (ke2: Bytes) => flip(ke2, ke2.length - 1),
      (ke2: Bytes) => flip(ke2, ke2.length - 32),
      // The nonce of the server is only under this MAC.
      (ke2: Bytes) => flip(ke2, SERVER_SHARE_AT - 1),
    ]) {
      const { ke2, finish } = await begin(client);
      await expect(finish({ ke2: fromByteArray(change(ke2)) })).rejects.toEqual(
        refusedAs("server-not-proven"),
      );
    }
    // A genuine answer that was made for another purpose.
    const { finish } = await begin(client);
    const pending = await client.startProof({
      ...SERVER,
      purpose: "delete-account",
      password: PASSWORD,
    });
    const other = answerProof(bytesToHex(decode(pending.ke1)), "delete-account").ke2;
    await expect(finish({ ke2: fromByteArray(other) })).rejects.toEqual(
      refusedAs("server-not-proven"),
    );
  },

  "the answer for a new password is authenticated before the record is made": async (client) => {
    const flipped = await beginChange(client);
    const registrationMac = fromByteArray(flip(flipped.mac, 0));
    await expect(flipped.finish({ registrationMac })).rejects.toEqual(
      refusedAs("server-not-proven"),
    );
    // An element of someone else, valid in itself.
    const replaced = await beginChange(client);
    const registrationResponse = fromByteArray(put(replaced.response, 0, keyPair.publicKey));
    await expect(replaced.finish({ registrationResponse })).rejects.toEqual(
      refusedAs("server-not-proven"),
    );
    const missing = await beginChange(client);
    await expect(missing.finish({ registrationMac: undefined })).rejects.toEqual(
      refusedAs("invalid-answer"),
    );
    // One stretching each for the two sign-ins, none for a new record.
    expect(scrypt).toHaveBeenCalledTimes(2);
  },

  "every step works once": async (client) => {
    const { finish } = await begin(client);
    await finish();
    await expect(finish()).rejects.toEqual(refusedAs("already-used"));
    const newRecord = await beginRecord(client);
    await newRecord.finish();
    await expect(newRecord.finish()).rejects.toEqual(refusedAs("already-used"));
    const share = client.createKeyShare();
    client.startSignIn(utf8ToBytes(PASSWORD), share);
    expect(() => client.startSignIn(utf8ToBytes(PASSWORD), share)).toThrow(
      refusedAs("already-used"),
    );
  },

  "a proof makes one header": async (client) => {
    const { finish } = await begin(client);
    const proof = await finish();
    const action = { ticket: "dGlja2V0", target: "", body: new Uint8Array(0) };
    proof.buildHeader(action);
    expect(() => proof.buildHeader(action)).toThrow(refusedAs("already-used"));
  },

  "a ticket cannot change the header": async (client) => {
    for (const ticket of ["", "a.b", "a b", "a\r\nX: y", "ä", undefined, 5]) {
      const { finish } = await begin(client);
      const proof = await finish();
      expect(() =>
        proof.buildHeader({ ticket, target: "", body: new Uint8Array(0) }),
      ).toThrow(refusedAs("invalid-answer"));
    }
  },
};

type Removed = Readonly<{
  /** The row of the table, or "own" for a rule that is not in it. */
  row: string;
  noticedBy: string;
  file: File;
  edits: readonly Edit[];
}>;

const REMOVED: Record<string, Removed> = {
  "exact length": {
    row: "every message",
    noticedBy: "every message has exactly its length",
    file: "opaque-protocol",
    edits: [
      ["if (message.length !== sizes.reduce((sum, size) => sum + size, 0)) {", "if (false) {"],
    ],
  },
  "one base64 text": {
    row: "every message",
    noticedBy: "a message has one text only",
    file: "opaque-sign-in",
    edits: [["if (!bytes || fromByteArray(bytes) !== text)", "if (!bytes)"]],
  },
  "length field of context and identities": {
    row: "context, identities, name, password",
    noticedBy: "context and identities fit their length field",
    file: "opaque-protocol",
    edits: [['if (value.length > LONGEST_FIELD) throw new OpaqueError("invalid-input");', ""]],
  },
  "length of the OPRF input": {
    row: "context, identities, name, password",
    noticedBy: "a password fits the OPRF input",
    file: "opaque-protocol",
    edits: [['if (password.length >= LONGEST_FIELD) throw new OpaqueError("invalid-input");', ""]],
  },
  "profile at sign-in": {
    row: "profile",
    noticedBy: "an unknown profile is refused before any work, at sign-in",
    file: "opaque-sign-in",
    edits: [
      [
        "selectStretchProfile(ksfProfile);\n        const ke2 =",
        "const ke2 =",
      ],
    ],
  },
  "profile for a new record": {
    row: "profile",
    noticedBy: "an unknown profile is refused before any work, for a new record",
    file: "opaque-sign-in",
    edits: [["selectStretchProfile(ksfProfile);\n        return", "return"]],
  },
  "floor of the profile": {
    row: "profile",
    noticedBy: "a known profile below the floor is refused",
    file: "opaque-key-stretching",
    edits: [[" || profile < floor", ""]],
  },
  "evaluated element at sign-in": {
    row: "evaluated element",
    noticedBy: "the evaluated element is a point, at sign-in",
    file: "opaque-protocol",
    edits: [["checkPoint(evaluated);\n    checkPoint(serverShare);", "checkPoint(serverShare);"]],
  },
  "evaluated element for a new record": {
    row: "evaluated element",
    noticedBy: "the evaluated element is a point, for a new record",
    file: "opaque-protocol",
    edits: [
      ["checkPoint(evaluated);\n    checkPoint(serverPublicKey);", "checkPoint(serverPublicKey);"],
    ],
  },
  "server key at registration": {
    row: "server key at registration",
    noticedBy: "the server key of a new record is a point",
    file: "opaque-protocol",
    edits: [["checkPoint(evaluated);\n    checkPoint(serverPublicKey);", "checkPoint(evaluated);"]],
  },
  "server key share": {
    row: "server key share in KE2",
    noticedBy: "the key share of the server is a point, before the stretching",
    file: "opaque-protocol",
    edits: [["checkPoint(evaluated);\n    checkPoint(serverShare);", "checkPoint(evaluated);"]],
  },
  "envelope tag": {
    row: "envelope",
    noticedBy: "a wrong envelope tag ends the sign-in",
    file: "opaque-protocol",
    edits: [
      [
        'if (!equalBytes(envelopeTag, envelope.tag)) throw new OpaqueError("name-or-password-wrong");',
        "",
      ],
    ],
  },
  "envelope tag before the key exchange": {
    row: "envelope",
    noticedBy: "no key exchange before the envelope tag is right",
    file: "opaque-protocol",
    edits: [
      [
        'if (!equalBytes(envelopeTag, envelope.tag)) throw new OpaqueError("name-or-password-wrong");',
        "diffieHellman(step.privateKey, serverShare);\n" +
          'if (!equalBytes(envelopeTag, envelope.tag)) throw new OpaqueError("name-or-password-wrong");',
      ],
    ],
  },
  "deletion of intermediate values": {
    row: "envelope",
    noticedBy: "nothing is left after a sign-in, right or wrong",
    file: "opaque-protocol",
    edits: [["for (const secret of held) secret.fill(0);", ""]],
  },
  "server key in KE2": {
    row: "server key in KE2",
    noticedBy: "the server key under a right envelope is a point",
    file: "opaque-protocol",
    edits: [["checkPoint(serverPublicKey);\n\n", "\n"]],
  },
  "identity as a shared secret": {
    row: "the three shared secrets",
    noticedBy: "no shared secret is the identity",
    file: "opaque-protocol",
    edits: [['if (shared.is0()) throw new OpaqueError("invalid-answer");', ""]],
  },
  "server MAC": {
    row: "server MAC",
    noticedBy: "the server proves itself",
    file: "opaque-protocol",
    edits: [
      ['if (!equalBytes(serverMac, expectedMac)) throw new OpaqueError("server-not-proven");', ""],
    ],
  },
  "registration_mac": {
    row: "registration_mac",
    noticedBy: "the answer for a new password is authenticated before the record is made",
    file: "opaque-sign-in",
    edits: [
      ['if (!equalBytes(change.mac, expectedMac)) throw new OpaqueError("server-not-proven");', ""],
    ],
  },
  "registration_mac before the record": {
    row: "registration_mac",
    noticedBy: "the answer for a new password is authenticated before the record is made",
    file: "opaque-sign-in",
    edits: [
      ['if (!equalBytes(change.mac, expectedMac)) throw new OpaqueError("server-not-proven");', ""],
      [
        "record = await makeRecord(change.step, ksfProfile, change.response);",
        "record = await makeRecord(change.step, ksfProfile, change.response);\n" +
          'if (!equalBytes(change.mac, expectedMac)) throw new OpaqueError("server-not-proven");',
      ],
    ],
  },
  "deletion after a new record": {
    row: "own",
    noticedBy: "nothing is left after a new record",
    file: "opaque-protocol",
    edits: [
      [
        "secrets), nonce, tag);\n  } finally {\n    secrets.wipe();",
        "secrets), nonce, tag);\n  } finally {",
      ],
    ],
  },
  "deletion of the session key": {
    row: "own",
    noticedBy: "no session key is left after a proof",
    file: "opaque-sign-in",
    edits: [["used = true;\n    sessionKey.fill(0);", "used = true;"]],
  },
  "end of a proof that is given up": {
    row: "own",
    noticedBy: "a proof that is given up while it runs is not made",
    file: "opaque-sign-in",
    edits: [['if (discarded) throw new OpaqueError("already-used");', ""]],
  },
  "one use of a step": {
    row: "own",
    noticedBy: "every step works once",
    file: "opaque-protocol",
    edits: [['if (step.used) throw new OpaqueError("already-used");', ""]],
  },
  "one use of a proof": {
    row: "own",
    noticedBy: "a proof makes one header",
    file: "opaque-sign-in",
    edits: [['if (used) throw new OpaqueError("already-used");', ""]],
  },
  "form of the ticket": {
    row: "own",
    noticedBy: "a ticket cannot change the header",
    file: "opaque-sign-in",
    edits: [['if (typeof ticket !== "string" || !TICKET.test(ticket)) {', "if (false) {"]],
  },
};

function reset(): void {
  mockExchanges.identityAt = -1;
  randomBytes.mockReset().mockImplementation((length: number) => fixed("client", length));
  scrypt.mockReset().mockImplementation(async (input: Bytes) => stretchFast(input));
}
beforeEach(reset);

const HONEST = "an honest exchange works";

describe("checks of the client half on received values", () => {
  const client: Client = { ...protocol, ...signIn, selectStretchProfile };

  it.each(Object.keys(CHECKS))("%s", async (name) => {
    await CHECKS[name]!(client);
  });
});

describe("a test notices when a check is removed", () => {
  // Otherwise a removal could be noticed for the way it is loaded.
  it.each(Object.keys(CHECKS))("and only then: %s", async (name) => {
    await CHECKS[name]!(loadEdited("opaque-protocol", []));
  });

  it("notices every single value that is no longer overwritten", async () => {
    const places = [...sources["opaque-protocol"].matchAll(/(?:secrets\.)?keep\((?!secret:)/g)];
    expect(places.length).toBeGreaterThan(20);
    const unnoticed: string[] = [];
    for (const { 0: call, index } of places) {
      const source = sources["opaque-protocol"];
      const line = source.slice(0, index).split("\n").length;
      const client = loadEdited("opaque-protocol", [
        // Object() gives an object back as it is.
        [source, `${source.slice(0, index)}Object(${source.slice(index + call.length)}`],
      ]);
      reset();
      await CHECKS["nothing is left after a sign-in, right or wrong"]!(client).then(
        () => unnoticed.push(`line ${line}`),
        () => undefined,
      );
    }
    expect(unnoticed).toEqual([]);
  });

  it.each(Object.entries(REMOVED).map(([name, removed]) => ({ name, ...removed })))(
    "$name ($row)",
    async ({ noticedBy, file, edits }) => {
      const client = loadEdited(file, edits);
      // The change breaks the check alone, not the exchange.
      await CHECKS[HONEST]!(client);
      reset();
      await expect(CHECKS[noticedBy]!(client)).rejects.toThrow();
    },
  );

  it("covers every row of the specification's table for the app", () => {
    const specification = readFileSync(
      join(__dirname, "../../docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md"),
      "utf8",
    );
    const rows = [...specification.matchAll(/^\| (?:app|both) \| ([^|]+) \|/gm)].map(([, row]) =>
      row!.replace(/`/g, "").trim(),
    );
    const covered = new Set(Object.values(REMOVED).map(({ row }) => row));
    covered.delete("own");
    expect(rows).toHaveLength(11);
    expect([...covered].sort()).toEqual([...rows].sort());
  });

  it("every test of a check is needed by a removal", () => {
    const needed = new Set(Object.values(REMOVED).map(({ noticedBy }) => noticedBy));
    expect(Object.keys(CHECKS).filter((name) => !needed.has(name))).toEqual([HONEST]);
  });
});
