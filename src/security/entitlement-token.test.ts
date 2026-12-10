import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

import {
  base64UrlEncode,
  compositeTestKeyFromLabel,
  mintHybridEntitlementToken,
  signComposite,
  utf8,
} from "../test/composite-entitlement-signer";
import { MLDSA65_SIGNATURE_BYTES } from "./composite-mldsa65-ed25519";
import {
  EMBEDDED_ENTITLEMENT_PUBLIC_KEYS,
  resolveEmbeddedEntitlementPublicKeys,
  verifyEntitlementToken,
} from "./entitlement-token";
import golden from "./__fixtures__/entitlement-hybrid-golden.json";

// Golden vector: a hybrid token under the placeholder composite key. It pins
// the signing-input, base64url, segment layout and claim handling; the
// managed signer's exported vector replaces it once that lands.
const GOLDEN_TOKEN = golden.token;
const GOLDEN_NOW = golden.now;
const GOLDEN_KEYS = { [golden.kid]: golden.publicKey };

const TEST_KEY = compositeTestKeyFromLabel("entitlement-token-test");
const TEST_KEYS = { [TEST_KEY.kid]: TEST_KEY.publicKeyBase64Url };
const TEST_NOW = 1_700_000_000;

function resign(
  token: string,
  signature: Uint8Array,
): string {
  const [header, payload] = token.split(".");
  return `${header}.${payload}.${base64UrlEncode(signature)}`;
}

const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// Sets the lowest unused bit of a canonical final character: a lenient
// decoder reads the same bytes, a strict one refuses the segment.
function withNextLastChar(segment: string): string {
  const last = BASE64URL_ALPHABET.indexOf(segment.charAt(segment.length - 1));
  return `${segment.slice(0, -1)}${BASE64URL_ALPHABET.charAt(last + 1)}`;
}

function signingInputOf(token: string): Uint8Array {
  const [header, payload] = token.split(".");
  return utf8(`${header}.${payload}`);
}

describe("verifyEntitlementToken — golden vector (Go-signer interop)", () => {
  it("accepts the golden token under the golden pubkey and returns its entitlements + sub", () => {
    const result = verifyEntitlementToken(GOLDEN_TOKEN, {
      publicKeysByKid: GOLDEN_KEYS,
      now: GOLDEN_NOW,
    });

    expect(result).toEqual({
      valid: true,
      entitlements: golden.entitlements,
      sub: golden.sub,
    });
  });

  it("accepts the golden token when expectedSub matches and rejects on sub mismatch (cross-account replay)", () => {
    expect(
      verifyEntitlementToken(GOLDEN_TOKEN, {
        publicKeysByKid: GOLDEN_KEYS,
        now: GOLDEN_NOW,
        expectedSub: golden.sub,
      }).valid,
    ).toBe(true);

    const replayed = verifyEntitlementToken(GOLDEN_TOKEN, {
      publicKeysByKid: GOLDEN_KEYS,
      now: GOLDEN_NOW,
      expectedSub: "acct-other-9999",
    });
    expect(replayed).toEqual({ valid: false, reason: "sub_mismatch" });
  });

  it("derives the golden kid from its composite key by the managed rule", () => {
    const publicKey = Buffer.from(golden.publicKey, "base64url");
    expect(publicKey.length).toBe(1984);
    expect(bytesToHex(sha256(publicKey).subarray(0, 8))).toBe(golden.kid);
  });
});

