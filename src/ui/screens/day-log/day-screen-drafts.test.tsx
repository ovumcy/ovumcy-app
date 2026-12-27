import * as React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { createEmptyDayLogRecord, type DayLogRecord } from "../../../models/day-log";
import { createDefaultProfileRecord } from "../../../models/profile";
import { createVolatileWebAppStorage } from "../../../storage/local/volatile-web-app-storage";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { openConfirmation } from "../../confirm/open-confirmation";
import { CalendarScreen } from "../CalendarScreen";
import { DashboardScreen } from "../DashboardScreen";

const mockUseEffect = React.useEffect;

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockUseEffect(effect, [effect]);
  },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock("../../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
}));

const mockOpenConfirmation = jest.mocked(openConfirmation);

const TODAY = "2026-03-17";
const NOW = new Date(2026, 2, 17, 12);
const NEVER = 60_000;
const SAVE_FAILED = "Unable to save this entry. Please try again.";

type Storage = ReturnType<typeof createVolatileWebAppStorage>;

async function createStorage(): Promise<Storage> {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({
    ...createDefaultProfileRecord(),
    autoPeriodFill: false,
    languageOverride: "en",
    lastPeriodStart: "2026-02-10",
  });
  return storage;
}

let appStateHandlers: Set<(state: AppStateStatus) => void>;

async function changeAppState(state: AppStateStatus) {
  await act(async () => {
    [...appStateHandlers].forEach((handler) => handler(state));
  });
}

function notesInput() {
  return screen.getByTestId("day-log-notes-input");
}

async function renderWithProvider(element: React.ReactElement) {
  return render(
    <AppPreferencesTestProvider languageOverride="en">{element}</AppPreferencesTestProvider>,
  );
}

const screens = [
  {
    name: "Today",
    open: async (storage: Storage, autosaveDebounceMs: number) => {
      const view = await renderWithProvider(
        <DashboardScreen autosaveDebounceMs={autosaveDebounceMs} now={NOW} storage={storage} />,
      );
      await screen.findByTestId("day-log-notes-input");
      return view;
    },
    pressMark: async () => {
      await fireEvent.press(screen.getByTestId("dashboard-manual-cycle-start-button"));
    },
  },
  {
    name: "Calendar",
    open: async (storage: Storage, autosaveDebounceMs: number) => {
      const view = await renderWithProvider(
        <CalendarScreen autosaveDebounceMs={autosaveDebounceMs} now={NOW} storage={storage} />,
      );
      await fireEvent.press(
        await screen.findByTestId(/^calendar-day-(add|edit)-button$/, undefined, {
          timeout: 5_000,
        }),
      );
      await screen.findByTestId("day-log-notes-input");
      return view;
    },
    pressMark: async () => {
      // The mark lives on the day panel, so the editor is closed first, with
      // its draft still waiting.
      await fireEvent.press(screen.getByTestId("day-log-cancel-button"));
      await fireEvent.press(await screen.findByTestId("calendar-day-cycle-start-button"));
    },
  },
];

