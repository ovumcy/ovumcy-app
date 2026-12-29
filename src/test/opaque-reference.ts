import { p256, p256_oprf } from "@noble/curves/nist.js";
import { expand, extract } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { scrypt } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";

// Both halves of the sign-in of section 2.6 of the protocol specification
// (OPAQUE-3DH, RFC 9807, P256-SHA256), for tests only: it makes and checks
// docs/security/test-vectors/opaque-vectors.v1.json. Nothing in the app imports it.

type Bytes = Uint8Array;
export type Rng = typeof randomBytes;
type Stretch = (oprfOutput: Bytes) => Bytes;

export type OpaqueServerKind = "sync" | "account";

const { oprf } = p256_oprf;
const POINT_BYTES = 33;
const HASH_BYTES = 32;
const NONCE_BYTES = 32;
const SEED_BYTES = 32;
const MASKED_BYTES = POINT_BYTES + NONCE_BYTES + HASH_BYTES;
const EMPTY = new Uint8Array(0);

export class OpaqueReferenceError extends Error {}

export type OpaqueConfig = {
  context: Bytes;
  stretch: Stretch;
  clientIdentity?: Bytes | undefined;
  serverIdentity?: Bytes | undefined;
};
export type OpaqueServerKeys = { oprfSeed: Bytes; privateKey: Bytes; publicKey: Bytes };

function split<Sizes extends number[]>(
  message: Bytes,
  ...sizes: Sizes
): { [Index in keyof Sizes]: Bytes } {
  if (message.length !== sizes.reduce((sum, size) => sum + size, 0)) {
    throw new OpaqueReferenceError("message length");
  }
  let offset = 0;
  return sizes.map((size) => message.slice(offset, (offset += size))) as {
    [Index in keyof Sizes]: Bytes;
  };
}

export function checkPoint(encoded: Bytes): void {
  if (encoded.length !== POINT_BYTES) throw new OpaqueReferenceError("message length");
  let isIdentity = true;
  try {
    isIdentity = p256.Point.fromBytes(encoded).equals(p256.Point.ZERO);
  } catch {
    throw new OpaqueReferenceError("not a point");
  }
  if (isIdentity) throw new OpaqueReferenceError("not a point");
}

function equalBytes(left: Bytes, right: Bytes): boolean {
  if (left.length !== right.length) return false;
  return xor(left, right).reduce((difference, byte) => difference | byte, 0) === 0;
}

const xor = (left: Bytes, right: Bytes): Bytes =>
  left.map((byte, index) => byte ^ (right[index] ?? 0));

function prefixed(value: Bytes): Bytes {
  if (value.length > 0xffff) throw new OpaqueReferenceError("too long");
  return concatBytes(Uint8Array.of(value.length >> 8, value.length & 255), value);
}

function u32Prefixed(value: Bytes): Bytes {
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, value.length);
  return concatBytes(length, value);
}

export const deriveOpaqueKeyPair = (seed: Bytes) =>
  oprf.deriveKeyPair(seed, utf8ToBytes("OPAQUE-DeriveDiffieHellmanKeyPair"));

// Decode, refuse the identity, multiply, encode: the same steps as BlindEvaluate.
const diffieHellman = (privateKey: Bytes, publicKey: Bytes): Bytes =>
  oprf.blindEvaluate(privateKey, publicKey);

function expandLabel(secret: Bytes, label: string, context: Bytes): Bytes {
  const name = utf8ToBytes(`OPAQUE-${label}`);
  const info = concatBytes(
    Uint8Array.of(0, HASH_BYTES, name.length),
    name,
    Uint8Array.of(context.length),
    context,
  );
  return expand(sha256, secret, info, HASH_BYTES);
}

function deriveSessionKeys(sharedSecrets: Bytes, preamble: Bytes) {
  const pseudorandomKey = extract(sha256, sharedSecrets, EMPTY);
  const transcript = sha256(preamble);
  const handshake = expandLabel(pseudorandomKey, "HandshakeSecret", transcript);
  return {
    sessionKey: expandLabel(pseudorandomKey, "SessionKey", transcript),
    serverMacKey: expandLabel(handshake, "ServerMAC", EMPTY),
    clientMacKey: expandLabel(handshake, "ClientMAC", EMPTY),
  };
}

function buildPreamble(
  config: OpaqueConfig,
  clientIdentity: Bytes,
  ke1: Bytes,
  serverIdentity: Bytes,
  rest: Bytes,
): Bytes {
  return concatBytes(
    utf8ToBytes("OPAQUEv1-"),
    prefixed(config.context),
    prefixed(clientIdentity),
    ke1,
    prefixed(serverIdentity),
    rest,
  );
}

function randomizePassword(
  config: OpaqueConfig,
  password: Bytes,
  blind: Bytes,
  evaluated: Bytes,
): Bytes {
  const output = oprf.finalize(password, blind, evaluated);
  return extract(sha256, concatBytes(output, config.stretch(output)), EMPTY);
}

