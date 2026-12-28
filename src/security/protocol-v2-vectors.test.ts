import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToNumberLE, numberToBytesLE } from "@noble/curves/utils.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { mnemonicToSeedSync } from "@scure/bip39";
import { fromByteArray, toByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import {
  craftBackupEnvelope,
  type CraftedEnvelope,
  padSnapshot,
  signCraftedEnvelope,
} from "../test/craft-backup-envelope";
import {
  type BackupEnvelopeHeader,
  type BackupOpenFailure,
  type BackupParseFailure,
  type BackupRefusal,
  checkBackupEnvelope,
  openBackupEnvelope,
  parseBackupEnvelope,
  sealBackupEnvelope,
} from "./protocol-v2-backup-envelope";
import {
  type EpochKeyContext,
  hasCanonicalX25519Part,
  openEpochKey,
  sealEpochKey,
} from "./protocol-v2-epoch-seal";
import { hpkeXwingSeal } from "./protocol-v2-hpke";
import {
  buildRecoveryKeyId,
  createDeviceKeys,
  deriveEpochSubkeys,
  deriveRecoveryKeys,
  type ProtocolV2Keys,
} from "./protocol-v2-keys";
import {
  hashRegistryEntry,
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
  type RegistryEntryBody,
} from "./protocol-v2-signed-json";

// Vectors of protocol v2 (docs/security/test-vectors/README.md), read by other
// implementations too. OVUMCY_WRITE_CRYPTO_VECTORS=1 rewrites the file; a
// change that is not meant to break readers must leave it byte-identical.

jest.mock("expo-crypto", () => ({ getRandomBytes: jest.fn() }));

const VECTORS_PATH = join(
  __dirname,
  "../../docs/security/test-vectors/crypto-vectors.v2.json",
);

// Published BIP-39 reference vectors for entropy 0x7f * 16 and 0x80 * 16.
const FIRST_PHRASE =
  "legal winner thank year wave sausage worth useful legal winner thank yellow";
const SECOND_PHRASE =
  "letter advice cage absurd amount doctor acoustic avoid letter advice cage above";

const ZERO_HASH = "00".repeat(32);

function fixed(label: string, byteLength = 32): Uint8Array {
  const out = new Uint8Array(byteLength);
  let block = sha256(utf8ToBytes(`ovumcy-test-vector-v2|${label}`));
  for (let offset = 0; offset < byteLength; offset += 32) {
    out.set(block.subarray(0, Math.min(32, byteLength - offset)), offset);
    block = sha256(block);
  }
  return out;
}

function withRandom<T>(values: Uint8Array[], run: () => T): T {
  for (const value of values) {
    jest.mocked(getRandomBytes).mockReturnValueOnce(value);
  }
  return run();
}

function deviceKeys(name: string): ProtocolV2Keys {
  return withRandom(
    [fixed(`${name}-signing-seed`), fixed(`${name}-kem-seed`)],
    createDeviceKeys,
  );
}

const scopeId = fixed("scope-id", 16);
const deviceA = { id: fixed("device-a-id", 16), keys: deviceKeys("device-a") };
const deviceB = { id: fixed("device-b-id", 16), keys: deviceKeys("device-b") };
const firstRecovery = deriveRecoveryKeys(FIRST_PHRASE);
const secondRecovery = deriveRecoveryKeys(SECOND_PHRASE);
const secondEpochKey = fixed("epoch-key-2");

function describeKeys(keys: ProtocolV2Keys) {
  return {
    signingSeedHex: bytesToHex(keys.signingSeed),
    signingPublicKeyHex: bytesToHex(keys.signingPublicKey),
    kemSeedHex: bytesToHex(keys.kemSeed),
    kemPublicKeyHex: bytesToHex(keys.kemPublicKey),
  };
}

function recoveryKeysVector(id: string, phrase: string) {
  const keys = deriveRecoveryKeys(phrase);
  return {
    id,
    kind: "recovery_keys",
    phrase,
    bip39SeedHex: bytesToHex(mnemonicToSeedSync(phrase)),
    saltUtf8: "ovumcy/v2",
    signingInfoUtf8: "ovumcy/v2/recovery-sig",
    kemInfoUtf8: "ovumcy/v2/recovery-kem",
    ...describeKeys(keys),
    recoveryKeyIdHex: buildRecoveryKeyId(keys.kemPublicKey),
  };
}

function epochKeysVector() {
  const { blobKey, deviceLabelKey } = deriveEpochSubkeys(secondEpochKey, scopeId);
  return {
    id: "epoch-keys",
    kind: "epoch_keys",
    epochKeyHex: bytesToHex(secondEpochKey),
    scopeIdHex: bytesToHex(scopeId),
    blobInfoUtf8: "ovumcy/v2/blob",
    blobKeyHex: bytesToHex(blobKey),
    deviceLabelInfoUtf8: "ovumcy/v2/device-label",
    deviceLabelKeyHex: bytesToHex(deviceLabelKey),
  };
}

function listed(device: typeof deviceA, addedSeq: number, label: string): RegistryDevice {
  return {
    device_id: bytesToHex(device.id),
    sig_pk: bytesToHex(device.keys.signingPublicKey),
    kem_suite: 1,
    kem_pk: fromByteArray(device.keys.kemPublicKey),
    added_seq: addedSeq,
    label_ct: fromByteArray(fixed(label, 104)),
  };
}

function entryBody(
  recovery: ProtocolV2Keys,
  fields: Pick<
    RegistryEntryBody,
    "seq" | "prev" | "epoch" | "devices" | "signer" | "cosigner"
  >,
): RegistryEntryBody {
  return {
    format: 1,
    scope_id: bytesToHex(scopeId),
    min_protocol: 2,
    recovery_sig_pk: bytesToHex(recovery.signingPublicKey),
    recovery_kem_suite: 1,
    recovery_kem_pk: fromByteArray(recovery.kemPublicKey),
    revoked: [],
    ...fields,
  };
}

function registryVector(
  id: string,
  body: RegistryEntryBody,
  signer: ProtocolV2Keys,
  cosigner?: ProtocolV2Keys,
) {
  const bytes = encodeRegistryEntryBody(body);
  const entryHash = hashRegistryEntry(bytes);
  return {
    id,
    kind: "registry_entry",
    bodyUtf8: new TextDecoder().decode(bytes),
    entryHashHex: bytesToHex(entryHash),
    signedMessageHex: bytesToHex(
      concatBytes(utf8ToBytes("ovumcy/v2/registry-sig"), entryHash),
    ),
    signerPublicKeyHex: bytesToHex(signer.signingPublicKey),
    signatureHex: bytesToHex(signRegistryEntry(signer.signingSeed, bytes)),
    ...(cosigner && {
      cosignerPublicKeyHex: bytesToHex(cosigner.signingPublicKey),
      cosignatureHex: bytesToHex(signRegistryEntry(cosigner.signingSeed, bytes)),
    }),
  };
}

function registryVectors() {
  const genesis = registryVector(
    "registry-genesis",
    entryBody(firstRecovery, {
      seq: 0,
      prev: ZERO_HASH,
      epoch: 1,
      devices: [listed(deviceA, 0, "label-a-1")],
      signer: "recovery",
      cosigner: null,
    }),
    firstRecovery,
  );
  const added = registryVector(
    "registry-device-added",
    entryBody(firstRecovery, {
      seq: 1,
      prev: genesis.entryHashHex,
      epoch: 1,
      devices: [listed(deviceA, 0, "label-a-1"), listed(deviceB, 1, "label-b-1")],
      signer: bytesToHex(deviceA.id),
      cosigner: null,
    }),
    deviceA.keys,
  );
  const phraseChanged = registryVector(
    "registry-phrase-changed",
    entryBody(secondRecovery, {
      seq: 2,
      prev: added.entryHashHex,
      epoch: 2,
      devices: [listed(deviceA, 0, "label-a-2"), listed(deviceB, 1, "label-b-2")],
      signer: bytesToHex(deviceA.id),
      cosigner: "recovery",
    }),
    deviceA.keys,
    secondRecovery,
  );
  return [genesis, added, phraseChanged] as const;
}

function deliveryVector(
  id: string,
  registryHashHex: string,
  recipient: Uint8Array | "recovery",
  recipientKeys: ProtocolV2Keys,
) {
  const epoch = 2;
  const encapsulationRandom = fixed(`${id}-encapsulation`, 64);
  const sealed = withRandom([encapsulationRandom], () =>
    sealEpochKey(recipientKeys.kemPublicKey, secondEpochKey, {
      scopeId,
      epoch,
      registryHash: hexToBytes(registryHashHex),
      recipient,
    }),
  );
  const recipientId = recipient === "recovery" ? recipient : bytesToHex(recipient);
  const body = encodeEpochDeliveryBody({
    format: 1,
    scope_id: bytesToHex(scopeId),
    epoch,
    recipient_id: recipientId,
    registry_hash: registryHashHex,
    kem_suite: 1,
    enc: fromByteArray(sealed.enc),
    ct: fromByteArray(sealed.ct),
    sender_id: bytesToHex(deviceA.id),
  });
  const epochBytes = Uint8Array.of(0, 0, 0, epoch);
  return {
    id,
    kind: "epoch_delivery",
    recipientKemSeedHex: bytesToHex(recipientKeys.kemSeed),
    encapsulationRandomHex: bytesToHex(encapsulationRandom),
    infoHex: bytesToHex(
      recipient === "recovery"
        ? concatBytes(utf8ToBytes("ovumcy/v2/recovery-package"), scopeId, epochBytes)
        : concatBytes(
            utf8ToBytes("ovumcy/v2/epoch-delivery"),
            scopeId,
            epochBytes,
            recipient,
          ),
    ),
    aadHex: registryHashHex,
    epochKeyHex: bytesToHex(secondEpochKey),
    bodyUtf8: new TextDecoder().decode(body),
    signedMessageHex: bytesToHex(
      concatBytes(utf8ToBytes("ovumcy/v2/epoch-delivery-sig"), sha256(body)),
    ),
    signerPublicKeyHex: bytesToHex(deviceA.keys.signingPublicKey),
    signatureHex: bytesToHex(signEpochDelivery(deviceA.keys.signingSeed, body)),
  };
}

type OpenNegative = {
  id: string;
  kind: "epoch_delivery_open";
  against: string;
  change: Partial<{
    recipientKemSeedHex: string;
    scopeIdHex: string;
    epoch: number;
    recipientId: string;
    registryHashHex: string;
    kemSuite: number;
  }>;
  edit?: { part: "enc" | "ct"; op: "flip_low_bit" | "drop_last_byte"; index?: number };
};

function openNegatives(): OpenNegative[] {
  const against = "delivery-device-b";
  const kind = "epoch_delivery_open";
  return [
    { id: "open-with-another-device", kind, against, change: { recipientKemSeedHex: bytesToHex(deviceA.keys.kemSeed) } },
    { id: "open-with-the-recovery-key", kind, against, change: { recipientKemSeedHex: bytesToHex(secondRecovery.kemSeed) } },
    { id: "open-with-the-replaced-phrase", kind, against: "recovery-package", change: { recipientKemSeedHex: bytesToHex(firstRecovery.kemSeed) } },
    { id: "open-under-another-scope", kind, against, change: { scopeIdHex: bytesToHex(fixed("other-scope-id", 16)) } },
    { id: "open-under-another-epoch", kind, against, change: { epoch: 3 } },
    { id: "open-under-another-recipient-id", kind, against, change: { recipientId: bytesToHex(deviceA.id) } },
    { id: "open-a-delivery-as-the-recovery-package", kind, against, change: { recipientId: "recovery" } },
    { id: "open-under-another-registry-entry", kind, against, change: { registryHashHex: bytesToHex(fixed("other-registry-hash")) } },
    { id: "open-under-an-unknown-suite", kind, against, change: { kemSuite: 2 } },
    { id: "open-with-the-ml-kem-part-changed", kind, against, change: {}, edit: { part: "enc", op: "flip_low_bit", index: 0 } },
    { id: "open-with-the-x25519-part-changed", kind, against, change: {}, edit: { part: "enc", op: "flip_low_bit", index: 1088 } },
    { id: "open-with-the-ciphertext-changed", kind, against, change: {}, edit: { part: "ct", op: "flip_low_bit", index: 0 } },
    { id: "open-with-the-tag-changed", kind, against, change: {}, edit: { part: "ct", op: "flip_low_bit", index: 47 } },
    { id: "open-with-enc-cut", kind, against, change: {}, edit: { part: "enc", op: "drop_last_byte" } },
    { id: "open-with-ct-cut", kind, against, change: {}, edit: { part: "ct", op: "drop_last_byte" } },
  ];
}

type SignatureNegative = {
  id: string;
  kind: "signature";
  publicKeyHex: string;
  messageHex: string;
  signatureHex: string;
  note?: string;
};

const GO_ACCEPTS =
  "crypto/ed25519.Verify of the Go standard library accepts this one; a Go reader has to refuse the public key itself.";

function signatureNegatives(
  genesis: ReturnType<typeof registryVector>,
  delivery: ReturnType<typeof deliveryVector>,
): SignatureNegative[] {
  const kind = "signature";
  const order = ed25519.Point.Fn.ORDER;
  const publicKeyHex = genesis.signerPublicKeyHex;
  const messageHex = genesis.signedMessageHex;
  const r = genesis.signatureHex.slice(0, 64);
  const s = bytesToNumberLE(hexToBytes(genesis.signatureHex.slice(64)));
  const le = (value: bigint) => bytesToHex(numberToBytesLE(value, 32));

  // y = p + 1 and y = 1 both name the neutral point; only y = 1 is canonical.
  const neutral = `01${"00".repeat(31)}`;
  const neutralNonCanonical = `ee${"ff".repeat(30)}7f`;
  // With R neutral the equation holds for s = k * a.
  const { scalar } = ed25519.utils.getExtendedPublicKey(firstRecovery.signingSeed);
  const challenge = bytesToNumberLE(
    sha512(hexToBytes(neutralNonCanonical + publicKeyHex + messageHex)),
  );
  const base = bytesToHex(ed25519.Point.BASE.toBytes());

  return [
    { id: "signature-s-plus-order", kind, publicKeyHex, messageHex, signatureHex: r + le(s + order) },
    { id: "signature-non-canonical-r", kind, publicKeyHex, messageHex, signatureHex: neutralNonCanonical + le((challenge * scalar) % order) },
    { id: "signature-small-order-key", kind, publicKeyHex: neutral, messageHex, signatureHex: base + le(1n), note: GO_ACCEPTS },
    { id: "signature-non-canonical-key", kind, publicKeyHex: neutralNonCanonical, messageHex, signatureHex: base + le(1n), note: GO_ACCEPTS },
    { id: "signature-by-another-key", kind, publicKeyHex: bytesToHex(deviceB.keys.signingPublicKey), messageHex, signatureHex: genesis.signatureHex },
    {
      id: "signature-delivery-label-on-an-entry",
      kind,
      publicKeyHex: delivery.signerPublicKeyHex,
      messageHex: bytesToHex(
        concatBytes(
          utf8ToBytes("ovumcy/v2/registry-sig"),
          hexToBytes(delivery.signedMessageHex).subarray(-32),
        ),
      ),
      signatureHex: delivery.signatureHex,
    },
    { id: "signature-cut", kind, publicKeyHex, messageHex, signatureHex: genesis.signatureHex.slice(0, 126) },
  ];
}

type SealingKeyNegative = {
  id: string;
  kind: "sealing_key";
  kemPublicKeyHex: string;
  note: string;
};

const X25519_ACCEPTS =
  "X25519 accepts this one as a second encoding of another key; a reader has to compare the last 32 bytes itself.";

function sealingKeyNegatives(): SealingKeyNegative[] {
  const kind = "sealing_key";
  const topBitSet = Uint8Array.from(deviceB.keys.kemPublicKey);
  topBitSet[topBitSet.length - 1]! |= 0x80;
  // p + 9 is a second form of u = 9, the base point.
  const overPrime = Uint8Array.from(deviceB.keys.kemPublicKey);
  overPrime.set(numberToBytesLE(ed25519.Point.Fp.ORDER + 9n, 32), overPrime.length - 32);
  return [
    { id: "sealing-key-x25519-top-bit-set", kind, kemPublicKeyHex: bytesToHex(topBitSet), note: X25519_ACCEPTS },
    { id: "sealing-key-x25519-over-the-prime", kind, kemPublicKeyHex: bytesToHex(overPrime), note: X25519_ACCEPTS },
  ];
}

type BodyNegative = {
  id: string;
  kind: "signed_body";
  against: string;
  find: string;
  replace: string;
};

function bodyNegatives(
  genesis: ReturnType<typeof registryVector>,
  delivery: ReturnType<typeof deliveryVector>,
): BodyNegative[] {
  const kind = "signed_body";
  const entry = genesis.id;
  const scope = `"scope_id":"${bytesToHex(scopeId)}"`;
  const { ct, enc } = decodeEpochDeliveryBody(utf8ToBytes(delivery.bodyUtf8));
  const encEnd = `${enc.slice(-8)}",`;
  const slash = enc.indexOf("/");
  const aroundSlash = enc.slice(slash - 4, slash + 5);
  const keyStart = decodeRegistryEntryBody(
    utf8ToBytes(genesis.bodyUtf8),
  ).recovery_kem_pk.slice(0, 8);
  const edits: [string, string, string, string][] = [
    ["white-space-inside", delivery.id, `"format":1`, `"format": 1`],
    ["white-space-before", delivery.id, `{"format"`, ` {"format"`],
    ["line-end-after", delivery.id, `${bytesToHex(deviceA.id)}"}`, `${bytesToHex(deviceA.id)}"}\n`],
    ["byte-order-mark", delivery.id, `{"format"`, `\ufeff{"format"`],
    ["another-order", delivery.id, `"format":1,${scope}`, `${scope},"format":1`],
    ["another-order-in-a-device", entry, `"kem_suite":1,"kem_pk"`, `"kem_pk"`],
    ["repeated-member", delivery.id, `"format":1`, `"format":1,"format":1`],
    ["repeated-member-last-wins", delivery.id, `"epoch":2`, `"epoch":3,"epoch":2`],
    ["unknown-member", delivery.id, `"format":1`, `"format":1,"extra":0`],
    ["unknown-member-in-a-device", entry, `"added_seq":0`, `"added_seq":0,"extra":0`],
    ["prototype-member", delivery.id, `"format":1`, `"format":1,"__proto__":{}`],
    ["missing-member", delivery.id, `"format":1,`, ``],
    ["missing-cosigner", entry, `,"cosigner":null`, ``],
    ["unknown-format", delivery.id, `"format":1`, `"format":2`],
    ["unknown-kem-suite", delivery.id, `"kem_suite":1`, `"kem_suite":2`],
    ["unknown-recovery-suite", entry, `"recovery_kem_suite":1`, `"recovery_kem_suite":2`],
    ["lower-min-protocol", entry, `"min_protocol":2`, `"min_protocol":1`],
    ["higher-min-protocol", entry, `"min_protocol":2`, `"min_protocol":3`],
    ["number-as-text", delivery.id, `"epoch":2`, `"epoch":"2"`],
    ["fraction", delivery.id, `"epoch":2`, `"epoch":2.0`],
    ["exponent", delivery.id, `"epoch":2`, `"epoch":2e0`],
    ["negative-zero", entry, `"seq":0`, `"seq":-0`],
    ["negative-integer", entry, `"seq":0`, `"seq":-1`],
    ["integer-2-to-53", entry, `"seq":0`, `"seq":9007199254740992`],
    ["integer-2-to-53-plus-1", entry, `"seq":0`, `"seq":9007199254740993`],
    ["epoch-zero", delivery.id, `"epoch":2`, `"epoch":0`],
    ["epoch-over-u32", delivery.id, `"epoch":2`, `"epoch":4294967296`],
    ["uppercase-hex", delivery.id, bytesToHex(scopeId), bytesToHex(scopeId).toUpperCase()],
    ["short-id", delivery.id, bytesToHex(scopeId), bytesToHex(scopeId).slice(2)],
    ["escaped-text", delivery.id, `"scope_id"`, `"scope\\u005fid"`],
    ["base64-stray-bits", delivery.id, encEnd, withStrayBits(encEnd)],
    ["base64-without-padding", delivery.id, encEnd, encEnd.replace("==", "")],
    ["base64-url-alphabet", delivery.id, aroundSlash, aroundSlash.replace("/", "_")],
    ["base64-too-short", delivery.id, ct, fromByteArray(toByteArray(ct).subarray(0, 47))],
    ["base64-key-with-white-space", entry, keyStart, ` ${keyStart}`],
    ["unknown-cosigner", entry, `"cosigner":null`, `"cosigner":"${bytesToHex(deviceA.id)}"`],
    ["unknown-signer", entry, `"signer":"recovery"`, `"signer":"server"`],
    ["list-as-object", entry, `"revoked":[]`, `"revoked":{}`],
    ["not-json", delivery.id, `{"format"`, `"format"`],
  ];
  return edits.map(([id, against, find, replace]) => ({
    id: `body-${id}`,
    kind,
    against,
    find,
    replace,
  }));
}

/** 1120 bytes end in "==": the character before it carries four unused bits. */
function withStrayBits(encEnd: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const changed = alphabet.charAt(alphabet.indexOf(encEnd.charAt(5)) + 1);
  return `${encEnd.slice(0, 5)}${changed}${encEnd.slice(6)}`;
}

const BACKUP_SNAPSHOT = '{"schemaVersion":5,"note":"synthetic"}';
// 38 bytes and the length prefix are 42; the next Padmé step is 44.
const BACKUP_PADDED_LENGTH = 44;

function backupVector(
  id: string,
  author: typeof deviceA,
  counter: number,
  prevHead: Uint8Array,
) {
  const nonce = fixed(`${id}-nonce`, 24);
  const header: BackupEnvelopeHeader = {
    scopeId,
    epoch: 2,
    counter,
    registrySeq: 2,
    prevHead,
    authorId: author.id,
  };
  const { envelope, head } = withRandom([nonce], () =>
    sealBackupEnvelope({
      header,
      snapshot: utf8ToBytes(BACKUP_SNAPSHOT),
      epochKey: secondEpochKey,
      signingSeed: author.keys.signingSeed,
    }),
  );
  return {
    id,
    kind: "backup_envelope",
    epochKeyHex: bytesToHex(secondEpochKey),
    scopeIdHex: bytesToHex(scopeId),
    epoch: header.epoch,
    counter,
    registrySeq: header.registrySeq,
    prevHeadHex: bytesToHex(prevHead),
    authorIdHex: bytesToHex(author.id),
    nonceHex: bytesToHex(nonce),
    snapshotUtf8: BACKUP_SNAPSHOT,
    paddedLength: BACKUP_PADDED_LENGTH,
    envelopeHex: bytesToHex(envelope),
    headHex: bytesToHex(head),
    signedMessageHex: bytesToHex(concatBytes(utf8ToBytes("ovumcy/v2/blob-sig"), head)),
    signerPublicKeyHex: bytesToHex(author.keys.signingPublicKey),
  };
}

type BackupNegative = {
  id: string;
  kind: "backup_envelope";
  /** The newest backup the reader has verified before; null for none. */
  newestBackup: string | null;
  refusedAt: "parse" | "check" | "open";
  reason: BackupParseFailure | BackupRefusal | BackupOpenFailure;
  /** Whether the format, scope, epoch, author and signature alone show it. */
  publicCheckRefuses: boolean;
  envelopeHex: string;
};

/** Crafted without the writer, which refuses to make most of these. */
function backupNegatives(
  first: ReturnType<typeof backupVector>,
  second: ReturnType<typeof backupVector>,
): BackupNegative[] {
  const good = hexToBytes(second.envelopeHex);
  const { blobKey } = deriveEpochSubkeys(secondEpochKey, scopeId);
  const text = utf8ToBytes(BACKUP_SNAPSHOT);
  const seedB = deviceB.keys.signingSeed;
  const zeros = new Uint8Array(32);
  const craft = (change: Partial<CraftedEnvelope>) =>
    craftBackupEnvelope({
      scopeId,
      epoch: 2,
      counter: 2n,
      registrySeq: 2n,
      prevHead: hexToBytes(first.headHex),
      authorId: deviceB.id,
      nonce: hexToBytes(second.nonceHex),
      padded: padSnapshot(text, BACKUP_PADDED_LENGTH),
      blobKey,
      signingSeed: seedB,
      ...change,
    });
  const flip = (index: number) => {
    const bytes = Uint8Array.from(good);
    bytes[index < 0 ? bytes.length + index : index]! ^= 1;
    return bytes;
  };
  const paddingSet = padSnapshot(text, BACKUP_PADDED_LENGTH);
  paddingSet[BACKUP_PADDED_LENGTH - 1] = 1;
  const signedAgain = signCraftedEnvelope(
    Uint8Array.from(good.subarray(0, -64), (byte, index) => (index === 29 ? 3 : byte)),
    seedB,
  );

  const otherScope = fixed("other-scope-id", 16);
  type Case = [string, BackupNegative["reason"], boolean, Uint8Array, (string | null)?];
  const at = (refusedAt: BackupNegative["refusedAt"], cases: Case[]) =>
    cases.map(
      ([id, reason, publicCheckRefuses, envelope, newestBackup = first.id]): BackupNegative => ({
        id: `backup-${id}`,
        kind: "backup_envelope",
        newestBackup,
        refusedAt,
        reason,
        publicCheckRefuses,
        envelopeHex: bytesToHex(envelope),
      }),
    );

  return [
    ...at("parse", [
      ["unknown-format", "unsupported", true, craft({ format: 6 })],
      ["unknown-suite", "unsupported", true, craft({ suite: 2 })],
      ["below-the-smallest-size", "malformed", true, good.subarray(0, 193)],
      ["epoch-zero", "malformed", true, craft({ epoch: 0 })],
      ["counter-zero", "malformed", true, craft({ counter: 0n, prevHead: zeros })],
      ["counter-2-to-53", "malformed", false, craft({ counter: 2n ** 53n })],
      ["registry-seq-2-to-53", "malformed", false, craft({ registrySeq: 2n ** 53n })],
      ["first-with-a-predecessor", "malformed", false, craft({ counter: 1n }), null],
      ["later-without-a-predecessor", "malformed", false, craft({ prevHead: zeros })],
    ]),
    ...at("check", [
      ["scope-changed", "bad_signature", true, flip(2)],
      ["epoch-changed", "bad_signature", true, flip(21)],
      ["counter-changed", "bad_signature", true, flip(29)],
      ["registry-seq-changed", "bad_signature", true, flip(37)],
      ["prev-head-changed", "bad_signature", true, flip(38)],
      ["nonce-changed", "bad_signature", true, flip(86)],
      ["ciphertext-changed", "bad_signature", true, flip(110)],
      ["tag-changed", "bad_signature", true, flip(-65)],
      ["signature-changed", "bad_signature", true, flip(-1)],
      ["cut", "bad_signature", true, good.subarray(0, -1)],
      ["trailing-byte", "bad_signature", true, concatBytes(good, Uint8Array.of(0))],
      ["another-listed-author", "bad_signature", true, craft({ authorId: deviceA.id })],
      ["signed-as-a-checkpoint", "bad_signature", true, craft({ signatureLabel: "ovumcy/v2/checkpoint-sig" })],
      ["unlisted-author", "unknown_author", true, craft({ authorId: fixed("device-c-id", 16) })],
      ["another-scope", "foreign_scope", true, craft({ scopeId: otherScope })],
      ["earlier-epoch", "superseded_epoch", true, craft({ epoch: 1 })],
      ["later-epoch", "registry_behind", true, craft({ epoch: 3 })],
      ["later-registry-entry", "registry_behind", false, craft({ registrySeq: 3n })],
      ["earlier-registry-entry", "stale_author", false, craft({ registrySeq: 1n })],
      ["older-counter", "rollback", false, hexToBytes(first.envelopeHex), second.id],
      ["same-counter-another-head", "diverged", false, craft({ nonce: fixed("other-nonce", 24) }), second.id],
      ["another-predecessor", "diverged", false, craft({ prevHead: fixed("other-head") })],
    ]),
    ...at("open", [
      ["sealed-under-another-key", "not_opened", false, craft({ blobKey: fixed("other-blob-key") })],
      ["header-changed-and-signed-again", "not_opened", false, signedAgain],
      ["padding-not-zero", "bad_padding", false, craft({ padded: paddingSet })],
      ["padding-of-another-step", "bad_padding", false, craft({ padded: padSnapshot(text, 46) })],
      ["no-padding", "bad_padding", false, craft({ padded: padSnapshot(text, 42) })],
      ["length-past-the-end", "bad_padding", false, craft({ padded: padSnapshot(text, BACKUP_PADDED_LENGTH, 41) })],
      ["largest-length", "bad_padding", false, craft({ padded: padSnapshot(text, BACKUP_PADDED_LENGTH, 0xffffffff) })],
    ]),
  ];
}

function buildFile() {
  const backupFirst = backupVector("backup-first", deviceA, 1, new Uint8Array(32));
  const backupSecond = backupVector("backup-second", deviceB, 2, hexToBytes(backupFirst.headHex));
  const [genesis, added, phraseChanged] = registryVectors();
  const deliveryToA = deliveryVector("delivery-device-a", phraseChanged.entryHashHex, deviceA.id, deviceA.keys);
  const deliveryToB = deliveryVector("delivery-device-b", phraseChanged.entryHashHex, deviceB.id, deviceB.keys);
  const recoveryPackage = deliveryVector("recovery-package", phraseChanged.entryHashHex, "recovery", secondRecovery);

  return {
    format: "ovumcy-crypto-test-vectors",
    version: 2,
    synthetic: true,
    madeBy:
      "src/security/protocol-v2-vectors.test.ts in ovumcy/ovumcy-app with OVUMCY_WRITE_CRYPTO_VECTORS=1. Seeds, ids and random bytes are SHA-256 chains over fixed labels; the phrases are published BIP-39 vectors. Do not edit a copy by hand.",
    suite: {
      kemSuite: 1,
      kem: "X-Wing, draft-connolly-cfrg-xwing-kem-11",
      kemId: 0x647a,
      kdfId: 1,
      aeadId: 3,
    },
    vectors: [
      recoveryKeysVector("recovery-keys-first-phrase", FIRST_PHRASE),
      recoveryKeysVector("recovery-keys-second-phrase", SECOND_PHRASE),
      { id: "device-a", kind: "device_keys", deviceIdHex: bytesToHex(deviceA.id), ...describeKeys(deviceA.keys) },
      { id: "device-b", kind: "device_keys", deviceIdHex: bytesToHex(deviceB.id), ...describeKeys(deviceB.keys) },
      epochKeysVector(),
      genesis,
      added,
      phraseChanged,
      deliveryToA,
      deliveryToB,
      recoveryPackage,
      backupFirst,
      backupSecond,
    ],
    negative: [
      ...openNegatives(),
      ...signatureNegatives(genesis, deliveryToB),
      ...sealingKeyNegatives(),
      ...bodyNegatives(genesis, deliveryToB),
      ...backupNegatives(backupFirst, backupSecond),
    ],
  };
}

const built = buildFile();
const deliveries = built.vectors.filter(
  (vector): vector is ReturnType<typeof deliveryVector> =>
    vector.kind === "epoch_delivery",
);
const entries = built.vectors.filter(
  (vector): vector is ReturnType<typeof registryVector> =>
    vector.kind === "registry_entry",
);

const backups = built.vectors.filter(
  (vector): vector is ReturnType<typeof backupVector> =>
    vector.kind === "backup_envelope",
);

/** Reads as a device whose newest registry entry is `registry-phrase-changed`. */
function readBackup(envelopeHex: string, newestBackup: string | null) {
  const parsed = parseBackupEnvelope(hexToBytes(envelopeHex));
  if (!parsed.ok) {
    return { refusedAt: "parse", reason: parsed.reason };
  }
  const entry = decodeRegistryEntryBody(utf8ToBytes(entries[2]!.bodyUtf8));
  const author = entry.devices.find(
    ({ device_id }) => device_id === bytesToHex(parsed.envelope.authorId),
  );
  const newest = backups.find(({ id }) => id === newestBackup);
  const accepted = checkBackupEnvelope(parsed.envelope, {
    scopeId: hexToBytes(entry.scope_id),
    registrySeq: entry.seq,
    epoch: entry.epoch,
    authorSigningKey: author ? hexToBytes(author.sig_pk) : null,
    newestBackup: newest ? { ...newest, head: hexToBytes(newest.headHex) } : null,
  });
  if (!accepted.ok) {
    return { refusedAt: "check", reason: accepted.reason };
  }
  const opened = openBackupEnvelope(accepted.envelope, secondEpochKey);
  return opened.ok
    ? { snapshotUtf8: new TextDecoder().decode(opened.snapshot) }
    : { refusedAt: "open", reason: opened.reason };
}

/** What a server can check: it has no epoch key and no history of a device. */
function passesPublicCheck(envelopeHex: string): boolean {
  const bytes = hexToBytes(envelopeHex);
  const entry = decodeRegistryEntryBody(utf8ToBytes(entries[2]!.bodyUtf8));
  const author = entry.devices.find(({ device_id }) => device_id === envelopeHex.slice(140, 172));
  if (bytes.length < 194 || author === undefined) {
    return false;
  }
  const head = sha256(
    concatBytes(
      utf8ToBytes("ovumcy/v2/head"),
      bytes.subarray(0, 110),
      sha256(bytes.subarray(110, -64)),
    ),
  );
  return (
    envelopeHex.startsWith(`0501${entry.scope_id}${entry.epoch.toString(16).padStart(8, "0")}`) &&
    envelopeHex.slice(44, 60) !== "0".repeat(16) &&
    verifyEd25519Strict(
      hexToBytes(author.sig_pk),
      concatBytes(utf8ToBytes("ovumcy/v2/blob-sig"), head),
      bytes.subarray(-64),
    )
  );
}

function openDelivery(
  vector: ReturnType<typeof deliveryVector>,
  negative?: OpenNegative,
): Uint8Array {
  const body = decodeEpochDeliveryBody(utf8ToBytes(vector.bodyUtf8));
  const change = negative?.change ?? {};
  const recipientId = change.recipientId ?? body.recipient_id;
  const parts = { enc: toByteArray(body.enc), ct: toByteArray(body.ct) };
  if (negative?.edit) {
    const { part, op, index = 0 } = negative.edit;
    const bytes = parts[part];
    if (op === "flip_low_bit") {
      bytes[index]! ^= 1;
    } else {
      parts[part] = bytes.subarray(0, -1);
    }
  }
  const context: EpochKeyContext = {
    scopeId: hexToBytes(change.scopeIdHex ?? body.scope_id),
    epoch: change.epoch ?? body.epoch,
    registryHash: hexToBytes(change.registryHashHex ?? body.registry_hash),
    recipient: recipientId === "recovery" ? recipientId : hexToBytes(recipientId),
  };
  return openEpochKey(
    hexToBytes(change.recipientKemSeedHex ?? vector.recipientKemSeedHex),
    { kemSuite: change.kemSuite ?? body.kem_suite, ...parts },
    context,
  );
}

describe("protocol v2 vectors", () => {
  it("the app reproduces the published file byte for byte", () => {
    const text = `${JSON.stringify(built, null, 1)}\n`;
    if (process.env.OVUMCY_WRITE_CRYPTO_VECTORS === "1") {
      writeFileSync(VECTORS_PATH, text);
    }
    expect(readFileSync(VECTORS_PATH, "utf8")).toBe(text);
  });

  it.each(entries.map((vector) => [vector.id, vector] as const))(
    "%s decodes and its signatures verify",
    (_id, vector) => {
      const body = utf8ToBytes(vector.bodyUtf8);
      expect(encodeRegistryEntryBody(decodeRegistryEntryBody(body))).toEqual(body);
      expect(
        verifyRegistryEntrySignature(
          hexToBytes(vector.signerPublicKeyHex),
          body,
          hexToBytes(vector.signatureHex),
        ),
      ).toBe(true);
      expect(
        verifyEd25519Strict(
          hexToBytes(vector.signerPublicKeyHex),
          hexToBytes(vector.signedMessageHex),
          hexToBytes(vector.signatureHex),
        ),
      ).toBe(true);
      if (vector.cosignatureHex !== undefined) {
        expect(
          verifyRegistryEntrySignature(
            secondRecovery.signingPublicKey,
            body,
            hexToBytes(vector.cosignatureHex),
          ),
        ).toBe(true);
      }
    },
  );

  it.each(deliveries.map((vector) => [vector.id, vector] as const))(
    "%s verifies and opens for its recipient",
    (_id, vector) => {
      const body = utf8ToBytes(vector.bodyUtf8);
      expect(
        verifyEpochDeliverySignature(
          hexToBytes(vector.signerPublicKeyHex),
          body,
          hexToBytes(vector.signatureHex),
        ),
      ).toBe(true);
      expect(bytesToHex(openDelivery(vector))).toBe(vector.epochKeyHex);
    },
  );

  it.each(backups.map((vector) => [vector.id, vector] as const))(
    "%s reads after the backup before it, and matches a second writer",
    (_id, vector) => {
      const before = vector.counter === 1 ? null : "backup-first";
      expect(readBackup(vector.envelopeHex, before)).toEqual({
        snapshotUtf8: vector.snapshotUtf8,
      });
      const author = vector.authorIdHex === bytesToHex(deviceA.id) ? deviceA : deviceB;
      const crafted = craftBackupEnvelope({
        scopeId: hexToBytes(vector.scopeIdHex),
        epoch: vector.epoch,
        counter: BigInt(vector.counter),
        registrySeq: BigInt(vector.registrySeq),
        prevHead: hexToBytes(vector.prevHeadHex),
        authorId: author.id,
        nonce: hexToBytes(vector.nonceHex),
        padded: padSnapshot(utf8ToBytes(vector.snapshotUtf8), vector.paddedLength),
        blobKey: deriveEpochSubkeys(secondEpochKey, scopeId).blobKey,
        signingSeed: author.keys.signingSeed,
      });
      expect(bytesToHex(crafted)).toBe(vector.envelopeHex);
      expect(
        verifyEd25519Strict(
          hexToBytes(vector.signerPublicKeyHex),
          hexToBytes(vector.signedMessageHex),
          hexToBytes(vector.envelopeHex).subarray(-64),
        ),
      ).toBe(true);
    },
  );

  const negatives = built.negative;

  it.each(
    negatives
      .filter((item): item is BackupNegative => item.kind === "backup_envelope")
      .map((item) => [item.id, item] as const),
  )("%s is refused, with its own reason", (_id, item) => {
    expect(readBackup(item.envelopeHex, item.newestBackup)).toEqual({
      refusedAt: item.refusedAt,
      reason: item.reason,
    });
    expect(passesPublicCheck(item.envelopeHex)).toBe(!item.publicCheckRefuses);
  });

  it.each(backups.map((vector) => [vector.id, vector.envelopeHex] as const))(
    "%s passes a check without the epoch key",
    (_id, envelopeHex) => {
      expect(passesPublicCheck(envelopeHex)).toBe(true);
    },
  );

  it.each(
    negatives
      .filter((item): item is OpenNegative => item.kind === "epoch_delivery_open")
      .map((item) => [item.id, item] as const),
  )("%s is refused", (_id, item) => {
    const vector = deliveries.find(({ id }) => id === item.against);
    expect(vector).toBeDefined();
    expect(() => openDelivery(vector!, item)).toThrow("epoch_key_not_opened");
  });

  it.each(
    negatives
      .filter((item): item is SignatureNegative => item.kind === "signature")
      .map((item) => [item.id, item] as const),
  )("%s is refused", (_id, item) => {
    expect(
      verifyEd25519Strict(
        hexToBytes(item.publicKeyHex),
        hexToBytes(item.messageHex),
        hexToBytes(item.signatureHex),
      ),
    ).toBe(false);
  });

  it.each(
    negatives
      .filter((item): item is SealingKeyNegative => item.kind === "sealing_key")
      .map((item) => [item.id, item] as const),
  )("%s is refused, though the library seals to it", (_id, item) => {
    const publicKey = hexToBytes(item.kemPublicKeyHex);
    const registryHash = new Uint8Array(32);
    const random = fixed("sealing-key-encapsulation", 64);

    expect(hasCanonicalX25519Part(publicKey)).toBe(false);
    expect(() =>
      sealEpochKey(publicKey, secondEpochKey, {
        scopeId,
        epoch: 2,
        registryHash,
        recipient: deviceB.id,
      }),
    ).toThrow("invalid_sealing_key");
    expect(() =>
      withRandom([random], () =>
        hpkeXwingSeal(publicKey, scopeId, registryHash, secondEpochKey),
      ),
    ).not.toThrow();
  });

  it.each(
    negatives
      .filter((item): item is BodyNegative => item.kind === "signed_body")
      .map((item) => [item.id, item] as const),
  )("%s is refused", (_id, item) => {
    const vector = [...entries, ...deliveries].find(({ id }) => id === item.against);
    expect(vector).toBeDefined();
    expect(vector!.bodyUtf8).toContain(item.find);
    const changed = utf8ToBytes(vector!.bodyUtf8.replace(item.find, () => item.replace));
    const decode =
      vector!.kind === "registry_entry" ? decodeRegistryEntryBody : decodeEpochDeliveryBody;
    expect(() => decode(changed)).toThrow("invalid_signed_body");
  });
});