describe("verifyEntitlementToken — tamper / expiry / kid / alg rejection", () => {
  it("rejects when a single payload character is flipped (signature no longer matches)", () => {
    const [header, payload, signature] = GOLDEN_TOKEN.split(".");
    if (!header || !payload || !signature) {
      throw new Error("golden token must have three segments");
    }
    const flippedChar = payload[10] === "A" ? "B" : "A";
    const tamperedPayload =
      payload.slice(0, 10) + flippedChar + payload.slice(11);
    const tampered = `${header}.${tamperedPayload}.${signature}`;

    expect(
      verifyEntitlementToken(tampered, {
        publicKeysByKid: GOLDEN_KEYS,
        now: GOLDEN_NOW,
      }),
    ).toEqual({ valid: false, reason: "bad_signature" });
  });

  it("rejects an unknown / rotated-out kid (locked)", () => {
    const result = verifyEntitlementToken(GOLDEN_TOKEN, {
      publicKeysByKid: { "some-other-kid": golden.publicKey },
      now: GOLDEN_NOW,
    });
    expect(result).toEqual({ valid: false, reason: "unknown_kid" });
  });

  it("rejects an expired token (now >= exp), including exactly at exp", () => {
    expect(
      verifyEntitlementToken(GOLDEN_TOKEN, {
        publicKeysByKid: GOLDEN_KEYS,
        now: golden.exp,
      }),
    ).toEqual({ valid: false, reason: "expired" });

    expect(
      verifyEntitlementToken(GOLDEN_TOKEN, {
        publicKeysByKid: GOLDEN_KEYS,
        now: golden.exp + 1,
      }),
    ).toEqual({ valid: false, reason: "expired" });
  });

  it("rejects a header whose alg is not MLDSA65-Ed25519 (none, EdDSA), even with a valid signature", () => {
    for (const alg of ["none", "EdDSA", "mldsa65-ed25519"]) {
      const token = mintHybridEntitlementToken(TEST_KEY, { header: { alg } });
      expect(
        verifyEntitlementToken(token, {
          publicKeysByKid: TEST_KEYS,
          now: TEST_NOW,
        }),
      ).toEqual({ valid: false, reason: "unsupported_alg" });
    }
  });

  it("rejects a stripped classical token: a valid Ed25519-only signature under the composite kid", () => {
    const hybrid = mintHybridEntitlementToken(TEST_KEY);
    const edOnly = ed25519.sign(signingInputOf(hybrid), TEST_KEY.ed25519Seed);

    expect(
      verifyEntitlementToken(resign(hybrid, edOnly), {
        publicKeysByKid: TEST_KEYS,
        now: TEST_NOW,
      }),
    ).toEqual({ valid: false, reason: "malformed_signature" });
  });

  it("rejects when only one of the two component signatures is valid", () => {
    const hybrid = mintHybridEntitlementToken(TEST_KEY);
    const signature = signComposite(TEST_KEY, signingInputOf(hybrid));

    const badEd = signature.slice();
    badEd[MLDSA65_SIGNATURE_BYTES + 3] = (badEd[MLDSA65_SIGNATURE_BYTES + 3] ?? 0) ^ 0xff;
    const badMldsa = signature.slice();
    badMldsa[7] = (badMldsa[7] ?? 0) ^ 0xff;

    for (const tampered of [badEd, badMldsa]) {
      expect(
        verifyEntitlementToken(resign(hybrid, tampered), {
          publicKeysByKid: TEST_KEYS,
          now: TEST_NOW,
        }),
      ).toEqual({ valid: false, reason: "bad_signature" });
    }
  });

  it("rejects a key map value that is not a composite public key (the old 64-hex shape included)", () => {
    const token = mintHybridEntitlementToken(TEST_KEY);
    for (const value of [
      bytesToHex(ed25519.getPublicKey(TEST_KEY.ed25519Seed)),
      TEST_KEY.publicKeyBase64Url.slice(0, -4),
      `${TEST_KEY.publicKeyBase64Url}=`,
    ]) {
      expect(
        verifyEntitlementToken(token, {
          publicKeysByKid: { [TEST_KEY.kid]: value },
          now: TEST_NOW,
        }),
      ).toEqual({ valid: false, reason: "malformed_key" });
    }
  });

  it("rejects a key whose last base64url character has non-zero padding bits", () => {
    const key = TEST_KEY.publicKeyBase64Url;
    expect(key.length % 4).toBe(2);
    expect(
      verifyEntitlementToken(mintHybridEntitlementToken(TEST_KEY), {
        publicKeysByKid: { [TEST_KEY.kid]: withNextLastChar(key) },
        now: TEST_NOW,
      }),
    ).toEqual({ valid: false, reason: "malformed_key" });
  });

  it("rejects a three-character tail with non-zero padding bits", () => {
    // 26 JSON bytes: the segment ends in a 3-character group.
    const header = Buffer.from('{"alg":"MLDSA65-Ed25519" }').toString(
      "base64url",
    );
    expect(header.length % 4).toBe(3);
    const verify = (segment: string) =>
      verifyEntitlementToken(`${segment}.e30.AAAA`, {
        publicKeysByKid: TEST_KEYS,
        now: TEST_NOW,
      });
    expect(verify(header)).toEqual({ valid: false, reason: "missing_kid" });
    expect(verify(withNextLastChar(header))).toEqual({
      valid: false,
      reason: "malformed_header",
    });
  });

  it("rejects a segment whose length leaves a remainder of one", () => {
    expect(
      verifyEntitlementToken("AAAAA.e30.AAAA", {
        publicKeysByKid: TEST_KEYS,
        now: TEST_NOW,
      }),
    ).toEqual({ valid: false, reason: "malformed_header" });
  });

  it("rejects a truncated signature without throwing", () => {
    const truncated = GOLDEN_TOKEN.slice(0, GOLDEN_TOKEN.length - 8);
    let result: ReturnType<typeof verifyEntitlementToken>;
    expect(() => {
      result = verifyEntitlementToken(truncated, {
        publicKeysByKid: GOLDEN_KEYS,
        now: GOLDEN_NOW,
      });
    }).not.toThrow();
    expect(result!.valid).toBe(false);
  });

  it("rejects garbage / structurally-invalid input without throwing", () => {
    const inputs = [
      "",
      "not-a-jwt",
      "only.two",
      "a.b.c.d",
      "%%%.%%%.%%%",
      `${GOLDEN_TOKEN}.extrasegment`,
    ];
    for (const input of inputs) {
      let result: ReturnType<typeof verifyEntitlementToken>;
      expect(() => {
        result = verifyEntitlementToken(input, {
          publicKeysByKid: GOLDEN_KEYS,
          now: GOLDEN_NOW,
        });
      }).not.toThrow();
      expect(result!.valid).toBe(false);
    }
  });

  it("rejects a token signed by the wrong key (signature does not verify under the mapped pubkey)", () => {
    const attackerKey = compositeTestKeyFromLabel("entitlement-token-attacker");
    const token = mintHybridEntitlementToken(attackerKey, {
      header: { kid: TEST_KEY.kid },
    });

    expect(
      verifyEntitlementToken(token, {
        publicKeysByKid: TEST_KEYS,
        now: TEST_NOW,
      }),
    ).toEqual({ valid: false, reason: "bad_signature" });
  });

  it("rejects a freshly-minted but expired token, and a non-string entitlements claim", () => {
    const expired = mintHybridEntitlementToken(TEST_KEY, {
      payload: { exp: 1_699_000_000 },
    });
    expect(
      verifyEntitlementToken(expired, {
        publicKeysByKid: TEST_KEYS,
        now: TEST_NOW,
      }),
    ).toEqual({ valid: false, reason: "expired" });

    const badEntitlements = mintHybridEntitlementToken(TEST_KEY, {
      payload: { entitlements: ["ok", 42] },
    });
    expect(
      verifyEntitlementToken(badEntitlements, {
        publicKeysByKid: TEST_KEYS,
        now: TEST_NOW,
      }),
    ).toEqual({ valid: false, reason: "malformed_entitlements" });
  });

  it("rejects wrong issuer / audience even with a valid signature", () => {
    const wrongIssuer = mintHybridEntitlementToken(TEST_KEY, {
      payload: { iss: "evil-issuer" },
    });
    expect(
      verifyEntitlementToken(wrongIssuer, {
        publicKeysByKid: TEST_KEYS,
        now: TEST_NOW,
      }),
    ).toEqual({ valid: false, reason: "bad_issuer" });

    const wrongAudience = mintHybridEntitlementToken(TEST_KEY, {
      payload: { aud: "ovumcy-web" },
    });
    expect(
      verifyEntitlementToken(wrongAudience, {
        publicKeysByKid: TEST_KEYS,
        now: TEST_NOW,
      }),
    ).toEqual({ valid: false, reason: "bad_audience" });
  });
});

