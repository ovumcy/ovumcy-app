import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import * as fc from "fast-check";

import {
  craftBackupEnvelope,
  type CraftedEnvelope,
  padSnapshot,
  signCraftedEnvelope,
} from "../test/craft-backup-envelope";
import {
  type BackupEnvelopeHeader,
  backupEnvelopeLength,
  type BackupReaderState,
  checkBackupEnvelope,
  nextBackupCounter,
  openBackupEnvelope,
  parseBackupEnvelope,
  replaceRefusedBackup,
  sealBackupEnvelope,
} from "./protocol-v2-backup-envelope";
import { deriveEpochSubkeys } from "./protocol-v2-keys";

const filled = (length: number, value: number) => new Uint8Array(length).fill(value);

const scopeId = filled(16, 0x11);
const authorId = filled(16, 0x22);
const epochKey = filled(32, 0x33);
const signingSeed = filled(32, 0x44);
const signingKey = ed25519.getPublicKey(signingSeed);
const verifiedHead = filled(32, 0x55);
const otherHead = filled(32, 0x66);
const nonce = filled(24, 0x77);
const blobKey = deriveEpochSubkeys(epochKey, scopeId).blobKey;
const snapshot = utf8ToBytes('{"schemaVersion":5,"dayLogs":[]}');

const header: BackupEnvelopeHeader = {
  scopeId,
  epoch: 3,
  counter: 8,
  registrySeq: 6,
  prevHead: verifiedHead,
  authorId,
};

const reader: BackupReaderState = {
  scopeId,
  registrySeq: 6,
  epoch: 3,
  authorSigningKey: signingKey,
  newestBackup: { counter: 7, registrySeq: 6, epoch: 3, head: verifiedHead },
};

/** Header 86, nonce 24, then the ciphertext, then 64 bytes of signature. */
const REGIONS = {
  format: 0,
  suite: 1,
  scopeId: 2,
  epoch: 18,
  counter: 22,
  registrySeq: 30,
  prevHead: 38,
  authorId: 70,
  nonce: 86,
  ciphertext: 110,
};

function seal(overrides: Partial<BackupEnvelopeHeader> = {}, content = snapshot) {
  return sealBackupEnvelope({
    header: { ...header, ...overrides },
    snapshot: content,
    epochKey,
    signingSeed,
  });
}

function craft(overrides: Partial<CraftedEnvelope> = {}): Uint8Array {
  return craftBackupEnvelope({
    scopeId,
    epoch: header.epoch,
    counter: BigInt(header.counter),
    registrySeq: BigInt(header.registrySeq),
    prevHead: header.prevHead,
    authorId,
    nonce,
    padded: padSnapshot(snapshot, 36),
    blobKey,
    signingSeed,
    ...overrides,
  });
}

/** Everything a restore does, as one word or the restored bytes. */
function read(
  bytes: Uint8Array,
  state: Partial<BackupReaderState> = {},
  key = epochKey,
): string | Uint8Array {
  const parsed = parseBackupEnvelope(bytes);
  if (!parsed.ok) {
    return parsed.reason;
  }
  const accepted = checkBackupEnvelope(parsed.envelope, { ...reader, ...state });
  if (!accepted.ok) {
    return accepted.reason;
  }
  const opened = openBackupEnvelope(accepted.envelope, key);
  return opened.ok ? opened.snapshot : opened.reason;
}

function flipped(bytes: Uint8Array, at: number): Uint8Array {
  const copy = Uint8Array.from(bytes);
  copy[at < 0 ? copy.length + at : at]! ^= 1;
  return copy;
}

/** The published definition, on exact integers and with its own bit mask. */
function referencePadme(length: number): number {
  const bitsBelowTop = (value: number) => value.toString(2).length - 1;
  const exponent = bitsBelowTop(length);
  const mask = (1n << BigInt(exponent - (bitsBelowTop(exponent) + 1))) - 1n;
  return Number((BigInt(length) + mask) & ~mask);
}

