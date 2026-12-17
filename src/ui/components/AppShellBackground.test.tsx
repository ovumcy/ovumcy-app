import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { lightColors } from "../theme/tokens";
import { AppShellBackground } from "./AppShellBackground";

describe("AppShellBackground", () => {
  it("paints a flat page fill with no decorative children", async () => {
    await render(
      <AppPreferencesTestProvider>
        <AppShellBackground />
      </AppPreferencesTestProvider>,
    );

    const root = await screen.findByTestId("app-shell-background", {
      includeHiddenElements: true,
    });
    const style = StyleSheet.flatten(root.props.style);

    expect(style.position).toBe("absolute");
    expect(style.backgroundColor).toBe(lightColors.background);
    expect(root.children).toHaveLength(0);
  });
});
