import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { p256 } from "@noble/curves/nist.js";
import { bytesToNumberBE, numberToBytesBE } from "@noble/curves/utils.js";
import { scrypt } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";

import {
  answerRegistration,
  answerSignIn,
  authenticateNewRecordAnswer,
  buildCredentialIdentifier,
  buildOpaqueContext,
  buildTicketAad,
  buildUnknownNameRecord,
  checkPoint,
  confirmAction,
  deriveOpaqueKeyPair,
  finishRegistration,
  finishSignIn,
  type OpaqueConfig,
  type OpaqueServerKeys,
  type OpaqueServerKind,
  type Rng,
  startRegistration,
  startSignIn,
  stretchProfile1,
} from "../test/opaque-reference";

// Vectors of the sign-in of section 2.6 of the protocol specification
// (docs/security/test-vectors/README.md), read by the servers too.
// OVUMCY_WRITE_CRYPTO_VECTORS=1 rewrites the two generated files; a change that
// is not meant to break readers must leave them byte-identical.

const VECTORS_DIR = join(__dirname, "../../docs/security/test-vectors");
const GENERATED_BY =
  "src/security/opaque-vectors.test.ts in ovumcy/ovumcy-app with OVUMCY_WRITE_CRYPTO_VECTORS=1. Every input is a SHA-256 chain over a fixed label. Do not edit a copy by hand.";

type Bytes = Uint8Array;
const hex = bytesToHex;
const readJson = (name: string) => JSON.parse(readFileSync(join(VECTORS_DIR, name), "utf8"));

function fixed(label: string, byteLength = 32): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(byteLength);
  let block = sha256(utf8ToBytes(`ovumcy-opaque-vector-v1|${label}`));
  for (let offset = 0; offset < byteLength; offset += 32) {
    out.set(block.subarray(0, Math.min(32, byteLength - offset)), offset);
    block = sha256(block);
  }
  return out;
}

const BLIND_RANDOM_BYTES = 48;
const fixedBlind =
  (label: string): Rng =>
  (byteLength = BLIND_RANDOM_BYTES) =>
    fixed(label, byteLength);

// noble maps its random bytes to a blind as (value mod (order - 1)) + 1.
const publishedBlind =
  (blind: Bytes): Rng =>
  (byteLength = BLIND_RANDOM_BYTES) =>
    numberToBytesBE(bytesToNumberBE(blind) - 1n, byteLength);

function serverKeys(label: string): OpaqueServerKeys {
  const { secretKey, publicKey } = deriveOpaqueKeyPair(fixed(`${label}-key-seed`));
  return { oprfSeed: fixed(`${label}-oprf-seed`), privateKey: secretKey, publicKey };
}

const describeServer = (keys: OpaqueServerKeys) => ({
  oprfSeedHex: hex(keys.oprfSeed),
  serverPrivateHex: hex(keys.privateKey),
  serverPublicHex: hex(keys.publicKey),
});

const unusedStretch = (output: Bytes) => output;

// The exchanges of the products, with profile 1.

const PROFILE = 1;
const selfHosted = serverKeys("sync");
const hosted = serverKeys("account");

const SERVER_NAMES: Record<OpaqueServerKind, string> = {
  sync: "sync.example.org",
  account: "account.example.org",
};
/** What the app connects to, and the name that both sides compute with. */
const SERVER_NAME_CASES: [url: string, name: string][] = [
  ["https://Sync.Example.org:8443/ovumcy", "sync.example.org"],
  ["https://sync.example.org.", "sync.example.org"],
  ["https://b\u00fccher.example", "xn--bcher-kva.example"],
  ["http://localhost:8080", "localhost"],
  ["http://192.168.261", "192.168.1.5"],
  ["http://[2001:DB8:0:0::5]:8080", "[2001:db8::5]"],
  ["http://[::ffff:192.168.1.5]", "[::ffff:c0a8:105]"],
];

const contextOf = (server: OpaqueServerKind, purpose: string) =>
  buildOpaqueContext(server, PROFILE, purpose, SERVER_NAMES[server]);

