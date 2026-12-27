import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { getContractionTimerCopy } from "../../../i18n/contraction-timer-copy";
import { getKickCounterCopy } from "../../../i18n/kick-counter-copy";
import { getSettingsCopy } from "../../../i18n/settings-copy";
import { createPregnancyRecord } from "../../../models/pregnancy";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { createVolatileWebAppStorage } from "../../../storage/local/volatile-web-app-storage";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { openConfirmation } from "../../confirm/open-confirmation";
import { ContractionTimerScreen } from "./ContractionTimerScreen";
import { KickCounterScreen } from "./KickCounterScreen";

const mockUseEffect = React.useEffect;
const mockDispatch = jest.fn();
let mockPreventsLeaving = false;
let mockLeave: (event: { data: { action: unknown } }) => void = () => undefined;

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => mockUseEffect(effect, [effect]),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ dispatch: mockDispatch }),
  usePreventRemove: (prevents: boolean, leave: typeof mockLeave) => {
    mockPreventsLeaving = prevents;
    mockLeave = leave;
  },
}));
jest.mock("../../confirm/open-confirmation", () => ({ openConfirmation: jest.fn() }));

const mockOpenConfirmation = jest.mocked(openConfirmation);
const goBack = { type: "GO_BACK" };
const kickCopy = getKickCounterCopy("en");
const contractionCopy = getContractionTimerCopy("en");
const reminderCopy = getSettingsCopy("en").reminders;

async function pregnantPhone(startedAt = "2026-03-01", edd = "2026-10-08") {
  const storage = createVolatileWebAppStorage();
  await storage.writePregnancyRecord(
    createPregnancyRecord({ edd, eddBasis: "lmp", lmpDate: "2026-01-01", startedAt }),
  );
  return storage;
}

async function openKickCounter(storage: LocalAppStorage, syncResult = "scheduled", now?: Date) {
  await render(
    <AppPreferencesTestProvider languageOverride="en">
      <KickCounterScreen
        now={now ?? new Date(2026, 7, 10, 12)}
        reminderScheduler={{ sync: () => Promise.resolve(syncResult as "scheduled") }}
        storage={storage}
      />
    </AppPreferencesTestProvider>,
  );
  return screen.findByTestId("kick-counter-tap-button");
}

async function openContractionTimer(storage: LocalAppStorage) {
  await render(
    <AppPreferencesTestProvider languageOverride="en">
      <ContractionTimerScreen storage={storage} />
    </AppPreferencesTestProvider>,
  );
  return screen.findByTestId("contraction-timer-toggle-button");
}

async function pressBack(leaves: boolean) {
  mockOpenConfirmation.mockResolvedValue(leaves);
  await act(async () => mockLeave({ data: { action: goBack } }));
}

beforeEach(() => {
  mockDispatch.mockReset();
  mockOpenConfirmation.mockReset();
  mockPreventsLeaving = false;
  jest.spyOn(globalThis, "requestAnimationFrame").mockImplementation((run) => {
    run(0);
    return 0;
  });
});
afterEach(() => jest.restoreAllMocks());

describe("Leaving the kick counter", () => {
  it("asks while a count is running, and stays unless that is confirmed", async () => {
    const tap = await openKickCounter(await pregnantPhone());
    expect(mockPreventsLeaving).toBe(false);
    await fireEvent.press(tap);
    expect(mockPreventsLeaving).toBe(true);

    await pressBack(false);
    const { title, body, confirm, cancel } = kickCopy.counter.discardConfirm;
    expect(mockOpenConfirmation).toHaveBeenCalledWith(`${title}\n\n${body}`, confirm, cancel);
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(screen.getByTestId("kick-counter-tap-count").props.children).toBe(1);

    await pressBack(true);
    expect(mockDispatch).toHaveBeenCalledWith(goBack);
  });

  it("asks nothing once the count is saved", async () => {
    const storage = await pregnantPhone();
    await fireEvent.press(await openKickCounter(storage));
    await fireEvent.press(screen.getByTestId("kick-counter-finish-button"));
    await screen.findByText(kickCopy.counter.savedStatus);
    expect(mockPreventsLeaving).toBe(false);
    expect(await storage.listKickSessions()).toHaveLength(1);
  });
});

