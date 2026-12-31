import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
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

  it("takes only a success away by itself", async () => {
    jest.useFakeTimers();
    try {
      await render(
        <AppPreferencesTestProvider>
          <StatusBanner message="Saved locally" tone="success" />
          <StatusBanner message="Two entries left out" tone="info" />
          <StatusBanner message="Could not save" tone="error" />
        </AppPreferencesTestProvider>,
      );
      await act(async () => {
        jest.advanceTimersByTime(2_799);
      });
      expect(screen.getByText("Saved locally")).toBeTruthy();

      await act(async () => {
        jest.advanceTimersByTime(60_000);
      });
      expect(screen.queryByText("Saved locally")).toBeNull();
      expect(screen.getByText("Two entries left out")).toBeTruthy();
      expect(screen.getByText("Could not save")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("is an alert for errors and a status otherwise", async () => {
    await render(
      <AppPreferencesTestProvider>
        <StatusBanner message="Could not save" testID="error-banner" tone="error" />
        <StatusBanner message="Saved locally" testID="ok-banner" tone="success" />
      </AppPreferencesTestProvider>,
    );

    const error = await screen.findByTestId("error-banner");
    expect(error.props.role).toBe("alert");
    const ok = screen.getByTestId("ok-banner");
    expect(ok.props.role).toBe("status");
  });

  it.each(["ios", "android"] as const)("announces a new message on %s", async (os) => {
    const platform = jest.replaceProperty(Platform, "OS", os);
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

describe("StatusBanner on web", () => {
  it("leaves the announcement to the role, without an explicit announce", async () => {
    const platform = jest.replaceProperty(Platform, "OS", "web");
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    try {
      await render(
        <AppPreferencesTestProvider>
          <StatusBanner message="Could not save" testID="web-banner" tone="error" />
        </AppPreferencesTestProvider>,
      );
      expect((await screen.findByTestId("web-banner")).props.role).toBe("alert");
      expect(announce).not.toHaveBeenCalled();
    } finally {
      announce.mockRestore();
      platform.restore();
    }
  });
});