function configFor(server: OpaqueServerKind, purpose: string): OpaqueConfig {
  return {
    context: utf8ToBytes(contextOf(server, purpose)),
    stretch: stretchProfile1,
  };
}

function registrationVector(
  id: string,
  server: OpaqueServerKind,
  name: string,
  typedPassword: string,
) {
  const keys = server === "sync" ? selfHosted : hosted;
  const password = utf8ToBytes(typedPassword.normalize("NFC"));
  const identifier = buildCredentialIdentifier(name);
  const start = startRegistration(password, fixedBlind(`${id}-blind`));
  const blind = start.blind.slice();
  const response = answerRegistration(keys, utf8ToBytes(identifier), start.request);
  const envelopeNonce = fixed(`${id}-envelope-nonce`);
  const { record } = finishRegistration(
    configFor(server, "unused"),
    password,
    start.blind,
    response,
    envelopeNonce,
  );
  return {
    id,
    server,
    ksfProfile: PROFILE,
    normalizedName: name,
    credentialIdentifierUtf8: identifier,
    typedPassphrase: typedPassword,
    passphraseBytesHex: hex(password),
    blindHex: hex(blind),
    requestHex: hex(start.request),
    responseHex: hex(response),
    envelopeNonceHex: hex(envelopeNonce),
    recordHex: hex(record),
    storedValue: `opaque1$1$${PROFILE}$${fromByteArray(record)}`,
  };
}

function signInVector(
  id: string,
  input: {
    server: OpaqueServerKind;
    purpose: string;
    name: string;
    typedPassword: string;
    record: Bytes;
    target?: string;
    bodyUtf8?: string;
  },
) {
  const { server, purpose, name, record } = input;
  const keys = server === "sync" ? selfHosted : hosted;
  const config = configFor(server, purpose);
  const password = utf8ToBytes(input.typedPassword.normalize("NFC"));
  const nonce = fixed(`${id}-client-nonce`);
  const seed = fixed(`${id}-client-seed`);
  const state = startSignIn(password, { blind: fixedBlind(`${id}-blind`), nonce, seed });
  const blind = state.blind.slice();
  const random = {
    maskingNonce: fixed(`${id}-masking-nonce`),
    nonce: fixed(`${id}-server-nonce`),
    seed: fixed(`${id}-server-seed`),
  };
  const identifier = buildCredentialIdentifier(name);
  const answer = answerSignIn(config, keys, utf8ToBytes(identifier), record, state.ke1, random);
  let finished: ReturnType<typeof finishSignIn> | undefined;
  try {
    finished = finishSignIn(config, state, answer.ke2);
  } catch (error) {
    if ((error as Error).message !== "EnvelopeRecoveryError") throw error;
  }
  const { bodyUtf8, target = "" } = input;
  return {
    id,
    server,
    purpose,
    ksfProfile: PROFILE,
    serverName: SERVER_NAMES[server],
    contextUtf8: contextOf(server, purpose),
    credentialIdentifierUtf8: identifier,
    typedPassphrase: input.typedPassword,
    passphraseBytesHex: hex(password),
    recordHex: hex(record),
    blindHex: hex(blind),
    clientNonceHex: hex(nonce),
    clientSeedHex: hex(seed),
    maskingNonceHex: hex(random.maskingNonce),
    serverNonceHex: hex(random.nonce),
    serverSeedHex: hex(random.seed),
    ke1Hex: hex(state.ke1),
    ke2Hex: hex(answer.ke2),
    expectedKe3Hex: hex(answer.expectedKe3),
    sessionHex: hex(answer.sessionKey),
    result: finished ? "signed_in" : "name_or_password_wrong",
    ...(bodyUtf8 === undefined
      ? {}
      : {
          target,
          bodyUtf8,
          confirmHex: hex(
            confirmAction(answer.sessionKey, { purpose, target, body: utf8ToBytes(bodyUtf8) }),
          ),
        }),
  };
}