describe("Kick count history", () => {
  const count = (id: string, date: string) => ({ id, date, durationMinutes: 30, kickCount: 10 });

  it("holds the counts of this pregnancy made before tracking restarted, and no older ones", async () => {
    const storage = await pregnantPhone("2026-08-10");
    await storage.writeKickSession(count("earlier", "2026-08-05"));
    await storage.writeKickSession(count("last-pregnancy", "2025-11-05"));
    await openKickCounter(storage);
    expect(screen.getByTestId("kick-counter-history-row-earlier")).toBeTruthy();
    expect(screen.queryByTestId("kick-counter-history-row-last-pregnancy")).toBeNull();
  });
});

describe("Kick reminder switch", () => {
  async function switchReminder(value: boolean) {
    await fireEvent(screen.getByTestId("kick-counter-reminder-toggle"), "valueChange", value);
  }

  it.each([
    ["permission_denied", reminderCopy.permissionDenied],
    ["unavailable", reminderCopy.unavailable],
    ["failed", reminderCopy.unavailable],
  ])("says why no reminder will come (%s)", async (result, message) => {
    const storage = await pregnantPhone();
    await openKickCounter(storage, result);
    await switchReminder(true);
    expect(await screen.findByText(message)).toBeTruthy();
    expect((await storage.readProfileRecord()).kickCountReminderEnabled).toBe(true);

    await switchReminder(false);
    await waitFor(() => expect(screen.queryByTestId("kick-counter-reminder-status")).toBeNull());
  });

  it("says nothing when the reminder is planned", async () => {
    const storage = await pregnantPhone();
    await openKickCounter(storage);
    await switchReminder(true);
    await waitFor(async () =>
      expect((await storage.readProfileRecord()).kickCountReminderEnabled).toBe(true),
    );
    expect(screen.queryByTestId("kick-counter-reminder-status")).toBeNull();
  });

  it("says that the switch could not be stored", async () => {
    const storage = await pregnantPhone();
    jest.spyOn(storage, "updateProfileRecord").mockRejectedValue(new Error("full"));
    await openKickCounter(storage);
    await switchReminder(true);
    expect(await screen.findByText(reminderCopy.errors.saveFailed)).toBeTruthy();
    expect((await storage.readProfileRecord()).kickCountReminderEnabled).not.toBe(true);
  });
});

describe("Contraction being timed", () => {
  // Far enough ahead that the real clock, which the timer runs on, is in range.
  const laborPhone = () => pregnantPhone("2026-03-01", "2027-02-01");

  it("is asked about when the timer is left", async () => {
    const toggle = await openContractionTimer(await laborPhone());
    expect(mockPreventsLeaving).toBe(false);
    await fireEvent.press(toggle);
    expect(mockPreventsLeaving).toBe(true);

    await pressBack(false);
    const { title, body, confirm, cancel } = contractionCopy.counter.leaveConfirm;
    expect(mockOpenConfirmation).toHaveBeenCalledWith(`${title}\n\n${body}`, confirm, cancel);
    expect(mockDispatch).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("contraction-timer-toggle-button"));
    await waitFor(() => expect(mockPreventsLeaving).toBe(false));
  });

  it("is stored when the session is finished", async () => {
    const storage = await laborPhone();
    await fireEvent.press(await openContractionTimer(storage));
    await fireEvent.press(screen.getByTestId("contraction-timer-finish-button"));

    await waitFor(async () => {
      const [stored] = await storage.listContractionSessions();
      expect(stored?.contractions).toHaveLength(1);
      expect(screen.getByTestId(`contraction-timer-history-row-${stored?.id}`)).toBeTruthy();
    });
    expect(mockPreventsLeaving).toBe(false);
  });

  it("goes on being timed when finishing cannot store it", async () => {
    const storage = await laborPhone();
    const write = jest.spyOn(storage, "writeContractionSession").mockRejectedValue(new Error("full"));
    await fireEvent.press(await openContractionTimer(storage));
    await fireEvent.press(screen.getByTestId("contraction-timer-finish-button"));

    expect(await screen.findByText(contractionCopy.counter.saveFailedStatus)).toBeTruthy();
    expect(mockPreventsLeaving).toBe(true);

    write.mockRestore();
    await fireEvent.press(screen.getByTestId("contraction-timer-finish-button"));
    await waitFor(async () => expect(await storage.listContractionSessions()).toHaveLength(1));
  });
});
