import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToNumberLE, numberToBytesLE } from "@noble/curves/utils.js";
import { hkdf } from "@noble/hashes/hkdf.js";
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
import type { StoredDeviceKeys } from "./device-keys";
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
  type DeviceLabelContext,
  openDeviceLabel,
  sealDeviceLabel,
} from "./protocol-v2-device-label";
import {
  type EpochKeyContext,
  openEpochKey,
  sealEpochKey,
} from "./protocol-v2-epoch-seal";
import { hpkeXwingSeal } from "./protocol-v2-hpke";
import { openEpochDelivery, openRecoveryPackage } from "./protocol-v2-key-delivery";
import {
  buildRecoveryKeyId,
  commitToEpochKey,
  createDeviceKeys,
  deriveEpochSubkeys,
  deriveRecoveryKeys,
  type ProtocolV2Keys,
} from "./protocol-v2-keys";
import { isUsableSealingKey } from "./protocol-v2-public-keys";
import {
  continueRegistry,
  type RegistryRule,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "./protocol-v2-registry";
import {
  hashRegistryEntry,
  type PackageReplacement,
  signEpochDelivery,
  signPackageReplacement,
  signRegistryEntry,
  verifyEd25519Strict,
  verifyEpochDeliverySignature,
  verifyPackageReplacementSignature,
  verifyRegistryEntrySignature,
} from "./protocol-v2-signature";
import {
  decodeEpochDeliveryBody,
  decodeRegistryEntryBody,
  encodeEpochDeliveryBody,
  encodeRegistryEntryBody,
  readRegistryEntryBody,
  type RegistryDevice,
  type RegistryEntryBody,
} from "./protocol-v2-signed-json";
import { type SignedObject, writeSignedObject } from "./protocol-v2-signed-object";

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
const deviceC = { id: fixed("device-c-id", 16), keys: deviceKeys("device-c") };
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

/** The key of epoch 2 is `secondEpochKey`. */
function commitmentOf(epoch: number): string {
  return commitToEpochKey(fixed(`epoch-key-${epoch}`), scopeId, epoch);
}

function epochKeysVector() {
  const { blobKey, deviceLabelKey } = deriveEpochSubkeys(secondEpochKey, scopeId);
  return {
    id: "epoch-keys",
    kind: "epoch_keys",
    epochKeyHex: bytesToHex(secondEpochKey),
    scopeIdHex: bytesToHex(scopeId),
    epoch: 2,
    epochKeyCommitInfoHex: bytesToHex(
      concatBytes(utf8ToBytes("ovumcy/v2/epoch-key-commit"), Uint8Array.of(0, 0, 0, 2)),
    ),
    epochKeyCommitHex: commitmentOf(2),
    blobInfoUtf8: "ovumcy/v2/blob",
    blobKeyHex: bytesToHex(blobKey),
    deviceLabelInfoUtf8: "ovumcy/v2/device-label",
    deviceLabelKeyHex: bytesToHex(deviceLabelKey),
  };
}

function listed(device: typeof deviceA, label: string): RegistryDevice {
  return {
    device_id: bytesToHex(device.id),
    sig_pk: bytesToHex(device.keys.signingPublicKey),
    kem_suite: 1,
    kem_pk: fromByteArray(device.keys.kemPublicKey),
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
    epoch_key_commit: commitmentOf(fields.epoch),
    min_protocol: 2,
    recovery_sig_pk: bytesToHex(recovery.signingPublicKey),
    recovery_kem_suite: 1,
    recovery_kem_pk: fromByteArray(recovery.kemPublicKey),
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
      devices: [listed(deviceA, "label-a-1")],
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
      devices: [listed(deviceA, "label-a-1"), listed(deviceB, "label-b-1")],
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
      devices: [listed(deviceA, "label-a-2"), listed(deviceB, "label-b-2")],
      signer: bytesToHex(deviceA.id),
      cosigner: "recovery",
    }),
    deviceA.keys,
    secondRecovery,
  );
  const removed = registryVector(
    "registry-device-removed",
    entryBody(secondRecovery, {
      seq: 3,
      prev: phraseChanged.entryHashHex,
      epoch: 3,
      devices: [listed(deviceA, "label-a-3")],
      signer: bytesToHex(deviceA.id),
      cosigner: null,
    }),
    deviceA.keys,
  );
  return [genesis, added, phraseChanged, removed] as const;
}

/**
 * Four entries around `seq` 448, where the last places begin. The 446 before
 * them are left out, so a reader takes the first one as its newest entry.
 */
function lateRegistryVectors() {
  const late = (...input: Parameters<typeof registryVector>) => ({
    ...registryVector(...input),
    kind: "registry_late_entry",
  });
  const newRecovery = deviceKeys("late-recovery");
  const signedByA = { signer: bytesToHex(deviceA.id), cosigner: null };
  const start = late(
    "registry-late-446",
    entryBody(secondRecovery, {
      seq: 446,
      prev: bytesToHex(fixed("late-prev")),
      epoch: 4,
      devices: [listed(deviceA, "label-a-4"), listed(deviceB, "label-b-4")],
      ...signedByA,
    }),
    deviceA.keys,
  );
  const renamed = late(
    "registry-late-447-renamed",
    entryBody(secondRecovery, {
      seq: 447,
      prev: start.entryHashHex,
      epoch: 4,
      devices: [listed(deviceA, "label-a-4"), listed(deviceB, "label-b-new")],
      ...signedByA,
    }),
    deviceA.keys,
  );
  const removed = late(
    "registry-late-448-removed-and-phrase-changed",
    entryBody(newRecovery, {
      seq: 448,
      prev: renamed.entryHashHex,
      epoch: 5,
      devices: [listed(deviceA, "label-a-5")],
      signer: bytesToHex(deviceA.id),
      cosigner: "recovery",
    }),
    deviceA.keys,
    newRecovery,
  );
  const added = late(
    "registry-late-449-added-with-the-phrase",
    entryBody(newRecovery, {
      seq: 449,
      prev: removed.entryHashHex,
      epoch: 5,
      devices: [listed(deviceA, "label-a-5"), listed(deviceC, "label-c-5")],
      signer: "recovery",
      cosigner: null,
    }),
    newRecovery,
  );
  return [start, renamed, removed, added] as const;
}

