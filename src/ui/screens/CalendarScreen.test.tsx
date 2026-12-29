import * as React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { AppState, type AppStateStatus, Dimensions, ScrollView, StyleSheet } from "react-native";

import { getDashboardCopy } from "../../i18n/dashboard-copy";
import { createEmptyDayLogRecord, type DayLogRecord } from "../../models/day-log";
import { createPregnancyRecord } from "../../models/pregnancy";
import { createDefaultSymptomRecords } from "../../models/symptom";
import * as managedPartnerShareSyncService from "../../services/managed-partner-share-sync-service";
import { loadManagedPremiumFeaturesForCurrentSession } from "../../services/managed-premium-features-service";
import { createLocalAppStorageMock } from "../../test/create-local-app-storage-mock";
import { createVolatileWebAppStorage } from "../../storage/local/volatile-web-app-storage";
import { openConfirmation } from "../confirm/open-confirmation";
import { CalendarScreen } from "./CalendarScreen";
import { holdDown, mockWindowWidth } from "../../test/press-and-window";

const mockUseEffect = React.useEffect;
const mockUseState = React.useState;
// Every mounted useFocusEffect registers its focus counter here, so a test can
// re-focus the whole screen at once (simulateScreenRefocus below).
const mockFocusCounters = new Set<React.Dispatch<React.SetStateAction<number>>>();

jest.mock("expo-router", () => {
  return {
    // Test double for expo-router's useFocusEffect on the two axes this screen
    // depends on: the effect runs on mount and again whenever its callback
    // identity changes, and a fresh focus re-runs it (cleanup first) even when
    // the callback is unchanged.
    useFocusEffect: (effect: () => void | (() => void)) => {
      const [focusCount, setFocusCount] = mockUseState(0);
      mockUseEffect(() => {
        mockFocusCounters.add(setFocusCount);
        return () => {
          mockFocusCounters.delete(setFocusCount);
        };
      }, []);
      mockUseEffect(effect, [effect, focusCount]);
    },
  };
});

async function simulateScreenRefocus() {
  await act(async () => {
    for (const setFocusCount of mockFocusCounters) {
      setFocusCount((current) => current + 1);
    }
  });
}

jest.mock("../confirm/open-confirmation", () => {
  return {
    openConfirmation: jest.fn(),
  };
});

jest.mock("../../services/managed-premium-features-service", () => {
  return {
    loadManagedPremiumFeaturesForCurrentSession: jest.fn().mockResolvedValue({
      advancedFertility: false,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    }),
  };
});

const mockOpenConfirmation = jest.mocked(openConfirmation);
const mockLoadManagedPremiumFeaturesForCurrentSession = jest.mocked(
  loadManagedPremiumFeaturesForCurrentSession,
);

function createStorageMock() {
  return createLocalAppStorageMock({
    readProfileRecord: jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    }),
    readOnboardingRecord: jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      ageGroup: "",
      usageGoal: "health",
    }),
    readDayLogRecord: jest.fn().mockImplementation(async (date: string) => {
      if (date === "2026-03-14") {
        return {
          ...createEmptyDayLogRecord(date),
          mood: 4,
        };
      }

      return createEmptyDayLogRecord(date);
    }),
    listDayLogRecordsInRange: jest.fn().mockResolvedValue([
      {
        ...createEmptyDayLogRecord("2026-03-14"),
        mood: 4,
      },
    ]),
  });
}

async function waitForCalendarReady() {
  await waitFor(
    () => expect(screen.getByTestId("calendar-prev-button")).toBeTruthy(),
    {
      timeout: 5000,
    },
  );
}

async function waitForSelectedDayPanel(dateLabel: string) {
  await waitFor(() => expect(screen.getByText(dateLabel)).toBeTruthy(), {
    timeout: 5000,
  });
}

