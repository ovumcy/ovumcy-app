import { useCallback, useRef, useState } from "react";
import { Platform } from "react-native";

import { getAppLockCopy } from "../../../i18n/app-lock-copy";
import { requestAppLockChange } from "../../../security/app-lock";
import { saveAppLockEnabled } from "../../../services/app-lock-setting-service";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { useAppPreferences } from "../../providers/AppPreferencesProvider";
import type { SettingsAppLockSectionProps } from "./SettingsAppLockSection";

type AppLockError = "failed" | "lockout" | "saveFailed" | "unavailable";

type UseAppLockSettingOptions = {
  onSaved: (enabled: boolean) => void;
  platformOS?: typeof Platform.OS;
  requestChange?: typeof requestAppLockChange;
  storage: LocalAppStorage;
};

// Null on web: there is no system prompt to guard the lock with.
export function useAppLockSetting({
  onSaved,
  platformOS = Platform.OS,
  requestChange = requestAppLockChange,
  storage,
}: UseAppLockSettingOptions): SettingsAppLockSectionProps | null {
  const { appLockEnabled, language, setAppLockEnabled } = useAppPreferences();
  const [isChanging, setIsChanging] = useState(false);
  const [error, setError] = useState<AppLockError | null>(null);
  const inFlight = useRef(false);
  const copy = getAppLockCopy(language).setting;

  const onChange = useCallback(
    (enable: boolean) => {
      if (inFlight.current || enable === appLockEnabled) {
        return;
      }
      inFlight.current = true;
      setIsChanging(true);
      setError(null);
      void (async () => {
        try {
          const outcome = await requestChange(
            enable,
            enable ? copy.enablePrompt : copy.disablePrompt,
          );
          if (!outcome.allowed) {
            if (outcome.reason !== "cancelled") {
              setError(outcome.reason);
            }
            return;
          }
          try {
            await saveAppLockEnabled(storage, enable);
          } catch {
            setError("saveFailed");
            return;
          }
          setAppLockEnabled(enable);
          onSaved(enable);
        } finally {
          inFlight.current = false;
          setIsChanging(false);
        }
      })();
    },
    [appLockEnabled, copy, onSaved, requestChange, setAppLockEnabled, storage],
  );

  if (platformOS === "web") {
    return null;
  }

  return {
    enabled: appLockEnabled,
    errorMessage: error === null ? "" : copy[error],
    hint: copy.hint,
    isChanging,
    label: copy.label,
    onChange,
    stateText: appLockEnabled ? copy.stateOn : copy.stateOff,
  };
}