const FIXED_BYTES = 86 + 24 + 16 + 64;
const paddedLengthOf = (snapshotLength: number) =>
  backupEnvelopeLength(snapshotLength) - FIXED_BYTES;

describe("v5 backup envelope", () => {
  it("opens to the bytes that were sealed", () => {
    const { envelope, head } = seal();
    expect(read(envelope)).toEqual(snapshot);

    const parsed = parseBackupEnvelope(envelope);
    expect(parsed).toMatchObject({ ok: true, envelope: { ...header, head } });
  });

  it("writes the layout of the specification", () => {
    const { envelope } = seal();
    const usedNonce = envelope.slice(REGIONS.nonce, REGIONS.ciphertext);
    expect(bytesToHex(envelope)).toBe(bytesToHex(craft({ nonce: usedNonce })));
  });

  it("draws a new nonce for every backup", () => {
    const nonceOf = (bytes: Uint8Array) =>
      bytesToHex(bytes.subarray(REGIONS.nonce, REGIONS.ciphertext));
    expect(nonceOf(seal().envelope)).not.toBe(nonceOf(seal().envelope));
  });

  it("reads an envelope that starts inside a larger buffer", () => {
    const { envelope } = seal();
    const buffer = new Uint8Array(envelope.length + 5);
    buffer.set(envelope, 3);
    expect(read(buffer.subarray(3, 3 + envelope.length))).toEqual(snapshot);
  });

  it("round-trips any snapshot under any header it may write", () => {
    const safe = (min: number) => fc.integer({ min, max: Number.MAX_SAFE_INTEGER });
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 3000 }),
        fc.integer({ min: 1, max: 0xffffffff }),
        safe(2),
        safe(0),
        (content, epoch, counter, registrySeq) => {
          const { envelope } = seal({ epoch, counter, registrySeq }, content);
          const state = { epoch, registrySeq, newestBackup: null };
          expect(read(envelope, state)).toEqual(content);
        },
      ),
      { numRuns: 60 },
    );
  });

  describe("padding", () => {
    it("matches the published Padmé definition at and around every step", () => {
      const lengths = new Set<number>();
      for (let length = 4; length <= 5000; length += 1) {
        lengths.add(length);
      }
      for (let exponent = 12; exponent < 32; exponent += 1) {
        for (const near of [-1, 0, 1]) {
          lengths.add(2 ** exponent + near);
          const step = referencePadme(2 ** exponent + 1);
          lengths.add(step + near);
        }
      }
      for (const length of lengths) {
        expect(paddedLengthOf(length - 4)).toBe(referencePadme(length));
      }
    });

    it.each([
      [0, 4],
      [3, 7],
      [4, 8],
      [5, 10],
      [12, 16],
      [13, 18],
      [28, 32],
      [29, 36],
      [60, 64],
      [61, 72],
    ])("a snapshot of %i bytes takes %i under the cipher", (length, padded) => {
      expect(paddedLengthOf(length)).toBe(padded);
    });

    it("adds at most 12 percent and never shrinks a length", () => {
      fc.assert(
        // The last bucket that itself fits in 32 bits.
        fc.property(fc.integer({ min: 4, max: 2 ** 32 - 2 ** 26 }), (length) => {
          const padded = paddedLengthOf(length - 4);
          expect(padded).toBeGreaterThanOrEqual(length);
          expect(padded).toBeLessThanOrEqual(length * 1.12);
          expect(paddedLengthOf(padded - 4)).toBe(padded);
        }),
      );
    });

    it("gives every length of a bucket the same envelope size", () => {
      // 1025 to 1056 bytes with the prefix: exponent 10, steps of 64.
      const sizes = new Set<number>();
      for (let length = 1025 - 4; length <= 1088 - 4; length += 1) {
        sizes.add(seal({}, filled(length, 1)).envelope.length);
      }
      expect([...sizes]).toEqual([1088 + FIXED_BYTES]);
      expect(seal({}, filled(1089 - 4, 1)).envelope.length).toBe(1152 + FIXED_BYTES);
    });

    it("refuses a length the four bytes cannot carry", () => {
      expect(() => backupEnvelopeLength(2 ** 32 - 4)).toThrow("invalid_backup_length");
      expect(() => backupEnvelopeLength(-1)).toThrow("invalid_backup_length");
      expect(() => backupEnvelopeLength(1.5)).toThrow("invalid_backup_length");
    });

    it.each([
      ["a nonzero last byte", flipped(padSnapshot(filled(5, 1), 10), -1)],
      ["a nonzero byte right after the snapshot", padSnapshot(filled(6, 1), 10, 5)],
      ["a declared length past the end", padSnapshot(snapshot, 36, 33)],
      ["the largest declared length", padSnapshot(snapshot, 36, 0xffffffff)],
      ["a declared length of an earlier bucket", padSnapshot(new Uint8Array(0), 36)],
      ["one bucket too many", padSnapshot(snapshot, 40)],
      ["less than a whole bucket", padSnapshot(filled(5, 1), 9)],
    ])("refuses %s", (_name, padded) => {
      expect(read(craft({ padded }))).toBe("bad_padding");
    });
  });

  describe("parsing", () => {
    it.each([
      ["a later format", craft({ format: 6 }), "unsupported"],
      ["another suite", craft({ suite: 2 }), "unsupported"],
      ["a v1 backup", utf8ToBytes('{"algorithm":"xchacha20poly1305"}'), "unsupported"],
      ["nothing", new Uint8Array(0), "malformed"],
      ["one byte", Uint8Array.of(5), "malformed"],
      ["a header alone", craft().subarray(0, 86), "malformed"],
      ["one byte less than the smallest envelope", craft().subarray(0, 193), "malformed"],
      ["epoch 0", craft({ epoch: 0 }), "malformed"],
      ["counter 0", craft({ counter: 0n, prevHead: filled(32, 0) }), "malformed"],
      ["a counter of 2^53", craft({ counter: 2n ** 53n }), "malformed"],
      ["a counter of 2^53 + 1", craft({ counter: 2n ** 53n + 1n }), "malformed"],
      ["the largest counter", craft({ counter: 2n ** 64n - 1n }), "malformed"],
      ["a registry_seq of 2^53", craft({ registrySeq: 2n ** 53n }), "malformed"],
      ["a first backup that names a predecessor", craft({ counter: 1n }), "malformed"],
      ["a later backup that names none", craft({ prevHead: filled(32, 0) }), "malformed"],
    ])("refuses %s", (_name, bytes, reason) => {
      expect(read(bytes)).toBe(reason);
    });

    it("takes the largest numbers that are allowed", () => {
      const counter = Number.MAX_SAFE_INTEGER;
      const state = { registrySeq: counter, epoch: 0xffffffff, newestBackup: null };
      const bytes = craft({
        counter: BigInt(counter),
        registrySeq: BigInt(counter),
        epoch: 0xffffffff,
      });
      expect(read(bytes, state)).toEqual(snapshot);
    });

    it("never throws on arbitrary bytes", () => {
      fc.assert(
        fc.property(fc.uint8Array({ maxLength: 400 }), (bytes) => {
          expect(typeof read(bytes)).toBe("string");
          bytes.set([5, 1].slice(0, bytes.length));
          expect(typeof read(bytes)).toBe("string");
        }),
      );
    });
  });

  describe("damage", () => {
    const { envelope } = seal();
    const refusalAt = (at: number) => {
      if (at < REGIONS.scopeId) {
        return "unsupported";
      }
      // The top byte of a u64: the number no longer fits below 2^53.
      const outOfRange = at === REGIONS.counter || at === REGIONS.registrySeq;
      return outOfRange ? "malformed" : "bad_signature";
    };

    it("is refused at every byte, and never as a rollback or a wrong key", () => {
      for (let at = 0; at < envelope.length; at += 1) {
        expect([at, read(flipped(envelope, at))]).toEqual([at, refusalAt(at)]);
      }
    });

    it("in the author id reads as an author the registry does not list", () => {
      // The caller looks the key up by the id, so a changed id finds none.
      const bytes = flipped(envelope, REGIONS.authorId);
      expect(read(bytes, { authorSigningKey: null })).toBe("unknown_author");
    });

    it.each([
      ["a missing last byte", envelope.subarray(0, -1)],
      ["a trailing byte", Uint8Array.of(...envelope, 0)],
      ["a missing first byte of the ciphertext", Uint8Array.of(...envelope.subarray(0, 110), ...envelope.subarray(111))],
    ])("refuses %s", (_name, bytes) => {
      expect(read(bytes)).toBe("bad_signature");
    });

    it("refuses a signature made for another purpose or by another key", () => {
      expect(read(craft({ signatureLabel: "ovumcy/v2/checkpoint-sig" }))).toBe("bad_signature");
      expect(read(craft({ signingSeed: filled(32, 0x45) }))).toBe("bad_signature");
    });
  });

  describe("acceptance", () => {
    const newest = reader.newestBackup!;

    it.each<[string, Partial<BackupEnvelopeHeader>, Partial<BackupReaderState>, string]>([
      ["an author the registry does not list", {}, { authorSigningKey: null }, "unknown_author"],
      ["a device added after this one read the registry", { registrySeq: 7 }, { authorSigningKey: null }, "registry_behind"],
      ["another scope", { scopeId: filled(16, 9) }, {}, "foreign_scope"],
      ["another scope by an author not listed here", { scopeId: filled(16, 9) }, { authorSigningKey: null }, "foreign_scope"],
      ["an older counter", { counter: 6 }, {}, "rollback"],
      ["an older counter from an earlier epoch", { counter: 6, epoch: 2 }, {}, "rollback"],
      ["a registry entry this device has not read", { registrySeq: 7 }, {}, "registry_behind"],
      ["an epoch this device has not read", { epoch: 4 }, {}, "registry_behind"],
      ["an earlier epoch", { epoch: 2 }, {}, "superseded_epoch"],
      ["an earlier epoch on a fresh device", { epoch: 2 }, { newestBackup: null }, "superseded_epoch"],
      ["an older registry than the newest backup", { registrySeq: 5 }, {}, "stale_author"],
      ["a lower epoch than the newest backup", {}, { newestBackup: { ...newest, epoch: 4 } }, "stale_author"],
      ["the same counter with another content", { counter: 7 }, {}, "diverged"],
      ["the next counter after another head", { prevHead: otherHead }, {}, "diverged"],
    ])("refuses %s, and moves nothing the reader holds", (_name, overrides, state, reason) => {
      const held = { ...reader, ...state };
      const before = structuredClone(held);
      expect(read(seal(overrides).envelope, held)).toBe(reason);
      expect(held).toEqual(before);
    });

    it.each([
      ["an older backup", { counter: 5, prevHead: otherHead }, 8],
      ["another one of the same counter", { counter: 7, prevHead: otherHead }, 8],
      ["another history", { counter: 8, prevHead: otherHead }, 9],
    ])("ends on one history for two devices after %s", (_name, header, counter) => {
      const refused = seal(header);
      expect(typeof read(refused.envelope)).toBe("string");
      const place = replaceRefusedBackup({ counter: header.counter, head: refused.head }, newest)!;
      expect(place.counter).toBe(counter);

      // The other device holds what this one refused, and takes the own diary.
      const own = seal(place);
      const other = { ...reader, newestBackup: { ...newest, ...header, head: refused.head } };
      expect(read(own.envelope, other)).toEqual(snapshot);
      // The next backup of either device is then one for both.
      const agreed = { ...reader, newestBackup: { ...newest, counter, head: own.head } };
      const next = seal({ counter: counter + 1, prevHead: own.head });
      expect(read(next.envelope, agreed)).toEqual(snapshot);
    });

    it("keeps the place after the own newest backup when the refused one is older", () => {
      expect(replaceRefusedBackup({ counter: 5, head: otherHead }, newest)).toEqual({
        counter: 8,
        prevHead: newest.head,
      });
      const last = { counter: Number.MAX_SAFE_INTEGER, head: otherHead };
      expect(replaceRefusedBackup(last, newest)).toBeNull();
    });

    it("takes the newest verified backup again", () => {
      const { envelope, head } = seal();
      expect(read(envelope, { newestBackup: { ...newest, counter: 8, head } })).toEqual(snapshot);
    });

    it("cannot check the link when backups in between were not seen", () => {
      const { envelope } = seal({ counter: 9, prevHead: otherHead });
      expect(read(envelope)).toEqual(snapshot);
    });

    it("takes any counter when no backup has been verified yet", () => {
      const first = seal({ counter: 1, prevHead: filled(32, 0) });
      expect(read(first.envelope, { newestBackup: null })).toEqual(snapshot);
      expect(read(seal({ counter: 500 }).envelope, { newestBackup: null })).toEqual(snapshot);
    });

    it("takes a backup of an earlier entry of the same epoch", () => {
      // Another device was added after this backup was made.
      expect(read(seal().envelope, { registrySeq: 7 })).toEqual(snapshot);
    });

    it("lets one listed device not lock the others out by a huge registry_seq", () => {
      const planted = craft({ registrySeq: BigInt(Number.MAX_SAFE_INTEGER) });
      expect(read(planted)).toBe("registry_behind");
      expect(read(seal({ counter: 9, prevHead: otherHead }).envelope)).toEqual(snapshot);
    });
  });

  describe("opening", () => {
    it("with the key of another epoch fails apart from damage", () => {
      expect(read(seal().envelope, {}, filled(32, 0x34))).toBe("not_opened");
    });

    it("passes on a failed allocation instead of blaming the key", () => {
      const parsed = parseBackupEnvelope(seal().envelope);
      const accepted = parsed.ok && checkBackupEnvelope(parsed.envelope, reader);
      if (!accepted || !accepted.ok) {
        throw new Error("the envelope was refused");
      }
      Object.defineProperty(accepted.envelope.ciphertext, "subarray", {
        value: () => {
          throw new RangeError("Array buffer allocation failed");
        },
      });
      expect(() => openBackupEnvelope(accepted.envelope, epochKey)).toThrow(RangeError);
    });

    it("binds the header: a header signed again over the old ciphertext fails", () => {
      const { envelope } = seal();
      const unsigned = flipped(envelope.subarray(0, -64), REGIONS.counter + 7);
      const bytes = signCraftedEnvelope(unsigned, signingSeed);
      expect(read(bytes, { newestBackup: null })).toBe("not_opened");
    });
  });

  describe("writer", () => {
    it.each<[string, Partial<BackupEnvelopeHeader>]>([
      ["epoch 0", { epoch: 0 }],
      ["an epoch over 32 bits", { epoch: 2 ** 32 }],
      ["counter 0", { counter: 0 }],
      ["a counter of 2^53", { counter: 2 ** 53 }],
      ["a fraction", { counter: 1.5 }],
      ["a negative registry_seq", { registrySeq: -1 }],
      ["a first backup with a predecessor", { counter: 1 }],
      ["a later backup without one", { prevHead: filled(32, 0) }],
      ["a short scope id", { scopeId: filled(15, 1) }],
      ["a long author id", { authorId: filled(17, 1) }],
      ["a short head", { prevHead: filled(31, 1) }],
    ])("refuses %s", (_name, overrides) => {
      expect(() => seal(overrides)).toThrow(/^invalid_(backup_header|v2_input_length)$/);
    });
  });

  it("counts from 1, by one, up to the last exact JSON integer", () => {
    expect(nextBackupCounter(null)).toBe(1);
    expect(nextBackupCounter(1)).toBe(2);
    expect(nextBackupCounter(Number.MAX_SAFE_INTEGER - 1)).toBe(Number.MAX_SAFE_INTEGER);
    expect(nextBackupCounter(Number.MAX_SAFE_INTEGER)).toBeNull();
  });

  it.each([Number.NaN, 0, -1, 1.5, 2 ** 53])(
    "does not take the damaged counter %p for the last one",
    (counter) => {
      expect(() => nextBackupCounter(counter)).toThrow("invalid_backup_counter");
    },
  );
});
