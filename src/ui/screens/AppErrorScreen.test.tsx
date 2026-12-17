import { fireEvent, render, screen } from "@testing-library/react-native";

import { getErrorCopy } from "../../i18n/error-copy";
import {
  rememberEffectiveLanguage,
  resolveDeviceLanguage,
} from "../../i18n/runtime";
import { holdDown } from "../../test/press-and-window";
import { AppErrorScreen } from "./AppErrorScreen";

// Before the preferences provider resolves a language the screen falls back to
// the device locale; expectations are derived the same way because the CI Intl
// locale is not guaranteed to be English.
const deviceCopy = getErrorCopy(resolveDeviceLanguage());

describe("AppErrorScreen", () => {
  it("renders copy for the device locale before any language was resolved", async () => {
    await render(<AppErrorScreen onRetry={jest.fn()} />);

    expect(screen.getByText(deviceCopy.title)).toBeTruthy();
    expect(screen.getByText(deviceCopy.description)).toBeTruthy();
    expect(screen.getByText(deviceCopy.retryAction)).toBeTruthy();
  });

  it("renders the language the preferences provider last resolved", async () => {
    const target = resolveDeviceLanguage() === "da" ? "ms" : "da";
    rememberEffectiveLanguage(target);
    await render(<AppErrorScreen onRetry={jest.fn()} />);

    expect(screen.getByText(getErrorCopy(target).title)).toBeTruthy();
    rememberEffectiveLanguage(resolveDeviceLanguage());
  });

  it("fires the retry callback when pressed", async () => {
    const onRetry = jest.fn();

    await render(<AppErrorScreen onRetry={onRetry} />);
    await fireEvent.press(screen.getByText(deviceCopy.retryAction));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("exposes the retry control with accessibilityRole button", async () => {
    await render(<AppErrorScreen onRetry={jest.fn()} />);

    expect(
      screen.getByRole("button", { name: deviceCopy.retryAction }),
    ).toBeTruthy();
  });
});

describe("getErrorCopy", () => {
  it("returns distinct, non-empty strings for all eight locales", () => {
    const locales = ["en", "ru", "de", "fr", "es", "it", "da", "ms"] as const;
    const seenTitles = new Set<string>();

    for (const locale of locales) {
      const copy = getErrorCopy(locale);

      expect(copy.title.trim().length).toBeGreaterThan(0);
      expect(copy.description.trim().length).toBeGreaterThan(0);
      expect(copy.retryAction.trim().length).toBeGreaterThan(0);

      seenTitles.add(copy.title);
    }

    expect(seenTitles.size).toBe(locales.length);
  });
});

describe("AppErrorScreen retry", () => {
  it("dims the retry button while it is held", async () => {
    await render(<AppErrorScreen onRetry={jest.fn()} />);

    const retry = screen.getByRole("button", { name: deviceCopy.retryAction });
    await holdDown(retry);
    expect(retry).toHaveStyle({ opacity: 0.8 });
  });
});
