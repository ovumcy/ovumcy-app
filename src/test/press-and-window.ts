import { fireEvent } from "@testing-library/react-native";
import { Dimensions } from "react-native";

// Puts a finger down on a Pressable and leaves it there, so its pressed style
// is what renders.
export async function holdDown(element: Parameters<typeof fireEvent>[0]): Promise<void> {
  const nativeEvent = {
    changedTouches: [],
    identifier: 0,
    locationX: 0,
    locationY: 0,
    pageX: 0,
    pageY: 0,
    target: 0,
    timestamp: Date.now(),
    touches: [],
  };
  await fireEvent(element, "responderGrant", {
    currentTarget: { measure: () => undefined },
    dispatchConfig: { registrationName: "onResponderGrant" },
    nativeEvent,
    persist: () => undefined,
  });
}

// Reports a window of the given width to useWindowDimensions until restored.
export function mockWindowWidth(width: number): jest.SpyInstance {
  return jest
    .spyOn(Dimensions, "get")
    .mockReturnValue({ fontScale: 1, height: 900, scale: 1, width });
}