async function createAdvancedFertilityStorage() {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({
    lastPeriodStart: "2026-03-29",
    cycleLength: 29,
    periodLength: 5,
    autoPeriodFill: true,
    irregularCycle: false,
    unpredictableCycle: false,
    ageGroup: "",
    usageGoal: "trying_to_conceive",
    trackBBT: true,
    temperatureUnit: "c",
    trackCervicalMucus: true,
    hideSexChip: false,
    languageOverride: "en",
    themeOverride: "light",
    dismissedCalendarPredictionNoticeKey: null,
  });

  // Coverline window 03-29..04-03 stays flat; the sustained "3-over-6" streak
  // starts on 04-04, so the canonical detector anchors the shift after the full
  // 6-day coverline window (ovulation 2026-04-03).
  const records = [
    {
      ...createEmptyDayLogRecord("2026-03-29"),
      isPeriod: true,
      cycleStart: true,
      flow: "medium" as const,
      bbt: 36.3,
    },
    {
      ...createEmptyDayLogRecord("2026-03-30"),
      bbt: 36.31,
    },
    {
      ...createEmptyDayLogRecord("2026-03-31"),
      bbt: 36.29,
      cervicalMucus: "eggwhite" as const,
      lhTest: "peak" as const,
      pregnancyTest: "none" as const,
    },
    {
      ...createEmptyDayLogRecord("2026-04-01"),
      bbt: 36.3,
    },
    {
      ...createEmptyDayLogRecord("2026-04-02"),
      bbt: 36.3,
    },
    {
      ...createEmptyDayLogRecord("2026-04-03"),
      bbt: 36.3,
    },
    {
      ...createEmptyDayLogRecord("2026-04-04"),
      bbt: 36.55,
    },
    {
      ...createEmptyDayLogRecord("2026-04-05"),
      bbt: 36.56,
    },
    {
      ...createEmptyDayLogRecord("2026-04-06"),
      bbt: 36.57,
    },
  ];

  for (const record of records) {
    await storage.writeDayLogRecord(record);
  }

  return storage;
}