describe("EMBEDDED_ENTITLEMENT_PUBLIC_KEYS / resolveEmbeddedEntitlementPublicKeys", () => {
  it("exposes a frozen placeholder map whose kid follows the managed rule", () => {
    expect(Object.isFrozen(EMBEDDED_ENTITLEMENT_PUBLIC_KEYS)).toBe(true);
    expect(EMBEDDED_ENTITLEMENT_PUBLIC_KEYS).toEqual(GOLDEN_KEYS);
  });

  it("prefers EXPO_PUBLIC_ENTITLEMENT_PUBKEYS when set, else falls back to the embedded constant", () => {
    const previous = process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS;
    try {
      process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS = JSON.stringify(TEST_KEYS);
      expect(resolveEmbeddedEntitlementPublicKeys()).toEqual(TEST_KEYS);

      process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS = "{not json";
      expect(resolveEmbeddedEntitlementPublicKeys()).toEqual({
        ...EMBEDDED_ENTITLEMENT_PUBLIC_KEYS,
      });

      delete process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS;
      expect(resolveEmbeddedEntitlementPublicKeys()).toEqual({
        ...EMBEDDED_ENTITLEMENT_PUBLIC_KEYS,
      });
    } finally {
      if (previous === undefined) {
        delete process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS;
      } else {
        process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS = previous;
      }
    }
  });

  it("trusts no placeholder key in a release build without the env var", () => {
    const previous = process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS;
    try {
      delete process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS;
      expect(resolveEmbeddedEntitlementPublicKeys(false)).toEqual({});

      process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS = JSON.stringify(TEST_KEYS);
      expect(resolveEmbeddedEntitlementPublicKeys(false)).toEqual(TEST_KEYS);
    } finally {
      if (previous === undefined) {
        delete process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS;
      } else {
        process.env.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS = previous;
      }
    }
  });
});

describe("verifyEntitlementToken — reused signature verdict", () => {
  it("re-checks expiry and the expected account when the same token is verified again", () => {
    const token = mintHybridEntitlementToken(TEST_KEY, {
      payload: {
        sub: "acct-memo-0001",
        iat: TEST_NOW - 60,
        exp: TEST_NOW + 600,
        entitlements: ["doctor_pdf"],
      },
    });
    const verify = (now: number, expectedSub: string) =>
      verifyEntitlementToken(token, {
        publicKeysByKid: TEST_KEYS,
        now,
        expectedSub,
      });

    expect(verify(TEST_NOW, "acct-memo-0001").valid).toBe(true);
    expect(verify(TEST_NOW + 600, "acct-memo-0001")).toEqual({
      valid: false,
      reason: "expired",
    });
    expect(verify(TEST_NOW, "acct-other-0002")).toEqual({
      valid: false,
      reason: "sub_mismatch",
    });
    expect(verify(TEST_NOW, "acct-memo-0001").valid).toBe(true);
  });
});
