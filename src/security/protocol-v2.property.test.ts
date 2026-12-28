import { bytesToHex } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";
import * as fc from "fast-check";

import {
  MAX_EPOCH,
  openEpochKey,
  sealEpochKey,
} from "./protocol-v2-epoch-seal";
import {
  buildRecoveryKeyId,
  createDeviceKeys,
  deriveEpochSubkeys,
  deriveRecoveryKeys,
} from "./protocol-v2-keys";
import { isUsableSealingKey } from "./protocol-v2-public-keys";
import {
  signEpochDelivery,
  signRegistryEntry,
  verifyEd25519Strict,
  verifyEpochDeliverySignature,
  verifyRegistryEntrySignature,
} from "./protocol-v2-signature";
import {
  decodeEpochDeliveryBody,
  decodeRegistryEntryBody,
  encodeEpochDeliveryBody,
  encodeRegistryEntryBody,
  type RegistryDevice,
} from "./protocol-v2-signed-json";
import { createRecoveryPhrase } from "./sync-crypto";

const bytes = (length: number) => fc.uint8Array({ minLength: length, maxLength: length });
const hexOf = (length: number) => bytes(length).map(bytesToHex);
const base64Of = (length: number) => bytes(length).map(fromByteArray);
const epochArb = fc.integer({ min: 1, max: MAX_EPOCH });
const seqArb = fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER });
const recipientArb = fc.oneof(bytes(16), fc.constant("recovery" as const));

const deviceArb: fc.Arbitrary<RegistryDevice> = fc.record(
  {
    device_id: hexOf(16),
    sig_pk: hexOf(32),
    kem_suite: fc.constant(1 as const),
    kem_pk: base64Of(1216),
    added_seq: seqArb,
    label_ct: fc.uint8Array({ minLength: 41, maxLength: 200 }).map(fromByteArray),
  },
  { noNullPrototype: true },
);

