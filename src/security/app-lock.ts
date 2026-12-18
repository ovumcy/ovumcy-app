import * as LocalAuthentication from "expo-local-authentication";

import { runLocalAuthentication } from "./sensitive-action-auth";

export type AppUnlockOutcome =
  | { unlocked: true }
  | { unlocked: false; reason: "cancelled" | "failed" | "lockout" };

// The app lock adds a screen over the system prompt, not a second secret.
// With no passcode or biometrics left on the device the app opens as it does
// without the lock (nobody can be stranded); a lockout still has a passcode
// behind it, so it never opens. "unavailable" also covers a sensor that is
// briefly unavailable, so it opens only once the enrolled level confirms it.
export async function requestAppUnlock(promptMessage: string): Promise<AppUnlockOutcome> {
  const result = await runLocalAuthentication(promptMessage);
  if (result.ok) {
    return { unlocked: true };
  }
  if (result.reason === "unavailable") {
    return (await deviceHasCredential())
      ? { unlocked: false, reason: "failed" }
      : { unlocked: true };
  }
  return { unlocked: false, reason: result.reason };
}

// An unreadable level keeps the screen up; its button still opens on
// "unavailable".
export async function deviceHasCredential(): Promise<boolean> {
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    return level !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return true;
  }
}

export type AppLockChangeOutcome =
  | { allowed: true }
  | { allowed: false; reason: "cancelled" | "failed" | "lockout" | "unavailable" };

// Turning the lock on needs a device that can answer the check; turning it off
// on a device that no longer can is allowed, since the lock is open there
// anyway (requestAppUnlock).
export async function requestAppLockChange(
  enable: boolean,
  promptMessage: string,
): Promise<AppLockChangeOutcome> {
  const result = await runLocalAuthentication(promptMessage);
  if (result.ok) {
    return { allowed: true };
  }
  if (!enable && result.reason === "unavailable" && !(await deviceHasCredential())) {
    return { allowed: true };
  }
  return { allowed: false, reason: result.reason };
}
