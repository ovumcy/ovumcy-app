import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToNumberLE, numberToBytesLE } from "@noble/curves/utils.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { toByteArray } from "base64-js";

import {
  built,
  craftEntry,
  expectedFor,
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
  type ChainReadOrder,
  currentEpochKey,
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

/** A list that was read after `waiting` was stored, and after a backup if one is named. */
const readSince = (waiting: RegistryTrust, readAfterBackup = 0): ChainReadOrder => ({
  waitingAtRead: waiting.pending,
  readAfterBackup,
});

const entryOf = ({ newest }: VerifiedRegistry): TrustedEntry => ({
  seq: newest.body.seq,
  hash: newest.hash,
});
const pendingOf = (
  entry: BuiltEntry,
  replaced: BuiltEntry | null = null,
  expectedGeneration = 0,
): PendingEntry => ({
  ...entryOf(entry.registry),
  ...entry.epochKey,
  ...expectedFor(entry, replaced, expectedGeneration),
  highestGeneration: expectedGeneration,
  phraseFingerprint: null,
});
/** A pending start-over replaces the trusted list. */
const trusting = (
  entry: BuiltEntry,
  pending: BuiltEntry | null = null,
): RegistryTrust => ({
  ...NO_REGISTRY_TRUST,
  trusted: entryOf(entry.registry),
  epochKey: entry.epochKey,
  pending: pending && pendingOf(pending, entry),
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

  it("does not make a list its own once the old one moved on without it", () => {
    const waiting = trusting(second, startedOver);
    const own = settleTrust(waiting, third.registry, readSince(waiting));
    expect(
      acceptRegistry(chainOf(startedOver), { trust: own, registry: third.registry }),
    ).toEqual({ ok: false, reason: "foreign" });
  });

  it("does not carry a list with a bad entry after it", () => {
    const next = built(
      renameDevice({
        registry: startedOver.registry,
        signer: laptop,
        deviceID: laptop.deviceID,
        label: "Next",
        epochKey: startedOver.epochKey,
      }),
    );
    const bad = { ...next.entry, sig: "00".repeat(64) };
    for (const anchor of [holding(third, startedOver), withoutChain(holding(third, startedOver))]) {
      expect(acceptRegistry([startedOver.entry, bad], anchor)).toEqual({
        ok: false,
        reason: "broken",
        index: 1,
        rule: "signature",
      });
    }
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

  it("keeps the key of an epoch that is over, and never as the current one", () => {
    const after = settleTrust(trusting(third), removal.registry);
    expect(after).toEqual({ ...trusting(third), trusted: entryOf(removal.registry) });
    expect(currentEpochKey(after, removal.registry)).toBeNull();
    expect(currentEpochKey(trusting(removal), removal.registry)).toEqual(removal.epochKey);
    expect(currentEpochKey(NO_REGISTRY_TRUST, removal.registry)).toBeNull();
  });

  it("keeps what it did about the recovery package for the epoch and the list it belongs to", () => {
    const packageTrace = { step: "settled", replaced: "07".repeat(32) } as const;
    const tracing = (trust: RegistryTrust) => ({ ...trust, packageTrace });
    const traceAfter = (trust: RegistryTrust, { registry }: BuiltEntry) =>
      settleTrust(tracing(trust), registry).packageTrace;

    expect(traceAfter(trusting(second), third)).toBe(packageTrace);
    // Its own entry, which changes no key.
    expect(traceAfter(trusting(second, third), third)).toBe(packageTrace);
    // Another device's epoch, and the one this device began itself.
    expect(traceAfter(trusting(third), removal)).toBeNull();
    expect(traceAfter(trusting(third, removal), removal)).toBeNull();
    // Another list counts its epochs from the start again.
    expect(startedOver.registry.newest.body.epoch).toBe(third.registry.newest.body.epoch);
    expect(traceAfter(trusting(third, startedOver), startedOver)).toBeNull();
  });

  it("turns the pending key into the current one when its entry arrived", () => {
    expect(settleTrust(trusting(third, removal), removal.registry)).toEqual(trusting(removal));
    const after = rename(removal, "Later");
    expect(settleTrust(trusting(third, removal), after.registry)).toEqual(trusting(after));
  });

  it("takes the pending key for an earlier one when a later entry changed the epoch again", () => {
    const again = built(
      changePhrase({
        registry: removal.registry,
        signer: phone,
        newPhrase: otherPhrase,
        epochKey: removal.epochKey,
      }),
    );
    const after = settleTrust(trusting(third, removal), again.registry);
    expect(after).toEqual({ ...trusting(removal), trusted: entryOf(again.registry) });
    expect(currentEpochKey(after, again.registry)).toBeNull();
  });

  it("keeps a pending entry whose place is still free, and drops one that lost it", () => {
    const early = trusting(first, third);
    expect(settleTrust(early, second.registry, readSince(early))).toEqual(
      trusting(second, third),
    );
    const late = trusting(second, otherThird);
    expect(settleTrust(late, third.registry, readSince(late))).toEqual(trusting(third));
  });

  it("keeps a start-over while the old list stands still, and drops it once that moves on", () => {
    const waiting = trusting(second, startedOver);
    expect(settleTrust(waiting, second.registry, readSince(waiting))).toEqual(waiting);
    expect(settleTrust(waiting, third.registry, readSince(waiting))).toEqual(trusting(third));
  });

  it.each<[string, (waiting: PendingEntry) => ChainReadOrder | null]>([
    ["nothing says when the list was read", () => null],
    ["the list was read before it was stored", () => ({ waitingAtRead: null })],
    [
      "the list was read while another entry waited",
      () => ({ waitingAtRead: pendingOf(removal) }),
    ],
    [
      "the list was read while it waited for another list",
      (waiting) => ({ waitingAtRead: { ...waiting, expectedEntry: null } }),
    ],
    [
      "the list was read while it waited for another backup of that generation",
      (waiting) => ({ waitingAtRead: { ...waiting, expectedChecksum: "0f".repeat(32) } }),
    ],
    [
      "the list was read before a request with it expected a later backup",
      (waiting) => ({ waitingAtRead: { ...waiting, highestGeneration: 3 } }),
    ],
  ])("keeps a pending entry when %s", (_name, order) => {
    const pending = pendingOf(startedOver, second, 4);
    const waiting = { ...trusting(second), pending };
    expect(settleTrust(waiting, third.registry, order(pending)).pending).toEqual(pending);
    const withBackup = order(pending) && { ...order(pending)!, readAfterBackup: 5 };
    expect(settleTrust(waiting, second.registry, withBackup).pending).toEqual(pending);
    // The list that contains it settles it always.
    expect(settleTrust(waiting, startedOver.registry, order(pending)).pending).toBeNull();
  });

  it.each<[string, PendingEntry, BuiltEntry]>([
    ["a first list of its own, when another one is there", pendingOf(startedOver), second],
    ["a join, while the list stands where the request expects it", pendingOf(second), first],
    ["a join, when the list is another one", pendingOf(second), startedOver],
    ["a join, when the list ends before that place", pendingOf(third), first],
  ])("keeps %s", (_name, pending, shown) => {
    const waiting = { ...NO_REGISTRY_TRUST, pending };
    expect(settleTrust(waiting, shown.registry, readSince(waiting))).toEqual({
      ...NO_REGISTRY_TRUST,
      trusted: entryOf(shown.registry),
      pending,
    });
  });

  it("keeps a start-over that names another list than the device's own", () => {
    // The server replaced the list; this device answered with a start-over.
    const waiting = { ...trusting(second), pending: pendingOf(startedOver, otherThird) };
    const order = readSince(waiting, 9);
    expect(settleTrust(waiting, second.registry, order)).toEqual(waiting);
    // Neither the own list nor its backups say anything about that other one.
    expect(settleTrust(waiting, third.registry, order).pending).toEqual(waiting.pending);
  });

  it("does not take a later epoch of the old list for the end of a start-over", () => {
    expect(removal.epochKey.epoch).toBeGreaterThan(startedOver.epochKey.epoch);
    const waiting = trusting(removal, startedOver);
    expect(settleTrust(waiting, removal.registry, readSince(waiting))).toEqual(waiting);
  });

  it("drops a pending entry once a later backup is stored than its request expects", () => {
    for (const pending of [
      pendingOf(removal, null, 4),
      pendingOf(startedOver, third, 4),
    ]) {
      const waiting = { ...trusting(third), pending };
      expect(settleTrust(waiting, third.registry, readSince(waiting, 4))).toEqual(waiting);
      expect(settleTrust(waiting, third.registry, readSince(waiting))).toEqual(waiting);
      expect(settleTrust(waiting, third.registry, readSince(waiting, 5))).toEqual(
        trusting(third),
      );
    }
    // An earlier request with it, for generation 6, can still be on its way.
    const again = {
      ...trusting(third),
      pending: { ...pendingOf(startedOver, third, 4), highestGeneration: 6 },
    };
    expect(settleTrust(again, third.registry, readSince(again, 6))).toEqual(again);
    expect(settleTrust(again, third.registry, readSince(again, 7))).toEqual(trusting(third));
    // The backup can be the one that came with the entry: the chain decides first.
    const waiting = { ...trusting(third), pending: pendingOf(removal, null, 4) };
    expect(settleTrust(waiting, removal.registry, readSince(waiting, 5))).toEqual(
      trusting(removal),
    );
  });

  it("keeps the state of the newest backup within its list, and drops it with the list", () => {
    const backup = {
      counter: 3,
      epoch: 1,
      registrySeq: 1,
      head: new Uint8Array(32).fill(1),
      checksum: "11".repeat(32),
    };
    const upload = { ...backup, counter: 1, head: new Uint8Array(32).fill(2) };
    const backups = { backup, diaryHead: backup.head, upload };
    for (const after of [third, removal]) {
      expect(settleTrust({ ...trusting(second), ...backups }, after.registry)).toMatchObject(
        backups,
      );
    }
    const waiting = { ...trusting(third, startedOver), ...backups };
    expect(settleTrust(waiting, third.registry)).toMatchObject(backups);
    // The upload can be the backup that came with the start-over.
    expect(settleTrust(waiting, startedOver.registry)).toEqual({
      ...trusting(startedOver),
      upload,
    });
  });

  it("takes a list it started over, with its key, instead of the old one", () => {
    expect(settleTrust(trusting(third, startedOver), startedOver.registry)).toEqual(
      trusting(startedOver),
    );
  });

  it("keeps no key of another list", () => {
    expect(settleTrust(trusting(third), startedOver.registry)).toEqual({
      ...NO_REGISTRY_TRUST,
      trusted: entryOf(startedOver.registry),
    });
  });

  it("holds no key after a first acceptance by the phrase", () => {
    expect(settleTrust(NO_REGISTRY_TRUST, second.registry)).toEqual({
      ...NO_REGISTRY_TRUST,
      trusted: entryOf(second.registry),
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
