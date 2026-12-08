import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { AppShellBackground } from "./AppShellBackground";

describe("AppShellBackground", () => {
  it("clips its off-screen glows so a web route cannot scroll sideways", async () => {
    await render(
      <AppPreferencesTestProvider>
        <AppShellBackground />
      </AppPreferencesTestProvider>,
    );

    const root = await screen.findByTestId("app-shell-background", {
      includeHiddenElements: true,
    });
    const style = StyleSheet.flatten(root.props.style);

    expect(style.overflow).toBe("hidden");
    expect(style.position).toBe("absolute");
  });
});