describe("CalendarScreen", () => {
  // The first render in a file loads React Native's lazily required components
  // inside the timed test body; paying that once here keeps every test within
  // the suite-wide timeout on a cold runner.
  beforeAll(async () => {
    mockLoadManagedPremiumFeaturesForCurrentSession.mockResolvedValue({
      advancedFertility: false,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    });
    const view = await render(
      <CalendarScreen now={new Date(2026, 2, 17)} storage={createStorageMock()} />,
    );
    await screen.findByTestId("calendar-prev-button", undefined, { timeout: 60_000 });
    await view.unmount();
    jest.clearAllMocks();
  }, 90_000);

  beforeEach(() => {
    mockOpenConfirmation.mockReset();
    mockOpenConfirmation.mockResolvedValue(true);
    mockLoadManagedPremiumFeaturesForCurrentSession.mockReset();
    mockLoadManagedPremiumFeaturesForCurrentSession.mockResolvedValue({
      advancedFertility: false,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    });
  });

  it("loads a selected day through the shared local repository", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();

    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));

    await waitFor(() =>
      expect(storage.readDayLogRecord).toHaveBeenCalledWith("2026-03-14"),
    );
  });

  it("renders the persistent not-medical-advice prediction disclaimer (web parity)", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    const disclaimer = await screen.findByTestId(
      "calendar-prediction-disclaimer",
    );
    expect(disclaimer.props.children).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
  });

  it("moves the selected-day panel to the new month anchor when month navigation changes", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();

    await fireEvent.press(screen.getByTestId("calendar-prev-button"));

    await waitFor(() =>
      expect(storage.readDayLogRecord).toHaveBeenCalledWith("2026-02-01"),
    );
  });

  it("reads managed billing on focus only, never when the selection changes", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    expect(
      mockLoadManagedPremiumFeaturesForCurrentSession,
    ).toHaveBeenCalledTimes(1);

    // Picking a day re-derives the view from local storage only.
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitFor(() =>
      expect(storage.readDayLogRecord).toHaveBeenCalledWith("2026-03-14"),
    );
    expect(
      mockLoadManagedPremiumFeaturesForCurrentSession,
    ).toHaveBeenCalledTimes(1);

    // Month navigation moves the anchor day, which is the same local path.
    await fireEvent.press(screen.getByTestId("calendar-prev-button"));
    await waitFor(() =>
      expect(storage.readDayLogRecord).toHaveBeenCalledWith("2026-02-01"),
    );
    expect(
      mockLoadManagedPremiumFeaturesForCurrentSession,
    ).toHaveBeenCalledTimes(1);

    // Returning to the screen is what the focus effect exists for: the managed
    // read runs again and the local view is rebuilt behind it.
    const localReadsBeforeRefocus = jest.mocked(storage.listDayLogRecordsInRange)
      .mock.calls.length;
    await simulateScreenRefocus();

    await waitFor(() =>
      expect(
        mockLoadManagedPremiumFeaturesForCurrentSession,
      ).toHaveBeenCalledTimes(2),
    );
    await waitFor(() =>
      expect(
        jest.mocked(storage.listDayLogRecordsInRange).mock.calls.length,
      ).toBeGreaterThan(localReadsBeforeRefocus),
    );
  });

  it("shows what another screen stored without waiting for the managed read", async () => {
    const storage = createVolatileWebAppStorage();
    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);
    await waitForCalendarReady();
    await fireEvent.press(await screen.findByTestId("calendar-day-add-button"));
    await screen.findByTestId("day-log-notes-input");

    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-17"),
      notes: "typed on Today",
    });
    mockLoadManagedPremiumFeaturesForCurrentSession.mockReturnValue(new Promise(() => {}));
    await simulateScreenRefocus();

    await waitFor(() =>
      expect(screen.getByTestId("day-log-notes-input").props.value).toBe("typed on Today"),
    );
  });

  it("drops a local reload that lands after the selection has moved on", async () => {
    const storage = createStorageMock();
    const pendingReads: (() => void)[] = [];
    let holdReads = false;
    jest.mocked(storage.listDayLogRecordsInRange).mockImplementation(
      () =>
        new Promise<DayLogRecord[]>((resolve) => {
          if (!holdReads) {
            resolve([]);
            return;
          }

          pendingReads.push(() => resolve([]));
        }),
    );

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();

    // Two reloads in flight at once, answered out of order: the day the owner
    // has left must not repaint over the day they are on.
    holdReads = true;
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-15"));
    await waitFor(() => expect(pendingReads).toHaveLength(1));
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-16"));
    await waitFor(() => expect(pendingReads).toHaveLength(2));

    await act(async () => {
      pendingReads[1]?.();
    });
    await waitForSelectedDayPanel("Monday, March 16");

    await act(async () => {
      pendingReads[0]?.();
    });

    expect(screen.getByText("Monday, March 16")).toBeTruthy();
    expect(screen.queryByText("Sunday, March 15")).toBeNull();
  });

  it("shows calendar legend as grouped day styles and marker samples", async () => {
    const storage = createStorageMock();
    storage.readProfileRecord = jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-03-14",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });
    storage.listDayLogRecordsInRange = jest.fn().mockResolvedValue([
      {
        ...createEmptyDayLogRecord("2026-01-17"),
        isPeriod: true,
        cycleStart: true,
      },
      {
        ...createEmptyDayLogRecord("2026-02-14"),
        isPeriod: true,
        cycleStart: true,
      },
      {
        ...createEmptyDayLogRecord("2026-03-14"),
        isPeriod: true,
      },
    ]);

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();

    expect(screen.queryByTestId("calendar-state-badge-2026-03-24")).toBeNull();
    // The short caption is what shows; the full wording is the entry's label.
    const periodEntry = screen.getByTestId("calendar-legend-period");
    expect(periodEntry.props.accessibilityLabel).toMatch(
      /Logged period|Месячные \(записано\)/,
    );
    expect(screen.getByText(/^(Period|Месячные)$/, { includeHiddenElements: true })).toBeTruthy();
    // The legend explains only what this month paints: the next period
    // falls in April, so March carries no predicted-period entry.
    expect(screen.queryByTestId("calendar-legend-predicted")).toBeNull();
    const legendKinds = screen
      .getAllByTestId(/^calendar-legend-/)
      .map((node) => String(node.props.testID).replace("calendar-legend-", ""));
    expect(legendKinds).toEqual(["period", "logged"]);
  });

  it("shows custom symptoms in the selected-day editor and keeps archived selected symptoms visible", async () => {
    const storage = createStorageMock();
    storage.readDayLogRecord = jest.fn().mockImplementation(async (date: string) => {
      if (date === "2026-03-14") {
        return {
          ...createEmptyDayLogRecord(date),
          symptomIDs: ["custom_old"],
        };
      }

      return createEmptyDayLogRecord(date);
    });
    storage.listSymptomRecords = jest.fn().mockResolvedValue([
      ...createDefaultSymptomRecords(),
      {
        id: "custom_jaw_pain",
        slug: "jaw-pain",
        label: "Jaw pain",
        icon: "🔥",
        color: "#E8799F",
        isArchived: false,
        sortOrder: 999,
        isDefault: false,
      },
      {
        id: "custom_old",
        slug: "old-symptom",
        label: "Old symptom",
        icon: "🌀",
        color: "#E8799F",
        isArchived: true,
        sortOrder: 1000,
        isDefault: false,
      },
    ]);

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));

    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(
      () => expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy(),
      { timeout: 3000 },
    );
    await fireEvent.press(screen.getByTestId("calendar-day-edit-button"));

    await screen.findByTestId("day-log-period-toggle");
    await waitFor(() => expect(screen.getByText("Old symptom")).toBeTruthy(), {
      timeout: 3000,
    });
    await fireEvent.press(screen.getByTestId("day-log-more-symptoms-button"));
    expect(screen.getByText("Jaw pain")).toBeTruthy();
  });

  it("keeps existing days in summary mode until edit is requested and shows manual cycle start", async () => {
    const storage = createStorageMock();
    storage.readDayLogRecord = jest.fn().mockImplementation(async (date: string) => {
      if (date === "2026-03-14") {
        return {
          ...createEmptyDayLogRecord(date),
          mood: 4,
        };
      }

      return createEmptyDayLogRecord(date);
    });

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));

    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(
      () => expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy(),
      { timeout: 3000 },
    );
    expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy();
    expect(screen.getByTestId("calendar-day-cycle-start-button")).toBeTruthy();
    expect(screen.queryByTestId("day-log-save-button")).toBeNull();
  });

  it("opens empty days directly in edit mode", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-13"));

    await screen.findByTestId("day-log-period-toggle");
    expect(screen.getByTestId("calendar-day-cycle-start-button")).toBeTruthy();
    expect(screen.queryByTestId("calendar-day-add-button")).toBeNull();
  });

  it("shows LH test controls from the free setting without any premium entitlement", async () => {
    const storage = createStorageMock();
    const profile = await storage.readProfileRecord();
    storage.readProfileRecord = jest.fn().mockResolvedValue({ ...profile, trackLHTest: true });

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-13"));

    await screen.findByTestId("day-log-period-toggle");

    expect(screen.getByTestId("day-log-lh-none")).toBeTruthy();
    expect(screen.getByTestId("day-log-lh-peak")).toBeTruthy();
  });

  it("hides LH test controls with the setting off even under the advanced fertility entitlement", async () => {
    mockLoadManagedPremiumFeaturesForCurrentSession.mockResolvedValue({
      advancedFertility: true,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    });

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={createStorageMock()} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-13"));

    await screen.findByTestId("day-log-period-toggle");

    expect(screen.queryByTestId("day-log-lh-none")).toBeNull();
  });

  it("keeps the advanced fertility summary locked without the premium entitlement", async () => {
    const storage = await createAdvancedFertilityStorage();

    await render(<CalendarScreen now={new Date(2026, 3, 6)} storage={storage} />);

    await waitForCalendarReady();

    expect(screen.queryByTestId("calendar-advanced-fertility-summary")).toBeNull();
  });

  it("shows a premium advanced fertility summary for current-cycle days when entitlement is active", async () => {
    mockLoadManagedPremiumFeaturesForCurrentSession.mockResolvedValue({
      advancedFertility: true,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    });

    const storage = await createAdvancedFertilityStorage();

    await render(<CalendarScreen now={new Date(2026, 3, 6)} storage={storage} />);

    await screen.findByTestId("calendar-advanced-fertility-summary");

    expect(screen.getByTestId("calendar-advanced-fertility-summary-title").props.children).toBe(
      "Advanced fertility",
    );
    expect(screen.getByTestId("calendar-advanced-fertility-summary-label").props.children).toBe(
      "Ovulation confirmation",
    );
    expect(screen.getByTestId("calendar-advanced-fertility-summary-value").props.children).toBe(
      "Signals aligned",
    );
    expect(screen.getByTestId("calendar-advanced-fertility-summary-hint").props.children).toBe(
      "This usually means ovulation likely happened recently and the fertile window may be closing.",
    );

    // The whole insight card is one composed accessibility label (title,
    // signal, value, detail, hint) so a screen reader announces it as a
    // single phrase instead of five separate stops.
    const detailText = screen.getByTestId(
      "calendar-advanced-fertility-summary-detail",
    ).props.children;
    expect(
      screen.getByTestId("calendar-advanced-fertility-summary").props
        .accessibilityLabel,
    ).toBe(
      [
        "Advanced fertility",
        "Ovulation confirmation",
        "Signals aligned",
        detailText,
        "This usually means ovulation likely happened recently and the fertile window may be closing.",
      ].join(". "),
    );
  });

  it("shows an approximate prediction notice when irregular cycle mode is enabled", async () => {
    const storage = createStorageMock();
    storage.readProfileRecord = jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: true,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    expect(screen.getByTestId("calendar-prediction-mode-banner")).toBeTruthy();
    expect(
      screen.getByText(/approximate guidance|приблизительный ориентир|guía aproximada/i),
    ).toBeTruthy();
  });

  it("dismisses the prediction notice and persists that preference", async () => {
    const storage = createStorageMock();
    storage.readProfileRecord = jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: true,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await screen.findByTestId("calendar-prediction-mode-banner");
    await fireEvent.press(screen.getByTestId("calendar-prediction-mode-banner-dismiss"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          dismissedCalendarPredictionNoticeKey:
            "calendar_unpredictable_prediction_notice_v1",
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("calendar-prediction-mode-banner")).toBeNull(),
    );
  });

  it("shows the pregnancy-paused notice and keeps its dismissal session-only", async () => {
    const storage = createStorageMock();
    storage.readActivePregnancy = jest.fn().mockResolvedValue(
      createPregnancyRecord({
        edd: "2026-12-01",
        eddBasis: "lmp",
        lmpDate: "2026-02-24",
        startedAt: "2026-02-24",
      }),
    );

    const firstMount = await render(
      <CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />,
    );

    await screen.findByTestId("calendar-prediction-mode-banner");
    expect(
      screen.getByText(
        /Pregnancy tracking is active|Отслеживание беременности активно|El seguimiento del embarazo está activo/i,
      ),
    ).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId("calendar-prediction-mode-banner-dismiss"),
    );

    await waitFor(() =>
      expect(screen.queryByTestId("calendar-prediction-mode-banner")).toBeNull(),
    );
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();

    // Session-only by contract: a fresh mount surfaces the notice again while
    // the pregnancy is still active.
    await firstMount.unmount();
    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);
    await screen.findByTestId("calendar-prediction-mode-banner");
  });

  it("tells the partner push whether a saved or cleared day was removed", async () => {
    const pushSpy = jest
      .spyOn(managedPartnerShareSyncService, "syncManagedPartnerSharedProjections")
      .mockResolvedValue({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] });
    const triggers = () => pushSpy.mock.calls.map((call) => call[4]);
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...(await storage.readProfileRecord()),
      autoPeriodFill: false,
      languageOverride: "en",
    });

    await render(
      <CalendarScreen autosaveDebounceMs={1} now={new Date(2026, 2, 17)} storage={storage} />,
    );
    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-13"));
    await fireEvent.press(await screen.findByTestId("day-log-period-toggle"));
    await waitFor(() => expect(triggers()).toEqual([{ entryRemoved: false }]));
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await waitFor(() => expect(triggers().at(-1)).toEqual({ entryRemoved: true }));

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await waitFor(() => expect(triggers().at(-1)).toEqual({ entryRemoved: false }));
    mockOpenConfirmation.mockResolvedValueOnce(true);
    await fireEvent.press(await screen.findByTestId("day-log-delete-button"));
    await waitFor(() => expect(triggers().at(-1)).toEqual({ entryRemoved: true }));
    pushSpy.mockRestore();
  });

  it("autosaves a new period entry and keeps the editor open", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });

    await render(
      <CalendarScreen
        autosaveDebounceMs={1}
        now={new Date(2026, 2, 17)}
        storage={storage}
      />,
    );

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-13"));
    await screen.findByTestId("day-log-period-toggle");
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

    await waitFor(() =>
      expect(screen.getByTestId("day-log-status-banner")).toBeTruthy(),
    );
    expect(screen.queryByTestId("calendar-day-panel")).toBeNull();
    expect(await storage.readDayLogRecord("2026-03-13")).toEqual(
      expect.objectContaining({
        date: "2026-03-13",
        isPeriod: true,
      }),
    );
    expect(await storage.readDayLogRecord("2026-03-14")).toEqual(
      expect.objectContaining({
        date: "2026-03-14",
        isPeriod: true,
      }),
    );
  });

  it("auto-fills only up to the screen's frozen today, not the wall clock", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-01",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });

    await render(
      <CalendarScreen
        autosaveDebounceMs={1}
        now={new Date(2026, 2, 17)}
        storage={storage}
      />,
    );

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-15"));
    await screen.findByTestId("day-log-period-toggle");
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

    await waitFor(() =>
      expect(screen.getByTestId("day-log-status-banner")).toBeTruthy(),
    );
    expect((await storage.readDayLogRecord("2026-03-17")).isPeriod).toBe(true);
    expect((await storage.readDayLogRecord("2026-03-18")).isPeriod).toBe(false);
  });

  it("autosaves empty-day edits without leaving edit mode", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });

    await render(
      <CalendarScreen
        autosaveDebounceMs={1}
        now={new Date(2026, 2, 17)}
        storage={storage}
      />,
    );

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-13"));
    await screen.findByTestId("day-log-period-toggle");
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

    await waitFor(() =>
      expect(screen.getByTestId("day-log-status-banner")).toBeTruthy(),
    );
    expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: true }),
    );
    expect(await storage.readDayLogRecord("2026-03-13")).toEqual(
      expect.objectContaining({
        date: "2026-03-13",
        isPeriod: true,
      }),
    );
  });

  it("flushes a pending empty-day draft before switching to another day", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-14"),
      mood: 4,
    });

    await render(
      <CalendarScreen
        autosaveDebounceMs={1000}
        now={new Date(2026, 2, 17)}
        storage={storage}
      />,
    );

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-13"));
    await screen.findByTestId("day-log-period-toggle");
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));

    await waitFor(
      () => expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy(),
      { timeout: 3000 },
    );
    await waitFor(async () =>
      expect(await storage.readDayLogRecord("2026-03-13")).toEqual(
        expect.objectContaining({
          date: "2026-03-13",
          isPeriod: true,
        }),
      ),
    );
  });

  it("deletes an existing entry and returns to the empty-day summary", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-14"),
      mood: 4,
      notes: "Needs follow-up",
    });

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy(),
    );
    await fireEvent.press(screen.getByTestId("calendar-day-edit-button"));
    await screen.findByTestId("day-log-delete-button");
    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    await waitFor(
      () => expect(screen.getByTestId("calendar-day-add-button")).toBeTruthy(),
      { timeout: 3000 },
    );
    expect(screen.queryByTestId("day-log-save-button")).toBeNull();
    expect(await storage.readDayLogRecord("2026-03-14")).toEqual(
      createEmptyDayLogRecord("2026-03-14"),
    );

    // The add button (view mode, no entry) reopens the editor directly.
    await fireEvent.press(screen.getByTestId("calendar-day-add-button"));
    await screen.findByTestId("day-log-period-toggle");
  });

  it("repoints the stored start against the screen's own today when clearing a day", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...(await storage.readProfileRecord()),
      lastPeriodStart: "2026-03-14",
      languageOverride: "en",
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-02-10"),
      isPeriod: true,
      cycleStart: true,
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-14"),
      isPeriod: true,
      cycleStart: true,
    });
    // Dated after the screen's today but before the wall clock: only a clear
    // that honours the screen's today leaves it out of the repoint.
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-25"),
      isPeriod: true,
      cycleStart: true,
    });

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await fireEvent.press(await screen.findByTestId("calendar-day-edit-button"));
    await fireEvent.press(await screen.findByTestId("day-log-delete-button"));

    await waitFor(
      () => expect(screen.getByTestId("calendar-day-add-button")).toBeTruthy(),
      { timeout: 3000 },
    );
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-02-10");
  });

  it("cancels an edit without discarding the persisted entry", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy(),
    );
    await fireEvent.press(screen.getByTestId("calendar-day-edit-button"));
    await screen.findByTestId("day-log-cancel-button");
    // Every change is saved as it is made, so there is nothing to cancel.
    expect(screen.getByText("Done")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("day-log-cancel-button"));

    // Back to the read-only summary; the entry itself was never touched.
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy(),
    );
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
  });

  it("navigates forward a month then back to today via the today shortcut", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-next-button"));

    await waitFor(() =>
      expect(storage.readDayLogRecord).toHaveBeenCalledWith("2026-04-01"),
    );

    await fireEvent.press(screen.getByTestId("calendar-today-button"));

    await waitFor(() =>
      expect(storage.readDayLogRecord).toHaveBeenCalledWith("2026-03-17"),
    );
  });

  it("cancels deleting a persisted entry when the owner declines the confirmation prompt", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy(),
    );
    await fireEvent.press(screen.getByTestId("calendar-day-edit-button"));
    await screen.findByTestId("day-log-delete-button");

    mockOpenConfirmation.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
    // Still editing the untouched entry — a dismissed confirmation keeps the
    // owner exactly where they were, never the destructive answer.
    expect(screen.getByTestId("day-log-delete-button")).toBeTruthy();
  });

  it("shows an error status when deleting an entry fails to persist", async () => {
    const storage = createStorageMock();
    storage.writeDayLogRecord = jest.fn().mockRejectedValue(new Error("boom"));

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-edit-button")).toBeTruthy(),
    );
    await fireEvent.press(screen.getByTestId("calendar-day-edit-button"));
    await screen.findByTestId("day-log-delete-button");
    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    expect(
      await screen.findByText("Unable to clear this entry. Please try again."),
    ).toBeTruthy();
  });

  it("shows a success status after marking a manual cycle start", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-cycle-start-button")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("calendar-day-cycle-start-button"));

    await waitFor(() =>
      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        // An uncertain mark is not mirrored into the stored start.
        expect.objectContaining({ lastPeriodStart: "2026-03-10" }),
      ),
    );
    expect(
      await screen.findByText("Cycle start updated locally."),
    ).toBeTruthy();
  });

  it("blocks a manual cycle start on a spotting day and says why", async () => {
    const storage = createStorageMock();
    storage.readDayLogRecord = jest.fn().mockImplementation(async (date: string) =>
      date === "2026-03-14"
        ? { ...createEmptyDayLogRecord(date), isPeriod: true, flow: "spotting" }
        : createEmptyDayLogRecord(date),
    );

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-cycle-start-button")).toBeTruthy(),
    );

    const action = screen.getByTestId("calendar-day-cycle-start-button");
    expect(action.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
    expect(
      screen.getByText(getDashboardCopy("en").spottingCycleStartNotice),
    ).toBeTruthy();

    await fireEvent.press(action);
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("cancels a manual cycle start when the owner declines the confirmation prompt", async () => {
    const storage = createStorageMock();

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-cycle-start-button")).toBeTruthy(),
    );

    mockOpenConfirmation.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId("calendar-day-cycle-start-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
    expect(storage.writeProfileRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({ lastPeriodStart: "2026-03-14" }),
    );
  });

  it("shows an error status when marking a manual cycle start fails to persist", async () => {
    const storage = createStorageMock();
    storage.writeProfileRecord = jest.fn().mockRejectedValue(new Error("boom"));

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-14"));
    await waitForSelectedDayPanel("Saturday, March 14");
    await waitFor(() =>
      expect(screen.getByTestId("calendar-day-cycle-start-button")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("calendar-day-cycle-start-button"));

    expect(
      await screen.findByText(
        "Unable to mark a new cycle start. Please try again.",
      ),
    ).toBeTruthy();
  });

  it("suppresses predicted, fertile, and ovulation markers after a positive pregnancy test, while keeping the medical disclaimer", async () => {
    const storage = createStorageMock();
    storage.listDayLogRecordsInRange = jest.fn().mockResolvedValue([
      {
        ...createEmptyDayLogRecord("2026-03-11"),
        pregnancyTest: "positive",
      },
    ]);

    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await waitForCalendarReady();

    // Without the pause this profile (last period 2026-03-10, 28-day cycle)
    // predicts ovulation around 2026-03-23 with a fertile window and
    // predicted-period days painted on the grid; a positive pregnancy test
    // must blank all of that instead of showing a stale prediction.
    // Scoped to the day buttons: the legend now carries an accessible name for
    // every state it explains, and the legend listing "Ovulation day" as a key
    // is not the same claim as a grid cell being painted with it.
    expect(
      screen.queryByRole("button", { name: /Ovulation day/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Predicted period/ }),
    ).toBeNull();
    expect(
      await screen.findByTestId("calendar-prediction-disclaimer"),
    ).toBeTruthy();
  });

  it("announces every actionable calendar control with a role, a name, and its state", async () => {
    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={createStorageMock()} />);

    await waitForCalendarReady();

    // The month title is the screen heading; month navigation and the day
    // cells are buttons, and the selected day says so.
    expect(screen.getAllByRole("header").length).toBeGreaterThan(0);
    expect(screen.getByTestId("calendar-prev-button").props.accessibilityRole).toBe(
      "button",
    );
    expect(screen.getByTestId("calendar-next-button").props.accessibilityRole).toBe(
      "button",
    );

    const selectedDay = screen.getByTestId("calendar-day-2026-03-17");
    expect(selectedDay.props.accessibilityRole).toBe("button");
    expect(selectedDay.props.accessibilityLabel).toBeTruthy();
    expect(selectedDay.props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );

    // The legend explains the colour language of the grid, so each swatch is
    // announced with the state it stands for rather than as a bare box.
    expect(screen.getByLabelText("Logged period")).toBeTruthy();
    expect(screen.getByLabelText("Logged entry")).toBeTruthy();
  });

  it("keeps the legend on screen with the month on a phone and marks estimates", async () => {
    jest.spyOn(Dimensions, "get").mockReturnValue({
      fontScale: 1,
      height: 844,
      scale: 3,
      width: 390,
    });

    try {
      await render(
        <CalendarScreen now={new Date(2026, 2, 17)} storage={createStorageMock()} />,
      );

      await waitForCalendarReady();

      expect(screen.queryByTestId("calendar-legend-toggle")).toBeNull();
      expect(screen.getByTestId("calendar-legend")).toBeTruthy();
      expect(screen.getByTestId("calendar-month-title").props.accessibilityRole).toBe(
        "header",
      );
    } finally {
      jest.restoreAllMocks();
    }
  });

  it("sets the month and the day card side by side on a wide window", async () => {
    const spy = mockWindowWidth(1280);

    try {
      await render(
        <CalendarScreen now={new Date(2026, 2, 17)} storage={createStorageMock()} />,
      );
      await waitForCalendarReady();

      const row = StyleSheet.flatten(
        screen.getByTestId("calendar-month-card").parent?.parent?.props.style,
      );
      expect(row.flexDirection).toBe("row");
    } finally {
      spy.mockRestore();
    }
  });

  it("scrolls a tapped day's card into view below the screen header", async () => {
    const scrollTo = jest.fn();
    const scrollSpy = jest
      .spyOn(ScrollView.prototype, "scrollTo")
      .mockImplementation(scrollTo);
    const frameSpy = jest
      .spyOn(global, "requestAnimationFrame")
      .mockImplementation((callback) => {
        callback(0);
        return 0;
      });

    try {
      await render(
        <CalendarScreen now={new Date(2026, 2, 17)} storage={createStorageMock()} />,
      );
      await waitForCalendarReady();
      await fireEvent(screen.getByTestId("calendar-main-grid"), "layout", {
        nativeEvent: { layout: { height: 900, width: 390, x: 0, y: 300 } },
      });
      await fireEvent(screen.getByTestId("calendar-day-panel").parent!, "layout", {
        nativeEvent: { layout: { height: 400, width: 390, x: 0, y: 500 } },
      });
      await fireEvent.press(screen.getByTestId("calendar-day-2026-03-10"));

      expect(scrollTo).toHaveBeenLastCalledWith({ animated: true, y: 780 });
    } finally {
      scrollSpy.mockRestore();
      frameSpy.mockRestore();
    }
  });

  it("dims the month controls while pressed", async () => {
    await render(<CalendarScreen now={new Date(2026, 2, 17)} storage={createStorageMock()} />);
    await waitForCalendarReady();

    for (const id of ["calendar-today-button", "calendar-prev-button", "calendar-next-button"]) {
      await holdDown(screen.getByTestId(id));
      expect(StyleSheet.flatten(screen.getByTestId(id).props.style).opacity).toBe(0.7);
    }
  });
});

