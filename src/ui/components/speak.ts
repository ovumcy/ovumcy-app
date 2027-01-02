import { AccessibilityInfo, Platform } from "react-native";

// Native live regions miss a view that mounts holding its text, so a message
// that appears is spoken explicitly. On web its role announces it.
export function speakOnNative(message: string) {
  if (Platform.OS !== "web" && message) {
    AccessibilityInfo.announceForAccessibility(message);
  }
}
