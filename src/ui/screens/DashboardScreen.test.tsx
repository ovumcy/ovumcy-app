import * as React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { getBabyWeekCopy } from "../../i18n/baby-week-copy";
import { getDashboardCopy } from "../../i18n/dashboard-copy";
import { getDayLogCopy } from "../../i18n/day-log-copy";
import { getPregnancyCopy } from "../../i18n/pregnancy-copy";
import { getPostpartumCopy } from "../../i18n/postpartum-copy";
import { createEmptyDayLogRecord } from "../../models/day-log";
import { createDefaultSymptomRecords } from "../../models/symptom";
import { createDefaultProfileRecord } from "../../models/profile";
import { createPregnancyRecord } from "../../models/pregnancy";
import { createScreeningResponse } from "../../models/screening";
import { completedCycleHistory } from "../../services/__fixtures__/completed-cycles";
import {
  createPostpartumRecord,
  type PostpartumRecord,
} from "../../models/postpartum";
import {
  loadManagedPremiumFeaturesForCurrentSession,
} from "../../services/managed-premium-features-service";
import { syncManagedPartnerSharedProjections } from "../../services/managed-partner-share-sync-service";
import { loadPregnancyModuleOwned } from "../../services/pregnancy-entitlement-service";
import { isPregnancyPurchaseSupported } from "../../services/pregnancy-purchase-service";
import { createLocalAppStorageMock } from "../../test/create-local-app-storage-mock";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { AppPreferencesProvider } from "../providers/AppPreferencesProvider";
import { createVolatileWebAppStorage } from "../../storage/local/volatile-web-app-storage";
import { addDays, parseLocalDate } from "../../services/profile-settings-policy";
import { openConfirmation } from "../confirm/open-confirmation";
import {
  readPostpartumScreeningIntent,
  readPregnancyEndIntent,
} from "../navigation/route-intent";
import { DashboardScreen } from "./DashboardScreen";

const mockUseEffect = React.useEffect;
const mockPush = jest.fn();
// The focus effects of the mounted screen; running them again is a return to it.
const mockFocusEffects = new Set<() => void | (() => void)>();

jest.mock("expo-router", () => {
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      mockUseEffect(() => {
        mockFocusEffects.add(effect);
        const leave = effect();
        return () => {
          mockFocusEffects.delete(effect);
          leave?.();
        };
      }, [effect]);
    },
    useRouter: () => ({ push: mockPush, replace: jest.fn() }),
  };
});

// The cycle-return offer drives its accept flow through a real
// confirm dialog (openConfirmation). Every other flow in this file relies on
// the "no registered listener -> dismiss" fallback (see
// confirmation-bridge.ts), which an unconfigured `jest.fn()` reproduces
// identically (returns undefined, awaited as falsy) -- so mocking the module
// here is safe for the rest of the suite.
jest.mock("../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
}));

const mockOpenConfirmation = jest.mocked(openConfirmation);

// Spy only: every pass still runs the real projection sync.
jest.mock("../../services/managed-partner-share-sync-service", () => {
  const actual = jest.requireActual(
    "../../services/managed-partner-share-sync-service",
  );
  return {
    ...actual,
    syncManagedPartnerSharedProjections: jest.fn(
      actual.syncManagedPartnerSharedProjections,
    ),
  };
});
const mockSyncPartnerProjections = jest.mocked(syncManagedPartnerSharedProjections);

