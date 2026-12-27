import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { getRandomBytes } from "expo-crypto";

import published from "./__fixtures__/protocol-v2-published-vectors.json";
import {
  hpkeBaseKeySchedule,
  hpkeXwingOpen,
  hpkeXwingSeal,
  XWING_KEM_ID,
  xwingPublicKey,
} from "./protocol-v2-hpke";
import { verifyEd25519Strict } from "./protocol-v2-signature";

jest.mock("expo-crypto", () => ({ getRandomBytes: jest.fn() }));

describe("published vectors for the protocol v2 primitives", () => {
  it.each(published.ed25519.vectors.map((vector, index) => [index + 1, vector] as const))(
    "RFC 8032 7.1 Ed25519 vector %i",
    (_index, vector) => {
      const message = hexToBytes(vector.message);
      const publicKey = hexToBytes(vector.publicKey);
      const signature = ed25519.sign(message, hexToBytes(vector.secretKey));

      expect(bytesToHex(ed25519.getPublicKey(hexToBytes(vector.secretKey)))).toBe(
        vector.publicKey,
      );
      expect(bytesToHex(signature)).toBe(vector.signature);
      expect(verifyEd25519Strict(publicKey, message, signature)).toBe(true);
    },
  );

  it.each(published.hpkeKeySchedule.vectors.map((vector) => [vector.kem_id, vector] as const))(
    "RFC 9180 base key schedule and first message, KEM id %i",
    (kemId, vector) => {
      const { key, baseNonce } = hpkeBaseKeySchedule(
        kemId,
        hexToBytes(vector.shared_secret),
        hexToBytes(vector.info),
      );
      expect(bytesToHex(key)).toBe(vector.key);
      expect(bytesToHex(baseNonce)).toBe(vector.base_nonce);

      expect(vector.encryptions).toHaveLength(1);
      for (const message of vector.encryptions) {
        const ct = chacha20poly1305(key, baseNonce, hexToBytes(message.aad)).encrypt(
          hexToBytes(message.pt),
        );
        expect(bytesToHex(ct)).toBe(message.ct);
      }
    },
  );

  it.each(published.xwing.vectors.map((vector, index) => [index + 1, vector] as const))(
    "X-Wing draft 11 vector %i",
    (_index, vector) => {
      const seed = hexToBytes(vector.seed);
      const publicKey = xwingPublicKey(seed);
      const sealed = ml_kem768_x25519.encapsulate(publicKey, hexToBytes(vector.eseed));

      expect(bytesToHex(publicKey)).toBe(vector.pk);
      expect(bytesToHex(sealed.cipherText)).toBe(vector.ct);
      expect(bytesToHex(sealed.sharedSecret)).toBe(vector.ss);
      expect(
        bytesToHex(ml_kem768_x25519.decapsulate(hexToBytes(vector.ct), seed)),
      ).toBe(vector.ss);
    },
  );

  it("HPKE with X-Wing, HKDF-SHA256 and ChaCha20Poly1305, draft-ietf-hpke-pq-05 A.5", () => {
    expect(published.hpkeXwing.vectors).toHaveLength(1);
    for (const vector of published.hpkeXwing.vectors) {
      expect(Number(vector.kem_id)).toBe(XWING_KEM_ID);
      const seed = hexToBytes(vector.skRm);
      const info = hexToBytes(vector.info);
      const { key, baseNonce } = hpkeBaseKeySchedule(
        XWING_KEM_ID,
        hexToBytes(vector.shared_secret),
        info,
      );
      expect(bytesToHex(xwingPublicKey(seed))).toBe(vector.pkRm);
      expect(bytesToHex(key)).toBe(vector.key);
      expect(bytesToHex(baseNonce)).toBe(vector.base_nonce);

      expect(vector.encryptions).toHaveLength(1);
      for (const message of vector.encryptions) {
        const aad = hexToBytes(message.aad);
        const plaintext = hexToBytes(message.pt);
        jest.mocked(getRandomBytes).mockReturnValueOnce(hexToBytes(vector.ikmE));
        const sealed = hpkeXwingSeal(hexToBytes(vector.pkRm), info, aad, plaintext);

        expect(getRandomBytes).toHaveBeenLastCalledWith(64);
        expect(bytesToHex(sealed.enc)).toBe(vector.enc);
        expect(bytesToHex(sealed.ct)).toBe(message.ct);
        expect(bytesToHex(hpkeXwingOpen(seed, sealed, info, aad))).toBe(message.pt);
      }
    }
  });
});
