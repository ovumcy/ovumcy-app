import { bytesToHex } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";
import * as fc from "fast-check";

import { built, deviceNamed, keysNamed, signedEntries } from "../test/registry-fixture";
import type { StoredDeviceKeys } from "./device-keys";
import { openDeviceLabel, sealDeviceLabel } from "./protocol-v2-device-label";
import type { ProtocolV2Keys } from "./protocol-v2-keys";
import { isKeyOfEntry, verifyRegistryChain } from "./protocol-v2-registry";
import {
  type BuiltEntry,
  changePhrase,
  createRegistry,
  joinRegistry,
  removeDevices,
  renameDevice,
} from "./protocol-v2-registry-builder";
import { acceptRegistry } from "./protocol-v2-registry-trust";
import type { SignedObject } from "./protocol-v2-signed-object";
import { NO_REGISTRY_TRUST } from "./registry-trust-record";

type List = {
  newest: BuiltEntry;
  phrase: ProtocolV2Keys;
  devices: StoredDeviceKeys[];
  /** Names used so far; a removed device never comes back. */
  used: number;
};

type Step = { kind: "join" | "replace" | "remove" | "rename" | "phrase"; pick: number };

const stepArb: fc.Arbitrary<Step> = fc.record({
  kind: fc.constantFrom("join", "replace", "remove", "rename", "phrase"),
  pick: fc.nat(1000),
});

function start(): List {
  const phrase = keysNamed("phrase-0");
  const device = deviceNamed("device-0");
  return {
    newest: createRegistry({ device, label: "device-0", recovery: phrase }),
    phrase,
    devices: [device],
    used: 1,
  };
}

/** Does the step, or the closest one the list allows. */
function advance({ newest, phrase, devices, used }: List, { kind, pick }: Step): List {
  const { registry, epochKey } = newest;
  const signer = devices[pick % devices.length]!;
  const others = devices.filter((device) => device !== signer);
  const label = `name ${pick}`;

  if (kind === "join" || kind === "replace") {
    const device = deviceNamed(`device-${used}`);
    const gone = kind === "replace" ? [signer] : [];
    return {
      newest: built(
        joinRegistry({
          registry,
          device,
          label,
          recovery: phrase,
          removeDeviceIDs: gone.map(({ deviceID }) => deviceID),
          epochKey,
        }),
      ),
      phrase,
      devices: [...devices.filter((listed) => !gone.includes(listed)), device],
      used: used + 1,
    };
  }
  if (kind === "remove" && others.length > 0) {
    const gone = others[pick % others.length]!;
    return {
      newest: built(
        removeDevices({ registry, signer, deviceIDs: [gone.deviceID], epochKey }),
      ),
      phrase,
      devices: devices.filter((listed) => listed !== gone),
      used,
    };
  }
  if (kind === "phrase") {
    const newPhrase = keysNamed(`phrase-${used}`);
    return {
      newest: built(changePhrase({ registry, signer, newPhrase, epochKey })),
      phrase: newPhrase,
      devices,
      used: used + 1,
    };
  }
  const { deviceID } = devices[pick % devices.length]!;
  return {
    newest: built(renameDevice({ registry, signer, deviceID, label, epochKey })),
    phrase,
    devices,
    used,
  };
}

const listArb = (minLength: number) =>
  fc
    .array(stepArb, { minLength, maxLength: 7 })
    .map((steps) => steps.reduce(advance, start()));

const chainOf = ({ newest }: List) => signedEntries(newest.registry);

function flipBit(bytes: Uint8Array, at: number): Uint8Array {
  const changed = Uint8Array.from(bytes);
  changed[Math.floor(at / 8) % bytes.length]! ^= 1 << (at % 8);
  return changed;
}

function flipBitOf(entry: SignedObject, at: number): SignedObject {
  const body = toByteArray(entry.body);
  const bit = at % ((body.length + 64) * 8);
  if (bit < body.length * 8) {
    return { ...entry, body: fromByteArray(flipBit(body, bit)) };
  }
  const digit = Math.floor((bit - body.length * 8) / 4);
  const other = (Number.parseInt(entry.sig.charAt(digit), 16) ^ (1 << (bit % 4))).toString(16);
  return { ...entry, sig: entry.sig.slice(0, digit) + other + entry.sig.slice(digit + 1) };
}

