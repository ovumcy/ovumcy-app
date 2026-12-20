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
// app, since protection is best-effort hardening, not an access gate.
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
    const request = () =>
      applyProtection()
        .then(
          () => {
            applied = true;
          },
          () => {
            applied = false;
          },
        )
        .finally(() => {
          if (!released) {
            setFirstRequestSettled(true);
          }
        });

    void request();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && !applied && !released) {
        void request();
      }
    });

    return () => {
      released = true;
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

  return firstRequestSettled;
}
