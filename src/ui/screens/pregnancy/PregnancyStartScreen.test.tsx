import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { createEmptyDayLogRecord } from "../../../models/day-log";
import { createDefaultProfileRecord } from "../../../models/profile";
import { getPregnancyCopy } from "../../../i18n/pregnancy-copy";
import { syncManagedPartnerSharedProjections } from "../../../services/managed-partner-share-sync-service";
import { loadPregnancyModuleOwned } from "../../../services/pregnancy-entitlement-service";
import { isPregnancyPurchaseSupported } from "../../../services/pregnancy-purchase-service";
import { addDays, parseLocalDate } from "../../../services/profile-settings-policy";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { createLocalAppStorageMock } from "../../../test/create-local-app-storage-mock";
import { readPregnancyEndIntent } from "../../navigation/route-intent";
import { PregnancyStartFlowScreen } from "./PregnancyStartFlowScreen";
import { PregnancyStartScreen, resolveStartError } from "./PregnancyStartScreen";

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useFocusEffect: jest.fn(),
  useRouter: () => ({ replace: mockReplace, push: mockPush, back: mockBack }),
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));

jest.mock("../../../services/pregnancy-entitlement-service", () => {
  const actual = jest.requireActual(
    "../../../services/pregnancy-entitlement-service",
  );
  return {
    ...actual,
    loadPregnancyModuleOwned: jest.fn().mockResolvedValue(true),
  };
});

// The default-wiring smoke renders without an injected storage; the real
// appStorage is the SQLite adapter, which has no backing database under Jest,
// so the bootstrap module resolves to an empty storage mock instead.
jest.mock("../../../services/app-bootstrap-service", () => {
  const { createLocalAppStorageMock } = jest.requireActual(
    "../../../test/create-local-app-storage-mock",
  );
  return { appStorage: createLocalAppStorageMock() };
});

jest.mock("../../../services/managed-partner-share-sync-service", () => ({
  syncManagedPartnerSharedProjections: jest
    .fn()
    .mockResolvedValue({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] }),
}));

jest.mock("../../../services/pregnancy-purchase-service", () => ({
  ...jest.requireActual("../../../services/pregnancy-purchase-service"),
  isPregnancyPurchaseSupported: jest.fn(() => false),
}));

const mockUnlocked = jest.mocked(loadPregnancyModuleOwned);
const mockPurchaseSupported = jest.mocked(isPregnancyPurchaseSupported);
const mockSyncPartnerProjections = jest.mocked(syncManagedPartnerSharedProjections);

const EDD = "2026-10-08";

function nowForGaDays(gaDays: number): Date {
  return addDays(parseLocalDate(EDD)!, gaDays - 280);
}

function profileWithLmp() {
  return { ...createDefaultProfileRecord(), lastPeriodStart: "2026-01-01" };
}

async function renderStart(storage = createLocalAppStorageMock(), now = nowForGaDays(171)) {
  return await render(
    <AppPreferencesTestProvider languageOverride="en">
      <PregnancyStartScreen now={now} storage={storage} />
    </AppPreferencesTestProvider>,
  );
}

