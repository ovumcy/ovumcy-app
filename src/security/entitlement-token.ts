import { toByteArray } from "base64-js";

import {
  COMPOSITE_PUBLIC_KEY_BYTES,
  COMPOSITE_SIGNATURE_BYTES,
  verifyCompositeMldsa65Ed25519,
} from "./composite-mldsa65-ed25519";

/**
 * Signed entitlement token verifier (consumer side).
 *
 * Implements the app half of the signed-entitlement contract with the managed
 * cloud service, which issues a compact JWT signed with the hybrid composite
 * ML-DSA-65 + Ed25519 (RFC 10073 id-MLDSA65-Ed25519-SHA512, empty application
 * ctx); this module verifies the signature against an embedded public-key map
 * (keyed by `kid`) and validates the minimal claim set, returning the unlocked
 * `entitlements` on success.
 *
 * Honest non-DRM scope: verification raises the bar to "patch out the verifier
 * or reimplement the managed signer". A forked client can still bypass it. This
 * is not, and does not claim to be, DRM-grade protection — see the memo and the
 * Accepted-Residual note in SECURITY.md.
 *
 * Security properties enforced here (fail-closed in every branch):
 * - The composite signature is verified over the EXACT received ASCII
 *   signing-input (`<b64url-header>.<b64url-payload>`), not a re-serialization
 *   of the decoded JSON, so a tamper of any byte in the header/payload fails.
 *   BOTH the ML-DSA-65 and the Ed25519 component must verify.
 * - Only `alg == "MLDSA65-Ed25519"` is accepted; any other algorithm (incl.
 *   `none` and the classical `EdDSA`, so a stripped Ed25519-only token cannot
 *   pass) is rejected before any signature work.
 * - `kid` MUST be present in the supplied public-key map; an unknown/rotated
 *   `kid` is rejected (locked), never trusted.
 * - `iss`/`aud` must match the managed contract and `exp` (unix seconds) must be
 *   strictly in the future relative to the injected `now`.
 * - All parsing/decoding is wrapped: malformed, truncated, or garbage input
 *   returns `{ valid: false }` and never throws.
 */

export const ENTITLEMENT_TOKEN_ISSUER = "ovumcy-managed";
export const ENTITLEMENT_TOKEN_AUDIENCE = "ovumcy-app";

/**
 * EMBEDDED_ENTITLEMENT_PUBLIC_KEYS is a DOCUMENTED PLACEHOLDER.
 *
 * The operator MUST replace this with the real production composite public
 * key(s), keyed by `kid`: unpadded base64url of mldsa65_pk (1952 B) ||
 * ed25519_pk (32 B), and kid = hex of the first 8 bytes of SHA-256 over those
 * 1984 bytes (`print-entitlement-kid` in ovumcy-managed prints both). Per the memo,
 * keep TWO active keys during a rotation (current + next): ship the app with
 * key N and N+1, let managed start signing with N+1, then retire N in a later
 * release — never a flag day.
 *
 * The value below is the GOLDEN-VECTOR TEST key. It is intentionally NOT a
 * production key; leaving it here only means a real production token (signed by
 * the as-yet-unprovisioned managed signer) will not verify until this map is
 * populated, which is the correct fail-closed default for rollout phase 1 (the
 * premium gate falls back to the billing-snapshot boolean when no token
 * verifies). Tests inject their own key via `opts.publicKeysByKid` and must NOT
 * depend on this constant.
 *
 * Optionally, an operator may supply the map at build time via the
 * `EXPO_PUBLIC_ENTITLEMENT_PUBKEYS` env var (JSON object of kid -> base64url);
 * `resolveEmbeddedEntitlementPublicKeys()` reads it and falls back to this
 * constant when unset or malformed. A release guard pinned to that resolution
 * (`scripts/verify-entitlement-pubkeys.mjs`) fails production EAS builds and
 * web deploys that would leave this placeholder active.
 */
