import * as LocalAuthentication from "expo-local-authentication";
import { Platform } from "react-native";

type SensitiveActionChallengeResult =
  | { ok: true }
  | {
      ok: false;
      reason: "cancelled" | "failed" | "unavailable";
    };

export type SensitiveActionChallengeOptions = {
  allowWebBypass?: boolean;
  // For a baseline local feature (export) that must stay usable on a device
  // with no screen lock or biometrics: when the platform reports that no device
  // security is enrolled there is nothing to challenge, so the action proceeds.
  // A lockout, a failure or a cancel still refuses it.
  proceedWithoutDeviceSecurity?: boolean;
};

export type LocalAuthenticationFailure =
  | "cancelled"
  | "failed"
  | "lockout"
  | "unavailable";

const CANCELLED_ERRORS = new Set([
  "app_cancel",
  "system_cancel",
  "user_cancel",
]);

const UNAVAILABLE_ERRORS = new Set([
  "not_available",
  "not_enrolled",
  "passcode_not_set",
]);

// `noDeviceSecurity` marks the one "unavailable" answer where the platform
// says nothing is enrolled at all (no screen lock, no biometrics), apart from a
// missing or momentarily unavailable sensor.
type LocalAuthenticationResult =
  | { ok: true }
  | { ok: false; reason: LocalAuthenticationFailure; noDeviceSecurity?: true };

const NO_DEVICE_SECURITY_ERRORS = new Set(["not_enrolled", "passcode_not_set"]);

// A system prompt moves the app to "inactive" (iOS) or, for the Android
// passcode screen, to "background"; the app lock reads this to tell a prompt
// from the user leaving the app.
let promptsInFlight = 0;
const settledListeners = new Set<(ok: boolean) => void>();

export function isLocalAuthenticationInFlight(): boolean {
  return promptsInFlight > 0;
}

export function subscribeLocalAuthenticationSettled(
  listener: (ok: boolean) => void,
): () => void {
  settledListeners.add(listener);
  return () => {
    settledListeners.delete(listener);
  };
}

// "lockout" (too many failed biometric attempts) is kept apart from
// "unavailable": the device still has a passcode, so a caller that opens on
// "unavailable" must never open on a lockout.
export async function runLocalAuthentication(
  promptMessage: string,
): Promise<LocalAuthenticationResult> {
  promptsInFlight += 1;
  let result: LocalAuthenticationResult = { ok: false, reason: "failed" };
  try {
    result = await authenticate(promptMessage);
    return result;
  } finally {
    promptsInFlight -= 1;
    for (const listener of [...settledListeners]) {
      listener(result.ok);
    }
  }
}

async function authenticate(promptMessage: string): Promise<LocalAuthenticationResult> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      cancelLabel: "Cancel",
      disableDeviceFallback: false,
      promptMessage,
      requireConfirmation: true,
    });

    if (result.success) {
      return { ok: true };
    }

    if (CANCELLED_ERRORS.has(result.error)) {
      return { ok: false, reason: "cancelled" };
    }

    if (result.error === "lockout") {
      return { ok: false, reason: "lockout" };
    }

    if (NO_DEVICE_SECURITY_ERRORS.has(result.error)) {
      return { ok: false, reason: "unavailable", noDeviceSecurity: true };
    }

    if (UNAVAILABLE_ERRORS.has(result.error)) {
      return { ok: false, reason: "unavailable" };
    }

    return { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

// The error string alone is not trusted for the pass: on iOS "not_enrolled"
// can mean only that no biometrics are enrolled. The enrolled level must also
// say NONE; an unreadable level counts as a credential (fail closed).
async function deviceReportsAnyCredential(): Promise<boolean> {
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    return level !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return true;
  }
}

export async function requestSensitiveActionChallenge(
  promptMessage: string,
  options: SensitiveActionChallengeOptions = {},
): Promise<SensitiveActionChallengeResult> {
  if (Platform.OS === "web") {
    if (options.allowWebBypass) {
      return { ok: true };
    }
    return { ok: false, reason: "unavailable" };
  }

  const result = await runLocalAuthentication(promptMessage);
  if (result.ok) {
    return { ok: true };
  }
  if (
    result.noDeviceSecurity &&
    options.proceedWithoutDeviceSecurity &&
    !(await deviceReportsAnyCredential())
  ) {
    return { ok: true };
  }
  // Sensitive actions are refused either way; a lockout reads as the
  // device-security message they already show.
  return {
    ok: false,
    reason: result.reason === "lockout" ? "unavailable" : result.reason,
  };
}
