import type { InterfaceLanguage } from "../models/profile";
import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { selectDeviceAuthGateCopy } from "./device-auth-gate-copy";

describe("device-auth-gate-copy", () => {
  it("resolves non-empty copy for every supported locale", () => {
    for (const language of SUPPORTED_INTERFACE_LANGUAGES) {
      for (const value of Object.values(selectDeviceAuthGateCopy(language))) {
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });

  it("falls back to English for an unknown language tag", () => {
    expect(selectDeviceAuthGateCopy("xx" as InterfaceLanguage)).toEqual(
      selectDeviceAuthGateCopy("en"),
    );
  });
});
