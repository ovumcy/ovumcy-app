import { bytesToHex } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";

import {
  built,
  craftEntry,
  deviceNamed,
  laptop,
  otherPhrase,
  phone,
  phrase,
  signedEntries,
  tablet,
  twoDevices,
} from "../test/registry-fixture";
import type { StoredDeviceKeys } from "./device-keys";
import { openDeviceLabel } from "./protocol-v2-device-label";
import {
  MAX_REGISTRY_ENTRIES,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "./protocol-v2-registry";
import {
  type BuiltEntry,
  changePhrase,
  createRegistry,
  joinRegistry,
  removeDevices,
  renameDevice,
} from "./protocol-v2-registry-builder";
import type { RegistryDevice } from "./protocol-v2-signed-json";
import { MAX_ENTRY_BODY_BYTES } from "./protocol-v2-signed-object";

const { first, second } = twoDevices();

/** The names in the newest entry, as a holder of the epoch key reads them. */
function names({ registry, epochKey }: BuiltEntry): (string | null)[] {
  const { scope_id: scopeID, devices } = registry.newest.body;
  return devices.map(({ device_id: deviceID, label_ct }) =>
    openDeviceLabel(label_ct, { epochKey: epochKey.key, scopeID, deviceID }),
  );
}

function expectValid({ registry, entry }: BuiltEntry): void {
  const chain = signedEntries(registry);
  expect(chain.at(-1)).toEqual(entry);
  expect(verifyRegistryChain(chain).ok).toBe(true);
}

describe("registry entries", () => {
  it("start a list under a scope and an epoch key of its own", () => {
    const again = createRegistry({ device: phone, label: "Phone", recovery: phrase });
    expectValid(first);
    expect(first.registry.newest.body).toMatchObject({
      seq: 0,
      epoch: 1,
      signer: "recovery",
      cosigner: null,
      revoked: [],
      devices: [{ device_id: phone.deviceID, added_seq: 0 }],
    });
    expect(first.epochKey.epoch).toBe(1);
    expect(names(first)).toEqual(["Phone"]);
    expect(again.registry.newest.body.scope_id).not.toBe(first.registry.newest.body.scope_id);
    expect(again.epochKey.key).not.toEqual(first.epochKey.key);
  });

  it("add a device on the word of the phrase, in the same epoch", () => {
    expectValid(second);
    expect(second.registry.newest.body).toMatchObject({ seq: 1, epoch: 1, signer: "recovery" });
    expect(second.epochKey).toEqual(first.epochKey);
    expect(names(second)).toEqual(["Phone", "Tablet"]);
    // Nobody signed the phone's name again: it stands as it was.
    expect(second.registry.newest.body.devices[0]).toEqual(first.registry.newest.body.devices[0]);
  });

  it("add a device and remove the ones not kept in one step, in a new epoch", () => {
    const joined = built(
      joinRegistry({
        registry: second.registry,
        device: laptop,
        label: "Laptop",
        recovery: phrase,
        removeDeviceIDs: [phone.deviceID, tablet.deviceID],
        epochKey: second.epochKey,
      }),
    );
    expectValid(joined);
    expect(joined.registry.newest.body).toMatchObject({
      epoch: 2,
      revoked: [phone.deviceID, tablet.deviceID],
      devices: [{ device_id: laptop.deviceID, added_seq: 2 }],
    });
    expect(joined.epochKey.epoch).toBe(2);
    expect(joined.epochKey.key).not.toEqual(second.epochKey.key);
    expect(names(joined)).toEqual(["Laptop"]);
  });

  it("remove a device in a new epoch, with every name sealed again", () => {
    const removed = built(
      removeDevices({
        registry: second.registry,
        signer: tablet,
        // Named twice by a screen that lists it twice.
        deviceIDs: [phone.deviceID, phone.deviceID],
        epochKey: second.epochKey,
      }),
    );
    expectValid(removed);
    expect(removed.registry.newest.body).toMatchObject({
      epoch: 2,
      signer: tablet.deviceID,
      revoked: [phone.deviceID],
    });
    expect(names(removed)).toEqual(["Tablet"]);
    expect(names({ ...removed, epochKey: second.epochKey })).toEqual([null]);
  });

  it("change a name in the same epoch, and no other name", () => {
    const renamed = built(
      renameDevice({
        registry: second.registry,
        signer: phone,
        deviceID: tablet.deviceID,
        label: "Kitchen",
        epochKey: second.epochKey,
      }),
    );
    expectValid(renamed);
    expect(renamed.epochKey).toEqual(second.epochKey);
    expect(names(renamed)).toEqual(["Phone", "Kitchen"]);
    expect(renamed.registry.newest.body.devices[0]).toEqual(
      second.registry.newest.body.devices[0],
    );
  });

  it("change the phrase with both signatures, in a new epoch", () => {
    const changed = built(
      changePhrase({
        registry: second.registry,
        signer: phone,
        newPhrase: otherPhrase,
        epochKey: second.epochKey,
      }),
    );
    expectValid(changed);
    expect(changed.entry.cosig).toMatch(/^[0-9a-f]{128}$/);
    expect(changed.registry.newest.body).toMatchObject({
      epoch: 2,
      signer: phone.deviceID,
      cosigner: "recovery",
      recovery_sig_pk: bytesToHex(otherPhrase.signingPublicKey),
      recovery_kem_pk: fromByteArray(otherPhrase.kemPublicKey),
      revoked: [],
    });
    expect(names(changed)).toEqual(["Phone", "Tablet"]);
  });

  it("go on without a name that no key opens", () => {
    const { body, hash } = first.registry.newest;
    const unnamed: RegistryDevice[] = body.devices.map((device) => ({
      ...device,
      label_ct: fromByteArray(new Uint8Array(41)),
    }));
    const checked = verifyRegistryChain([
      first.entry,
      craftEntry({ ...body, seq: 1, prev: hash, devices: unnamed }, phrase),
    ]);
    if (!checked.ok) {
      throw new Error(checked.reason);
    }
    const changed = built(
      changePhrase({
        registry: checked.registry,
        signer: phone,
        newPhrase: otherPhrase,
        epochKey: first.epochKey,
      }),
    );
    expect(names(changed)).toEqual([""]);
  });
});

describe("a change that cannot be made", () => {
  const { registry, epochKey } = second;

  it("is refused for a device that is not listed, or not with these keys", () => {
    const refusal = { ok: false, reason: "signer_not_listed" };
    const swapped = { ...tablet, deviceID: phone.deviceID } as StoredDeviceKeys;
    for (const signer of [laptop, swapped]) {
      expect(
        removeDevices({ registry, signer, deviceIDs: [tablet.deviceID], epochKey }),
      ).toEqual(refusal);
      expect(
        renameDevice({ registry, signer, deviceID: phone.deviceID, label: "x", epochKey }),
      ).toEqual(refusal);
      expect(changePhrase({ registry, signer, newPhrase: otherPhrase, epochKey })).toEqual(refusal);
    }
  });

  it("is refused for a device to remove or rename that is not listed", () => {
    const refusal = { ok: false, reason: "device_not_listed" };
    expect(
      removeDevices({ registry, signer: phone, deviceIDs: [laptop.deviceID], epochKey }),
    ).toEqual(refusal);
    expect(
      renameDevice({ registry, signer: phone, deviceID: laptop.deviceID, label: "x", epochKey }),
    ).toEqual(refusal);
  });

  it("is refused for a device that was listed before, also after it was removed", () => {
    const removed = built(
      removeDevices({ registry, signer: phone, deviceIDs: [tablet.deviceID], epochKey }),
    );
    const sameKeys = { ...tablet, deviceID: laptop.deviceID } as StoredDeviceKeys;
    for (const [list, device] of [
      [second, phone],
      [removed, tablet],
      [removed, sameKeys],
    ] as const) {
      expect(
        joinRegistry({
          registry: list.registry,
          device,
          label: "Again",
          recovery: phrase,
          removeDeviceIDs: [],
          epochKey: list.epochKey,
        }),
      ).toEqual({ ok: false, reason: "device_known" });
    }
  });

  it("is refused once the chain is full", () => {
    const full = {
      ...registry,
      entries: Array(MAX_REGISTRY_ENTRIES).fill(registry.newest),
    } as VerifiedRegistry;
    expect(
      removeDevices({ registry: full, signer: phone, deviceIDs: [tablet.deviceID], epochKey }),
    ).toEqual({ ok: false, reason: "chain_full" });
  });

  it("is refused when the list no longer fits an entry", () => {
    const { body } = registry.newest;
    const [device] = body.devices;
    const crowded = {
      ...registry,
      newest: {
        ...registry.newest,
        body: { ...body, devices: Array(Math.ceil(MAX_ENTRY_BODY_BYTES / 1624)).fill(device) },
      },
    } as VerifiedRegistry;
    expect(
      joinRegistry({
        registry: crowded,
        device: laptop,
        label: "Laptop",
        recovery: phrase,
        removeDeviceIDs: [],
        epochKey,
      }),
    ).toEqual({ ok: false, reason: "entry_too_large" });
  });

  it.each<[string, () => unknown]>([
    [
      "the key of another epoch",
      () =>
        renameDevice({
          registry,
          signer: phone,
          deviceID: phone.deviceID,
          label: "x",
          epochKey: { ...epochKey, epoch: 2 },
        }),
    ],
    [
      "a device that removes itself",
      () => removeDevices({ registry, signer: phone, deviceIDs: [phone.deviceID], epochKey }),
    ],
    [
      "nothing to remove",
      () => removeDevices({ registry, signer: phone, deviceIDs: [], epochKey }),
    ],
    [
      "the phrase that is in place already",
      () => changePhrase({ registry, signer: phone, newPhrase: phrase, epochKey }),
    ],
    [
      "another phrase than the list's",
      () =>
        joinRegistry({
          registry,
          device: laptop,
          label: "Laptop",
          recovery: otherPhrase,
          removeDeviceIDs: [],
          epochKey,
        }),
    ],
    [
      "a phrase key nobody can seal to, for a first entry",
      () =>
        createRegistry({
          device: phone,
          label: "Phone",
          recovery: { ...phrase, kemPublicKey: phrase.kemPublicKey.slice().fill(0, -32) },
        }),
    ],
  ])("throws, without a detail, when the caller passes %s", (_name, build) => {
    expect(build).toThrow(new Error("invalid_registry_change"));
  });

  it("leaves the chain it was asked to change as it was", () => {
    const before = JSON.stringify(registry);
    removeDevices({ registry, signer: phone, deviceIDs: [tablet.deviceID], epochKey });
    joinRegistry({
      registry,
      device: deviceNamed("another"),
      label: "Another",
      recovery: phrase,
      removeDeviceIDs: [phone.deviceID],
      epochKey,
    });
    expect(JSON.stringify(registry)).toBe(before);
  });
});