const LABEL_PADDED_BYTES = 64;

function labelContext(device: typeof deviceA): DeviceLabelContext {
  return {
    epochKey: secondEpochKey,
    scopeID: bytesToHex(scopeId),
    deviceID: bytesToHex(device.id),
  };
}

function labelAad(device: typeof deviceA): Uint8Array {
  return concatBytes(utf8ToBytes("ovumcy/v2/label-aad"), scopeId, device.id);
}

function padLabel(text: Uint8Array): Uint8Array {
  const padded = new Uint8Array(LABEL_PADDED_BYTES);
  padded[0] = text.length;
  padded.set(text, 1);
  return padded;
}

function deviceLabelVector(id: string, labelUtf8: string, openedUtf8: string) {
  const nonce = fixed(`${id}-nonce`, 24);
  const labelCt = withRandom([nonce], () => sealDeviceLabel(labelUtf8, labelContext(deviceA)));
  return {
    id,
    kind: "device_label",
    epochKeyHex: bytesToHex(secondEpochKey),
    scopeIdHex: bytesToHex(scopeId),
    deviceIdHex: bytesToHex(deviceA.id),
    nonceHex: bytesToHex(nonce),
    aadHex: bytesToHex(labelAad(deviceA)),
    labelUtf8,
    openedUtf8,
    paddedHex: bytesToHex(padLabel(utf8ToBytes(openedUtf8))),
    labelCt,
  };
}

type DeviceLabelNegative = {
  id: string;
  kind: "device_label_open";
  deviceIdHex: string;
  labelCt: string;
};

/** Read with the epoch key and `scope_id` of the label vectors. */
function deviceLabelNegatives(
  label: ReturnType<typeof deviceLabelVector>,
): DeviceLabelNegative[] {
  const nonce = hexToBytes(label.nonceHex);
  const { deviceLabelKey } = deriveEpochSubkeys(secondEpochKey, scopeId);
  const craft = (padded: Uint8Array) =>
    fromByteArray(
      concatBytes(
        nonce,
        xchacha20poly1305(deviceLabelKey, nonce, labelAad(deviceA)).encrypt(padded),
      ),
    );
  const changed = toByteArray(label.labelCt);
  changed[24]! ^= 1;
  const paddingSet = hexToBytes(label.paddedHex);
  paddingSet[LABEL_PADDED_BYTES - 1] = 1;
  const lengthPastTheEnd = padLabel(new Uint8Array(0));
  lengthPastTheEnd[0] = LABEL_PADDED_BYTES;
  const cases: [string, string, (typeof deviceA)?][] = [
    ["ciphertext-changed", fromByteArray(changed)],
    ["of-another-device", label.labelCt, deviceB],
    ["padding-not-zero", craft(paddingSet)],
    ["length-past-the-end", craft(lengthPastTheEnd)],
    ["not-utf-8", craft(padLabel(Uint8Array.of(0xff)))],
  ];
  return cases.map(([id, labelCt, device = deviceA]) => ({
    id: `label-${id}`,
    kind: "device_label_open",
    deviceIdHex: bytesToHex(device.id),
    labelCt,
  }));
}

type ChainNegative = {
  id: string;
  kind: "registry_chain";
  /** Ids of the entries before this one, oldest first. */
  after: string[];
  rule: RegistryRule;
  bodyUtf8: string;
  signatureHex: string;
  cosignatureHex?: string;
};