describe("PregnancyStartScreen", () => {
  afterEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockBack.mockReset();
    mockUnlocked.mockReset();
    mockUnlocked.mockResolvedValue(true);
    mockPurchaseSupported.mockReset();
  });

  it("prefills the LMP date from the profile last period start", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
    });
    await renderStart(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));

    const input = screen.getByTestId("pregnancy-start-date-input");
    expect(input.props.value).toBe("2026-01-01");
  });

  it("prefills a logged period start later than the stored start", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([
        { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
      ]),
    });
    await renderStart(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));

    expect(screen.getByTestId("pregnancy-start-date-input").props.value).toBe("2026-01-29");
  });

  it("opens a blank form when the cycle history cannot be read", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
      listDayLogRecordsInRange: jest.fn().mockRejectedValue(new Error("read failed")),
    });
    await renderStart(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));

    expect(screen.getByTestId("pregnancy-start-date-input").props.value).toBe("");
  });

  it("sends someone who already gave birth to the manage screen's birth-date start", async () => {
    await renderStart();

    await fireEvent.press(
      await screen.findByTestId("pregnancy-start-already-gave-birth-button"),
    );

    expect(mockPush).toHaveBeenCalledWith("/pregnancy-end");
    // A plain manage-screen open: never the just-confirmed-birth step.
    expect(readPregnancyEndIntent()).toBeNull();
    expect(screen.getByText(getPregnancyCopy("en").wizard.alreadyGaveBirthCta)).toBeTruthy();
  });

  it("offers no birth-date start while the module is locked", async () => {
    mockUnlocked.mockResolvedValue(false);
    await renderStart();

    await screen.findByTestId("pregnancy-start-lock");
    expect(screen.queryByTestId("pregnancy-start-already-gave-birth-button")).toBeNull();
  });

  it("reads no cycle history while the module is locked", async () => {
    mockUnlocked.mockResolvedValue(false);
    const storage = createLocalAppStorageMock();
    await renderStart(storage);

    await waitFor(() => expect(mockUnlocked).toHaveBeenCalled());
    expect(storage.listDayLogRecordsInRange).not.toHaveBeenCalled();
  });

  it("switches the date field to the EDD prefill when the ultrasound basis is chosen", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
    });
    await renderStart(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-start-basis-ultrasound"));
    await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));

    expect(screen.getByTestId("pregnancy-start-date-input").props.value).toBe(EDD);
  });

  it("shows a live EDD and W+D preview on the date step", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
    });
    await renderStart(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));

    expect(screen.getByTestId("pregnancy-start-preview-ga").props.children).toBe(
      "24+3",
    );
    expect(screen.getByTestId("pregnancy-start-preview-edd")).toBeTruthy();
  });

  it("renders the pregnancy disclaimer on the wizard", async () => {
    await renderStart(
      createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
      }),
    );

    expect(await screen.findByTestId("pregnancy-start-disclaimer")).toBeTruthy();
  });

  it("starts the pregnancy and navigates to the dashboard on confirm", async () => {
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
      readActivePregnancy: jest.fn().mockResolvedValue(null),
    });
    await renderStart(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
    await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
    await fireEvent.press(await screen.findByTestId("pregnancy-start-confirm-button"));

    await screen.findByTestId("pregnancy-start-confirm-step");
    // startPregnancy persisted the record and the container replaced to dashboard.
    expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
      expect.objectContaining({ edd: EDD, eddBasis: "lmp", status: "active" }),
    );
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
  });

  describe("multiples", () => {
    it("skip-path: never touching the multiples question yields a singleton record identical to today (pin)", async () => {
      const storage = createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
        readActivePregnancy: jest.fn().mockResolvedValue(null),
      });
      await renderStart(storage);

      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      await fireEvent.press(await screen.findByTestId("pregnancy-start-confirm-button"));

      await screen.findByTestId("pregnancy-start-confirm-step");
      expect(storage.writePregnancyRecord).toHaveBeenCalledTimes(1);
      const persisted = jest.mocked(storage.writePregnancyRecord).mock.calls[0]![0];
      expect(persisted).toEqual(
        expect.objectContaining({ edd: EDD, eddBasis: "lmp", status: "active" }),
      );
      // Pin: the record shape is byte-identical to a singleton record -- no
      // fetusCount/chorionicity keys at all, not even undefined.
      expect(Object.prototype.hasOwnProperty.call(persisted, "fetusCount")).toBe(
        false,
      );
      expect(
        Object.prototype.hasOwnProperty.call(persisted, "chorionicity"),
      ).toBe(false);
    });

    it("explicitly choosing 'One' also yields a singleton record with no fetusCount key", async () => {
      const storage = createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
        readActivePregnancy: jest.fn().mockResolvedValue(null),
      });
      await renderStart(storage);

      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      await fireEvent.press(await screen.findByTestId("pregnancy-start-fetus-count-1"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-confirm-button"));

      await screen.findByTestId("pregnancy-start-confirm-step");
      const persisted = jest.mocked(storage.writePregnancyRecord).mock.calls[0]![0];
      expect(Object.prototype.hasOwnProperty.call(persisted, "fetusCount")).toBe(
        false,
      );
    });

    it("hides the chorionicity question until Twins/Triplets is chosen", async () => {
      await renderStart(
        createLocalAppStorageMock({
          readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
        }),
      );

      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      await screen.findByTestId("pregnancy-start-confirm-step");

      expect(
        screen.queryByTestId("pregnancy-start-chorionicity-group"),
      ).toBeNull();

      await fireEvent.press(screen.getByTestId("pregnancy-start-fetus-count-2"));
      expect(
        await screen.findByTestId("pregnancy-start-chorionicity-group"),
      ).toBeTruthy();
    });

    it("twins path: sets fetusCount and chorionicity on the persisted record", async () => {
      const storage = createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
        readActivePregnancy: jest.fn().mockResolvedValue(null),
      });
      await renderStart(storage);

      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      await fireEvent.press(await screen.findByTestId("pregnancy-start-fetus-count-2"));
      await fireEvent.press(
        await screen.findByTestId("pregnancy-start-chorionicity-mcda"),
      );
      await fireEvent.press(screen.getByTestId("pregnancy-start-confirm-button"));

      await screen.findByTestId("pregnancy-start-confirm-step");
      expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
        expect.objectContaining({ fetusCount: 2, chorionicity: "mcda" }),
      );
    });

    it("triplets-or-more path sets fetusCount 3", async () => {
      const storage = createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
        readActivePregnancy: jest.fn().mockResolvedValue(null),
      });
      await renderStart(storage);

      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      await fireEvent.press(await screen.findByTestId("pregnancy-start-fetus-count-3"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-confirm-button"));

      await screen.findByTestId("pregnancy-start-confirm-step");
      expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
        expect.objectContaining({ fetusCount: 3 }),
      );
    });

    it("reverting from Twins back to One clears the chosen chorionicity", async () => {
      const storage = createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
        readActivePregnancy: jest.fn().mockResolvedValue(null),
      });
      await renderStart(storage);

      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      await fireEvent.press(await screen.findByTestId("pregnancy-start-fetus-count-2"));
      await fireEvent.press(
        await screen.findByTestId("pregnancy-start-chorionicity-dcda"),
      );
      await fireEvent.press(screen.getByTestId("pregnancy-start-fetus-count-1"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-confirm-button"));

      await screen.findByTestId("pregnancy-start-confirm-step");
      const persisted = jest.mocked(storage.writePregnancyRecord).mock.calls[0]![0];
      expect(Object.prototype.hasOwnProperty.call(persisted, "fetusCount")).toBe(
        false,
      );
      expect(
        Object.prototype.hasOwnProperty.call(persisted, "chorionicity"),
      ).toBe(false);
    });
  });

  it("renders the premium lock card and no form when locked", async () => {
    mockUnlocked.mockResolvedValue(false);
    await renderStart(
      createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
      }),
    );

    const lock = await screen.findByTestId("pregnancy-start-lock-title");
    expect(lock.props.children).toBe(getPregnancyCopy("en").entryCard.lockedTitle);
    expect(screen.queryByTestId("pregnancy-start-basis-step")).toBeNull();
    expect(screen.getByTestId("pregnancy-start-disclaimer")).toBeTruthy();
  });

  it("keeps the lock card informational where the build has no store", async () => {
    mockPurchaseSupported.mockReturnValue(false);
    mockUnlocked.mockResolvedValue(false);
    await renderStart();

    await screen.findByTestId("pregnancy-start-lock-title");
    expect(screen.queryByTestId("pregnancy-start-lock-cta")).toBeNull();

    await fireEvent.press(screen.getByTestId("pregnancy-start-lock"));
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("routes the lock card to the one-time purchase screen, never the subscription screen", async () => {
    mockPurchaseSupported.mockReturnValue(true);
    mockUnlocked.mockResolvedValue(false);
    await renderStart();

    await screen.findByTestId("pregnancy-start-lock-title");
    expect(screen.getByTestId("pregnancy-start-lock-cta").props.children).toBe(
      getPregnancyCopy("en").entryCard.lockedCta,
    );

    // The module is a one-time unlock, not a subscription: the only route is
    // the purchase screen, and it replaces this locked screen.
    await fireEvent.press(screen.getByTestId("pregnancy-start-lock"));
    expect(mockReplace.mock.calls).toEqual([["/pregnancy-unlock"]]);
    expect(mockPush).not.toHaveBeenCalled();
  });

  describe("wizard edges and failure paths", () => {
    it("validates a missing and an out-of-range date without leaving the step", async () => {
      await renderStart();

      // Straight to Next with an empty date: required-date validation.
      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      expect(
        await screen.findByTestId("pregnancy-start-error"),
      ).toBeTruthy();

      // A far-future LMP is rejected as out of range, still on the date step.
      await fireEvent.changeText(
        screen.getByTestId("pregnancy-start-date-input"),
        "2030-01-01",
      );
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      expect(await screen.findByTestId("pregnancy-start-error")).toBeTruthy();
      expect(screen.getByTestId("pregnancy-start-date-step")).toBeTruthy();
    });

    it("puts the hyphens into a date typed as digits on the number pad", async () => {
      await renderStart();
      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));

      const input = await screen.findByTestId("pregnancy-start-date-input");
      await fireEvent.changeText(input, "20260301");
      expect(input.props.value).toBe("2026-03-01");
    });

    it("puts the hyphens into a due date typed as digits", async () => {
      await renderStart();
      await fireEvent.press(await screen.findByTestId("pregnancy-start-basis-manual"));
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));

      const input = await screen.findByTestId("pregnancy-start-date-input");
      await fireEvent.changeText(input, "20261105");
      expect(input.props.value).toBe("2026-11-05");
    });

    it("steps back through the wizard and leaves the screen from step one", async () => {
      await renderStart();

      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.press(await screen.findByTestId("pregnancy-start-back-button"));
      // Back from the date step lands on the basis step, where leaving is an
      // explicit cancel.
      await fireEvent.press(await screen.findByTestId("pregnancy-start-cancel-button"));
      expect(mockBack).toHaveBeenCalled();
    });

    it("surfaces a failed save on the confirm step", async () => {
      const storage = createLocalAppStorageMock({
        writePregnancyRecord: jest.fn().mockRejectedValue(new Error("busy")),
      });
      await renderStart(storage);

      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      await fireEvent.changeText(
        await screen.findByTestId("pregnancy-start-date-input"),
        "2026-01-01",
      );
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      await fireEvent.press(await screen.findByTestId("pregnancy-start-confirm-button"));

      expect(await screen.findByTestId("pregnancy-start-error")).toBeTruthy();
    });

    it("validates missing and malformed dates on the ultrasound basis and steps back from confirm", async () => {
      const copy = getPregnancyCopy("en");
      await renderStart();

      await fireEvent.press(
        await screen.findByTestId("pregnancy-start-basis-ultrasound"),
      );
      expect(screen.getByText(copy.wizard.basisOptions.ultrasoundHint)).toBeTruthy();
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));

      // Empty EDD input: the required-date validation on the non-LMP branch.
      await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
      expect(
        await screen.findByText(copy.wizard.validation.missingDate),
      ).toBeTruthy();

      // Malformed input is rejected as an invalid date, still on the step.
      await fireEvent.changeText(
        screen.getByTestId("pregnancy-start-date-input"),
        "2026-02-31",
      );
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      expect(
        await screen.findByText(copy.wizard.validation.invalidDate),
      ).toBeTruthy();

      // A valid EDD advances to confirm; Back returns to the date step.
      await fireEvent.changeText(
        screen.getByTestId("pregnancy-start-date-input"),
        EDD,
      );
      await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
      await screen.findByTestId("pregnancy-start-confirm-step");
      await fireEvent.press(screen.getByTestId("pregnancy-start-back-button"));
      expect(await screen.findByTestId("pregnancy-start-date-step")).toBeTruthy();
    });

    it("shows the manual-basis hint when the manual basis is selected", async () => {
      await renderStart();

      await fireEvent.press(await screen.findByTestId("pregnancy-start-basis-manual"));
      expect(
        screen.getByText(getPregnancyCopy("en").wizard.basisOptions.manualHint),
      ).toBeTruthy();
    });
  });

  it("unmounts cleanly while the initial load is still in flight", async () => {
    let resolveProfile: (value: unknown) => void = () => {};
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockReturnValue(
        new Promise((resolve) => {
          resolveProfile = resolve;
        }),
      ),
    });
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    const view = await renderStart(storage);
    // The load is genuinely mid-flight: the read was issued and left pending.
    expect(storage.readProfileRecord).toHaveBeenCalledTimes(1);

    const container = view.container;

    await expect(view.unmount()).resolves.toBeUndefined();
    resolveProfile(profileWithLmp());
    await act(async () => {});

    // The load resolves onto a torn-down tree: nothing is rendered and React
    // reports no error.
    expect(container.children).toHaveLength(0);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("renders with default wiring when no storage or clock is injected", async () => {
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyStartScreen />
      </AppPreferencesTestProvider>,
    );

    expect(await screen.findByTestId("pregnancy-start-basis-step")).toBeTruthy();
  });

});

