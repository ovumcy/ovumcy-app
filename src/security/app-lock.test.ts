import * as LocalAuthentication from "expo-local-authentication";

import { deviceHasCredential, requestAppLockChange, requestAppUnlock } from "./app-lock";
import {
  isLocalAuthenticationInFlight,
  requestSensitiveActionChallenge,
  subscribeLocalAuthenticationSettled,
} from "./sensitive-action-auth";

jest.mock("expo-local-authentication", () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  authenticateAsync: jest.fn(),
  getEnrolledLevelAsync: jest.fn(),
}));

type AuthResult = Awaited<ReturnType<typeof LocalAuthentication.authenticateAsync>>;
const mockAuthenticate = jest.mocked(LocalAuthentication.authenticateAsync);
const mockEnrolledLevel = jest.mocked(LocalAuthentication.getEnrolledLevelAsync);

function answer(error: string | null) {
  mockAuthenticate.mockResolvedValueOnce(
    (error === null ? { success: true } : { success: false, error }) as AuthResult,
  );
}

beforeEach(() => {
  mockAuthenticate.mockReset();
  mockEnrolledLevel.mockReset();
});

describe("requestAppUnlock", () => {
  it("unlocks on a passed check", async () => {
    answer(null);
    await expect(requestAppUnlock("Unlock Ovumcy")).resolves.toEqual({ unlocked: true });
  });

  it.each(["not_available", "not_enrolled", "passcode_not_set"])(
    "opens as without the lock when the device can no longer check (%s)",
    async (error) => {
      answer(error);
      mockEnrolledLevel.mockResolvedValueOnce(LocalAuthentication.SecurityLevel.NONE);
      await expect(requestAppUnlock("Unlock Ovumcy")).resolves.toEqual({ unlocked: true });
    },
  );

  it.each(["not_available", "not_enrolled", "passcode_not_set"])(
    "stays locked on %s while the device still reports a passcode or biometrics",
    async (error) => {
      answer(error);
      mockEnrolledLevel.mockResolvedValueOnce(LocalAuthentication.SecurityLevel.SECRET);
      await expect(requestAppUnlock("Unlock Ovumcy")).resolves.toEqual({
        unlocked: false,
        reason: "failed",
      });
    },
  );

  it("never unlocks on a biometric lockout", async () => {
    answer("lockout");
    await expect(requestAppUnlock("Unlock Ovumcy")).resolves.toEqual({
      unlocked: false,
      reason: "lockout",
    });
  });

  it.each([
    ["user_cancel", "cancelled"],
    ["system_cancel", "cancelled"],
    ["authentication_failed", "failed"],
    ["unknown", "failed"],
  ])("stays locked on %s", async (error, reason) => {
    answer(error);
    await expect(requestAppUnlock("Unlock Ovumcy")).resolves.toEqual({
      unlocked: false,
      reason,
    });
  });

  it("stays locked when the prompt throws", async () => {
    mockAuthenticate.mockRejectedValueOnce(new Error("native"));
    await expect(requestAppUnlock("Unlock Ovumcy")).resolves.toEqual({
      unlocked: false,
      reason: "failed",
    });
  });
});

describe("requestAppLockChange", () => {
  it("refuses to turn the lock on where the device cannot check", async () => {
    answer("passcode_not_set");
    await expect(requestAppLockChange(true, "Turn on")).resolves.toEqual({
      allowed: false,
      reason: "unavailable",
    });
  });

  it("lets the lock be turned off where the device can no longer check", async () => {
    answer("not_enrolled");
    mockEnrolledLevel.mockResolvedValueOnce(LocalAuthentication.SecurityLevel.NONE);
    await expect(requestAppLockChange(false, "Turn off")).resolves.toEqual({ allowed: true });
  });

  it("keeps the lock on when the check reports unavailable but the device still has a passcode", async () => {
    answer("not_available");
    mockEnrolledLevel.mockResolvedValueOnce(LocalAuthentication.SecurityLevel.SECRET);
    await expect(requestAppLockChange(false, "Turn off")).resolves.toEqual({
      allowed: false,
      reason: "unavailable",
    });
  });

  it.each([true, false])("refuses on a lockout (enable: %s)", async (enable) => {
    answer("lockout");
    await expect(requestAppLockChange(enable, "Change")).resolves.toEqual({
      allowed: false,
      reason: "lockout",
    });
  });

  it("refuses on a cancelled prompt", async () => {
    answer("user_cancel");
    await expect(requestAppLockChange(false, "Turn off")).resolves.toEqual({
      allowed: false,
      reason: "cancelled",
    });
  });
});

describe("deviceHasCredential", () => {
  it("reads no passcode and no biometrics as no credential", async () => {
    mockEnrolledLevel.mockResolvedValueOnce(LocalAuthentication.SecurityLevel.NONE);
    await expect(deviceHasCredential()).resolves.toBe(false);
  });

  it("reads a passcode as a credential", async () => {
    mockEnrolledLevel.mockResolvedValueOnce(LocalAuthentication.SecurityLevel.SECRET);
    await expect(deviceHasCredential()).resolves.toBe(true);
  });

  it("keeps the lock up when the level cannot be read", async () => {
    mockEnrolledLevel.mockRejectedValueOnce(new Error("native"));
    await expect(deviceHasCredential()).resolves.toBe(true);
  });
});

describe("prompt tracking", () => {
  it("reports a prompt in flight and its outcome once it settles", async () => {
    let resolvePrompt: (value: AuthResult) => void = () => {};
    mockAuthenticate.mockReturnValueOnce(
      new Promise<AuthResult>((resolve) => {
        resolvePrompt = resolve;
      }),
    );
    const settled = jest.fn();
    const unsubscribe = subscribeLocalAuthenticationSettled(settled);

    const pending = requestAppUnlock("Unlock Ovumcy");
    expect(isLocalAuthenticationInFlight()).toBe(true);
    resolvePrompt({ success: false, error: "user_cancel" } as AuthResult);
    await pending;

    expect(isLocalAuthenticationInFlight()).toBe(false);
    expect(settled).toHaveBeenCalledWith(false);
    unsubscribe();
  });

  it("still refuses a sensitive action on a lockout, with the device-security reason", async () => {
    answer("lockout");
    await expect(requestSensitiveActionChallenge("Confirm")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});
