import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import {
  INITIAL_GENERATION,
  PARTNER_SHARE_SCHEMA_VERSION,
  type PartnerSharedProjectionPayload,
} from "../models/partner-share";
import {
  buildLocalDataAad,
  decryptLocalDataRecord,
  encryptLocalDataRecord,
} from "./local-data-crypto";
import {
  decryptPartnerSharedProjection,
  deriveGrantSubkeyHex,
  derivePartnerShareKeyHex,
  encryptPartnerSharedProjection,
} from "./partner-share-crypto";
import { decryptPayload, encryptPayload } from "./payload-crypto";
import {
  buildLegacySyncPayloadAad,
  buildLegacyV2SyncPayloadAad,
  buildSyncPayloadAad,
  decryptSyncSnapshotPayload,
  encryptSyncPayload,
  unwrapMasterKeyWithRecoveryPhrase,
  wrapMasterKeyWithRecoveryPhrase,
} from "./sync-crypto";

// Shared vectors for every on-device and on-the-wire cryptographic format
// (docs/security/test-vectors/README.md). Every key, nonce and value below is
// synthetic. OVUMCY_WRITE_CRYPTO_VECTORS=1 rewrites the file; a format change
// that is not meant to break readers must leave it byte-identical.

jest.mock("expo-crypto", () => ({ getRandomBytes: jest.fn() }));

const VECTORS_PATH = join(
  __dirname,
  "../../docs/security/test-vectors/crypto-vectors.v1.json",
);

const decoder = new TextDecoder();

function fixedHex(label: string, byteLength = 32): string {
  const out = new Uint8Array(byteLength);
  let block = sha256(utf8ToBytes(`ovumcy-test-vector|${label}`));
  for (let offset = 0; offset < byteLength; offset += 32) {
    out.set(block.slice(0, Math.min(32, byteLength - offset)), offset);
    block = sha256(block);
  }
  return bytesToHex(out);
}

function withNonce<T>(nonceHex: string, run: () => T): T {
  jest.mocked(getRandomBytes).mockReturnValueOnce(hexToBytes(nonceHex));
  return run();
}

// BIP-39 English reference vector for entropy 0x7f * 16 (published, synthetic).
const RECOVERY_PHRASE =
  "legal winner thank year wave sausage worth useful legal winner thank yellow";
const SNAPSHOT_SCHEMA_VERSION = 4;
const GENERATION = 1_766_102_400_000;
const LEGACY_DEVICE_ID = fixedHex("legacy-device-id", 16);

// The projection envelope from before padding, which every reader still opens.
// The app now adds trailing spaces to the payload and changes nothing else.
function sealUnpaddedProjection(
  grantKeyHex: string,
  payload: PartnerSharedProjectionPayload,
): ReturnType<typeof encryptPartnerSharedProjection> {
  const encodedPayload = utf8ToBytes(JSON.stringify(payload));
  const digestKey = hkdf(
    sha256,
    hexToBytes(grantKeyHex),
    utf8ToBytes("ovumcy-partner-share-digest-v1"),
    utf8ToBytes("ovumcy-partner-share-payload-digest-v1"),
    32,
  );
  const sealed = utf8ToBytes(
    JSON.stringify(
      encryptPayload(
        grantKeyHex,
        encodedPayload,
        utf8ToBytes(
          `ovumcy-partner-share-v1|${payload.grantID}|${payload.accessLevel}|${payload.schemaVersion}`,
        ),
      ),
    ),
  );
  return {
    accessLevel: payload.accessLevel,
    grantID: payload.grantID,
    generatedAt: payload.generatedAt,
    schemaVersion: payload.schemaVersion,
    checksumSHA256: bytesToHex(hmac(sha256, digestKey, encodedPayload)),
    ciphertextBase64: fromByteArray(sealed),
    ciphertextSize: sealed.byteLength,
  };
}

function blobOf(envelope: object): { ciphertextBase64: string; checksumSHA256: string } {
  const bytes = utf8ToBytes(JSON.stringify(envelope));
  return { ciphertextBase64: fromByteArray(bytes), checksumSHA256: bytesToHex(sha256(bytes)) };
}