describe("PregnancyStartScreen reminder rebuild", () => {
  async function confirmStart(
    storage: ReturnType<typeof createLocalAppStorageMock>,
    scheduler: { sync: jest.Mock },
  ) {
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyStartScreen
          now={nowForGaDays(171)}
          reminderScheduler={scheduler}
          storage={storage}
        />
      </AppPreferencesTestProvider>,
    );
    await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
    await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
    await fireEvent.press(await screen.findByTestId("pregnancy-start-confirm-button"));
  }

  afterEach(() => {
    mockReplace.mockReset();
    mockUnlocked.mockReset();
    mockUnlocked.mockResolvedValue(true);
    mockSyncPartnerProjections.mockClear();
  });

  it("rebuilds the reminder schedule once, after the pregnancy record is written", async () => {
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
      readActivePregnancy: jest.fn().mockResolvedValue(null),
    });

    await confirmStart(storage, scheduler);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"));
    expect(storage.writePregnancyRecord).toHaveBeenCalledTimes(1);
    expect(scheduler.sync).toHaveBeenCalledTimes(1);
    expect(
      jest.mocked(storage.writePregnancyRecord).mock.invocationCallOrder[0],
    ).toBeLessThan(scheduler.sync.mock.invocationCallOrder[0]!);
  });

  it("does not rebuild the schedule when the start fails", async () => {
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };
    const storage = createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      writePregnancyRecord: jest.fn().mockRejectedValue(new Error("busy")),
    });

    await confirmStart(storage, scheduler);

    expect(await screen.findByTestId("pregnancy-start-error")).toBeTruthy();
    expect(storage.writePregnancyRecord).toHaveBeenCalledTimes(1);
    expect(scheduler.sync).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockSyncPartnerProjections).not.toHaveBeenCalled();
  });
});