const PURPOSES: Record<OpaqueServerKind, string[]> = {
  sync: [
    "sign-in",
    "change-password",
    "recovery-code",
    "totp-enroll",
    "totp-disable",
    "delete-account",
    "cancel-reset",
    "remove-device",
    "state-write",
    "recovery-key",
    "rekey",
  ],
  account: [
    "sign-in",
    "change-password",
    "recovery-code",
    "totp-enroll",
    "totp-disable",
    "delete-account",
    "cancel-reset",
    "state-permission",
    "recovery-key",
  ],
};
const RECORD_PURPOSES: Record<OpaqueServerKind, string[]> = {
  sync: ["register", "reset"],
  account: ["register", "upgrade", "reset"],
};
const SERVER_KINDS: OpaqueServerKind[] = ["sync", "account"];

const encodePoint = (prefix: number, x: bigint) =>
  concatBytes(Uint8Array.of(prefix), numberToBytesBE(x, 32));

function isPoint(encoded: Bytes): boolean {
  try {
    p256.Point.fromBytes(encoded);
    return true;
  } catch {
    return false;
  }
}

function buildRefusedPoints() {
  let onCurve = 1n;
  while (!isPoint(encodePoint(2, onCurve))) onCurve++;
  let offCurve = 1n;
  while (isPoint(encodePoint(2, offCurve))) offCurve++;
  const valid = encodePoint(2, onCurve);
  const points: [string, Bytes][] = [
    ["empty", new Uint8Array(0)],
    ["identity-one-byte", new Uint8Array(1)],
    ["identity-padded", new Uint8Array(33)],
    ["no-point-with-this-coordinate", encodePoint(2, offCurve)],
    ["coordinate-not-reduced", encodePoint(2, p256.Point.Fp.ORDER + onCurve)],
    ["unknown-prefix", encodePoint(5, onCurve)],
    ["one-byte-short", valid.slice(0, 32)],
    ["one-byte-long", concatBytes(valid, Uint8Array.of(0))],
    ["uncompressed", p256.Point.fromBytes(valid).toBytes(false)],
  ];
  return {
    acceptedHex: hex(valid),
    refused: points.map(([id, point]) => ({ id, pointHex: hex(point) })),
  };
}

