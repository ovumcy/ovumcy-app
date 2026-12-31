import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { createPregnancyRecord, type ContractionEntry, type ContractionSession } from "../../../models/pregnancy";
import {
  addDays,
  formatLocalDate,
  parseLocalDate,
} from "../../../services/profile-settings-policy";
import { createVolatileWebAppStorage } from "../../../storage/local/volatile-web-app-storage";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { createLocalAppStorageMock } from "../../../test/create-local-app-storage-mock";
import { getContractionTimerCopy } from "../../../i18n/contraction-timer-copy";
import { openConfirmation } from "../../confirm/open-confirmation";
import { readPregnancyEndIntent } from "../../navigation/route-intent";
import { ContractionTimerScreen } from "./ContractionTimerScreen";

const mockPush = jest.fn();

jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: jest.fn(),
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}));

jest.mock("../../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
  openLeaveConfirmation: jest.fn(),
}));

// The default-wiring smoke renders without an injected storage; the real
// appStorage is the SQLite adapter, which has no backing database under Jest,
// so the bootstrap module resolves to an empty storage mock instead.
jest.mock("../../../services/app-bootstrap-service", () => {
  const { createLocalAppStorageMock } = jest.requireActual(
    "../../../test/create-local-app-storage-mock",
  );
  return { appStorage: createLocalAppStorageMock() };
});

const mockOpenConfirmation = jest.mocked(openConfirmation);

const EDD = "2026-10-08";
const NOW = new Date(2026, 5, 1, 10, 0, 0, 0); // 2026-06-01T10:00:00 local

function activeRecord() {
  return createPregnancyRecord({
    edd: EDD,
    eddBasis: "lmp",
    lmpDate: "2026-01-01",
    startedAt: "2026-03-01",
  });
}

// `now` (Date) that makes calcGestationalAge(EDD, formatLocalDate(now))
// report `gaDays`, mirroring contraction-timer-service.test.ts's identical
// helper.
function nowForGaDays(gaDays: number): Date {
  return addDays(parseLocalDate(EDD)!, gaDays - 280);
}

function entry(startedAt: string, durationSeconds = 60): ContractionEntry {
  return { startedAt, durationSeconds };
}

function contractionSession(overrides: Partial<ContractionSession> = {}): ContractionSession {
  return {
    id: "contraction_seed",
    date: "2026-06-01",
    startedAt: NOW.toISOString(),
    contractions: [],
    ...overrides,
  };
}

// 13 contractions ending exactly at `now`, 5 minutes apart, 60s each --
// satisfies matches511Pattern at `now` (see contraction-timer-service.test.ts
// for the exhaustive boundary matrix; this only needs one known-good shape).
function build511MatchingContractions(now: Date): ContractionEntry[] {
  const nowMs = now.getTime();
  return Array.from({ length: 13 }, (_, indexFromEnd) => {
    const index = 12 - indexFromEnd;
    return entry(new Date(nowMs - index * 5 * 60_000).toISOString(), 60);
  });
}

async function renderScreen(storage = createLocalAppStorageMock(), now = NOW) {
  return await render(
    <AppPreferencesTestProvider languageOverride="en">
      <ContractionTimerScreen now={now} storage={storage} />
    </AppPreferencesTestProvider>,
  );
}