/** Each entry breaks one rule and is right in everything else. */
function chainNegatives(
  chain: ReturnType<typeof registryVectors>,
  late: ReturnType<typeof lateRegistryVectors>,
): ChainNegative[] {
  const [genesis, added] = chain;
  const [idA, idB, idC] = [deviceA, deviceB, deviceC].map(({ id }) => bytesToHex(id)) as [
    string,
    string,
    string,
  ];
  const read = (vector: typeof genesis) => decodeRegistryEntryBody(utf8ToBytes(vector.bodyUtf8));

  type Signers = { signer?: ProtocolV2Keys; cosigner?: ProtocolV2Keys };
  /** A change of the newest entry of `before`, with the commitment its epoch asks for. */
  const follow = (
    before: readonly (typeof genesis)[],
    rule: RegistryRule,
    id: string,
    change: (previous: RegistryEntryBody) => Partial<RegistryEntryBody>,
    { signer = deviceA.keys, cosigner }: Signers = {},
  ): ChainNegative => {
    const newest = before.at(-1);
    const previous = read(newest ?? genesis);
    const changed = change(previous);
    const body = {
      ...previous,
      ...(newest && {
        seq: previous.seq + 1,
        prev: newest.entryHashHex,
        signer: idA,
        cosigner: null,
      }),
      epoch_key_commit: commitmentOf(changed.epoch ?? previous.epoch),
      ...changed,
    };
    const vector = registryVector(id, body, signer, cosigner);
    return {
      id: `chain-${id}`,
      kind: "registry_chain",
      after: before.map((entry) => entry.id),
      rule,
      bodyUtf8: vector.bodyUtf8,
      signatureHex: vector.signatureHex,
      ...(vector.cosignatureHex !== undefined && { cosignatureHex: vector.cosignatureHex }),
    };
  };
  type FollowInput = Parameters<typeof follow> extends [unknown, ...infer Rest] ? Rest : never;
  const after = (length: number, ...input: FollowInput) =>
    follow(chain.slice(0, length), ...input);
  /** After `seq` 447, where a device may only remove devices. */
  const late448 = (...[id, change, signers]: [string, FollowInput[2], Signers?]) =>
    follow(late.slice(0, 2), "last_places", `last-places-${id}`, change, signers);

  const signingKeyOf = ({ signingPublicKey }: ProtocolV2Keys) => bytesToHex(signingPublicKey);
  const sealingKeyOf = ({ kemPublicKey }: ProtocolV2Keys) => fromByteArray(kemPublicKey);
  const withPhrase = (recovery: ProtocolV2Keys) => ({
    recovery_sig_pk: signingKeyOf(recovery),
    recovery_kem_pk: sealingKeyOf(recovery),
  });
  const newPhrase = deviceKeys("new-recovery");
  /** A phrase change, with keys that no one of the chain may have had. */
  const changingPhrase = (epoch: number, keys: ProtocolV2Keys) => () => ({
    ...withPhrase(keys),
    epoch,
    cosigner: "recovery" as const,
  });
  const adding = (change: Partial<RegistryDevice> = {}) =>
    ({ devices }: RegistryEntryBody) => ({
      devices: [...devices, { ...listed(deviceC, "label-c"), ...change }],
    });
  const relabelled = (device: RegistryDevice, label: string) => ({
    ...device,
    label_ct: fromByteArray(fixed(label, 104)),
  });
  const [lowOrder, , overModulus] = unusableSealingKeys();
  const phrase = { signer: firstRecovery };

  return [
    after(0, "genesis", "first-entry-with-two-devices", adding(), phrase),
    after(0, "genesis", "first-entry-in-epoch-2", () => ({ epoch: 2 }), phrase),
    after(0, "known_device", "first-device-with-the-signing-key-of-the-phrase", () => ({
      devices: [{ ...listed(deviceA, "label-a-1"), sig_pk: signingKeyOf(firstRecovery) }],
    }), phrase),
    after(0, "known_device", "first-device-with-the-sealing-key-of-the-phrase", () => ({
      devices: [{ ...listed(deviceA, "label-a-1"), kem_pk: sealingKeyOf(firstRecovery) }],
    }), phrase),
    after(1, "scope", "another-scope", (previous) => ({
      ...adding()(previous),
      scope_id: bytesToHex(fixed("other-scope-id", 16)),
    })),
    after(1, "sequence", "entry-left-out", (previous) => ({
      ...adding()(previous),
      seq: 2,
      prev: added.entryHashHex,
    })),
    after(1, "sequence", "another-predecessor", (previous) => ({
      ...adding()(previous),
      prev: added.entryHashHex,
    })),
    after(4, "signer", "signed-by-a-removed-device", (previous) => ({
      ...adding()(previous),
      signer: idB,
    }), { signer: deviceB.keys }),
    after(1, "signer", "signed-by-the-added-device", (previous) => ({
      ...adding()(previous),
      signer: idC,
    }), { signer: deviceC.keys }),
    after(2, "signer", "signer-removes-itself", ({ devices }) => ({
      devices: devices.slice(1),
      epoch: 2,
    })),
    after(1, "signature", "signed-with-another-key", adding(), { signer: deviceC.keys }),
    after(3, "signature", "signed-with-the-replaced-phrase", (previous) => ({
      ...adding()(previous),
      signer: "recovery",
    }), phrase),
    after(1, "cosignature", "phrase-changed-by-a-device-alone", () => ({
      ...withPhrase(secondRecovery),
      epoch: 2,
    })),
    after(1, "cosignature", "co-signature-left-out", () => ({
      ...withPhrase(secondRecovery),
      epoch: 2,
      cosigner: "recovery",
    })),
    after(1, "cosignature", "co-signed-with-the-replaced-phrase", () => ({
      ...withPhrase(secondRecovery),
      epoch: 2,
      cosigner: "recovery",
    }), { cosigner: firstRecovery }),
    after(1, "cosignature", "co-signed-without-a-new-phrase", (previous) => ({
      ...adding()(previous),
      cosigner: "recovery",
    }), { cosigner: firstRecovery }),
    after(1, "unusable_key", "added-signing-key-of-low-order", adding({ sig_pk: `01${"00".repeat(31)}` })),
    after(1, "unusable_key", "added-sealing-key-of-low-order", adding({ kem_pk: fromByteArray(lowOrder) })),
    after(1, "unusable_key", "added-sealing-key-over-the-modulus", adding({ kem_pk: fromByteArray(overModulus) })),
    after(2, "devices", "list-in-another-order", ({ devices }) => ({
      devices: devices.toReversed().map((device) => relabelled(device, "label-moved")),
    })),
    after(1, "devices", "key-of-a-listed-device-changed", ({ devices }) => ({
      devices: devices.map((device) => ({
        ...relabelled(device, "label-a-2"),
        kem_pk: fromByteArray(deviceC.keys.kemPublicKey),
      })),
    })),
    after(2, "devices", "added-device-before-the-listed-ones", ({ devices }) => ({
      devices: [listed(deviceC, "label-c"), ...devices],
    })),
    after(1, "devices", "last-device-removed", () => ({
      devices: [],
      epoch: 2,
      signer: "recovery",
    }), phrase),
    late448("renamed-by-a-device", ({ devices }) => ({
      devices: devices.map((device) => relabelled(device, "label-late")),
    })),
    late448("added-by-a-device", adding()),
    late448("removed-and-added-by-a-device", ({ devices }) => ({
      devices: [...devices.slice(0, 1), listed(deviceC, "label-c")],
      epoch: 5,
    })),
    late448("new-epoch-by-a-device", () => ({ epoch: 5 })),
    late448("phrase-changed-without-a-removal", changingPhrase(5, newPhrase), { cosigner: newPhrase }),
    after(2, "known_device", "one-device-twice", ({ devices }) => ({
      devices: [...devices, devices[1]!],
    })),
    after(4, "known_device", "removed-device-returns", ({ devices }) => ({
      devices: [...devices, listed(deviceB, "label-b-new")],
    })),
    after(4, "known_device", "removed-device-id-returns", adding({ device_id: idB })),
    after(4, "known_device", "removed-signing-key-returns", adding({ sig_pk: signingKeyOf(deviceB.keys) })),
    after(4, "known_device", "removed-sealing-key-returns", adding({ kem_pk: sealingKeyOf(deviceB.keys) })),
    after(1, "known_device", "added-device-with-the-signing-key-of-the-phrase", adding({ sig_pk: signingKeyOf(firstRecovery) })),
    after(3, "known_device", "added-device-with-the-sealing-key-of-the-replaced-phrase", adding({ kem_pk: sealingKeyOf(firstRecovery) })),
    after(1, "known_device", "added-device-with-a-key-of-the-new-phrase", (previous) => ({
      ...adding({ sig_pk: signingKeyOf(newPhrase) })(previous),
      ...changingPhrase(2, newPhrase)(),
    }), { cosigner: newPhrase }),
    after(1, "recovery_keys", "only-the-recovery-signing-key-changed", () => ({
      recovery_sig_pk: bytesToHex(secondRecovery.signingPublicKey),
      epoch: 2,
      cosigner: "recovery",
    }), { cosigner: secondRecovery }),
    after(3, "known_recovery", "replaced-phrase-returns", changingPhrase(3, firstRecovery), { cosigner: firstRecovery }),
    after(1, "known_recovery", "new-phrase-with-the-signing-key-of-a-listed-device", () => ({
      ...changingPhrase(2, newPhrase)(),
      recovery_sig_pk: signingKeyOf(deviceA.keys),
    }), { cosigner: deviceA.keys }),
    after(4, "known_recovery", "new-phrase-with-the-sealing-key-of-a-removed-device", () => ({
      ...changingPhrase(4, newPhrase)(),
      recovery_kem_pk: sealingKeyOf(deviceB.keys),
    }), { cosigner: newPhrase }),
    // Breaks two rules. The added device is checked first.
    after(3, "known_device", "known-device-and-replaced-phrase-in-one-entry", (previous) => ({
      ...adding({ sig_pk: signingKeyOf(deviceB.keys) })(previous),
      ...changingPhrase(3, firstRecovery)(),
    }), { cosigner: firstRecovery }),
    after(2, "epoch", "device-removed-in-the-same-epoch", ({ devices }) => ({
      devices: devices.slice(0, 1),
    })),
    after(1, "epoch", "phrase-changed-in-the-same-epoch", () => ({
      ...withPhrase(secondRecovery),
      cosigner: "recovery",
    }), { cosigner: secondRecovery }),
    after(1, "epoch", "epoch-left-out", () => ({ epoch: 3 })),
    after(1, "epoch_key", "commitment-changed-in-the-same-epoch", (previous) => ({
      ...adding()(previous),
      epoch_key_commit: commitmentOf(2),
    })),
    after(2, "epoch_key", "commitment-kept-in-a-new-epoch", ({ devices }) => ({
      devices: devices.slice(0, 1),
      epoch: 2,
      epoch_key_commit: commitmentOf(1),
    })),
    after(1, "no_change", "nothing-changed", () => ({})),
  ];
}