function buildVectors() {
  const annaPassword = "Drei Ka\u0308fer im Fluss";
  const hostedPassword = "seven quiet lanterns";
  const newPassword = "eight quiet lanterns";
  const hostedName = "a3f90c1277be4d01";
  const anna = registrationVector("register-self-hosted", "sync", "anna@example.org", annaPassword);
  const account = registrationVector("register-hosted", "account", hostedName, hostedPassword);
  const changed = registrationVector("new-record", "account", hostedName, newPassword);
  const change = signInVector("change-password", {
    server: "account",
    purpose: "change-password",
    name: hostedName,
    typedPassword: hostedPassword,
    record: hexToBytes(account.recordHex),
    bodyUtf8: JSON.stringify({ record: fromByteArray(hexToBytes(changed.recordHex)) }),
  });
  const unknownPublic = deriveOpaqueKeyPair(fixed("unknown-name-key-seed")).publicKey;
  const unknownRecord = buildUnknownNameRecord(unknownPublic, fixed("unknown-name-masking"));

  return {
    format: "ovumcy-opaque-vectors",
    version: 1,
    synthetic: true,
    madeBy: GENERATED_BY,
    suite: {
      oprf: "P256-SHA256",
      kdf: "HKDF-SHA-256",
      mac: "HMAC-SHA-256",
      hash: "SHA-256",
      group: "P-256",
      ksfProfiles: {
        "1": { function: "scrypt", N: 32768, r: 8, p: 3, length: 32, saltHex: "00".repeat(16) },
      },
    },
    sizes: {
      registrationRequest: 33,
      registrationResponse: 66,
      record: 129,
      ke1: 98,
      ke2: 259,
      ke3: 32,
      confirm: 32,
      registrationMac: 32,
    },
    servers: { sync: describeServer(selfHosted), account: describeServer(hosted) },
    stretch: ["61".repeat(32), hex(fixed("stretch"))].map((input) => ({
      oprfOutputHex: input,
      scryptInputUtf8: input,
      outputHex: hex(stretchProfile1(hexToBytes(input))),
    })),
    registrations: [anna, account, changed],
    signIns: [
      signInVector("sign-in", {
        server: "sync",
        purpose: "sign-in",
        name: "anna@example.org",
        typedPassword: annaPassword,
        record: hexToBytes(anna.recordHex),
        bodyUtf8: JSON.stringify({ login: "anna@example.org" }),
      }),
      signInVector("remove-device", {
        server: "sync",
        purpose: "remove-device",
        name: "anna@example.org",
        typedPassword: annaPassword,
        record: hexToBytes(anna.recordHex),
        target: "0f1e2d3c4b5a69788796a5b4c3d2e1f0",
        bodyUtf8: "",
      }),
      change,
      signInVector("wrong-password", {
        server: "sync",
        purpose: "sign-in",
        name: "anna@example.org",
        typedPassword: "Drei Käfer im Flusse",
        record: hexToBytes(anna.recordHex),
      }),
      signInVector("unknown-name", {
        server: "sync",
        purpose: "sign-in",
        name: "nobody@example.org",
        typedPassword: annaPassword,
        record: unknownRecord,
      }),
    ],
    newRecordAnswers: [
      {
        id: "change-password",
        signIn: "change-password",
        registration: "new-record",
        ksfProfile: PROFILE,
        registrationMacHex: hex(
          authenticateNewRecordAnswer(hexToBytes(change.sessionHex), {
            profile: PROFILE,
            request: hexToBytes(changed.requestHex),
            response: hexToBytes(changed.responseHex),
          }),
        ),
      },
    ],
    contexts: SERVER_KINDS.flatMap((server) =>
      PURPOSES[server].map((purpose) => ({
        server,
        purpose,
        serverName: SERVER_NAMES[server],
        contextUtf8: contextOf(server, purpose),
        ticketAadUtf8: buildTicketAad(server, purpose),
      })),
    ),
    serverNames: SERVER_NAME_CASES.map(([url, name]) => ({ url, name })),
    recordTickets: SERVER_KINDS.flatMap((server) =>
      RECORD_PURPOSES[server].map((purpose) => ({
        server,
        purpose,
        ticketAadUtf8: buildTicketAad(server, purpose),
      })),
    ),
    points: buildRefusedPoints(),
  };
}

// 300 cases with inputs of every length the RFC allows and the products do not use.
// A third implementation has recomputed them (README).

const CASE_COLUMNS = [
  "kind",
  "stretch",
  "context",
  "clientIdentity",
  "serverIdentity",
  "oprfSeed",
  "serverPrivate",
  "serverPublic",
  "credentialIdentifier",
  "registeredInput",
  "signInInput",
  "envelopeNonce",
  "clientNonce",
  "clientSeed",
  "maskingNonce",
  "serverNonce",
  "serverSeed",
  "registrationBlind",
  "signInBlind",
  "request",
  "response",
  "upload",
  "record",
  "ke1",
  "ke2",
  "expectedKe3",
  "session",
  "export",
] as const;
type OpaqueCase = Record<(typeof CASE_COLUMNS)[number], string>;

const rawScrypt = (output: Bytes) =>
  scrypt(output, new Uint8Array(16), { N: 2 ** 12, r: 8, p: 3, dkLen: 32 });

