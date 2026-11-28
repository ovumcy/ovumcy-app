import { render, screen } from "@testing-library/react-native";

import type { InterfaceSettingsValues } from "../../models/profile";
import { buildSettingsViewData } from "../../services/settings-view-service";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { SettingsInterfaceSection } from "./SettingsInterfaceSection";

// A Russian device locale (resolveDeviceLanguage reads Intl).
beforeEach(() => {
  const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  jest
    .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...resolvedOptions.call(this), locale: "ru-RU" };
    });
});

afterEach(() => {
  jest.restoreAllMocks();
});

const noop = () => undefined;

async function renderSection(languageOverride: InterfaceSettingsValues["languageOverride"]) {
  await render(
    <AppPreferencesTestProvider>
      <SettingsInterfaceSection
        errorMessage=""
        onCycleViewToggle={noop}
        onFirstDayOfWeekSelect={noop}
        onLanguageSelect={noop}
        onScreenCaptureProtectionChange={noop}
        onThemeSelect={noop}
        statusMessage=""
        value={{
          languageOverride,
          themeOverride: null,
          firstDayOfWeek: 1,
          screenCaptureProtectionEnabled: false,
          showCycleRing: true,
          showCycleRibbon: true,
        }}
        viewData={buildSettingsViewData(new Date(2026, 2, 12), "en").interface}
      />
    </AppPreferencesTestProvider>,
  );
}

const checked = (language: string) =>
  screen.getByTestId(`settings-interface-language-${language}`).props.accessibilityState.checked;

describe("SettingsInterfaceSection language chip", () => {
  it("marks the device language when no override is stored", async () => {
    await renderSection(null);

    expect(checked("ru")).toBe(true);
    expect(checked("en")).toBe(false);
  });

  it("marks the stored override over the device language", async () => {
    await renderSection("de");

    expect(checked("de")).toBe(true);
    expect(checked("ru")).toBe(false);
  });
});
