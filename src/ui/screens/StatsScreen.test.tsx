import * as React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";

import { createEmptyDayLogRecord } from "../../models/day-log";
import * as entitlementTokenGateService from "../../services/entitlement-token-gate-service";
import { createLocalAppStorageMock } from "../../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { mockWindowWidth } from "../../test/press-and-window";
import type { StatsViewData } from "../../services/stats-view-service";
import { lightColors } from "../theme/tokens";
import { StatsScreen } from "./StatsScreen";
import { StatsOverviewCompletedCycleListSection } from "./stats/StatsOverviewCompletedCycleListSection";
import { StatsOverviewExtendedReportsSection } from "./stats/StatsOverviewExtendedReportsSection";
import { createStatsOverviewStyles } from "./stats/stats-overview-styles";

describe("cycle history 'no shift' tag", () => {
  const styles = createStatsOverviewStyles(lightColors);
  const row = {
    key: "2026-03-23",
    title: "Started Mar 23",
    cycleLengthLabel: "Cycle 28 d",
    periodLengthLabel: "Period 5 d",
  };
  const tagged = { noShiftTag: "no shift", noShiftLabel: "No confirmed shift." };
  const viewData = (withTag: boolean) =>
    ({
      completedCycleList: {
        title: "Recent cycles",
        subtitle: "Latest",
        ...(withTag ? { noShiftNote: "Note on the tag." } : {}),
        rows: [{ ...row, ...(withTag ? tagged : {}) }],
      },
      extendedReports: {
        title: "Extended reports",
        subtitle: "Compare",
        summary: "Summary",
        ...(withTag ? { noShiftNote: "Note on the tag." } : {}),
        rows: [
          { ...row, comparisonLabel: "Longer", ...(withTag ? tagged : {}) },
        ],
      },
    }) as unknown as StatsViewData;

  it.each([
    ["free list", StatsOverviewCompletedCycleListSection],
    ["extended reports", StatsOverviewExtendedReportsSection],
  ])("renders the tag, its spoken sentence and the note (%s)", async (_, Section) => {
    await render(<Section styles={styles} viewData={viewData(true)} />);
    expect(screen.getByText("no shift")).toBeTruthy();
    expect(screen.getByText("Note on the tag.")).toBeTruthy();
    expect(screen.getByLabelText(/No confirmed shift\.$/)).toBeTruthy();
  });

  it.each([
    ["free list", StatsOverviewCompletedCycleListSection],
    ["extended reports", StatsOverviewExtendedReportsSection],
  ])("renders neither without a tagged row (%s)", async (_, Section) => {
    await render(<Section styles={styles} viewData={viewData(false)} />);
    expect(screen.queryByText("no shift")).toBeNull();
    expect(screen.queryByText("Note on the tag.")).toBeNull();
  });
});

const mockUseEffect = React.useEffect;
const mockPush = jest.fn();

jest.mock("expo-router", () => {
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      mockUseEffect(effect, [effect]);
    },
    useRouter: () => ({
      push: mockPush,
    }),
  };
});