jest.mock("../../services/managed-premium-features-service", () => {
  const actual = jest.requireActual(
    "../../services/managed-premium-features-service",
  );
  return {
    ...actual,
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

const mockLoadManagedPremiumFeaturesForCurrentSession = jest.mocked(
  loadManagedPremiumFeaturesForCurrentSession,
);

jest.mock("../../services/pregnancy-entitlement-service", () => ({
  ...jest.requireActual("../../services/pregnancy-entitlement-service"),
  loadPregnancyModuleOwned: jest.fn().mockResolvedValue(false),
}));
const mockLoadPregnancyModuleOwned = jest.mocked(loadPregnancyModuleOwned);

jest.mock("../../services/pregnancy-purchase-service", () => ({
  ...jest.requireActual("../../services/pregnancy-purchase-service"),
  isPregnancyPurchaseSupported: jest.fn(() => false),
}));
const mockPurchaseSupported = jest.mocked(isPregnancyPurchaseSupported);

const PREGNANCY_EDD = "2026-10-08";

function pregnancyNowForGaDays(gaDays: number): Date {
  return addDays(parseLocalDate(PREGNANCY_EDD)!, gaDays - 280);
}

function positiveTestRecords(date: string) {
  return [
    {
      date,
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 0,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "positive" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
  ];
}

// A logged, explicit cycle-start day (cycle-return offer tests).
// Mirrors positiveTestRecords' full-field shape.
function periodStartDayLogRecord(date: string) {
  return {
    date,
    isPeriod: true,
    cycleStart: true,
    isUncertain: false,
    flow: "medium" as const,
    mood: 0,
    sexActivity: "none" as const,
    bbt: 0,
    cervicalMucus: "none" as const,
    lhTest: "none" as const,
    pregnancyTest: "none" as const,
    cycleFactorKeys: [],
    symptomIDs: [],
    notes: "",
  };
}

function createStorageMock(overrides = {}) {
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
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: "en",
      themeOverride: "light",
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
    ...overrides,
  });
}

async function renderDashboard(
  storage: ReturnType<typeof createStorageMock>,
  now = new Date(2026, 2, 17),
  languageOverride: "en" | "ru" = "en",
  autosaveDebounceMs?: number,
) {
  return await render(
    <AppPreferencesTestProvider languageOverride={languageOverride}>
      <DashboardScreen
        now={now}
        storage={storage}
        {...(autosaveDebounceMs !== undefined
          ? { autosaveDebounceMs }
          : {})}
      />
    </AppPreferencesTestProvider>,
  );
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
    hideNotes: false,
    languageOverride: "en",
    themeOverride: "light",
    dismissedCalendarPredictionNoticeKey: null,
  });

  const records = [
    {
      date: "2026-03-29",
      isPeriod: true,
      cycleStart: true,
      isUncertain: false,
      flow: "medium" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.3,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
    {
      date: "2026-03-30",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.31,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
    {
      date: "2026-03-31",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.29,
      cervicalMucus: "eggwhite" as const,
      lhTest: "peak" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
    {
      date: "2026-04-01",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.3,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
    {
      date: "2026-04-02",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.3,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
    {
      // Sixth flat coverline day: the "3-over-6" detector needs a full 6-day
      // window before the elevated streak.
      date: "2026-04-03",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.3,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
    {
      date: "2026-04-04",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.55,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
    {
      date: "2026-04-05",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.56,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
    {
      date: "2026-04-06",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none" as const,
      mood: 0,
      sexActivity: "none" as const,
      bbt: 36.57,
      cervicalMucus: "none" as const,
      lhTest: "none" as const,
      pregnancyTest: "none" as const,
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    },
  ];

  for (const record of records) {
    await storage.writeDayLogRecord(record);
  }

  return storage;
}

// Fakes Date only: timers, promises and the autosave debounce stay real.
function fakeDateOnly(start: Date) {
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
  jest.setSystemTime(start);
}

// Restoring a spy on the platform mock leaves it returning nothing, while every
// screen removes its subscription on unmount.
function stubAppStateListener() {
  jest.spyOn(AppState, "addEventListener").mockImplementation(
    () =>
      ({ remove: jest.fn() }) as unknown as ReturnType<typeof AppState.addEventListener>,
  );
}

function captureAppStateHandlers() {
  const handlers: ((state: AppStateStatus) => void)[] = [];
  const spy = jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_type, handler) => {
      handlers.push(handler as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as unknown as ReturnType<
        typeof AppState.addEventListener
      >;
    });

  return {
    foreground: () =>
      act(async () => {
        for (const handler of handlers) {
          handler("active");
        }
      }),
    restore: () => {
      spy.mockRestore();
      stubAppStateListener();
    },
  };
}

async function createRolloverStorage() {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({
    lastPeriodStart: "2026-05-25",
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
  return storage;
}

// The first render in a file loads React Native's lazily required components
// inside the timed test body; paying that once here keeps every test within the
// suite-wide timeout on a cold runner.
beforeAll(async () => {
  const view = await renderDashboard(createStorageMock());
  await screen.findByTestId("day-log-period-toggle", undefined, { timeout: 60_000 });
  await view.unmount();
  jest.clearAllMocks();
}, 90_000);

describe("DashboardScreen", () => {
  beforeEach(() => {
    mockOpenConfirmation.mockReset();
    mockOpenConfirmation.mockResolvedValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
    mockPush.mockReset();
    mockLoadManagedPremiumFeaturesForCurrentSession.mockReset();
    mockLoadManagedPremiumFeaturesForCurrentSession.mockResolvedValue({
      advancedFertility: false,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    });
    mockLoadPregnancyModuleOwned.mockReset();
    mockLoadPregnancyModuleOwned.mockResolvedValue(false);
    mockOpenConfirmation.mockReset();
  });

  it(
    "renders settings-driven dashboard visibility like the web contract",
    async () => {
      // Three completed cycles behind the stored start clear the fertility
      // floor, so the hero names its ovulation day and phases.
      await renderDashboard(
        createStorageMock({
          listDayLogRecordsInRange: jest
            .fn()
            .mockResolvedValue(completedCycleHistory({ currentStart: "2026-03-10" })),
        }),
      );

      await screen.findByTestId("day-log-period-toggle");

      expect(screen.queryByTestId("day-log-sex-none")).toBeNull();
      expect(screen.queryByText("Intimacy")).toBeNull();
      expect(screen.getByTestId("day-log-bbt-input")).toBeTruthy();
      expect(screen.getByTestId("day-log-mucus-sensation-none")).toBeTruthy();
      expect(screen.getByTestId("day-log-notes-input")).toBeTruthy();
      expect(screen.getByTestId("day-log-notes-input").props.placeholder).toBe(
        "Anything you want to remember about today.",
      );
      expect(screen.getByTestId("dashboard-cycle-hero")).toBeTruthy();
      expect(
        screen.getByLabelText(
          "Day 8. Follicular. Cycle 28 days. Next period: around Apr 7 — Apr 11. Ovulation: Mar 23. Cycle map: today is cycle day 8 of about 28. Phase: Follicular. Fertile window (estimate): cycle days 9–14",
        ),
      ).toBeTruthy();
      expect(
        screen.getByTestId("dashboard-cycle-hero-upcoming-ovulation").props.children,
      ).toBe("Ovulation: Mar 23");
      expect(screen.getByTestId("dashboard-cycle-hero-value").props.children).toBe(
        "8",
      );
      expect(screen.getByTestId("dashboard-cycle-hero-phase").props.children).toBe(
        "Follicular",
      );
      expect(screen.getByTestId("dashboard-cycle-hero-next-period-value")).toBeTruthy();
      // The ribbon carries the phases, so the collapsible map is absent.
      expect(screen.getByTestId("dashboard-cycle-ribbon")).toBeTruthy();
      expect(screen.queryByTestId("dashboard-cycle-map-toggle")).toBeNull();
      expect(screen.queryByTestId("dashboard-cycle-hero-phase-card-period")).toBeNull();
    },
  );

  it("renders the persistent not-medical-advice prediction disclaimer (web parity)", async () => {
    await renderDashboard(createStorageMock());

    const disclaimer = await screen.findByTestId(
      "dashboard-prediction-disclaimer",
    );
    expect(disclaimer.props.children).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
  });

  it("names a removed pregnancy record once, beside the predictions it no longer holds back, and clears the mark", async () => {
    const storage = createStorageMock({
      readUnreadableEntriesNotice: jest
        .fn()
        .mockResolvedValueOnce({ entries: true, pregnancy: true, postpartum: false })
        .mockResolvedValue(null),
    });
    await renderDashboard(storage);

    const notice = await screen.findByTestId("dashboard-unreadable-entries-notice");
    expect(
      within(notice).getByText(
        "Some entries on this device could not be read and were removed. A pregnancy record was among them. If you are pregnant, start pregnancy tracking again: until then, cycle predictions are shown.",
      ),
    ).toBeTruthy();
    expect(screen.getByTestId("dashboard-prediction-disclaimer")).toBeTruthy();
    await waitFor(() =>
      expect(storage.clearUnreadableEntriesNotice).toHaveBeenCalledTimes(1),
    );

    await fireEvent.press(screen.getByTestId("dashboard-unreadable-entries-notice-dismiss"));
    await waitFor(() =>
      expect(screen.queryByTestId("dashboard-unreadable-entries-notice")).toBeNull(),
    );
  });

  it("keeps the mark while the dashboard has not loaded", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn(() => new Promise<never>(() => undefined)),
      readUnreadableEntriesNotice: jest
        .fn()
        .mockResolvedValue({ entries: true, pregnancy: true, postpartum: false }),
    });
    await renderDashboard(storage);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(storage.readUnreadableEntriesNotice).not.toHaveBeenCalled();
    expect(storage.clearUnreadableEntriesNotice).not.toHaveBeenCalled();
  });

  it("reads the mark only after the dashboard load, and shows nothing without one", async () => {
    const storage = createStorageMock();
    await renderDashboard(storage);

    await screen.findByTestId("dashboard-prediction-disclaimer");
    await waitFor(() =>
      expect(storage.readUnreadableEntriesNotice).toHaveBeenCalledTimes(1),
    );
    const readOrder = jest.mocked(storage.readUnreadableEntriesNotice).mock
      .invocationCallOrder[0]!;
    const loadOrder = jest.mocked(storage.listDayLogRecordsInRange).mock
      .invocationCallOrder[0]!;
    expect(readOrder).toBeGreaterThan(loadOrder);
    expect(screen.queryByTestId("dashboard-unreadable-entries-notice")).toBeNull();
    expect(storage.clearUnreadableEntriesNotice).not.toHaveBeenCalled();
  });

  it("shows the tab name and the weekday date as the page heading", async () => {
    await renderDashboard(createStorageMock(), new Date(2026, 2, 17));

    const title = await screen.findByTestId("dashboard-page-title");
    expect(title.props.children).toBe("Today");
    expect(title.props.accessibilityRole).toBe("header");
    expect(screen.getByTestId("dashboard-page-date").props.children).toBe("Tue, March 17");
    expect(screen.queryByText("March 17, 2026")).toBeNull();
  });

  it("stores the one-tap theme switch at once and flips the app theme", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-10",
      languageOverride: "en",
      themeOverride: "system",
      cycleLength: 31,
    });

    await render(
      <AppPreferencesProvider storage={storage}>
        <DashboardScreen now={new Date(2026, 2, 17)} storage={storage} />
      </AppPreferencesProvider>,
    );

    const toggle = await screen.findByTestId("dashboard-theme-toggle");
    expect(toggle.props.accessibilityLabel).toBe("Dark theme");
    expect(toggle.props.accessibilityState).toEqual({ checked: false });

    await fireEvent.press(toggle);

    await waitFor(() =>
      expect(
        screen.getByTestId("dashboard-theme-toggle").props.accessibilityState,
      ).toEqual({ checked: true }),
    );
    const stored = await storage.readProfileRecord();
    expect(stored.themeOverride).toBe("dark");
    expect(stored.cycleLength).toBe(31);

    await fireEvent.press(screen.getByTestId("dashboard-theme-toggle"));

    await waitFor(async () =>
      expect((await storage.readProfileRecord()).themeOverride).toBe("light"),
    );
    expect(
      screen.getByTestId("dashboard-theme-toggle").props.accessibilityState,
    ).toEqual({ checked: false });
  });

  it("keeps the stored theme when the one-tap switch cannot be saved", async () => {
    const writeProfileRecord = jest.fn().mockRejectedValue(new Error("disk full"));
    await renderDashboard(createStorageMock({ writeProfileRecord }));

    await fireEvent.press(await screen.findByTestId("dashboard-theme-toggle"));

    await waitFor(() => expect(writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({ themeOverride: "dark" }),
    ));
    expect(
      screen.getByTestId("dashboard-theme-toggle").props.accessibilityState,
    ).toEqual({ checked: false });
  });

  it("hides notes from the daily editor when the privacy toggle is enabled", async () => {
    await renderDashboard(
      createStorageMock({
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
          hideNotes: true,
          languageOverride: "en",
          themeOverride: "light",
        }),
      }),
    );

    await screen.findByTestId("day-log-period-toggle");

    expect(screen.queryByTestId("day-log-notes-input")).toBeNull();
  });

  it("shows LH test controls from the free setting without any premium entitlement", async () => {
    const storage = createStorageMock();
    const profile = await storage.readProfileRecord();
    storage.readProfileRecord = jest.fn().mockResolvedValue({ ...profile, trackLHTest: true });

    await renderDashboard(storage);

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

    await renderDashboard(createStorageMock());

    await screen.findByTestId("day-log-period-toggle");

    expect(screen.queryByTestId("day-log-lh-none")).toBeNull();
  });

  it("renders the local dashboard before managed premium resolves, then applies the unlock", async () => {
    let resolvePremium: (features: {
      advancedFertility: boolean;
      advancedInsights: boolean;
      doctorPDF: boolean;
      extendedReports: boolean;
      partnerAccess: boolean;
      reminders: boolean;
    }) => void = () => {};
    mockLoadManagedPremiumFeaturesForCurrentSession.mockReturnValue(
      new Promise((resolve) => {
        resolvePremium = resolve;
      }),
    );

    await renderDashboard(await createAdvancedFertilityStorage(), new Date(2026, 3, 6));

    await screen.findByTestId("day-log-period-toggle");
    expect(screen.queryByTestId("dashboard-advanced-fertility-summary")).toBeNull();

    await act(async () => {
      resolvePremium({
        advancedFertility: true,
        advancedInsights: false,
        doctorPDF: false,
        extendedReports: false,
        partnerAccess: false,
        reminders: false,
      });
    });

    expect(await screen.findByTestId("dashboard-advanced-fertility-summary")).toBeTruthy();
  });

  it("keeps an unsaved day-log edit when the premium answer arrives after it", async () => {
    let resolvePremium: (features: {
      advancedFertility: boolean;
      advancedInsights: boolean;
      doctorPDF: boolean;
      extendedReports: boolean;
      partnerAccess: boolean;
      reminders: boolean;
    }) => void = () => {};
    mockLoadManagedPremiumFeaturesForCurrentSession.mockReturnValue(
      new Promise((resolve) => {
        resolvePremium = resolve;
      }),
    );
    const storage = await createAdvancedFertilityStorage();

    await renderDashboard(storage, new Date(2026, 3, 6), "en", 60_000);

    await fireEvent.press(await screen.findByTestId("day-log-period-toggle"));
    expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: true }),
    );

    await act(async () => {
      resolvePremium({
        advancedFertility: true,
        advancedInsights: false,
        doctorPDF: false,
        extendedReports: false,
        partnerAccess: false,
        reminders: false,
      });
    });

    expect(await screen.findByTestId("dashboard-advanced-fertility-summary")).toBeTruthy();
    expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: true }),
    );
  });

  it("shows a premium advanced fertility summary when aligned current-cycle signals exist", async () => {
    mockLoadManagedPremiumFeaturesForCurrentSession.mockResolvedValue({
      advancedFertility: true,
      advancedInsights: false,
      doctorPDF: false,
      extendedReports: false,
      partnerAccess: false,
      reminders: false,
    });

    const storage = await createAdvancedFertilityStorage();

    await renderDashboard(storage, new Date(2026, 3, 6));

    await screen.findByTestId("dashboard-advanced-fertility-summary");

    expect(screen.getByTestId("dashboard-advanced-fertility-summary-title").props.children).toBe(
      "Advanced fertility",
    );
    expect(screen.getByTestId("dashboard-advanced-fertility-summary-label").props.children).toBe(
      "Ovulation confirmation",
    );
    expect(screen.getByTestId("dashboard-advanced-fertility-summary-value").props.children).toBe(
      "Signals aligned",
    );
    expect(screen.getByTestId("dashboard-advanced-fertility-summary-hint").props.children).toBe(
      "This usually means ovulation likely happened recently and the fertile window may be closing.",
    );

    // The whole insight card is one composed accessibility label (title,
    // signal, value, detail, hint) so a screen reader announces it as a
    // single phrase instead of five separate stops.
    const detailText = screen.getByTestId(
      "dashboard-advanced-fertility-summary-detail",
    ).props.children;
    expect(
      screen.getByTestId("dashboard-advanced-fertility-summary").props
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

  it("keeps the advanced fertility summary locked without the premium entitlement", async () => {
    const storage = await createAdvancedFertilityStorage();

    await renderDashboard(storage, new Date(2026, 3, 3));

    await screen.findByTestId("day-log-period-toggle");

    expect(screen.queryByTestId("dashboard-advanced-fertility-summary")).toBeNull();
  });

  it("switches to facts-only copy when unpredictable mode is enabled", async () => {
    await renderDashboard(
      createStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue({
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
        }),
      }),
    );

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-prediction-explanation")).toBeTruthy(),
    );
    expect(screen.getByTestId("dashboard-cycle-hero-detail").props.children).toBe(
      "Predictions off",
    );
    // Medical-safety invariant: unpredictable (facts-only) mode never
    // resurrects an upcoming-ovulation prediction on the dashboard hero.
    expect(
      screen.queryByTestId("dashboard-cycle-hero-upcoming-ovulation"),
    ).toBeNull();
  });

  it("renders custom symptom options from the shared symptom catalog", async () => {
    await renderDashboard(
      createStorageMock({
        listSymptomRecords: jest.fn().mockResolvedValue([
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
        ]),
      }),
    );

    await screen.findByTestId("day-log-period-toggle");
    expect(screen.getByTestId("day-log-more-symptoms-button")).toBeTruthy();
    expect(
      screen.getByTestId("day-log-more-symptoms-button").props.accessibilityRole,
    ).toBe("button");
    expect(
      screen.getByTestId("day-log-more-symptoms-button").props.accessibilityState,
    ).toEqual(expect.objectContaining({ expanded: false }));

    await fireEvent.press(screen.getByTestId("day-log-more-symptoms-button"));

    expect(screen.getByText("Jaw pain")).toBeTruthy();
    expect(
      screen.getByTestId("day-log-more-symptoms-button").props.accessibilityState,
    ).toEqual(expect.objectContaining({ expanded: true }));
  });

  it("shows localized builtin symptom labels in the daily log", async () => {
    await renderDashboard(
      createStorageMock({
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
          languageOverride: "ru",
          themeOverride: "light",
        }),
        readDayLogRecord: jest.fn().mockResolvedValue({
          date: "2026-03-17",
          isPeriod: false,
          cycleStart: false,
          isUncertain: false,
          flow: "none",
          mood: 0,
          sexActivity: "none",
          bbt: 0,
          cervicalMucus: "none",
          cycleFactorKeys: [],
          symptomIDs: ["cramps"],
          notes: "",
        }),
      }),
      new Date(2026, 2, 17),
      "ru",
    );

    expect(await screen.findByText("Спазмы")).toBeTruthy();
    expect(screen.getByText("день цикла")).toBeTruthy();
  });

  it("reveals flow controls when the period toggle is switched on", async () => {
    // A held autosave keeps a save-then-refresh from resetting the draft
    // before the synchronous flow-control lookup.
    await renderDashboard(createStorageMock(), undefined, "en", 60_000);

    await screen.findByTestId("day-log-period-toggle");
    expect(screen.getByTestId("dashboard-manual-cycle-start-button")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-quick-actions-title")).toBeNull();
    expect(screen.queryByTestId("day-log-flow-none")).toBeNull();

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

    expect(screen.getByTestId("day-log-flow-none")).toBeTruthy();
  });

  it("shows the chosen mood word and clears the mood when the same face is tapped again", async () => {
    await renderDashboard(createStorageMock(), undefined, "en", 60_000);

    await screen.findByTestId("day-log-mood-group");
    expect(screen.queryByTestId("day-log-mood-selected-label")).toBeNull();
    const face = screen.getByTestId("day-log-mood-4");
    expect(face.props.accessibilityRole).toBe("radio");
    expect(face.props.accessibilityLabel).toBe("Good");

    await fireEvent.press(face);

    expect(screen.getByTestId("day-log-mood-selected-label").props.children).toBe("Good");
    expect(screen.getByTestId("day-log-mood-4").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: true }),
    );

    await fireEvent.press(screen.getByTestId("day-log-mood-4"));

    expect(screen.queryByTestId("day-log-mood-selected-label")).toBeNull();
    expect(screen.getByTestId("day-log-mood-4").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: false }),
    );
  });

  it("lists mood before symptoms on the dashboard", async () => {
    await renderDashboard(createStorageMock());

    await screen.findByTestId("day-log-mood-group");
    const order = JSON.stringify(screen.toJSON());
    expect(order.indexOf("day-log-mood-group")).toBeLessThan(
      order.indexOf("day-log-symptom-group"),
    );
  });

  it("clears an unsaved dashboard draft back to the empty day state", async () => {
    await renderDashboard(createStorageMock());

    await screen.findByTestId("day-log-period-toggle");

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

    await waitFor(() =>
      expect(screen.getByTestId("day-log-delete-button")).toBeTruthy(),
    );
    expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: true }),
    );

    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    await waitFor(() =>
      expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState).toEqual(
        expect.objectContaining({ checked: false }),
      ),
    );
    expect(screen.queryByTestId("day-log-flow-none")).toBeNull();
  });

  it("keeps days after the screen's frozen today unfilled when autosaving a newly marked first day", async () => {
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

    await renderDashboard(storage, new Date(2026, 2, 17), "en", 1);

    await screen.findByTestId("day-log-period-toggle");

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

    await waitFor(() =>
      expect(screen.getByTestId("day-log-status-banner")).toBeTruthy(),
    );
    expect(await storage.readDayLogRecord("2026-03-17")).toEqual(
      expect.objectContaining({
        date: "2026-03-17",
        isPeriod: true,
      }),
    );
    // The save reads the screen's frozen today (03-17), not the wall clock.
    expect((await storage.readDayLogRecord("2026-03-18")).isPeriod).toBe(false);
  });

  it("tells the partner push whether a saved or cleared day was removed", async () => {
    mockSyncPartnerProjections.mockClear();
    const triggers = () => mockSyncPartnerProjections.mock.calls.map((call) => call[4]);
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      autoPeriodFill: false,
      languageOverride: "en",
    });

    await renderDashboard(storage, new Date(2026, 2, 17), "en", 1);
    await fireEvent.press(await screen.findByTestId("day-log-period-toggle"));
    await waitFor(() => expect(triggers()).toEqual([{ entryRemoved: false }]));
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await waitFor(() => expect(triggers().at(-1)).toEqual({ entryRemoved: true }));

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await waitFor(() => expect(triggers().at(-1)).toEqual({ entryRemoved: false }));
    mockOpenConfirmation.mockResolvedValueOnce(true);
    await fireEvent.press(await screen.findByTestId("day-log-delete-button"));
    await waitFor(() => expect(triggers().at(-1)).toEqual({ entryRemoved: true }));
  });

  it("autosaves day-log edits after the debounce window", async () => {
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

    await renderDashboard(storage, new Date(2026, 2, 17), "en", 1);

    await screen.findByTestId("day-log-period-toggle");
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    expect(screen.queryByTestId("day-log-save-button")).toBeNull();

    await waitFor(() =>
      expect(screen.getByTestId("day-log-status-banner")).toBeTruthy(),
    );
    expect(await storage.readDayLogRecord("2026-03-17")).toEqual(
      expect.objectContaining({
        date: "2026-03-17",
        isPeriod: true,
      }),
    );
  });

  describe("the answer to a saved positive pregnancy test", () => {
    const copy = getDashboardCopy("en");

    // Day 12 of a 28-day cycle with three closed cycles behind it: inside the
    // published fertile window.
    async function renderFertileDay() {
      const storage = createVolatileWebAppStorage();
      await storage.writeProfileRecord({
        ...createDefaultProfileRecord(),
        languageOverride: "en",
        lastPeriodStart: "2026-03-10",
      });
      for (const record of [
        ...completedCycleHistory({ currentStart: "2026-03-10" }),
        periodStartDayLogRecord("2026-03-10"),
      ]) {
        await storage.writeDayLogRecord(record);
      }
      await renderDashboard(storage, new Date(2026, 2, 21), "en", 1);
      await screen.findByTestId("day-log-pregnancy-positive");
      return storage;
    }

    it("is the pause text on a fertile day, not the fertile-window text", async () => {
      await renderFertileDay();
      await fireEvent.press(screen.getByTestId("day-log-mood-4"));
      expect(await screen.findByText(copy.saveMessageFertile)).toBeTruthy();

      await fireEvent.press(screen.getByTestId("day-log-pregnancy-positive"));
      expect(await screen.findByText(copy.saveMessagePregnancyPaused)).toBeTruthy();
      expect(screen.queryByText(copy.saveMessageFertile)).toBeNull();
    });

    // The banner takes only a success ("Done") away by itself.
    it("stays on the screen, unlike an ordinary saved message", async () => {
      await renderFertileDay();
      await fireEvent.press(screen.getByTestId("day-log-mood-4"));
      await screen.findByText(copy.saveMessageFertile);
      const banner = () => within(screen.getByTestId("day-log-status-banner"));
      expect(banner().getByText("Done")).toBeTruthy();

      await fireEvent.press(screen.getByTestId("day-log-pregnancy-positive"));
      await screen.findByText(copy.saveMessagePregnancyPaused);
      expect(banner().queryByText("Done")).toBeNull();
      expect(banner().getByText("Info")).toBeTruthy();
    });

    it("goes once the test was taken back in the calendar", async () => {
      const storage = await renderFertileDay();
      await fireEvent.press(screen.getByTestId("day-log-pregnancy-positive"));
      await screen.findByText(copy.saveMessagePregnancyPaused);

      await storage.writeDayLogRecord(createEmptyDayLogRecord("2026-03-21"));
      await act(async () => {
        mockFocusEffects.forEach((effect) => effect());
      });
      await waitFor(() =>
        expect(screen.queryByText(copy.saveMessagePregnancyPaused)).toBeNull(),
      );
    });

    it("says only that the day is saved when the reload after the save fails", async () => {
      const storage = await renderFertileDay();
      jest
        .spyOn(storage, "listDayLogRecordsInRange")
        .mockRejectedValue(new Error("read failed"));

      await fireEvent.press(screen.getByTestId("day-log-pregnancy-positive"));
      expect(await screen.findByText(getDayLogCopy("en").saved)).toBeTruthy();
      expect(screen.queryByText(copy.saveMessageFertile)).toBeNull();
    });
  });

  it("marks today's ribbon day as logged right after the first save, without a reload", async () => {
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

    await renderDashboard(storage, new Date(2026, 2, 17), "en", 1);

    await screen.findByTestId("dashboard-cycle-ribbon-day-8");
    expect(screen.queryByTestId("dashboard-cycle-ribbon-logged-8")).toBeNull();
    await fireEvent.press(screen.getByTestId("day-log-mood-4"));

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-cycle-ribbon-logged-8")).toBeTruthy(),
    );
    expect(screen.getByTestId("dashboard-cycle-ribbon-legend-logged")).toBeTruthy();
  });

  it("flushes pending day-log edits when leaving the screen before debounce ends", async () => {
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

    const view = await renderDashboard(storage, new Date(2026, 2, 17), "en", 1000);

    await screen.findByTestId("day-log-period-toggle");
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

    await view.unmount();

    await waitFor(async () =>
      expect(await storage.readDayLogRecord("2026-03-17")).toEqual(
        expect.objectContaining({
          date: "2026-03-17",
          isPeriod: true,
        }),
      ),
    );
  });

  it("saves an open draft on its own date and edits the new day after midnight", async () => {
    fakeDateOnly(new Date(2026, 5, 1, 23, 59, 30));
    const appState = captureAppStateHandlers();

    try {
      const storage = await createRolloverStorage();
      const view = await render(
        <AppPreferencesTestProvider languageOverride="en">
          <DashboardScreen autosaveDebounceMs={60_000} storage={storage} />
        </AppPreferencesTestProvider>,
      );
      await screen.findByText("Mon, June 1");
      await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

      jest.setSystemTime(new Date(2026, 5, 2, 7, 15, 0));
      await appState.foreground();

      await screen.findByText("Tue, June 2");
      expect(await storage.readDayLogRecord("2026-06-01")).toEqual(
        expect.objectContaining({ date: "2026-06-01", isPeriod: true }),
      );
      expect((await storage.readDayLogRecord("2026-06-02")).isPeriod).toBe(false);

      await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
      await view.unmount();

      await waitFor(async () =>
        expect(await storage.readDayLogRecord("2026-06-02")).toEqual(
          expect.objectContaining({ date: "2026-06-02", isPeriod: true }),
        ),
      );
    } finally {
      appState.restore();
    }
  });

  it("keeps a draft that failed to save at midnight and retries it on its own date", async () => {
    fakeDateOnly(new Date(2026, 5, 1, 23, 59, 30));
    const appState = captureAppStateHandlers();

    try {
      const storage = await createRolloverStorage();
      const commit = jest
        .spyOn(storage, "updateDayLogs")
        .mockRejectedValueOnce(new Error("disk full"));
      await render(
        <AppPreferencesTestProvider languageOverride="en">
          <DashboardScreen autosaveDebounceMs={60_000} storage={storage} />
        </AppPreferencesTestProvider>,
      );
      await screen.findByText("Mon, June 1");
      await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

      jest.setSystemTime(new Date(2026, 5, 2, 7, 15, 0));
      await appState.foreground();

      await screen.findByText("Tue, June 2");
      // The reloaded new-day record is not an edit: no re-save, error kept.
      expect(
        screen.getByText("Unable to save this entry. Please try again."),
      ).toBeTruthy();
      expect(commit).toHaveBeenCalledTimes(1);
      expect((await storage.readDayLogRecord("2026-06-01")).isPeriod).toBe(false);
      expect((await storage.readDayLogRecord("2026-06-02")).isPeriod).toBe(false);

      await fireEvent.press(screen.getByTestId("day-log-save-button"));

      await waitFor(async () =>
        expect(await storage.readDayLogRecord("2026-06-01")).toEqual(
          expect.objectContaining({ date: "2026-06-01", isPeriod: true }),
        ),
      );
      await waitFor(() =>
        expect(
          screen.queryByText("Unable to save this entry. Please try again."),
        ).toBeNull(),
      );
      expect(screen.queryByTestId("day-log-save-button")).toBeNull();
      expect((await storage.readDayLogRecord("2026-06-02")).isPeriod).toBe(false);
      expect(commit).toHaveBeenCalledTimes(2);
    } finally {
      appState.restore();
    }
  });

  it("shows a success status after marking a manual cycle start", async () => {
    const storage = createStorageMock();

    await renderDashboard(storage);

    await screen.findByTestId("dashboard-manual-cycle-start-button");
    await fireEvent.press(screen.getByTestId("dashboard-manual-cycle-start-button"));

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
    const spottingToday = {
      ...createEmptyDayLogRecord("2026-03-17"),
      isPeriod: true,
      flow: "spotting" as const,
    };
    const storage = createStorageMock({
      readDayLogRecord: jest.fn().mockResolvedValue(spottingToday),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([spottingToday]),
    });

    await renderDashboard(storage);

    const action = await screen.findByTestId("dashboard-manual-cycle-start-button");
    expect(action.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
    expect(
      screen.getByText(getDashboardCopy("en").spottingCycleStartNotice),
    ).toBeTruthy();
  });

  it("cancels a manual cycle start when the owner declines the confirmation prompt", async () => {
    const storage = createStorageMock();

    await renderDashboard(storage);

    await screen.findByTestId("dashboard-manual-cycle-start-button");
    mockOpenConfirmation.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId("dashboard-manual-cycle-start-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
    expect(storage.writeProfileRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({ lastPeriodStart: "2026-03-17" }),
    );
  });

  it("shows an error status when marking a manual cycle start fails to persist", async () => {
    const storage = createStorageMock();
    storage.writeProfileRecord = jest.fn().mockRejectedValue(new Error("boom"));

    await renderDashboard(storage);

    await screen.findByTestId("dashboard-manual-cycle-start-button");
    await fireEvent.press(screen.getByTestId("dashboard-manual-cycle-start-button"));

    expect(
      await screen.findByText(
        "Unable to mark a new cycle start. Please try again.",
      ),
    ).toBeTruthy();
  });

  it("cancels deleting a persisted entry when the owner declines the confirmation prompt", async () => {
    const persistedToday = {
      ...createEmptyDayLogRecord("2026-03-17"),
      mood: 4,
      notes: "Existing note",
    };
    const storage = createStorageMock({
      readDayLogRecord: jest.fn().mockResolvedValue(persistedToday),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([persistedToday]),
    });

    await renderDashboard(storage);

    await screen.findByTestId("day-log-delete-button");
    mockOpenConfirmation.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
    // A dismissed confirmation is never the destructive answer — the entry
    // (and its delete action) is still there.
    expect(screen.getByTestId("day-log-delete-button")).toBeTruthy();
  });

  it("names the hidden data a cleared day would lose", async () => {
    const persistedToday = {
      ...createEmptyDayLogRecord("2026-03-17"),
      mood: 4,
      lhTest: "peak" as const,
    };
    const storage = createStorageMock({
      readDayLogRecord: jest.fn().mockResolvedValue(persistedToday),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([persistedToday]),
    });

    await renderDashboard(storage);

    await screen.findByTestId("day-log-delete-button");
    mockOpenConfirmation.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
    expect(mockOpenConfirmation.mock.calls[0]?.[0]).toContain(
      "hidden on this screen: LH test.",
    );
  });

  it("shows an error status when deleting a persisted entry fails to persist", async () => {
    const persistedToday = {
      ...createEmptyDayLogRecord("2026-03-17"),
      mood: 4,
      notes: "Existing note",
    };
    const storage = createStorageMock({
      readDayLogRecord: jest.fn().mockResolvedValue(persistedToday),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([persistedToday]),
      writeDayLogRecord: jest.fn().mockRejectedValue(new Error("boom")),
    });

    await renderDashboard(storage);

    await screen.findByTestId("day-log-delete-button");
    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    expect(
      await screen.findByText("Unable to clear this entry. Please try again."),
    ).toBeTruthy();
  });

  it("repoints the stored start against the screen's own today when clearing today", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-17",
      languageOverride: "en",
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-02-10"),
      isPeriod: true,
      cycleStart: true,
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-17"),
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

    await renderDashboard(storage);

    await screen.findByTestId("day-log-delete-button");
    mockOpenConfirmation.mockResolvedValueOnce(true);
    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    await waitFor(() =>
      expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState).toEqual(
        expect.objectContaining({ checked: false }),
      ),
    );
    await waitFor(async () =>
      expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-02-10"),
    );
  });

  it("shows the pregnancy-pause hint and suppresses the upcoming-ovulation prediction, without blocking logging", async () => {
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        {
          ...createEmptyDayLogRecord("2026-03-11"),
          pregnancyTest: "positive",
        },
      ]),
    });

    await renderDashboard(storage);

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-prediction-explanation")).toBeTruthy(),
    );
    expect(
      screen.getByTestId("dashboard-prediction-explanation").props.children,
    ).toBe(
      "Cycle predictions are paused after a positive pregnancy test. Log a new period to resume them.",
    );
    // Medical-safety invariant: a pregnancy pause never resurrects an
    // upcoming-ovulation prediction on the dashboard hero.
    expect(
      screen.queryByTestId("dashboard-cycle-hero-upcoming-ovulation"),
    ).toBeNull();

    // The pause never blocks logging today's entry.
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    expect(screen.getByTestId("day-log-flow-none")).toBeTruthy();
  });

  it("shows the stale cycle-data state with no phase ring once the predicted cycle is long overdue", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-01-01",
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
      }),
    });

    // 2026-03-15 is 73 raw days past the 2026-01-01 anchor — well past the
    // 28-day cycle length with no new period logged, so the projection
    // reports stale cycle data.
    await renderDashboard(storage, new Date(2026, 2, 15));

    await screen.findByTestId("day-log-period-toggle");

    expect(screen.getByTestId("dashboard-cycle-hero-detail").props.children).toBe(
      "Cycle day only for now — a personal range needs more completed cycles.",
    );
    // An overdue prediction degrades to an explicit late-cycle status
    // rather than a falsely precise phase ring.
    expect(screen.queryByTestId("dashboard-cycle-hero-phase-grid")).toBeNull();
    expect(
      screen.queryByTestId("dashboard-cycle-hero-phase-card-period"),
    ).toBeNull();
  });

  it("announces the day-logging surface: heading, option groups, and the hero summary", async () => {
    const storage = createStorageMock({
      listDayLogRecordsInRange: jest
        .fn()
        .mockResolvedValue(completedCycleHistory({ currentStart: "2026-03-10" })),
    });

    await renderDashboard(storage);

    await screen.findByTestId("day-log-period-toggle");

    // Section heading a rotor can jump to.
    expect(screen.getByTestId("dashboard-page-title").props.accessibilityRole).toBe("header");

    // The period toggle reports whether today is already marked.
    expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: false }),
    );

    // Day-log fields: each option group states which question it answers.
    expect(
      screen.getByTestId("day-log-symptom-group").props.accessibilityLabel,
    ).toBeTruthy();
    expect(
      screen.getByTestId("day-log-mood-group").props.accessibilityRole,
    ).toBe("radiogroup");

    // The cycle hero is one accessible element reading the whole summary.
    const summary = screen.getByTestId("dashboard-cycle-hero-summary");
    expect(summary.props.accessible).toBe(true);
    expect(summary.props.accessibilityLabel).toMatch(/\. /);
  });

  it("keeps the locked pregnancy entry card informational where the build has no store", async () => {
    mockPurchaseSupported.mockReturnValue(false);
    mockLoadPregnancyModuleOwned.mockResolvedValue(false);
    await renderDashboard(
      createStorageMock({
        listDayLogRecordsInRange: jest
          .fn()
          .mockResolvedValue(positiveTestRecords("2026-06-01")),
      }),
      new Date(2026, 5, 1),
    );

    const lock = await screen.findByTestId("dashboard-pregnancy-entry-card-title");
    expect(lock.props.children).toBe(getPregnancyCopy("en").entryCard.lockedTitle);

    // No store on this platform: the card names the one-time unlock and stops
    // there — no call-to-action, nothing to press, no navigation.
    expect(
      screen.queryByTestId("dashboard-pregnancy-entry-card-cta"),
    ).toBeNull();
    expect(
      screen.getByTestId("dashboard-pregnancy-entry-card").props
        .accessibilityRole,
    ).toBeUndefined();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("routes the locked pregnancy entry card to the one-time purchase screen, never the subscription screen", async () => {
    mockPurchaseSupported.mockReturnValue(true);
    mockLoadPregnancyModuleOwned.mockResolvedValue(false);
    await renderDashboard(
      createStorageMock({
        listDayLogRecordsInRange: jest
          .fn()
          .mockResolvedValue(positiveTestRecords("2026-06-01")),
      }),
      new Date(2026, 5, 1),
    );

    const lock = await screen.findByTestId("dashboard-pregnancy-entry-card-title");
    expect(lock.props.children).toBe(getPregnancyCopy("en").entryCard.lockedTitle);
    expect(
      screen.getByTestId("dashboard-pregnancy-entry-card-description").props
        .children,
    ).toBe(getPregnancyCopy("en").entryCard.lockedBody);

    // The module is a one-time on-device unlock: the card opens the one-time
    // purchase screen and nothing else — never the cloud-subscription surface.
    expect(
      screen.getByTestId("dashboard-pregnancy-entry-card-cta").props.children,
    ).toBe(getPregnancyCopy("en").entryCard.lockedCta);
    expect(mockPush).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("dashboard-pregnancy-entry-card"));
    expect(mockPush.mock.calls).toEqual([["/pregnancy-unlock"]]);
    mockPurchaseSupported.mockReturnValue(false);
  });

  it("navigates to pregnancy setup from the unlocked entry card", async () => {
    mockLoadPregnancyModuleOwned.mockResolvedValue(true);
    await renderDashboard(
      createStorageMock({
        listDayLogRecordsInRange: jest
          .fn()
          .mockResolvedValue(positiveTestRecords("2026-06-01")),
      }),
      new Date(2026, 5, 1),
    );

    const cta = await screen.findByTestId("dashboard-pregnancy-entry-card-cta");
    expect(cta).toBeTruthy();

    await fireEvent.press(cta);
    expect(mockPush).toHaveBeenCalledWith("/pregnancy-start");
  });

  it("renders the pregnancy dashboard hero and disclaimer, suppressing the cycle hero", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(171),
    );

    await screen.findByTestId("dashboard-pregnancy-mode");
    expect(screen.getByTestId("dashboard-pregnancy-week-value").props.children).toBe(
      "24+3",
    );
    expect(screen.getByTestId("dashboard-pregnancy-disclaimer")).toBeTruthy();
    // Cycle-oriented sections are suppressed via view-data in pregnancy mode.
    expect(screen.queryByTestId("dashboard-cycle-hero")).toBeNull();
    expect(screen.queryByTestId("day-log-period-toggle")).toBeNull();
  });

  describe("baby this week", () => {
    it("renders the card directly below the hero with the current week's size and development content", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(
            createPregnancyRecord({
              edd: PREGNANCY_EDD,
              eddBasis: "lmp",
              lmpDate: "2026-01-01",
              startedAt: "2026-03-01",
            }),
          ),
        }),
        // Same fixture as the hero test above: gaDays 171 -> 24+3 -> week 24.
        pregnancyNowForGaDays(171),
      );

      await screen.findByTestId("dashboard-pregnancy-mode");
      const babyWeekCopy = getBabyWeekCopy("en");
      expect(screen.getByTestId("dashboard-pregnancy-baby-week")).toBeTruthy();
      expect(
        screen.getByTestId("dashboard-pregnancy-baby-week-size").props.children,
      ).toBe(babyWeekCopy.weeks[24].size);
      expect(
        screen.getByTestId("dashboard-pregnancy-baby-week-development")
          .props.children,
      ).toBe(babyWeekCopy.weeks[24].development);
      expect(
        screen.queryByTestId("dashboard-pregnancy-baby-week-multiples-note"),
      ).toBeNull();
    });

    it("shows the catalog's multiples note for a twins pregnancy", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(
            createPregnancyRecord({
              edd: PREGNANCY_EDD,
              eddBasis: "lmp",
              lmpDate: "2026-01-01",
              startedAt: "2026-03-01",
              fetusCount: 2,
            }),
          ),
        }),
        pregnancyNowForGaDays(171),
      );

      await screen.findByTestId("dashboard-pregnancy-baby-week");
      expect(
        screen.getByTestId("dashboard-pregnancy-baby-week-multiples-note")
          .props.children,
      ).toBe(getBabyWeekCopy("en").multiplesNote);
    });
  });

  describe("multiples: dashboard multiplesCard", () => {
    it("hides the multiples card for a singleton pregnancy", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(
            createPregnancyRecord({
              edd: PREGNANCY_EDD,
              eddBasis: "lmp",
              lmpDate: "2026-01-01",
              startedAt: "2026-03-01",
            }),
          ),
        }),
        pregnancyNowForGaDays(171),
      );

      await screen.findByTestId("dashboard-pregnancy-mode");
      expect(
        screen.queryByTestId("dashboard-pregnancy-multiples-card"),
      ).toBeNull();
    });

    it("shows the base multiples card (below the hero) for twins with dcda chorionicity, no monochorionic line", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(
            createPregnancyRecord({
              edd: PREGNANCY_EDD,
              eddBasis: "lmp",
              lmpDate: "2026-01-01",
              startedAt: "2026-03-01",
              fetusCount: 2,
              chorionicity: "dcda",
            }),
          ),
        }),
        pregnancyNowForGaDays(171),
      );

      const card = await screen.findByTestId("dashboard-pregnancy-multiples-card");
      expect(card).toBeTruthy();
      expect(screen.queryByText(/every 2 weeks/)).toBeNull();
    });

    it("shows the monochorionic extra line for twins with mcda chorionicity", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(
            createPregnancyRecord({
              edd: PREGNANCY_EDD,
              eddBasis: "lmp",
              lmpDate: "2026-01-01",
              startedAt: "2026-03-01",
              fetusCount: 2,
              chorionicity: "mcda",
            }),
          ),
        }),
        pregnancyNowForGaDays(171),
      );

      await screen.findByTestId("dashboard-pregnancy-multiples-card");
      expect(screen.getByText(/every 2 weeks/)).toBeTruthy();
    });
  });

  it("surfaces the 'I gave birth' CTA from week 37 (term) and navigates to the end flow", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(37 * 7),
    );

    const cta = await screen.findByTestId("dashboard-pregnancy-birth-cta");
    await fireEvent.press(cta);
    expect(mockPush).toHaveBeenCalledWith("/pregnancy-end");
    expect(readPregnancyEndIntent()).toBe("birth");
  });

  it("hides the birth CTA before week 37 but always shows the manage link", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      // 36+6 — the last pre-term day; the CTA must still be hidden, and the
      // manage link (the birth path for preterm births) must be present.
      pregnancyNowForGaDays(36 * 7 + 6),
    );

    const link = await screen.findByTestId("dashboard-pregnancy-manage-link");
    expect(screen.queryByTestId("dashboard-pregnancy-birth-cta")).toBeNull();

    await fireEvent.press(link);
    expect(mockPush).toHaveBeenCalledWith("/pregnancy-end");
  });

  it("navigates to the kick counter from the kick teaser card at week 28+", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(28 * 7),
    );

    const teaser = await screen.findByTestId("dashboard-pregnancy-kick-teaser");
    await fireEvent.press(teaser);
    expect(mockPush).toHaveBeenCalledWith("/kick-counter");
  });

  it("hides the kick teaser card before week 28", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(27 * 7 + 6),
    );

    await screen.findByTestId("dashboard-pregnancy-mode");
    expect(screen.queryByTestId("dashboard-pregnancy-kick-teaser")).toBeNull();
  });

  it("renders the contraction-timer card and navigates to it, subdued outside the third trimester", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(171), // second trimester
    );

    const card = await screen.findByTestId("dashboard-pregnancy-contraction-timer");
    await fireEvent.press(card);
    expect(mockPush).toHaveBeenCalledWith("/contraction-timer");
  });

  it("renders the contraction-timer card prominently from the third trimester", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(28 * 7), // first trimester-III day
    );

    const card = await screen.findByTestId("dashboard-pregnancy-contraction-timer");
    await fireEvent.press(card);
    expect(mockPush).toHaveBeenCalledWith("/contraction-timer");
  });

  it("shows zero pregnancy traces after an end even while the positive test still pauses predictions", async () => {
    const ended = {
      ...createPregnancyRecord({
        edd: PREGNANCY_EDD,
        eddBasis: "lmp",
        lmpDate: "2026-01-01",
        startedAt: "2026-03-01",
      }),
      status: "ended" as const,
      endedAt: "2026-06-05",
      endReason: "loss" as const,
      modeOfDelivery: null,
    };
    mockLoadPregnancyModuleOwned.mockResolvedValue(true);
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listDayLogRecordsInRange: jest
          .fn()
          .mockResolvedValue(positiveTestRecords("2026-06-01")),
        listPregnancyRecords: jest.fn().mockResolvedValue([ended]),
      }),
      new Date(2026, 5, 10),
    );

    // Plain cycle mode renders (prediction disclaimer is a cycle-mode surface)...
    await screen.findByTestId("dashboard-prediction-disclaimer");
    // ...and NONE of the pregnancy surfaces appear — no mode, no re-engagement.
    expect(screen.queryByTestId("dashboard-pregnancy-mode")).toBeNull();
    expect(screen.queryByTestId("dashboard-pregnancy-entry-card")).toBeNull();
    expect(screen.queryByTestId("dashboard-pregnancy-birth-cta")).toBeNull();
    expect(screen.queryByTestId("dashboard-pregnancy-manage-link")).toBeNull();
  });

  it("shows a stale-pregnancy card instead of the pregnancy dashboard when the EDD passed well beyond the trackable window", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(630), // ~50 weeks past the due date
    );

    expect(await screen.findByTestId("dashboard-pregnancy-stale-card")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-pregnancy-mode")).toBeNull();
    expect(screen.queryByTestId("dashboard-pregnancy-entry-card")).toBeNull();
    // Additive, not a takeover -- cycle sections still render underneath.
    expect(screen.getByTestId("dashboard-cycle-hero")).toBeTruthy();
  });

  it("navigates to manage pregnancy tracking from the stale-pregnancy card's CTA", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(630),
    );

    const cta = await screen.findByTestId("dashboard-pregnancy-stale-card-cta");
    await fireEvent.press(cta);
    expect(mockPush).toHaveBeenCalledWith("/pregnancy-end");
  });

  it("does not show a stale-pregnancy card for a normal in-window pregnancy", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(
          createPregnancyRecord({
            edd: PREGNANCY_EDD,
            eddBasis: "lmp",
            lmpDate: "2026-01-01",
            startedAt: "2026-03-01",
          }),
        ),
      }),
      pregnancyNowForGaDays(171),
    );

    await screen.findByTestId("dashboard-pregnancy-mode");
    expect(screen.queryByTestId("dashboard-pregnancy-stale-card")).toBeNull();
  });

  describe("red flags", () => {
    it("renders the pregnancy red-flags section collapsed by default, expands to show items, and hides reduced_movements before week 28", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(
            createPregnancyRecord({
              edd: PREGNANCY_EDD,
              eddBasis: "lmp",
              lmpDate: "2026-01-01",
              startedAt: "2026-03-01",
            }),
          ),
        }),
        pregnancyNowForGaDays(27 * 7 + 6), // 27+6 -- one day before week 28
      );

      const toggle = await screen.findByTestId(
        "dashboard-pregnancy-red-flags-toggle",
      );
      expect(
        screen.queryByTestId("dashboard-pregnancy-red-flags-expanded"),
      ).toBeNull();
      expect(
        screen.getByTestId("dashboard-pregnancy-red-flags-toggle")
          .props.accessibilityState,
      ).toEqual(expect.objectContaining({ expanded: false }));

      await fireEvent.press(toggle);

      expect(
        await screen.findByTestId("dashboard-pregnancy-red-flags-expanded"),
      ).toBeTruthy();
      expect(
        screen.getByTestId("dashboard-pregnancy-red-flags-toggle")
          .props.accessibilityState,
      ).toEqual(expect.objectContaining({ expanded: true }));
      expect(
        screen.getByTestId("dashboard-pregnancy-red-flag-heavy_bleeding"),
      ).toBeTruthy();
      expect(
        screen.queryByTestId("dashboard-pregnancy-red-flag-reduced_movements"),
      ).toBeNull();
    });

    it("renders the postpartum red-flags section collapsed by default and expands to show all eight items incl. the psychosis escalation", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({
              startedAt: "2026-03-03",
              modeOfDelivery: "vaginal",
            }),
          ),
        }),
      );

      const toggle = await screen.findByTestId(
        "dashboard-postpartum-red-flags-toggle",
      );
      expect(
        screen.queryByTestId("dashboard-postpartum-red-flags-expanded"),
      ).toBeNull();

      await fireEvent.press(toggle);

      expect(
        await screen.findByTestId("dashboard-postpartum-red-flags-expanded"),
      ).toBeTruthy();
      expect(
        screen.getByTestId("dashboard-postpartum-red-flag-heavy_bleeding_pp"),
      ).toBeTruthy();
      expect(
        screen.getByTestId("dashboard-postpartum-red-flag-mental_health"),
      ).toBeTruthy();
      // the firm-but-calm postpartum-psychosis escalation, after mental_health.
      expect(
        screen.getByTestId("dashboard-postpartum-red-flag-psychosis_signs"),
      ).toBeTruthy();
    });
  });

  describe("postpartum mode", () => {
    // Default dashboard now is 2026-03-17; a birth on 2026-03-03 is 14 days
    // (2+0 weeks) ago -> early phase, well inside the trackable window.
    it("renders the postpartum dashboard above the still-visible cycle sections", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({
              startedAt: "2026-03-03",
              modeOfDelivery: "vaginal",
            }),
          ),
        }),
      );

      await screen.findByTestId("dashboard-postpartum-mode");
      expect(
        screen.getByTestId("dashboard-postpartum-week-value").props.children,
      ).toBe("2+0");
      expect(screen.getByTestId("dashboard-postpartum-recovery-card")).toBeTruthy();
      expect(screen.getByTestId("dashboard-postpartum-lochia-card")).toBeTruthy();
      expect(screen.getByTestId("dashboard-postpartum-disclaimer")).toBeTruthy();

      // Additive, not a takeover: cycle journal stays visible
      // (bleeding/lochia logging matters postpartum). Pregnancy surfaces absent.
      expect(screen.getByTestId("dashboard-cycle-hero")).toBeTruthy();
      expect(screen.getByTestId("dashboard-page-title")).toBeTruthy();
      expect(screen.queryByTestId("dashboard-pregnancy-mode")).toBeNull();
      expect(screen.queryByTestId("dashboard-pregnancy-entry-card")).toBeNull();
    });

    // Default `now` (2026-03-17) puts this 14 days after the 2026-03-03 birth
    // date, i.e. the early phase. Full phase x mode-of-delivery matrix
    // coverage lives in postpartum-mode-service.test.ts; this
    // pins the mode-of-delivery-aware body reaching the rendered screen.
    it("resolves a mode-of-delivery-aware recovery body for a cesarean birth, but not a vaginal one", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({
              startedAt: "2026-03-03",
              modeOfDelivery: "cesarean",
            }),
          ),
        }),
      );

      await screen.findByTestId("dashboard-postpartum-mode");
      expect(screen.getByText(/abdominal surgery/)).toBeTruthy();

      await screen.unmount();

      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({
              startedAt: "2026-03-03",
              modeOfDelivery: "vaginal",
            }),
          ),
        }),
      );

      await screen.findByTestId("dashboard-postpartum-mode");
      expect(screen.queryByText(/abdominal surgery/)).toBeNull();
    });

    it("renders an existing postpartum record read-only even when premium has lapsed", async () => {
      // Lapse posture mirrors pregnancy: rendering an existing record never
      // consults the premium gate (reads are never gated). The default mock
      // returns locked; the record must still render, and the unlock selector
      // must not even be called for a rendered record.
      mockLoadPregnancyModuleOwned.mockResolvedValue(false);
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({ startedAt: "2026-03-03" }),
          ),
        }),
      );

      await screen.findByTestId("dashboard-postpartum-mode");
      expect(
        mockLoadPregnancyModuleOwned,
      ).not.toHaveBeenCalled();
    });

    it("gives an active pregnancy precedence over a stray active postpartum", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(
            createPregnancyRecord({
              edd: PREGNANCY_EDD,
              eddBasis: "lmp",
              lmpDate: "2026-01-01",
              startedAt: "2026-03-01",
            }),
          ),
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({ startedAt: "2026-03-03" }),
          ),
        }),
        pregnancyNowForGaDays(171),
      );

      await screen.findByTestId("dashboard-pregnancy-mode");
      expect(screen.queryByTestId("dashboard-postpartum-mode")).toBeNull();
    });

    it("shows a stale-postpartum card past the 26-week window and navigates to manage", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({ startedAt: "2025-06-01" }),
          ),
        }),
      );

      const cta = await screen.findByTestId("dashboard-postpartum-stale-card-cta");
      expect(screen.queryByTestId("dashboard-postpartum-mode")).toBeNull();
      // Additive: cycle sections still render underneath.
      expect(screen.getByTestId("dashboard-cycle-hero")).toBeTruthy();
      await fireEvent.press(cta);
      expect(mockPush).toHaveBeenCalledWith("/pregnancy-end");
    });

    it("navigates to manage postpartum tracking from the dashboard manage link", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({ startedAt: "2026-03-03" }),
          ),
        }),
      );

      const link = await screen.findByTestId("dashboard-postpartum-manage-link");
      await fireEvent.press(link);
      expect(mockPush).toHaveBeenCalledWith("/pregnancy-end");
    });

    it("leaves zero postpartum traces once the record has ended (no active postpartum)", async () => {
      // After endPostpartum the record is "ended", so readActivePostpartum
      // resolves null and the dashboard renders plain cycle mode — no
      // postpartum hero, cards, or stale card linger.
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(null),
          listPostpartumRecords: jest.fn().mockResolvedValue([
            {
              ...createPostpartumRecord({ startedAt: "2026-03-03" }),
              status: "ended" as const,
              endedAt: "2026-03-17",
              endReason: "manual" as const,
            },
          ]),
        }),
      );

      await screen.findByTestId("dashboard-cycle-hero");
      expect(screen.queryByTestId("dashboard-postpartum-mode")).toBeNull();
      expect(screen.queryByTestId("dashboard-postpartum-stale-card")).toBeNull();
    });
  });

  describe("cycle-return offer & LAM education card", () => {
    // Same birth date used throughout the postpartum-mode describe block
    // above -- 14 days before the default dashboard `now` (2026-03-17), well
    // inside the trackable window.
    function activePostpartumBirth() {
      return createPostpartumRecord({
        startedAt: "2026-03-03",
        modeOfDelivery: "vaginal",
      });
    }

    // createStorageMock's baseline profile carries `lastPeriodStart:
    // "2026-03-10"` for the unrelated cycle-hero fixtures elsewhere in this
    // file -- collectCycleStartDates treats a profile lastPeriodStart as a
    // cycle start too, and 2026-03-10 is itself after this block's birth date
    // (2026-03-03). Neutralizing it here isolates the signal this describe
    // block actually tests: the DAY-LOG history, via listDayLogRecordsInRange.
    function readProfileRecordOverride() {
      return {
        readProfileRecord: jest.fn().mockResolvedValue({
          lastPeriodStart: null,
          cycleLength: 28,
          periodLength: 5,
          autoPeriodFill: true,
          irregularCycle: false,
          unpredictableCycle: false,
          ageGroup: "",
          usageGoal: "health",
          trackBBT: true,
          temperatureUnit: "f",
          trackCervicalMucus: true,
          hideSexChip: true,
          languageOverride: "en",
          themeOverride: "light",
        }),
      };
    }

    it("offer visibility matrix: shown with a cycle start after birth, hidden with one only before birth, hidden with no active postpartum", async () => {
      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest
            .fn()
            .mockResolvedValue(activePostpartumBirth()),
          listDayLogRecordsInRange: jest
            .fn()
            .mockResolvedValue([periodStartDayLogRecord("2026-03-10")]),
        }),
      );
      await screen.findByTestId("dashboard-postpartum-cycle-return-offer");
      await screen.unmount();

      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest
            .fn()
            .mockResolvedValue(activePostpartumBirth()),
          // A pre-pregnancy period, well before the birth -- must not read as
          // a "new" (returning) cycle start.
          listDayLogRecordsInRange: jest
            .fn()
            .mockResolvedValue([periodStartDayLogRecord("2026-01-10")]),
        }),
      );
      await screen.findByTestId("dashboard-postpartum-mode");
      expect(
        screen.queryByTestId("dashboard-postpartum-cycle-return-offer"),
      ).toBeNull();
      await screen.unmount();

      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest.fn().mockResolvedValue(null),
          listDayLogRecordsInRange: jest
            .fn()
            .mockResolvedValue([periodStartDayLogRecord("2026-03-10")]),
        }),
      );
      await screen.findByTestId("dashboard-cycle-hero");
      expect(screen.queryByTestId("dashboard-postpartum-mode")).toBeNull();
      expect(
        screen.queryByTestId("dashboard-postpartum-cycle-return-offer"),
      ).toBeNull();
    });

    it("accept flow: confirms, calls endPostpartum with reason cycle_returned, and leaves zero postpartum traces after", async () => {
      let active: PostpartumRecord | null = activePostpartumBirth();
      const writePostpartumRecord = jest.fn(async (record: PostpartumRecord) => {
        active = record.status === "active" ? record : null;
      });
      mockOpenConfirmation.mockResolvedValue(true);
      mockSyncPartnerProjections.mockClear();

      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest.fn(async () => active),
          listDayLogRecordsInRange: jest
            .fn()
            .mockResolvedValue([periodStartDayLogRecord("2026-03-10")]),
          writePostpartumRecord,
        }),
      );

      const acceptButton = await screen.findByTestId(
        "dashboard-postpartum-cycle-return-offer-accept",
      );
      await fireEvent.press(acceptButton);

      await waitFor(() =>
        expect(writePostpartumRecord).toHaveBeenCalledTimes(1),
      );
      expect(writePostpartumRecord.mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({
          status: "ended",
          endReason: "cycle_returned",
        }),
      );
      // Closing postpartum lifts its prediction suppression, so the partner
      // projection is pushed after the write.
      await waitFor(() =>
        expect(mockSyncPartnerProjections).toHaveBeenCalledTimes(1),
      );
      expect(writePostpartumRecord.mock.invocationCallOrder[0]!).toBeLessThan(
        mockSyncPartnerProjections.mock.invocationCallOrder[0]!,
      );

      // The confirm dialog mirrors the manage screen's manual end dialog.
      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        expect.stringContaining("Close postpartum tracking?"),
        "Close tracking",
        "Keep tracking",
      );

      await screen.findByTestId("dashboard-cycle-hero");
      expect(screen.queryByTestId("dashboard-postpartum-mode")).toBeNull();
      expect(screen.queryByTestId("dashboard-postpartum-stale-card")).toBeNull();
      expect(
        screen.queryByTestId("dashboard-postpartum-cycle-return-offer"),
      ).toBeNull();
    });

    it("dialog dismissal keeps tracking: the service is not called and postpartum mode stays", async () => {
      mockOpenConfirmation.mockResolvedValue(false);
      const writePostpartumRecord = jest.fn().mockResolvedValue(undefined);

      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest
            .fn()
            .mockResolvedValue(activePostpartumBirth()),
          listDayLogRecordsInRange: jest
            .fn()
            .mockResolvedValue([periodStartDayLogRecord("2026-03-10")]),
          writePostpartumRecord,
        }),
      );

      const acceptButton = await screen.findByTestId(
        "dashboard-postpartum-cycle-return-offer-accept",
      );
      await fireEvent.press(acceptButton);

      await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalled());
      expect(writePostpartumRecord).not.toHaveBeenCalled();
      expect(screen.getByTestId("dashboard-postpartum-mode")).toBeTruthy();
      expect(
        screen.getByTestId("dashboard-postpartum-cycle-return-offer"),
      ).toBeTruthy();
    });

    it('"Keep" dismisses the offer for this screen session only, without calling the service', async () => {
      const writePostpartumRecord = jest.fn().mockResolvedValue(undefined);
      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest
            .fn()
            .mockResolvedValue(activePostpartumBirth()),
          listDayLogRecordsInRange: jest
            .fn()
            .mockResolvedValue([periodStartDayLogRecord("2026-03-10")]),
          writePostpartumRecord,
        }),
      );

      const keepButton = await screen.findByTestId(
        "dashboard-postpartum-cycle-return-offer-keep",
      );
      await fireEvent.press(keepButton);

      expect(mockOpenConfirmation).not.toHaveBeenCalled();
      expect(writePostpartumRecord).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId("dashboard-postpartum-cycle-return-offer"),
      ).toBeNull();
      // "Keep" dismisses only the offer card -- postpartum mode itself stays.
      expect(screen.getByTestId("dashboard-postpartum-mode")).toBeTruthy();
    });

    it("LAM card is present while active with no new cycle start, and absent once a new cycle start exists", async () => {
      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest
            .fn()
            .mockResolvedValue(activePostpartumBirth()),
        }),
      );
      await screen.findByTestId("dashboard-postpartum-lam-card");
      await screen.unmount();

      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest
            .fn()
            .mockResolvedValue(activePostpartumBirth()),
          listDayLogRecordsInRange: jest
            .fn()
            .mockResolvedValue([periodStartDayLogRecord("2026-03-10")]),
        }),
      );
      await screen.findByTestId("dashboard-postpartum-cycle-return-offer");
      expect(screen.queryByTestId("dashboard-postpartum-lam-card")).toBeNull();
    });

    it("the LAM card body states the three-conditions framing", async () => {
      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest
            .fn()
            .mockResolvedValue(activePostpartumBirth()),
        }),
      );

      await screen.findByTestId("dashboard-postpartum-lam-card");
      expect(screen.getByText(/no period since birth/)).toBeTruthy();
      expect(screen.getByText(/six months/)).toBeTruthy();
      expect(screen.queryByTestId("dashboard-postpartum-lam-note")).toBeNull();
    });

    it("the LAM card adds the note picked by the noted feeding status", async () => {
      const record = activePostpartumBirth();
      await renderDashboard(
        createStorageMock({
          ...readProfileRecordOverride(),
          readActivePostpartum: jest.fn().mockResolvedValue({
            ...record,
            feedingStatus: [{ since: record.startedAt, status: "none" }],
          }),
        }),
      );

      expect(
        await screen.findByTestId("dashboard-postpartum-lam-note"),
      ).toHaveTextContent(/may already be returning/);
    });
  });

  describe("crisis support", () => {
    it("renders a quiet standing support-resources row that expands in place to the crisis-support card", async () => {
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({ startedAt: "2026-03-03" }),
          ),
        }),
      );

      const toggle = await screen.findByTestId(
        "dashboard-postpartum-support-resources-toggle",
      );
      // Collapsed by default (no new route — expand in place).
      expect(
        screen.queryByTestId(
          "dashboard-postpartum-support-resources-expanded",
        ),
      ).toBeNull();

      await fireEvent.press(toggle);

      expect(
        await screen.findByTestId(
          "dashboard-postpartum-support-resources-expanded",
        ),
      ).toBeTruthy();
      // The shared crisis-support block + its always-on guidance are revealed.
      expect(
        screen.getByTestId("dashboard-postpartum-crisis-support"),
      ).toBeTruthy();
      expect(
        screen.getByTestId("dashboard-postpartum-crisis-support-guidance"),
      ).toBeTruthy();
    });

    it("keeps the support-resources row available in the read-only lapse posture (never premium-gated)", async () => {
      // Premium is locked (default mock) and the pregnancy/postpartum unlock
      // selector must not even be consulted for a rendered record — yet the
      // crisis-support row must still be present. HARD RULE pin.
      mockLoadPregnancyModuleOwned.mockResolvedValue(false);
      await renderDashboard(
        createStorageMock({
          readActivePostpartum: jest.fn().mockResolvedValue(
            createPostpartumRecord({ startedAt: "2026-03-03" }),
          ),
        }),
      );

      await screen.findByTestId("dashboard-postpartum-mode");
      expect(
        screen.getByTestId("dashboard-postpartum-support-resources"),
      ).toBeTruthy();
      expect(
        screen.getByTestId("dashboard-postpartum-support-resources-toggle"),
      ).toBeTruthy();
      expect(
        mockLoadPregnancyModuleOwned,
      ).not.toHaveBeenCalled();
    });

    it("shows a saved crisis contact and persists an inline edit through the profile path", async () => {
      const storage = createStorageMock({
        readActivePostpartum: jest.fn().mockResolvedValue(
          createPostpartumRecord({ startedAt: "2026-03-03" }),
        ),
        readProfileRecord: jest.fn().mockResolvedValue({
          ...createDefaultProfileRecord(),
          lastPeriodStart: "2026-03-10",
          crisisContactName: "Mum",
          crisisContactPhone: "07700 900000",
        }),
      });
      await renderDashboard(storage);

      await fireEvent.press(
        await screen.findByTestId(
          "dashboard-postpartum-support-resources-toggle",
        ),
      );

      expect(
        await screen.findByText("Your support contact: Mum — 07700 900000"),
      ).toBeTruthy();

      await fireEvent.press(
        screen.getByTestId("dashboard-postpartum-crisis-support-edit-button"),
      );
      await fireEvent.changeText(
        screen.getByTestId("dashboard-postpartum-crisis-support-name-input"),
        "Aunt Jo",
      );
      await fireEvent.changeText(
        screen.getByTestId("dashboard-postpartum-crisis-support-phone-input"),
        "0123 456",
      );
      await act(async () => {
        await fireEvent.press(
          screen.getByTestId("dashboard-postpartum-crisis-support-save-button"),
        );
        await Promise.resolve();
      });

      expect(storage.writeProfileRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          crisisContactName: "Aunt Jo",
          crisisContactPhone: "0123 456",
        }),
      );
    });
  });
});