describe("protocol v2 (property)", () => {
  it("opens for the recipient what was sealed to it, for fresh keys", () => {
    fc.assert(
      fc.property(
        bytes(32),
        bytes(16),
        epochArb,
        bytes(32),
        recipientArb,
        (epochKey, scopeId, epoch, registryHash, recipient) => {
          const keys = createDeviceKeys();
          const context = { scopeId, epoch, registryHash, recipient };
          const sealed = sealEpochKey(keys.kemPublicKey, epochKey, context);

          expect(bytesToHex(openEpochKey(keys.kemSeed, sealed, context))).toBe(
            bytesToHex(epochKey),
          );
          expect(() =>
            openEpochKey(createDeviceKeys().kemSeed, sealed, context),
          ).toThrow("epoch_key_not_opened");
        },
      ),
      { numRuns: 25 },
    );
  });

  it("accepts the sealing key of every fresh device and phrase", () => {
    for (let run = 0; run < 25; run += 1) {
      expect(isUsableSealingKey(createDeviceKeys().kemPublicKey)).toBe(true);
    }
    const { kemPublicKey } = deriveRecoveryKeys(createRecoveryPhrase());
    expect(isUsableSealingKey(kemPublicKey)).toBe(true);
  });

  it("takes an X25519 part up to the last value below the prime", () => {
    const withX25519Part = (first: number, last: number) => {
      const key = createDeviceKeys().kemPublicKey;
      key.fill(0xff, -32);
      key[key.length - 32] = first;
      key[key.length - 1] = last;
      return key;
    };
    // 2^255 - 19 is ed ff .. ff 7f. The value right below it has low order.
    expect(isUsableSealingKey(withX25519Part(0xeb, 0x7f))).toBe(true);
    expect(isUsableSealingKey(withX25519Part(0xec, 0x7f))).toBe(false);
    expect(isUsableSealingKey(withX25519Part(0xed, 0x7f))).toBe(false);
    expect(isUsableSealingKey(withX25519Part(0xeb, 0xff))).toBe(false);
    expect(isUsableSealingKey(createDeviceKeys().kemPublicKey.subarray(1))).toBe(false);
  });

  it("takes an ML-KEM coefficient up to the last value below the modulus", () => {
    const { kemPublicKey } = createDeviceKeys();
    // Twelve bits each, two coefficients in three bytes; 384 bytes a polynomial.
    const withCoefficient = (index: number, value: number) => {
      const key = kemPublicKey.slice();
      const at = Math.floor(index / 2) * 3;
      if (index % 2 === 0) {
        key[at] = value & 0xff;
        key[at + 1] = (key[at + 1]! & 0xf0) | (value >> 8);
      } else {
        key[at + 1] = (key[at + 1]! & 0x0f) | ((value & 0x0f) << 4);
        key[at + 2] = value >> 4;
      }
      return key;
    };
    for (const index of [0, 1, 255, 256, 766, 767]) {
      expect(isUsableSealingKey(withCoefficient(index, 3328))).toBe(true);
      expect(isUsableSealingKey(withCoefficient(index, 3329))).toBe(false);
      expect(isUsableSealingKey(withCoefficient(index, 4095))).toBe(false);
    }
  });

  it("seals the same key differently every time", () => {
    const keys = createDeviceKeys();
    const context = {
      scopeId: new Uint8Array(16),
      epoch: 1,
      registryHash: new Uint8Array(32),
      recipient: "recovery" as const,
    };
    const first = sealEpochKey(keys.kemPublicKey, new Uint8Array(32), context);
    const second = sealEpochKey(keys.kemPublicKey, new Uint8Array(32), context);
    expect(bytesToHex(first.enc)).not.toBe(bytesToHex(second.enc));
    expect(bytesToHex(first.ct)).not.toBe(bytesToHex(second.ct));
  });

  it("verifies a signature only for its key, body and purpose", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 300 }),
        fc.uint8Array({ maxLength: 300 }),
        (body, otherBody) => {
          fc.pre(bytesToHex(body) !== bytesToHex(otherBody));
          const { signingSeed, signingPublicKey } = createDeviceKeys();
          const entry = signRegistryEntry(signingSeed, body);
          const delivery = signEpochDelivery(signingSeed, body);

          expect(verifyRegistryEntrySignature(signingPublicKey, body, entry)).toBe(true);
          expect(verifyEpochDeliverySignature(signingPublicKey, body, delivery)).toBe(true);
          expect(verifyRegistryEntrySignature(signingPublicKey, otherBody, entry)).toBe(false);
          expect(verifyEpochDeliverySignature(signingPublicKey, otherBody, delivery)).toBe(false);
          expect(verifyRegistryEntrySignature(signingPublicKey, body, delivery)).toBe(false);
          expect(verifyEpochDeliverySignature(signingPublicKey, body, entry)).toBe(false);
        },
      ),
      { numRuns: 25 },
    );
  });

  it("reads random keys and signatures as invalid without throwing", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 40 }),
        fc.uint8Array({ maxLength: 40 }),
        fc.uint8Array({ maxLength: 80 }),
        (publicKey, message, signature) => {
          expect(verifyEd25519Strict(publicKey, message, signature)).toBe(false);
        },
      ),
    );
    fc.assert(
      fc.property(bytes(32), bytes(32), bytes(64), (publicKey, message, signature) => {
        expect(verifyEd25519Strict(publicKey, message, signature)).toBe(false);
      }),
    );
  });

  it("gives every registry entry body one encoding", () => {
    fc.assert(
      fc.property(
        fc.record(
          {
            format: fc.constant(1 as const),
            scope_id: hexOf(16),
            seq: seqArb,
            prev: hexOf(32),
            epoch: epochArb,
            min_protocol: fc.constant(2 as const),
            recovery_sig_pk: hexOf(32),
            recovery_kem_suite: fc.constant(1 as const),
            recovery_kem_pk: base64Of(1216),
            devices: fc.array(deviceArb, { maxLength: 3 }),
            revoked: fc.array(hexOf(16), { maxLength: 3 }),
            signer: fc.oneof(hexOf(16), fc.constant("recovery")),
            cosigner: fc.constantFrom("recovery" as const, null),
          },
          { noNullPrototype: true },
        ),
        (body) => {
          const encoded = encodeRegistryEntryBody(body);
          expect(decodeRegistryEntryBody(encoded)).toEqual(body);

          const reversed = Object.fromEntries(
            Object.entries(body).reverse(),
          ) as typeof body;
          expect(bytesToHex(encodeRegistryEntryBody(reversed))).toBe(bytesToHex(encoded));
        },
      ),
      { numRuns: 25 },
    );
  });

  it("gives every delivery body one encoding", () => {
    fc.assert(
      fc.property(
        fc.record(
          {
            format: fc.constant(1 as const),
            scope_id: hexOf(16),
            epoch: epochArb,
            recipient_id: fc.oneof(hexOf(16), fc.constant("recovery")),
            registry_hash: hexOf(32),
            kem_suite: fc.constant(1 as const),
            enc: base64Of(1120),
            ct: base64Of(48),
            sender_id: hexOf(16),
          },
          { noNullPrototype: true },
        ),
        (body) => {
          expect(decodeEpochDeliveryBody(encodeEpochDeliveryBody(body))).toEqual(body);
        },
      ),
      { numRuns: 25 },
    );
  });
});