function createStorageMock(overrides = {}) {
  return createLocalAppStorageMock({
    readProfileRecord: jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-01-17",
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
    readOnboardingRecord: jest.fn().mockResolvedValue({
      lastPeriodStart: "2026-01-17",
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

describe("StatsScreen", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockPush.mockReset();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("renders the empty-state hero until two completed cycles exist", async () => {
    const storage = createStorageMock();

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen
          now={new Date(2026, 2, 17)}
          storage={storage}
        />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-empty-hero");
    expect(screen.getByTestId("stats-empty-hero")).toBeTruthy();
    expect(screen.getByTestId("stats-screen-title").props.children).toBe("Insights");
    expect(screen.getByText("Cycle length")).toBeTruthy();
    expect(screen.getByText("Cycle 0 of 3 completed")).toBeTruthy();
  });

  it("renders the persistent not-medical-advice prediction disclaimer in the empty state (web parity)", async () => {
    const storage = createStorageMock();

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen
          now={new Date(2026, 2, 17)}
          storage={storage}
        />
      </AppPreferencesTestProvider>,
    );

    const disclaimer = await screen.findByTestId("stats-prediction-disclaimer");
    expect(disclaimer.props.children).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
  });

  it("keeps the header, theme switch and disclaimer on a wide window", async () => {
    const spy = mockWindowWidth(1280);

    try {
      await render(
        <AppPreferencesTestProvider>
          <StatsScreen now={new Date(2026, 2, 17)} storage={createStorageMock()} />
        </AppPreferencesTestProvider>,
      );

      expect(await screen.findByTestId("stats-prediction-disclaimer")).toBeTruthy();
      expect(screen.getByTestId("stats-theme-toggle")).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it("routes back to logging from the empty-state CTA", async () => {
    const storage = createStorageMock();

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen
          now={new Date(2026, 2, 17)}
          storage={storage}
        />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-empty-primary-action");
    await fireEvent.press(screen.getByTestId("stats-empty-primary-action"));

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/(tabs)/dashboard"),
    );
  });

  it("renders stats v2 sections after local history is available", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-01-17",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: true,
        unpredictableCycle: false,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: true,
        temperatureUnit: "c",
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: "en",
        themeOverride: "light",
      }),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        {
          ...createEmptyDayLogRecord("2025-12-20"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2025-12-21"),
          symptomIDs: ["cramps"],
          mood: 3,
        },
        {
          ...createEmptyDayLogRecord("2026-01-17"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2026-01-18"),
          symptomIDs: ["cramps"],
          mood: 2,
        },
        {
          ...createEmptyDayLogRecord("2026-02-14"),
          isPeriod: true,
          cycleStart: true,
          cycleFactorKeys: ["stress"],
        },
        {
          ...createEmptyDayLogRecord("2026-02-15"),
          symptomIDs: ["cramps"],
          mood: 4,
          cycleFactorKeys: ["travel"],
        },
        {
          // Current cycle start doubles as the first flat coverline day so a
          // full "3-over-6" shift (03-20..03-22) forms by "today".
          ...createEmptyDayLogRecord("2026-03-14"),
          isPeriod: true,
          cycleStart: true,
          bbt: 36.3,
        },
        {
          ...createEmptyDayLogRecord("2026-03-15"),
          bbt: 36.35,
          symptomIDs: ["headache"],
        },
        {
          ...createEmptyDayLogRecord("2026-03-16"),
          bbt: 36.3,
        },
        {
          ...createEmptyDayLogRecord("2026-03-17"),
          bbt: 36.4,
        },
        {
          ...createEmptyDayLogRecord("2026-03-18"),
          bbt: 36.3,
        },
        {
          ...createEmptyDayLogRecord("2026-03-19"),
          bbt: 36.35,
        },
        {
          ...createEmptyDayLogRecord("2026-03-20"),
          bbt: 36.6,
        },
        {
          ...createEmptyDayLogRecord("2026-03-21"),
          bbt: 36.65,
        },
        {
          ...createEmptyDayLogRecord("2026-03-22"),
          bbt: 36.7,
        },
        {
          // Fever-range: charted in brackets, left out of the shift check.
          ...createEmptyDayLogRecord("2026-03-23"),
          bbt: 38.2,
        },
      ]),
    });

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen
          now={new Date(2026, 2, 23)}
          storage={storage}
        />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-trend-section");
    expect(screen.getByTestId("stats-trend-section")).toBeTruthy();
    expect(screen.getByTestId("stats-prediction-disclaimer").props.children).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
    expect(screen.getByTestId("stats-symptom-frequency")).toBeTruthy();
    expect(screen.getByTestId("stats-last-cycle-symptoms")).toBeTruthy();
    expect(screen.getByTestId("stats-phase-mood")).toBeTruthy();
    expect(screen.getByTestId("stats-bbt-trend")).toBeTruthy();
    // Free-tier baseline: the coverline + probable-ovulation caption surface
    // once a sustained shift is confirmed, without any premium entitlement.
    expect(
      screen.getByTestId("stats-bbt-probable-ovulation").props.children,
    ).toContain("Probable ovulation");
    expect(screen.getByTestId("stats-bbt-shift-rule").props.children).toContain(
      "standard rule",
    );
    await fireEvent.press(screen.getByTestId("stats-bbt-table-toggle"));
    expect(await screen.findByText("[38.20 °C]")).toBeTruthy();
    expect(screen.getByLabelText(/\[38\.2 °C\] \(outside the detection range\)/)).toBeTruthy();
    expect(screen.getByTestId("stats-bbt-excluded-note").props.children).toContain(
      "below 35 °C or above 37.8 °C",
    );
    expect(screen.getByTestId("stats-factor-context")).toBeTruthy();
    expect(screen.getByLabelText(/Cycle length/)).toBeTruthy();
    expect(screen.getByLabelText(/Prediction reliability\. Variable pattern\./)).toBeTruthy();
  });

  it("renders the advanced premium insights block when managed premium is active", async () => {
    const syncSecretStore = createSyncSecretStoreMock({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      deviceSecretHex: "bb",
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
    // A fresh Response per call: the managed premium resolution now probes the
    // session (buildEntitlementTokenGate -> getSession) before the billing
    // fetch, and a Response body can only be read once. This URL-agnostic
    // billing payload fails session-view validation, so the token gate resolves
    // to undefined and advancedInsights comes from the billing snapshot boolean
    // (the fail-to-snapshot path) exactly as before.
    global.fetch = jest.fn(
      async () =>
        new Response(
          JSON.stringify({
            premium_features: {
              advanced_fertility: true,
              advanced_insights: true,
              doctor_pdf: true,
              extended_reports: true,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
    ) as unknown as typeof global.fetch;

    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-03-28",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: false,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: true,
        temperatureUnit: "c",
        trackCervicalMucus: true,
        hideSexChip: false,
        languageOverride: "en",
        themeOverride: "light",
      }),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        {
          ...createEmptyDayLogRecord("2025-10-01"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2025-10-14"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2025-10-11"),
          symptomIDs: ["headache"],
        },
        {
          ...createEmptyDayLogRecord("2025-10-29"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2025-11-12"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2025-11-08"),
          symptomIDs: ["headache"],
        },
        {
          ...createEmptyDayLogRecord("2025-11-26"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2025-12-10"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2025-12-06"),
          symptomIDs: ["headache"],
        },
        {
          ...createEmptyDayLogRecord("2025-12-24"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2026-01-08"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2026-01-21"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2026-02-04"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2026-02-18"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2026-03-12"),
          cervicalMucus: "eggwhite",
          lhTest: "peak",
        },
        {
          ...createEmptyDayLogRecord("2026-03-28"),
          isPeriod: true,
          cycleStart: true,
        },
        {
          ...createEmptyDayLogRecord("2026-03-29"),
          bbt: 36.3,
        },
        {
          ...createEmptyDayLogRecord("2026-03-30"),
          bbt: 36.32,
        },
        {
          ...createEmptyDayLogRecord("2026-03-31"),
          bbt: 36.34,
        },
        {
          ...createEmptyDayLogRecord("2026-04-01"),
          bbt: 36.57,
        },
        {
          ...createEmptyDayLogRecord("2026-04-02"),
          bbt: 36.6,
        },
        {
          ...createEmptyDayLogRecord("2026-04-03"),
          bbt: 36.63,
        },
      ]),
    });

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen
          now={new Date(2026, 3, 4)}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-advanced-insights");
    expect(screen.getByTestId("stats-personal-forecasts")).toBeTruthy();
    expect(screen.getByText("Personal forecasts")).toBeTruthy();
    expect(screen.getAllByText("Headache").length).toBeGreaterThan(0);
    expect(screen.getByTestId("stats-advanced-fertility")).toBeTruthy();
    expect(screen.getByText("Advanced fertility")).toBeTruthy();
    expect(screen.getByText("Observed luteal phase")).toBeTruthy();
    expect(screen.getByTestId("stats-advanced-insights")).toBeTruthy();
    expect(screen.getByText("Advanced insights")).toBeTruthy();
    expect(screen.getByText("Weighted average")).toBeTruthy();
    expect(screen.getByTestId("stats-extended-reports")).toBeTruthy();
    expect(screen.getByText("Extended reports")).toBeTruthy();

    // Every premium insight panel is a title, a figure, and a qualifier laid
    // out as separate text nodes; they are announced as one sentence so the
    // figure never arrives without the thing it measures.
    expect(
      within(screen.getByTestId("stats-advanced-fertility")).getByLabelText(
        /^Observed luteal phase\. /,
      ),
    ).toBeTruthy();
  });

  it("renders the free completed-cycle list with accessibility labels and no premium", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-02-26",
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
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-02-26"), isPeriod: true, cycleStart: true },
      ]),
    });

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen now={new Date(2026, 2, 8)} storage={storage} />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-completed-cycle-list");
    expect(screen.getByTestId("stats-extended-reports-lock")).toBeTruthy();
    expect(screen.queryByTestId("stats-extended-reports")).toBeNull();
    const rows = screen.getAllByTestId("stats-completed-cycle-row");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.props.accessibilityLabel).toContain("Cycle 28 d");
    expect(screen.queryByText(/usual pattern/)).toBeNull();
  });

  it("renders the completed-cycle list under the locked empty state at two cycles", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-01-29",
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
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
      ]),
    });

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen now={new Date(2026, 1, 8)} storage={storage} />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-empty-hero");
    expect(screen.getByTestId("stats-completed-cycle-list")).toBeTruthy();
    expect(screen.getAllByTestId("stats-completed-cycle-row")).toHaveLength(2);
    expect(screen.queryByTestId("stats-extended-reports-lock")).toBeNull();
  });

  it("renders the free history statements with and without a detail line", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-03-26",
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
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        ...["2026-01-01", "2026-01-29", "2026-02-26", "2026-03-26"].map((date) => ({
          ...createEmptyDayLogRecord(date),
          isPeriod: true,
          cycleStart: true,
        })),
        ...["2026-01-20", "2026-02-17", "2026-03-17"].map((date) => ({
          ...createEmptyDayLogRecord(date),
          symptomIDs: ["headache"],
        })),
      ]),
    });

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen now={new Date(2026, 3, 5)} storage={storage} />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-history-statements");
    const items = screen.getAllByTestId("stats-history-statement");
    expect(items).toHaveLength(2);
    expect(items[0]?.props.accessibilityLabel).toBe(
      "Your cycle length has stayed steady across 3 completed cycles.",
    );
    expect(items[1]?.props.accessibilityLabel).toContain(
      "Headache. Logged in 3 of 3 recorded phases.",
    );
    expect(screen.getByText(/🤕 .*Headache/)).toBeTruthy();
  });

  describe("logged sex by cycle day", () => {
    const periodStarts = ["2026-01-01", "2026-01-29", "2026-02-26", "2026-03-26"].map((date) => ({
      ...createEmptyDayLogRecord(date),
      isPeriod: true,
      cycleStart: true,
    }));
    const sexDays = [
      { ...createEmptyDayLogRecord("2026-01-03"), sexActivity: "protected" as const },
      { ...createEmptyDayLogRecord("2026-02-08"), sexActivity: "unprotected" as const },
      { ...createEmptyDayLogRecord("2026-03-01"), sexActivity: "protected" as const },
    ];
    const renderWith = async (records: ReturnType<typeof createEmptyDayLogRecord>[]) => {
      await render(
        <AppPreferencesTestProvider>
          <StatsScreen
            now={new Date(2026, 3, 5)}
            storage={createStorageMock({
              listDayLogRecordsInRange: jest.fn().mockResolvedValue(records),
            })}
          />
        </AppPreferencesTestProvider>,
      );
      await screen.findByTestId("stats-sex-activity");
    };

    it("renders the buckets with composed accessibility labels", async () => {
      await renderWith([...periodStarts, ...sexDays]);
      expect(screen.getByText("Logged sex by cycle day")).toBeTruthy();
      expect(screen.getByTestId("stats-sex-activity-bucket-days-1").props.accessibilityLabel).toBe(
        "Days 1–7. 67%. 2 days. Protected: 2 · Unprotected: 0",
      );
      expect(screen.getByTestId("stats-sex-activity-bucket-days-8").props.accessibilityLabel).toBe(
        "Days 8–14. 33%. 1 day. Protected: 0 · Unprotected: 1",
      );
    });

    it("renders no panel while sex tracking is hidden", async () => {
      await render(
        <AppPreferencesTestProvider>
          <StatsScreen
            now={new Date(2026, 3, 5)}
            storage={createStorageMock({
              readProfileRecord: jest.fn().mockResolvedValue({
                lastPeriodStart: "2026-03-26",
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
                hideSexChip: true,
                languageOverride: "en",
                themeOverride: "light",
              }),
              listDayLogRecordsInRange: jest.fn().mockResolvedValue([...periodStarts, ...sexDays]),
            })}
          />
        </AppPreferencesTestProvider>,
      );
      await screen.findByTestId("stats-history-statements");
      expect(screen.queryByTestId("stats-sex-activity")).toBeNull();
    });

    it("renders the empty state below the minimum logged days", async () => {
      await renderWith([...periodStarts, sexDays[0]!]);
      expect(
        screen.getByText(
          "Not enough logged data yet: this view needs a few completed cycles with sex days marked.",
        ),
      ).toBeTruthy();
      expect(screen.queryByTestId("stats-sex-activity-bucket-days-1")).toBeNull();
    });
  });

  it("renders the fertile current-phase card (web resolveCyclePhase parity)", async () => {
    // Two completed 28-day cycles (2026-01-01 -> 2026-01-29 -> 2026-02-26)
    // clear the insights gate. "now" = 2026-03-08 is cycle day 11 of the
    // ongoing cycle anchored on 2026-02-26: ovulation falls on day 14
    // (2026-03-11), so day 11 sits inside the fertility window but is not
    // the ovulation day itself -> "fertile".
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-02-26",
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
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-02-26"), isPeriod: true, cycleStart: true },
      ]),
    });

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen
          now={new Date(2026, 2, 8)}
          storage={storage}
        />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-trend-section");
    expect(screen.getAllByLabelText(/Phase · estimate\. ✨ Fertile/)).toHaveLength(1);
  });

  it("renders premium lock cards (never silent-hides) and wires the CTA to backup-sync once insights unlock", async () => {
    // Same two-completed-cycle fixture as the fertile-phase case above; no
    // syncSecretStore is passed, so every managed premium feature stays
    // false and every premium section must render as a locked card instead
    // of disappearing.
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-02-26",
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
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-02-26"), isPeriod: true, cycleStart: true },
      ]),
    });

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen now={new Date(2026, 2, 8)} storage={storage} />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-advanced-insights-lock");
    expect(screen.getByTestId("stats-advanced-fertility-lock")).toBeTruthy();
    expect(screen.getByTestId("stats-extended-reports-lock")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("stats-extended-reports-lock"));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/backup-sync"));
  });

  it("shows the pregnancy-pause hint once insights unlock, after a positive pregnancy test", async () => {
    const storage = createStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-02-26",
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
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-02-26"), isPeriod: true, cycleStart: true },
        {
          ...createEmptyDayLogRecord("2026-03-01"),
          pregnancyTest: "positive",
        },
      ]),
    });

    await render(
      <AppPreferencesTestProvider>
        <StatsScreen now={new Date(2026, 2, 8)} storage={storage} />
      </AppPreferencesTestProvider>,
    );

    await screen.findByTestId("stats-trend-section");
    expect(
      screen.getByText(
        "Cycle predictions are paused after a positive pregnancy test. Log a new period to resume them.",
      ),
    ).toBeTruthy();
  });

  describe("managed premium resolution", () => {
    function createManagedSecretStore() {
      return createSyncSecretStoreMock({
        device: {
          deviceID: "device-1",
          deviceLabel: "Pixel 7",
          createdAt: "2026-03-19T08:15:00.000Z",
        },
        masterKeyHex: "aa",
        deviceSecretHex: "bb",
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
    }

    afterEach(() => {
      jest.restoreAllMocks();
      jest.useRealTimers();
    });

    it("renders local stats while the managed premium fetch is still pending", async () => {
      jest
        .spyOn(entitlementTokenGateService, "buildEntitlementTokenGate")
        .mockResolvedValue(undefined);
      global.fetch = jest.fn(
        () => new Promise<Response>(() => {}),
      ) as unknown as typeof global.fetch;

      await render(
        <AppPreferencesTestProvider>
          <StatsScreen
            now={new Date(2026, 2, 17)}
            storage={createStorageMock()}
            syncSecretStore={createManagedSecretStore()}
          />
        </AppPreferencesTestProvider>,
      );

      expect(await screen.findByTestId("stats-empty-hero")).toBeTruthy();
      expect(global.fetch).toHaveBeenCalled();
    });

    it("reads the token-gate clock on every focus pass, not once at mount", async () => {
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
      const mountedAt = new Date(2026, 2, 17, 9, 0, 0);
      jest.setSystemTime(mountedAt);
      const gateSpy = jest
        .spyOn(entitlementTokenGateService, "buildEntitlementTokenGate")
        .mockResolvedValue(undefined);
      global.fetch = jest.fn(
        () => new Promise<Response>(() => {}),
      ) as unknown as typeof global.fetch;
      const syncSecretStore = createManagedSecretStore();

      const view = await render(
        <AppPreferencesTestProvider>
          <StatsScreen storage={createStorageMock()} syncSecretStore={syncSecretStore} />
        </AppPreferencesTestProvider>,
      );
      await waitFor(() => expect(gateSpy).toHaveBeenCalledTimes(1));
      expect(gateSpy.mock.calls[0]?.[2]).toEqual({
        nowSeconds: Math.floor(mountedAt.getTime() / 1000),
      });

      const refocusedAt = new Date(2026, 2, 17, 12, 0, 0);
      jest.setSystemTime(refocusedAt);
      await view.rerender(
        <AppPreferencesTestProvider>
          <StatsScreen storage={createStorageMock()} syncSecretStore={syncSecretStore} />
        </AppPreferencesTestProvider>,
      );

      await waitFor(() => expect(gateSpy).toHaveBeenCalledTimes(2));
      expect(gateSpy.mock.calls[1]?.[2]).toEqual({
        nowSeconds: Math.floor(refocusedAt.getTime() / 1000),
      });
    });
  });
});