function buildCase(index: number): string[] {
  const value = (name: string, byteLength = 32) => fixed(`case-${index}-${name}`, byteLength);
  const sized = (name: string, min: number, max: number) =>
    value(name, min + ((value(`${name}-length`, 1)[0] ?? 0) % (max - min + 1)));
  const kind = index < 205 ? "signed_in" : index < 250 ? "wrong_password" : "unknown_name";
  const usesScrypt = index >= 200 && index < 205;
  const config: OpaqueConfig = {
    context: sized("context", 0, 80),
    stretch: usesScrypt ? rawScrypt : unusedStretch,
    clientIdentity: index % 2 ? sized("client-identity", 1, 40) : undefined,
    serverIdentity: index % 3 ? undefined : sized("server-identity", 1, 40),
  };
  const keys = serverKeys(`case-${index}`);
  const identifier = sized("credential-identifier", 1, 60);
  const registered = sized("registered-input", 1, 100);
  const typed = kind === "wrong_password" ? sized("sign-in-input", 1, 100) : registered;
  const registration = startRegistration(
    registered,
    fixedBlind(`case-${index}-registration-blind`),
  );
  const registrationBlind = registration.blind.slice();
  const response = answerRegistration(keys, identifier, registration.request);
  const upload = finishRegistration(
    config,
    registered,
    registration.blind,
    response,
    value("envelope-nonce"),
  ).record;
  const record =
    kind === "unknown_name"
      ? buildUnknownNameRecord(
          deriveOpaqueKeyPair(value("unknown-seed")).publicKey,
          value("unknown-masking"),
        )
      : upload;
  const state = startSignIn(typed, {
    blind: fixedBlind(`case-${index}-sign-in-blind`),
    nonce: value("client-nonce"),
    seed: value("client-seed"),
  });
  const signInBlind = state.blind.slice();
  const answer = answerSignIn(config, keys, identifier, record, state.ke1, {
    maskingNonce: value("masking-nonce"),
    nonce: value("server-nonce"),
    seed: value("server-seed"),
  });
  const exported =
    kind === "signed_in" ? finishSignIn(config, state, answer.ke2).exportKey : undefined;
  const row: OpaqueCase = {
    kind,
    stretch: usesScrypt ? "scrypt_4096_8_3_raw" : "none",
    context: hex(config.context),
    clientIdentity: config.clientIdentity ? hex(config.clientIdentity) : "",
    serverIdentity: config.serverIdentity ? hex(config.serverIdentity) : "",
    oprfSeed: hex(keys.oprfSeed),
    serverPrivate: hex(keys.privateKey),
    serverPublic: hex(keys.publicKey),
    credentialIdentifier: hex(identifier),
    registeredInput: hex(registered),
    signInInput: hex(typed),
    envelopeNonce: hex(value("envelope-nonce")),
    clientNonce: hex(value("client-nonce")),
    clientSeed: hex(value("client-seed")),
    maskingNonce: hex(value("masking-nonce")),
    serverNonce: hex(value("server-nonce")),
    serverSeed: hex(value("server-seed")),
    registrationBlind: hex(registrationBlind),
    signInBlind: hex(signInBlind),
    request: hex(registration.request),
    response: hex(response),
    upload: hex(upload),
    record: hex(record),
    ke1: hex(state.ke1),
    ke2: hex(answer.ke2),
    expectedKe3: hex(answer.expectedKe3),
    session: hex(answer.sessionKey),
    export: exported ? hex(exported) : "",
  };
  return CASE_COLUMNS.map((column) => row[column]);
}

const CASE_COUNT = 300;
const CASES_HEAD = {
  format: "ovumcy-opaque-cases",
  version: 1,
  synthetic: true,
  madeBy: GENERATED_BY,
  columns: CASE_COLUMNS,
};

function writeCases(rows: string[][]): string {
  const head = JSON.stringify(CASES_HEAD, null, 2).slice(0, -2);
  return `${head},\n  "cases": [\n${rows.map((row) => `    ${JSON.stringify(row)}`).join(",\n")}\n  ]\n}\n`;
}

const isWriting = process.env.OVUMCY_WRITE_CRYPTO_VECTORS === "1";
if (isWriting) {
  writeFileSync(
    join(VECTORS_DIR, "opaque-vectors.v1.json"),
    `${JSON.stringify(buildVectors(), null, 2)}\n`,
  );
  const rows = Array.from({ length: CASE_COUNT }, (_, index) => buildCase(index));
  writeFileSync(join(VECTORS_DIR, "opaque-cases.v1.json"), writeCases(rows));
}

type PublishedVector = Record<string, string>;
type ScryptVector = Record<"id" | "passphrase" | "salt" | "output", string> &
  Record<"N" | "r" | "p", number>;