describe("DashboardScreen postpartum action edges", () => {
  it("routes the screening offer and history presses", async () => {
    await renderDashboard(
      createStorageMock({
        readActivePostpartum: jest.fn().mockResolvedValue(
          createPostpartumRecord({ startedAt: "2026-06-01" }),
        ),
        // One response 19 days old: the 14-day cadence makes the offer due
        // again AND the "last check-in" history row exists.
        listScreeningResponses: jest.fn().mockResolvedValue([
          createScreeningResponse({
            date: "2026-07-01",
            answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
          }),
        ]),
      }),
      new Date("2026-07-20T10:00:00.000Z"),
    );

    await fireEvent.press(await screen.findByTestId("dashboard-screening-offer-button"));
    expect(mockPush).toHaveBeenCalledWith("/postpartum-screening");
    expect(readPostpartumScreeningIntent()).toBe("questionnaire");
    await fireEvent.press(screen.getByTestId("dashboard-screening-history-link"));
    expect(mockPush).toHaveBeenLastCalledWith("/postpartum-screening");
    expect(readPostpartumScreeningIntent()).toBe("history");
  });

  it("surfaces a failed cycle-return end without closing the offer silently", async () => {
    mockOpenConfirmation.mockResolvedValueOnce(true);
    const storage = createStorageMock({
      readActivePostpartum: jest.fn().mockResolvedValue(
        createPostpartumRecord({ startedAt: "2026-05-01" }),
      ),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        {
          ...createEmptyDayLogRecord("2026-07-18"),
          cycleStart: true,
          isPeriod: true,
        },
      ]),
      writePostpartumRecord: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await renderDashboard(storage, new Date("2026-07-20T10:00:00.000Z"));
    mockSyncPartnerProjections.mockClear();

    await fireEvent.press(
      await screen.findByTestId("dashboard-postpartum-cycle-return-offer-accept"),
    );

    expect(
      await screen.findByText(getPostpartumCopy("en").status.endFailed),
    ).toBeTruthy();
    expect(mockSyncPartnerProjections).not.toHaveBeenCalled();
  });
});


