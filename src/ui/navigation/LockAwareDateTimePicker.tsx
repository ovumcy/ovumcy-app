import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { type ComponentProps, useEffect } from "react";
import { AppState, Platform } from "react-native";

import { useAppLocked } from "./app-lock-context";

// The Android picker is a system window above the lock screen. Unmounting closes
// it, but Android refuses that once the app has stopped, so while locked it is
// closed again when the app returns.
export function LockAwareDateTimePicker(
  props: ComponentProps<typeof DateTimePicker> & { mode: "date" },
) {
  const locked = useAppLocked();
  useEffect(() => {
    if (!locked || Platform.OS !== "android") {
      return;
    }
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        DateTimePickerAndroid.dismiss("date").catch(() => undefined);
      }
    });
    return () => subscription.remove();
  }, [locked]);
  return locked ? null : <DateTimePicker {...props} />;
}