function envelopeKeys(
  config: OpaqueConfig,
  randomizedPassword: Bytes,
  nonce: Bytes,
  serverPublicKey: Bytes,
) {
  const derive = (label: string) =>
    expand(sha256, randomizedPassword, concatBytes(nonce, utf8ToBytes(label)), HASH_BYTES);
  const keys = deriveOpaqueKeyPair(derive("PrivateKey"));
  const serverIdentity = config.serverIdentity ?? serverPublicKey;
  const clientIdentity = config.clientIdentity ?? keys.publicKey;
  const tag = hmac(
    sha256,
    derive("AuthKey"),
    concatBytes(nonce, serverPublicKey, prefixed(serverIdentity), prefixed(clientIdentity)),
  );
  return { tag, exportKey: derive("ExportKey"), keys, serverIdentity, clientIdentity };
}

const deriveMaskingKey = (randomizedPassword: Bytes): Bytes =>
  expand(sha256, randomizedPassword, utf8ToBytes("MaskingKey"), HASH_BYTES);

const deriveResponsePad = (maskingKey: Bytes, maskingNonce: Bytes): Bytes =>
  expand(
    sha256,
    maskingKey,
    concatBytes(maskingNonce, utf8ToBytes("CredentialResponsePad")),
    MASKED_BYTES,
  );

// Client half.

export function startRegistration(password: Bytes, rng: Rng = randomBytes) {
  const { blind, blinded } = oprf.blind(password, rng);
  return { blind, request: blinded };
}

export function finishRegistration(
  config: OpaqueConfig,
  password: Bytes,
  blind: Bytes,
  response: Bytes,
  envelopeNonce: Bytes,
) {
  const [evaluated, serverPublicKey] = split(response, POINT_BYTES, POINT_BYTES);
  checkPoint(evaluated);
  checkPoint(serverPublicKey);
  const randomizedPassword = randomizePassword(config, password, blind, evaluated);
  const envelope = envelopeKeys(config, randomizedPassword, envelopeNonce, serverPublicKey);
  return {
    record: concatBytes(
      envelope.keys.publicKey,
      deriveMaskingKey(randomizedPassword),
      envelopeNonce,
      envelope.tag,
    ),
    exportKey: envelope.exportKey,
  };
}

export type OpaqueClientState = { password: Bytes; blind: Bytes; privateKey: Bytes; ke1: Bytes };

export function startSignIn(
  password: Bytes,
  random: { blind: Rng; nonce: Bytes; seed: Bytes },
): OpaqueClientState {
  const { blind, blinded } = oprf.blind(password, random.blind);
  const share = deriveOpaqueKeyPair(random.seed);
  return {
    password,
    blind,
    privateKey: share.secretKey,
    ke1: concatBytes(blinded, random.nonce, share.publicKey),
  };
}

export function finishSignIn(config: OpaqueConfig, state: OpaqueClientState, ke2: Bytes) {
  const [evaluated, maskingNonce, maskedResponse, , serverShare, serverMac] = split(
    ke2,
    POINT_BYTES,
    NONCE_BYTES,
    MASKED_BYTES,
    NONCE_BYTES,
    POINT_BYTES,
    HASH_BYTES,
  );
  checkPoint(evaluated);
  checkPoint(serverShare);
  const randomizedPassword = randomizePassword(config, state.password, state.blind, evaluated);
  const pad = deriveResponsePad(deriveMaskingKey(randomizedPassword), maskingNonce);
  const [serverPublicKey, envelopeNonce, envelopeTag] = split(
    xor(pad, maskedResponse),
    POINT_BYTES,
    NONCE_BYTES,
    HASH_BYTES,
  );
  const envelope = envelopeKeys(config, randomizedPassword, envelopeNonce, serverPublicKey);
  if (!equalBytes(envelopeTag, envelope.tag)) {
    throw new OpaqueReferenceError("EnvelopeRecoveryError");
  }
  checkPoint(serverPublicKey);
  const sharedSecrets = concatBytes(
    diffieHellman(state.privateKey, serverShare),
    diffieHellman(state.privateKey, serverPublicKey),
    diffieHellman(envelope.keys.secretKey, serverShare),
  );
  const preamble = buildPreamble(
    config,
    envelope.clientIdentity,
    state.ke1,
    envelope.serverIdentity,
    ke2.slice(0, ke2.length - HASH_BYTES),
  );
  const keys = deriveSessionKeys(sharedSecrets, preamble);
  const expectedMac = hmac(sha256, keys.serverMacKey, sha256(preamble));
  if (!equalBytes(serverMac, expectedMac)) {
    throw new OpaqueReferenceError("ServerAuthenticationError");
  }
  return {
    ke3: hmac(sha256, keys.clientMacKey, sha256(concatBytes(preamble, expectedMac))),
    sessionKey: keys.sessionKey,
    exportKey: envelope.exportKey,
    serverPublicKey,
  };
}

