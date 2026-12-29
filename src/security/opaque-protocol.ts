import { p256, p256_oprf } from "@noble/curves/nist.js";
import { equalBytes } from "@noble/curves/utils.js";
import { expand, extract } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { getRandomBytes } from "expo-crypto";

import { OpaqueError } from "./opaque-error";

/**
 * The client half of OPAQUE-3DH (RFC 9807) with P256-SHA256, section 2.6.1 of
 * docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md. The labels and
 * messages of the products are in opaque-sign-in.ts. opaque-checks.test.ts takes
 * every check on a received value out once and expects a test to notice.
 *
 * JavaScript promises no constant time and cannot overwrite strings and big
 * integers. What is overwritten here are the byte arrays that this file holds, not
 * the copies that the curve library makes for itself.
 */

type Bytes = Uint8Array;

export type OpaqueConfig = Readonly<{
  context: Bytes;
  /** Makes the OPRF output expensive to guess. Its result is overwritten here. */
  stretch: (oprfOutput: Bytes) => Promise<Bytes>;
  /** Left out in the products: the public keys then stand in their place. */
  clientIdentity?: Bytes | undefined;
  serverIdentity?: Bytes | undefined;
}>;

const { oprf } = p256_oprf;
const { Point } = p256;
const POINT_BYTES = 33;
const HASH_BYTES = 32;
const NONCE_BYTES = 32;
const SEED_BYTES = 32;
/** 128 bits more than the group order, so that the remainder is not biased. */
const BLIND_RANDOM_BYTES = 48;
const MASKED_BYTES = POINT_BYTES + NONCE_BYTES + HASH_BYTES;
const LONGEST_FIELD = 0xffff;
const EMPTY = new Uint8Array(0);

// The default table of 6 bits costs about eight multiplications, more than a
// sign-in gets back from it. With 3 bits it costs about one.
Point.BASE.precompute(3);

function holdSecrets() {
  const held: Bytes[] = [];
  return {
    keep(secret: Bytes): Bytes {
      held.push(secret);
      return secret;
    },
    wipe(): void {
      for (const secret of held) secret.fill(0);
    },
  };
}
type Secrets = ReturnType<typeof holdSecrets>;

/** One step of an exchange: its secrets are used once and then overwritten. */
type Step = { secrets: Secrets; used: boolean };

function claim(step: Step): void {
  if (step.used) throw new OpaqueError("already-used");
  step.used = true;
}

/** Overwrites the secrets of a step that will not be finished. */
export function discardStep(step: Step): void {
  // A step in progress overwrites them itself when it ends.
  if (step.used) return;
  step.used = true;
  step.secrets.wipe();
}

/** The parts are views, so that overwriting a message overwrites them too. */
export function splitMessage<Sizes extends number[]>(
  message: Bytes,
  ...sizes: Sizes
): { [Index in keyof Sizes]: Bytes } {
  if (message.length !== sizes.reduce((sum, size) => sum + size, 0)) {
    throw new OpaqueError("invalid-answer");
  }
  let offset = 0;
  return sizes.map((size) => message.subarray(offset, (offset += size))) as {
    [Index in keyof Sizes]: Bytes;
  };
}

/** Compressed, a reduced coordinate, on the curve and not the identity. */
function checkPoint(encoded: Bytes): void {
  try {
    Point.fromBytes(encoded).assertValidity();
  } catch {
    throw new OpaqueError("invalid-answer");
  }
}

function lengthPrefixed(value: Bytes): Bytes {
  if (value.length > LONGEST_FIELD) throw new OpaqueError("invalid-input");
  return concatBytes(Uint8Array.of(value.length >> 8, value.length & 255), value);
}

function xor(left: Bytes, right: Bytes): Bytes {
  return left.map((byte, index) => byte ^ right[index]!);
}

