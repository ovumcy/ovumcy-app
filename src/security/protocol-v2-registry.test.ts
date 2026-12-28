import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";

import {
  built,
  craftEntry,
  keysNamed,
  laptop,
  otherPhrase,
  phone,
  phrase,
  signedEntries,
  tablet,
  twoDevices,
} from "../test/registry-fixture";
import {
  continueRegistry,
  findListedDevice,
  isListedWithKeys,
  MAX_REGISTRY_ENTRIES,
  restoreRegistry,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "./protocol-v2-registry";
import { removeDevices, renameDevice } from "./protocol-v2-registry-builder";
import type { RegistryDevice, RegistryEntryBody } from "./protocol-v2-signed-json";
import { MAX_ENTRY_BODY_BYTES, type SignedObject } from "./protocol-v2-signed-object";

// Every rule on its own is in the shared vectors, which the server reads too
// (`protocol-v2-vectors.test.ts`). This suite holds what a vector cannot say.

const { first, second } = twoDevices();
const removed = built(
  removeDevices({
    registry: second.registry,
    signer: phone,
    deviceIDs: [tablet.deviceID],
    epochKey: second.epochKey,
  }),
);
const chain = signedEntries(removed.registry);

/** The next entry of a chain, signed by the phone and changed as given. */
function next(
  { newest }: VerifiedRegistry,
  change: Partial<RegistryEntryBody>,
): SignedObject {
  return craftEntry(
    {
      ...newest.body,
      seq: newest.body.seq + 1,
      prev: newest.hash,
      signer: phone.deviceID,
      cosigner: null,
      ...change,
    },
    phone.keys,
  );
}

/** An entry whose body starts as given and is no entry of this version. */
function entryOfText(text: string): SignedObject {
  return { body: fromByteArray(utf8ToBytes(text)), sig: "00".repeat(64) };
}

function listedLaptop(change: Partial<RegistryDevice> = {}): RegistryDevice {
  return {
    device_id: laptop.deviceID,
    sig_pk: bytesToHex(laptop.keys.signingPublicKey),
    kem_suite: 1,
    kem_pk: fromByteArray(laptop.keys.kemPublicKey),
    label_ct: fromByteArray(new Uint8Array(104)),
    ...change,
  };
}

describe("registry chain", () => {
  it("takes a chain from its first entry on, and keeps every entry as received", () => {
    const checked = verifyRegistryChain(chain);
    if (!checked.ok) {
      throw new Error(checked.reason);
    }
    expect(checked.registry.entries.map(({ body }) => body.seq)).toEqual([0, 1, 2]);
    expect(signedEntries(checked.registry)).toEqual(chain);
    expect(checked.registry.newest).toBe(checked.registry.entries[2]);
  });

  it("reports no entries as empty", () => {
    expect(verifyRegistryChain([])).toEqual({ ok: false, reason: "empty" });
  });

  it("refuses more entries than a chain may hold before it reads one", () => {
    const many = Array<unknown>(MAX_REGISTRY_ENTRIES + 1).fill(null);
    expect(verifyRegistryChain(many)).toEqual({ ok: false, reason: "too_long" });
    expect(continueRegistry(first.registry, many.slice(1))).toEqual({
      ok: false,
      reason: "too_long",
    });
    expect(verifyRegistryChain(many.slice(1))).toEqual({
      ok: false,
      reason: "malformed",
      index: 0,
    });
  });

  const entry = chain[1]!;
  it.each<[string, unknown]>([
    ["null", null],
    ["text", entry.body],
    ["no body", { sig: entry.sig }],
    ["no signature", { body: entry.body }],
    ["a signature in uppercase", { ...entry, sig: entry.sig.toUpperCase() }],
    ["a cut signature", { ...entry, sig: entry.sig.slice(2) }],
    ["an empty co-signature", { ...entry, cosig: "" }],
    ["a co-signature of null", { ...entry, cosig: null }],
    ["base64 with a line break", { ...entry, body: `${entry.body.slice(0, 76)}\n${entry.body.slice(76)}` }],
    ["a body that is no entry", { ...entry, body: fromByteArray(new Uint8Array(3)) }],
    ["a body over the size limit", { ...entry, body: fromByteArray(new Uint8Array(MAX_ENTRY_BODY_BYTES + 1)) }],
  ])("reports an entry that is %s as malformed, with its place", (_name, value) => {
    expect(verifyRegistryChain([chain[0], value, chain[2]])).toEqual({
      ok: false,
      reason: "malformed",
      index: 1,
    });
  });

  const later = entryOfText('{"format":2,"anything":');
  it.each<[string, unknown]>([
    ["alone", later],
    ["with signatures of another form", { ...later, sig: "a longer one", cosig: 1 }],
    ["without a signature", { body: later.body }],
    ["at the size limit", entryOfText('{"format":2,'.padEnd(MAX_ENTRY_BODY_BYTES))],
  ])("reports a later format %s as unsupported, with its place", (_name, value) => {
    expect(verifyRegistryChain([chain[0], value, chain[2]])).toEqual({
      ok: false,
      reason: "unsupported",
      index: 1,
    });
  });

  it.each<[string, unknown]>([
    ["over the size limit", entryOfText('{"format":2,'.padEnd(MAX_ENTRY_BODY_BYTES + 1))],
    ["with nothing after it", entryOfText('{"format":2}')],
    ["with no number", entryOfText('{"format":,')],
    ["cut inside the number", entryOfText('{"format":2')],
    ["that is this one, with signatures of another form", { ...chain[1], sig: "a longer one" }],
  ])("reports a format %s as malformed", (_name, value) => {
    expect(verifyRegistryChain([chain[0], value])).toEqual({
      ok: false,
      reason: "malformed",
      index: 1,
    });
  });

  it("reports the first fault, so a later format hides no broken entry before it", () => {
    expect(verifyRegistryChain([chain[0], chain[2], later])).toMatchObject({
      reason: "broken",
      index: 1,
    });
  });

  it("ignores members of the wire object that carry nothing signed", () => {
    const received = { ...chain[0], stored_at: "2026-12-28" };
    const checked = verifyRegistryChain([received]);
    expect(checked.ok && checked.registry.newest.signed).toEqual(chain[0]);
  });

  it("checks new entries against every device the chain ever listed", () => {
    const following = [
      next(removed.registry, {
        devices: [
          ...removed.registry.newest.body.devices,
          listedLaptop({ sig_pk: bytesToHex(tablet.keys.signingPublicKey) }),
        ],
      }),
    ];
    const refusal = { ok: false, reason: "broken", index: 3, rule: "known_device" };
    expect(continueRegistry(removed.registry, following)).toEqual(refusal);
    expect(verifyRegistryChain([...chain, ...following])).toEqual(refusal);
  });

  it("returns the same chain when nothing follows", () => {
    expect(continueRegistry(first.registry, [])).toEqual({
      ok: true,
      registry: first.registry,
    });
  });

  it.each<[string, RegistryDevice[]]>([
    ["the same new device twice", [listedLaptop(), listedLaptop()]],
    [
      "two new devices with one sealing key",
      [
        listedLaptop(),
        listedLaptop({
          device_id: "ab".repeat(16),
          sig_pk: bytesToHex(keysNamed("x").signingPublicKey),
        }),
      ],
    ],
  ])("refuses %s", (_name, added) => {
    const { registry } = first;
    const following = next(registry, {
      devices: [...registry.newest.body.devices, ...added],
    });
    expect(continueRegistry(registry, [following])).toEqual({
      ok: false,
      reason: "broken",
      index: 1,
      rule: "known_device",
    });
  });

  it("takes a new epoch as a change of its own", () => {
    const { registry } = first;
    const following = next(registry, { epoch: 2, epoch_key_commit: "ab".repeat(32) });
    expect(continueRegistry(registry, [following]).ok).toBe(true);
  });

  it("refuses new recovery keys that cannot be used, whoever co-signs them", () => {
    const { registry } = first;
    const body: RegistryEntryBody = {
      ...registry.newest.body,
      seq: 1,
      prev: registry.newest.hash,
      epoch: 2,
      recovery_sig_pk: bytesToHex(otherPhrase.signingPublicKey),
      recovery_kem_pk: fromByteArray(otherPhrase.kemPublicKey.map((byte, index, key) => (index < key.length - 32 ? byte : 0))),
      signer: phone.deviceID,
      cosigner: "recovery",
    };
    expect(
      continueRegistry(registry, [craftEntry(body, phone.keys, otherPhrase)]),
    ).toMatchObject({ reason: "broken", rule: "unusable_key" });
  });

  it("finds a device by its id and tells its keys from others", () => {
    const { body } = second.registry.newest;
    expect(findListedDevice(body, tablet.deviceID)).toBe(body.devices[1]);
    expect(findListedDevice(body, laptop.deviceID)).toBeUndefined();
    expect(isListedWithKeys(body, tablet.deviceID, tablet.keys)).toBe(true);
    expect(isListedWithKeys(body, tablet.deviceID, phone.keys)).toBe(false);
    expect(
      isListedWithKeys(body, tablet.deviceID, { ...tablet.keys, kemPublicKey: phone.keys.kemPublicKey }),
    ).toBe(false);
    expect(isListedWithKeys(body, laptop.deviceID, laptop.keys)).toBe(false);
  });
});

describe("a stored chain", () => {
  it("comes back up to the entry with the given hash", () => {
    const { hash } = second.registry.newest;
    const restored = restoreRegistry(chain, hash);
    expect(restored?.newest.hash).toBe(hash);
    expect(restored?.entries).toHaveLength(2);
  });

  it("does not come back without that entry, or with a gap before it", () => {
    const { hash } = removed.registry.newest;
    expect(restoreRegistry([], hash)).toBeNull();
    expect(restoreRegistry(chain.slice(0, 2), hash)).toBeNull();
    expect(restoreRegistry(chain.slice(1), hash)).toBeNull();
    expect(restoreRegistry([chain[0], chain[2]], hash)).toBeNull();
    expect(restoreRegistry([chain[0], null, chain[2]], hash)).toBeNull();
  });

  it("does not come back with another body in the middle", () => {
    const renamed = built(
      renameDevice({
        registry: first.registry,
        signer: phone,
        deviceID: phone.deviceID,
        label: "Another",
        epochKey: first.epochKey,
      }),
    );
    expect(
      restoreRegistry([chain[0], renamed.entry, chain[2]], removed.registry.newest.hash),
    ).toBeNull();
  });
});

it("a chain under another phrase is another chain", () => {
  const other = craftEntry(
    { ...first.registry.newest.body, recovery_sig_pk: bytesToHex(otherPhrase.signingPublicKey) },
    phrase,
  );
  expect(verifyRegistryChain([other])).toMatchObject({ reason: "broken", rule: "signature" });
});
