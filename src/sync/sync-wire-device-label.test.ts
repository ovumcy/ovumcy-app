import { utf8ToBytes } from "@noble/hashes/utils.js";

import { wireDeviceLabel } from "./sync-wire-device-label";

const mockSwitch = { PROTOCOL_V2_ENABLED: false };
jest.mock("./protocol-v2-switch", () => ({
  get PROTOCOL_V2_ENABLED() {
    return mockSwitch.PROTOCOL_V2_ENABLED;
  },
}));

const NAMES = ["Marie's Pixel 7", "電話", ""];

it("sends the name as it is while protocol v2 is off", () => {
  mockSwitch.PROTOCOL_V2_ENABLED = false;
  expect(NAMES.map(wireDeviceLabel)).toEqual(NAMES);
});

it("sends the same word for everyone under protocol v2, of a length that servers take", () => {
  mockSwitch.PROTOCOL_V2_ENABLED = true;
  const sent = new Set(NAMES.map(wireDeviceLabel));
  expect(sent.size).toBe(1);
  const { length } = utf8ToBytes([...sent][0]!);
  expect(length).toBeGreaterThanOrEqual(2);
  expect(length).toBeLessThanOrEqual(64);
});