function partnerPayload(): PartnerSharedProjectionPayload {
  return {
    schemaVersion: PARTNER_SHARE_SCHEMA_VERSION,
    generatedAt: "2026-12-19T00:00:00.000Z",
    generation: INITIAL_GENERATION,
    accessLevel: "summary",
    ownerAccountID: "vector-owner",
    grantID: "vector-grant",
    profile: {
      ageGroup: "",
      cycleLength: 28,
      hideNotes: false,
      hideSexChip: false,
      irregularCycle: false,
      lastPeriodStart: "2026-12-01",
      periodLength: 5,
      temperatureUnit: "c",
      trackBBT: false,
      trackCervicalMucus: false,
      unpredictableCycle: false,
    },
    dayLogs: [],
    symptomRecords: [],
  };
}

function buildVectors() {
  const payloadKey = fixedHex("payload-key");
  const payloadNonce = fixedHex("payload-nonce", 24);
  const payloadAad = "ovumcy-vector|payload";
  const payloadPlaintext = "synthetic payload for the AEAD vector";

  const localKey = fixedHex("local-data-key");
  const localNonce = fixedHex("local-data-nonce", 24);
  const localValue = { date: "2026-12-01", isPeriod: true, notes: "synthetic note" };

  const masterKey = fixedHex("master-key");
  const snapshotPlaintext = JSON.stringify({ schemaVersion: SNAPSHOT_SCHEMA_VERSION, vector: true });
  const syncNonces = {
    v3: fixedHex("sync-v3-nonce", 24),
    v2: fixedHex("sync-v2-nonce", 24),
    v1: fixedHex("sync-v1-nonce", 24),
  };
  const sealed = {
    v3: buildSyncPayloadAad(SNAPSHOT_SCHEMA_VERSION, GENERATION),
    v2: buildLegacyV2SyncPayloadAad(SNAPSHOT_SCHEMA_VERSION),
    v1: buildLegacySyncPayloadAad(LEGACY_DEVICE_ID),
  };
  const syncEnvelope = (key: keyof typeof sealed) =>
    withNonce(syncNonces[key], () =>
      encryptSyncPayload(masterKey, utf8ToBytes(snapshotPlaintext), sealed[key]),
    );

  const wrapNonce = fixedHex("recovery-wrap-nonce", 24);
  const inviteToken = "vector-invite-token-0000000001";
  const inviteSecret = fixedHex("partner-invite-secret");
  const inviteKey = derivePartnerShareKeyHex(inviteToken, inviteSecret);
  const grantContext = {
    grantID: "vector-grant",
    ownerAccountID: "vector-owner",
    sourceInviteID: "vector-invite",
  };
  const grantKey = deriveGrantSubkeyHex(inviteKey, grantContext);
  const partnerNonce = fixedHex("partner-share-nonce", 24);

  const vectors = [
    {
      id: "payload-aead",
      kind: "payload_aead" as const,
      keyHex: payloadKey,
      aadUtf8: payloadAad,
      plaintextUtf8: payloadPlaintext,
      envelope: withNonce(payloadNonce, () =>
        encryptPayload(payloadKey, utf8ToBytes(payloadPlaintext), utf8ToBytes(payloadAad)),
      ),
    },
    {
      id: "local-data-day-log",
      kind: "local_data" as const,
      keyHex: localKey,
      table: "day_logs",
      rowKey: "vector-row-key",
      aadUtf8: decoder.decode(buildLocalDataAad("day_logs", "vector-row-key")),
      value: localValue,
      stored: withNonce(localNonce, () =>
        encryptLocalDataRecord(localKey, localValue, buildLocalDataAad("day_logs", "vector-row-key")),
      ),
    },
    ...(["v3", "v2", "v1"] as const).map((key) => {
      const envelope = syncEnvelope(key);
      return {
        id: `sync-snapshot-${key}`,
        kind: "sync_snapshot" as const,
        masterKeyHex: masterKey,
        schemaVersion: SNAPSHOT_SCHEMA_VERSION,
        generation: GENERATION,
        localDeviceID: LEGACY_DEVICE_ID,
        aadUtf8: decoder.decode(sealed[key]),
        plaintextUtf8: snapshotPlaintext,
        expectedSealedGeneration: key === "v3" ? GENERATION : null,
        envelope,
        blob: blobOf(envelope),
      };
    }),
    {
      id: "recovery-wrap",
      kind: "recovery_wrap" as const,
      recoveryPhrase: RECOVERY_PHRASE,
      masterKeyHex: masterKey,
      wrappedKey: withNonce(wrapNonce, () =>
        wrapMasterKeyWithRecoveryPhrase(RECOVERY_PHRASE, masterKey),
      ),
    },
    {
      id: "partner-share",
      kind: "partner_share" as const,
      inviteToken,
      inviteSecretHex: inviteSecret,
      inviteKeyHex: inviteKey,
      grantContext,
      grantKeyHex: grantKey,
      payload: partnerPayload(),
      envelope: withNonce(partnerNonce, () => sealUnpaddedProjection(grantKey, partnerPayload())),
    },
  ];

  return {
    format: "ovumcy-crypto-test-vectors",
    version: 1,
    synthetic: true,
    vectors,
    negative: [
      { id: "payload-aead-flipped-byte", base: "payload-aead", mutation: "flip_last_ciphertext_byte" },
      { id: "local-data-other-row", base: "local-data-day-log", mutation: "row_key", value: "other-row-key" },
      { id: "sync-snapshot-v3-relabelled", base: "sync-snapshot-v3", mutation: "generation_plus_one" },
      { id: "sync-snapshot-v1-other-device", base: "sync-snapshot-v1", mutation: "local_device_id", value: fixedHex("other-device", 16) },
      { id: "recovery-wrap-other-phrase", base: "recovery-wrap", mutation: "recovery_phrase", value: "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", expectedError: "invalid_recovery_phrase" },
      { id: "partner-share-access-level", base: "partner-share", mutation: "access_level", value: "full" },
      { id: "partner-share-checksum", base: "partner-share", mutation: "checksum", value: "0".repeat(64), expectedError: "invalid_partner_projection" },
    ],
  };
}