describe("protocol v2 inputs", () => {
  const keys = createDeviceKeys();
  const context = {
    scopeId: new Uint8Array(16),
    epoch: 1,
    registryHash: new Uint8Array(32),
    recipient: new Uint8Array(16),
  };

  it("derives the same recovery keys however the phrase was typed", () => {
    const phrase = createRecoveryPhrase();
    const keysFromPhrase = deriveRecoveryKeys(phrase);
    expect(deriveRecoveryKeys(`  ${phrase.toUpperCase().replace(/ /g, "\n ")} `)).toEqual(
      keysFromPhrase,
    );
    expect(buildRecoveryKeyId(keysFromPhrase.kemPublicKey)).toMatch(/^[0-9a-f]{32}$/);
  });

  it("refuses a phrase with a wrong checksum", () => {
    expect(() => deriveRecoveryKeys("abandon ".repeat(12))).toThrow(
      "invalid_recovery_phrase",
    );
  });

  it.each([
    ["scope id", { scopeId: new Uint8Array(15) }],
    ["registry hash", { registryHash: new Uint8Array(0) }],
    ["recipient id", { recipient: new Uint8Array(17) }],
    ["epoch zero", { epoch: 0 }],
    ["epoch over u32", { epoch: MAX_EPOCH + 1 }],
    ["fractional epoch", { epoch: 1.5 }],
  ])("does not seal under a malformed context: %s", (_name, change) => {
    expect(() =>
      sealEpochKey(keys.kemPublicKey, new Uint8Array(32), { ...context, ...change }),
    ).toThrow("invalid_epoch_key_context");
  });

  it.each(["null", "[]", '"text"', "1"])(
    "refuses a signed body that is not an object: %s",
    (text) => {
      const body = new TextEncoder().encode(text);
      expect(() => decodeRegistryEntryBody(body)).toThrow("invalid_signed_body");
      expect(() => decodeEpochDeliveryBody(body)).toThrow("invalid_signed_body");
    },
  );

  it.each([
    ["no text inside", fromByteArray(new Uint8Array(40))],
    ["a number", 1],
    ["not base64", "*"],
  ])("refuses a device label: %s", (_name, label) => {
    const entryWithLabel = (label_ct: unknown) =>
      encodeRegistryEntryBody({
        format: 1,
        scope_id: "00".repeat(16),
        seq: 0,
        prev: "00".repeat(32),
        epoch: 1,
        min_protocol: 2,
        recovery_sig_pk: "00".repeat(32),
        recovery_kem_suite: 1,
        recovery_kem_pk: fromByteArray(keys.kemPublicKey),
        devices: [
          {
            device_id: "00".repeat(16),
            sig_pk: "00".repeat(32),
            kem_suite: 1,
            kem_pk: fromByteArray(keys.kemPublicKey),
            added_seq: 0,
            label_ct: label_ct as string,
          },
        ],
        revoked: [],
        signer: "recovery",
        cosigner: null,
      });
    expect(() => entryWithLabel(fromByteArray(new Uint8Array(41)))).not.toThrow();
    expect(() => entryWithLabel(label)).toThrow("invalid_signed_body");
  });

  it("does not seal to a key nobody can use", () => {
    const seal = (edit: (key: Uint8Array) => void) => () => {
      const key = Uint8Array.from(keys.kemPublicKey);
      edit(key);
      return sealEpochKey(key, new Uint8Array(32), context);
    };
    expect(seal(() => undefined)).not.toThrow();
    // The first ML-KEM coefficient becomes 4095, over the modulus 3329.
    expect(
      seal((key) => {
        key[0] = 0xff;
        key[1]! |= 0x0f;
      }),
    ).toThrow("invalid_sealing_key");
    // u = 0 and u = 1 are of low order.
    expect(seal((key) => key.fill(0, -32))).toThrow("invalid_sealing_key");
    expect(
      seal((key) => {
        key.fill(0, -32);
        key[key.length - 32] = 1;
      }),
    ).toThrow("invalid_sealing_key");
  });

  it("refuses keys of another length", () => {
    const short = new Uint8Array(31);
    expect(() => sealEpochKey(keys.kemPublicKey, short, context)).toThrow(
      "invalid_v2_input_length",
    );
    expect(() =>
      sealEpochKey(keys.kemPublicKey.subarray(1), new Uint8Array(32), context),
    ).toThrow("invalid_v2_input_length");
    expect(() => buildRecoveryKeyId(short)).toThrow("invalid_v2_input_length");
    expect(() => deriveEpochSubkeys(short, new Uint8Array(16))).toThrow(
      "invalid_v2_input_length",
    );
    expect(() => deriveEpochSubkeys(new Uint8Array(32), short)).toThrow(
      "invalid_v2_input_length",
    );
  });
});
