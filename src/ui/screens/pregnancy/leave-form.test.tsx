import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { getPregnancyCopy } from "../../../i18n/pregnancy-copy";
import { createPostpartumRecord } from "../../../models/postpartum";
import { createPregnancyRecord } from "../../../models/pregnancy";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { createVolatileWebAppStorage } from "../../../storage/local/volatile-web-app-storage";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { openConfirmation } from "../../confirm/open-confirmation";
import { PregnancyEndScreen } from "./PregnancyEndScreen";
import { PregnancyStartScreen } from "./PregnancyStartScreen";

const mockUseEffect = React.useEffect;
const mockReplace = jest.fn();
const mockRepeat = jest.fn();
let mockPreventsLeaving = false;
let mockLeave: (event: { repeat: () => void }) => void = () => undefined;

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => mockUseEffect(effect, [effect]),
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: mockReplace }),
}));
jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: (prevents: boolean, leave: typeof mockLeave) => {
    mockPreventsLeaving = prevents;
    mockLeave = leave;
  },
}));
jest.mock("../../confirm/open-confirmation", () => ({ openConfirmation: jest.fn() }));
jest.mock("../../../services/pregnancy-entitlement-service", () => ({
  loadPregnancyModuleOwned: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("./push-partner-projection-in-background", () => ({
  pushPartnerProjectionInBackground: jest.fn(),
}));

const mockOpenConfirmation = jest.mocked(openConfirmation);
const reminderScheduler = { sync: () => Promise.resolve("scheduled" as const) };
const now = new Date(2026, 5, 15, 12);

async function pregnantPhone() {
  const storage = createVolatileWebAppStorage();
  await storage.writePregnancyRecord(
    createPregnancyRecord({
      edd: "2026-10-08",
      eddBasis: "ultrasound",
      lmpDate: null,
      startedAt: "2026-03-01",
    }),
  );
  return storage;
}

function openStart(storage: LocalAppStorage, at: Date | undefined = now) {
  return render(
    <AppPreferencesTestProvider languageOverride="en">
      <PregnancyStartScreen now={at} reminderScheduler={reminderScheduler} storage={storage} />
    </AppPreferencesTestProvider>,
  );
}

function openEnd(storage: LocalAppStorage, reasonParam?: string) {
  return render(
    <AppPreferencesTestProvider languageOverride="en">
      <PregnancyEndScreen
        loadPostpartumUnlocked={() => Promise.resolve(true)}
        now={now}
        reasonParam={reasonParam}
        reminderScheduler={reminderScheduler}
        storage={storage}
      />
    </AppPreferencesTestProvider>,
  );
}

const press = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const type = async (testID: string, value: string) =>
  fireEvent.changeText(await screen.findByTestId(testID), value);

beforeEach(() => {
  mockReplace.mockReset();
  mockRepeat.mockReset();
  mockOpenConfirmation.mockReset();
  mockPreventsLeaving = false;
  jest.spyOn(globalThis, "requestAnimationFrame").mockImplementation((run) => {
    run(0);
    return 0;
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("Leaving the pregnancy start form", () => {
  it("asks once something is typed, and keeps the form unless leaving is confirmed", async () => {
    await openStart(createVolatileWebAppStorage());
    await press("pregnancy-start-next-button");
    expect(mockPreventsLeaving).toBe(false);
    await type("pregnancy-start-date-input", "2026-03-20");
    expect(mockPreventsLeaving).toBe(true);

    mockOpenConfirmation.mockResolvedValue(false);
    await act(async () => mockLeave({ repeat: mockRepeat }));
    const { title, body, confirm, cancel } = getPregnancyCopy("en").leaveForm;
    expect(mockOpenConfirmation).toHaveBeenCalledWith(`${title}\n\n${body}`, confirm, cancel);
    expect(mockRepeat).not.toHaveBeenCalled();
    expect(screen.getByTestId("pregnancy-start-date-input").props.value).toBe("2026-03-20");

    mockOpenConfirmation.mockResolvedValue(true);
    await act(async () => mockLeave({ repeat: mockRepeat }));
    expect(mockRepeat).toHaveBeenCalledTimes(1);
  });

  it("does not take the prefilled date for typed text", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.updateProfileRecord((stored) => ({ ...stored, lastPeriodStart: "2026-04-01" }));
    await openStart(storage);
    await press("pregnancy-start-next-button");
    expect(screen.getByTestId("pregnancy-start-date-input").props.value).toBe("2026-04-01");
    expect(mockPreventsLeaving).toBe(false);
  });

  it("keeps the typed date when midnight passes, and judges it by the new day", async () => {
    jest.useFakeTimers({ now: new Date(2026, 5, 15, 23, 59, 30) });
    // Not `openStart`: its default would pin the clock.
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyStartScreen
          reminderScheduler={reminderScheduler}
          storage={createVolatileWebAppStorage()}
        />
      </AppPreferencesTestProvider>,
    );
    await press("pregnancy-start-next-button");
    await type("pregnancy-start-date-input", "2026-06-16");
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByTestId("pregnancy-start-date-input").props.value).toBe("2026-06-16");
    await press("pregnancy-start-next-button");
    expect(screen.queryByTestId("pregnancy-start-date-input")).toBeNull();
  });
});

describe("Leaving the forms that manage a pregnancy", () => {
  it("asks after the end date changed, and not on the choice before it", async () => {
    await openEnd(await pregnantPhone(), "other");
    await screen.findByTestId("pregnancy-end-confirm-button");
    expect(mockPreventsLeaving).toBe(false);
    await type("pregnancy-end-date-input", "2026-06-10");
    expect(mockPreventsLeaving).toBe(true);
    await press("pregnancy-end-back-button");
    expect(mockPreventsLeaving).toBe(false);
  });

  it("asks nothing once the birth is saved and postpartum is offered", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    await openEnd(await pregnantPhone(), "birth");
    await press("pregnancy-end-mode-cesarean");
    expect(mockPreventsLeaving).toBe(true);
    await press("pregnancy-end-confirm-button");
    await screen.findByTestId("pregnancy-end-postpartum-offer-card");
    expect(mockPreventsLeaving).toBe(false);
  });

  it("asks about a changed due date until it is saved", async () => {
    await openEnd(await pregnantPhone());
    await press("pregnancy-end-update-due-date-row");
    expect(mockPreventsLeaving).toBe(false);
    await type("pregnancy-end-update-due-date-input", "2026-10-12");
    expect(mockPreventsLeaving).toBe(true);
    let preventedOnLeave = true;
    mockReplace.mockImplementation(() => {
      preventedOnLeave = mockPreventsLeaving;
    });
    await press("pregnancy-end-update-due-date-confirm-button");
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(preventedOnLeave).toBe(false);
  });

  it("asks about a changed birth date", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writePostpartumRecord(createPostpartumRecord({ startedAt: "2026-06-01" }));
    await openEnd(storage);
    await press("pregnancy-end-postpartum-edit-button");
    expect(mockPreventsLeaving).toBe(false);
    await type("pregnancy-end-postpartum-edit-date-input", "2026-06-02");
    expect(mockPreventsLeaving).toBe(true);
  });

  it("does not stop the screen from leaving once postpartum is ended beside an open form", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = createVolatileWebAppStorage();
    await storage.writePostpartumRecord(createPostpartumRecord({ startedAt: "2026-06-01" }));
    await openEnd(storage);
    await press("pregnancy-end-postpartum-edit-button");
    await type("pregnancy-end-postpartum-edit-date-input", "2026-06-02");
    let preventedOnLeave = true;
    mockReplace.mockImplementation(() => {
      preventedOnLeave = mockPreventsLeaving;
    });
    await press("pregnancy-end-postpartum-end-button");
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(preventedOnLeave).toBe(false);
  });

  it("asks about a birth date typed to start postpartum", async () => {
    await openEnd(createVolatileWebAppStorage());
    await press("pregnancy-end-direct-start-button");
    await screen.findByTestId("pregnancy-end-direct-start-form");
    expect(mockPreventsLeaving).toBe(false);
    await type("pregnancy-end-direct-start-date-input", "2026-06-02");
    expect(mockPreventsLeaving).toBe(true);
  });
});
