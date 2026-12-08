import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import type { KeyboardEvent } from "react-native";
import { Dimensions, Keyboard, Platform, StyleSheet, Text, TextInput } from "react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { ScreenScaffold } from "./ScreenScaffold";

describe("ScreenScaffold", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("exposes the screen title as a header so a screen reader can identify the screen", async () => {
    await render(
      <AppPreferencesTestProvider>
        <ScreenScaffold
          description="Preparing your local month view."
          title="Loading calendar"
        >
          <Text>Body</Text>
        </ScreenScaffold>
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByRole("header", { name: "Loading calendar" }),
    ).toBeTruthy();
  });

  it("renders the eyebrow without turning it into a second header", async () => {
    await render(
      <AppPreferencesTestProvider>
        <ScreenScaffold
          description="Preparing your local history summary."
          eyebrow="Insights"
          title="Loading insights"
        >
          <Text>Body</Text>
        </ScreenScaffold>
      </AppPreferencesTestProvider>,
    );

    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getByText("Insights")).toBeTruthy();
  });

  it("keeps the header on the wide layout, where the compact type scale is dropped", async () => {
    jest.spyOn(Dimensions, "get").mockReturnValue({
      fontScale: 1,
      height: 900,
      scale: 2,
      width: 1024,
    });

    await render(
      <AppPreferencesTestProvider>
        <ScreenScaffold description="Subtitle" title="Backup & sync">
          <Text>Body</Text>
        </ScreenScaffold>
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByRole("header", { name: "Backup & sync" })).toBeTruthy();
  });

  // A 800pt-tall screen with a 300pt keyboard whose top edge sits at y=500.
  it.each([
    ["android", 300],
    ["ios", undefined],
  ] as const)(
    "pads the screen content by the soft keyboard overlap on %s",
    async (os, expectedPadding) => {
      jest.replaceProperty(Platform, "OS", os);
      const showListeners: ((event: KeyboardEvent) => void)[] = [];
      const addListener = Keyboard.addListener.bind(Keyboard);
      jest.spyOn(Keyboard, "addListener").mockImplementation((eventType, listener, context) => {
        if (eventType === "keyboardDidShow" || eventType === "keyboardWillShow") {
          showListeners.push(listener as (event: KeyboardEvent) => void);
        }
        return addListener(eventType, listener, context);
      });

      await render(
        <AppPreferencesTestProvider>
          <ScreenScaffold description="Subtitle" title="Backup & sync">
            <TextInput accessibilityLabel="Password" />
          </ScreenScaffold>
        </AppPreferencesTestProvider>,
      );

      const content = screen.getByTestId("app-screen-surface-content");
      expect(within(content).getByLabelText("Password")).toBeTruthy();
      await act(async () => {
        await fireEvent(content, "layout", {
          nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 } },
          persist: () => undefined,
        });
      });
      await act(async () => {
        for (const listener of showListeners) {
          listener({
            duration: 0,
            easing: "keyboard",
            endCoordinates: { height: 300, screenX: 0, screenY: 500, width: 400 },
          } as KeyboardEvent);
        }
      });

      const style = StyleSheet.flatten(screen.getByTestId("app-screen-surface-content").props.style);
      expect(style.paddingBottom).toBe(expectedPadding);
    },
  );
});
