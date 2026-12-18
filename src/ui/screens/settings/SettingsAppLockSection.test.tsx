import { render, screen } from "@testing-library/react-native";

import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { SettingsAppLockSection } from "./SettingsAppLockSection";

const props = {
  enabled: false,
  hint: "Ask for Face ID, fingerprint or the phone passcode when Ovumcy opens.",
  isChanging: false,
  label: "App lock",
  onChange: jest.fn(),
  stateText: "Ovumcy opens without a lock.",
};

describe("SettingsAppLockSection", () => {
  it("shows the error banner only when there is an error", async () => {
    const view = await render(
      <AppPreferencesTestProvider>
        <SettingsAppLockSection {...props} errorMessage="" />
      </AppPreferencesTestProvider>,
    );
    expect(screen.queryByText("App lock was not changed.")).toBeNull();

    await view.rerender(
      <AppPreferencesTestProvider>
        <SettingsAppLockSection {...props} errorMessage="App lock was not changed." />
      </AppPreferencesTestProvider>,
    );
    expect(screen.getByText("App lock was not changed.")).toBeTruthy();
  });
});
