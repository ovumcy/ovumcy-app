import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { AccessibilityInfo, Platform, StyleSheet } from "react-native";

import { getPregnancyEndCopy } from "../../i18n/pregnancy-end-copy";
import {
  requestSensitiveActionChallenge,
  runLocalAuthentication,
} from "../../security/sensitive-action-auth";
import { createEmptyDayLogRecord } from "../../models/day-log";
import { createDefaultProfileRecord } from "../../models/profile";
import * as importService from "../../services/import-service";
import type { LocalReminderScheduler } from "../../services/local-reminder-scheduler-contract";
import { createVolatileWebAppStorage } from "../../storage/local/volatile-web-app-storage";
import { createSettingsStorageMock } from "../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { mockWindowWidth } from "../../test/press-and-window";
import { openConfirmation, openLeaveConfirmation } from "../confirm/open-confirmation";
import { SettingsScreen } from "./SettingsScreen";

const mockUseEffect = React.useEffect;
let mockFocusEffect: (() => void | (() => void)) | null = null;
const mockBack = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockDispatch = jest.fn();
const mockParentNavigate = jest.fn();
let preventRemoveCallback:
  | ((options: { data: { action: { type: string } } }) => void)
  | null = null;
let tabPressCallback:
  | ((event: {
      preventDefault: () => void;
      target?: string;
    }) => void)
  | null = null;
const originalPlatformOS = Platform.OS;

jest.setTimeout(15000);

jest.mock("expo-router", () => {
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      mockFocusEffect = effect;
      mockUseEffect(effect, [effect]);
    },
    useRouter: () => ({
      back: mockBack,
      canGoBack: mockCanGoBack,
      push: mockPush,
      replace: mockReplace,
    }),
  };
});

jest.mock("expo-router/react-navigation", () => {
  const tabsParentNavigation = {
    addListener: (
      eventName: string,
      callback: (event: {
        preventDefault: () => void;
        target?: string;
      }) => void,
    ) => {
      if (eventName === "tabPress") {
        tabPressCallback = callback;
      }
      return jest.fn();
    },
    getState: () => ({
      index: 3,
      routes: [
        { key: "dashboard-key", name: "dashboard", params: undefined },
        { key: "calendar-key", name: "calendar", params: undefined },
        { key: "stats-key", name: "stats", params: undefined },
        { key: "settings-key", name: "settings", params: undefined },
      ],
    }),
    getParent: () => undefined,
    navigate: (
      name: string,
      params?: Record<string, unknown> | undefined,
    ) => mockParentNavigate(name, params),
  };

  const nearestParentNavigation = {
    addListener: () => jest.fn(),
    getState: () => ({
      index: 0,
      routes: [
        { key: "settings-stack-key", name: "settings", params: undefined },
        { key: "backup-sync-stack-key", name: "backup-sync", params: undefined },
      ],
    }),
    getParent: () => tabsParentNavigation,
    navigate: jest.fn(),
  };

  return {
    useNavigation: () => ({
      dispatch: mockDispatch,
      getParent: () => nearestParentNavigation,
    }),
    usePreventRemove: (
      preventRemove: boolean,
      callback: (options: { data: { action: { type: string } } }) => void,
    ) => {
      preventRemoveCallback = preventRemove ? callback : null;
    },
  };
});

jest.mock("../confirm/open-confirmation", () => {
  return {
    openConfirmation: jest.fn(),
    openLeaveConfirmation: jest.fn(),
  };
});

jest.mock("../../security/sensitive-action-auth", () => {
  return {
    isLocalAuthenticationInFlight: jest.fn(() => false),
    requestSensitiveActionChallenge: jest.fn(),
    runLocalAuthentication: jest.fn(),
    subscribeLocalAuthenticationSettled: jest.fn(() => () => {}),
  };
});

const mockOpenConfirmation = jest.mocked(openConfirmation);
const mockOpenLeaveConfirmation = jest.mocked(openLeaveConfirmation);
const mockRequestSensitiveActionChallenge = jest.mocked(
  requestSensitiveActionChallenge,
);
const originalFetch = global.fetch;