describe("ContractionTimerScreen", () => {
  afterEach(() => {
    mockOpenConfirmation.mockReset();
    mockPush.mockReset();
  });

  it("shows a neutral not-accessible body with no active pregnancy", async () => {
    await renderScreen(
      createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
      }),
    );

    expect(await screen.findByTestId("contraction-timer-not-accessible")).toBeTruthy();
    expect(screen.queryByTestId("contraction-timer-toggle-button")).toBeNull();
    expect(screen.getByTestId("contraction-timer-disclaimer")).toBeTruthy();
  });

  it("shows a neutral not-accessible body for an ended pregnancy", async () => {
    const ended = {
      ...activeRecord(),
      status: "ended" as const,
      endedAt: "2026-05-01",
      endReason: "birth" as const,
      modeOfDelivery: "vaginal" as const,
    };
    await renderScreen(
      createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(ended),
      }),
    );

    expect(await screen.findByTestId("contraction-timer-not-accessible")).toBeTruthy();
  });

  it("renders the toggle, education line, birth CTA, and disclaimer for any active pregnancy", async () => {
    await renderScreen(
      createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      }),
    );

    expect(await screen.findByTestId("contraction-timer-toggle-button")).toBeTruthy();
    expect(screen.getByTestId("contraction-timer-education-line")).toBeTruthy();
    expect(screen.getByTestId("contraction-timer-birth-cta")).toBeTruthy();
    expect(screen.getByTestId("contraction-timer-disclaimer")).toBeTruthy();
    expect(screen.getByTestId("contraction-timer-toggle-label").props.children).toBe(
      "Contraction started",
    );
  });

  it("starts and stops a contraction via the toggle, persisting it with a duration", async () => {
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
    });
    await renderScreen(storage);

    const toggle = await screen.findByTestId("contraction-timer-toggle-button");
    await fireEvent.press(toggle);
    expect(screen.getByTestId("contraction-timer-toggle-label").props.children).toBe(
      "Contraction ended",
    );
    expect(screen.getByTestId("contraction-timer-elapsed")).toBeTruthy();

    await fireEvent.press(toggle);

    await waitFor(() => {
      expect(storage.writeContractionSession).toHaveBeenCalledWith(
        expect.objectContaining({
          contractions: [expect.objectContaining({ durationSeconds: expect.any(Number) })],
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("contraction-timer-toggle-label").props.children).toBe(
        "Contraction started",
      );
    });
    expect(screen.queryByTestId("contraction-timer-elapsed")).toBeNull();
  });

  it("renders this session's rows and the window summary from seeded view-data", async () => {
    const seeded = contractionSession({
      id: "contraction_current",
      startedAt: new Date(NOW.getTime() - 10 * 60_000).toISOString(),
      contractions: [
        entry(new Date(NOW.getTime() - 10 * 60_000).toISOString(), 45),
        entry(new Date(NOW.getTime() - 5 * 60_000).toISOString(), 50),
      ],
    });
    await renderScreen(
      createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        listContractionSessions: jest.fn().mockResolvedValue([seeded]),
      }),
    );

    await screen.findByTestId("contraction-timer-rows");
    expect(screen.queryByTestId("contraction-timer-rows-empty")).toBeNull();
    expect(screen.getByTestId("contraction-timer-window-count").props.children).toBe(
      "Contractions: 2",
    );
    expect(screen.getByTestId("contraction-timer-window-avg-duration")).toBeTruthy();
    expect(screen.getByTestId("contraction-timer-window-avg-interval")).toBeTruthy();
  });

  it("renders the calmer (non-prominent) education presentation without a matching 5-1-1 pattern", async () => {
    await renderScreen(
      createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      }),
    );

    await screen.findByTestId("contraction-timer-education-wrap");
    expect(screen.queryByTestId("contraction-timer-education-wrap-prominent")).toBeNull();
  });

  it("renders the visually elevated education presentation when the 5-1-1 pattern matches, with the same routine wording", async () => {
    // Anchored at term (38+0, >=37) so this exercises the routine_511
    // variant specifically -- see the "GA-aware contraction education" suite
    // below for the preterm variant.
    const termNow = nowForGaDays(38 * 7);
    const matching = contractionSession({
      id: "contraction_matching",
      startedAt: new Date(termNow.getTime() - 65 * 60_000).toISOString(),
      contractions: build511MatchingContractions(termNow),
    });
    await renderScreen(
      createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        listContractionSessions: jest.fn().mockResolvedValue([matching]),
      }),
      termNow,
    );

    const wrap = await screen.findByTestId("contraction-timer-education-wrap-prominent");
    expect(wrap).toBeTruthy();
    expect(screen.getByTestId("contraction-timer-education-line").props.children).toMatch(
      /common guideline/i,
    );
  });

  it("navigates to the end-of-pregnancy birth hand-off from the 'I gave birth' button", async () => {
    await renderScreen(
      createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      }),
    );

    const cta = await screen.findByTestId("contraction-timer-birth-cta");
    await fireEvent.press(cta);
    expect(mockPush).toHaveBeenCalledWith("/pregnancy-end");
    expect(readPregnancyEndIntent()).toBe("birth");
  });

  it("keeps the current session when the discard confirm is dismissed", async () => {
    mockOpenConfirmation.mockResolvedValue(false);
    const seeded = contractionSession({
      id: "contraction_keep",
      contractions: [entry(NOW.toISOString(), 50)],
    });
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      listContractionSessions: jest.fn().mockResolvedValue([seeded]),
    });
    await renderScreen(storage);

    await screen.findByTestId(`contraction-timer-row-${NOW.toISOString()}`);
    await fireEvent.press(screen.getByTestId("contraction-timer-discard-button"));

    await waitFor(() => {
      expect(mockOpenConfirmation).toHaveBeenCalled();
    });
    expect(storage.deleteContractionSession).not.toHaveBeenCalled();
    expect(screen.getByTestId(`contraction-timer-row-${NOW.toISOString()}`)).toBeTruthy();
  });

  it("discards the current session's persisted data after an explicit confirm", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const seeded = contractionSession({
      id: "contraction_discard",
      contractions: [entry(NOW.toISOString(), 50)],
    });
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      listContractionSessions: jest.fn().mockResolvedValue([seeded]),
    });
    await renderScreen(storage);

    await screen.findByTestId(`contraction-timer-row-${NOW.toISOString()}`);
    await fireEvent.press(screen.getByTestId("contraction-timer-discard-button"));

    await waitFor(() => {
      expect(storage.writeContractionSession).toHaveBeenCalledWith(
        expect.objectContaining({ id: "contraction_discard", contractions: [] }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("contraction-timer-rows-empty")).toBeTruthy();
    });
  });

  it("finishing a session clears the active rows without deleting the already-saved data", async () => {
    const seeded = contractionSession({
      id: "contraction_finish",
      contractions: [entry(NOW.toISOString(), 50)],
    });
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      listContractionSessions: jest.fn().mockResolvedValue([seeded]),
    });
    await renderScreen(storage);

    await screen.findByTestId(`contraction-timer-row-${NOW.toISOString()}`);
    await fireEvent.press(screen.getByTestId("contraction-timer-finish-button"));

    expect(storage.deleteContractionSession).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("contraction-timer-rows-empty")).toBeTruthy();
    });
    // The finished session moves into history rather than being lost.
    await waitFor(() => {
      expect(screen.getByTestId("contraction-timer-history-row-contraction_finish")).toBeTruthy();
    });
  });

  it("lists no session of an earlier pregnancy, on opening or after a change", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const at = (id: string, startedAt: Date) =>
      contractionSession({
        id,
        date: formatLocalDate(startedAt),
        startedAt: startedAt.toISOString(),
        contractions: [entry(startedAt.toISOString(), 40)],
      });
    const storage = createVolatileWebAppStorage();
    await storage.writePregnancyRecord({
      ...activeRecord(),
      id: "pregnancy_lost",
      edd: "2026-07-20",
      lmpDate: "2025-10-13",
      status: "ended",
      endedAt: "2026-01-03",
      endReason: "loss",
    });
    await storage.writePregnancyRecord(activeRecord());
    await storage.writeContractionSession(at("contraction_lost", new Date(2026, 0, 2, 9)));
    await storage.writeContractionSession(at("contraction_first", new Date(2026, 4, 20, 9)));
    await storage.writeContractionSession(at("contraction_second", new Date(2026, 4, 25, 9)));
    await renderScreen(storage);

    expect(await screen.findByTestId("contraction-timer-history-row-contraction_first")).toBeTruthy();
    expect(screen.queryByTestId("contraction-timer-history-row-contraction_lost")).toBeNull();

    await fireEvent.press(
      screen.getByTestId("contraction-timer-history-delete-contraction_second"),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("contraction-timer-history-row-contraction_second")).toBeNull(),
    );
    expect(screen.getByTestId("contraction-timer-history-row-contraction_first")).toBeTruthy();
    expect(screen.queryByTestId("contraction-timer-history-row-contraction_lost")).toBeNull();
  });

  it("deletes a past session from history after an explicit confirm", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const past = contractionSession({
      id: "contraction_past",
      startedAt: new Date(NOW.getTime() - 5 * 60 * 60_000).toISOString(),
      contractions: [entry(new Date(NOW.getTime() - 5 * 60 * 60_000).toISOString(), 40)],
    });
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      listContractionSessions: jest.fn().mockResolvedValue([past]),
    });
    await renderScreen(storage);

    const deleteButton = await screen.findByTestId("contraction-timer-history-delete-contraction_past");
    await fireEvent.press(deleteButton);

    await waitFor(() => {
      expect(storage.deleteContractionSession).toHaveBeenCalledWith("contraction_past");
    });
  });

  describe("GA-aware contraction education (CHANGE 1)", () => {
    it("shows the preterm notice before week 37", async () => {
      await renderScreen(
        createLocalAppStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        }),
        nowForGaDays(36 * 7 + 6),
      );

      await screen.findByTestId("contraction-timer-education-line");
      expect(screen.getByTestId("contraction-timer-education-line").props.children).toMatch(
        /preterm labour/i,
      );
    });

    it("shows the routine 5-1-1 guideline from week 37", async () => {
      await renderScreen(
        createLocalAppStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        }),
        nowForGaDays(37 * 7),
      );

      await screen.findByTestId("contraction-timer-education-line");
      expect(screen.getByTestId("contraction-timer-education-line").props.children).toMatch(
        /common guideline/i,
      );
    });
  });

  describe("birth CTA visibility (CHANGE 2, week-20 loss-taxonomy gate)", () => {
    it("hides the birth CTA at 19+6", async () => {
      await renderScreen(
        createLocalAppStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        }),
        nowForGaDays(19 * 7 + 6),
      );

      // The timer itself stays fully usable -- only the CTA is gated.
      await screen.findByTestId("contraction-timer-toggle-button");
      expect(screen.queryByTestId("contraction-timer-birth-cta")).toBeNull();
    });

    it("shows the birth CTA at 20+0", async () => {
      await renderScreen(
        createLocalAppStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        }),
        nowForGaDays(20 * 7),
      );

      expect(await screen.findByTestId("contraction-timer-birth-cta")).toBeTruthy();
    });

    it("keeps the birth CTA visible at week 38, unchanged", async () => {
      await renderScreen(
        createLocalAppStorageMock({
          readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        }),
        nowForGaDays(38 * 7),
      );

      expect(await screen.findByTestId("contraction-timer-birth-cta")).toBeTruthy();
    });
  });
});