describe("DashboardScreen journal day switch", () => {
  const NOW = new Date(2026, 5, 3, 12, 0, 0);

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    stubAppStateListener();
  });

  function entryDayRadio(day: "today" | "yesterday") {
    return screen.getByTestId(`journal-entry-day-${day}`);
  }

  it("opens on today and names both days with their dates for screen readers", async () => {
    const storage = await createRolloverStorage();
    await renderDashboard(storage, NOW, "en", 1);

    const group = await screen.findByTestId("journal-entry-day-switch");
    expect(group.props.accessibilityRole).toBe("radiogroup");
    expect(group.props.accessibilityLabel).toBe("Change entry date");
    expect(entryDayRadio("yesterday").props.accessibilityLabel).toBe(
      "Yesterday, Tue, June 2",
    );
    expect(entryDayRadio("today").props.accessibilityLabel).toBe(
      "Today, Wed, June 3",
    );
    expect(entryDayRadio("today").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: true }),
    );
    expect(entryDayRadio("yesterday").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: false }),
    );
    expect(screen.queryByText("Tue, June 2")).toBeNull();
  });

  it.each([
    ["en", "Mark new cycle start", "Mark yesterday as a new cycle start"],
    ["ru", "Отметить новое начало цикла", "Отметить вчера как начало нового цикла"],
  ] as const)(
    "names yesterday on the cycle-start action while yesterday is open (%s)",
    async (language, todayLabel, yesterdayLabel) => {
      const storage = await createRolloverStorage();
      await renderDashboard(storage, NOW, language, 1);
      await screen.findByTestId("journal-entry-day-switch");
      expect(screen.getByText(todayLabel)).toBeTruthy();

      await fireEvent.press(entryDayRadio("yesterday"));
      expect(await screen.findByText(yesterdayLabel)).toBeTruthy();
      expect(screen.queryByText(todayLabel)).toBeNull();

      await fireEvent.press(entryDayRadio("today"));
      expect(await screen.findByText(todayLabel)).toBeTruthy();
      expect(screen.queryByText(yesterdayLabel)).toBeNull();
    },
  );

  it("saves edits made after switching on yesterday and never on today", async () => {
    const storage = await createRolloverStorage();
    await renderDashboard(storage, NOW, "en", 1);
    await screen.findByTestId("journal-entry-day-switch");

    await fireEvent.press(entryDayRadio("yesterday"));
    await waitFor(() =>
      expect(entryDayRadio("yesterday").props.accessibilityState).toEqual(
        expect.objectContaining({ checked: true }),
      ),
    );
    expect(screen.getByText("Tue, June 2")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await waitFor(async () =>
      expect(await storage.readDayLogRecord("2026-06-02")).toEqual(
        expect.objectContaining({ date: "2026-06-02", isPeriod: true }),
      ),
    );
    expect((await storage.readDayLogRecord("2026-06-03")).isPeriod).toBe(false);
    // A save on yesterday gets the plain confirmation, not today's phase note.
    await screen.findByText("Entry saved locally.");

    await fireEvent.press(entryDayRadio("today"));
    await waitFor(() =>
      expect(entryDayRadio("today").props.accessibilityState).toEqual(
        expect.objectContaining({ checked: true }),
      ),
    );
    expect(screen.queryByText("Tue, June 2")).toBeNull();
    expect(screen.queryByText("Entry saved locally.")).toBeNull();
    expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState)
      .toEqual(expect.objectContaining({ checked: false }));

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await waitFor(async () =>
      expect(await storage.readDayLogRecord("2026-06-03")).toEqual(
        expect.objectContaining({ date: "2026-06-03", isPeriod: true }),
      ),
    );
    expect((await storage.readDayLogRecord("2026-06-02")).isPeriod).toBe(true);
  });

  it("writes a pending draft on its own day before the card moves to the other one", async () => {
    const storage = await createRolloverStorage();
    await renderDashboard(storage, NOW, "en", 60_000);
    await screen.findByTestId("journal-entry-day-switch");

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await fireEvent.press(entryDayRadio("yesterday"));

    await waitFor(() =>
      expect(entryDayRadio("yesterday").props.accessibilityState).toEqual(
        expect.objectContaining({ checked: true }),
      ),
    );
    expect(await storage.readDayLogRecord("2026-06-03")).toEqual(
      expect.objectContaining({ date: "2026-06-03", isPeriod: true }),
    );
    expect((await storage.readDayLogRecord("2026-06-02")).isPeriod).toBe(false);
    expect(screen.getByTestId("day-log-period-toggle").props.accessibilityState)
      .toEqual(expect.objectContaining({ checked: false }));
  });

  it("keeps the card on its day when the pending draft cannot be written", async () => {
    const storage = await createRolloverStorage();
    jest
      .spyOn(storage, "updateDayLogs")
      .mockRejectedValueOnce(new Error("disk full"));
    await renderDashboard(storage, NOW, "en", 60_000);
    await screen.findByTestId("journal-entry-day-switch");

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await fireEvent.press(entryDayRadio("yesterday"));

    await screen.findByText("Unable to save this entry. Please try again.");
    expect(entryDayRadio("today").props.accessibilityState).toEqual(
      expect.objectContaining({ checked: true }),
    );
    expect((await storage.readDayLogRecord("2026-06-02")).isPeriod).toBe(false);

    await fireEvent.press(screen.getByTestId("day-log-save-button"));
    await waitFor(async () =>
      expect(await storage.readDayLogRecord("2026-06-03")).toEqual(
        expect.objectContaining({ date: "2026-06-03", isPeriod: true }),
      ),
    );
    expect((await storage.readDayLogRecord("2026-06-02")).isPeriod).toBe(false);
  });

  it("ignores a press on the day already being edited", async () => {
    const storage = await createRolloverStorage();
    const read = jest.spyOn(storage, "readDayLogRecord");
    await renderDashboard(storage, NOW, "en", 1);
    await screen.findByTestId("journal-entry-day-switch");
    const readsBefore = read.mock.calls.length;

    await fireEvent.press(entryDayRadio("today"));

    expect(read.mock.calls.length).toBe(readsBefore);
    expect(read.mock.calls.every(([date]) => date === "2026-06-03")).toBe(true);
  });

  it("saves yesterday's open draft on its date and returns the card to the new today at midnight", async () => {
    fakeDateOnly(new Date(2026, 5, 1, 23, 59, 30));
    const appState = captureAppStateHandlers();

    try {
      const storage = await createRolloverStorage();
      await render(
        <AppPreferencesTestProvider languageOverride="en">
          <DashboardScreen autosaveDebounceMs={60_000} storage={storage} />
        </AppPreferencesTestProvider>,
      );
      await screen.findByText("Mon, June 1");
      await fireEvent.press(entryDayRadio("yesterday"));
      await screen.findByText("Sun, May 31");
      await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

      jest.setSystemTime(new Date(2026, 5, 2, 0, 0, 5));
      await appState.foreground();

      await screen.findByText("Tue, June 2");
      await waitFor(() =>
        expect(entryDayRadio("today").props.accessibilityState).toEqual(
          expect.objectContaining({ checked: true }),
        ),
      );
      expect(entryDayRadio("yesterday").props.accessibilityLabel).toBe(
        "Yesterday, Mon, June 1",
      );
      expect(screen.queryByText("Sun, May 31")).toBeNull();
      expect(await storage.readDayLogRecord("2026-05-31")).toEqual(
        expect.objectContaining({ date: "2026-05-31", isPeriod: true }),
      );
      expect((await storage.readDayLogRecord("2026-06-01")).isPeriod).toBe(false);
      expect((await storage.readDayLogRecord("2026-06-02")).isPeriod).toBe(false);
    } finally {
      appState.restore();
    }
  });
});
