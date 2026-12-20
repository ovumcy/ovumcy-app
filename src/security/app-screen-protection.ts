import { useLayoutEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import {
  allowScreenCaptureAsync,
  disableAppSwitcherProtectionAsync,
  enableAppSwitcherProtectionAsync,
  preventScreenCaptureAsync,
} from "expo-screen-capture";

const APP_SCREEN_PROTECTION_KEY = "ovumcy.app-screen-protection";
const IOS_APP_SWITCHER_BLUR_INTENSITY = 0.7;
// Upper bound on how long the first render waits for the native request.
const FIRST_REQUEST_TIMEOUT_MS = 1500;

type AppScreenProtectionOptions = {
  isDevelopment?: boolean;
};

// Both requests are made independently; the result rejects when either failed.
async function applyProtection(): Promise<void> {
  const results = await Promise.allSettled([
    preventScreenCaptureAsync(APP_SCREEN_PROTECTION_KEY),
    ...(Platform.OS === "ios"
      ? [enableAppSwitcherProtectionAsync(IOS_APP_SWITCHER_BLUR_INTENSITY)]
      : []),
  ]);
  if (results.some((result) => result.status === "rejected")) {
    throw new Error("screen_protection_unavailable");
  }
}

// Returns whether the protected tree may render. While protection is on, the
// first render waits until the first request has settled, so no frame is drawn
// before the native flag is asked for. A rejected request is retried each time
// the app returns to the foreground until one succeeds; it never blocks the
// app, since protection is best-effort hardening, not an access gate. For the
// same reason a request that never settles opens the gate after a bounded
// delay, after which a later foreground may retry: a hung native call must not
// leave a blank screen forever.
export function useAppScreenProtection(
  enabled = true,
  options: AppScreenProtectionOptions = {},
): boolean {
  const isDevelopment = options.isDevelopment ?? __DEV__;
  const active = enabled && Platform.OS !== "web" && !isDevelopment;
  // Only the first request gates rendering: turning protection on later must
  // not unmount a tree that is already on screen.
  const [firstRequestSettled, setFirstRequestSettled] = useState(!active);

  useLayoutEffect(() => {
    if (!active) {
      return;
    }

    let released = false;
    let applied = false;
    let inFlight = false;
    // Only the latest request may clear inFlight or record a failure: a hung
    // request that settles late must not unblock a second, overlapping retry.
    let generation = 0;
    const request = () => {
      const id = ++generation;
      inFlight = true;
      return applyProtection()
        .then(
          () => {
            applied = true;
          },
          () => {
            if (id === generation) {
              applied = false;
            }
          },
        )
        .finally(() => {
          if (id === generation) {
            inFlight = false;
          }
          if (!released) {
            setFirstRequestSettled(true);
          }
        });
    };

    const gateTimer = setTimeout(() => {
      // A hung first request must not block a later retry either.
      if (generation === 1) {
        inFlight = false;
      }
      setFirstRequestSettled(true);
    }, FIRST_REQUEST_TIMEOUT_MS);
    void request();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && !applied && !inFlight && !released) {
        void request();
      }
    });

    return () => {
      released = true;
      // Turning protection off before the first request settled must leave the
      // gate open, or turning it on again would unmount the live tree.
      setFirstRequestSettled(true);
      clearTimeout(gateTimer);
      subscription.remove();
      void allowScreenCaptureAsync(APP_SCREEN_PROTECTION_KEY).catch(() => {
        // Best-effort cleanup when the app shell unmounts.
      });

      if (Platform.OS === "ios") {
        void disableAppSwitcherProtectionAsync().catch(() => {
          // Best-effort cleanup when the app shell unmounts.
        });
      }
    };
  }, [active]);

  return !active || firstRequestSettled;
}