describe("failure paths", () => {
  it("surfaces a failed finish and a failed history delete", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      writeContractionSession: jest.fn().mockRejectedValue(new Error("busy")),
      listContractionSessions: jest.fn().mockResolvedValue([
        {
          id: "contraction_hist",
          date: "2026-05-20",
          startedAt: "2026-05-20T09:00:00.000Z",
          contractions: [entry("2026-05-20T09:00:00.000Z", 40)],
        },
      ]),
      deleteContractionSession: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await renderScreen(storage);

    await fireEvent.press(await screen.findByTestId("contraction-timer-toggle-button"));
    await fireEvent.press(screen.getByTestId("contraction-timer-toggle-button"));
    expect(
      await screen.findByText(
        getContractionTimerCopy("en").counter.saveFailedStatus,
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId("contraction-timer-finish-button"));

    await fireEvent.press(
      screen.getByTestId("contraction-timer-history-delete-contraction_hist"),
    );
    expect(
      await screen.findByText(
        getContractionTimerCopy("en").history.deleteFailedStatus,
      ),
    ).toBeTruthy();
  });

  it("covers the guard rails: idle finish/discard, live tick, declined confirms, mid-load unmount", async () => {
    jest.useFakeTimers();
    try {
      mockOpenConfirmation.mockResolvedValue(false);
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        listContractionSessions: jest.fn().mockResolvedValue([
          {
            id: "contraction_hist",
            date: "2026-05-20",
            startedAt: "2026-05-20T09:00:00.000Z",
            contractions: [entry("2026-05-20T09:00:00.000Z", 40)],
          },
        ]),
      });
      await renderScreen(storage);

      await fireEvent.press(await screen.findByTestId("contraction-timer-finish-button"));
      await fireEvent.press(screen.getByTestId("contraction-timer-discard-button"));

      await fireEvent.press(screen.getByTestId("contraction-timer-toggle-button"));
      await act(async () => {
        jest.advanceTimersByTime(31_000);
      });

      await fireEvent.press(screen.getByTestId("contraction-timer-discard-button"));
      await fireEvent.press(
        screen.getByTestId("contraction-timer-history-delete-contraction_hist"),
      );
      await act(async () => {});
      expect(storage.deleteContractionSession).not.toHaveBeenCalled();
      expect(storage.writeContractionSession).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("unmounts cleanly while the initial load is still in flight", async () => {
    let resolvePregnancy: (value: unknown) => void = () => {};
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockReturnValue(
        new Promise((resolve) => {
          resolvePregnancy = resolve;
        }),
      ),
    });
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    const view = await renderScreen(storage);
    // The load is genuinely mid-flight: the read was issued and left pending.
    expect(storage.readActivePregnancy).toHaveBeenCalledTimes(1);

    const container = view.container;

    await expect(view.unmount()).resolves.toBeUndefined();
    resolvePregnancy(activeRecord());
    await act(async () => {});

    // The load resolves onto a torn-down tree: nothing is rendered and React
    // reports no error.
    expect(container.children).toHaveLength(0);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("appends a stop to the same resumed session while it is within the session bounds", async () => {
    // Anchored to the real clock: the stop handlers timestamp with `new
    // Date()`, so only a session seeded relative to the wall clock can stay
    // inside its own 24h span at stop time (the fixed-date suites above all
    // exercise the roll-over path instead).
    const realNow = new Date();
    const seeded = contractionSession({
      id: "contraction_live",
      date: formatLocalDate(realNow),
      startedAt: new Date(realNow.getTime() - 30 * 60_000).toISOString(),
      contractions: [
        entry(new Date(realNow.getTime() - 20 * 60_000).toISOString(), 60),
      ],
    });
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      listContractionSessions: jest.fn().mockResolvedValue([seeded]),
    });
    await renderScreen(storage, realNow);

    const toggle = await screen.findByTestId("contraction-timer-toggle-button");
    await fireEvent.press(toggle);
    await fireEvent.press(toggle);

    await waitFor(() => {
      expect(storage.writeContractionSession).toHaveBeenCalledWith(
        expect.objectContaining({ id: "contraction_live" }),
      );
    });
    // Same session id: the stop appended rather than rolling over, so the
    // resumed session never shows up in the history block below.
    expect(
      screen.queryByTestId("contraction-timer-history-row-contraction_live"),
    ).toBeNull();
  });

  it("surfaces a failed discard of the current session", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const seeded = contractionSession({
      id: "contraction_discard_fail",
      contractions: [entry(NOW.toISOString(), 50)],
    });
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
      listContractionSessions: jest.fn().mockResolvedValue([seeded]),
      writeContractionSession: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await renderScreen(storage);

    await fireEvent.press(await screen.findByTestId("contraction-timer-discard-button"));

    expect(
      await screen.findByText(
        getContractionTimerCopy("en").counter.discardFailedStatus,
      ),
    ).toBeTruthy();
  });

  it("renders with default wiring when no storage or clock is injected", async () => {
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <ContractionTimerScreen />
      </AppPreferencesTestProvider>,
    );

    expect(
      await screen.findByTestId("contraction-timer-not-accessible"),
    ).toBeTruthy();
  });

});
