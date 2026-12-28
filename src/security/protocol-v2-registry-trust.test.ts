import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToNumberLE, numberToBytesLE } from "@noble/curves/utils.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { toByteArray } from "base64-js";

import {
  built,
  craftEntry,
  laptop,
  otherPhrase,
  phone,
  phrase,
  signedEntries,
  tablet,
  twoDevices,
} from "../test/registry-fixture";
import type { ProtocolV2Keys } from "./protocol-v2-keys";
import { MAX_REGISTRY_ENTRIES, type VerifiedRegistry } from "./protocol-v2-registry";
import {
  type BuiltEntry,
  changePhrase,
  createRegistry,
  joinRegistry,
  removeDevices,
  renameDevice,
} from "./protocol-v2-registry-builder";
import {
  acceptRegistry,
  acceptRegistryWithPhrase,
  type RegistryAnchor,
  restoreStoredRegistry,
  settleTrust,
} from "./protocol-v2-registry-trust";
import { hashRegistryEntry } from "./protocol-v2-signature";
import type { SignedObject } from "./protocol-v2-signed-object";
import {
  NO_REGISTRY_TRUST,
  type PendingEntry,
  type RegistryTrust,
  type TrustedEntry,
} from "./registry-trust-record";

const { first, second } = twoDevices();
const rename = (from: BuiltEntry, label: string) =>
  built(
    renameDevice({
      registry: from.registry,
      signer: phone,
      deviceID: phone.deviceID,
      label,
      epochKey: from.epochKey,
    }),
  );
const third = rename(second, "Renamed");
/** Another third entry, by the same device: two lists that parted after the second. */
const otherThird = rename(second, "Named otherwise");
const removal = built(
  removeDevices({
    registry: third.registry,
    signer: phone,
    deviceIDs: [tablet.deviceID],
    epochKey: third.epochKey,
  }),
);
/** The person started over: a new list, under another scope. */
const startedOver = createRegistry({ device: laptop, label: "Laptop", recovery: phrase });

const entryOf = ({ newest }: VerifiedRegistry): TrustedEntry => ({
  seq: newest.body.seq,
  hash: newest.hash,
});
const pendingOf = ({ registry, epochKey }: BuiltEntry): PendingEntry => ({
  ...entryOf(registry),
  ...epochKey,
});
const trusting = (
  { registry, epochKey }: BuiltEntry,
  pending: BuiltEntry | null = null,
): RegistryTrust => ({
  trusted: entryOf(registry),
  epochKey,
  pending: pending && pendingOf(pending),
});
const holding = (entry: BuiltEntry, pending: BuiltEntry | null = null): RegistryAnchor => ({
  trust: trusting(entry, pending),
  registry: entry.registry,
});
const withoutChain = (anchor: RegistryAnchor): RegistryAnchor => ({ ...anchor, registry: null });
const chainOf = ({ registry }: BuiltEntry) => signedEntries(registry);

/** A second valid signature, with a nonce Ed25519 would not have drawn. */
function signAgain({ body }: SignedObject, { signingSeed, signingPublicKey }: ProtocolV2Keys) {
  const { Fn, BASE } = ed25519.Point;
  const message = concatBytes(
    utf8ToBytes("ovumcy/v2/registry-sig"),
    hashRegistryEntry(toByteArray(body)),
  );
  const nonce = 12345n;
  const r = BASE.multiply(nonce).toBytes();
  const challenge = bytesToNumberLE(sha512(concatBytes(r, signingPublicKey, message)));
  const { scalar } = ed25519.utils.getExtendedPublicKey(signingSeed);
  const s = Fn.create(nonce + Fn.create(challenge) * scalar);
  return bytesToHex(concatBytes(r, numberToBytesLE(s, 32)));
}