describe("PregnancyStartScreen partner projection push", () => {
  async function confirmStart(storage: ReturnType<typeof createLocalAppStorageMock>) {
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyStartScreen
          now={nowForGaDays(171)}
          reminderScheduler={{ sync: jest.fn().mockResolvedValue("scheduled") }}
          storage={storage}
        />
      </AppPreferencesTestProvider>,
    );
    await fireEvent.press(await screen.findByTestId("pregnancy-start-next-button"));
    await fireEvent.press(screen.getByTestId("pregnancy-start-next-button"));
    await fireEvent.press(await screen.findByTestId("pregnancy-start-confirm-button"));
  }

  function startableStorage() {
    return createLocalAppStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(profileWithLmp()),
      readActivePregnancy: jest.fn().mockResolvedValue(null),
    });
  }

  beforeEach(() => {
    mockSyncPartnerProjections.mockClear();
  });

  afterEach(() => {
    mockReplace.mockReset();
    mockSyncPartnerProjections.mockReset();
    mockSyncPartnerProjections.mockResolvedValue({
      skipped: true,
      syncedCount: 0,
      reshareRequiredGrantIDs: [],
    });
  });

  it("pushes the partner projection once, after the pregnancy record is written", async () => {
    const storage = startableStorage();

    await confirmStart(storage);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"));
    expect(mockSyncPartnerProjections).toHaveBeenCalledTimes(1);
    expect(mockSyncPartnerProjections.mock.calls[0]![0]).toBe(storage);
    expect(
      jest.mocked(storage.writePregnancyRecord).mock.invocationCallOrder[0],
    ).toBeLessThan(mockSyncPartnerProjections.mock.invocationCallOrder[0]!);
  });

  it("navigates without waiting on a push that has not settled", async () => {
    mockSyncPartnerProjections.mockReturnValue(new Promise(() => undefined));

    await confirmStart(startableStorage());

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"));
  });

  it("navigates when the push fails", async () => {
    mockSyncPartnerProjections.mockRejectedValue(new Error("network down"));

    await confirmStart(startableStorage());

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"));
  });
});