beforeEach(() => {
  mockOpenConfirmation.mockReset();
  mockOpenConfirmation.mockResolvedValue(true);
  appStateHandlers = new Set();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    const listener = handler as (state: AppStateStatus) => void;
    appStateHandlers.add(listener);
    return {
      remove: () => appStateHandlers.delete(listener),
    } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

describe.each(screens)("$name day draft", ({ open, pressMark }) => {
  it("changes only the edited field of a day another screen has written since", async () => {
    const storage = await createStorage();
    await open(storage, 1);
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord(TODAY),
      mood: 4,
      notes: "typed elsewhere",
    });

    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));

    await waitFor(() => expect(notesInput().props.value).toBe("typed elsewhere"));
    expect(await storage.readDayLogRecord(TODAY)).toEqual({
      ...createEmptyDayLogRecord(TODAY),
      isPeriod: true,
      mood: 4,
      notes: "typed elsewhere",
    });
  });

  it("keeps text typed while the reload after a save is running", async () => {
    const storage = await createStorage();
    await open(storage, 300);
    let releaseReload!: () => void;
    const reloading = new Promise<void>((resolve) => {
      releaseReload = resolve;
    });
    const readDay = storage.readDayLogRecord.bind(storage);
    let reloads = 0;
    storage.readDayLogRecord = async (date) => {
      const record = await readDay(date);
      reloads += 1;
      if (reloads === 1) {
        await reloading;
      }
      return record;
    };

    await fireEvent.changeText(notesInput(), "one");
    await waitFor(() => expect(reloads).toBe(1));
    await fireEvent.changeText(notesInput(), "one two");
    await act(async () => {
      releaseReload();
    });

    expect(notesInput().props.value).toBe("one two");
    await waitFor(async () => expect((await readDay(TODAY)).notes).toBe("one two"));
    expect(notesInput().props.value).toBe("one two");
  });

  it("stores the draft before the cycle-start question, whatever the answer", async () => {
    const storage = await createStorage();
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-10"),
      cycleStart: true,
      isPeriod: true,
    });
    await open(storage, NEVER);
    await fireEvent.changeText(notesInput(), "typed first");
    mockOpenConfirmation.mockResolvedValue(false);

    await pressMark();

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalled());
    await waitFor(async () =>
      expect(await storage.readDayLogRecord(TODAY)).toEqual({
        ...createEmptyDayLogRecord(TODAY),
        notes: "typed first",
      }),
    );
  });

  it("does not mark a cycle start when the draft cannot be stored", async () => {
    const storage = await createStorage();
    await open(storage, NEVER);
    await fireEvent.changeText(notesInput(), "typed first");
    jest.spyOn(storage, "updateDayLogs").mockRejectedValueOnce(new Error("disk full"));

    await pressMark();

    await screen.findByText(SAVE_FAILED);
    expect(await storage.readDayLogRecord(TODAY)).toEqual(createEmptyDayLogRecord(TODAY));
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-02-10");
  });

  it("marks the day and the profile as they are stored, not as the screen shows them", async () => {
    const storage = await createStorage();
    await open(storage, NEVER);
    await storage.writeProfileRecord({
      ...(await storage.readProfileRecord()),
      themeOverride: "dark",
    });
    await storage.writeDayLogRecord({ ...createEmptyDayLogRecord(TODAY), mood: 4 });

    await pressMark();

    await waitFor(async () =>
      expect(await storage.readDayLogRecord(TODAY)).toEqual(
        expect.objectContaining({ cycleStart: true, isPeriod: true, mood: 4 }),
      ),
    );
    expect(await storage.readProfileRecord()).toEqual(
      expect.objectContaining({ lastPeriodStart: "2026-02-10", themeOverride: "dark" }),
    );
  });

  it("stores the draft after a delete that failed", async () => {
    const storage = await createStorage();
    await storage.writeDayLogRecord({ ...createEmptyDayLogRecord(TODAY), mood: 4 });
    await open(storage, 300);
    await fireEvent.changeText(notesInput(), "typed first");
    jest.spyOn(storage, "updateDayLogs").mockRejectedValueOnce(new Error("disk full"));

    await fireEvent.press(screen.getByTestId("day-log-delete-button"));

    await screen.findByText("Unable to clear this entry. Please try again.");
    await waitFor(async () =>
      expect(await storage.readDayLogRecord(TODAY)).toEqual({
        ...createEmptyDayLogRecord(TODAY),
        mood: 4,
        notes: "typed first",
      }),
    );
  });

  it("drops the draft with the day it deletes", async () => {
    const storage = await createStorage();
    await storage.writeDayLogRecord({ ...createEmptyDayLogRecord(TODAY), mood: 4 });
    const view = await open(storage, NEVER);
    await fireEvent.changeText(notesInput(), "typed first");

    await fireEvent.press(screen.getByTestId("day-log-delete-button"));
    await screen.findByText("Entry removed locally.");
    await view.unmount();

    expect(await storage.readDayLogRecord(TODAY)).toEqual(createEmptyDayLogRecord(TODAY));
  });

  it("clears a draft that was never stored without asking", async () => {
    const storage = await createStorage();
    await open(storage, NEVER);
    await fireEvent.changeText(notesInput(), "typed first");

    await fireEvent.press(await screen.findByTestId("day-log-delete-button"));

    await screen.findByText("Entry removed locally.");
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
  });

  it("stores the pending draft when the app goes to the background", async () => {
    const storage = await createStorage();
    await open(storage, NEVER);
    await fireEvent.changeText(notesInput(), "typed first");

    await changeAppState("background");

    expect((await storage.readDayLogRecord(TODAY)).notes).toBe("typed first");
  });

  it("writes nothing into data that was cleared after the draft was typed", async () => {
    const storage = await createStorage();
    const view = await open(storage, NEVER);
    await fireEvent.changeText(notesInput(), "typed first");
    await storage.clearAllLocalData();

    await changeAppState("background");
    await view.unmount();

    expect((await storage.readDayLogSummary()).hasData).toBe(false);
  });
});

