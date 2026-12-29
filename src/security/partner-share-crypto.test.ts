import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { toByteArray } from "base64-js";

import {
  INITIAL_GENERATION,
  PARTNER_SHARE_SCHEMA_VERSION,
  type PartnerSharedProjectionEnvelope,
  type PartnerSharedProjectionPayload,
} from "../models/partner-share";

import { buildPartnerSharedReadState } from "../services/partner-shared-projection-service";
import {
  MANAGED_PARTNER_PROJECTION_MAX_BODY_BYTES,
  MANAGED_PARTNER_PROJECTION_MAX_CIPHERTEXT_BYTES,
} from "../sync/managed-cloud-api-client";
import { decryptPayload } from "./payload-crypto";
import {
  decryptPartnerSharedProjection,
  deriveGrantSubkeyHex,
  derivePartnerShareKeyHex,
  encryptPartnerSharedProjection,
} from "./partner-share-crypto";

const INVITE_SECRET_HEX = "11".repeat(32);

describe("derivePartnerShareKeyHex", () => {
  it("rejects tokens shorter than the entropy floor", () => {
    for (const token of ["", "ab", "a".repeat(21)]) {
      expect(() => derivePartnerShareKeyHex(token, INVITE_SECRET_HEX)).toThrow(
        "invalid_partner_invite",
      );
    }
  });

  it("rejects tokens that only become non-empty after trim and still fall under the floor", () => {
    for (const token of ["   ", `   ${"a".repeat(21)}   `]) {
      expect(() => derivePartnerShareKeyHex(token, INVITE_SECRET_HEX)).toThrow(
        "invalid_partner_invite",
      );
    }
  });

  it("refuses to derive without a well-formed invite secret", () => {
    const token = "a".repeat(22);
    for (const secret of [
      "",
      "11".repeat(31),
      "11".repeat(33),
      "AB".repeat(32),
      `${"11".repeat(31)}zz`,
      ` ${"11".repeat(32)}`,
    ]) {
      expect(() => derivePartnerShareKeyHex(token, secret)).toThrow(
        "invalid_partner_invite",
      );
    }
  });

  it("matches the documented key schedule (HKDF-SHA256 over the invite secret, token-bound info)", () => {
    expect(derivePartnerShareKeyHex("a".repeat(22), INVITE_SECRET_HEX)).toBe(
      "cf22bc2ded2168f72f2525a250a4f7a18dad71d837f4a4684c70e4042267ab19",
    );
  });

  it("derives a deterministic 32-byte hex key", () => {
    const token = "a".repeat(22);
    const first = derivePartnerShareKeyHex(token, INVITE_SECRET_HEX);
    const second = derivePartnerShareKeyHex(token, INVITE_SECRET_HEX);

    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  it("produces distinct keys for distinct tokens under the same secret", () => {
    const first = derivePartnerShareKeyHex("a".repeat(22), INVITE_SECRET_HEX);
    const second = derivePartnerShareKeyHex(
      `${"a".repeat(21)}b`,
      INVITE_SECRET_HEX,
    );

    expect(first).not.toBe(second);
  });

  it("the token alone does not determine the key: a different secret yields a different key", () => {
    const token = "a".repeat(22);
    expect(derivePartnerShareKeyHex(token, INVITE_SECRET_HEX)).not.toBe(
      derivePartnerShareKeyHex(token, "22".repeat(32)),
    );
  });
});

describe("deriveGrantSubkeyHex", () => {
  const inviteKeyHex = derivePartnerShareKeyHex("a".repeat(22), INVITE_SECRET_HEX);
  const baseContext = {
    grantID: "grant-1",
    ownerAccountID: "owner-1",
    sourceInviteID: "invite-1",
  };

  it("derives a deterministic 32-byte hex key for valid inputs", () => {
    const first = deriveGrantSubkeyHex(inviteKeyHex, baseContext);
    const second = deriveGrantSubkeyHex(inviteKeyHex, baseContext);

    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rotates away from K_invite — K_grant must differ", () => {
    // The whole point of the rotation step is that an observer of the invite
    // token cannot decrypt anything uploaded after accept. Equal output would
    // mean the rotation is a no-op.
    expect(deriveGrantSubkeyHex(inviteKeyHex, baseContext)).not.toBe(
      inviteKeyHex,
    );
  });

  it("produces distinct keys when grantID, ownerAccountID, or sourceInviteID change", () => {
    const base = deriveGrantSubkeyHex(inviteKeyHex, baseContext);
    const otherGrant = deriveGrantSubkeyHex(inviteKeyHex, {
      ...baseContext,
      grantID: "grant-2",
    });
    const otherOwner = deriveGrantSubkeyHex(inviteKeyHex, {
      ...baseContext,
      ownerAccountID: "owner-2",
    });
    const otherInvite = deriveGrantSubkeyHex(inviteKeyHex, {
      ...baseContext,
      sourceInviteID: "invite-2",
    });

    expect(new Set([base, otherGrant, otherOwner, otherInvite]).size).toBe(4);
  });

  it("rejects an invite key that does not match the 32-byte hex shape", () => {
    expect(() => deriveGrantSubkeyHex("", baseContext)).toThrow(
      "invalid_partner_invite",
    );
    expect(() => deriveGrantSubkeyHex("zz".repeat(32), baseContext)).toThrow(
      "invalid_partner_invite",
    );
    expect(() => deriveGrantSubkeyHex("abc", baseContext)).toThrow(
      "invalid_partner_invite",
    );
  });

  it("rejects empty context fields rather than collapsing distinct grants to the same key", () => {
    expect(() =>
      deriveGrantSubkeyHex(inviteKeyHex, { ...baseContext, grantID: "" }),
    ).toThrow("invalid_partner_grant_context");
    expect(() =>
      deriveGrantSubkeyHex(inviteKeyHex, { ...baseContext, grantID: "   " }),
    ).toThrow("invalid_partner_grant_context");
    expect(() =>
      deriveGrantSubkeyHex(inviteKeyHex, {
        ...baseContext,
        ownerAccountID: "",
      }),
    ).toThrow("invalid_partner_grant_context");
    expect(() =>
      deriveGrantSubkeyHex(inviteKeyHex, {
        ...baseContext,
        sourceInviteID: "",
      }),
    ).toThrow("invalid_partner_grant_context");
  });
});

describe("encryptPartnerSharedProjection / decryptPartnerSharedProjection", () => {
  const keyHex = derivePartnerShareKeyHex("a".repeat(22), INVITE_SECRET_HEX);

  // The bytes under the cipher, padding included.
  function plaintextOf(envelope: PartnerSharedProjectionEnvelope): Uint8Array {
    return decryptPayload(
      keyHex,
      JSON.parse(new TextDecoder().decode(toByteArray(envelope.ciphertextBase64))),
      utf8ToBytes(
        `ovumcy-partner-share-v1|${envelope.grantID}|${envelope.accessLevel}|${envelope.schemaVersion}`,
      ),
    );
  }

  function buildPayload(
    overrides: Partial<PartnerSharedProjectionPayload> = {},
  ): PartnerSharedProjectionPayload {
    return {
      schemaVersion: PARTNER_SHARE_SCHEMA_VERSION,
      generatedAt: "2026-05-22T00:00:00.000Z",
      generation: INITIAL_GENERATION,
      accessLevel: "summary",
      ownerAccountID: "owner-1",
      grantID: "grant-1",
      profile: {
        ageGroup: "",
        cycleLength: 28,
        hideNotes: false,
        hideSexChip: false,
        irregularCycle: false,
        lastPeriodStart: "2026-04-01",
        periodLength: 5,
        temperatureUnit: "c",
        trackBBT: false,
        trackCervicalMucus: false,
        unpredictableCycle: false,
      },
      dayLogs: [],
      symptomRecords: [],
      ...overrides,
    };
  }

  it("emits checksumSHA256 as exactly 64 lowercase hex characters, the form the projection PUT requires", () => {
    for (const generation of [1, 2, 3, 42, 1000]) {
      const envelope = encryptPartnerSharedProjection(keyHex, buildPayload({ generation }));
      expect(envelope.checksumSHA256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("does not emit a plain SHA-256 of the payload as the digest the server stores", () => {
    const payload = buildPayload();
    const envelope = encryptPartnerSharedProjection(keyHex, payload);

    expect(envelope.checksumSHA256).not.toBe(bytesToHex(sha256(plaintextOf(envelope))));
  });

  it("emits a digest that depends on the grant key", () => {
    const payload = buildPayload();
    const otherKeyHex = derivePartnerShareKeyHex("b".repeat(22), INVITE_SECRET_HEX);

    expect(encryptPartnerSharedProjection(keyHex, payload).checksumSHA256).toBe(
      encryptPartnerSharedProjection(keyHex, payload).checksumSHA256,
    );
    expect(encryptPartnerSharedProjection(keyHex, payload).checksumSHA256).not.toBe(
      encryptPartnerSharedProjection(otherKeyHex, payload).checksumSHA256,
    );
  });

  it("keys the digest with a subkey separate from the AEAD key", () => {
    const payload = buildPayload();
    const envelope = encryptPartnerSharedProjection(keyHex, payload);
    const aeadKeyedDigest = bytesToHex(
      hmac(sha256, hexToBytes(keyHex), plaintextOf(envelope)),
    );

    expect(envelope.checksumSHA256).not.toBe(aeadKeyedDigest);
  });

  describe("padding", () => {
    // The reader as it was before padding, kept as it stood.
    function previousReader(envelope: PartnerSharedProjectionEnvelope): unknown {
      const encodedPayload = plaintextOf(envelope);
      const digestKey = hkdf(
        sha256,
        hexToBytes(keyHex),
        utf8ToBytes("ovumcy-partner-share-digest-v1"),
        utf8ToBytes("ovumcy-partner-share-payload-digest-v1"),
        32,
      );
      if (bytesToHex(hmac(sha256, digestKey, encodedPayload)) !== envelope.checksumSHA256) {
        throw new Error("invalid_partner_projection");
      }
      return JSON.parse(new TextDecoder().decode(encodedPayload));
    }

    // A payload whose JSON takes exactly `size` bytes.
    function payloadOfSize(size: number): PartnerSharedProjectionPayload {
      const bare = JSON.stringify(buildPayload({ ownerAccountID: "" })).length;
      return buildPayload({ ownerAccountID: "o".repeat(size - bare) });
    }
    const paddedSizeOf = (size: number) =>
      plaintextOf(encryptPartnerSharedProjection(keyHex, payloadOfSize(size))).length;

    it("the reader from before padding opens a padded projection", () => {
      const payload = buildPayload();
      const envelope = encryptPartnerSharedProjection(keyHex, payload);

      expect(plaintextOf(envelope).length).toBeGreaterThan(JSON.stringify(payload).length);
      expect(previousReader(envelope)).toEqual(payload);
    });

    it("gives every payload of one step the same size", () => {
      const sizes = [700, 2000, 4096].map(
        (size) => encryptPartnerSharedProjection(keyHex, payloadOfSize(size)).ciphertextSize,
      );
      expect(new Set(sizes).size).toBe(1);
      expect(paddedSizeOf(4097)).toBe(8192);
      expect(paddedSizeOf(8192)).toBe(8192);
      expect(paddedSizeOf(512 * 1024 + 1)).toBe(760 * 1024);
    });

    it("never pads a payload over the upload limit", () => {
      const last = 760 * 1024;
      const envelope = encryptPartnerSharedProjection(keyHex, payloadOfSize(512 * 1024 + 1));
      const body = JSON.stringify({
        schema_version: envelope.schemaVersion,
        checksum_sha256: envelope.checksumSHA256,
        ciphertext_base64: envelope.ciphertextBase64,
        ciphertext_size: envelope.ciphertextSize,
        source_invite_id: "i".repeat(200),
      });
      expect(plaintextOf(envelope).length).toBe(last);
      expect(body.length).toBeLessThan(MANAGED_PARTNER_PROJECTION_MAX_BODY_BYTES);
      expect(envelope.ciphertextSize).toBeLessThan(
        MANAGED_PARTNER_PROJECTION_MAX_CIPHERTEXT_BYTES,
      );
      expect(paddedSizeOf(last + 1)).toBe(last + 1);
    });

    it("measures the payload in bytes, not characters", () => {
      const payload = buildPayload({ ownerAccountID: "ж".repeat(2000) });
      const envelope = encryptPartnerSharedProjection(keyHex, payload);

      expect(plaintextOf(envelope).length).toBe(8192);
      expect(previousReader(envelope)).toEqual(payload);
    });
  });

  it("refuses an envelope carrying a plain SHA-256 of the payload as its digest", () => {
    const envelope = encryptPartnerSharedProjection(keyHex, buildPayload());

    expect(() =>
      decryptPartnerSharedProjection(keyHex, {
        ...envelope,
        checksumSHA256: bytesToHex(sha256(plaintextOf(envelope))),
      }),
    ).toThrow("invalid_partner_projection");
  });

  it("rejects an envelope whose digest is not the keyed one", () => {
    const envelope = encryptPartnerSharedProjection(keyHex, buildPayload());

    for (const checksumSHA256 of ["0".repeat(64), "", envelope.checksumSHA256.slice(1)]) {
      expect(() =>
        decryptPartnerSharedProjection(keyHex, { ...envelope, checksumSHA256 }),
      ).toThrow("invalid_partner_projection");
    }
  });

  it("rejects a digest computed over another payload", () => {
    const envelope = encryptPartnerSharedProjection(keyHex, buildPayload());
    const other = encryptPartnerSharedProjection(keyHex, buildPayload({ generation: 9 }));

    expect(() =>
      decryptPartnerSharedProjection(keyHex, {
        ...envelope,
        checksumSHA256: other.checksumSHA256,
      }),
    ).toThrow("invalid_partner_projection");
  });

  it("keeps the AEAD bound to the grant context when the digest is valid", () => {
    const envelope = encryptPartnerSharedProjection(keyHex, buildPayload());

    expect(() =>
      decryptPartnerSharedProjection(keyHex, { ...envelope, accessLevel: "full" }),
    ).toThrow();
    expect(() =>
      decryptPartnerSharedProjection(keyHex, { ...envelope, grantID: "grant-2" }),
    ).toThrow();
  });

  it("preserves the generation counter across an encrypt/decrypt round-trip", () => {
    const payload = buildPayload({ generation: 7 });
    const envelope = encryptPartnerSharedProjection(keyHex, payload);
    const decrypted = decryptPartnerSharedProjection(keyHex, envelope);

    expect(decrypted.generation).toBe(7);
  });

  it("rejects a payload whose generation is below the floor (F5 defense-in-depth)", () => {
    for (const badGeneration of [0, -1, INITIAL_GENERATION - 1]) {
      const envelope = encryptPartnerSharedProjection(
        keyHex,
        buildPayload({ generation: badGeneration }),
      );
      expect(() => decryptPartnerSharedProjection(keyHex, envelope)).toThrow(
        "invalid_partner_projection",
      );
    }
  });

  it("rejects a payload whose generation is not an integer", () => {
    for (const badGeneration of [1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const envelope = encryptPartnerSharedProjection(
        keyHex,
        buildPayload({ generation: badGeneration }),
      );
      expect(() => decryptPartnerSharedProjection(keyHex, envelope)).toThrow(
        "invalid_partner_projection",
      );
    }
  });

  it("rejects a payload that is missing the generation field entirely", () => {
    const payload = buildPayload();
    const { generation: _generation, ...withoutGeneration } = payload;
    const envelope = encryptPartnerSharedProjection(
      keyHex,
      withoutGeneration as PartnerSharedProjectionPayload,
    );

    expect(() => decryptPartnerSharedProjection(keyHex, envelope)).toThrow(
      "invalid_partner_projection",
    );
  });

  it.each([
    ["a day log list that is not an array", { dayLogs: "2026-04-01" }],
    ["a day log without a date key", { dayLogs: [{ isPeriod: true, cycleStart: false }] }],
    ["a day log with a non-boolean period flag", { dayLogs: [{ date: "2026-04-01", isPeriod: "yes", cycleStart: false }] }],
    ["a day log with a non-boolean cycle-start flag", { dayLogs: [{ date: "2026-04-01", isPeriod: true, cycleStart: 1 }] }],
    ["a profile that is not an object", { profile: null }],
    ["a profile with a non-numeric cycle length", { profile: { cycleLength: "28" } }],
    ["a symptom list that is not an array", { symptomRecords: {} }],
    ["an unparseable generation instant", { generatedAt: "yesterday" }],
  ])("rejects an authenticated payload with %s", (_name, overrides) => {
    const envelope = encryptPartnerSharedProjection(
      keyHex,
      buildPayload(overrides as Partial<PartnerSharedProjectionPayload>),
    );

    expect(() => decryptPartnerSharedProjection(keyHex, envelope)).toThrow(
      "invalid_partner_projection",
    );
  });

  // Decided: a malformed optional field degrades to its neutral default (a
  // malformed symptom record is dropped) rather than refusing the payload, so
  // a buggy owner build never gives the partner the error screen.
  describe("malformed optional fields", () => {
    const goodDay = { date: "2026-04-01", isPeriod: true, cycleStart: true };

    function roundTrip(overrides: Partial<PartnerSharedProjectionPayload>) {
      const envelope = encryptPartnerSharedProjection(
        keyHex,
        buildPayload({ accessLevel: "full", ...overrides } as Partial<PartnerSharedProjectionPayload>),
      );
      return decryptPartnerSharedProjection(keyHex, {
        ...envelope,
      });
    }

    it.each([
      ["flow", { flow: 7 }, "flow", "none"],
      ["mood", { mood: "high" }, "mood", 0],
      ["sexActivity", { sexActivity: {} }, "sexActivity", "none"],
      ["bbt", { bbt: "36.6" }, "bbt", 0],
      ["cervicalMucus", { cervicalMucus: [] }, "cervicalMucus", "none"],
      ["lhTest", { lhTest: 1 }, "lhTest", "none"],
      ["pregnancyTest", { pregnancyTest: null }, "pregnancyTest", "none"],
      ["cycleFactorKeys", { cycleFactorKeys: "stress" }, "cycleFactorKeys", []],
      ["symptomIDs", { symptomIDs: 5 }, "symptomIDs", []],
      ["notes", { notes: { a: 1 } }, "notes", ""],
      ["isUncertain", { isUncertain: "yes" }, "isUncertain", false],
    ])("degrades a day log with a malformed %s", (_name, bad, key, expected) => {
      const result = roundTrip({
        dayLogs: [{ ...goodDay, ...bad }] as unknown as PartnerSharedProjectionPayload["dayLogs"],
      });

      expect(result.dayLogs).toHaveLength(1);
      expect((result.dayLogs[0] as Record<string, unknown>)[key]).toEqual(expected);
    });

    it("drops a key the projection builder never writes", () => {
      const result = roundTrip({
        dayLogs: [{ ...goodDay, weightKg: 70, extra: "x" }] as unknown as PartnerSharedProjectionPayload["dayLogs"],
      });

      expect(Object.keys(result.dayLogs[0] as object)).not.toContain("weightKg");
      expect(Object.keys(result.dayLogs[0] as object)).not.toContain("extra");
    });

    it.each([
      ["a symptom record that is not an object", 1],
      ["a symptom record with a numeric label", { id: "a", label: 3, isDefault: true }],
      ["a symptom record with a non-boolean isDefault", { id: "a", label: "A", isDefault: "y" }],
      ["a symptom record without an id", { label: "A", isDefault: true }],
    ])("drops %s and keeps the valid ones", (_name, bad) => {
      const good = { id: "b", label: "B", isDefault: false };
      const result = roundTrip({
        symptomRecords: [bad, good] as unknown as PartnerSharedProjectionPayload["symptomRecords"],
      });

      expect(result.symptomRecords).toEqual([good]);
    });

    it.each([
      ["temperatureUnit", { temperatureUnit: 3 }, "temperatureUnit", "c"],
      ["ageGroup", { ageGroup: false }, "ageGroup", ""],
      ["hideNotes", { hideNotes: "no" }, "hideNotes", false],
      ["hideSexChip", { hideSexChip: 1 }, "hideSexChip", false],
      ["trackBBT", { trackBBT: "yes" }, "trackBBT", false],
      ["trackCervicalMucus", { trackCervicalMucus: [] }, "trackCervicalMucus", false],
    ])("degrades a profile with a malformed %s", (_name, bad, key, expected) => {
      const base = buildPayload().profile;
      const result = roundTrip({
        profile: { ...base, ...bad } as unknown as PartnerSharedProjectionPayload["profile"],
      });

      expect((result.profile as Record<string, unknown>)[key]).toEqual(expected);
    });

    it("keeps the summary snapshot a summary payload carries", () => {
      const summarySnapshot = {
        asOfDate: "2026-05-22",
      } as unknown as NonNullable<PartnerSharedProjectionPayload["summarySnapshot"]>;
      const result = roundTrip({ accessLevel: "summary", summarySnapshot });

      expect(result.summarySnapshot).toEqual(summarySnapshot);
    });

    it("omits a malformed lastPeriodStart", () => {
      const base = buildPayload().profile;
      const result = roundTrip({
        profile: { ...base, lastPeriodStart: 20260401 } as unknown as PartnerSharedProjectionPayload["profile"],
      });

      expect(result.profile.lastPeriodStart).toBeUndefined();
    });

    it.each(["2026-99-99", "2026-02-30", "2026-13-01", "0000-00-00"])(
      "omits an impossible calendar lastPeriodStart (%s)",
      (impossible) => {
        const base = buildPayload().profile;
        const result = roundTrip({
          profile: { ...base, lastPeriodStart: impossible },
        });

        expect(result.profile.lastPeriodStart).toBeUndefined();
      },
    );

    it("keeps a real calendar lastPeriodStart, leap day included", () => {
      const base = buildPayload().profile;

      expect(
        roundTrip({ profile: { ...base, lastPeriodStart: "2028-02-29" } }).profile
          .lastPeriodStart,
      ).toBe("2028-02-29");
    });

    it.each(["2026-99-99", "2026-02-30", "2026-04-31"])(
      "rejects an authenticated payload with an impossible calendar day-log date (%s)",
      (impossible) => {
        const envelope = encryptPartnerSharedProjection(
          keyHex,
          buildPayload({
            dayLogs: [{ date: impossible, isPeriod: true, cycleStart: false }],
          } as Partial<PartnerSharedProjectionPayload>),
        );

        expect(() => decryptPartnerSharedProjection(keyHex, envelope)).toThrow(
          "invalid_partner_projection",
        );
      },
    );

    it("leaves the read state buildable from a payload carrying every malformed field", () => {
      const result = roundTrip({
        dayLogs: [
          {
            ...goodDay,
            flow: 7,
            mood: "x",
            bbt: "y",
            notes: {},
            symptomIDs: 5,
            cycleFactorKeys: 1,
          },
        ] as unknown as PartnerSharedProjectionPayload["dayLogs"],
        symptomRecords: [1, { id: 2 }] as unknown as PartnerSharedProjectionPayload["symptomRecords"],
      });

      expect(() =>
        buildPartnerSharedReadState(result, new Date("2026-05-23T00:00:00.000Z")),
      ).not.toThrow();
    });
  });

  it.each([
    ["plaintext that is not JSON", "{not json"],
    ["JSON that is not an object", "[]"],
  ])("rejects an authenticated payload carrying %s", (_name, plaintext) => {
    const stringify = jest.spyOn(JSON, "stringify").mockReturnValueOnce(plaintext);
    let envelope: ReturnType<typeof encryptPartnerSharedProjection>;
    try {
      envelope = encryptPartnerSharedProjection(keyHex, buildPayload());
    } finally {
      stringify.mockRestore();
    }

    expect(() => decryptPartnerSharedProjection(keyHex, envelope)).toThrow(
      "invalid_partner_projection",
    );
  });
});