// Server half.

function deriveOprfKey(oprfSeed: Bytes, credentialIdentifier: Bytes): Bytes {
  const seed = expand(
    sha256,
    oprfSeed,
    concatBytes(credentialIdentifier, utf8ToBytes("OprfKey")),
    SEED_BYTES,
  );
  return oprf.deriveKeyPair(seed, utf8ToBytes("OPAQUE-DeriveKeyPair")).secretKey;
}

export function answerRegistration(
  keys: OpaqueServerKeys,
  credentialIdentifier: Bytes,
  request: Bytes,
): Bytes {
  checkPoint(request);
  const evaluated = oprf.blindEvaluate(deriveOprfKey(keys.oprfSeed, credentialIdentifier), request);
  return concatBytes(evaluated, keys.publicKey);
}

export function answerSignIn(
  config: OpaqueConfig,
  keys: OpaqueServerKeys,
  credentialIdentifier: Bytes,
  record: Bytes,
  ke1: Bytes,
  random: { maskingNonce: Bytes; nonce: Bytes; seed: Bytes },
) {
  const [blinded, , clientShare] = split(ke1, POINT_BYTES, NONCE_BYTES, POINT_BYTES);
  const [clientPublicKey, maskingKey, envelope] = split(
    record,
    POINT_BYTES,
    HASH_BYTES,
    NONCE_BYTES + HASH_BYTES,
  );
  for (const point of [blinded, clientShare, clientPublicKey]) checkPoint(point);
  const share = deriveOpaqueKeyPair(random.seed);
  const unsigned = concatBytes(
    oprf.blindEvaluate(deriveOprfKey(keys.oprfSeed, credentialIdentifier), blinded),
    random.maskingNonce,
    xor(
      deriveResponsePad(maskingKey, random.maskingNonce),
      concatBytes(keys.publicKey, envelope),
    ),
    random.nonce,
    share.publicKey,
  );
  const preamble = buildPreamble(
    config,
    config.clientIdentity ?? clientPublicKey,
    ke1,
    config.serverIdentity ?? keys.publicKey,
    unsigned,
  );
  const sharedSecrets = concatBytes(
    diffieHellman(share.secretKey, clientShare),
    diffieHellman(keys.privateKey, clientShare),
    diffieHellman(share.secretKey, clientPublicKey),
  );
  const session = deriveSessionKeys(sharedSecrets, preamble);
  const serverMac = hmac(sha256, session.serverMacKey, sha256(preamble));
  return {
    ke2: concatBytes(unsigned, serverMac),
    expectedKe3: hmac(sha256, session.clientMacKey, sha256(concatBytes(preamble, serverMac))),
    sessionKey: session.sessionKey,
  };
}

/** The record that answers for a name that does not exist (RFC 9807, section 6.3.2.2). */
export const buildUnknownNameRecord = (publicKey: Bytes, maskingKey: Bytes): Bytes =>
  concatBytes(publicKey, maskingKey, new Uint8Array(NONCE_BYTES + HASH_BYTES));

// What section 2.6 adds to the RFC.

/** Profile 1: scrypt over the lowercase hex of the OPRF output. */
export const stretchProfile1: Stretch = (oprfOutput) =>
  scrypt(utf8ToBytes(bytesToHex(oprfOutput)), new Uint8Array(16), {
    N: 2 ** 15,
    r: 8,
    p: 3,
    dkLen: 32,
  });

export const buildCredentialIdentifier = (normalizedName: string): string =>
  `ovumcy/v2/opaque-name/${normalizedName}`;

export const buildOpaqueContext = (
  server: OpaqueServerKind,
  profile: number,
  purpose: string,
): string => `ovumcy/v2/opaque-context/${server}/${profile}/${purpose}`;

export const buildTicketAad = (server: OpaqueServerKind, purpose: string): string =>
  `ovumcy/v2/opaque-ticket/${server}/${purpose}`;

export function confirmAction(
  sessionKey: Bytes,
  action: { purpose: string; target: string; body: Bytes },
): Bytes {
  return hmac(
    sha256,
    sessionKey,
    concatBytes(
      utf8ToBytes("ovumcy/v2/opaque-confirm"),
      u32Prefixed(utf8ToBytes(action.purpose)),
      u32Prefixed(utf8ToBytes(action.target)),
      sha256(action.body),
    ),
  );
}

export function authenticateNewRecordAnswer(
  sessionKey: Bytes,
  answer: { profile: number; request: Bytes; response: Bytes },
): Bytes {
  return hmac(
    sha256,
    sessionKey,
    concatBytes(
      utf8ToBytes("ovumcy/v2/opaque-new-record"),
      Uint8Array.of(answer.profile),
      answer.request,
      answer.response,
    ),
  );
}
