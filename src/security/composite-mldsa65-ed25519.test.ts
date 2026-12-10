import { ed25519 } from "@noble/curves/ed25519.js";
import { toByteArray } from "base64-js";

import {
  compositeTestKeyFromLabel,
  signComposite,
  utf8,
} from "../test/composite-entitlement-signer";
import {
  COMPOSITE_PUBLIC_KEY_BYTES,
  COMPOSITE_SIGNATURE_BYTES,
  compositeMessageRepresentative,
  MLDSA65_PUBLIC_KEY_BYTES,
  MLDSA65_SIGNATURE_BYTES,
  verifyCompositeMldsa65Ed25519,
} from "./composite-mldsa65-ed25519";
import rfcVector from "./__fixtures__/rfc10073-mldsa65-ed25519.json";

// RFC 10073 Appendix E, tcId id-MLDSA65-Ed25519-SHA512: an independent
// implementation's signature, so a construction drift here (prefix, label,
// ctx encoding, pre-hash, component order) fails against bytes we did not make.
const rfc = {
  ctx: toByteArray(rfcVector.ctx),
  m: toByteArray(rfcVector.m),
  pk: toByteArray(rfcVector.pk),
  s: toByteArray(rfcVector.s),
  sWithContext: toByteArray(rfcVector.sWithContext),
};

function flipByte(bytes: Uint8Array, index: number): Uint8Array {
  const copy = bytes.slice();
  copy[index] = (copy[index] ?? 0) ^ 0x01;
  return copy;
}

describe("verifyCompositeMldsa65Ed25519 — RFC 10073 vector", () => {
  it("accepts the RFC signature with an empty ctx and the one made with its ctx", () => {
    expect(rfcVector.tcId).toBe("id-MLDSA65-Ed25519-SHA512");
    expect(rfc.pk.length).toBe(COMPOSITE_PUBLIC_KEY_BYTES);
    expect(rfc.s.length).toBe(COMPOSITE_SIGNATURE_BYTES);

    expect(verifyCompositeMldsa65Ed25519(rfc.pk, rfc.m, rfc.s)).toBe(true);
    expect(
      verifyCompositeMldsa65Ed25519(rfc.pk, rfc.m, rfc.sWithContext, rfc.ctx),
    ).toBe(true);
  });

  it("rejects the RFC signatures under the other ctx", () => {
    expect(verifyCompositeMldsa65Ed25519(rfc.pk, rfc.m, rfc.s, rfc.ctx)).toBe(
      false,
    );
    expect(verifyCompositeMldsa65Ed25519(rfc.pk, rfc.m, rfc.sWithContext)).toBe(
      false,
    );
  });

  it("rejects when either component signature alone is corrupted", () => {
    expect(
      verifyCompositeMldsa65Ed25519(rfc.pk, rfc.m, flipByte(rfc.s, 10)),
    ).toBe(false);
    expect(
      verifyCompositeMldsa65Ed25519(
        rfc.pk,
        rfc.m,
        flipByte(rfc.s, MLDSA65_SIGNATURE_BYTES + 10),
      ),
    ).toBe(false);
  });

  it("rejects when either component public key alone is wrong", () => {
    expect(
      verifyCompositeMldsa65Ed25519(flipByte(rfc.pk, 5), rfc.m, rfc.s),
    ).toBe(false);
    expect(
      verifyCompositeMldsa65Ed25519(
        flipByte(rfc.pk, MLDSA65_PUBLIC_KEY_BYTES + 5),
        rfc.m,
        rfc.s,
      ),
    ).toBe(false);
  });

  it("rejects wrong lengths and an over-long ctx without throwing", () => {
    expect(
      verifyCompositeMldsa65Ed25519(rfc.pk.subarray(1), rfc.m, rfc.s),
    ).toBe(false);
    expect(
      verifyCompositeMldsa65Ed25519(rfc.pk, rfc.m, rfc.s.subarray(0, 3309)),
    ).toBe(false);
    expect(
      verifyCompositeMldsa65Ed25519(rfc.pk, rfc.m, rfc.s, new Uint8Array(256)),
    ).toBe(false);
    expect(() =>
      compositeMessageRepresentative(rfc.m, new Uint8Array(256)),
    ).toThrow("composite ctx longer than 255 bytes");
  });
});

describe("verifyCompositeMldsa65Ed25519 — splice resistance", () => {
  it("rejects a signature whose components come from two different composite keys", () => {
    const keyA = compositeTestKeyFromLabel("splice-a");
    const keyB = compositeTestKeyFromLabel("splice-b");
    const message = utf8("header.payload");
    const sigA = signComposite(keyA, message);
    const sigB = signComposite(keyB, message);

    const spliced = new Uint8Array(COMPOSITE_SIGNATURE_BYTES);
    spliced.set(sigA.subarray(0, MLDSA65_SIGNATURE_BYTES), 0);
    spliced.set(sigB.subarray(MLDSA65_SIGNATURE_BYTES), MLDSA65_SIGNATURE_BYTES);

    expect(verifyCompositeMldsa65Ed25519(keyA.publicKey, message, sigA)).toBe(
      true,
    );
    expect(verifyCompositeMldsa65Ed25519(keyA.publicKey, message, spliced)).toBe(
      false,
    );
    expect(verifyCompositeMldsa65Ed25519(keyB.publicKey, message, spliced)).toBe(
      false,
    );
  });

  it("binds the label and the pre-hash into the representative", () => {
    const representative = compositeMessageRepresentative(utf8("m"));
    const text = new TextDecoder().decode(representative.subarray(0, 62));
    expect(text).toBe(
      "CompositeAlgorithmSignatures2025COMPSIG-MLDSA65-Ed25519-SHA512",
    );
    // Prefix (32) + Label (30) + len(ctx) (1) + SHA-512 (64).
    expect(representative.length).toBe(32 + 30 + 1 + 64);
    expect(representative[62]).toBe(0);
  });

  it("rejects a small-order Ed25519 key with a trivial signature (RFC 8032 strict, not ZIP-215)", () => {
    const key = compositeTestKeyFromLabel("small-order-ed25519");
    const message = utf8("entitlement");
    const identity = new Uint8Array(32);
    identity[0] = 1;
    const trivialSignature = new Uint8Array(64);
    trivialSignature.set(identity, 0);

    const publicKey = key.publicKey.slice();
    publicKey.set(identity, MLDSA65_PUBLIC_KEY_BYTES);
    const signature = signComposite(key, message).slice();
    signature.set(trivialSignature, MLDSA65_SIGNATURE_BYTES);

    // The lenient ZIP-215 rule accepts this pair for any message.
    expect(
      ed25519.verify(
        trivialSignature,
        compositeMessageRepresentative(message),
        identity,
      ),
    ).toBe(true);
    expect(verifyCompositeMldsa65Ed25519(publicKey, message, signature)).toBe(
      false,
    );
  });
});
