import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { StatusBanner } from "./StatusBanner";

async function renderBanner(languageOverride: "en" | "ru" = "en") {
  return await render(
    <AppPreferencesTestProvider languageOverride={languageOverride}>
      <StatusBanner message="Saved locally" onDismiss={jest.fn()} tone="success" />
    </AppPreferencesTestProvider>,
  );
}

describe("StatusBanner", () => {
  it("renders localized default tone and dismiss labels", async () => {
    await renderBanner("ru");

    await waitFor(() => expect(screen.getByText("Готово")).toBeTruthy());
    expect(screen.getByLabelText("Закрыть")).toBeTruthy();
  });

  it("lets callers override the localized dismiss label", async () => {
    const onDismiss = jest.fn();

    await render(
      <AppPreferencesTestProvider>
        <StatusBanner
          dismissLabel="Dismiss error"
          message="Could not save"
          onDismiss={onDismiss}
          tone="error"
        />
      </AppPreferencesTestProvider>,
    );

    await waitFor(() => expect(screen.getByText("Error")).toBeTruthy());
    await fireEvent.press(screen.getByLabelText("Dismiss error"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("is a live region: assertive alert for errors, polite status otherwise", async () => {
    await render(
      <AppPreferencesTestProvider>
        <StatusBanner message="Could not save" testID="error-banner" tone="error" />
        <StatusBanner message="Saved locally" testID="ok-banner" tone="success" />
      </AppPreferencesTestProvider>,
    );

    const error = await screen.findByTestId("error-banner");
    expect(error.props.accessibilityLiveRegion).toBe("assertive");
    expect(error.props.role).toBe("alert");
    const ok = screen.getByTestId("ok-banner");
    expect(ok.props.accessibilityLiveRegion).toBe("polite");
    expect(ok.props.role).toBe("status");
  });

  it("announces a new message on iOS, which has no live regions", async () => {
    const platform = jest.replaceProperty(Platform, "OS", "ios");
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    try {
      await render(
        <AppPreferencesTestProvider>
          <StatusBanner message="Could not save" tone="error" />
        </AppPreferencesTestProvider>,
      );
      await waitFor(() =>
        expect(announce).toHaveBeenCalledWith("Error. Could not save"),
      );
    } finally {
      announce.mockRestore();
      platform.restore();
    }
  });
});