function deriveKeyPair(seed: Bytes, { keep }: Secrets) {
  const { secretKey, publicKey } = oprf.deriveKeyPair(
    seed,
    utf8ToBytes("OPAQUE-DeriveDiffieHellmanKeyPair"),
  );
  return { privateKey: keep(secretKey), publicKey };
}

function diffieHellman(privateKey: Bytes, publicKey: Bytes): Bytes {
  const shared = Point.fromBytes(publicKey).multiply(Point.Fn.fromBytes(privateKey));
  if (shared.is0()) throw new OpaqueError("invalid-answer");
  return shared.toBytes();
}

function blindPassword(password: Bytes, { keep }: Secrets) {
  if (password.length >= LONGEST_FIELD) throw new OpaqueError("invalid-input");
  const { blind, blinded } = oprf.blind(password, () => keep(getRandomBytes(BLIND_RANDOM_BYTES)));
  return { password: keep(password.slice()), blind: keep(blind), blinded };
}

async function randomizePassword(
  stretch: OpaqueConfig["stretch"],
  { password, blind }: { password: Bytes; blind: Bytes },
  evaluated: Bytes,
  { keep }: Secrets,
): Promise<Bytes> {
  const oprfOutput = keep(oprf.finalize(password, blind, evaluated));
  const stretched = keep(await stretch(oprfOutput));
  return keep(extract(sha256, keep(concatBytes(oprfOutput, stretched)), EMPTY));
}

function deriveMaskingKey(randomizedPassword: Bytes, { keep }: Secrets): Bytes {
  return keep(expand(sha256, randomizedPassword, utf8ToBytes("MaskingKey"), HASH_BYTES));
}

// The export key of RFC 9807 is not used and therefore not derived.
function sealEnvelope(
  config: Omit<OpaqueConfig, "context">,
  randomizedPassword: Bytes,
  nonce: Bytes,
  serverPublicKey: Bytes,
  secrets: Secrets,
) {
  const derive = (label: string) =>
    secrets.keep(
      expand(sha256, randomizedPassword, concatBytes(nonce, utf8ToBytes(label)), HASH_BYTES),
    );
  const { privateKey, publicKey } = deriveKeyPair(derive("PrivateKey"), secrets);
  const serverIdentity = lengthPrefixed(config.serverIdentity ?? serverPublicKey);
  const clientIdentity = lengthPrefixed(config.clientIdentity ?? publicKey);
  const tag = secrets.keep(
    hmac(
      sha256,
      derive("AuthKey"),
      concatBytes(nonce, serverPublicKey, serverIdentity, clientIdentity),
    ),
  );
  return { tag, privateKey, publicKey, serverIdentity, clientIdentity };
}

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

export type RegistrationStep = Step &
  Readonly<{ request: Bytes; password: Bytes; blind: Bytes }>;

export function startRegistration(password: Bytes): RegistrationStep {
  const secrets = holdSecrets();
  const { blinded, ...input } = blindPassword(password, secrets);
  return { secrets, used: false, request: blinded, ...input };
}

/** Makes the record. For a password change the caller has checked `registration_mac` before. */
export async function finishRegistration(
  config: Omit<OpaqueConfig, "context">,
  step: RegistrationStep,
  response: Bytes,
): Promise<Bytes> {
  claim(step);
  const { secrets } = step;
  try {
    const [evaluated, serverPublicKey] = splitMessage(response, POINT_BYTES, POINT_BYTES);
    checkPoint(evaluated);
    checkPoint(serverPublicKey);
    const randomizedPassword = await randomizePassword(config.stretch, step, evaluated, secrets);
    const nonce = getRandomBytes(NONCE_BYTES);
    const { publicKey, tag } = sealEnvelope(
      config,
      randomizedPassword,
      nonce,
      serverPublicKey,
      secrets,
    );
    return concatBytes(publicKey, deriveMaskingKey(randomizedPassword, secrets), nonce, tag);
  } finally {
    secrets.wipe();
  }
}