const published: {
  rfc9807: PublishedVector[];
  rfc9807UnknownName: PublishedVector[];
  rfc7914: ScryptVector[];
} = readJson("opaque-published.json");

const readerOf = (vector: PublishedVector) => (name: string) => {
  const value = vector[name];
  if (value === undefined) throw new Error(`the vector has no ${name}`);
  return hexToBytes(value);
};

function byId<Item extends { id: string }>(items: Item[], id: string): Item {
  const found = items.find((item) => item.id === id);
  if (!found) throw new Error(`no vector ${id}`);
  return found;
}

describe("published vectors for the sign-in", () => {
  it.each(published.rfc9807.map((v) => ({ id: v.id, v })))(
    "RFC 9807 $id",
    ({ v }) => {
      const read = readerOf(v);
      const config: OpaqueConfig = {
        context: read("Context"),
        stretch: unusedStretch,
        clientIdentity: v.client_identity ? read("client_identity") : undefined,
        serverIdentity: v.server_identity ? read("server_identity") : undefined,
      };
      const keys = {
        oprfSeed: read("oprf_seed"),
        privateKey: read("server_private_key"),
        publicKey: read("server_public_key"),
      };
      const identifier = read("credential_identifier");
      const start = startRegistration(read("password"), publishedBlind(read("blind_registration")));
      expect(hex(start.request)).toBe(v.registration_request);
      const response = answerRegistration(keys, identifier, start.request);
      expect(hex(response)).toBe(v.registration_response);
      const { record, exportKey } = finishRegistration(
        config,
        read("password"),
        start.blind,
        response,
        read("envelope_nonce"),
      );
      expect(hex(record)).toBe(v.registration_upload);
      expect(hex(record.slice(0, 33))).toBe(v.client_public_key);
      expect(hex(exportKey)).toBe(v.export_key);

      const state = startSignIn(read("password"), {
        blind: publishedBlind(read("blind_login")),
        nonce: read("client_nonce"),
        seed: read("client_keyshare_seed"),
      });
      expect(hex(state.ke1)).toBe(v.KE1);
      const answer = answerSignIn(config, keys, identifier, record, state.ke1, {
        maskingNonce: read("masking_nonce"),
        nonce: read("server_nonce"),
        seed: read("server_keyshare_seed"),
      });
      expect(hex(answer.ke2)).toBe(v.KE2);
      const finished = finishSignIn(config, state, answer.ke2);
      expect(hex(finished.ke3)).toBe(v.KE3);
      expect(hex(answer.expectedKe3)).toBe(v.KE3);
      expect(hex(finished.sessionKey)).toBe(v.session_key);
      expect(hex(answer.sessionKey)).toBe(v.session_key);
      expect(hex(finished.exportKey)).toBe(v.export_key);
    },
  );

  it.each(published.rfc9807UnknownName.map((v) => ({ id: v.id, v })))(
    "RFC 9807 $id, a name that does not exist",
    ({ v }) => {
      const read = readerOf(v);
      const answer = answerSignIn(
        {
          context: read("Context"),
          stretch: unusedStretch,
          clientIdentity: read("client_identity"),
          serverIdentity: read("server_identity"),
        },
        {
          oprfSeed: read("oprf_seed"),
          privateKey: read("server_private_key"),
          publicKey: read("server_public_key"),
        },
        read("credential_identifier"),
        buildUnknownNameRecord(read("client_public_key"), read("masking_key")),
        read("KE1"),
        {
          maskingNonce: read("masking_nonce"),
          nonce: read("server_nonce"),
          seed: read("server_keyshare_seed"),
        },
      );
      expect(hex(answer.ke2)).toBe(v.KE2);
    },
  );

  it.each(published.rfc7914)("RFC 7914 $id", ({ passphrase, salt, N, r, p, output }) => {
    expect(hex(scrypt(utf8ToBytes(passphrase), utf8ToBytes(salt), { N, r, p, dkLen: 64 }))).toBe(
      output,
    );
  });
});

