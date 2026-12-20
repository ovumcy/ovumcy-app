import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import { runDeviceAuthGate } from "./device-auth-gate";

jest.mock("../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
}));

const mockChallenge = jest.mocked(requestSensitiveActionChallenge);
const messages = { unavailable: "no device security", failed: "check failed" };

describe("runDeviceAuthGate", () => {
  it("passes on a successful challenge and forwards the caller's options", async () => {
    mockChallenge.mockResolvedValue({ ok: true });

    await expect(
      runDeviceAuthGate("Confirm", messages, { proceedWithoutDeviceSecurity: true }),
    ).resolves.toEqual({ ok: true });
    expect(mockChallenge).toHaveBeenCalledWith("Confirm", { proceedWithoutDeviceSecurity: true });
  });

  it.each([
    ["unavailable", "no device security"],
    ["failed", "check failed"],
    ["cancelled", ""],
  ] as const)("refuses on %s with the matching message", async (reason, message) => {
    mockChallenge.mockResolvedValue({ ok: false, reason });

    await expect(runDeviceAuthGate("Confirm", messages)).resolves.toEqual({
      ok: false,
      message,
    });
  });
});