/** The key of one key exchange. It does not depend on the password and is used once. */
export type KeyShare = Step & Readonly<{ nonce: Bytes; privateKey: Bytes; publicKey: Bytes }>;

export function createKeyShare(): KeyShare {
  const secrets = holdSecrets();
  const nonce = getRandomBytes(NONCE_BYTES);
  const seed = secrets.keep(getRandomBytes(SEED_BYTES));
  return { secrets, used: false, nonce, ...deriveKeyPair(seed, secrets) };
}

/** Builds the table of the base point, which every key pair needs. */
export function buildCurveTable(): void {
  Point.BASE.multiply(2n);
}

export type SignInStep = Step &
  Readonly<{ ke1: Bytes; password: Bytes; blind: Bytes; privateKey: Bytes }>;

export function startSignIn(password: Bytes, share: KeyShare = createKeyShare()): SignInStep {
  claim(share);
  const { secrets, nonce, privateKey, publicKey } = share;
  try {
    const { blinded, ...input } = blindPassword(password, secrets);
    const ke1 = concatBytes(blinded, nonce, publicKey);
    return { secrets, used: false, ke1, privateKey, ...input };
  } catch (error) {
    secrets.wipe();
    throw error;
  }
}

/** Nothing leaves this function before the server has proved itself. The caller overwrites `sessionKey`. */
export async function finishSignIn(
  config: OpaqueConfig,
  step: SignInStep,
  ke2: Bytes,
): Promise<{ ke3: Bytes; sessionKey: Bytes }> {
  claim(step);
  const { secrets } = step;
  const { keep } = secrets;
  try {
    const [evaluated, maskingNonce, maskedResponse, , serverShare, serverMac] = splitMessage(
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

    const randomizedPassword = await randomizePassword(config.stretch, step, evaluated, secrets);
    const pad = keep(
      expand(
        sha256,
        deriveMaskingKey(randomizedPassword, secrets),
        concatBytes(maskingNonce, utf8ToBytes("CredentialResponsePad")),
        MASKED_BYTES,
      ),
    );
    const [serverPublicKey, envelopeNonce, envelopeTag] = splitMessage(
      keep(xor(pad, maskedResponse)),
      POINT_BYTES,
      NONCE_BYTES,
      HASH_BYTES,
    );
    const envelope = sealEnvelope(
      config,
      randomizedPassword,
      envelopeNonce,
      serverPublicKey,
      secrets,
    );
    if (!equalBytes(envelopeTag, envelope.tag)) throw new OpaqueError("name-or-password-wrong");
    checkPoint(serverPublicKey);

    const sharedSecrets = keep(
      concatBytes(
        keep(diffieHellman(step.privateKey, serverShare)),
        keep(diffieHellman(step.privateKey, serverPublicKey)),
        keep(diffieHellman(envelope.privateKey, serverShare)),
      ),
    );
    const preamble = concatBytes(
      utf8ToBytes("OPAQUEv1-"),
      lengthPrefixed(config.context),
      envelope.clientIdentity,
      step.ke1,
      envelope.serverIdentity,
      ke2.subarray(0, ke2.length - HASH_BYTES),
    );
    const transcript = sha256(preamble);
    const pseudorandomKey = keep(extract(sha256, sharedSecrets, EMPTY));
    const handshake = keep(expandLabel(pseudorandomKey, "HandshakeSecret", transcript));
    const expectedMac = keep(
      hmac(sha256, keep(expandLabel(handshake, "ServerMAC", EMPTY)), transcript),
    );
    if (!equalBytes(serverMac, expectedMac)) throw new OpaqueError("server-not-proven");
    return {
      ke3: hmac(
        sha256,
        keep(expandLabel(handshake, "ClientMAC", EMPTY)),
        sha256(concatBytes(preamble, expectedMac)),
      ),
      sessionKey: expandLabel(pseudorandomKey, "SessionKey", transcript),
    };
  } finally {
    secrets.wipe();
  }
}
