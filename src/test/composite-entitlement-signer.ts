import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { fromByteArray } from "base64-js";

import { compositeMessageRepresentative } from "../security/composite-mldsa65-ed25519";

// Test-side signer for the hybrid entitlement token, mirroring the managed
// signer's RFC 10073 construction (empty application ctx, deterministic
// ML-DSA so fixtures are stable).

export type CompositeTestKey = {
  ed25519Seed: Uint8Array;
  kid: string;
  mldsaSecretKey: Uint8Array;
  publicKey: Uint8Array;
  publicKeyBase64Url: string;
};

export function base64UrlEncode(bytes: Uint8Array): string {
  return fromByteArray(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

export function compositeTestKeyFromSeeds(
  mldsaSeed: Uint8Array,
  ed25519Seed: Uint8Array,
): CompositeTestKey {
  const mldsa = ml_dsa65.keygen(mldsaSeed);
  const publicKey = new Uint8Array(mldsa.publicKey.length + 32);
  publicKey.set(mldsa.publicKey, 0);
  publicKey.set(ed25519.getPublicKey(ed25519Seed), mldsa.publicKey.length);
  return {
    ed25519Seed,
    kid: bytesToHex(sha256(publicKey).subarray(0, 8)),
    mldsaSecretKey: mldsa.secretKey,
    publicKey,
    publicKeyBase64Url: base64UrlEncode(publicKey),
  };
}

export function compositeTestKeyFromLabel(label: string): CompositeTestKey {
  return compositeTestKeyFromSeeds(
    sha256(utf8(`${label}/mldsa65`)),
    sha256(utf8(`${label}/ed25519`)),
  );
}

export function signComposite(
  key: CompositeTestKey,
  message: Uint8Array,
): Uint8Array {
  const representative = compositeMessageRepresentative(message);
  const mldsaSig = ml_dsa65.sign(representative, key.mldsaSecretKey, {
    context: utf8("COMPSIG-MLDSA65-Ed25519-SHA512"),
    extraEntropy: false,
  });
  const edSig = ed25519.sign(representative, key.ed25519Seed);
  const signature = new Uint8Array(mldsaSig.length + edSig.length);
  signature.set(mldsaSig, 0);
  signature.set(edSig, mldsaSig.length);
  return signature;
}

export function mintHybridEntitlementToken(
  key: CompositeTestKey,
  options: {
    header?: Record<string, unknown>;
    payload?: Record<string, unknown>;
  } = {},
): string {
  const header = {
    alg: "MLDSA65-Ed25519",
    kid: key.kid,
    typ: "JWT",
    ...options.header,
  };
  const payload = {
    iss: "ovumcy-managed",
    aud: "ovumcy-app",
    sub: "acct-local-0001",
    iat: 1_700_000_000,
    exp: 1_700_086_400,
    entitlements: ["doctor_pdf", "advanced_insights"],
    ...options.payload,
  };
  const encodedHeader = base64UrlEncode(utf8(JSON.stringify(header)));
  const encodedPayload = base64UrlEncode(utf8(JSON.stringify(payload)));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  return `${signingInput}.${base64UrlEncode(signComposite(key, utf8(signingInput)))}`;
}