describe("SettingsScreen", () => {
  beforeEach(() => {
    if (!global.requestAnimationFrame) {
      global.requestAnimationFrame = ((callback: FrameRequestCallback) => {
        callback(0);
        return 0;
      }) as typeof requestAnimationFrame;
    }

    preventRemoveCallback = null;
    tabPressCallback = null;
    mockBack.mockReset();
    mockCanGoBack.mockReset();
    mockCanGoBack.mockReturnValue(true);
    mockDispatch.mockReset();
    mockParentNavigate.mockReset();
    mockOpenConfirmation.mockReset();
    mockOpenLeaveConfirmation.mockReset();
    mockPush.mockReset();
    mockReplace.mockReset();
    mockRequestSensitiveActionChallenge.mockReset();
    mockRequestSensitiveActionChallenge.mockResolvedValue({ ok: true });
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "android",
    });
    global.fetch = originalFetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: originalPlatformOS,
    });
  });

  it("saves cycle settings through the canonical profile repository", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      35,
    );
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          cycleLength: 35,
        }),
      ),
    );
  });

  it("maps the prediction-mode selector to the persisted cycle flags", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-prediction-mode-facts_only"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          irregularCycle: false,
          unpredictableCycle: true,
        }),
      ),
    );
  });

  it("saves tracking settings with the chosen temperature unit", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="tracking" storage={storage} />);

    await screen.findByTestId("settings-tracking-section");

    await fireEvent.press(screen.getByTestId("settings-temperature-unit-f"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          temperatureUnit: "f",
        }),
      ),
    );
    const banner = await screen.findByTestId("settings-tracking-status-banner");
    expect(within(banner).getByText("Done")).toBeTruthy();
  });

  it("shows a failed save of the tracking settings as an error", async () => {
    const storage = createSettingsStorageMock();
    jest.mocked(storage.writeProfileRecord).mockRejectedValue(new Error("disk full"));

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="tracking" storage={storage} />);
    await screen.findByTestId("settings-tracking-section");
    await fireEvent.press(screen.getByTestId("settings-temperature-unit-f"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    const banner = await screen.findByTestId("settings-tracking-status-banner");
    expect(banner.props.role).toBe("alert");
    expect(within(banner).getByText("Error")).toBeTruthy();

    jest.mocked(storage.writeProfileRecord).mockResolvedValue(undefined);
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));
    await waitFor(() =>
      expect(
        within(screen.getByTestId("settings-tracking-status-banner")).getByText("Done"),
      ).toBeTruthy(),
    );
  });

  it("saves screenshot protection through interface settings", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    await fireEvent.press(screen.getByTestId("settings-toggle-screen-capture-protection"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          screenCaptureProtectionEnabled: false,
        }),
      ),
    );
  });

  it("turns app lock on at once behind the device check, and a later interface save keeps it", async () => {
    const storage = createSettingsStorageMock();
    jest.mocked(storage.writeProfileRecord).mockImplementation(async (profile) => {
      jest.mocked(storage.readProfileRecord).mockResolvedValue(profile);
    });
    jest.mocked(runLocalAuthentication).mockResolvedValueOnce({ ok: true });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);
    await screen.findByTestId("settings-app-lock-section");

    await fireEvent(screen.getByTestId("settings-toggle-app-lock"), "valueChange", true);

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ appLockEnabled: true }),
      ),
    );
    expect(runLocalAuthentication).toHaveBeenCalledWith("Turn on app lock");

    await fireEvent.press(screen.getByTestId("settings-toggle-screen-capture-protection"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenLastCalledWith(
        expect.objectContaining({ appLockEnabled: true, screenCaptureProtectionEnabled: false }),
      ),
    );
  });

  it("saves the Today cycle views and never leaves both off", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    await fireEvent.press(screen.getByTestId("settings-interface-cycle-view-ribbon"));
    // With the ribbon off, turning the ring off too brings the ribbon back.
    await fireEvent.press(screen.getByTestId("settings-interface-cycle-view-ring"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          showCycleRing: false,
          showCycleRibbon: true,
        }),
      ),
    );
  });

  it("persists a first-day-of-week change through Save all", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    await fireEvent.press(
      screen.getByTestId("settings-interface-first-day-of-week-1"),
    );
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          firstDayOfWeek: 1,
        }),
      ),
    );
  });

  it("toggles tracking cards through the shared binary toggle control", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="tracking" storage={storage} />);

    await screen.findByTestId("settings-tracking-section");

    await fireEvent.press(screen.getByTestId("settings-toggle-track-bbt"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          trackBBT: true,
        }),
      ),
    );
  });

  it("persists the hide-notes privacy toggle through settings", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="tracking" storage={storage} />);

    await screen.findByTestId("settings-tracking-section");

    await fireEvent.press(screen.getByTestId("settings-toggle-hide-notes"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          hideNotes: true,
        }),
      ),
    );
  });

  it("creates and archives a custom symptom through the settings flow", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="symptoms" storage={storage} />);

    await screen.findByTestId("settings-symptoms-section");

    await fireEvent.changeText(
      screen.getByTestId("settings-symptom-create-name-input"),
      "Jaw pain",
    );
    await fireEvent.press(screen.getByTestId("settings-symptom-create-icon-🔥"));
    // A second tap before the first is stored adds nothing.
    const createButton = screen.getByTestId("settings-symptom-create-action-button");
    await act(async () => {
      void fireEvent.press(createButton);
      void fireEvent.press(createButton);
    });
    expect(storage.writeSymptomRecord).toHaveBeenCalledTimes(1);

    await waitFor(() =>
      expect(storage.writeSymptomRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          label: "Jaw pain",
          icon: "🔥",
          isArchived: false,
        }),
      ),
    );

    const createdRecord = (
      storage.writeSymptomRecord as jest.Mock
    ).mock.calls[0][0];

    await fireEvent.press(screen.getByTestId(`settings-symptom-archive-${createdRecord.id}`));

    await waitFor(() =>
      expect(storage.writeSymptomRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          id: createdRecord.id,
          isArchived: true,
        }),
      ),
    );
  });

  it("opens the dedicated backup and sync screen from its hub row", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="hub" storage={storage} />);

    await screen.findByTestId("settings-open-backup-sync-button");

    await fireEvent.press(screen.getByTestId("settings-open-backup-sync-button"));

    expect(mockPush).toHaveBeenCalledWith("/backup-sync");
  });

  it("opens the privacy notice from its hub row", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="hub" storage={storage} />);

    await screen.findByTestId("settings-open-privacy-notice-button");

    await fireEvent.press(screen.getByTestId("settings-open-privacy-notice-button"));

    expect(mockPush).toHaveBeenCalledWith("/privacy");
  });

  it("opens the About screen from its hub row", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="hub" storage={storage} />);

    await fireEvent.press(await screen.findByTestId("settings-hub-open-about"));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/about"));
  });

  it("saves pending reminder settings when the leave guard is accepted", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("accept");

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="reminders"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-reminders-section");

    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-daily-log"));

    expect(preventRemoveCallback).toEqual(expect.any(Function));
    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
    });

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          dailyLogReminderEnabled: true,
        }),
      ),
    );
    // Saved, then the navigation the guard was holding back is let through.
    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
  });

  it("keeps the hub a summary and navigation surface without inline section editors", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="hub" storage={storage} />);

    await screen.findByTestId("settings-hub-open-cycle");

    expect(screen.getByTestId("settings-hub-open-symptoms")).toBeTruthy();
    expect(screen.getByTestId("settings-hub-open-tracking")).toBeTruthy();
    expect(screen.getByTestId("settings-hub-open-reminders")).toBeTruthy();
    expect(screen.getByTestId("settings-hub-open-interface")).toBeTruthy();
    expect(screen.getByTestId("settings-hub-open-data")).toBeTruthy();
    expect(screen.getByTestId("settings-hub-open-import")).toBeTruthy();
    expect(screen.getByTestId("settings-hub-open-danger")).toBeTruthy();
    expect(screen.getByTestId("settings-hub-index")).toBeTruthy();
    // The account row carries the sync status under its title.
    expect(
      screen.getByTestId("settings-open-backup-sync-button").props.accessibilityLabel,
    ).toMatch(/^Backup & sync\. \S/);
    expect(screen.getByTestId("settings-open-privacy-notice-button")).toBeTruthy();
    // Section editors and the pending-save action all moved to the section
    // routes; the hub itself has nothing to edit or save.
    expect(screen.queryByTestId("settings-cycle-section")).toBeNull();
    expect(screen.queryByTestId("settings-symptoms-section")).toBeNull();
    expect(screen.queryByTestId("settings-tracking-section")).toBeNull();
    expect(screen.queryByTestId("settings-reminders-section")).toBeNull();
    expect(screen.queryByTestId("settings-interface-section")).toBeNull();
    expect(screen.queryByTestId("settings-export-section")).toBeNull();
    expect(screen.queryByTestId("settings-import-section")).toBeNull();
    expect(screen.queryByTestId("settings-danger-zone-section")).toBeNull();
    expect(screen.queryByTestId("settings-save-all-button")).toBeNull();
    expect(screen.queryByTestId("settings-sync-section")).toBeNull();
    expect(screen.queryByTestId("settings-section-back-button")).toBeNull();
  });

  it("pushes each section route from its hub navigation row", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="hub" storage={storage} />);

    await screen.findByTestId("settings-hub-open-cycle");

    const expectedHrefBySection = {
      cycle: "/settings/cycle",
      symptoms: "/settings/symptoms",
      tracking: "/settings/tracking",
      reminders: "/settings/reminders",
      interface: "/settings/interface",
      data: "/settings/data",
      import: "/settings/import",
      danger: "/settings/danger",
    } as const;

    for (const [sectionKey, expectedHref] of Object.entries(
      expectedHrefBySection,
    )) {
      mockPush.mockClear();
      await fireEvent.press(screen.getByTestId(`settings-hub-open-${sectionKey}`));
      await waitFor(() => expect(mockPush).toHaveBeenCalledWith(expectedHref));
    }
  });

  it("links the pregnancy manage screen: a birth-date start with nothing saved, management once data exists", async () => {
    const endCopy = getPregnancyEndCopy("en");
    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="hub"
        storage={createSettingsStorageMock()}
      />,
    );
    await screen.findByTestId("settings-hub-open-pregnancy");
    expect(screen.getByText(endCopy.manage.hubDescriptionStart)).toBeTruthy();

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="hub"
        storage={createSettingsStorageMock({
          listPostpartumRecords: jest.fn().mockResolvedValue([{ id: "postpartum-1" }]),
        })}
      />,
    );
    const row = await screen.findByTestId("settings-hub-open-pregnancy");
    expect(await screen.findByText(endCopy.manage.hubDescription)).toBeTruthy();
    mockPush.mockClear();
    await fireEvent.press(row);
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/pregnancy-end"));
  });

  it("drops a pregnancy data check that settles after the hub unmounts", async () => {
    let resolvePregnancies: (records: unknown[]) => void = () => {};
    // The first read is the export range's, made synchronously by the state
    // load; only the hub's data check, the next one, is held open.
    const listPregnancyRecords = jest
      .fn(() => Promise.resolve<unknown[]>([]))
      .mockImplementationOnce(() => Promise.resolve<unknown[]>([]))
      .mockImplementationOnce(
        () =>
          new Promise<unknown[]>((resolve) => {
            resolvePregnancies = resolve;
          }),
      );
    const view = await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="hub"
        storage={createSettingsStorageMock({ listPregnancyRecords })}
      />,
    );
    await screen.findByTestId("settings-hub-open-cycle");
    await waitFor(() =>
      expect(listPregnancyRecords.mock.calls.length).toBeGreaterThanOrEqual(2),
    );

    await view.unmount();
    await act(async () => {
      resolvePregnancies([{ id: "pregnancy-1" }]);
    });

    expect(screen.queryByTestId("settings-hub-open-pregnancy")).toBeNull();
    expect(
      screen.queryByText(getPregnancyEndCopy("en").manage.hubDescription),
    ).toBeNull();
  });

  it.each([
    ["cycle", "settings-cycle-section"],
    ["symptoms", "settings-symptoms-section"],
    ["tracking", "settings-tracking-section"],
    ["reminders", "settings-reminders-section"],
    ["interface", "settings-interface-section"],
    ["data", "settings-export-section"],
    ["import", "settings-import-section"],
    ["danger", "settings-danger-zone-section"],
  ] as const)(
    "renders the extracted %s section on its own route with a back action and no hub rows",
    async (section, sentinelTestID) => {
      const storage = createSettingsStorageMock();

      await render(
        <SettingsScreen
          now={new Date(2026, 2, 17)}
          section={section}
          storage={storage}
        />,
      );

      await screen.findByTestId(sentinelTestID);

      expect(screen.getByTestId("settings-section-back-button")).toBeTruthy();
      expect(screen.queryByTestId("settings-hub-open-cycle")).toBeNull();
      expect(screen.queryByTestId("settings-hub-index")).toBeNull();
      expect(screen.queryByTestId("settings-open-backup-sync-button")).toBeNull();
      expect(screen.queryByTestId("settings-open-privacy-notice-button")).toBeNull();
    },
  );

  it("keeps the section-level premium and control details after the move", async () => {
    const storage = createSettingsStorageMock();

    const remindersRender = await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="reminders"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-reminders-section");
    expect(screen.getByTestId("settings-reminder-lead-days-slider")).toBeTruthy();

    await remindersRender.unmount();
    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="data" storage={storage} />,
    );

    await screen.findByTestId("settings-export-section");
    expect(screen.queryByTestId("settings-import-section")).toBeNull();
    expect(screen.getByTestId("settings-export-pdf-button")).toBeTruthy();
    expect(screen.getByTestId("settings-export-pdf-lock")).toBeTruthy();
  });

  it("steps the cycle and period length with the −/+ buttons beside each range", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");
    const initialCycleLength = screen.getByTestId("settings-cycle-length-slider").props
      .value as number;
    const initialPeriodLength = screen.getByTestId("settings-period-length-slider").props
      .value as number;

    const increase = screen.getByTestId("settings-cycle-length-slider-increase");
    expect(increase.props.accessibilityLabel).toBe("Increase: Typical cycle length");
    await fireEvent.press(increase);
    await fireEvent.press(screen.getByTestId("settings-cycle-length-slider-increase"));
    await fireEvent.press(screen.getByTestId("settings-cycle-length-slider-decrease"));
    await fireEvent.press(screen.getByTestId("settings-period-length-slider-decrease"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          cycleLength: initialCycleLength + 1,
          periodLength: initialPeriodLength - 1,
        }),
      ),
    );
  });

  it("orders the hub index like the web settings page, danger zone last", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="hub" storage={storage} />);

    await screen.findByTestId("settings-hub-index");
    const ids = screen
      .getAllByRole("button")
      .map((node) => node.props.testID as unknown)
      .filter(
        (testID): testID is string =>
          typeof testID === "string" && /^settings-(hub-open|open)-/.test(testID),
      );

    expect(ids).toEqual([
      "settings-hub-open-cycle",
      "settings-hub-open-symptoms",
      "settings-hub-open-tracking",
      "settings-hub-open-pregnancy",
      "settings-hub-open-reminders",
      "settings-hub-open-interface",
      "settings-open-backup-sync-button",
      "settings-hub-open-data",
      "settings-hub-open-import",
      "settings-open-privacy-notice-button",
      "settings-hub-open-about",
      "settings-hub-open-danger",
    ]);
    expect(screen.getByTestId("settings-theme-toggle")).toBeTruthy();
  });

  it("keeps the wide hub index in the index column instead of the full width", async () => {
    const widthSpy = mockWindowWidth(1200);
    try {
      const storage = createSettingsStorageMock();

      await render(<SettingsScreen now={new Date(2026, 2, 17)} section="hub" storage={storage} />);

      await screen.findByTestId("settings-hub-index");
      const column = screen.getByTestId("settings-wide-index-column");
      expect(StyleSheet.flatten(column.props.style).width).toBe(340);
      expect(within(column).getByTestId("settings-hub-index")).toBeTruthy();
      expect(screen.getByTestId("settings-theme-toggle")).toBeTruthy();
    } finally {
      widthSpy.mockRestore();
    }
  });

  it("keeps the index beside the open section on a wide window", async () => {
    const widthSpy = mockWindowWidth(1200);
    try {
      const storage = createSettingsStorageMock();

      await render(
        <SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />,
      );

      await screen.findByTestId("settings-interface-section");
      expect(screen.getByTestId("settings-hub-index")).toBeTruthy();
      expect(
        screen.getByTestId("settings-hub-open-interface").props.accessibilityState,
      ).toEqual({ selected: true });
      expect(
        screen.getByTestId("settings-hub-open-cycle").props.accessibilityState,
      ).toEqual({ selected: false });
      expect(screen.getByTestId("settings-section-back-button")).toBeTruthy();
      // The quick theme switch would bypass the section's unsaved draft.
      expect(screen.queryByTestId("settings-theme-toggle")).toBeNull();
    } finally {
      widthSpy.mockRestore();
    }
  });

  it("returns to the settings hub from the section back action", async () => {
    const storage = createSettingsStorageMock();
    mockCanGoBack.mockReturnValue(true);

    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />,
    );

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-section-back-button"));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("falls back to the hub route when a deep-linked section has no history to pop", async () => {
    const storage = createSettingsStorageMock();
    mockCanGoBack.mockReturnValue(false);

    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />,
    );

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-section-back-button"));

    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/settings");
  });

  it("prepares a JSON export through the settings flow and hands it to the delivery client", async () => {
    const storage = createSettingsStorageMock();
    const exportDeliveryClient = {
      deliver: jest.fn().mockResolvedValue({ ok: true }),
    };

    await render(
      <SettingsScreen
        exportDeliveryClient={exportDeliveryClient}
        now={new Date(2026, 2, 17)}
        section="data"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-export-section");

    await fireEvent.press(screen.getByTestId("settings-export-json-button"));

    await waitFor(() =>
      expect(exportDeliveryClient.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          filename: "ovumcy-export-2026-03-17.json",
          mimeType: "application/json",
        }),
      ),
    );
  });

  it("reveals the cycle summaries export behind an opt-in that starts off", async () => {
    const storage = createSettingsStorageMock();
    const exportDeliveryClient = {
      deliver: jest.fn().mockResolvedValue({ ok: true }),
    };

    await render(
      <SettingsScreen
        exportDeliveryClient={exportDeliveryClient}
        now={new Date(2026, 2, 17)}
        section="data"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-export-section");
    const toggle = screen.getByTestId("settings-export-include-cycles-toggle");
    expect(toggle.props.accessibilityState).toEqual({ checked: false });
    expect(screen.queryByTestId("settings-export-cycles-button")).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-export-json-button"));
    await waitFor(() => expect(exportDeliveryClient.deliver).toHaveBeenCalledTimes(1));
    expect(JSON.parse(exportDeliveryClient.deliver.mock.calls[0][0].content)).not.toHaveProperty(
      "cycles",
    );

    await fireEvent.press(toggle);
    await fireEvent.press(screen.getByTestId("settings-export-json-button"));
    await waitFor(() => expect(exportDeliveryClient.deliver).toHaveBeenCalledTimes(2));
    expect(JSON.parse(exportDeliveryClient.deliver.mock.calls[1][0].content).cycles).toEqual(
      expect.any(Array),
    );

    await fireEvent.press(screen.getByTestId("settings-export-cycles-button"));
    await waitFor(() =>
      expect(exportDeliveryClient.deliver).toHaveBeenLastCalledWith(
        expect.objectContaining({
          filename: "ovumcy-export-cycles-2026-03-17.csv",
          mimeType: "text/csv",
        }),
      ),
    );
    expect(await screen.findByText("Cycle summaries CSV is ready.")).toBeTruthy();
  });

  it("prepares a PDF export through the settings flow and hands it to the delivery client", async () => {
    const storage = createSettingsStorageMock();
    const syncSecretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    const buildPDFContent = jest
      .fn()
      .mockResolvedValue(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    const exportDeliveryClient = {
      deliver: jest.fn().mockResolvedValue({ ok: true }),
    };
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-21T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "billing_subscription",
              updated_at: "2026-03-20T08:05:00.000Z",
              effective_at: "2026-03-20T08:05:00.000Z",
              explanation: "plan active",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      // Settings probes the session again to bind the entitlement-token gate;
      // a non-session payload keeps the gate inert so doctorPDF is read from
      // the billing snapshot boolean (still unlocked here).
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            premium_features: {
              doctor_pdf: true,
              advanced_insights: true,
              reminders: false,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ) as typeof fetch;

    await render(
      <SettingsScreen
        exportDeliveryClient={exportDeliveryClient}
        exportServiceDependencies={{ buildPDFContent }}
        now={new Date(2026, 2, 17)}
        section="data"
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-export-section");
    expect(screen.queryByTestId("settings-export-pdf-lock")).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-export-pdf-button"));

    await waitFor(() =>
      expect(exportDeliveryClient.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          filename: "ovumcy-export-2026-03-17.pdf",
          mimeType: "application/pdf",
        }),
      ),
    );
    expect(buildPDFContent).toHaveBeenCalledTimes(1);
  });

  it("schedules local device reminders for a free user with the reminders entitlement locked", async () => {
    const storage = createSettingsStorageMock();
    const reminderScheduler: LocalReminderScheduler = {
      sync: jest.fn().mockResolvedValue("scheduled"),
    };

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        reminderScheduler={reminderScheduler}
        section="reminders"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-reminders-section");
    // Reminders are Free-tier outright: no managed session, and no premium
    // affordance of any kind in this section...
    expect(screen.queryByTestId("settings-reminders-lock")).toBeNull();

    // ...while the local device controls work as they always did: enabling a
    // reminder and saving must reach the platform scheduler with real plans.
    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-daily-log"));
    await fireEvent(
      screen.getByTestId("settings-reminder-lead-days-slider"),
      "valueChange",
      5,
    );
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          dailyLogReminderEnabled: true,
          reminderLeadDays: 5,
        }),
      ),
    );
    await waitFor(() =>
      expect(reminderScheduler.sync).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            kind: "daily_log",
          }),
        ]),
      ),
    );
    expect(screen.getByTestId("settings-reminders-status-banner")).toBeTruthy();
  });

  it("saves managed reminder settings and syncs the local device schedule", async () => {
    const storage = createSettingsStorageMock();
    const reminderScheduler: LocalReminderScheduler = {
      sync: jest.fn().mockResolvedValue("scheduled"),
    };
    const syncSecretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-21T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "billing_subscription",
              updated_at: "2026-03-20T08:05:00.000Z",
              effective_at: "2026-03-20T08:05:00.000Z",
              explanation: "plan active",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      // Settings probes the session again to bind the entitlement-token gate;
      // a non-session payload keeps the gate inert so snapshot features stand.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            premium_features: {
              doctor_pdf: false,
              advanced_insights: false,
              reminders: true,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            premium_features: {
              doctor_pdf: false,
              advanced_insights: false,
              reminders: true,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ) as typeof fetch;

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        reminderScheduler={reminderScheduler}
        section="reminders"
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-reminders-section");
    // Reminders are delivered on this device only and are not sold, so a
    // managed session unlocks no second delivery channel — there is no
    // email-delivery control to render in this flag combination either.
    expect(
      screen.queryByTestId("settings-toggle-reminder-email-delivery"),
    ).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-daily-log"));
    await fireEvent.changeText(screen.getByTestId("settings-reminder-time-input"), "2130");
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          dailyLogReminderEnabled: true,
          reminderTime: "21:30",
        }),
      ),
    );
    await waitFor(() =>
      expect(reminderScheduler.sync).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            kind: "daily_log",
            trigger: {
              type: "daily",
              hour: 21,
              minute: 30,
            },
          }),
        ]),
      ),
    );
    expect(screen.getByTestId("settings-reminders-status-banner")).toBeTruthy();
  });

  it("adds a cycle-day reminder whose hour field can be cleared and retyped, then saves it", async () => {
    const storage = createSettingsStorageMock();
    const reminderScheduler: LocalReminderScheduler = {
      sync: jest.fn().mockResolvedValue("scheduled"),
    };

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        reminderScheduler={reminderScheduler}
        section="reminders"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-cycle-day-reminders-empty");
    await fireEvent.press(screen.getByTestId("settings-cycle-day-reminders-add"));

    const dayInput = screen.getByTestId("settings-cycle-day-rule-0-day");
    await fireEvent(dayInput, "focus");
    await fireEvent.changeText(dayInput, "");
    await fireEvent.changeText(dayInput, "14");
    await fireEvent(dayInput, "blur");

    const hourInput = screen.getByTestId("settings-cycle-day-rule-0-hour");
    await fireEvent(hourInput, "focus");
    await fireEvent.changeText(hourInput, "");
    expect(hourInput.props.value).toBe("");
    await fireEvent.changeText(hourInput, "18");
    await fireEvent(hourInput, "blur");
    expect(screen.getByTestId("settings-cycle-day-rule-0-hour").props.value).toBe("18");

    await fireEvent(hourInput, "focus");
    await fireEvent.changeText(hourInput, "2");
    await fireEvent.changeText(hourInput, "24");
    // Nothing the draft does not hold stays in the field, saved without a blur too.
    expect(hourInput.props.value).toBe("2");
    await fireEvent.changeText(hourInput, "18");
    await fireEvent(hourInput, "blur");
    expect(screen.getByTestId("settings-cycle-day-rule-0-hour").props.value).toBe("18");

    expect(screen.queryByTestId("settings-cycle-day-rule-0-show-label")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("settings-cycle-day-rule-0-label"), " pill ");
    await fireEvent.press(screen.getByTestId("settings-cycle-day-rule-0-show-label"));

    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          cycleDayReminders: [
            expect.objectContaining({
              cycleDay: 14,
              remindAtHour: 18,
              label: "pill",
              showLabel: true,
            }),
          ],
        }),
      ),
    );
  });

  it("hides the add button at the rule limit and brings it back when a rule is deleted", async () => {
    const storage = createSettingsStorageMock();

    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="reminders" storage={storage} />,
    );

    await screen.findByTestId("settings-cycle-day-reminders-empty");
    for (let count = 0; count < 10; count += 1) {
      await fireEvent.press(screen.getByTestId("settings-cycle-day-reminders-add"));
    }

    expect(screen.getByTestId("settings-cycle-day-reminders-limit")).toBeTruthy();
    expect(screen.queryByTestId("settings-cycle-day-reminders-add")).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-cycle-day-rule-9-delete"));

    expect(screen.queryByTestId("settings-cycle-day-rule-9-delete")).toBeNull();
    expect(screen.queryByTestId("settings-cycle-day-reminders-limit")).toBeNull();
    expect(screen.getByTestId("settings-cycle-day-reminders-add")).toBeTruthy();
  });

  it("updates the native export range through the date picker instead of free-text input", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="data" storage={storage} />);

    await screen.findByTestId("settings-export-section");

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-export-from-button"));
    });

    await act(async () => {
      await fireEvent(
        screen.getByTestId("settings-export-date-picker"),
        "onChange",
        { type: "set" },
        new Date(2026, 2, 12),
      );
      await Promise.resolve();
    });

    expect(screen.getByTestId("settings-export-from-value").props.children).toBe(
      "2026-03-12",
    );
    expect(screen.getByTestId("settings-export-to-value").props.children).toBe(
      "2026-03-17",
    );
  });

  it("opens a web date input for the last period start and saves the typed date", async () => {
    const storage = createSettingsStorageMock();
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "web",
    });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-cycle-date-field-button"));

    const dateInput = await screen.findByTestId("settings-cycle-date-input");
    await fireEvent.changeText(dateInput, "20260312");

    await waitFor(() =>
      expect(screen.getByTestId("settings-cycle-date-input").props.value).toBe(
        "2026-03-12",
      ),
    );

    await fireEvent.press(screen.getByTestId("settings-cycle-date-confirm-button"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          lastPeriodStart: "2026-03-12",
        }),
      ),
    );
  });

  it("saves cycle changes before leaving settings when the general guard accepts saving", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("accept");

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      35,
    );

    expect(preventRemoveCallback).toEqual(expect.any(Function));

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "NAVIGATE" } } });
    });

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          cycleLength: 35,
        }),
      ),
    );
    await waitFor(() =>
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: "NAVIGATE" }),
      ),
    );
  });

  it("saves interface changes before leaving settings when the guard accepts saving", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("accept");

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    await fireEvent.press(screen.getByTestId("settings-interface-theme-dark"));

    expect(preventRemoveCallback).toEqual(expect.any(Function));

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "NAVIGATE" } } });
    });

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          themeOverride: "dark",
        }),
      ),
    );
    await waitFor(() =>
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: "NAVIGATE" }),
      ),
    );
  });

  it("persists the system theme option when selected from settings", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("accept");

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    await fireEvent.press(screen.getByTestId("settings-interface-theme-system"));

    expect(
      screen.getByTestId("settings-interface-theme-system").props
        .accessibilityState,
    ).toEqual(expect.objectContaining({ checked: true }));

    expect(preventRemoveCallback).toEqual(expect.any(Function));

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "NAVIGATE" } } });
    });

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          themeOverride: "system",
        }),
      ),
    );
  });

  it("saves pending settings before switching tabs", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("accept");

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      35,
    );

    expect(tabPressCallback).toEqual(expect.any(Function));

    await act(async () => {
      tabPressCallback?.({
        preventDefault: jest.fn(),
        target: "calendar-key",
      });
    });

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          cycleLength: 35,
        }),
      ),
    );
    await waitFor(() =>
      expect(mockParentNavigate).toHaveBeenCalledWith("calendar", undefined),
    );
  });

  it("discards interface preview changes when leaving settings without saving", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("reject");

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    await fireEvent.press(screen.getByTestId("settings-interface-theme-dark"));

    expect(preventRemoveCallback).toEqual(expect.any(Function));

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "NAVIGATE" } } });
    });

    await waitFor(() =>
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: "NAVIGATE" }),
      ),
    );
    expect(storage.writeProfileRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({
        themeOverride: "dark",
      }),
    );
    expect(
      screen.getByTestId("settings-interface-theme-light").props.accessibilityState,
    ).toEqual(expect.objectContaining({ checked: true }));
  });

  it("stays in settings and keeps changes when the leave guard is dismissed", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("dismiss");

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    await fireEvent.press(screen.getByTestId("settings-interface-theme-dark"));

    expect(preventRemoveCallback).toEqual(expect.any(Function));

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "NAVIGATE" } } });
    });

    await waitFor(() => expect(mockOpenLeaveConfirmation).toHaveBeenCalled());
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("settings-interface-theme-dark").props.accessibilityState,
    ).toEqual(expect.objectContaining({ checked: true }));
  });

  it("confirms unsaved changes when the Android hardware back pops a section (route removal)", async () => {
    // With the route-level split, dirty state only exists on pushed section
    // screens, so the Android hardware back is a stack pop intercepted by
    // usePreventRemove — the same guard as any other route removal.
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("reject");

    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />,
    );

    await screen.findByTestId("settings-cycle-section");

    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      35,
    );

    expect(preventRemoveCallback).toEqual(expect.any(Function));

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
    });

    await waitFor(() =>
      expect(mockOpenLeaveConfirmation).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        expect.any(String),
        expect.any(String),
      ),
    );
    await waitFor(() =>
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: "GO_BACK" }),
      ),
    );
    expect(storage.writeProfileRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({
        cycleLength: 35,
      }),
    );
  });

  it("requires typed confirmation before clearing all local data", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="danger" storage={storage} />);

    await screen.findByTestId("settings-danger-zone-section");

    await fireEvent.press(screen.getByTestId("settings-clear-data-button"));

    expect(screen.getByTestId("settings-danger-zone-section")).toBeTruthy();
    const confirmationInput = screen.getByTestId(
      "settings-clear-data-confirmation-input",
    );
    expect(confirmationInput).toBeTruthy();
    // The confirmation field is announced via the visible label (screen readers
    // do not auto-associate a sibling <Text> with a TextInput).
    expect(confirmationInput.props.accessibilityLabel).toBeTruthy();
    expect(
      screen.getByText(confirmationInput.props.accessibilityLabel),
    ).toBeTruthy();
    expect(storage.clearAllLocalData).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("clears local data, wipes sync secrets, and returns to onboarding after confirmation", async () => {
    const storage = createSettingsStorageMock();
    const syncSecretStore = createSyncSecretStoreMock();

    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Phone",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="danger"
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-danger-zone-section");

    await fireEvent.changeText(
      screen.getByTestId("settings-clear-data-confirmation-input"),
      "CLEAR",
    );
    await fireEvent.press(screen.getByTestId("settings-clear-data-button"));

    await waitFor(() => expect(storage.clearAllLocalData).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith(
        expect.stringMatching(/^\/onboarding\?reset=\d+$/),
      ),
    );
    await expect(syncSecretStore.readSyncSecrets()).resolves.toBeNull();
  });

  it.each([
    [
      "unavailable",
      "Set up a device passcode or biometrics before clearing local data.",
    ],
    [
      "failed",
      "Unable to confirm device security right now. Please try again.",
    ],
  ] as const)(
    "blocks clearing local data when device security reports %s",
    async (reason, expectedMessage) => {
      const storage = createSettingsStorageMock();
      mockRequestSensitiveActionChallenge.mockResolvedValue({
        ok: false,
        reason,
      });

      await render(<SettingsScreen now={new Date(2026, 2, 17)} section="danger" storage={storage} />);

      await screen.findByTestId("settings-danger-zone-section");

      await fireEvent.changeText(
        screen.getByTestId("settings-clear-data-confirmation-input"),
        "CLEAR",
      );
      await fireEvent.press(screen.getByTestId("settings-clear-data-button"));

      await screen.findByTestId("settings-danger-error-banner");
      expect(screen.getByText(expectedMessage)).toBeTruthy();
      expect(storage.clearAllLocalData).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    },
  );

  it("silently aborts (no error banner) when the device-auth prompt is simply cancelled", async () => {
    const storage = createSettingsStorageMock();
    mockRequestSensitiveActionChallenge.mockResolvedValue({
      ok: false,
      reason: "cancelled",
    });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="danger" storage={storage} />);

    await screen.findByTestId("settings-danger-zone-section");

    await fireEvent.changeText(
      screen.getByTestId("settings-clear-data-confirmation-input"),
      "CLEAR",
    );
    await fireEvent.press(screen.getByTestId("settings-clear-data-button"));

    await waitFor(() =>
      expect(mockRequestSensitiveActionChallenge).toHaveBeenCalledTimes(1),
    );
    // A user-dismissed prompt is not an error worth alarming over — unlike
    // "unavailable"/"failed", it maps to no banner at all.
    expect(screen.queryByTestId("settings-danger-error-banner")).toBeNull();
    expect(storage.clearAllLocalData).not.toHaveBeenCalled();
  });

  it("reports a failure and stops when the storage wipe itself throws", async () => {
    const storage = createSettingsStorageMock({
      clearAllLocalData: jest.fn().mockRejectedValue(new Error("disk error")),
    });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="danger" storage={storage} />);

    await screen.findByTestId("settings-danger-zone-section");

    await fireEvent.changeText(
      screen.getByTestId("settings-clear-data-confirmation-input"),
      "CLEAR",
    );
    await fireEvent.press(screen.getByTestId("settings-clear-data-button"));

    await screen.findByTestId("settings-danger-error-banner");
    expect(
      screen.getByText("Unable to clear local data right now. Please try again."),
    ).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  function importEnvelopeJSON(overrides: Record<string, unknown> = {}) {
    return JSON.stringify({
      app: "ovumcy",
      formatVersion: 1,
      exportedAt: "2026-03-01T10:00:00.000Z",
      preset: "all",
      range: { fromDate: null, toDate: null },
      summary: {
        totalEntries: 2,
        hasData: true,
        dateFrom: "2026-03-01",
        dateTo: "2026-03-02",
      },
      profile: { lastPeriodStart: "2026-01-05", cycleLength: 30 },
      symptoms: [],
      dayLogs: [
        { date: "2026-03-01", isPeriod: true, flow: "medium" },
        { date: "2026-03-02", mood: 4 },
      ],
      ...overrides,
    });
  }

  function createImportPickerMock(content: string) {
    return {
      pick: jest.fn().mockResolvedValue({ status: "picked", content }),
    };
  }

  it("runs the two-phase import: preview shows counts and nothing is written until confirm", async () => {
    const storage = createSettingsStorageMock({
      readStoredDayLogRecord: jest.fn().mockImplementation(async (date: string) =>
        date === "2026-03-01"
          ? { ...createEmptyDayLogRecord(date), notes: "existing entry" }
          : null,
      ),
    });
    const importFilePickerClient = createImportPickerMock(importEnvelopeJSON());

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await screen.findByTestId("settings-import-preview");
    // One recorded day, and the period start only the file's settings hold.
    expect(screen.getByText("Days to restore: 2")).toBeTruthy();
    expect(
      screen.getByText("Days already on this device (kept unchanged): 1"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "This backup has settings that will not be applied, because this device was already set up.",
      ),
    ).toBeTruthy();
    // A v1 file must preview exactly as it did before the v2 pregnancy-mode
    // collections existed: none of the new rows appear.
    expect(screen.queryByText(/New pregnancy records/)).toBeNull();
    expect(screen.queryByText(/New kick-count sessions/)).toBeNull();
    expect(screen.queryByText(/New contraction sessions/)).toBeNull();
    // Two-phase contract: the preview is a dry run.
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("settings-import-confirm-button"));

    await screen.findByTestId("settings-import-status-banner");
    expect(
      screen.getByText("Restored 2 days (1 already present, 0 ignored)."),
    ).toBeTruthy();
    expect(storage.writeDayLogRecord).toHaveBeenCalledTimes(2);
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-01-05", cycleStart: true, isPeriod: true }),
    );
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-03-02", mood: 4 }),
    );
    // Configured device: the backup profile must never replace user settings.
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(screen.queryByTestId("settings-import-preview")).toBeNull();
  });

  // The banner takes only a success ("Done") away by itself.
  it.each([
    ["everything", { date: "2026-03-02", mood: 4 }, "Restored 2 days (0 already present, 0 ignored).", "Done"],
    ["a part", { date: "not a date", mood: 4 }, "Restored 1 day (0 already present, 1 ignored).", "Info"],
  ])("shows a restore of %s with its own badge", async (_name, day, message, badge) => {
    const importFilePickerClient = createImportPickerMock(
      importEnvelopeJSON({
        profile: undefined,
        dayLogs: [{ date: "2026-03-01", isPeriod: true, flow: "medium" }, day],
      }),
    );
    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={createSettingsStorageMock()}
      />,
    );
    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));
    await fireEvent.press(await screen.findByTestId("settings-import-confirm-button"));

    const banner = within(await screen.findByTestId("settings-import-status-banner"));
    expect(banner.getByText(message)).toBeTruthy();
    expect(banner.getByText(badge)).toBeTruthy();
  });

  it("previews and restores the pregnancy-mode collections from a v2 import file", async () => {
    const storage = createSettingsStorageMock();
    const importFilePickerClient = createImportPickerMock(
      importEnvelopeJSON({
        formatVersion: 2,
        pregnancies: [
          {
            id: "p1",
            status: "ended",
            edd: "2025-10-01",
            eddBasis: "lmp",
            lmpDate: null,
            schedulePreset: "who2016",
            startedAt: "2025-01-01",
            endedAt: "2025-06-01",
            endReason: "birth",
            modeOfDelivery: null,
          },
        ],
        kickSessions: [
          { id: "k1", date: "2026-02-10", durationMinutes: 15, kickCount: 10 },
        ],
        contractionSessions: [
          {
            id: "c1",
            date: "2026-02-11",
            startedAt: "2026-02-11T10:00:00.000Z",
            contractions: [{ startedAt: "2026-02-11T10:00:00.000Z", durationSeconds: 60 }],
          },
        ],
      }),
    );

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await screen.findByTestId("settings-import-preview");
    expect(screen.getByText("New pregnancy records: 1")).toBeTruthy();
    expect(screen.getByText("New kick-count sessions: 1")).toBeTruthy();
    expect(screen.getByText("New contraction sessions: 1")).toBeTruthy();
    // Dry run: nothing written during the preview phase.
    expect(storage.writePregnancyRecord).not.toHaveBeenCalled();
    expect(storage.writeKickSession).not.toHaveBeenCalled();
    expect(storage.writeContractionSession).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("settings-import-confirm-button"));

    await screen.findByTestId("settings-import-status-banner");
    expect(storage.writePregnancyRecord).toHaveBeenCalledTimes(1);
    // File ids are never reused as storage keys: each row gets a fresh id.
    expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.not.stringMatching(/^p1$/),
        startedAt: "2025-01-01",
        status: "ended",
      }),
    );
    expect(storage.writeKickSession).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.not.stringMatching(/^k1$/),
        kickCount: 10,
      }),
    );
    expect(storage.writeContractionSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: expect.not.stringMatching(/^c1$/) }),
    );
    expect(screen.queryByTestId("settings-import-preview")).toBeNull();
  });

  it("cancels a previewed import without writing anything", async () => {
    const storage = createSettingsStorageMock();
    const importFilePickerClient = createImportPickerMock(importEnvelopeJSON());

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));
    await screen.findByTestId("settings-import-preview");

    await fireEvent.press(screen.getByTestId("settings-import-cancel-button"));

    await waitFor(() =>
      expect(screen.queryByTestId("settings-import-preview")).toBeNull(),
    );
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(storage.writeSymptomRecord).not.toHaveBeenCalled();
  });

  it("maps a malformed file to its localized message", async () => {
    const storage = createSettingsStorageMock();
    const importFilePickerClient = createImportPickerMock("{not json");

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await screen.findByTestId("settings-import-error-banner");
    expect(
      screen.getByText(
        "This file can't be read as a backup. Choose an unmodified JSON export created by Ovumcy.",
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId("settings-import-preview")).toBeNull();
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
  });

  it("maps a foreign export file to the unrecognized-format message", async () => {
    const storage = createSettingsStorageMock();
    const importFilePickerClient = createImportPickerMock(
      JSON.stringify({ app: "other", formatVersion: 1 }),
    );

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await screen.findByTestId("settings-import-error-banner");
    expect(
      screen.getByText("This file isn't a valid Ovumcy export."),
    ).toBeTruthy();
  });

  it("maps an oversized pick to the too-large message", async () => {
    const storage = createSettingsStorageMock();
    const importFilePickerClient = {
      pick: jest
        .fn()
        .mockResolvedValue({ status: "failed", errorCode: "too_large" }),
    };

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await screen.findByTestId("settings-import-error-banner");
    expect(
      screen.getByText("That file is too large to import."),
    ).toBeTruthy();
  });

  it("stays quiet when the picker is dismissed", async () => {
    const storage = createSettingsStorageMock();
    const importFilePickerClient = {
      pick: jest.fn().mockResolvedValue({ status: "cancelled" }),
    };

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await waitFor(() =>
      expect(importFilePickerClient.pick).toHaveBeenCalledTimes(1),
    );
    expect(screen.queryByTestId("settings-import-error-banner")).toBeNull();
    expect(screen.queryByTestId("settings-import-status-banner")).toBeNull();
    expect(screen.queryByTestId("settings-import-preview")).toBeNull();
  });

  it("restores the backup profile on a pristine device and reports it", async () => {
    const storage = createSettingsStorageMock({
      readProfileRecord: jest
        .fn()
        .mockResolvedValue(createDefaultProfileRecord()),
      // Pristine means no stored day log as well as a default profile.
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: 0,
        hasData: false,
        dateFrom: null,
        dateTo: null,
      }),
    });
    const importFilePickerClient = createImportPickerMock(
      importEnvelopeJSON({
        profile: {
          ...createDefaultProfileRecord(),
          lastPeriodStart: "2026-01-05",
          cycleLength: 31,
        },
      }),
    );

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await screen.findByTestId("settings-import-preview");
    expect(
      screen.getByText(
        "Cycle settings from the backup will be applied — this device still has the default settings.",
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("settings-import-confirm-button"));

    await screen.findByTestId("settings-import-status-banner");
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        lastPeriodStart: "2026-01-05",
        cycleLength: 31,
      }),
    );
    expect(
      screen.getByText(
        "Restored 2 days (0 already present, 0 ignored). Cycle settings were restored from the backup.",
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId("settings-import-reminders-opt-in")).toBeNull();
  });

  it("restores a backup's reminders only after the preview opt-in is switched on", async () => {
    const storage = createSettingsStorageMock({
      readProfileRecord: jest
        .fn()
        .mockResolvedValue(createDefaultProfileRecord()),
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: 0,
        hasData: false,
        dateFrom: null,
        dateTo: null,
      }),
    });
    const importFilePickerClient = createImportPickerMock(
      importEnvelopeJSON({
        profile: {
          ...createDefaultProfileRecord(),
          dailyLogReminderEnabled: true,
        },
      }),
    );

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    const optIn = await screen.findByTestId("settings-import-reminders-opt-in");
    expect(optIn.props.accessibilityState).toEqual({ checked: false });
    expect(screen.getByText("Your current settings stay unchanged.")).toBeTruthy();

    await fireEvent.press(optIn);

    expect(
      screen.getByTestId("settings-import-reminders-opt-in").props.accessibilityState,
    ).toEqual({ checked: true });
    expect(
      screen.getByText(
        "Cycle settings from the backup will be applied — this device still has the default settings.",
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("settings-import-confirm-button"));

    await screen.findByTestId("settings-import-status-banner");
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({ dailyLogReminderEnabled: true }),
    );
  });

  it("takes a backup's settings on a device that was set up only after the preview opt-in is switched on", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-10",
    });

    await render(
      <SettingsScreen
        importFilePickerClient={createImportPickerMock(
          importEnvelopeJSON({
            dayLogs: [],
            profile: {
              ...createDefaultProfileRecord(),
              cycleLength: 31,
              crisisContactName: "Mum",
              crisisContactPhone: "07700 900000",
            },
          }),
        )}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    const optIn = await screen.findByTestId("settings-import-settings-opt-in");
    expect(optIn.props.accessibilityState).toEqual({ checked: false });
    expect(
      screen.getByText(
        "This backup has settings that will not be applied, because this device was already set up.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Support contact that will be added/)).toBeNull();

    await fireEvent.press(optIn);
    expect(
      screen.getByText("Support contact that will be added: Mum, 07700 900000"),
    ).toBeTruthy();
    expect((await storage.readProfileRecord()).cycleLength).toBe(28);

    await fireEvent.press(screen.getByTestId("settings-import-confirm-button"));
    await screen.findByTestId("settings-import-status-banner");
    expect(await storage.readProfileRecord()).toMatchObject({
      lastPeriodStart: "2026-03-10",
      cycleLength: 31,
      crisisContactName: "Mum",
    });
  });

  it("takes only the reminders on a device that was set up, without a word about its settings", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({ ...createDefaultProfileRecord(), cycleLength: 31 });

    await render(
      <SettingsScreen
        importFilePickerClient={createImportPickerMock(
          importEnvelopeJSON({
            dayLogs: [],
            profile: { ...createDefaultProfileRecord(), dailyLogReminderEnabled: true },
          }),
        )}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));
    const optIn = await screen.findByTestId("settings-import-reminders-opt-in");
    expect(screen.queryByTestId("settings-import-settings-opt-in")).toBeNull();
    expect(screen.getByText("Your current settings stay unchanged.")).toBeTruthy();

    await fireEvent.press(optIn);
    expect(screen.queryByText("Your current settings stay unchanged.")).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-import-confirm-button"));
    await screen.findByTestId("settings-import-status-banner");
    expect(await storage.readProfileRecord()).toMatchObject({
      cycleLength: 31,
      dailyLogReminderEnabled: true,
    });
  });

  it("maps a picker rejection to the generic restore-failed message", async () => {
    const storage = createSettingsStorageMock();
    const importFilePickerClient = {
      pick: jest.fn().mockRejectedValue(new Error("boom")),
    };

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await screen.findByTestId("settings-import-error-banner");
    expect(screen.getByText("Restore failed. Please try again.")).toBeTruthy();
    expect(screen.queryByTestId("settings-import-preview")).toBeNull();
  });

  it("announces the whole import preview as one summary, including the nothing-new line", async () => {
    // Every day and setting in the backup is already on this device, so the preview adds
    // its "nothing new" line. The summary of what confirm is about to apply is
    // announced as one element, so it is heard whole before the write.
    const storage = createSettingsStorageMock({
      readStoredDayLogRecord: jest.fn().mockImplementation(async (date: string) => ({
        ...createEmptyDayLogRecord(date),
        notes: "existing entry",
      })),
    });
    const importFilePickerClient = createImportPickerMock(
      importEnvelopeJSON({ profile: { lastPeriodStart: null, cycleLength: 28 } }),
    );

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));

    await screen.findByTestId("settings-import-preview");
    expect(
      screen.getByText("Everything in this backup is already on this device."),
    ).toBeTruthy();
    // One element, one summary, in the order the card renders — and no doubled
    // full stop where a line already ends in one. The backup timestamp is read
    // back from the line the user sees rather than pinned as a literal: it is
    // formatted in the runner's own timezone, and the contract being asserted
    // is that the announcement says exactly what is on screen.
    const backupCreatedLine = String(
      screen.getByText(/^Backup created: /).props.children,
    );

    expect(
      screen.getByTestId("settings-import-preview-summary").props
        .accessibilityLabel,
    ).toBe(
      `Ready to restore. ${backupCreatedLine}. ` +
        "Backup range: 2026-03-01 to 2026-03-02. Entries in backup: 2. " +
        "Days to restore: 0. " +
        "Days already on this device (kept unchanged): 2. " +
        "Your current settings stay unchanged. " +
        "Everything in this backup is already on this device.",
    );
  });

  it("keeps the preview visible and reports restore-failed when applying a confirmed import throws", async () => {
    const storage = createSettingsStorageMock();
    const importFilePickerClient = createImportPickerMock(importEnvelopeJSON());
    const importBackupEnvelopeSpy = jest
      .spyOn(importService, "importBackupEnvelope")
      .mockRejectedValue(new Error("boom"));

    await render(
      <SettingsScreen
        importFilePickerClient={importFilePickerClient}
        now={new Date(2026, 2, 17)}
        section="import"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-import-section");
    await fireEvent.press(screen.getByTestId("settings-import-pick-button"));
    await screen.findByTestId("settings-import-preview");

    await fireEvent.press(screen.getByTestId("settings-import-confirm-button"));

    await screen.findByTestId("settings-import-error-banner");
    expect(screen.getByText(/^The restore stopped before it was finished\./)).toBeTruthy();
    // Unlike a successful confirm, a thrown exception leaves the preview in
    // place (only the success path clears it) so the user can retry.
    expect(screen.getByTestId("settings-import-preview")).toBeTruthy();
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();

    importBackupEnvelopeSpy.mockRestore();
  });

  it("saves the selected age-group and usage-goal choices", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-age-group-under_40"));
    await fireEvent.press(screen.getByTestId("settings-usage-goal-avoid_pregnancy"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          ageGroup: "under_40",
          usageGoal: "avoid_pregnancy",
        }),
      ),
    );
  });

  it("saves the auto-period-fill toggle and the period-length slider", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-toggle-auto-period-fill"));
    await fireEvent(
      screen.getByTestId("settings-period-length-slider"),
      "valueChange",
      7,
    );
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ autoPeriodFill: false, periodLength: 7 }),
      ),
    );
  });

  it("clears the last period start date", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-cycle-clear-date-button"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ lastPeriodStart: null }),
      ),
    );
  });

  it("announces the native cycle date controls as buttons for screen readers", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    // Native variant (Platform.OS defaults to android in this suite): the date
    // field opener and the clear control must both expose a button role, and
    // clear must not sit inside the opener (a nested pressable is not
    // separately focusable).
    const opener = screen.getByTestId("settings-cycle-date-field-button");
    const clear = screen.getByTestId("settings-cycle-clear-date-button");
    expect(opener.props.accessibilityRole).toBe("button");
    expect(clear.props.accessibilityRole).toBe("button");
    expect(within(opener).queryByTestId("settings-cycle-clear-date-button")).toBeNull();
    expect(opener.props.accessibilityLabel).toMatch(/^Last period start date: /);
    expect(opener.props.accessibilityLabel).not.toMatch(/Not set$/);

    await fireEvent.press(clear);
    expect(
      screen.getByTestId("settings-cycle-date-field-button").props.accessibilityLabel,
    ).toMatch(/Not set$/);
  });

  it("announces the web fallback cycle date controls as buttons for screen readers", async () => {
    const storage = createSettingsStorageMock();
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    // Web fallback variant renders focusable Pressables in place of a native
    // date picker; both the change-date and clear-date controls must expose a
    // button role so screen readers announce them as buttons.
    expect(
      screen.getByTestId("settings-cycle-date-field-button").props.accessibilityRole,
    ).toBe("button");
    expect(
      screen.getByTestId("settings-cycle-clear-date-button").props.accessibilityRole,
    ).toBe("button");
  });

  it("opens the native cycle date picker, ignores a dismiss, then confirms a new date", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-cycle-date-field-button"));
    await screen.findByTestId("mock-date-picker");

    await act(async () => {
      await fireEvent(
        screen.getByTestId("mock-date-picker"),
        "onChange",
        { type: "dismissed" },
        undefined,
      );
    });
    expect(screen.queryByTestId("mock-date-picker")).toBeNull();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("settings-cycle-date-field-button"));
    await act(async () => {
      await fireEvent(
        screen.getByTestId("mock-date-picker"),
        "onChange",
        { type: "set" },
        new Date(2026, 2, 12),
      );
    });
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ lastPeriodStart: "2026-03-12" }),
      ),
    );
  });

  it("cancels the web date input without changing the saved date", async () => {
    const storage = createSettingsStorageMock();
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-cycle-date-field-button"));
    const dateInput = await screen.findByTestId("settings-cycle-date-input");
    await fireEvent.changeText(dateInput, "20260312");
    await waitFor(() =>
      expect(screen.getByTestId("settings-cycle-date-input").props.value).toBe(
        "2026-03-12",
      ),
    );

    await fireEvent.press(screen.getByTestId("settings-cycle-date-cancel-button"));

    expect(screen.queryByTestId("settings-cycle-date-input")).toBeNull();

    // Reopening shows the still-persisted original date, proving the typed
    // draft was discarded rather than carried over.
    await fireEvent.press(screen.getByTestId("settings-cycle-date-field-button"));
    expect(screen.getByTestId("settings-cycle-date-input").props.value).toBe(
      "2026-03-10",
    );
  });

  it("saves the cycle length in January over a start from last year", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2027, 0, 5)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");
    await fireEvent(screen.getByTestId("settings-cycle-length-slider"), "valueChange", 35);
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ cycleLength: 35, lastPeriodStart: "2026-03-10" }),
      ),
    );
    expect(screen.queryByTestId("settings-cycle-error-banner")).toBeNull();
  });

  it("closes the date input on an untouched start older than the accepted window", async () => {
    const storage = createSettingsStorageMock();
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });

    await render(<SettingsScreen now={new Date(2027, 5, 1)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");
    await fireEvent.press(screen.getByTestId("settings-cycle-date-field-button"));
    expect((await screen.findByTestId("settings-cycle-date-input")).props.value).toBe(
      "2026-03-10",
    );
    await fireEvent.press(screen.getByTestId("settings-cycle-date-confirm-button"));

    expect(screen.queryByTestId("settings-cycle-date-input")).toBeNull();
    expect(screen.queryByTestId("settings-cycle-error-banner")).toBeNull();
  });

  it("shows an inline error for an out-of-bounds typed date instead of saving it", async () => {
    const storage = createSettingsStorageMock();
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent.press(screen.getByTestId("settings-cycle-date-field-button"));
    const dateInput = await screen.findByTestId("settings-cycle-date-input");
    await fireEvent.changeText(dateInput, "20260401");
    await waitFor(() =>
      expect(screen.getByTestId("settings-cycle-date-input").props.value).toBe(
        "2026-04-01",
      ),
    );

    await fireEvent.press(screen.getByTestId("settings-cycle-date-confirm-button"));

    await screen.findByTestId("settings-cycle-error-banner");
    expect(
      screen.getByText(
        "Enter a last period start date within the last year, not in the future.",
      ),
    ).toBeTruthy();
    // The picker stays open so the user can correct the typed value.
    expect(screen.getByTestId("settings-cycle-date-input")).toBeTruthy();
    expect(storage.writeProfileRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({ lastPeriodStart: "2026-04-01" }),
    );
  });

  it("refuses a typed date that is no date and keeps the stored start through the next save", async () => {
    const storage = createSettingsStorageMock();
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");
    await fireEvent.press(screen.getByTestId("settings-cycle-date-field-button"));

    for (const typed of ["2026-02-30", "2026-03", ""]) {
      await fireEvent.changeText(screen.getByTestId("settings-cycle-date-input"), typed);
      await fireEvent.press(screen.getByTestId("settings-cycle-date-confirm-button"));
      expect((await screen.findByTestId("settings-cycle-error-banner")).props.role).toBe("alert");
      expect(
        screen.getByText(
          "Enter a last period start date within the last year, not in the future.",
        ),
      ).toBeTruthy();
    }

    await fireEvent(screen.getByTestId("settings-cycle-length-slider"), "valueChange", 35);
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));
    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ cycleLength: 35, lastPeriodStart: "2026-03-10" }),
      ),
    );
  });

  it("speaks a hint that appears under the length sliders, once", async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    try {
      await render(
        <SettingsScreen
          now={new Date(2026, 2, 17)}
          section="cycle"
          storage={createSettingsStorageMock()}
        />,
      );
      await screen.findByTestId("settings-cycle-section");

      const slider = screen.getByTestId("settings-cycle-length-slider");
      announce.mockClear();
      await fireEvent(slider, "valueChange", 50);
      await fireEvent(slider, "valueChange", 51);

      expect(announce.mock.calls).toEqual([
        ["A cycle longer than 45 days is less common; please discuss with a doctor."],
      ]);
    } finally {
      announce.mockRestore();
    }
  });

  it("says what a cycle-day reminder field takes when it refuses a digit", async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    try {
      await render(
        <SettingsScreen
          now={new Date(2026, 2, 17)}
          section="reminders"
          storage={createSettingsStorageMock()}
        />,
      );
      await fireEvent.press(await screen.findByTestId("settings-cycle-day-reminders-add"));
      const hourInput = screen.getByTestId("settings-cycle-day-rule-0-hour");
      await fireEvent(hourInput, "focus");
      announce.mockClear();
      await fireEvent.changeText(hourInput, "2");
      expect(announce).not.toHaveBeenCalled();

      await fireEvent.changeText(hourInput, "25");

      expect(hourInput.props.value).toBe("2");
      expect(announce.mock.calls).toEqual([["Reminder 1: Hour (0–23): 2"]]);
    } finally {
      announce.mockRestore();
    }
  });

  it("blocks saving and shows the incompatibility banner for an impossible cycle/period combination", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    // A 15-day cycle cannot contain a 14-day period.
    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      15,
    );
    await fireEvent(
      screen.getByTestId("settings-period-length-slider"),
      "valueChange",
      14,
    );

    await screen.findByTestId("settings-cycle-error-banner");
    expect(
      screen.getByText(
        "Period duration is incompatible with cycle length. Menstruation cannot take up almost the whole cycle.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByTestId("settings-save-all-button").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("shows the long-cycle informational hint without blocking the save", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    // 50 days is over the 45-day "less common" guidance threshold but still
    // comfortably compatible with the default 5-day period.
    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      50,
    );

    expect(
      screen.getByText(
        "A cycle longer than 45 days is less common; please discuss with a doctor.",
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId("settings-cycle-error-banner")).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ cycleLength: 50 }),
      ),
    );
  });

  it("prepares a CSV export through the settings flow and hands it to the delivery client", async () => {
    const storage = createSettingsStorageMock();
    const exportDeliveryClient = {
      deliver: jest.fn().mockResolvedValue({ ok: true }),
    };

    await render(
      <SettingsScreen
        exportDeliveryClient={exportDeliveryClient}
        now={new Date(2026, 2, 17)}
        section="data"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-export-section");

    await fireEvent.press(screen.getByTestId("settings-export-csv-button"));

    await waitFor(() =>
      expect(exportDeliveryClient.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          filename: "ovumcy-export-2026-03-17.csv",
          mimeType: "text/csv",
        }),
      ),
    );
  });

  it("closes the native export date picker without changing the range when dismissed or given no value", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="data" storage={storage} />);

    await screen.findByTestId("settings-export-section");
    const originalFromValue = screen.getByTestId("settings-export-from-value")
      .props.children;

    await fireEvent.press(screen.getByTestId("settings-export-from-button"));
    await act(async () => {
      await fireEvent(
        screen.getByTestId("settings-export-date-picker"),
        "onChange",
        { type: "dismissed" },
        undefined,
      );
    });
    expect(screen.queryByTestId("settings-export-date-picker")).toBeNull();
    expect(
      screen.getByTestId("settings-export-from-value").props.children,
    ).toBe(originalFromValue);

    await fireEvent.press(screen.getByTestId("settings-export-from-button"));
    await act(async () => {
      await fireEvent(
        screen.getByTestId("settings-export-date-picker"),
        "onChange",
        { type: "set" },
        undefined,
      );
    });
    expect(screen.queryByTestId("settings-export-date-picker")).toBeNull();
    expect(
      screen.getByTestId("settings-export-from-value").props.children,
    ).toBe(originalFromValue);

    // The "to" button opens the same picker through its own independent
    // press handler (onExportToDatePress).
    const originalToValue = screen.getByTestId("settings-export-to-value")
      .props.children;
    await fireEvent.press(screen.getByTestId("settings-export-to-button"));
    await act(async () => {
      await fireEvent(
        screen.getByTestId("settings-export-date-picker"),
        "onChange",
        { type: "dismissed" },
        undefined,
      );
    });
    expect(screen.queryByTestId("settings-export-date-picker")).toBeNull();
    expect(
      screen.getByTestId("settings-export-to-value").props.children,
    ).toBe(originalToValue);
  });

  it("refreshes the export range when a preset is selected", async () => {
    // Recorded data spans over a year so the "30 days" preset resolves to a
    // narrower window than "All time" instead of collapsing back to it.
    const storage = createSettingsStorageMock({
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: 40,
        hasData: true,
        dateFrom: "2024-01-01",
        dateTo: "2026-03-15",
      }),
    });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="data" storage={storage} />);

    await screen.findByTestId("settings-export-section");
    expect(
      screen.getByTestId("settings-export-preset-all").props.accessibilityState,
    ).toEqual(expect.objectContaining({ checked: true }));

    await act(async () => {
      await fireEvent.press(screen.getByTestId("settings-export-preset-30"));
    });

    expect(
      screen.getByTestId("settings-export-preset-30").props.accessibilityState,
    ).toEqual(expect.objectContaining({ checked: true }));
    expect(
      screen.getByTestId("settings-export-preset-all").props.accessibilityState,
    ).toEqual(expect.objectContaining({ checked: false }));
  });

  it("refreshes the export range from free-text input only once the typed date is complete", async () => {
    const storage = createSettingsStorageMock();
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="data" storage={storage} />);

    await screen.findByTestId("settings-export-section");
    // The default range (from existing data) starts fully populated.
    expect(screen.getByTestId("settings-export-from-input").props.value).toBe(
      "2026-03-10",
    );
    const readDayLogSummaryMock = storage.readDayLogSummary as jest.Mock;
    const baselineCalls = readDayLogSummaryMock.mock.calls.length;

    // A partial re-type (still mid-edit, digit-by-digit) sanitizes to fewer
    // than 10 characters — hasCompleteExportDates must hold off the refresh.
    await fireEvent.changeText(
      screen.getByTestId("settings-export-from-input"),
      "202603",
    );
    expect(screen.getByTestId("settings-export-from-input").props.value).toBe(
      "2026-03",
    );
    expect(readDayLogSummaryMock.mock.calls.length).toBe(baselineCalls);

    await act(async () => {
      await fireEvent.changeText(
        screen.getByTestId("settings-export-from-input"),
        "20260301",
      );
    });

    await waitFor(() =>
      expect(readDayLogSummaryMock.mock.calls.length).toBeGreaterThan(
        baselineCalls,
      ),
    );
    expect(screen.getByTestId("settings-export-from-input").props.value).toBe(
      "2026-03-01",
    );

    // The "to" field is gated by the identical hasCompleteExportDates check
    // on its own independent handler (onExportToDateChange).
    const callsAfterFrom = readDayLogSummaryMock.mock.calls.length;
    await fireEvent.changeText(
      screen.getByTestId("settings-export-to-input"),
      "202603",
    );
    expect(screen.getByTestId("settings-export-to-input").props.value).toBe(
      "2026-03",
    );
    expect(readDayLogSummaryMock.mock.calls.length).toBe(callsAfterFrom);

    await act(async () => {
      await fireEvent.changeText(
        screen.getByTestId("settings-export-to-input"),
        "20260317",
      );
    });

    await waitFor(() =>
      expect(readDayLogSummaryMock.mock.calls.length).toBeGreaterThan(
        callsAfterFrom,
      ),
    );
    expect(screen.getByTestId("settings-export-to-input").props.value).toBe(
      "2026-03-17",
    );
  });

  it("opens backup and sync from the export-PDF premium CTA", async () => {
    const storage = createSettingsStorageMock();

    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="data" storage={storage} />,
    );

    await screen.findByTestId("settings-export-pdf-lock");

    await fireEvent.press(screen.getByTestId("settings-export-pdf-lock"));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/backup-sync"));
  });

  it("saves the remaining tracking toggles (sex-chip visibility, cycle factors, historical phases, cervical mucus, LH test)", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="tracking" storage={storage} />);

    await screen.findByTestId("settings-tracking-section");

    await fireEvent.press(screen.getByTestId("settings-toggle-hide-sex-chip"));
    await fireEvent.press(screen.getByTestId("settings-toggle-hide-cycle-factors"));
    await fireEvent.press(screen.getByTestId("settings-toggle-show-historical-phases"));
    await fireEvent.press(screen.getByTestId("settings-toggle-track-cervical-mucus"));
    await fireEvent.press(screen.getByTestId("settings-toggle-track-lh-test"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          hideSexChip: true,
          hideCycleFactors: true,
          showHistoricalPhases: true,
          trackCervicalMucus: true,
          trackLHTest: true,
        }),
      ),
    );
  });

  // Web settings track_bbt_details (WEB-578 unit 9): offered beside the BBT
  // field only, off by default, saved like every tracking toggle.
  it("offers the BBT measurement details beside the BBT field only and saves them", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="tracking" storage={storage} />);

    await screen.findByTestId("settings-tracking-section");
    expect(screen.queryByTestId("settings-toggle-track-bbt-details")).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-toggle-track-bbt"));
    expect(screen.getByText(/Show BBT measurement details$/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("settings-toggle-track-bbt-details"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ trackBBT: true, trackBBTDetails: true }),
      ),
    );
  });

  it("saves the upcoming-period and fertile-window reminder toggles and persists no email-delivery preference", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="reminders" storage={storage} />);

    await screen.findByTestId("settings-reminders-section");

    // Reminders-entitlement locked (no managed session): the section offers
    // the device toggles and nothing else. Together with the unlocked case
    // above this covers both flag combinations.
    expect(
      screen.queryByTestId("settings-toggle-reminder-email-delivery"),
    ).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-upcoming-period"));
    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-fertile-window"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          upcomingPeriodReminderEnabled: true,
          fertileWindowReminderEnabled: true,
        }),
      ),
    );
    // The saved profile carries no remote-delivery preference at all.
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.not.objectContaining({
        managedReminderEmailsEnabled: expect.anything(),
      }),
    );
  });

  it("saves the selected interface language", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    await fireEvent.press(screen.getByTestId("settings-interface-language-de"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ languageOverride: "de" }),
      ),
    );
  });

  it("applies the selected first day of week to the interface picker", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="interface" storage={storage} />);

    await screen.findByTestId("settings-interface-section");

    // Default is Sunday (0); selecting Monday (1) runs the interface
    // first-day-of-week handler and re-selects the picker on the new value.
    await fireEvent.press(screen.getByTestId("settings-interface-first-day-of-week-1"));

    expect(
      screen.getByTestId("settings-interface-first-day-of-week-1").props
        .accessibilityState,
    ).toEqual(expect.objectContaining({ checked: true }));
    expect(
      screen.getByTestId("settings-interface-first-day-of-week-0").props
        .accessibilityState,
    ).toEqual(expect.objectContaining({ checked: false }));
  });

  it("keeps a switch changed while a save is running, and stores it with the next save", async () => {
    const storage = createSettingsStorageMock();
    let finishSave: () => void = () => {};
    jest.mocked(storage.writeProfileRecord).mockImplementation(async (profile) => {
      jest.mocked(storage.readProfileRecord).mockResolvedValue(profile);
    });
    jest.mocked(storage.writeProfileRecord).mockImplementationOnce(async (profile) => {
      await new Promise<void>((resolve) => {
        finishSave = resolve;
      });
      jest.mocked(storage.readProfileRecord).mockResolvedValue(profile);
    });
    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="reminders" storage={storage} />,
    );
    await fireEvent.press(await screen.findByTestId("settings-toggle-reminder-daily-log"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));
    await waitFor(() => expect(storage.writeProfileRecord).toHaveBeenCalledTimes(1));

    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-upcoming-period"));
    await act(async () => finishSave());

    await waitFor(() =>
      expect(screen.getByTestId("settings-save-all-button").props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: false }),
      ),
    );
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));
    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenLastCalledWith(
        expect.objectContaining({
          dailyLogReminderEnabled: true,
          upcomingPeriodReminderEnabled: true,
        }),
      ),
    );
  });

  it("keeps an unsaved switch when the screen is opened again, and takes the rest as stored", async () => {
    const storage = createSettingsStorageMock();
    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="tracking" storage={storage} />,
    );
    await fireEvent.press(await screen.findByTestId("settings-temperature-unit-f"));
    const stored = await storage.readProfileRecord();
    jest.mocked(storage.readProfileRecord).mockResolvedValue({ ...stored, trackBBT: true });

    await act(async () => {
      mockFocusEffect?.();
    });
    // The measurement details are offered beside a tracked temperature only.
    await screen.findByTestId("settings-toggle-track-bbt-details");
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({ temperatureUnit: "f", trackBBT: true }),
      ),
    );
  });

  it("says that notifications are off even when a reminder was switched during the save", async () => {
    const storage = createSettingsStorageMock();
    jest.mocked(storage.writeProfileRecord).mockImplementation(async (profile) => {
      jest.mocked(storage.readProfileRecord).mockResolvedValue(profile);
    });
    let answerPermission: (result: "permission_denied") => void = () => {};
    const reminderScheduler: LocalReminderScheduler = {
      sync: jest.fn(
        () =>
          new Promise<"permission_denied">((resolve) => {
            answerPermission = resolve;
          }),
      ),
    };
    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        reminderScheduler={reminderScheduler}
        section="reminders"
        storage={storage}
      />,
    );
    await fireEvent.press(await screen.findByTestId("settings-toggle-reminder-daily-log"));
    await fireEvent.press(screen.getByTestId("settings-save-all-button"));
    await waitFor(() => expect(reminderScheduler.sync).toHaveBeenCalledTimes(1));

    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-upcoming-period"));
    expect(screen.queryByTestId("settings-reminders-status-banner")).toBeNull();
    await act(async () => answerPermission("permission_denied"));

    expect(await screen.findByTestId("settings-reminders-status-banner")).toBeTruthy();
  });

  it.each([
    ["dismiss", false, false],
    ["reject", false, true],
    ["accept", true, true],
  ] as const)(
    "asks before leaving with a typed symptom name (%s)",
    async (answer, isStored, leaves) => {
      const storage = createSettingsStorageMock();
      mockOpenLeaveConfirmation.mockResolvedValue(answer);
      await render(
        <SettingsScreen now={new Date(2026, 2, 17)} section="symptoms" storage={storage} />,
      );
      await fireEvent.changeText(
        await screen.findByTestId("settings-symptom-create-name-input"),
        "Jaw pain",
      );

      await act(async () => {
        preventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
      });

      await waitFor(() => expect(mockOpenLeaveConfirmation).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(leaves ? 1 : 0));
      expect(jest.mocked(storage.writeSymptomRecord).mock.calls.map(([record]) => record.label))
        .toEqual(isStored ? ["Jaw pain"] : []);
      expect(screen.getByTestId("settings-symptom-create-name-input").props.value).toBe(
        leaves ? "" : "Jaw pain",
      );
    },
  );

  it("stays on the symptoms when the typed name cannot be stored", async () => {
    const storage = createSettingsStorageMock();
    jest.mocked(storage.writeSymptomRecord).mockRejectedValue(new Error("disk full"));
    mockOpenLeaveConfirmation.mockResolvedValue("accept");
    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="symptoms" storage={storage} />,
    );
    await fireEvent.changeText(
      await screen.findByTestId("settings-symptom-create-name-input"),
      "Jaw pain",
    );

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
    });

    await waitFor(() => expect(storage.writeSymptomRecord).toHaveBeenCalledTimes(1));
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(screen.getByTestId("settings-symptom-create-name-input").props.value).toBe("Jaw pain");
  });

  it("updates an existing custom symptom's label", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="symptoms" storage={storage} />);

    await screen.findByTestId("settings-symptoms-section");

    await fireEvent.changeText(
      screen.getByTestId("settings-symptom-create-name-input"),
      "Jaw pain",
    );
    await fireEvent.press(screen.getByTestId("settings-symptom-create-action-button"));

    await waitFor(() =>
      expect(storage.writeSymptomRecord).toHaveBeenCalledWith(
        expect.objectContaining({ label: "Jaw pain" }),
      ),
    );
    const createdRecord = (storage.writeSymptomRecord as jest.Mock).mock
      .calls[0][0];
    (storage.writeSymptomRecord as jest.Mock).mockClear();

    await fireEvent.changeText(
      screen.getByTestId(`settings-symptom-${createdRecord.id}-name-input`),
      "Jaw tension",
    );
    await fireEvent.press(
      screen.getByTestId(`settings-symptom-${createdRecord.id}-action-button`),
    );

    await waitFor(() =>
      expect(storage.writeSymptomRecord).toHaveBeenCalledWith(
        expect.objectContaining({ id: createdRecord.id, label: "Jaw tension" }),
      ),
    );
    expect(
      screen.getByTestId(`settings-symptom-${createdRecord.id}-status-banner`),
    ).toBeTruthy();
  });

  it("restores a previously archived custom symptom", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="symptoms" storage={storage} />);

    await screen.findByTestId("settings-symptoms-section");

    await fireEvent.changeText(
      screen.getByTestId("settings-symptom-create-name-input"),
      "Jaw pain",
    );
    await fireEvent.press(screen.getByTestId("settings-symptom-create-action-button"));
    await waitFor(() => expect(storage.writeSymptomRecord).toHaveBeenCalled());
    const createdRecord = (storage.writeSymptomRecord as jest.Mock).mock
      .calls[0][0];

    await fireEvent.press(
      screen.getByTestId(`settings-symptom-archive-${createdRecord.id}`),
    );
    await waitFor(() =>
      expect(storage.writeSymptomRecord).toHaveBeenCalledWith(
        expect.objectContaining({ id: createdRecord.id, isArchived: true }),
      ),
    );

    await fireEvent.press(
      screen.getByTestId(`settings-symptom-restore-${createdRecord.id}`),
    );

    await waitFor(() =>
      expect(storage.writeSymptomRecord).toHaveBeenCalledWith(
        expect.objectContaining({ id: createdRecord.id, isArchived: false }),
      ),
    );
  });

  it("never renders a built-in symptom as an editable/archivable row", async () => {
    // Built-ins are filtered out of both the active and archived lists by
    // settings-view-service's splitCustomSymptoms (record.isDefault is
    // skipped entirely), so there is no update/archive control to press —
    // the service-layer builtin_edit_forbidden guard this relies on is
    // covered directly in settings-screen-symptom-actions.test.ts.
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="symptoms" storage={storage} />);

    await screen.findByTestId("settings-symptoms-section");

    expect(
      screen.queryByTestId("settings-symptom-cramps-action-button"),
    ).toBeNull();
    expect(screen.queryByTestId("settings-symptom-archive-cramps")).toBeNull();
  });

  it("discards changes and stays on settings when the tab-switch guard is dismissed", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("dismiss");

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      35,
    );

    expect(tabPressCallback).toEqual(expect.any(Function));

    await act(async () => {
      tabPressCallback?.({ preventDefault: jest.fn(), target: "calendar-key" });
    });

    await waitFor(() => expect(mockOpenLeaveConfirmation).toHaveBeenCalled());
    expect(mockParentNavigate).not.toHaveBeenCalled();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(screen.getByTestId("settings-cycle-length-slider").props.value).toBe(
      35,
    );
  });

  it("discards changes when the tab-switch guard rejects saving, then switches tabs", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("reject");

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />);

    await screen.findByTestId("settings-cycle-section");

    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      35,
    );

    await act(async () => {
      tabPressCallback?.({ preventDefault: jest.fn(), target: "calendar-key" });
    });

    await waitFor(() =>
      expect(mockParentNavigate).toHaveBeenCalledWith("calendar", undefined),
    );
    expect(storage.writeProfileRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({ cycleLength: 35 }),
    );
  });

  it("keeps changes on the section when the route-removal guard is dismissed (Android back)", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("dismiss");

    await render(
      <SettingsScreen now={new Date(2026, 2, 17)} section="cycle" storage={storage} />,
    );

    await screen.findByTestId("settings-cycle-section");

    await fireEvent(
      screen.getByTestId("settings-cycle-length-slider"),
      "valueChange",
      35,
    );

    expect(preventRemoveCallback).toEqual(expect.any(Function));

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
    });

    await waitFor(() => expect(mockOpenLeaveConfirmation).toHaveBeenCalled());
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(screen.getByTestId("settings-cycle-length-slider").props.value).toBe(
      35,
    );
  });

  it("stays on the section and keeps changes when the leave guard is dismissed", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("dismiss");

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="reminders"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-reminders-section");

    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-daily-log"));

    expect(preventRemoveCallback).toEqual(expect.any(Function));
    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
    });

    await waitFor(() => expect(mockOpenLeaveConfirmation).toHaveBeenCalled());
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("names every hub navigation row so a screen reader hears its destination", async () => {
    const storage = createSettingsStorageMock();

    await render(<SettingsScreen now={new Date(2026, 2, 17)} section="hub" storage={storage} />);

    await screen.findByTestId("settings-hub-open-cycle");

    for (const testID of [
      "settings-hub-open-cycle",
      "settings-hub-open-symptoms",
      "settings-hub-open-tracking",
      "settings-hub-open-reminders",
      "settings-hub-open-interface",
      "settings-hub-open-data",
      "settings-hub-open-import",
      "settings-hub-open-danger",
    ]) {
      const row = screen.getByTestId(testID);
      expect(row.props.accessibilityRole).toBe("button");
      expect(row.props.accessibilityLabel).toBeTruthy();
    }

    // The hub title is the screen heading a rotor jumps to.
    expect(screen.getAllByRole("header").length).toBeGreaterThan(0);
  });

  it("names the interface choice groups so each radio says what it changes", async () => {
    const storage = createSettingsStorageMock();

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="interface"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-interface-section");

    for (const [testID, label] of [
      ["settings-interface-language-group", "Language"],
      ["settings-interface-theme-group", "Theme"],
      ["settings-interface-first-day-of-week-group", "First day of the week"],
    ] as const) {
      const group = screen.getByTestId(testID);
      expect(group.props.accessibilityRole).toBe("radiogroup");
      expect(group.props.accessibilityLabel).toBe(label);
    }
  });

  it("discards changes when the leave guard rejects saving, then navigates", async () => {
    const storage = createSettingsStorageMock();
    mockOpenLeaveConfirmation.mockResolvedValue("reject");

    await render(
      <SettingsScreen
        now={new Date(2026, 2, 17)}
        section="reminders"
        storage={storage}
      />,
    );

    await screen.findByTestId("settings-reminders-section");

    await fireEvent.press(screen.getByTestId("settings-toggle-reminder-daily-log"));

    expect(preventRemoveCallback).toEqual(expect.any(Function));
    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
    });

    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
    expect(storage.writeProfileRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({ dailyLogReminderEnabled: true }),
    );
  });
});
