import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";

export type DeviceAuthGateResult =
  | { ok: true }
  // `message` is empty when the user cancelled: nothing to show, nothing runs.
  | { ok: false; message: string };

/**
 * The device challenge in front of a sensitive action. A cancelled, failed or
 * unavailable challenge refuses the action; the caller shows `message` (when
 * non-empty) and returns before any side effect.
 */
export async function runDeviceAuthGate(
  prompt: string,
  messages: { unavailable: string; failed: string },
  options: {
    allowWebBypass?: boolean;
    proceedWithoutDeviceSecurity?: boolean;
  } = {},
): Promise<DeviceAuthGateResult> {
  const result = await requestSensitiveActionChallenge(prompt, options);
  if (result.ok) {
    return { ok: true };
  }
  if (result.reason === "unavailable") {
    return { ok: false, message: messages.unavailable };
  }
  if (result.reason === "failed") {
    return { ok: false, message: messages.failed };
  }
  return { ok: false, message: "" };
}