type VectorFile = ReturnType<typeof buildVectors>;
type Vector = VectorFile["vectors"][number];

function byId<K extends Vector["kind"]>(file: VectorFile, id: string, kind: K) {
  const vector = file.vectors.find((entry) => entry.id === id);
  if (!vector || vector.kind !== kind) {
    throw new Error(`missing vector ${id}`);
  }
  return vector as Extract<Vector, { kind: K }>;
}

function flipLastHexByte(hex: string): string {
  const last = parseInt(hex.slice(-2), 16) ^ 0x01;
  return hex.slice(0, -2) + last.toString(16).padStart(2, "0");
}

function attemptNegative(file: VectorFile, entry: VectorFile["negative"][number]): () => unknown {
  switch (entry.mutation) {
    case "flip_last_ciphertext_byte": {
      const v = byId(file, entry.base, "payload_aead");
      return () =>
        decryptPayload(
          v.keyHex,
          { ...v.envelope, ciphertextHex: flipLastHexByte(v.envelope.ciphertextHex) },
          utf8ToBytes(v.aadUtf8),
        );
    }
    case "row_key": {
      const v = byId(file, entry.base, "local_data");
      return () =>
        decryptLocalDataRecord(v.keyHex, v.stored, buildLocalDataAad(v.table, entry.value!));
    }
    case "generation_plus_one": {
      const v = byId(file, entry.base, "sync_snapshot");
      return () =>
        decryptSyncSnapshotPayload(v.masterKeyHex, v.envelope, v.schemaVersion, v.generation + 1, v.localDeviceID);
    }
    case "local_device_id": {
      const v = byId(file, entry.base, "sync_snapshot");
      return () =>
        decryptSyncSnapshotPayload(v.masterKeyHex, v.envelope, v.schemaVersion, v.generation, entry.value!);
    }
    case "recovery_phrase": {
      const v = byId(file, entry.base, "recovery_wrap");
      return () => unwrapMasterKeyWithRecoveryPhrase(entry.value!, v.wrappedKey);
    }
    case "access_level": {
      const v = byId(file, entry.base, "partner_share");
      return () =>
        decryptPartnerSharedProjection(v.grantKeyHex, {
          ...v.envelope,
          accessLevel: entry.value as PartnerSharedProjectionPayload["accessLevel"],
        });
    }
    case "checksum": {
      const v = byId(file, entry.base, "partner_share");
      return () =>
        decryptPartnerSharedProjection(v.grantKeyHex, { ...v.envelope, checksumSHA256: entry.value! });
    }
    default:
      throw new Error(`unknown mutation ${entry.mutation}`);
  }
}