describe.each(screens)("$name taking the period mark off", ({ open }) => {
  const YESTERDAY = "2026-03-16";

  async function openTickedDay(fields: Partial<DayLogRecord> = {}) {
    const storage = await createStorage();
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord(TODAY),
      isPeriod: true,
      ...fields,
    });
    await open(storage, 1);
    return storage;
  }

  const pressPeriod = () => fireEvent.press(screen.getByTestId("day-log-period-toggle"));

  it("asks first when the start of the cycle goes with it", async () => {
    const storage = await openTickedDay({ flow: "heavy" });

    await pressPeriod();

    await waitFor(async () =>
      expect(await storage.readDayLogRecord(TODAY)).toEqual(createEmptyDayLogRecord(TODAY)),
    );
    expect(mockOpenConfirmation).toHaveBeenCalledTimes(1);
    expect(mockOpenConfirmation).toHaveBeenCalledWith(
      "Un-marking this day moves the start of your cycle. Your statistics will be recalculated.",
      "Yes, un-mark",
      "Cancel",
    );
  });

  it("keeps the day as it is when the question is not confirmed", async () => {
    mockOpenConfirmation.mockResolvedValue(false);
    const storage = await openTickedDay({ flow: "heavy" });

    await pressPeriod();

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(await storage.readDayLogRecord(TODAY)).toMatchObject({
      flow: "heavy",
      isPeriod: true,
    });
    expect(screen.getByTestId("day-log-flow-heavy")).toBeTruthy();
  });

  it("asks nothing when only the day itself changes", async () => {
    const storage = await createStorage();
    for (const date of ["2026-03-15", YESTERDAY, TODAY]) {
      await storage.writeDayLogRecord({ ...createEmptyDayLogRecord(date), isPeriod: true });
    }
    await open(storage, 1);

    await pressPeriod();

    await waitFor(async () =>
      expect((await storage.readDayLogRecord(TODAY)).isPeriod).toBe(false),
    );
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
  });

  it("asks about a tick that is still waiting to be stored", async () => {
    const storage = await createStorage();
    await open(storage, NEVER);

    await pressPeriod();
    await waitFor(() => expect(screen.getByTestId("day-log-flow-heavy")).toBeTruthy());
    await pressPeriod();

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
  });

  it("keeps the mark when a pending draft cannot be stored", async () => {
    const storage = await openTickedDay();
    jest.spyOn(storage, "updateDayLogs").mockRejectedValue(new Error("disk full"));

    await fireEvent.changeText(notesInput(), "typed before");
    await pressPeriod();

    expect((await screen.findAllByText(SAVE_FAILED)).length).toBeGreaterThan(0);
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
    expect(screen.getByTestId("day-log-flow-heavy")).toBeTruthy();
  });

  it("keeps the mark and says so when the stored days cannot be read", async () => {
    const storage = await openTickedDay();
    jest.spyOn(storage, "readDayLogRecord").mockRejectedValue(new Error("unreadable"));

    await pressPeriod();

    expect((await screen.findAllByText(SAVE_FAILED)).length).toBeGreaterThan(0);
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
    expect(screen.getByTestId("day-log-flow-heavy")).toBeTruthy();
  });
});

