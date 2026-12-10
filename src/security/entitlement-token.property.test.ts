import { bytesToHex } from "@noble/hashes/utils.js";
import * as fc from "fast-check";

import {
  type CompositeTestKey,
  compositeTestKeyFromSeeds,
  mintHybridEntitlementToken,
} from "../test/composite-entitlement-signer";
import { verifyEntitlementToken } from "./entitlement-token";

// ML-DSA key generation and signing cost milliseconds each in pure JS, so
// these properties run fewer cases than the fast-check default.
const NUM_RUNS = 25;

// Entitlement keys are short snake_case identifiers; hex keeps them
// JSON-safe and non-empty without needing to escape anything.
const entitlementArb = fc
  .uint8Array({ minLength: 1, maxLength: 8 })
  .map((bytes) => `feat_${bytesToHex(bytes)}`);
const subArb = fc.uint8Array({ minLength: 1, maxLength: 16 }).map(bytesToHex);
// Two 32-byte seeds drive a deterministic composite keypair per run.
const keyArb = fc
  .tuple(
    fc.uint8Array({ minLength: 32, maxLength: 32 }),
    fc.uint8Array({ minLength: 32, maxLength: 32 }),
  )
  .map(([mldsaSeed, edSeed]) => compositeTestKeyFromSeeds(mldsaSeed, edSeed));

const EXP = 2_000_000_000;

function signToken(
  key: CompositeTestKey,
  sub: string,
  entitlements: string[],
): string {
  return mintHybridEntitlementToken(key, {
    payload: { sub, entitlements, iat: EXP - 86_400, exp: EXP },
  });
}

describe("verifyEntitlementToken (property)", () => {
  it("verifies any token signed by a freshly generated keypair", () => {
    fc.assert(
      fc.property(
        keyArb,
        subArb,
        fc.array(entitlementArb, { minLength: 0, maxLength: 6 }),
        (key, sub, entitlements) => {
          const token = signToken(key, sub, entitlements);

          const result = verifyEntitlementToken(token, {
            publicKeysByKid: { [key.kid]: key.publicKeyBase64Url },
            now: EXP - 1,
            expectedSub: sub,
          });

          expect(result).toEqual({ valid: true, entitlements, sub });
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("rejects any single-byte tamper of the signing-input (header.payload bytes)", () => {
    fc.assert(
      fc.property(
        keyArb,
        subArb,
        fc.array(entitlementArb, { minLength: 0, maxLength: 6 }),
        fc.nat(),
        (key, sub, entitlements, tamperSeed) => {
          const [header, payload, signature] = signToken(
            key,
            sub,
            entitlements,
          ).split(".");
          const signingInput = `${header}.${payload}`;
          const position = tamperSeed % signingInput.length;
          const original = signingInput[position];
          // Keep the token a 3-segment JWS: this tests the signature, not the
          // splitter.
          if (original === ".") {
            return;
          }
          const replacement = original === "A" ? "B" : "A";
          const mutated =
            signingInput.slice(0, position) +
            replacement +
            signingInput.slice(position + 1);

          const result = verifyEntitlementToken(`${mutated}.${signature}`, {
            publicKeysByKid: { [key.kid]: key.publicKeyBase64Url },
            now: EXP - 1,
          });
          expect(result.valid).toBe(false);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("rejects any single-byte tamper of the signature segment", () => {
    fc.assert(
      fc.property(
        keyArb,
        subArb,
        fc.array(entitlementArb, { minLength: 0, maxLength: 6 }),
        fc.nat(),
        (key, sub, entitlements, tamperSeed) => {
          const [header, payload, signature] = signToken(
            key,
            sub,
            entitlements,
          ).split(".");
          if (!header || !payload || !signature) {
            throw new Error("signed token must have three segments");
          }
          // Tamper at the BYTE level: a single base64url character change can
          // re-decode to identical bytes (trailing ignored bits), which is not
          // a forgery. A flipped decoded byte in either component must fail.
          const sigBytes = Buffer.from(signature, "base64url");
          const position = tamperSeed % sigBytes.length;
          sigBytes[position] = (sigBytes[position] ?? 0) ^ 0xff;
          const mutatedSignature = Buffer.from(sigBytes).toString("base64url");

          const result = verifyEntitlementToken(
            `${header}.${payload}.${mutatedSignature}`,
            {
              publicKeysByKid: { [key.kid]: key.publicKeyBase64Url },
              now: EXP - 1,
            },
          );
          expect(result.valid).toBe(false);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