describe("our own vectors for the sign-in", () => {
  const vectors: ReturnType<typeof buildVectors> = readJson("opaque-vectors.v1.json");
  const signIn = byId(vectors.signIns, "sign-in");
  const change = byId(vectors.signIns, "change-password");

  it("the file is what the reference code produces", () => {
    expect(vectors).toEqual(buildVectors());
  });

  it("the results are the intended ones", () => {
    expect(vectors.signIns.map(({ id, result }) => [id, result])).toEqual([
      ["sign-in", "signed_in"],
      ["remove-device", "signed_in"],
      ["change-password", "signed_in"],
      ["wrong-password", "name_or_password_wrong"],
      ["unknown-name", "name_or_password_wrong"],
    ]);
  });

  it("a password typed with composed and with decomposed accents is one password", () => {
    const { typedPassphrase, passphraseBytesHex } = byId(
      vectors.registrations,
      "register-self-hosted",
    );
    expect(hex(utf8ToBytes(typedPassphrase))).not.toBe(passphraseBytesHex);
    expect(hex(utf8ToBytes(typedPassphrase.normalize("NFC")))).toBe(passphraseBytesHex);
  });

  it("no two purposes share a context or a ticket label", () => {
    const labels = [
      ...vectors.contexts.flatMap((entry) => [entry.contextUtf8, entry.ticketAadUtf8]),
      ...vectors.recordTickets.map((entry) => entry.ticketAadUtf8),
    ];
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("the confirmation changes with purpose, target and body", () => {
    const session = hexToBytes(signIn.sessionHex);
    const confirm = (purpose: string, target: string, body: string) =>
      hex(confirmAction(session, { purpose, target, body: utf8ToBytes(body) }));
    expect(confirm("sign-in", "", signIn.bodyUtf8!)).toBe(signIn.confirmHex);
    const all = [
      confirm("sign-in", "", ""),
      confirm("sign-in", "a", ""),
      confirm("sign-ina", "", ""),
      confirm("sign-in", "", "a"),
      signIn.confirmHex,
    ];
    expect(new Set(all).size).toBe(all.length);
  });

  it("the answer for a new record is bound to profile, request and response", () => {
    const { registrationMacHex } = byId(vectors.newRecordAnswers, "change-password");
    const { requestHex, responseHex } = byId(vectors.registrations, "new-record");
    const other = byId(vectors.registrations, "register-hosted");
    const answer = {
      profile: 1,
      request: hexToBytes(requestHex),
      response: hexToBytes(responseHex),
    };
    const mac = (changes: Partial<typeof answer>) =>
      hex(authenticateNewRecordAnswer(hexToBytes(change.sessionHex), { ...answer, ...changes }));
    expect(mac({})).toBe(registrationMacHex);
    expect(mac({ profile: 2 })).not.toBe(registrationMacHex);
    expect(mac({ request: answer.response.slice(0, 33) })).not.toBe(registrationMacHex);
    expect(mac({ response: hexToBytes(other.responseHex) })).not.toBe(registrationMacHex);
  });

  it("every listed point is refused, and the valid one is not", () => {
    expect(() => checkPoint(hexToBytes(vectors.points.acceptedHex))).not.toThrow();
    for (const { pointHex } of vectors.points.refused) {
      expect(() => checkPoint(hexToBytes(pointHex))).toThrow();
    }
  });

  it("a message of another length and a context that is too long are refused", () => {
    const password = utf8ToBytes("lengths");
    const identifier = utf8ToBytes("lengths");
    const config = (contextBytes: number): OpaqueConfig => ({
      context: new Uint8Array(contextBytes),
      stretch: unusedStretch,
    });
    const { blind, request } = startRegistration(password);
    const response = answerRegistration(selfHosted, identifier, request);
    for (const changed of [response.slice(1), concatBytes(response, Uint8Array.of(0))]) {
      expect(() =>
        finishRegistration(config(0), password, blind, changed, fixed("lengths-envelope")),
      ).toThrow("message length");
    }
    const { record } = finishRegistration(
      config(0),
      password,
      blind,
      response,
      fixed("lengths-envelope"),
    );
    const { ke1 } = startSignIn(password, {
      blind: fixedBlind("lengths-blind"),
      nonce: fixed("lengths-client-nonce"),
      seed: fixed("lengths-client-seed"),
    });
    const answer = (contextBytes: number) =>
      answerSignIn(config(contextBytes), selfHosted, identifier, record, ke1, {
        maskingNonce: fixed("lengths-masking"),
        nonce: fixed("lengths-server-nonce"),
        seed: fixed("lengths-server-seed"),
      });
    expect(() => answer(0xffff)).not.toThrow();
    expect(() => answer(0x10000)).toThrow("too long");
  });

  it("a changed answer never signs in", () => {
    const config: OpaqueConfig = {
      context: utf8ToBytes(signIn.contextUtf8),
      stretch: unusedStretch,
    };
    const password = utf8ToBytes("changed answers");
    const identifier = utf8ToBytes("changed");
    const registration = startRegistration(password, fixedBlind("changed-registration"));
    const { record } = finishRegistration(
      config,
      password,
      registration.blind,
      answerRegistration(selfHosted, identifier, registration.request),
      fixed("changed-envelope"),
    );
    const state = startSignIn(password, {
      blind: fixedBlind("changed-sign-in"),
      nonce: fixed("changed-client-nonce"),
      seed: fixed("changed-client-seed"),
    });
    const { ke2 } = answerSignIn(config, selfHosted, identifier, record, state.ke1, {
      maskingNonce: fixed("changed-masking"),
      nonce: fixed("changed-server-nonce"),
      seed: fixed("changed-server-seed"),
    });
    expect(() => finishSignIn(config, state, ke2)).not.toThrow();
    for (const at of [0, 40, 80, 110, 150, 170, 200, 258]) {
      const changed = ke2.slice();
      changed[at] = (changed[at] ?? 0) ^ 1;
      expect(() => finishSignIn(config, state, changed)).toThrow();
    }
    for (const other of [
      contextOf("sync", "delete-account"),
      buildOpaqueContext("sync", PROFILE, "sign-in", "other.example.org"),
    ]) {
      expect(() =>
        finishSignIn({ ...config, context: utf8ToBytes(other) }, state, ke2),
      ).toThrow("ServerAuthenticationError");
    }
  });
});

describe("300 cases", () => {
  const file = readJson("opaque-cases.v1.json");
  const rows: string[][] = file.cases;

  it("has the columns and the mix of cases that readers expect", () => {
    expect(file.columns).toEqual([...CASE_COLUMNS]);
    const counts: Record<string, number> = {};
    for (const [kind = ""] of rows) counts[kind] = (counts[kind] ?? 0) + 1;
    expect(counts).toEqual({ signed_in: 205, wrong_password: 45, unknown_name: 50 });
  });

  // Every tenth: one case takes a few tenths of a second, and a rewrite makes all of them.
  it.each(Array.from({ length: 6 }, (_, group) => group * 50))(
    "five cases from %i on are what the reference code produces",
    (first) => {
      for (let index = first; index < first + 50; index += 10) {
        expect(rows[index]).toEqual(buildCase(index));
      }
    },
  );

  it("a wrong password and an unknown name are refused in the same way", () => {
    for (const index of [205, 249, 250, 299]) {
      const row = Object.fromEntries(
        CASE_COLUMNS.map((column, at) => [column, rows[index]?.[at]]),
      ) as OpaqueCase;
      const read = readerOf(row);
      const state = startSignIn(read("signInInput"), {
        blind: publishedBlind(read("signInBlind")),
        nonce: read("clientNonce"),
        seed: read("clientSeed"),
      });
      expect(hex(state.ke1)).toBe(row.ke1);
      const config: OpaqueConfig = {
        context: read("context"),
        stretch: unusedStretch,
        clientIdentity: row.clientIdentity ? read("clientIdentity") : undefined,
        serverIdentity: row.serverIdentity ? read("serverIdentity") : undefined,
      };
      expect(() => finishSignIn(config, state, read("ke2"))).toThrow("EnvelopeRecoveryError");
    }
  });
});
