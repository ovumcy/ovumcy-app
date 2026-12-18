import type { PropsWithChildren } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Platform, StyleSheet, View } from "react-native";

import { getAppLockCopy } from "../../i18n/app-lock-copy";
import {
  deviceHasCredential as defaultDeviceHasCredential,
  requestAppUnlock as defaultRequestAppUnlock,
} from "../../security/app-lock";
import {
  isLocalAuthenticationInFlight,
  subscribeLocalAuthenticationSettled,
} from "../../security/sensitive-action-auth";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { AppLockScreen } from "../screens/AppLockScreen";
import { AppLockedContext } from "./app-lock-context";

type AppLockGateProps = PropsWithChildren<{
  deviceHasCredential?: typeof defaultDeviceHasCredential;
  platformOS?: typeof Platform.OS;
  requestAppUnlock?: typeof defaultRequestAppUnlock;
}>;

type LockMessage = "cancelled" | "failed" | "lockout";

// Covers the app with the lock screen on launch and whenever it leaves the
// foreground while app lock is on. Before the first unlock the app tree is not
// mounted at all; afterwards it stays mounted (drafts survive) under an opaque
// overlay and is hidden from screen readers.
export function AppLockGate({
  children,
  deviceHasCredential = defaultDeviceHasCredential,
  platformOS = Platform.OS,
  requestAppUnlock = defaultRequestAppUnlock,
}: AppLockGateProps) {
  const { appLockEnabled, colors, isReady, language } = useAppPreferences();
  const supported = platformOS !== "web";
  const active = supported && appLockEnabled;
  // null until the stored setting is read: nothing renders in between.
  const [locked, setLocked] = useState<boolean | null>(null);
  const [contentMounted, setContentMounted] = useState(false);
  const [message, setMessage] = useState<LockMessage | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);
  // An opaque cover while a system prompt is open and the app is out of the
  // foreground: not a lock, it drops when the app is active again.
  const [covered, setCovered] = useState(false);
  const unlockInFlight = useRef(false);
  const missedBackground = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Adjusted during render, so the first committed frame already has the
  // answer. Turning the lock on in Settings has just passed the device check,
  // so it takes effect from the next launch or background, not now.
  if (isReady && locked === null) {
    setLocked(active);
    if (!active) {
      setContentMounted(true);
    }
  } else if (locked === true && !active) {
    setLocked(false);
    setContentMounted(true);
  }

  const unlock = useCallback(() => {
    setLocked(false);
    setContentMounted(true);
  }, []);

  const lock = useCallback(() => {
    setMessage(null);
    setLocked(true);
  }, []);

  useEffect(() => {
    if (!active) {
      return;
    }
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        setCovered(false);
        return;
      }
      // iOS takes the task-switcher snapshot after "inactive"; Android reports
      // "inactive" for nothing that hides the app.
      if (nextState === "inactive" && platformOS !== "ios") {
        return;
      }
      // A system prompt (this screen's or a sensitive action's) moves the app
      // out of "active" itself, so it only raises the cover: a snapshot taken
      // under the prompt shows no content. Leaving the app during a prompt
      // still locks, once that prompt ends without a success.
      if (isLocalAuthenticationInFlight()) {
        setCovered(true);
        if (nextState === "background") {
          missedBackground.current = true;
        }
        return;
      }
      lock();
    });
    const unsubscribe = subscribeLocalAuthenticationSettled((ok) => {
      if (!missedBackground.current) {
        return;
      }
      missedBackground.current = false;
      if (!ok) {
        lock();
      }
    });
    return () => {
      subscription.remove();
      unsubscribe();
      missedBackground.current = false;
      setCovered(false);
    };
  }, [active, lock, platformOS]);

  // Back must not reach the navigator under the lock.
  useEffect(() => {
    if (locked !== true || !contentMounted) {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => {
      subscription.remove();
    };
  }, [contentMounted, locked]);

  // A passcode removed since the lock was turned on: open as without the lock.
  useEffect(() => {
    if (locked !== true || !active) {
      return;
    }
    let current = true;
    void deviceHasCredential().then((hasCredential) => {
      if (current && !hasCredential) {
        unlock();
      }
    });
    return () => {
      current = false;
    };
  }, [active, deviceHasCredential, locked, unlock]);

  const copy = getAppLockCopy(language).screen;

  const onUnlock = useCallback(() => {
    if (unlockInFlight.current) {
      return;
    }
    unlockInFlight.current = true;
    setIsUnlocking(true);
    setMessage(null);
    void requestAppUnlock(copy.prompt)
      .then((outcome) => {
        if (!mounted.current) {
          return;
        }
        if (outcome.unlocked) {
          unlock();
        } else {
          setMessage(outcome.reason);
        }
      })
      .catch(() => {
        if (mounted.current) {
          setMessage("failed");
        }
      })
      .finally(() => {
        unlockInFlight.current = false;
        if (mounted.current) {
          setIsUnlocking(false);
        }
      });
  }, [copy.prompt, requestAppUnlock, unlock]);

  if (!supported) {
    return <>{children}</>;
  }

  if (locked === null) {
    return null;
  }

  const lockScreen = (
    <AppLockScreen
      body={copy.body}
      isUnlocking={isUnlocking}
      message={message === null ? null : copy[message]}
      onUnlock={onUnlock}
      title={copy.title}
      unlockLabel={copy.unlockAction}
      unlockingLabel={copy.unlockingAction}
    />
  );

  if (!contentMounted && locked) {
    return lockScreen;
  }

  // Drawn in the same tree, above the app; the app's own modals hide while
  // locked (LockAwareModal), so nothing native sits on top of it.
  const hidden = locked || covered;
  return (
    <AppLockedContext.Provider value={locked}>
      <View
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
        style={{ flex: 1 }}
        testID="app-lock-content"
      >
        {children}
      </View>
      {locked ? (
        <View style={StyleSheet.absoluteFill}>{lockScreen}</View>
      ) : covered ? (
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
          testID="app-lock-cover"
        />
      ) : null}
    </AppLockedContext.Provider>
  );
}