describe("registry chains (property)", () => {
  it("every series of allowed changes is accepted, by its own devices and from the start", () => {
    fc.assert(
      fc.property(listArb(0), fc.nat(), (list, pick) => {
        const chain = chainOf(list);
        const { registry } = list.newest;
        expect(registry.newest.body.devices.map(({ device_id }) => device_id)).toEqual(
          list.devices.map(({ deviceID }) => deviceID),
        );
        // A device that stopped anywhere on the way takes the whole chain.
        const { body, hash } = registry.entries[pick % chain.length]!;
        const trust = { ...NO_REGISTRY_TRUST, trusted: { seq: body.seq, hash } };
        expect(acceptRegistry(chain, { trust, registry: null }).ok).toBe(true);
      }),
      { numRuns: 25 },
    );
  });

  it("the commitment to the epoch key changes with the epoch, and only then", () => {
    fc.assert(
      fc.property(listArb(1), ({ newest: { registry, epochKey } }) => {
        const bodies = registry.entries.map(({ body }) => body);
        bodies.slice(1).forEach((body, index) => {
          const before = bodies[index]!;
          expect(body.epoch_key_commit === before.epoch_key_commit).toBe(
            body.epoch === before.epoch,
          );
        });
        expect(isKeyOfEntry(epochKey, registry.newest.body)).toBe(true);
      }),
      { numRuns: 15 },
    );
  });

  it("no key that was ever in a chain comes back, for a device or as the phrase", () => {
    fc.assert(
      fc.property(listArb(1), fc.nat(), fc.boolean(), ({ newest, phrase, devices, used }, pick, ofPhrase) => {
        const { registry, epochKey } = newest;
        const name = `${ofPhrase ? "phrase" : "device"}-${pick % used}`;
        const keys = ofPhrase ? keysNamed(name) : deviceNamed(name).keys;
        const wasListed = registry.entries.some(({ body }) =>
          [body.recovery_sig_pk, ...body.devices.map(({ sig_pk }) => sig_pk)].includes(
            bytesToHex(keys.signingPublicKey),
          ),
        );
        const joined = joinRegistry({
          registry,
          device: { ...deviceNamed("fresh"), keys } as StoredDeviceKeys,
          label: "x",
          recovery: phrase,
          removeDeviceIDs: [],
          epochKey,
        });
        const change = () =>
          changePhrase({ registry, signer: devices[0]!, newPhrase: keys, epochKey });

        if (wasListed) {
          expect(joined).toEqual({ ok: false, reason: "device_known" });
          expect(change).toThrow("invalid_registry_change");
        } else {
          expect(joined.ok).toBe(true);
          expect(change()).toMatchObject({ ok: true });
        }
      }),
      { numRuns: 25 },
    );
  });

  it("no chain with one changed bit is accepted", () => {
    fc.assert(
      fc.property(listArb(0), fc.nat(), fc.nat(), (list, pick, at) => {
        const chain = chainOf(list);
        const index = pick % chain.length;
        const changed = chain.map((entry, place) =>
          place === index ? flipBitOf(entry, at) : entry,
        );
        expect(verifyRegistryChain(changed)).toMatchObject({ ok: false, index });
      }),
      { numRuns: 40 },
    );
  });

  it("no chain without one of its entries, or with two of them swapped, is accepted", () => {
    fc.assert(
      fc.property(listArb(1), fc.nat(), (list, pick) => {
        const chain = chainOf(list);
        const { registry } = list.newest;
        const { body, hash } = registry.newest;
        const trust = { ...NO_REGISTRY_TRUST, trusted: { seq: body.seq, hash } };
        const index = pick % chain.length;
        const without = chain.toSpliced(index, 1);
        expect(acceptRegistry(without, { trust, registry }).ok).toBe(false);
        expect(acceptRegistry(without, { trust, registry: null }).ok).toBe(false);

        const at = pick % (chain.length - 1);
        const swapped = chain.toSpliced(at, 2, chain[at + 1]!, chain[at]!);
        expect(verifyRegistryChain(swapped)).toMatchObject({ reason: "broken", index: at });
      }),
      { numRuns: 25 },
    );
  });
});

describe("device names (property)", () => {
  const context = {
    epochKey: new Uint8Array(32).fill(1),
    scopeID: "ab".repeat(16),
    deviceID: "cd".repeat(16),
  };
  const bytesOf = (text: string) => new TextEncoder().encode(text);

  it("open as they were written, or cut at a whole character, and always take 104 bytes", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 80 }), (label) => {
        const sealed = sealDeviceLabel(label, context);
        const opened = openDeviceLabel(sealed, context);

        expect(toByteArray(sealed)).toHaveLength(104);
        expect(opened).not.toBeNull();
        expect(label.startsWith(opened!)).toBe(true);
        expect(bytesOf(opened!).length).toBeLessThanOrEqual(63);
        const [next] = label.slice(opened!.length);
        if (next !== undefined) {
          const character = String.fromCodePoint(label.codePointAt(opened!.length)!);
          expect(bytesOf(opened! + character).length).toBeGreaterThan(63);
        }
      }),
    );
  });

  it("do not open for another device, scope or epoch key, or with one bit changed", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }), fc.nat(), (label, at) => {
        const sealed = sealDeviceLabel(label, context);
        expect(openDeviceLabel(sealed, { ...context, deviceID: "ce".repeat(16) })).toBeNull();
        expect(openDeviceLabel(sealed, { ...context, scopeID: "ac".repeat(16) })).toBeNull();
        expect(
          openDeviceLabel(sealed, { ...context, epochKey: new Uint8Array(32).fill(2) }),
        ).toBeNull();
        const changed = fromByteArray(flipBit(toByteArray(sealed), at % (104 * 8)));
        expect(openDeviceLabel(changed, context)).toBeNull();
      }),
    );
  });

  it("are null for anything of another form", () => {
    for (const text of ["", "?", fromByteArray(new Uint8Array(103)), fromByteArray(new Uint8Array(105))]) {
      expect(openDeviceLabel(text, context)).toBeNull();
    }
  });
});
