import * as LocalAuthentication from "expo-local-authentication";
import { Platform } from "react-native";

import { requestSensitiveActionChallenge } from "./sensitive-action-auth";

jest.mock("expo-local-authentication", () => ({
  authenticateAsync: jest.fn(),
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: jest.fn(),
}));

const mockAuthenticateAsync = jest.mocked(LocalAuthentication.authenticateAsync);
const mockEnrolledLevel = jest.mocked(LocalAuthentication.getEnrolledLevelAsync);

describe("requestSensitiveActionChallenge", () => {
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    mockAuthenticateAsync.mockReset();
    mockEnrolledLevel.mockReset();
    mockEnrolledLevel.mockResolvedValue(LocalAuthentication.SecurityLevel.NONE);
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: originalPlatformOS,
    });
  });

  afterAll(() => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: originalPlatformOS,
    });
  });

  it("succeeds when local authentication succeeds", async () => {
    mockAuthenticateAsync.mockResolvedValue({
      success: true,
    } as Awaited<ReturnType<typeof LocalAuthentication.authenticateAsync>>);

    await expect(
      requestSensitiveActionChallenge("Confirm sensitive action"),
    ).resolves.toEqual({ ok: true });
  });

  it("maps unavailable device security to an unavailable result", async () => {
    mockAuthenticateAsync.mockResolvedValue({
      success: false,
      error: "not_enrolled",
    } as Awaited<ReturnType<typeof LocalAuthentication.authenticateAsync>>);

    await expect(
      requestSensitiveActionChallenge("Confirm sensitive action"),
    ).resolves.toEqual({ ok: false, reason: "unavailable" });
  });

  it.each(["not_enrolled", "passcode_not_set"] as const)(
    "lets a caller that opts in proceed when the platform reports %s",
    async (error) => {
      mockAuthenticateAsync.mockResolvedValue({
        success: false,
        error,
      } as Awaited<ReturnType<typeof LocalAuthentication.authenticateAsync>>);

      await expect(
        requestSensitiveActionChallenge("Confirm sensitive action", {
          proceedWithoutDeviceSecurity: true,
        }),
      ).resolves.toEqual({ ok: true });
      // The challenge was still attempted: the pass comes from the platform
      // saying nothing is enrolled, not from skipping the prompt.
      expect(mockAuthenticateAsync).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["not_enrolled", "a passcode", 1],
    ["passcode_not_set", "biometrics", 3],
  ] as const)(
    "refuses an opted-in caller on %s while the device still reports %s",
    async (error, _what, level) => {
      mockAuthenticateAsync.mockResolvedValue({
        success: false,
        error,
      } as Awaited<ReturnType<typeof LocalAuthentication.authenticateAsync>>);
      mockEnrolledLevel.mockResolvedValue(level);

      await expect(
        requestSensitiveActionChallenge("Confirm sensitive action", {
          proceedWithoutDeviceSecurity: true,
        }),
      ).resolves.toEqual({ ok: false, reason: "unavailable" });
    },
  );

  it("refuses an opted-in caller when the enrolled level cannot be read", async () => {
    mockAuthenticateAsync.mockResolvedValue({
      success: false,
      error: "not_enrolled",
    } as Awaited<ReturnType<typeof LocalAuthentication.authenticateAsync>>);
    mockEnrolledLevel.mockRejectedValue(new Error("unreadable"));

    await expect(
      requestSensitiveActionChallenge("Confirm sensitive action", {
        proceedWithoutDeviceSecurity: true,
      }),
    ).resolves.toEqual({ ok: false, reason: "unavailable" });
  });

  it.each([
    ["lockout", "unavailable"],
    ["not_available", "unavailable"],
    ["user_cancel", "cancelled"],
    ["authentication_failed", "failed"],
  ] as const)(
    "never turns a %s result into a pass for an opted-in caller",
    async (error, reason) => {
      mockAuthenticateAsync.mockResolvedValue({
        success: false,
        error,
      } as Awaited<ReturnType<typeof LocalAuthentication.authenticateAsync>>);

      await expect(
        requestSensitiveActionChallenge("Confirm sensitive action", {
          proceedWithoutDeviceSecurity: true,
        }),
      ).resolves.toEqual({ ok: false, reason });
    },
  );

  it("does not let a thrown challenge pass for an opted-in caller", async () => {
    mockAuthenticateAsync.mockRejectedValue(new Error("native failure"));

    await expect(
      requestSensitiveActionChallenge("Confirm sensitive action", {
        proceedWithoutDeviceSecurity: true,
      }),
    ).resolves.toEqual({ ok: false, reason: "failed" });
  });

  it("maps user cancellation to a cancelled result", async () => {
    mockAuthenticateAsync.mockResolvedValue({
      success: false,
      error: "user_cancel",
    } as Awaited<ReturnType<typeof LocalAuthentication.authenticateAsync>>);

    await expect(
      requestSensitiveActionChallenge("Confirm sensitive action"),
    ).resolves.toEqual({ ok: false, reason: "cancelled" });
  });

  it("treats browser preview as unavailable for sensitive device challenges", async () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "web",
    });

    await expect(
      requestSensitiveActionChallenge("Confirm sensitive action"),
    ).resolves.toEqual({ ok: false, reason: "unavailable" });
    expect(mockAuthenticateAsync).not.toHaveBeenCalled();
  });

  it("allows an explicit web bypass when the caller already has another guard", async () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "web",
    });

    await expect(
      requestSensitiveActionChallenge("Confirm sensitive action", {
        allowWebBypass: true,
      }),
    ).resolves.toEqual({ ok: true });
    expect(mockAuthenticateAsync).not.toHaveBeenCalled();
  });
});
