import { built, laptop, phone, phrase, tablet } from "../test/registry-fixture";
import { readDeviceNames, shownDeviceName } from "./protocol-v2-device-names";
import { createRegistry, joinRegistry, removeDevices } from "./protocol-v2-registry-builder";

const first = built(createRegistry({ device: phone, label: "Phone", recovery: phrase }));
const second = built(
  joinRegistry({
    registry: first.registry,
    device: tablet,
    label: "Tablet",
    recovery: phrase,
    removeDeviceIDs: [],
    epochKey: first.epochKey,
  }),
);
const third = built(
  joinRegistry({
    registry: second.registry,
    device: laptop,
    label: "Laptop",
    recovery: phrase,
    removeDeviceIDs: [phone.deviceID],
    epochKey: second.epochKey,
  }),
);

describe("readDeviceNames", () => {
  it("opens the names of the newest entry of the key's epoch", () => {
    const early = readDeviceNames(third.registry, first.epochKey);
    // The tablet came in with the second entry of the epoch, the laptop after it.
    expect([phone, tablet, laptop].map(({ deviceID }) => early(deviceID))).toEqual([
      "Phone",
      "Tablet",
      null,
    ]);
    const late = readDeviceNames(third.registry, third.epochKey);
    expect([phone, tablet, laptop].map(({ deviceID }) => late(deviceID))).toEqual([
      null,
      "Tablet",
      "Laptop",
    ]);
  });

  it("knows no name without a key of the list", () => {
    const next = built(
      removeDevices({
        registry: third.registry,
        signer: tablet,
        deviceIDs: [laptop.deviceID],
        epochKey: third.epochKey,
      }),
    );
    for (const key of [null, next.epochKey]) {
      expect(readDeviceNames(third.registry, key)(tablet.deviceID)).toBeNull();
    }
  });
});

describe("shownDeviceName", () => {
  it.each([
    ["Anna's phone 📱", "Anna's phone 📱"],
    ["  Телефон  ", "Телефон"],
    ["one\ntwo\u0000\u007f\u0085\u2028", "onetwo"],
    ["\u202eabc\u2066\u200f\u061c", "abc"],
  ])("shows %j as %j", (name, shown) => {
    expect(shownDeviceName(name)).toBe(shown);
  });

  it.each([[null], [""], [" \n\u202e "]])("shows nothing of %j", (name) => {
    expect(shownDeviceName(name)).toBeNull();
  });
});
