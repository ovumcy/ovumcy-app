import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { InfoSheet } from "./InfoSheet";

describe("InfoSheet", () => {
  it("renders each section heading, with or without an icon, body or extra content", async () => {
    await render(
      <AppPreferencesTestProvider>
        <InfoSheet
          sections={[
            { id: "one", title: "Stored", body: "On this device.", icon: "smartphone" },
            { id: "two", title: "Fonts", testID: "fonts", children: <Text>OFL</Text> },
          ]}
          testID="sheet"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByRole("header", { name: "Stored" })).toBeTruthy();
    expect(screen.getByText("On this device.")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Fonts" })).toBeTruthy();
    expect(screen.getByTestId("fonts")).toHaveTextContent("FontsOFL");
  });
});
