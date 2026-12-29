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
import { openEpochDelivery, sealEpochDelivery } from "./protocol-v2-key-delivery";
import {
  isKeyOfEntry,
  MAX_REGISTRY_ENTRIES,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "./protocol-v2-registry";
import {
  type BuildRefusal,
  type BuiltEntry,
  changePhrase,
  createRegistry,
  findJoinRefusal,
  joinRegistry,
  removeDevices,
  renameDevice,
} from "./protocol-v2-registry-builder";
import { acceptRegistry } from "./protocol-v2-registry-trust";
import {
  encodeRegistryEntryBody,
  type RegistryDevice,
  type RegistryEntryBody,
} from "./protocol-v2-signed-json";
import { MAX_ENTRY_BODY_BYTES } from "./protocol-v2-signed-object";
import { NO_REGISTRY_TRUST } from "./registry-trust-record";

const { first, second } = twoDevices();
const WITHOUT_ANY_KEY = { withoutCurrentKey: true, earlierKey: null } as const;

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
      devices: [{ device_id: phone.deviceID }],
    });
    expect(isKeyOfEntry(first.epochKey, first.registry.newest.body)).toBe(true);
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
      devices: [{ device_id: laptop.deviceID }],
    });
    expect(isKeyOfEntry(joined.epochKey, joined.registry.newest.body)).toBe(true);
    expect(isKeyOfEntry(second.epochKey, joined.registry.newest.body)).toBe(false);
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
      devices: [{ device_id: tablet.deviceID }],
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
    });
    expect(names(changed)).toEqual(["Phone", "Tablet"]);
  });

  it.each<[string, () => BuiltEntry | BuildRefusal, number]>([
    [
      "a removal",
      () =>
        removeDevices({
          registry: second.registry,
          signer: phone,
          deviceIDs: [tablet.deviceID],
          epochKey: WITHOUT_ANY_KEY,
        }),
      1,
    ],
    [
      "a new phrase",
      () =>
        changePhrase({
          registry: second.registry,
          signer: phone,
          newPhrase: otherPhrase,
          epochKey: WITHOUT_ANY_KEY,
        }),
      2,
    ],
    [
      "a joining device that keeps one of two",
      () =>
        joinRegistry({
          registry: second.registry,
          device: laptop,
          label: "Laptop",
          recovery: phrase,
          removeDeviceIDs: [tablet.deviceID],
          epochKey: WITHOUT_ANY_KEY,
        }),
      2,
    ],
  ])("start a new epoch without any key by %s, and lose the names", (name, build, left) => {
    const entry = built(build());
    expectValid(entry);
    expect(entry.epochKey.epoch).toBe(2);
    const lost = Array(left).fill("");
    expect(names(entry)).toEqual(name.startsWith("a joining") ? ["", "Laptop"] : lost);
  });

  describe("after a listed device began an epoch with a key that it gave to nobody", () => {
    const withLaptop = built(
      joinRegistry({
        registry: second.registry,
        device: laptop,
        label: "Laptop",
        recovery: phrase,
        removeDeviceIDs: [],
        epochKey: second.epochKey,
      }),
    );
    const { body, hash } = withLaptop.registry.newest;
    const unreadable = craftEntry(
      {
        ...body,
        seq: body.seq + 1,
        prev: hash,
        epoch: 2,
        epoch_key_commit: "ab".repeat(32),
        devices: body.devices.map((device) => ({
          ...device,
          label_ct: fromByteArray(new Uint8Array(104)),
        })),
        signer: tablet.deviceID,
        cosigner: null,
      },
      tablet.keys,
    );
    const anchor = {
      trust: { ...NO_REGISTRY_TRUST, trusted: { seq: body.seq, hash } },
      registry: withLaptop.registry,
    };
    const accept = (entries: readonly unknown[]) => {
      const accepted = acceptRegistry([...signedEntries(withLaptop.registry), ...entries], anchor);
      if (!accepted.ok) {
        throw new Error(accepted.reason);
      }
      return accepted.registry;
    };
    const change = {
      registry: accept([unreadable]),
      epochKey: { withoutCurrentKey: true, earlierKey: withLaptop.epochKey },
    } as const;
    const newDevice = deviceNamed("new phone");

    it.each<[string, () => BuiltEntry | BuildRefusal, StoredDeviceKeys, string[]]>([
      [
        "a listed device",
        () => removeDevices({ ...change, signer: phone, deviceIDs: [tablet.deviceID] }),
        phone,
        ["Phone", "Laptop"],
      ],
      [
        "the recovery key",
        () =>
          joinRegistry({
            ...change,
            device: newDevice,
            label: "New phone",
            recovery: phrase,
            removeDeviceIDs: [tablet.deviceID],
          }),
        newDevice,
        ["Phone", "Laptop", "New phone"],
      ],
    ])("remove it, signed by %s, with the names of before", (_name, build, sender, left) => {
      const removed = built(build());
      expectValid(removed);
      expect(names(removed)).toEqual(left);
      // Every other device takes the entry, and the key that comes with it.
      const registry = accept([unreadable, removed.entry]);
      const delivery = sealEpochDelivery(
        { registry: removed.registry, sender, epochKey: removed.epochKey },
        laptop.deviceID,
      );
      expect(openEpochDelivery(delivery, registry, laptop)).toEqual({
        ok: true,
        epochKey: removed.epochKey,
      });
    });

    it("change no name before that", () => {
      const rename = { signer: phone, deviceID: phone.deviceID, label: "x" };
      expect(() =>
        renameDevice({ ...change, ...rename, epochKey: withLaptop.epochKey }),
      ).toThrow(new Error("invalid_registry_change"));
      expect(renameDevice({ ...change, ...rename, epochKey: change.epochKey as never })).toEqual({
        ok: false,
        reason: "epoch_key_missing",
      });
    });
  });

  it("go on without a name that no key opens", () => {
    const { body, hash } = first.registry.newest;
    const unnamed: RegistryDevice[] = body.devices.map((device) => ({
      ...device,
      label_ct: fromByteArray(new Uint8Array(104)),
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

  it("is refused in the last places, unless it only removes devices or the phrase signs it", () => {
    const refusal = { ok: false, reason: "last_places" };
    const change = { registry: endingWith({ seq: 447 }), signer: phone, epochKey };
    const rename = { deviceID: phone.deviceID, label: "x" };
    const removeDeviceIDs = [tablet.deviceID];

    expect(renameDevice({ ...change, ...rename })).toEqual(refusal);
    expect(changePhrase({ ...change, newPhrase: otherPhrase })).toEqual(refusal);
    expect(renameDevice({ ...change, ...rename, registry: endingWith({ seq: 446 }) }).ok).toBe(true);
    expect(removeDevices({ ...change, deviceIDs: removeDeviceIDs }).ok).toBe(true);
    expect(changePhrase({ ...change, newPhrase: otherPhrase, removeDeviceIDs }).ok).toBe(true);
    expect(
      joinRegistry({
        registry: endingWith({ seq: 510 }),
        device: laptop,
        label: "Laptop",
        recovery: phrase,
        removeDeviceIDs: [],
        epochKey,
      }).ok,
    ).toBe(true);
  });

  it("is refused when the list no longer fits an entry, and a device can still be removed from it", () => {
    const { body } = registry.newest;
    const devices = [...body.devices];
    for (let count = devices.length; count < 32; count += 1) {
      devices.push({
        ...devices[0]!,
        device_id: count.toString(16).padStart(32, "0"),
        sig_pk: count.toString(16).padStart(64, "0"),
        kem_pk: fromByteArray(new Uint8Array(1216).fill(count)),
      });
    }
    // The shortest texts wherever an entry after it can have longer ones.
    const crowded = endingWith({ seq: 99, devices, signer: "recovery", cosigner: null });
    const removeDeviceIDs = [tablet.deviceID];
    const largest = changePhrase({
      registry: crowded,
      signer: phone,
      newPhrase: otherPhrase,
      removeDeviceIDs,
      epochKey,
    });

    expect(sizeOf(crowded)).toBeGreaterThan(MAX_ENTRY_BODY_BYTES - 1929);
    expect(sizeOf(crowded)).toBeLessThanOrEqual(MAX_ENTRY_BODY_BYTES);
    expect(sizeOf(built(largest).registry)).toBeLessThan(sizeOf(crowded) - 1800);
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

  it("tells a device without keys what would refuse its join", () => {
    const input = { registry, label: "Laptop", recovery: phrase, removeDeviceIDs: [], epochKey };
    const { entries } = registry;
    expect(findJoinRefusal(input)).toBeNull();
    expect(registry.entries).toBe(entries);
    const removeDeviceIDs = [laptop.deviceID];
    expect(findJoinRefusal({ ...input, removeDeviceIDs })).toBe("device_not_listed");
    const full = {
      ...registry,
      entries: Array(MAX_REGISTRY_ENTRIES).fill(registry.newest),
    } as VerifiedRegistry;
    expect(findJoinRefusal({ ...input, registry: full })).toBe("chain_full");
  });

  it("is refused without the current key when nobody is removed", () => {
    expect(
      joinRegistry({
        registry,
        device: laptop,
        label: "Laptop",
        recovery: phrase,
        removeDeviceIDs: [],
        epochKey: { withoutCurrentKey: true, earlierKey: epochKey },
      }),
    ).toEqual({ ok: false, reason: "epoch_key_missing" });
  });

  it.each([null, undefined])("throws when the key is %s, and never goes on without it", (none) => {
    expect(() =>
      removeDevices({
        registry,
        signer: phone,
        deviceIDs: [tablet.deviceID],
        epochKey: none as never,
      }),
    ).toThrow(new Error("invalid_registry_change"));
  });

  /** The list as the newest entry of a longer chain. */
  function endingWith(change: Partial<RegistryEntryBody>): VerifiedRegistry {
    const newest = { ...registry.newest, body: { ...registry.newest.body, ...change } };
    return { entries: [newest], newest } as unknown as VerifiedRegistry;
  }

  const sizeOf = ({ newest }: VerifiedRegistry) => encodeRegistryEntryBody(newest.body).length;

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
      "another key than the list commits to",
      () =>
        removeDevices({
          registry,
          signer: phone,
          deviceIDs: [tablet.deviceID],
          epochKey: { ...epochKey, key: new Uint8Array(32) },
        }),
    ],
    [
      "the keys of a listed device as the new phrase",
      () => changePhrase({ registry, signer: phone, newPhrase: tablet.keys, epochKey }),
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