export const EMBEDDED_ENTITLEMENT_PUBLIC_KEYS: Readonly<Record<string, string>> =
  Object.freeze({
    // PLACEHOLDER (golden-vector test key) — replace with the production kid -> base64url.
    "f07b2e84850badd1":
      "9H93HjAmISoG2YFtTSvXRsFFkmqTrs40Rci6RPK8xYs1VsCLSBfXoORk0T8cohfcJ6Mp1bE2fubiGRGz9RIDWNx-cbt873XPcpcSSTCAEccBYwiIVHeCd3MAx95a54XKe7HEDzkK-CH5OA7lsuzB2gxcLcfFMkMYVPAQboGwN9n1pbLSqxa6VEKgl_kdleRYVW4k_ORiMJkoZhgnRwPN8GdrcIHq7oTv_2gfun4gvsEhu-X6J6NASF4POCGQXPmUS5-4c3ghbAn5sH5Vm-a7jq-UzmauuMDcu5fM2rxoO1EeOCIZnZ3898Kcr_kSnKGBNmD0yOFO-b-XXrr4eWzJBKEJQJUoC1WsGoaukTZsfi7f278s5DzsW-PmimSE6Sl4zg9v7UnIydHtdFeuxMwxsTt__b0erp4855bVFabiK3PTKPJ3kv8X10g23nMgjVxVxHwLC2eaI2126cpl2pukWJFb8iXb9Knv8Q7a-ee0h7Rtp9dNktUDKUIiMzGUu2_ynYSyxeaEcQ4hrcjBZxjCbMGo_DNzfRV0zdK1IEfsB5-vMCow4vuiUNHzaAyIFo1_FdHNlb3eYsv9TSWBC62SRKUMARMtLV7DS6OYuQYmiJHgHTvqEaB0YsQ73NE0m9YhC0q1zGYZC9iGPh6jNM3xceDCZnVNkeWKUF9-pUGO85BfbpDzEVH9-3jssR2O3SB8mL7smwswHIwSlTq-XrzHqLZJsjluiQvEV8c2W685K62HmUHo_5RylYBEHq2VQecpu1n6Bh8OT9KqngBrf8FyMVwR7b1kvIIKu45pquGElTodibjDM23Y0SN5gsXRCtLvsYfHFzIijtJB9UTWAkK8Rhk1-a2xPuPIOHNTRjTt8DUvNzcVSIqfiaxZzGNdj7WJj3SMS98mJVUWWdE_BIGsHpB6J6KP9NhOimCf2LdlIs0aRhMVToez-I-AFaFRbKxa22ACHo1mUXfNNzQrqyJOkr0TObGlIoltr-FP-McJH5ZzOWIK5q5MStFMeyTfgcXekxU14Bcq9EAcE1bWXhtKW1PzSnRtDBhyY9c4taXIcP0pWc4ipVL7iB6Q2aErR-JzXAQCJdnXn8MnARbqm1JFIinex8p7KRf--2cEXNGkbBH6ztXOBD_HLo4fcbgpOQeDMfdm_poKpEHQYcDXlitDYxdMKAHESS4Dzid7pABODe7MecBaUKUx3FLzBWj5EMFsCeUPnb13iQlxv-oQPOOiDSBy151OTY5QV2eT9eTXdXnTKjU4H3QFUjVZhcfHzQUid4toUDkqUv50MZXG7JTlvpQT2KzfQxSIWmw0zYQZ1gxFQ7wEhkQ5UUnXXdH8n7ENTcsN4Y-pLQ4mjiJfmVkc0tdBPc5DsIbsiWakwTCwP3gR9wNfEPaOC_eX5_QdKwXZfshlYDYPcxxr-ePlCVwJKMtDfFkNasdp88D7HoDuBcq0XvkQkXu46dfp4f-arszig0r0aPHP-pqEKBH1yhWvCpczl-R_JAbFc8W5y_veGULl8TNO5tuWdZ57nRczxHHaf00zgDyk9ri2tOi4EaHAr_N4SGs9KgAkQe8WH5xDq6R3MzzjoZJ4kINYQN4oE3Olno_Cu2PdQ3UNKdSaJ6o80IiuEaM-ukdAIecDEmB0XkcpldBunMKY37EgkPAwCSJcgUVuJGbi7J0WNLDI8a_Qg1NzkR2k4D132XlLOxLSPUzRtXcfLtgne4HLs0kmzKrQjFHNsGZrVbNkHs2UY6-5ifmcfTbJy42sJUcXWQxokyZsaOfuLBjVxGUcYPKrg73zx_fFrYH0Q7P1URNQV9GXf0H_JooqY4x3R4CfR4IqcZNTuoZoOAAvy-hCceA5LFUImHjgfO9mN4W4-BoVk6agAhO0wtk_lUm_FKR4JOCYT4yG0Jg7yjnYxYHI0zYYcuYGG0zZVmoUbgLKaYi_bHtL3gIGMmsXXZje8wiFk2FnEFLovMJPCXaTkGv-I8SmCxC8Sor31pAAXc8YgAkO-NyigpjNIh_-rKbZHP3YKqJYcg0puG3zY24ky7BnmqWttqIFIAJOIlhHmagCZpo7B94Ybf3_ys64a-9QG7JI4CTxbMNAe0hShaXfkyDYRlrlwtg-PFp3W1PDkDIpeV4MvxQf_BZUm7_eoYoDvEawSUlAr6lJnOpEkGnwZ2owSnK9hXIvpBe0DMzefJpNUZsVnDOpu3-HVJYdacwrEgZW_6ccoveAgWXoyMtMvUMBiU54_MnZd7Eqh6yXYwYkbnS4R6cm39TjzTJ-AZaUr2w4qAB06At33vh7AJj7e14qt8Jwq3GRpJBt4nBBLij0i3Tl3ojDn1sq-8PEiXQLfkW-1zU8GSd7vP75tUosBB2plzlSZSH-ve2u-1SInCpH3-5Sn-W_YU4WCJOm-JzAANFynBenE-_Gm1uAB0uRf8WBdawJ3fbo3fD9qSTt2kqE2CjDPKJChSeS7_gVl21nLV49rPpF0Bo4jTvBCSWAVu8XSYCbR82r-5AZy4wrPSuQGZ8gxa5jZ3l3PmQnMANEbmERZ3Wit8zAywPW6r5I-VIRin781pyK2w9pmPmEbbapSbtq8CnTHsKKyUHq-R1MKDiWyUHhz7ocv-vji9VhiXVd4Dkpcc-tkx7TGuyS5nqs2Db8NAyzDg",
  });