describe("resolveStartError", () => {
  it("maps every start error code to its wizard validation copy", () => {
    const copy = getPregnancyCopy("en");
    expect(resolveStartError("active_pregnancy_exists", copy)).toBe(
      copy.wizard.validation.activeExists,
    );
    expect(resolveStartError("missing_date", copy)).toBe(
      copy.wizard.validation.missingDate,
    );
    expect(resolveStartError("invalid_date", copy)).toBe(
      copy.wizard.validation.invalidDate,
    );
    expect(resolveStartError("out_of_range", copy)).toBe(
      copy.wizard.validation.outOfRange,
    );
    expect(resolveStartError("save_failed", copy)).toBe(
      copy.wizard.validation.saveFailed,
    );
  });
});

describe("PregnancyStartFlowScreen direct states", () => {
  const noop = () => {};

  function flowProps() {
    return {
      language: "en",
      locked: false,
      step: 1 as const,
      basis: "lmp" as const,
      dateValue: "",
      preview: {
        edd: null,
        eddLabel: null,
        weeks: null,
        days: null,
        gaLabel: null,
      },
      error: "",
      isSaving: false,
      onBasisSelect: noop,
      onDateChange: noop,
      onBack: noop,
      onNext: noop,
      onConfirm: noop,
      onCancel: noop,
      fetusCount: undefined,
      chorionicity: undefined,
      onFetusCountSelect: noop,
      onChorionicitySelect: noop,
    };
  }

  it("renders the locked card with a CTA when a premium CTA handler is wired", async () => {
    const onPremiumCTAPress = jest.fn();
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyStartFlowScreen
          {...flowProps()}
          locked
          onPremiumCTAPress={onPremiumCTAPress}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("pregnancy-start-lock-cta").props.children).toBe(
      getPregnancyCopy("en").entryCard.lockedCta,
    );
    await fireEvent.press(screen.getByTestId("pregnancy-start-lock"));
    expect(onPremiumCTAPress).toHaveBeenCalled();
  });

  it("offers the birth-date start on the basis step only when a handler is wired", async () => {
    const onAlreadyGaveBirthPress = jest.fn();
    const view = await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyStartFlowScreen
          {...flowProps()}
          onAlreadyGaveBirthPress={onAlreadyGaveBirthPress}
        />
      </AppPreferencesTestProvider>,
    );

    await fireEvent.press(
      screen.getByTestId("pregnancy-start-already-gave-birth-button"),
    );
    expect(onAlreadyGaveBirthPress).toHaveBeenCalledTimes(1);
    await view.unmount();

    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyStartFlowScreen {...flowProps()} />
      </AppPreferencesTestProvider>,
    );
    expect(screen.queryByTestId("pregnancy-start-already-gave-birth-button")).toBeNull();
  });

  it("renders an empty confirm summary when the preview has no computed dates", async () => {
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyStartFlowScreen {...flowProps()} step={3} />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("pregnancy-start-confirm-edd").props.children,
    ).toBe("");
  });
});
