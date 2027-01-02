import { useEffect, useRef } from "react";
import { AccessibilityInfo, Platform } from "react-native";

// Native live regions miss a view that mounts holding its text, so a message
// that appears is spoken explicitly. On web its role announces it.
export function speakOnNative(message: string) {
  if (Platform.OS !== "web" && message) {
    AccessibilityInfo.announceForAccessibility(message);
  }
}

// The messages of fixed places on a screen, "" where a place shows none. Each is
// spoken when it appears or changes; those of one moment go out as one
// announcement, because a second one would cut the first off.
export function useSpokenMessages(...messages: string[]) {
  const known = useRef<string[]>([]);

  useEffect(() => {
    const added = messages.filter((message, place) => message !== known.current[place]);
    known.current = messages;
    speakOnNative(added.filter(Boolean).join(" "));
  });
}