function deliveryVector(
  id: string,
  registryHashHex: string,
  recipient: Uint8Array | "recovery",
  recipientKeys: ProtocolV2Keys,
  epochKey = secondEpochKey,
  sender = deviceA,
) {
  const epoch = 2;
  const encapsulationRandom = fixed(`${id}-encapsulation`, 64);
  const sealed = withRandom([encapsulationRandom], () =>
    sealEpochKey(recipientKeys.kemPublicKey, epochKey, {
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
    sender_id: bytesToHex(sender.id),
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
    epochKeyHex: bytesToHex(epochKey),
    bodyUtf8: new TextDecoder().decode(body),
    signedMessageHex: bytesToHex(
      concatBytes(utf8ToBytes("ovumcy/v2/epoch-delivery-sig"), sha256(body)),
    ),
    signerPublicKeyHex: bytesToHex(sender.keys.signingPublicKey),
    signatureHex: bytesToHex(signEpochDelivery(sender.keys.signingSeed, body)),
  };
}

type Delivery = ReturnType<typeof deliveryVector>;

function replacementOf(stored: Delivery, next: Delivery): PackageReplacement {
  return {
    scopeId,
    entryHash: hexToBytes(next.aadHex),
    storedBody: utf8ToBytes(stored.bodyUtf8),
    newBody: utf8ToBytes(next.bodyUtf8),
  };
}

/** Device B replaces the package of device A without an entry. */
function packageReplacementVector(stored: Delivery, next: Delivery) {
  const { entryHash, storedBody, newBody } = replacementOf(stored, next);
  const replaces = sha256(storedBody);
  return {
    id: "package-replacement",
    kind: "package_replacement",
    scopeIdHex: bytesToHex(scopeId),
    entryHashHex: bytesToHex(entryHash),
    storedPackage: stored.id,
    replacesHex: bytesToHex(replaces),
    newPackage: next.id,
    signedMessageHex: bytesToHex(
      concatBytes(
        utf8ToBytes("ovumcy/v2/package-replace-sig"),
        scopeId,
        entryHash,
        replaces,
        sha256(newBody),
      ),
    ),
    signerPublicKeyHex: bytesToHex(deviceB.keys.signingPublicKey),
    signatureHex: bytesToHex(
      signPackageReplacement(deviceB.keys.signingSeed, replacementOf(stored, next)),
    ),
  };
}

type ReplacementNegative = {
  id: string;
  kind: "package_replacement_signature";
  against: string;
  signatureHex: string;
};

/** Signatures that are right for something else than the request they come with. */
function replacementNegatives(stored: Delivery, next: Delivery): ReplacementNegative[] {
  const right = replacementOf(stored, next);
  const signed = (change: Partial<PackageReplacement>, signer = deviceB) =>
    signPackageReplacement(signer.keys.signingSeed, { ...right, ...change });
  const { storedBody, newBody } = right;
  return (
    [
      ["for-another-stored-package", signed({ storedBody: newBody })],
      ["for-another-new-package", signed({ newBody: storedBody })],
      ["for-the-way-back", signed({ storedBody: newBody, newBody: storedBody })],
      ["for-another-registry-entry", signed({ entryHash: fixed("other-registry-hash") })],
      ["for-another-scope", signed({ scopeId: fixed("other-scope-id", 16) })],
      ["by-another-listed-device", signed({}, deviceA)],
      ["of-the-package-itself", hexToBytes(next.signatureHex)],
    ] as const
  ).map(([name, signature]) => ({
    id: `replacement-${name}`,
    kind: "package_replacement_signature",
    against: "package-replacement",
    signatureHex: bytesToHex(signature),
  }));
}

type KeyNegative = Omit<ReturnType<typeof deliveryVector>, "kind"> & {
  kind: "epoch_delivery_key";
};

/** Right in everything, and the key inside is not the one the entry commits to. */
function keyNegatives(registryHashHex: string): KeyNegative[] {
  const other = fixed("other-epoch-key");
  return [
    deliveryVector("key-of-a-delivery", registryHashHex, deviceB.id, deviceB.keys, other),
    deliveryVector("key-of-the-recovery-package", registryHashHex, "recovery", secondRecovery, other),
  ].map((vector) => ({ ...vector, kind: "epoch_delivery_key" }));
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
const NOBODY_SEALS =
  "Nobody can seal to this one: a list that holds it leaves every later epoch key undeliverable.";

/** The X25519 part is 0, or the largest value of low order; the first ML-KEM coefficient is the modulus. */
function unusableSealingKeys(): [Uint8Array, Uint8Array, Uint8Array] {
  const zero = Uint8Array.from(deviceB.keys.kemPublicKey);
  zero.fill(0, -32);
  const minusOne = Uint8Array.from(deviceB.keys.kemPublicKey);
  minusOne.set(numberToBytesLE(ed25519.Point.Fp.ORDER - 1n, 32), minusOne.length - 32);
  const overModulus = Uint8Array.from(deviceB.keys.kemPublicKey);
  overModulus[0] = 3329 & 0xff;
  overModulus[1] = (overModulus[1]! & 0xf0) | (3329 >> 8);
  return [zero, minusOne, overModulus];
}

function sealingKeyNegatives(): SealingKeyNegative[] {
  const kind = "sealing_key";
  const topBitSet = Uint8Array.from(deviceB.keys.kemPublicKey);
  topBitSet[topBitSet.length - 1]! |= 0x80;
  // p + 9 is a second form of u = 9, the base point.
  const overPrime = Uint8Array.from(deviceB.keys.kemPublicKey);
  overPrime.set(numberToBytesLE(ed25519.Point.Fp.ORDER + 9n, 32), overPrime.length - 32);
  const [zero, minusOne, overModulus] = unusableSealingKeys();
  return [
    { id: "sealing-key-x25519-top-bit-set", kind, kemPublicKeyHex: bytesToHex(topBitSet), note: X25519_ACCEPTS },
    { id: "sealing-key-x25519-over-the-prime", kind, kemPublicKeyHex: bytesToHex(overPrime), note: X25519_ACCEPTS },
    { id: "sealing-key-x25519-zero", kind, kemPublicKeyHex: bytesToHex(zero), note: NOBODY_SEALS },
    { id: "sealing-key-x25519-low-order-below-the-prime", kind, kemPublicKeyHex: bytesToHex(minusOne), note: NOBODY_SEALS },
    { id: "sealing-key-ml-kem-coefficient-over-the-modulus", kind, kemPublicKeyHex: bytesToHex(overModulus), note: NOBODY_SEALS },
  ];
}

type BodyNegative = {
  id: string;
  kind: "signed_body";
  against: string;
  find: string;
  replace: string;
  /** What a reader reports; only an entry can be `unsupported`. */
  reason: "malformed" | "unsupported";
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
  const {
    recovery_kem_pk: recoveryKey,
    epoch_key_commit: commitment,
    devices,
  } = decodeRegistryEntryBody(utf8ToBytes(genesis.bodyUtf8));
  const keyStart = recoveryKey.slice(0, 8);
  const list = `"devices":${JSON.stringify(devices)}`;
  const label = `"label_ct":"${devices[0]!.label_ct}"`;
  const labelOf = (size: number) => `"label_ct":"${fromByteArray(fixed("label-a-1", size))}"`;
  const edits: [string, string, string, string, BodyNegative["reason"]?][] = [
    ["white-space-inside", delivery.id, `"format":1`, `"format": 1`],
    ["white-space-before", delivery.id, `{"format"`, ` {"format"`],
    ["line-end-after", delivery.id, `${bytesToHex(deviceA.id)}"}`, `${bytesToHex(deviceA.id)}"}\n`],
    ["byte-order-mark", delivery.id, `{"format"`, `\ufeff{"format"`],
    ["another-order", delivery.id, `"format":1,${scope}`, `${scope},"format":1`],
    ["another-order-in-a-device", entry, `"kem_suite":1,"kem_pk"`, `"kem_pk"`],
    ["repeated-member", delivery.id, `"format":1`, `"format":1,"format":1`],
    ["repeated-member-last-wins", delivery.id, `"epoch":2`, `"epoch":3,"epoch":2`],
    ["unknown-member", delivery.id, `"format":1`, `"format":1,"extra":0`],
    ["unknown-member-in-a-device", entry, `"kem_suite":1,"kem_pk"`, `"kem_suite":1,"extra":0,"kem_pk"`],
    ["revoked-list", entry, `,"signer"`, `,"revoked":[],"signer"`],
    ["added-seq-in-a-device", entry, `,"label_ct"`, `,"added_seq":0,"label_ct"`],
    ["prototype-member", delivery.id, `"format":1`, `"format":1,"__proto__":{}`],
    ["missing-member", delivery.id, `"format":1,`, ``],
    ["missing-cosigner", entry, `,"cosigner":null`, ``],
    ["missing-epoch-key-commit", entry, `"epoch_key_commit":"${commitment}",`, ``],
    ["short-epoch-key-commit", entry, commitment, commitment.slice(2)],
    ["unknown-format", delivery.id, `"format":1`, `"format":2`],
    ["later-format", entry, `"format":1`, `"format":2`, "unsupported"],
    ["later-format-that-is-not-json", entry, `"format":1,"scope_id"`, `"format":2,scope_id`, "unsupported"],
    ["later-format-of-forty-digits", entry, `"format":1`, `"format":${"9".repeat(40)}`, "unsupported"],
    ["format-twice-in-another-case", entry, `"format":1`, `"format":1,"Format":2`],
    ["later-format-in-another-case", entry, `"format":1`, `"Format":2`],
    ["later-format-after-white-space", entry, `{"format":1`, ` {"format":2`],
    ["later-format-with-white-space", entry, `"format":1`, `"format": 2`],
    ["later-format-with-a-leading-zero", entry, `"format":1`, `"format":02`],
    ["later-format-as-a-fraction", entry, `"format":1`, `"format":2.0`],
    ["later-format-in-second-place", entry, `"format":1,${scope}`, `${scope},"format":2`],
    ["format-zero", entry, `"format":1`, `"format":0`],
    ["unknown-kem-suite", delivery.id, `"kem_suite":1`, `"kem_suite":2`],
    ["unknown-recovery-suite", entry, `"recovery_kem_suite":1`, `"recovery_kem_suite":2`],
    ["lower-min-protocol", entry, `"min_protocol":2`, `"min_protocol":1`],
    ["higher-min-protocol", entry, `"min_protocol":2`, `"min_protocol":3`, "unsupported"],
    ["higher-min-protocol-and-unknown-member", entry, `"min_protocol":2`, `"min_protocol":3,"extra":0`],
    ["min-protocol-2-to-53", entry, `"min_protocol":2`, `"min_protocol":9007199254740992`],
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
    ["list-as-object", entry, list, `"devices":{}`],
    ["list-as-null", entry, list, `"devices":null`],
    ["label-one-byte-short", entry, label, labelOf(103)],
    ["label-one-byte-long", entry, label, labelOf(105)],
    ["not-json", delivery.id, `{"format"`, `"format"`],
  ];
  return edits.map(([id, against, find, replace, reason = "malformed"]) => ({
    id: `body-${id}`,
    kind,
    against,
    find,
    replace,
    reason,
  }));
}

type ObjectNegative = {
  id: string;
  kind: "signed_object";
  /** The object as it travels. */
  objectUtf8: string;
  reason: "malformed";
};

/** `body` has its exact name. A parser that ignores letter case would accept the first two. */
function objectNegatives(genesis: ReturnType<typeof registryVector>): ObjectNegative[] {
  const { signatureHex: sig } = genesis;
  const bodyOf = (text: string) => fromByteArray(utf8ToBytes(text));
  const body = bodyOf(genesis.bodyUtf8);
  const objects: [string, object][] = [
    ["body-in-another-case", { Body: body, sig }],
    ["later-format-in-another-case", { Body: bodyOf('{"format":2,"scope_id":""}'), sig }],
    ["body-missing", { sig }],
    ["body-as-number", { body: 1, sig }],
    ["body-as-null", { body: null, sig }],
  ];
  return objects.map(([id, value]) => ({
    id: `object-${id}`,
    kind: "signed_object",
    objectUtf8: JSON.stringify(value),
    reason: "malformed",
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
  /** Whether the format, the signature and the newest registry entry alone show it. */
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
      ["registry-seq-2-to-53", "malformed", true,craft({ registrySeq: 2n ** 53n })],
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
      ["later-registry-entry", "registry_behind", true,craft({ registrySeq: 3n })],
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
  const chain = registryVectors();
  const late = lateRegistryVectors();
  const [genesis, , phraseChanged] = chain;
  const label = deviceLabelVector("device-label", "Anna's phone", "Anna's phone");
  // 64 bytes of text: the last character does not fit, and is left out whole.
  const longLabel = deviceLabelVector("device-label-cut", "ж".repeat(32), "ж".repeat(31));
  // Four bytes a character, and two units of UTF-16: 63 is inside the last one.
  const pairLabel = deviceLabelVector("device-label-cut-four-bytes", "📱".repeat(16), "📱".repeat(15));
  const deliveryToA = deliveryVector("delivery-device-a", phraseChanged.entryHashHex, deviceA.id, deviceA.keys);
  const deliveryToB = deliveryVector("delivery-device-b", phraseChanged.entryHashHex, deviceB.id, deviceB.keys);
  const recoveryPackage = deliveryVector("recovery-package", phraseChanged.entryHashHex, "recovery", secondRecovery);
  const resealedPackage = deliveryVector("recovery-package-by-device-b", phraseChanged.entryHashHex, "recovery", secondRecovery, secondEpochKey, deviceB);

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
      label,
      longLabel,
      pairLabel,
      ...chain,
      ...late,
      deliveryToA,
      deliveryToB,
      recoveryPackage,
      resealedPackage,
      packageReplacementVector(recoveryPackage, resealedPackage),
      backupFirst,
      backupSecond,
    ],
    negative: [
      ...openNegatives(),
      ...keyNegatives(phraseChanged.entryHashHex),
      ...signatureNegatives(genesis, deliveryToB),
      ...replacementNegatives(recoveryPackage, resealedPackage),
      ...sealingKeyNegatives(),
      ...deviceLabelNegatives(label),
      ...chainNegatives(chain, late),
      ...bodyNegatives(genesis, deliveryToB),
      ...objectNegatives(genesis),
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
const lateEntries = built.vectors.filter(
  (vector): vector is ReturnType<typeof registryVector> =>
    vector.kind === "registry_late_entry",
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
    BigInt(`0x${envelopeHex.slice(60, 76)}`) <= BigInt(entry.seq) &&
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

  it("the epoch key commitment matches a second derivation", () => {
    const vector = built.vectors.find((item) => item.kind === "epoch_keys") as ReturnType<
      typeof epochKeysVector
    >;
    const again = hkdf(
      sha256,
      hexToBytes(vector.epochKeyHex),
      hexToBytes(vector.scopeIdHex),
      hexToBytes(vector.epochKeyCommitInfoHex),
      32,
    );
    expect(bytesToHex(again)).toBe(vector.epochKeyCommitHex);
    expect(decodeRegistryEntryBody(utf8ToBytes(entries[2]!.bodyUtf8))).toMatchObject({
      epoch: vector.epoch,
      epoch_key_commit: vector.epochKeyCommitHex,
    });
  });

  it.each([...entries, ...lateEntries].map((vector) => [vector.id, vector] as const))(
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
            hexToBytes(vector.cosignerPublicKeyHex!),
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

  const replacement = built.vectors.find(
    (vector): vector is ReturnType<typeof packageReplacementVector> =>
      vector.kind === "package_replacement",
  )!;
  const verifiesReplacement = (signatureHex: string) => {
    const [stored, next] = [replacement.storedPackage, replacement.newPackage].map(
      (id) => deliveries.find((vector) => vector.id === id)!,
    );
    return verifyPackageReplacementSignature(
      hexToBytes(replacement.signerPublicKeyHex),
      replacementOf(stored!, next!),
      hexToBytes(signatureHex),
    );
  };

  it("a replacement of the recovery package verifies, and names its sender's key", () => {
    expect(verifiesReplacement(replacement.signatureHex)).toBe(true);
    expect(
      verifyEd25519Strict(
        hexToBytes(replacement.signerPublicKeyHex),
        hexToBytes(replacement.signedMessageHex),
        hexToBytes(replacement.signatureHex),
      ),
    ).toBe(true);
    const next = deliveries.find(({ id }) => id === replacement.newPackage)!;
    const { sender_id } = decodeEpochDeliveryBody(utf8ToBytes(next.bodyUtf8));
    const { devices } = decodeRegistryEntryBody(utf8ToBytes(entries[2]!.bodyUtf8));
    expect(devices.find(({ device_id }) => device_id === sender_id)!.sig_pk).toBe(
      replacement.signerPublicKeyHex,
    );
  });

  it.each([
    ["a scope id", { scopeId: new Uint8Array(15) }],
    ["an entry hash", { entryHash: new Uint8Array(33) }],
  ])("signs no replacement over %s of another length", (_name, change) => {
    const body = new Uint8Array(1);
    const parts = { scopeId, entryHash: new Uint8Array(32), storedBody: body, newBody: body };
    expect(() =>
      signPackageReplacement(deviceB.keys.signingSeed, { ...parts, ...change }),
    ).toThrow("invalid_package_replacement");
  });

  it("refuses a replacement whose parts only together have the right length", () => {
    const [stored, next] = [replacement.storedPackage, replacement.newPackage].map(
      (id) => deliveries.find((vector) => vector.id === id)!,
    );
    const right = replacementOf(stored!, next!);
    const shifted = {
      ...right,
      scopeId: right.scopeId.slice(0, 15),
      entryHash: concatBytes(right.scopeId.slice(15), right.entryHash),
    };
    expect(
      verifyPackageReplacementSignature(
        hexToBytes(replacement.signerPublicKeyHex),
        shifted,
        hexToBytes(replacement.signatureHex),
      ),
    ).toBe(false);
  });

  it.each(
    built.negative
      .filter(
        (item): item is ReplacementNegative => item.kind === "package_replacement_signature",
      )
      .map((item) => [item.id, item] as const),
  )("%s is refused", (_id, item) => {
    expect(item.against).toBe(replacement.id);
    expect(verifiesReplacement(item.signatureHex)).toBe(false);
  });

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
  )("%s is refused", (_id, item) => {
    const publicKey = hexToBytes(item.kemPublicKeyHex);
    const registryHash = new Uint8Array(32);
    const random = fixed("sealing-key-encapsulation", 64);

    expect(isUsableSealingKey(publicKey)).toBe(false);
    expect(() =>
      sealEpochKey(publicKey, secondEpochKey, {
        scopeId,
        epoch: 2,
        registryHash,
        recipient: deviceB.id,
      }),
    ).toThrow("invalid_sealing_key");
    // The library seals to a second encoding, and to no other of these.
    const sealWithLibrary = expect(() =>
      withRandom([random], () =>
        hpkeXwingSeal(publicKey, scopeId, registryHash, secondEpochKey),
      ),
    );
    if (item.note === X25519_ACCEPTS) {
      sealWithLibrary.not.toThrow();
    } else {
      sealWithLibrary.toThrow();
    }
  });

  it.each(
    built.vectors
      .filter(
        (vector): vector is ReturnType<typeof deviceLabelVector> =>
          vector.kind === "device_label",
      )
      .map((vector) => [vector.id, vector] as const),
  )("%s opens, and matches a second writer", (_id, vector) => {
    expect(openDeviceLabel(vector.labelCt, labelContext(deviceA))).toBe(vector.openedUtf8);
    const { deviceLabelKey } = deriveEpochSubkeys(secondEpochKey, scopeId);
    const sealed = toByteArray(vector.labelCt);
    expect(sealed).toHaveLength(104);
    expect(
      bytesToHex(
        xchacha20poly1305(
          deviceLabelKey,
          hexToBytes(vector.nonceHex),
          hexToBytes(vector.aadHex),
        ).decrypt(sealed.subarray(24)),
      ),
    ).toBe(vector.paddedHex);
  });

  it.each(
    negatives
      .filter((item): item is DeviceLabelNegative => item.kind === "device_label_open")
      .map((item) => [item.id, item] as const),
  )("%s does not open", (_id, item) => {
    const context = { ...labelContext(deviceA), deviceID: item.deviceIdHex };
    expect(openDeviceLabel(item.labelCt, context)).toBeNull();
  });

  const signedEntry = (item: {
    bodyUtf8: string;
    signatureHex: string;
    cosignatureHex?: string;
  }): SignedObject =>
    writeSignedObject(
      utf8ToBytes(item.bodyUtf8),
      hexToBytes(item.signatureHex),
      item.cosignatureHex === undefined ? undefined : hexToBytes(item.cosignatureHex),
    );

  /** Checks a chain, or a run of late entries whose first one is taken as it is. */
  const checkChain = (chain: { bodyUtf8: string; signatureHex: string; kind: string }[]) => {
    const [first, ...following] = chain.map(signedEntry);
    if (chain[0]!.kind !== "registry_late_entry") {
      return verifyRegistryChain([first, ...following]);
    }
    const bytes = utf8ToBytes(chain[0]!.bodyUtf8);
    const newest = {
      signed: first!,
      body: decodeRegistryEntryBody(bytes),
      hash: bytesToHex(hashRegistryEntry(bytes)),
    };
    return continueRegistry({ entries: [newest], newest } as unknown as VerifiedRegistry, following);
  };

  it.each([
    ["the registry entries form a valid chain", entries],
    ["the late entries follow each other", lateEntries],
  ])("%s", (_name, chain) => {
    expect(checkChain(chain)).toMatchObject({
      ok: true,
      registry: { newest: { hash: chain.at(-1)!.entryHashHex } },
    });
  });

  it.each(
    negatives
      .filter((item): item is KeyNegative => item.kind === "epoch_delivery_key")
      .map((item) => [item.id, item] as const),
  )("%s opens, and is refused for the key inside", (_id, item) => {
    const checked = verifyRegistryChain(entries.slice(0, 3).map(signedEntry));
    if (!checked.ok) {
      throw new Error(checked.reason);
    }
    const signed = signedEntry(item);
    const device = { deviceID: bytesToHex(deviceB.id), keys: deviceB.keys } as StoredDeviceKeys;
    expect(
      item.id === "key-of-a-delivery"
        ? openEpochDelivery(signed, checked.registry, device)
        : openRecoveryPackage(signed, checked.registry, secondRecovery),
    ).toEqual({
      ok: false,
      reason: "wrong_key",
      senderID: bytesToHex(deviceA.id),
      epochSignerID: bytesToHex(deviceA.id),
    });
    expect(bytesToHex(openDelivery({ ...item, kind: "epoch_delivery" }))).toBe(item.epochKeyHex);
  });

  it.each(
    negatives
      .filter((item): item is ObjectNegative => item.kind === "signed_object")
      .map((item) => [item.id, item] as const),
  )("%s is no signed object", (_id, item) => {
    expect(verifyRegistryChain([JSON.parse(item.objectUtf8)])).toEqual({
      ok: false,
      reason: item.reason,
      index: 0,
    });
  });

  it.each(
    negatives
      .filter((item): item is ChainNegative => item.kind === "registry_chain")
      .map((item) => [item.id, item] as const),
  )("%s is refused, with its own rule", (_id, item) => {
    const before = item.after.map(
      (id) => [...entries, ...lateEntries].find((entry) => entry.id === id)!,
    );
    expect(checkChain([...before, item])).toEqual({
      ok: false,
      reason: "broken",
      index: item.after.length,
      rule: item.rule,
    });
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
    if (vector!.kind === "registry_entry") {
      expect(readRegistryEntryBody(changed)).toBe(item.reason);
    } else {
      expect(item.reason).toBe("malformed");
      expect(() => decodeEpochDeliveryBody(changed)).toThrow("invalid_signed_body");
    }
  });
});
