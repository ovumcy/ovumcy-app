import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import {
  buildCalendarPredictionNotice,
  dismissCalendarPredictionNotice,
} from "./calendar-notice-service";

const IRREGULAR_NOTICE = "calendar_irregular_prediction_notice_v1";

describe("dismissCalendarPredictionNotice", () => {
  it("stores the dismissal on the profile stored now", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...(await storage.readProfileRecord()),
      themeOverride: "dark",
    });

    const dismissed = await dismissCalendarPredictionNotice(storage, IRREGULAR_NOTICE);

    expect(dismissed).toEqual(
      expect.objectContaining({
        dismissedCalendarPredictionNoticeKey: IRREGULAR_NOTICE,
        themeOverride: "dark",
      }),
    );
    await expect(storage.readProfileRecord()).resolves.toEqual(dismissed);
    await expect(dismissCalendarPredictionNotice(storage, IRREGULAR_NOTICE)).resolves.toEqual(
      dismissed,
    );
  });

  it("writes nothing for a notice dismissed before", async () => {
    const storage = createLocalAppStorageMock();
    const stored = {
      ...(await storage.readProfileRecord()),
      dismissedCalendarPredictionNoticeKey: IRREGULAR_NOTICE,
    } as const;
    jest.mocked(storage.readProfileRecord).mockResolvedValue(stored);

    await expect(dismissCalendarPredictionNotice(storage, IRREGULAR_NOTICE)).resolves.toEqual(
      stored,
    );
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });
});

describe("buildCalendarPredictionNotice without options", () => {
  it("resolves the persistent mode notices exactly as before the options parameter existed", () => {
    const notice = buildCalendarPredictionNotice(
      {
        dismissedCalendarPredictionNoticeKey: null,
        irregularCycle: true,
        unpredictableCycle: false,
      },
      "en",
    );

    expect(notice).toEqual(
      expect.objectContaining({
        dismissalScope: "persistent",
        key: "calendar_irregular_prediction_notice_v1",
      }),
    );
  });
});

describe("calendar awaiting-cycle-start notice", () => {
  const base = {
    dismissedCalendarPredictionNoticeKey: null,
    irregularCycle: false,
    unpredictableCycle: false,
  };

  it("explains the empty calendar as a session notice when no cycle start exists", () => {
    expect(
      buildCalendarPredictionNotice(base, "en", { awaitingCycleStart: true }),
    ).toEqual({
      dismissalScope: "session",
      dismissLabel: "Dismiss notice",
      key: "calendar_awaiting_cycle_start_notice_v1",
      message: expect.stringContaining("No cycle start is logged yet"),
    });
  });

  it("outranks the irregular notice but yields to pregnancy and facts-only", () => {
    const awaiting = { awaitingCycleStart: true };
    expect(
      buildCalendarPredictionNotice({ ...base, irregularCycle: true }, "en", awaiting)?.key,
    ).toBe("calendar_awaiting_cycle_start_notice_v1");
    expect(
      buildCalendarPredictionNotice({ ...base, unpredictableCycle: true }, "en", awaiting)?.key,
    ).toBe("calendar_unpredictable_prediction_notice_v1");
    expect(
      buildCalendarPredictionNotice(base, "en", { ...awaiting, pregnancyActive: true })?.key,
    ).toBe("calendar_pregnancy_paused_prediction_notice_v1");
  });
});