describe("CalendarScreen civil-date rollover", () => {
  let appStateHandlers: ((state: AppStateStatus) => void)[] = [];

  beforeEach(() => {
    // Only Date is faked: timers, promises and the autosave debounce stay real.
    jest.useFakeTimers({
      doNotFake: [
        "hrtime",
        "nextTick",
        "performance",
        "queueMicrotask",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "requestIdleCallback",
        "cancelIdleCallback",
        "setImmediate",
        "clearImmediate",
        "setInterval",
        "clearInterval",
        "setTimeout",
        "clearTimeout",
      ],
    });
    jest.setSystemTime(new Date(2026, 5, 30, 23, 59, 30));
    appStateHandlers = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      appStateHandlers.push(handler as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function seededStorage() {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-06-10",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: false,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: false,
      temperatureUnit: "c",
      trackCervicalMucus: false,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: "light",
      dismissedCalendarPredictionNoticeKey: null,
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-06-28"),
      mood: 4,
    });
    return storage;
  }

  async function returnToForegroundNextMorning() {
    jest.setSystemTime(new Date(2026, 6, 1, 7, 15, 0));
    await act(async () => {
      for (const handler of appStateHandlers) {
        handler("active");
      }
    });
  }

  it("moves a selection resting on the old today to the new civil date", async () => {
    await render(<CalendarScreen storage={await seededStorage()} />);
    await waitForCalendarReady();
    expect(
      screen.getByTestId("calendar-day-2026-06-30").props.accessibilityState,
    ).toEqual(expect.objectContaining({ selected: true }));

    await returnToForegroundNextMorning();

    await waitFor(() =>
      expect(
        screen.getByTestId("calendar-day-2026-07-01").props.accessibilityState,
      ).toEqual(expect.objectContaining({ selected: true })),
    );
  });

  it("keeps an explicitly picked earlier day selected across midnight", async () => {
    await render(<CalendarScreen storage={await seededStorage()} />);
    await waitForCalendarReady();
    await fireEvent.press(screen.getByTestId("calendar-day-2026-06-28"));
    await screen.findByTestId("calendar-day-edit-button");

    await returnToForegroundNextMorning();

    await waitFor(() =>
      expect(
        screen.getByTestId("calendar-day-2026-06-28").props.accessibilityState,
      ).toEqual(expect.objectContaining({ selected: true })),
    );
  });
});