describe("shared cryptographic test vectors", () => {
  if (process.env.OVUMCY_WRITE_CRYPTO_VECTORS === "1") {
    it("writes the vector file", () => {
      writeFileSync(VECTORS_PATH, `${JSON.stringify(buildVectors(), null, 2)}\n`);
    });
    return;
  }

  const file = JSON.parse(readFileSync(VECTORS_PATH, "utf8")) as VectorFile;

  it("the app's encrypt paths reproduce every vector byte for byte", () => {
    expect(buildVectors()).toEqual(file);
  });

  it("a projection sealed now differs from its vector by trailing spaces only", () => {
    const vector = byId(file, "partner-share", "partner_share");
    const sealed = withNonce("00".repeat(24), () =>
      encryptPartnerSharedProjection(vector.grantKeyHex, vector.payload),
    );
    const aad = utf8ToBytes("ovumcy-partner-share-v1|vector-grant|summary|1");
    const plaintextOf = (ciphertextBase64: string) =>
      decoder.decode(
        decryptPayload(
          vector.grantKeyHex,
          JSON.parse(decoder.decode(toByteArray(ciphertextBase64))),
          aad,
        ),
      );
    expect(plaintextOf(sealed.ciphertextBase64)).toBe(
      plaintextOf(vector.envelope.ciphertextBase64).padEnd(4096, " "),
    );
  });

  it("the app's decrypt paths open every vector", () => {
    for (const vector of file.vectors) {
      switch (vector.kind) {
        case "payload_aead":
          expect(
            decoder.decode(decryptPayload(vector.keyHex, vector.envelope, utf8ToBytes(vector.aadUtf8))),
          ).toBe(vector.plaintextUtf8);
          break;
        case "local_data":
          expect(
            decryptLocalDataRecord(vector.keyHex, vector.stored, buildLocalDataAad(vector.table, vector.rowKey)),
          ).toEqual(vector.value);
          break;
        case "sync_snapshot": {
          const blobBytes = toByteArray(vector.blob.ciphertextBase64);
          expect(bytesToHex(sha256(blobBytes))).toBe(vector.blob.checksumSHA256);
          const opened = decryptSyncSnapshotPayload(
            vector.masterKeyHex,
            JSON.parse(decoder.decode(blobBytes)),
            vector.schemaVersion,
            vector.generation,
            vector.localDeviceID,
          );
          expect(decoder.decode(opened.payload)).toBe(vector.plaintextUtf8);
          expect(opened.sealedGeneration).toBe(vector.expectedSealedGeneration);
          break;
        }
        case "recovery_wrap":
          expect(unwrapMasterKeyWithRecoveryPhrase(vector.recoveryPhrase, vector.wrappedKey)).toBe(
            vector.masterKeyHex,
          );
          break;
        case "partner_share":
          expect(derivePartnerShareKeyHex(vector.inviteToken, vector.inviteSecretHex)).toBe(vector.inviteKeyHex);
          expect(deriveGrantSubkeyHex(vector.inviteKeyHex, vector.grantContext)).toBe(vector.grantKeyHex);
          expect(decryptPartnerSharedProjection(vector.grantKeyHex, vector.envelope)).toEqual(vector.payload);
          break;
      }
    }
  });

  it.each(file.negative.map((entry) => [entry.id, entry] as const))(
    "refuses the mutated vector %s",
    (_id, entry) => {
      const attempt = attemptNegative(file, entry);
      if ("expectedError" in entry && entry.expectedError) {
        expect(attempt).toThrow(entry.expectedError);
      } else {
        expect(attempt).toThrow();
      }
    },
  );
});