describe("Calendar marks ahead of today", () => {
  const LAST_ALLOWED = "2026-03-19";
  const TOO_FAR = "2026-03-20";
  const REFUSED = "A period day or a pregnancy test can be recorded up to 2 days ahead.";

  async function openDay(date: string, stored?: Partial<DayLogRecord>) {
    const storage = await createStorage();
    if (stored) {
      await storage.writeDayLogRecord({ ...createEmptyDayLogRecord(date), ...stored });
    }
    await renderWithProvider(
      <CalendarScreen autosaveDebounceMs={1} now={NOW} storage={storage} />,
    );
    await fireEvent.press(
      await screen.findByTestId(`calendar-day-${date}`, undefined, { timeout: 5_000 }),
    );
    // A day without an entry opens in the editor.
    if (stored) {
      await fireEvent.press(await screen.findByTestId("calendar-day-edit-button"));
    }
    await screen.findByTestId("day-log-notes-input");
    return storage;
  }

  it.each(["day-log-period-toggle", "day-log-pregnancy-positive"])(
    "refuses a new one more than two days ahead (%s)",
    async (control) => {
      const storage = await openDay(TOO_FAR);
      await fireEvent.press(screen.getByTestId(control));
      expect(await screen.findByText(REFUSED)).toBeTruthy();

      await fireEvent.changeText(screen.getByTestId("day-log-notes-input"), "trip");
      await waitFor(async () =>
        expect((await storage.readDayLogRecord(TOO_FAR)).notes).toBe("trip"),
      );
      expect(await storage.readDayLogRecord(TOO_FAR)).toMatchObject({
        isPeriod: false,
        pregnancyTest: "none",
      });
      expect(screen.queryByText(REFUSED)).toBeNull();
    },
  );

  it("takes one two days ahead", async () => {
    const storage = await openDay(LAST_ALLOWED);
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await waitFor(async () =>
      expect((await storage.readDayLogRecord(LAST_ALLOWED)).isPeriod).toBe(true),
    );
  });

  it("lets a stored one be changed and removed", async () => {
    const storage = await openDay(TOO_FAR, { isPeriod: true, pregnancyTest: "negative" });
    await fireEvent.press(screen.getByTestId("day-log-pregnancy-positive"));
    await waitFor(async () =>
      expect((await storage.readDayLogRecord(TOO_FAR)).pregnancyTest).toBe("positive"),
    );
    await fireEvent.press(screen.getByTestId("day-log-pregnancy-none"));
    await fireEvent.press(screen.getByTestId("day-log-period-toggle"));
    await waitFor(async () =>
      expect(await storage.readDayLogRecord(TOO_FAR)).toEqual(createEmptyDayLogRecord(TOO_FAR)),
    );
  });
});

describe("Calendar leaving a day whose draft cannot be saved", () => {
  it.each([
    ["another day", "calendar-day-2026-03-14"],
    ["the next month", "calendar-next-button"],
    ["the previous month", "calendar-prev-button"],
    ["today", "calendar-today-button"],
  ])("stays on the day instead of moving to %s", async (_label, testID) => {
    const storage = await createStorage();
    await renderWithProvider(
      <CalendarScreen autosaveDebounceMs={NEVER} now={NOW} storage={storage} />,
    );
    await fireEvent.press(
      await screen.findByTestId("calendar-day-2026-03-12", undefined, { timeout: 5_000 }),
    );
    await fireEvent.changeText(await screen.findByTestId("day-log-notes-input"), "typed first");
    jest.spyOn(storage, "updateDayLogs").mockRejectedValueOnce(new Error("disk full"));

    await fireEvent.press(screen.getByTestId(testID));

    await screen.findByText(SAVE_FAILED);
    expect(notesInput().props.value).toBe("typed first");
    expect(screen.getByTestId("calendar-day-2026-03-12").props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );

    await fireEvent.press(screen.getByTestId("day-log-save-button"));
    await waitFor(async () =>
      expect((await storage.readDayLogRecord("2026-03-12")).notes).toBe("typed first"),
    );
  });

  it("keeps the old today selected at midnight and stores its draft on that date", async () => {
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
    jest.setSystemTime(new Date(2026, 2, 17, 23, 59, 30));
    try {
      const storage = await createStorage();
      await renderWithProvider(<CalendarScreen autosaveDebounceMs={NEVER} storage={storage} />);
      await fireEvent.press(
        await screen.findByTestId("calendar-day-add-button", undefined, { timeout: 5_000 }),
      );
      await fireEvent.changeText(await screen.findByTestId("day-log-notes-input"), "typed first");
      await fireEvent.press(screen.getByTestId("day-log-cancel-button"));
      jest.spyOn(storage, "updateDayLogs").mockRejectedValueOnce(new Error("disk full"));

      jest.setSystemTime(new Date(2026, 2, 18, 7, 0, 0));
      await changeAppState("active");

      await waitFor(() =>
        expect(screen.getByTestId("calendar-day-2026-03-17").props.accessibilityState).toEqual(
          expect.objectContaining({ selected: true }),
        ),
      );
      await changeAppState("background");
      expect((await storage.readDayLogRecord(TODAY)).notes).toBe("typed first");
      expect((await storage.readDayLogRecord("2026-03-18")).notes).toBe("");
    } finally {
      jest.useRealTimers();
    }
  });
});