export type VerifyEntitlementTokenOptions = {
  /**
   * Map of `kid` -> composite public key (unpadded base64url of 1984 bytes). The verifier
   * looks up the token header's `kid` here; a `kid` absent from this map is
   * rejected. Dependency-injected so tests pass the golden pubkey and the app
   * passes its embedded/production map.
   */
  publicKeysByKid: Record<string, string>;
  /** Current time in unix seconds. Injected so verification is deterministic. */
  now: number;
  /**
   * When set, the token's `sub` must equal this value. Used by the app to bind
   * a token to the active managed session and reject a token minted for another
   * account (replay across accounts). Omitted in pure verification tests.
   */
  expectedSub?: string;
};

export type VerifyEntitlementTokenResult =
  | { valid: true; entitlements: string[]; sub: string }
  | { valid: false; reason: string };

let lastSignatureVerdict: { key: string; ok: boolean } | null = null;

type EntitlementTokenHeader = {
  alg: string;
  kid?: unknown;
  typ?: unknown;
};

type EntitlementTokenPayload = {
  iss?: unknown;
  aud?: unknown;
  sub?: unknown;
  exp?: unknown;
  entitlements?: unknown;
};

/**
 * Resolves the embedded public-key map, preferring the build-time
 * `EXPO_PUBLIC_ENTITLEMENT_PUBKEYS` env var (JSON kid -> base64url) when present and
 * well-formed, else the placeholder constant in a dev build and an empty map
 * otherwise: the placeholder's private seed is public test material, so a
 * release artifact built without the env var trusts no token at all.
 */
export function resolveEmbeddedEntitlementPublicKeys(
  isDevelopment: boolean = __DEV__,
): Record<string, string> {
  const raw = process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS;
  if (typeof raw === "string" && raw.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isStringRecord(parsed)) {
        return parsed;
      }
    } catch {
      // Fall through to the embedded constant on malformed JSON.
    }
  }
  return isDevelopment ? { ...EMBEDDED_ENTITLEMENT_PUBLIC_KEYS } : {};
}

/**
 * Verifies a signed entitlement token. Pure and dependency-injected: callers
 * supply the public-key map and current time. Returns the entitlement set and
 * `sub` on success; otherwise a `{ valid: false, reason }` with a short,
 * non-sensitive reason code. Never throws on malformed input.
 */