describe("a chain measured against what the device trusts", () => {
  it.each([
    ["the same chain", second, second],
    ["a longer one", second, removal],
  ])("takes %s", (_name, own, received) => {
    for (const anchor of [holding(own), withoutChain(holding(own))]) {
      const accepted = acceptRegistry(chainOf(received), anchor);
      expect(accepted.ok && accepted.registry.newest.hash).toBe(received.registry.newest.hash);
    }
  });

  it("does not read an entry again that it holds already", () => {
    const own = holding(second);
    const accepted = acceptRegistry(chainOf(third), own);
    expect(accepted.ok && accepted.registry.entries[0]).toBe(second.registry.entries[0]);
  });

  it("tells a server that lost entries from one that shows another list", () => {
    const own = holding(third);
    expect(acceptRegistry(chainOf(second), own)).toEqual({ ok: false, reason: "shorter" });
    expect(acceptRegistry([], own)).toEqual({ ok: false, reason: "shorter" });
    expect(acceptRegistry(chainOf(otherThird), own)).toEqual({ ok: false, reason: "foreign" });
    expect(acceptRegistry(chainOf(startedOver), own)).toEqual({ ok: false, reason: "foreign" });
  });

  it("without its own chain, says what the trusted entry alone can show", () => {
    const own = withoutChain(holding(third));
    expect(acceptRegistry([], own)).toEqual({ ok: false, reason: "shorter" });
    // Both are valid and end before the trusted place.
    expect(acceptRegistry(chainOf(second), own)).toEqual({ ok: false, reason: "unplaced" });
    expect(acceptRegistry(chainOf(startedOver), own)).toEqual({ ok: false, reason: "unplaced" });
    expect(acceptRegistry(chainOf(otherThird), own)).toEqual({ ok: false, reason: "foreign" });
  });

  it("takes no chain on its own word when the device trusts none", () => {
    const nothing = { trust: NO_REGISTRY_TRUST, registry: null };
    expect(acceptRegistry([], nothing)).toEqual({ ok: false, reason: "empty" });
    expect(acceptRegistry(chainOf(second), nothing)).toEqual({ ok: false, reason: "unplaced" });
  });

  it("names a broken chain as such, before asking whose it is", () => {
    const [, entry] = chainOf(second);
    const broken = { ...entry!, sig: "00".repeat(64) };
    for (const anchor of [holding(first), holding(third), withoutChain(holding(first))]) {
      expect(acceptRegistry([chainOf(first)[0], broken], anchor)).toEqual({
        ok: false,
        reason: "broken",
        index: 1,
        rule: "signature",
      });
    }
  });

  it("checks a changed signature of an entry it holds", () => {
    const [genesis, entry] = chainOf(second);
    const other = { ...entry!, sig: genesis!.sig };
    expect(acceptRegistry([genesis, other], holding(second))).toMatchObject({
      reason: "broken",
      rule: "signature",
    });
  });

  it("takes the same entries under another valid signature, and calls fewer of them shorter", () => {
    const [genesis, ...rest] = chainOf(third);
    const signedAgain = { ...genesis!, sig: signAgain(genesis!, phrase) };
    expect(signedAgain.sig).not.toBe(genesis!.sig);
    expect(acceptRegistry([signedAgain, ...rest], holding(third)).ok).toBe(true);
    expect(acceptRegistry([signedAgain], holding(third))).toEqual({
      ok: false,
      reason: "shorter",
    });
  });

  it("refuses more entries than a chain may hold, whatever they are", () => {
    const many = Array<unknown>(MAX_REGISTRY_ENTRIES + 1).fill(null);
    expect(acceptRegistry(many, holding(first))).toEqual({ ok: false, reason: "too_long" });
  });

  it("reports an entry after its own chain that may not follow", () => {
    const { body, hash } = second.registry.newest;
    const unchanged = craftEntry(
      { ...body, seq: 2, prev: hash, signer: phone.deviceID },
      phone.keys,
    );
    expect(acceptRegistry([...chainOf(second), unchanged], holding(second))).toEqual({
      ok: false,
      reason: "broken",
      index: 2,
      rule: "no_change",
    });
  });
});

describe("an entry this device sent and got no answer for", () => {
  it("makes a list it started over its own", () => {
    const own = holding(third, startedOver);
    const accepted = acceptRegistry(chainOf(startedOver), own);
    expect(accepted.ok && accepted.registry.newest.hash).toBe(startedOver.registry.newest.hash);
  });

  it("makes a list it joined its own", () => {
    const joining: RegistryAnchor = {
      trust: { ...NO_REGISTRY_TRUST, pending: pendingOf(second) },
      registry: null,
    };
    expect(acceptRegistry(chainOf(third), joining).ok).toBe(true);
    expect(acceptRegistry(chainOf(first), joining)).toEqual({ ok: false, reason: "unplaced" });
  });

  it("does not stand in for the trusted entry otherwise", () => {
    // The device sent `otherThird`, then moved on to `third` in its place.
    expect(acceptRegistry(chainOf(otherThird), holding(third, otherThird))).toEqual({
      ok: false,
      reason: "foreign",
    });
  });
});

describe("a chain on the word of the phrase", () => {
  const changed = built(
    changePhrase({
      registry: second.registry,
      signer: phone,
      newPhrase: otherPhrase,
      epochKey: second.epochKey,
    }),
  );

  it("is taken when its newest entry carries the keys of the phrase", () => {
    expect(acceptRegistryWithPhrase(chainOf(second), phrase).ok).toBe(true);
    expect(acceptRegistryWithPhrase(chainOf(changed), otherPhrase).ok).toBe(true);
  });

  it("tells a replaced phrase from one that never was this list's", () => {
    expect(acceptRegistryWithPhrase(chainOf(changed), phrase)).toEqual({
      ok: false,
      reason: "phrase_replaced",
    });
    expect(acceptRegistryWithPhrase(chainOf(second), otherPhrase)).toEqual({
      ok: false,
      reason: "phrase_unknown",
    });
  });

  it("says nothing about the phrase when the chain is not valid", () => {
    expect(acceptRegistryWithPhrase([], phrase)).toEqual({ ok: false, reason: "empty" });
    expect(acceptRegistryWithPhrase(chainOf(second).slice(1), phrase)).toMatchObject({
      reason: "broken",
      rule: "sequence",
    });
  });

  it("does not take the phrase when only one of its keys fits", () => {
    const half = { ...phrase, kemPublicKey: otherPhrase.kemPublicKey };
    expect(acceptRegistryWithPhrase(chainOf(second), half)).toEqual({
      ok: false,
      reason: "phrase_unknown",
    });
  });
});

