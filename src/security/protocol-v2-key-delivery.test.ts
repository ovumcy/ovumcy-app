import { hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import {
  built,
  laptop,
  otherPhrase,
  phone,
  phrase,
  tablet,
  twoDevices,
} from "../test/registry-fixture";
import type { StoredDeviceKeys } from "./device-keys";
import { sealEpochKey } from "./protocol-v2-epoch-seal";
import {
  openEpochDelivery,
  openRecoveryPackage,
  sealEpochDeliveries,
  sealEpochDelivery,
  sealRecoveryPackage,
} from "./protocol-v2-key-delivery";
import { changePhrase, removeDevices, renameDevice } from "./protocol-v2-registry-builder";
import { signEpochDelivery } from "./protocol-v2-signature";
import {
  decodeEpochDeliveryBody,
  encodeEpochDeliveryBody,
  type EpochDeliveryBody,
} from "./protocol-v2-signed-json";
import {
  MAX_DELIVERY_BODY_BYTES,
  type SignedObject,
  writeSignedObject,
} from "./protocol-v2-signed-object";

const { second } = twoDevices();
const { registry, epochKey } = second;
const source = { registry, sender: phone, epochKey };
const toTablet = sealEpochDelivery(source, tablet.deviceID);
const recoveryPackage = sealRecoveryPackage(source);

/** The same delivery with other members, signed again by the given device. */
function changed(
  delivery: SignedObject,
  change: Partial<EpochDeliveryBody>,
  sender: StoredDeviceKeys = phone,
): SignedObject {
  const body = encodeEpochDeliveryBody({
    ...decodeEpochDeliveryBody(toByteArray(delivery.body)),
    ...change,
  });
  return writeSignedObject(body, signEpochDelivery(sender.keys.signingSeed, body));
}

const refused = (reason: string) => ({ ok: false, reason });

describe("epoch key deliveries", () => {
  it("bring the key to every listed device, the sender among them", () => {
    const [toPhone, alsoToTablet, ...more] = sealEpochDeliveries(source);
    expect(more).toEqual([]);
    expect(openEpochDelivery(toPhone, registry, phone)).toEqual({ ok: true, epochKey });
    expect(openEpochDelivery(alsoToTablet, registry, tablet)).toEqual({ ok: true, epochKey });
  });

  it("bring the key to the holder of the phrase", () => {
    expect(openRecoveryPackage(recoveryPackage, registry, phrase)).toEqual({
      ok: true,
      epochKey,
    });
  });

  it("still open after an entry that leaves the epoch as it is", () => {
    const renamed = built(
      renameDevice({
        registry,
        signer: phone,
        deviceID: phone.deviceID,
        label: "Renamed",
        epochKey,
      }),
    );
    expect(openEpochDelivery(toTablet, renamed.registry, tablet)).toEqual({
      ok: true,
      epochKey,
    });
  });

  it.each<[string, unknown]>([
    ["nothing", null],
    ["a co-signature", { ...toTablet, cosig: toTablet.sig }],
    ["a registry entry", registry.newest.signed],
    ["a body that is no delivery", writeSignedObject(utf8ToBytes("{}"), new Uint8Array(64))],
    ["a body over the size limit", writeSignedObject(new Uint8Array(MAX_DELIVERY_BODY_BYTES + 1), new Uint8Array(64))],
  ])("are malformed with %s", (_name, delivery) => {
    expect(openEpochDelivery(delivery, registry, tablet)).toEqual(refused("malformed"));
  });

  it("name an entry of the verified chain", () => {
    const later = built(
      renameDevice({ registry, signer: phone, deviceID: phone.deviceID, label: "x", epochKey }),
    );
    const early = sealEpochDelivery({ ...source, registry: later.registry }, tablet.deviceID);
    // The registry this device holds ends one entry before.
    expect(openEpochDelivery(early, registry, tablet)).toEqual(refused("unknown_entry"));
    expect(
      openEpochDelivery(changed(toTablet, { scope_id: "ab".repeat(16) }), registry, tablet),
    ).toEqual(refused("unknown_entry"));
  });

  it("claim the epoch of that entry", () => {
    expect(openEpochDelivery(changed(toTablet, { epoch: 2 }), registry, tablet)).toEqual(
      refused("wrong_epoch"),
    );
  });

  it("are for this device, with the keys the entry lists", () => {
    const swapped = { ...tablet, keys: laptop.keys } as StoredDeviceKeys;
    for (const device of [phone, laptop, swapped]) {
      expect(openEpochDelivery(toTablet, registry, device)).toEqual(refused("other_recipient"));
    }
    expect(openEpochDelivery(recoveryPackage, registry, tablet)).toEqual(
      refused("other_recipient"),
    );
    expect(openRecoveryPackage(toTablet, registry, phrase)).toEqual(refused("other_recipient"));
    expect(openRecoveryPackage(recoveryPackage, registry, otherPhrase)).toEqual(
      refused("other_recipient"),
    );
  });

  it("come from a device the entry lists, under its signature", () => {
    expect(
      openEpochDelivery(
        changed(toTablet, { sender_id: laptop.deviceID }, laptop),
        registry,
        tablet,
      ),
    ).toEqual(refused("unknown_sender"));
    expect(openEpochDelivery(changed(toTablet, {}, laptop), registry, tablet)).toEqual(
      refused("bad_signature"),
    );
  });

  it("are superseded once the epoch is over", () => {
    const next = built(
      changePhrase({ registry, signer: phone, newPhrase: otherPhrase, epochKey }),
    );
    expect(openEpochDelivery(toTablet, next.registry, tablet)).toEqual(refused("superseded"));
    expect(openRecoveryPackage(recoveryPackage, next.registry, phrase)).toEqual(
      refused("superseded"),
    );
    const renewed = sealRecoveryPackage({ ...source, ...next });
    expect(openRecoveryPackage(renewed, next.registry, otherPhrase)).toEqual({
      ok: true,
      epochKey: next.epochKey,
    });
    expect(openRecoveryPackage(renewed, next.registry, phrase)).toEqual(
      refused("other_recipient"),
    );
  });

  it("do not open when the sender signed something else", () => {
    const { ct } = decodeEpochDeliveryBody(
      toByteArray(sealEpochDelivery(source, phone.deviceID).body),
    );
    expect(openEpochDelivery(changed(toTablet, { ct }), registry, tablet)).toEqual({
      ...refused("not_opened"),
      senderID: phone.deviceID,
      epochSignerID: "recovery",
    });
  });

  it("name their sender when they hold another key, apart from who began the epoch", () => {
    const next = built(
      changePhrase({ registry, signer: phone, newPhrase: otherPhrase, epochKey }),
    );
    const { body, hash } = next.registry.newest;
    const honest = sealEpochDelivery({ ...source, ...next }, tablet.deviceID);
    const { enc, ct } = sealEpochKey(tablet.keys.kemPublicKey, new Uint8Array(32).fill(7), {
      scopeId: hexToBytes(body.scope_id),
      epoch: body.epoch,
      registryHash: hexToBytes(hash),
      recipient: hexToBytes(tablet.deviceID),
    });
    const wrong = { enc: fromByteArray(enc), ct: fromByteArray(ct) };
    const bySender = changed(honest, { ...wrong, sender_id: tablet.deviceID }, tablet);
    expect(openEpochDelivery(bySender, next.registry, tablet)).toEqual({
      ok: false,
      reason: "wrong_key",
      senderID: tablet.deviceID,
      epochSignerID: phone.deviceID,
    });
  });

  it.each<[string, () => unknown]>([
    ["a sender that is not listed", () => sealRecoveryPackage({ ...source, sender: laptop })],
    [
      "a sender with other keys",
      () =>
        sealRecoveryPackage({
          ...source,
          sender: { ...phone, keys: laptop.keys } as StoredDeviceKeys,
        }),
    ],
    [
      "the key of another epoch",
      () => sealRecoveryPackage({ ...source, epochKey: { ...epochKey, epoch: 2 } }),
    ],
    [
      "another key than the list commits to",
      () => sealEpochDeliveries({ ...source, epochKey: { ...epochKey, key: new Uint8Array(32) } }),
    ],
    ["a recipient that is not listed", () => sealEpochDelivery(source, laptop.deviceID)],
  ])("are not made with %s", (_name, seal) => {
    expect(seal).toThrow(new Error("invalid_delivery_source"));
  });

  it("are not made for a removed device", () => {
    const removed = built(
      removeDevices({ registry, signer: phone, deviceIDs: [tablet.deviceID], epochKey }),
    );
    const deliveries = sealEpochDeliveries({ ...source, ...removed });
    expect(deliveries).toHaveLength(1);
    expect(openEpochDelivery(deliveries[0], removed.registry, tablet)).toEqual(
      refused("other_recipient"),
    );
  });

  it("stay under the size a server takes", () => {
    for (const { body } of [toTablet, recoveryPackage]) {
      expect(toByteArray(body).length).toBeLessThan(MAX_DELIVERY_BODY_BYTES);
    }
  });

  it("carry their signature as the registry carries its own", () => {
    expect(hexToBytes(toTablet.sig)).toHaveLength(64);
    expect(toTablet).not.toHaveProperty("cosig");
  });
});
