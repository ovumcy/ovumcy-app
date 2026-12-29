import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { fromByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import {
  built,
  craftEntry,
  laptop,
  phone,
  phrase,
  signedEntries,
  tablet,
  twoDevices,
} from "../test/registry-fixture";
import type { StoredDeviceKeys } from "./device-keys";
import { createDeviceCode, findDeviceByCode } from "./protocol-v2-device-code";
import { type VerifiedRegistry, verifyRegistryChain } from "./protocol-v2-registry";
import { joinRegistry, removeDevices, renameDevice } from "./protocol-v2-registry-builder";
import type { RegistryEntryBody } from "./protocol-v2-signed-json";

jest.mock("expo-crypto", () => {
  const actual = jest.requireActual("expo-crypto");
  return { ...actual, getRandomBytes: jest.fn(actual.getRandomBytes) };
});

const { first, second } = twoDevices();
const { registry } = second;

const withSalt = (salt: string, entryHash: string, deviceID: string) => {
  jest.mocked(getRandomBytes).mockReturnValueOnce(hexToBytes(salt));
  return createDeviceCode(entryHash, deviceID);
};

/** A chain with one device and one entry, of which only the hash and the id count. */
const listOf = (hash: string, deviceID: string) => {
  const entry = { hash, body: { devices: [{ device_id: deviceID }] } };
  return { entries: [entry], newest: entry } as unknown as VerifiedRegistry;
};

const ENTRY = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";
const DEVICE = "a0a1a2a3a4a5a6a7a8a9aaabacadaeaf";
const CODE = "1000-00JZ-WSJB-WRZE-269Z-0V84-B8M4";

describe("the device code", () => {
  // Computed apart from the app, with another language's SHA-256.
  it.each([
    ["000000", ENTRY, DEVICE, CODE],
    ["ffffff", ENTRY, DEVICE, "1ZZZ-ZYCZ-PRJB-6XDQ-BH4F-6MKW-9PJS"],
    [
      "010203",
      "923fe53966c6cd9343e11af776cd4b05be315ea4b200b02e4d5dfb0f929b73bf",
      "263a4dbe41488fb87214b0032339dbb9",
      "1041-07HC-VAHP-XGAZ-BCK0-67GV-BMGR",
    ],
  ])("is written and read as fixed, with the salt %s", (salt, entryHash, deviceID, code) => {
    expect(withSalt(salt, entryHash, deviceID)).toBe(code);
    expect(findDeviceByCode(listOf(entryHash, deviceID), code)).toEqual({ ok: true, deviceID });
  });

  it("draws its salt anew, and finds the same device", () => {
    const codes = [1, 2].map(() => createDeviceCode(registry.newest.hash, tablet.deviceID));
    expect(codes[0]).not.toBe(codes[1]);
    expect(getRandomBytes).toHaveBeenLastCalledWith(3);
    for (const code of codes) {
      expect(findDeviceByCode(registry, code)).toEqual({ ok: true, deviceID: tablet.deviceID });
    }
  });

  it.each([
    ["in small letters", CODE.toLowerCase()],
    ["without hyphens", CODE.replaceAll("-", "")],
    ["with spaces and line breaks", ` ${CODE.replaceAll("-", " \n")}\u00a0`],
    ["with the long dashes of a keyboard", CODE.replaceAll("-", "\u2014")],
    ["with letters for the digits", CODE.replaceAll("0", "O").replace(/^1/, "l")],
    ["with the other letters for them", CODE.replaceAll("0", "o").replace(/^1/, "I")],
  ])("is read %s", (_, text) => {
    expect(findDeviceByCode(listOf(ENTRY, DEVICE), text)).toEqual({ ok: true, deviceID: DEVICE });
  });

  it.each([
    ["nothing", ""],
    ["a device id", DEVICE],
    ["an id cut to the length of a code", DEVICE.slice(0, 28)],
    ["a character too few", CODE.slice(0, -1)],
    ["a zero too few", CODE.replace("1000", "100")],
    ["a character too many", `${CODE}0`],
    ["a character too many in front", `1${CODE}`],
    ["the letter that is no digit", CODE.replace("Z", "U")],
    ["a letter that turns into two", `${CODE.slice(0, -2)}\u00df`],
    ["a letter whose capital is one of these", CODE.replace("S", "\u017f")],
    ["wide digits", CODE.replace("1", "\uff11")],
    ["a wrong first character", CODE.replace("1", "2")],
    ["two groups in the other order", "1000-WSJB-00JZ-WRZE-269Z-0V84-B8M4"],
  ])("calls %s a typing error", (_, text) => {
    expect(findDeviceByCode(listOf(ENTRY, DEVICE), text)).toEqual({
      ok: false,
      reason: "mistyped",
    });
  });

  it("notices every single wrong character", () => {
    const list = listOf(ENTRY, DEVICE);
    const symbols = [...CODE.replaceAll("-", "")];
    for (const [index, symbol] of symbols.entries()) {
      for (const other of "0123456789ABCDEFGHJKMNPQRSTVWXYZ".replace(symbol, "")) {
        const text = symbols.with(index, other).join("");
        expect(findDeviceByCode(list, text).ok).toBe(false);
      }
    }
  });

  it("asks for an update where a later version made it", () => {
    const later = "2041-07RZ-0KJH-6V4P-67QM-R27G-P0F9";
    expect(findDeviceByCode(listOf(ENTRY, DEVICE), later)).toEqual({
      ok: false,
      reason: "unsupported",
    });
  });
});

describe("finding the device of a code", () => {
  const NOT_IN_LIST = { ok: false, reason: "not_in_list" };
  const later = built(
    renameDevice({
      registry,
      signer: phone,
      deviceID: phone.deviceID,
      label: "Renamed",
      epochKey: second.epochKey,
    }),
  );

  it("takes an earlier entry of the list, as long as the device is still there", () => {
    const code = createDeviceCode(first.registry.newest.hash, phone.deviceID);
    expect(findDeviceByCode(later.registry, code)).toEqual({ ok: true, deviceID: phone.deviceID });
  });

  it("does not take an entry that is not in the list", () => {
    const code = createDeviceCode(later.registry.newest.hash, phone.deviceID);
    expect(findDeviceByCode(registry, code)).toEqual(NOT_IN_LIST);
  });

  it("does not take an entry from before the device came in", () => {
    const code = createDeviceCode(first.registry.newest.hash, tablet.deviceID);
    expect(findDeviceByCode(registry, code)).toEqual(NOT_IN_LIST);
  });

  it("does not take a device that has left", () => {
    const code = createDeviceCode(registry.newest.hash, tablet.deviceID);
    const removed = built(
      removeDevices({
        registry,
        signer: phone,
        deviceIDs: [tablet.deviceID],
        epochKey: second.epochKey,
      }),
    );
    expect(findDeviceByCode(removed.registry, code)).toEqual(NOT_IN_LIST);
  });

  it("takes neither of two that one code fits", () => {
    const { newest } = registry;
    const twice = { entries: [newest, newest], newest } as unknown as VerifiedRegistry;
    const code = createDeviceCode(newest.hash, phone.deviceID);
    expect(findDeviceByCode(twice, code)).toEqual(NOT_IN_LIST);
  });

  describe("when a listed device puts its own keys under the id of the honest one", () => {
    const code = createDeviceCode(registry.newest.hash, phone.deviceID);
    const keysOf = ({ keys }: StoredDeviceKeys) => ({
      sig_pk: bytesToHex(keys.signingPublicKey),
      kem_pk: fromByteArray(keys.kemPublicKey),
    });
    const { body } = registry.newest;
    const [honest, thief] = body.devices as [
      (typeof body.devices)[number],
      (typeof body.devices)[number],
    ];
    const stranger = { ...honest, ...keysOf(laptop) };
    const without = built(
      removeDevices({
        registry,
        signer: tablet,
        deviceIDs: [phone.deviceID],
        epochKey: second.epochKey,
      }),
    ).registry;
    type Body = RegistryEntryBody;
    const follow = (chain: VerifiedRegistry, devices: Body["devices"]): Body => ({
      ...chain.newest.body,
      seq: chain.newest.body.seq + 1,
      prev: chain.newest.hash,
      devices,
      signer: tablet.deviceID,
      cosigner: null,
    });
    const append = (chain: VerifiedRegistry, entryBody: Body) => {
      const entry = { signed: craftEntry(entryBody, tablet.keys), body: entryBody, hash: "ab".repeat(32) };
      return {
        chain: [...signedEntries(chain), entry.signed],
        // As if the rules of the list had let it pass.
        passed: { entries: [...chain.entries, entry], newest: entry } as unknown as VerifiedRegistry,
      };
    };
    const back = append(without, follow(without, [thief, stranger]));

    it.each([
      ["after a removal", back, "known_device"],
      ["in one entry", append(registry, follow(registry, [stranger, thief])), "devices"],
      [
        "with the sealing key alone",
        append(registry, follow(registry, [{ ...honest, kem_pk: stranger.kem_pk }, thief])),
        "devices",
      ],
      [
        "with the signing key alone",
        append(registry, follow(registry, [{ ...honest, sig_pk: stranger.sig_pk }, thief])),
        "devices",
      ],
    ] as const)("%s, the list is refused, and the code keeps nobody", (_, { chain, passed }, rule) => {
      expect(verifyRegistryChain(chain)).toMatchObject({ ok: false, reason: "broken", rule });
      expect(findDeviceByCode(passed, code)).toEqual(NOT_IN_LIST);
    });

    it("keeps nobody either once the honest keys are back at the end", () => {
      const again = append(without, follow(without, [thief, honest]));
      expect(verifyRegistryChain(again.chain)).toMatchObject({ rule: "known_device" });
      expect(findDeviceByCode(again.passed, code)).toEqual(NOT_IN_LIST);
    });
  });

  it("finds a device in the longest list with the most devices", () => {
    const devices = Array.from({ length: 32 }, (_, index) => ({
      device_id: index.toString(16).padStart(32, "0"),
    }));
    const entries = Array.from({ length: 512 }, (_, index) => ({
      hash: index.toString(16).padStart(64, "0"),
      body: { devices },
    }));
    const list = { entries, newest: entries.at(-1) } as unknown as VerifiedRegistry;
    const deviceID = devices.at(-1)!.device_id;
    const code = createDeviceCode(entries[0]!.hash, deviceID);
    expect(findDeviceByCode(list, code)).toEqual({ ok: true, deviceID });
  });

  it("finds the device that joined with the phrase", () => {
    const third = built(
      joinRegistry({
        registry,
        device: laptop,
        label: "Laptop",
        recovery: phrase,
        removeDeviceIDs: [phone.deviceID],
        epochKey: second.epochKey,
      }),
    ).registry;
    const code = createDeviceCode(third.newest.hash, laptop.deviceID);
    expect(findDeviceByCode(third, code)).toEqual({ ok: true, deviceID: laptop.deviceID });
  });
});