describe("the stored chain", () => {
  const lengthOf = (stored: BuiltEntry | null, trust: RegistryTrust) =>
    restoreStoredRegistry(stored ? chainOf(stored) : [], trust)?.entries.length ?? null;

  it("comes back with the entries stored after the trusted one", () => {
    expect(lengthOf(second, trusting(second))).toBe(2);
    expect(lengthOf(removal, trusting(second))).toBe(4);
  });

  it("comes back without a tail that is not valid", () => {
    const [, , entry] = chainOf(third);
    const stored = [...chainOf(second), { ...entry!, sig: "00".repeat(64) }];
    expect(restoreStoredRegistry(stored, trusting(second))?.entries).toHaveLength(2);
  });

  it("is missing when it does not reach the trusted entry", () => {
    expect(lengthOf(null, trusting(first))).toBeNull();
    expect(lengthOf(first, trusting(second))).toBeNull();
    expect(lengthOf(otherThird, trusting(third))).toBeNull();
    expect(lengthOf(second, NO_REGISTRY_TRUST)).toBeNull();
  });

  it("comes back by the entry the device sent, once the trusted one is not in it", () => {
    expect(lengthOf(startedOver, trusting(third, startedOver))).toBe(1);
    expect(lengthOf(second, { ...NO_REGISTRY_TRUST, pending: pendingOf(second) })).toBe(2);
    expect(lengthOf(otherThird, trusting(third, otherThird))).toBeNull();
  });
});

describe("what the device trusts after it accepted a chain", () => {
  it("keeps the key while the epoch stays", () => {
    expect(settleTrust(trusting(second), third.registry)).toEqual(trusting(third));
  });

  it("drops the key of an epoch that is over", () => {
    expect(settleTrust(trusting(third), removal.registry)).toEqual({
      trusted: entryOf(removal.registry),
      epochKey: null,
      pending: null,
    });
  });

  it("turns the pending key into the current one when its entry arrived", () => {
    expect(settleTrust(trusting(third, removal), removal.registry)).toEqual(trusting(removal));
    const after = rename(removal, "Later");
    expect(settleTrust(trusting(third, removal), after.registry)).toEqual(trusting(after));
  });

  it("takes no pending key when a later entry changed the epoch again", () => {
    const again = built(
      changePhrase({
        registry: removal.registry,
        signer: phone,
        newPhrase: otherPhrase,
        epochKey: removal.epochKey,
      }),
    );
    expect(settleTrust(trusting(third, removal), again.registry)).toEqual({
      trusted: entryOf(again.registry),
      epochKey: null,
      pending: null,
    });
  });

  it("keeps a pending entry whose place is still free, and drops one that lost it", () => {
    expect(settleTrust(trusting(first, third), second.registry)).toEqual(
      trusting(second, third),
    );
    expect(settleTrust(trusting(second, otherThird), third.registry)).toEqual(trusting(third));
  });

  it("keeps a start-over while the old list stands still, and drops it once that moves on", () => {
    const waiting = trusting(second, startedOver);
    expect(settleTrust(waiting, second.registry)).toEqual(waiting);
    expect(settleTrust(waiting, third.registry)).toEqual(trusting(third));
  });

  it("drops a first list of its own when the device joins another one by the phrase", () => {
    const waiting = { ...trusting(first, startedOver), trusted: null, epochKey: null };
    expect(settleTrust(waiting, second.registry)).toEqual({
      trusted: entryOf(second.registry),
      epochKey: null,
      pending: null,
    });
  });

  it("takes a list it started over, with its key, instead of the old one", () => {
    expect(settleTrust(trusting(third, startedOver), startedOver.registry)).toEqual(
      trusting(startedOver),
    );
  });

  it("keeps no key of another list", () => {
    expect(settleTrust(trusting(third), startedOver.registry)).toEqual({
      trusted: entryOf(startedOver.registry),
      epochKey: null,
      pending: null,
    });
  });

  it("holds no key after a first acceptance by the phrase", () => {
    expect(settleTrust(NO_REGISTRY_TRUST, second.registry)).toEqual({
      trusted: entryOf(second.registry),
      epochKey: null,
      pending: null,
    });
    const joined = built(
      joinRegistry({
        registry: second.registry,
        device: laptop,
        label: "Laptop",
        recovery: phrase,
        removeDeviceIDs: [],
        epochKey: second.epochKey,
      }),
    );
    expect(
      settleTrust({ ...NO_REGISTRY_TRUST, pending: pendingOf(joined) }, joined.registry),
    ).toEqual(trusting(joined));
  });
});
