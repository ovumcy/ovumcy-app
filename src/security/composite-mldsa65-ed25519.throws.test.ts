import {
  COMPOSITE_PUBLIC_KEY_BYTES,
  COMPOSITE_SIGNATURE_BYTES,
  verifyCompositeMldsa65Ed25519,
} from "./composite-mldsa65-ed25519";

jest.mock("@noble/post-quantum/ml-dsa.js", () => ({
  ml_dsa65: {
    verify: () => {
      throw new Error("malformed component");
    },
  },
}));

describe("verifyCompositeMldsa65Ed25519 — component errors", () => {
  it("reads a component verifier that throws as an invalid signature", () => {
    expect(
      verifyCompositeMldsa65Ed25519(
        new Uint8Array(COMPOSITE_PUBLIC_KEY_BYTES),
        new Uint8Array([1]),
        new Uint8Array(COMPOSITE_SIGNATURE_BYTES),
      ),
    ).toBe(false);
  });
});
