import Constants from "expo-constants";

import { MANAGED_PINNED_HOSTS } from "../../plugins/managed-cert-pins";

// The pin set shipped in the native configs has a build-time expiry (the
// Android network security config <pin-set expiration>). Once the OS stops
// enforcing the pins it falls back to plain CA trust without telling anyone, so
// the app enforces the same date itself: past it, requests to the pinned
// official hosts are refused with a typed "app update required" outcome.
// Self-hosted endpoints and everything local (tracking, export) are untouched.
// The date comes from the Expo config `extra`, written by the same prebuild
// plugin that writes the <pin-set expiration>.

export const APP_UPDATE_REQUIRED_ERROR_KEY = "app_update_required";

const EXPIRATION_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// The earliest instant the OS can stop enforcing the pins: Android reads the
// expiration date in the device's time zone, so this is its midnight in the
// earliest zone (UTC+14) and no zone gets an unpinned gap. null when this build carries no expiry (jest, a dev bundle that never
// went through prebuild) or the value is malformed.
export function readPinSetExpiryMs(
  extra: unknown = Constants.expoConfig?.extra,
): number | null {
  const raw = (extra as { managedPinSetExpiration?: unknown } | null | undefined)
    ?.managedPinSetExpiration;
  if (typeof raw !== "string" || !EXPIRATION_PATTERN.test(raw)) {
    return null;
  }
  const ms = Date.parse(`${raw}T00:00:00+14:00`);
  return Number.isNaN(ms) ? null : ms;
}

function isPinnedHostURL(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
    return MANAGED_PINNED_HOSTS.includes(host);
  } catch {
    return false;
  }
}

export function isManagedPinSetExpired(
  url: string,
  nowMs: number = Date.now(),
  expiryMs: number | null = readPinSetExpiryMs(),
): boolean {
  return expiryMs !== null && nowMs >= expiryMs && isPinnedHostURL(url);
}

// Only a refusal made here reads as app_update_required: a server that sends
// the same key in its body gets no say over the update prompt.
const appUpdateRequiredResponses = new WeakSet<Response>();

export function appUpdateRequiredResponse(): Response {
  const response = new Response(JSON.stringify({ error: APP_UPDATE_REQUIRED_ERROR_KEY }), {
    status: 426,
    headers: { "Content-Type": "application/json" },
  });
  appUpdateRequiredResponses.add(response);
  return response;
}

export function isAppUpdateRequiredResponse(response: Response): boolean {
  return appUpdateRequiredResponses.has(response);
}