export function verifyEntitlementToken(
  token: string,
  opts: VerifyEntitlementTokenOptions,
): VerifyEntitlementTokenResult {
  if (typeof token !== "string" || token.length === 0) {
    return { valid: false, reason: "empty_token" };
  }

  // A compact JWS has exactly three dot-separated segments. Splitting and
  // checking the count also rejects extra '.' separators.
  const segments = token.split(".");
  if (segments.length !== 3) {
    return { valid: false, reason: "malformed_token" };
  }

  const [encodedHeader, encodedPayload, encodedSignature] = segments;
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    return { valid: false, reason: "malformed_token" };
  }

  const header = decodeJsonSegment<EntitlementTokenHeader>(encodedHeader);
  if (!header || typeof header.alg !== "string") {
    return { valid: false, reason: "malformed_header" };
  }

  // Accept ONLY the hybrid alg. Reject "none", "EdDSA" and every other alg
  // before touching the signature, so an attacker cannot downgrade it.
  if (header.alg !== "MLDSA65-Ed25519") {
    return { valid: false, reason: "unsupported_alg" };
  }

  if (typeof header.kid !== "string" || header.kid.length === 0) {
    return { valid: false, reason: "missing_kid" };
  }

  const encodedPublicKey = opts.publicKeysByKid[header.kid];
  if (typeof encodedPublicKey !== "string" || encodedPublicKey.length === 0) {
    // Unknown / rotated-out kid: locked, never trusted.
    return { valid: false, reason: "unknown_kid" };
  }

  let publicKey: Uint8Array;
  try {
    publicKey = base64UrlDecode(encodedPublicKey);
  } catch {
    return { valid: false, reason: "malformed_key" };
  }
  if (publicKey.length !== COMPOSITE_PUBLIC_KEY_BYTES) {
    return { valid: false, reason: "malformed_key" };
  }

  let signature: Uint8Array;
  try {
    signature = base64UrlDecode(encodedSignature);
  } catch {
    return { valid: false, reason: "malformed_signature" };
  }
  if (signature.length !== COMPOSITE_SIGNATURE_BYTES) {
    return { valid: false, reason: "malformed_signature" };
  }

  // Verify over the EXACT received signing-input bytes (the literal
  // "<header>.<payload>" substring), NOT a re-encode of the decoded JSON. This
  // is what makes a single-character payload tamper fail.
  const signingInput = utf8Bytes(`${encodedHeader}.${encodedPayload}`);

  // The pure-JS ML-DSA verify costs hundreds of ms without a JIT, and the
  // cached token is re-verified on every premium load. The verdict depends
  // only on these exact bytes, so the last one is reused; claims below are
  // still checked against this call's `now` and `expectedSub`.
  const verdictKey = `${encodedPublicKey}.${token}`;
  let signatureOk: boolean;
  if (lastSignatureVerdict?.key === verdictKey) {
    signatureOk = lastSignatureVerdict.ok;
  } else {
    signatureOk = verifyCompositeMldsa65Ed25519(
      publicKey,
      signingInput,
      signature,
    );
    lastSignatureVerdict = { key: verdictKey, ok: signatureOk };
  }
  if (!signatureOk) {
    return { valid: false, reason: "bad_signature" };
  }

  // Signature is authentic. Now validate the claim set on the decoded payload.
  const payload = decodeJsonSegment<EntitlementTokenPayload>(encodedPayload);
  if (!payload) {
    return { valid: false, reason: "malformed_payload" };
  }

  if (payload.iss !== ENTITLEMENT_TOKEN_ISSUER) {
    return { valid: false, reason: "bad_issuer" };
  }
  if (payload.aud !== ENTITLEMENT_TOKEN_AUDIENCE) {
    return { valid: false, reason: "bad_audience" };
  }

  if (typeof payload.sub !== "string" || payload.sub.length === 0) {
    return { valid: false, reason: "missing_sub" };
  }
  if (opts.expectedSub !== undefined && payload.sub !== opts.expectedSub) {
    // Token minted for another account replayed here: reject.
    return { valid: false, reason: "sub_mismatch" };
  }

  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return { valid: false, reason: "missing_exp" };
  }
  if (!(payload.exp > opts.now)) {
    return { valid: false, reason: "expired" };
  }

  if (!isStringArray(payload.entitlements)) {
    return { valid: false, reason: "malformed_entitlements" };
  }

  return {
    valid: true,
    entitlements: [...payload.entitlements],
    sub: payload.sub,
  };
}

function decodeJsonSegment<T>(segment: string): T | null {
  try {
    const bytes = base64UrlDecode(segment);
    const text = new TextDecoder().decode(bytes);
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

function utf8Bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

/**
 * Strict base64url decode (RFC 7515, no padding): throws on any character
 * outside the alphabet (CR/LF included), on a length remainder of 1, and on a
 * final character whose unused low bits are non-zero (RFC 4648 §3.5), so each
 * byte string has exactly one accepted encoding. Decodes via `base64-js`
 * (`toByteArray`), which requires standard base64 with padding — so we
 * translate the alphabet and re-pad before decoding.
 */
const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function base64UrlDecode(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) {
    throw new Error("invalid base64url");
  }
  // A base64 quantum is 4 chars; a remainder of 1 is never valid output.
  const remainder = value.length % 4;
  if (remainder === 1) {
    throw new Error("invalid base64url length");
  }
  if (remainder !== 0) {
    const lastSextet = BASE64URL_ALPHABET.indexOf(value.charAt(value.length - 1));
    const unusedBitsMask = remainder === 2 ? 0b1111 : 0b11;
    if ((lastSextet & unusedBitsMask) !== 0) {
      throw new Error("non-canonical base64url");
    }
  }
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const paddingNeeded = (4 - (base64.length % 4)) % 4;
  return toByteArray(base64 + "=".repeat(paddingNeeded));
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((item) => typeof item === "string")
  );
}
