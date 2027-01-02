import { useEffect, useRef } from "react";
import { type StyleProp, Text, type TextStyle, View, type ViewStyle } from "react-native";

import type { buildCycleGuidanceState } from "../../services/onboarding-policy";
import { speakOnNative } from "./speak";

type CycleGuidanceMessagesProps = {
  guidance: Pick<
    ReturnType<typeof buildCycleGuidanceState>,
    "adjusted" | "cycleLong" | "cycleShort" | "periodLong"
  >;
  messages: {
    infoAdjusted: string;
    infoCycleLong: string;
    infoCycleShort: string;
    infoPeriodLong: string;
  };
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
};

// The hints under the two length sliders. They appear while the focus is on a
// slider, so each new one is spoken; those the screen opened with are not.
export function CycleGuidanceMessages({
  guidance,
  messages,
  style,
  textStyle,
}: CycleGuidanceMessagesProps) {
  const shown = [
    guidance.adjusted ? messages.infoAdjusted : null,
    guidance.periodLong ? messages.infoPeriodLong : null,
    guidance.cycleLong ? messages.infoCycleLong : null,
    guidance.cycleShort ? messages.infoCycleShort : null,
  ].filter((message): message is string => message !== null);
  const known = useRef(shown);

  useEffect(() => {
    const added = shown.filter((message) => !known.current.includes(message));
    known.current = shown;
    speakOnNative(added.join(" "));
  });

  if (shown.length === 0) {
    return null;
  }

  return (
    <View style={style}>
      {shown.map((message) => (
        <Text key={message} role="status" style={textStyle}>
          {message}
        </Text>
      ))}
    </View>
  );
}
