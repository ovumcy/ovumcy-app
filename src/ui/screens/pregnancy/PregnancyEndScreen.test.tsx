import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import { createPregnancyRecord } from "../../../models/pregnancy";
import { createPostpartumRecord } from "../../../models/postpartum";
import { createScreeningResponse } from "../../../models/screening";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import { syncManagedPartnerSharedProjections } from "../../../services/managed-partner-share-sync-service";
import { addDays, parseLocalDate } from "../../../services/profile-settings-policy";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { createLocalAppStorageMock } from "../../../test/create-local-app-storage-mock";
import { getPregnancyEndCopy } from "../../../i18n/pregnancy-end-copy";
import { getPregnancyCopy } from "../../../i18n/pregnancy-copy";
import { getPostpartumCopy } from "../../../i18n/postpartum-copy";
import { getScreeningCopy } from "../../../i18n/screening-copy";
import { openConfirmation } from "../../confirm/open-confirmation";
import { readPostpartumScreeningIntent } from "../../navigation/route-intent";
import {
  PregnancyEndScreen,
  resolveDirectStartError,
  resolveUpdateDueDatePrefill,
  resolveUpdateEddError,
} from "./PregnancyEndScreen";

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useFocusEffect: jest.fn(),
  useRouter: () => ({ replace: mockReplace, push: mockPush, back: mockBack }),
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));

jest.mock("../../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
  openLeaveConfirmation: jest.fn(),
}));

jest.mock("../../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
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

jest.mock("../../../services/managed-partner-share-sync-service", () => ({
  syncManagedPartnerSharedProjections: jest
    .fn()
    .mockResolvedValue({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] }),
}));

const mockOpenConfirmation = jest.mocked(openConfirmation);
const mockChallenge = jest.mocked(requestSensitiveActionChallenge);
const mockSyncPartnerProjections = jest.mocked(syncManagedPartnerSharedProjections);

const EDD = "2026-10-08";

function activeRecord() {
  return createPregnancyRecord({
    edd: EDD,
    eddBasis: "lmp",
    lmpDate: "2026-01-01",
    startedAt: "2026-03-01",
  });
}

function endedRecord() {
  return {
    ...activeRecord(),
    status: "ended" as const,
    endedAt: "2026-05-01",
    endReason: "birth" as const,
    modeOfDelivery: null,
  };
}

// `now` (Date) that makes calcGestationalAge(EDD, formatLocalDate(now))
// report `gaDays`, mirroring pregnancy-timeline-service.test.ts's identical
// helper.
function nowForGaDays(gaDays: number): Date {
  return addDays(parseLocalDate(EDD)!, gaDays - 280);
}

// loadPostpartumUnlocked defaults to LOCKED so every pre-existing birth
// test navigates to the dashboard exactly as before; postpartum-offer tests
// inject an unlocked resolver explicitly.
async function renderEnd(
  storage = createLocalAppStorageMock(),
  reasonParam?: string,
  now: Date = new Date(2026, 5, 15),
  loadPostpartumUnlocked: () => Promise<boolean> = () => Promise.resolve(false),
) {
  return await render(
    <AppPreferencesTestProvider languageOverride="en">
      <PregnancyEndScreen
        now={now}
        reasonParam={reasonParam}
        storage={storage}
        loadPostpartumUnlocked={loadPostpartumUnlocked}
      />
    </AppPreferencesTestProvider>,
  );
}

const unlocked = () => Promise.resolve(true);

// Stateful storage so the after-birth offer flow works end-to-end: the birth
// end writes the ended record, and the subsequent startPostpartumFromBirth
// reads it back to derive the postpartum record.
function statefulBirthStorage() {
  let pregnancyRecords = [activeRecord()];
  const postpartumWrites: unknown[] = [];
  const storage = createLocalAppStorageMock({
    readActivePregnancy: jest.fn(
      async () => pregnancyRecords.find((r) => r.status === "active") ?? null,
    ),
    listPregnancyRecords: jest.fn(async () => pregnancyRecords),
    writePregnancyRecord: jest.fn(async (rec) => {
      pregnancyRecords = pregnancyRecords.map((r) => (r.id === rec.id ? rec : r));
    }),
    readActivePostpartum: jest.fn().mockResolvedValue(null),
    writePostpartumRecord: jest.fn(async (rec) => {
      postpartumWrites.push(rec);
    }),
  });
  return { storage, postpartumWrites };
}

function activeStorage() {
  const active = activeRecord();
  return createLocalAppStorageMock({
    readActivePregnancy: jest.fn().mockResolvedValue(active),
    listPregnancyRecords: jest.fn().mockResolvedValue([active]),
  });
}

// Multiples: a twins active record, for the plural birth-congratulations
// copy matrix.
function twinsActiveRecord() {
  return createPregnancyRecord({
    edd: EDD,
    eddBasis: "lmp",
    lmpDate: "2026-01-01",
    startedAt: "2026-03-01",
    fetusCount: 2,
  });
}

function twinsActiveStorage() {
  const active = twinsActiveRecord();
  return createLocalAppStorageMock({
    readActivePregnancy: jest.fn().mockResolvedValue(active),
    listPregnancyRecords: jest.fn().mockResolvedValue([active]),
  });
}

describe("PregnancyEndScreen", () => {
  afterEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockBack.mockReset();
    mockOpenConfirmation.mockReset();
    mockChallenge.mockReset();
  });

  it("ends a birth with the chosen mode of delivery and navigates to the dashboard", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    await renderEnd(storage, "birth");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-mode-cesarean"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-confirm-button"));

    await waitFor(() =>
      expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "ended",
          endReason: "birth",
          modeOfDelivery: "cesarean",
        }),
      ),
    );
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
  });

  it("ends a birth with a null mode of delivery when the question is skipped", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    await renderEnd(storage, "birth");

    // No mode selected — the default is "skip" (null).
    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

    await waitFor(() =>
      expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "ended",
          endReason: "birth",
          modeOfDelivery: null,
        }),
      ),
    );
  });

  describe("multiples: plural birth congratulations", () => {
    it("renders the singular congratulations and mode question for a singleton active pregnancy (unchanged)", async () => {
      await renderEnd(activeStorage(), "birth");

      const congratulations = await screen.findByTestId(
        "pregnancy-end-birth-congratulations",
      );
      expect(congratulations.props.children).toBe(
        "Congratulations on your new arrival. When you're ready, you can finish pregnancy tracking here.",
      );
      expect(screen.getByText("How was your baby born?")).toBeTruthy();
    });

    it("renders the plural congratulations and mode question when the active pregnancy is twins+", async () => {
      await renderEnd(twinsActiveStorage(), "birth");

      const congratulations = await screen.findByTestId(
        "pregnancy-end-birth-congratulations",
      );
      expect(congratulations.props.children).toBe(
        "Congratulations on your new arrivals. When you're ready, you can finish pregnancy tracking here.",
      );
      expect(screen.getByText("How were your babies born?")).toBeTruthy();
    });

    it("keeps loss copy untouched for a twins+ active pregnancy (no plural variant)", async () => {
      mockOpenConfirmation.mockResolvedValue(true);
      await renderEnd(twinsActiveStorage(), "loss");

      const acknowledgment = await screen.findByTestId(
        "pregnancy-end-acknowledgment",
      );
      expect(acknowledgment.props.children).toBe(
        "We're sorry you're going through this.",
      );
    });
  });

  it("renders neutral loss copy and ends with reason 'loss' (no mode question)", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    await renderEnd(storage, "loss");

    const acknowledgment = await screen.findByTestId(
      "pregnancy-end-acknowledgment",
    );
    expect(acknowledgment.props.children).toBe(
      "We're sorry you're going through this.",
    );
    // No mode-of-delivery question on the loss path.
    expect(screen.queryByTestId("pregnancy-end-mode-vaginal")).toBeNull();

    await fireEvent.press(screen.getByTestId("pregnancy-end-confirm-button"));

    await waitFor(() =>
      expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
        expect.objectContaining({ endReason: "loss", modeOfDelivery: null }),
      ),
    );
  });

  it("keeps tracking when the confirm dialog is dismissed (service not called)", async () => {
    // A dialog dismissal / cancel resolves to false — the destructive end must
    // NOT run.
    mockOpenConfirmation.mockResolvedValue(false);
    const storage = activeStorage();
    await renderEnd(storage, "loss");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalled());
    expect(storage.writePregnancyRecord).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("offers all three reasons on the manage screen, including birth pre-term", async () => {
    // now = 2026-06-15 with EDD 2026-10-08 → ~week 23 (well before the term
    // CTA appears on the dashboard, but at/above the week-20 birth-option
    // threshold — see BIRTH_OPTION_MIN_WEEK): the manage route offers the
    // birth path from week 20 onward, well before the dashboard's own
    // prominent term CTA — it is the path for preterm births past that
    // point (see the "birth option visibility" suite below for the
    // below-threshold case).
    const storage = activeStorage();
    await renderEnd(storage);

    expect(await screen.findByTestId("pregnancy-end-reason-birth")).toBeTruthy();
    expect(screen.getByTestId("pregnancy-end-reason-loss")).toBeTruthy();
    expect(screen.getByTestId("pregnancy-end-reason-other")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("pregnancy-end-reason-birth"));
    expect(await screen.findByTestId("pregnancy-end-birth-card")).toBeTruthy();

    // Back returns to the choice screen; the loss path opens the same way.
    await fireEvent.press(screen.getByTestId("pregnancy-end-back-button"));
    await fireEvent.press(await screen.findByTestId("pregnancy-end-reason-loss"));
    expect(await screen.findByTestId("pregnancy-end-loss-card")).toBeTruthy();
  });

  it("gates hard delete behind device auth — a failed challenge does not delete", async () => {
    mockChallenge.mockResolvedValue({ ok: false, reason: "failed" });
    const storage = activeStorage();
    await renderEnd(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));

    await waitFor(() => expect(mockChallenge).toHaveBeenCalled());
    expect(storage.deleteAllPregnancyData).not.toHaveBeenCalled();
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
    expect(await screen.findByTestId("pregnancy-end-delete-error")).toBeTruthy();
  });

  it("hard-deletes after device auth and an explicit confirm, then navigates back", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    await renderEnd(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));

    await waitFor(() =>
      expect(storage.deleteAllPregnancyData).toHaveBeenCalledTimes(1),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it("does not delete when the confirm dialog is dismissed after device auth", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(false);
    const storage = activeStorage();
    await renderEnd(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalled());
    expect(storage.deleteAllPregnancyData).not.toHaveBeenCalled();
  });

  it("shows the management + delete state when no pregnancy is active but ended records exist", async () => {
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listPregnancyRecords: jest.fn().mockResolvedValue([endedRecord()]),
    });
    await renderEnd(storage);

    expect(await screen.findByTestId("pregnancy-end-manage-card")).toBeTruthy();
    expect(screen.getByTestId("pregnancy-end-delete-button")).toBeTruthy();
    // No end-flow choices without an active pregnancy.
    expect(screen.queryByTestId("pregnancy-end-choice-card")).toBeNull();
  });

  it("shows the empty state when there is no pregnancy data at all", async () => {
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listPregnancyRecords: jest.fn().mockResolvedValue([]),
    });
    await renderEnd(storage);

    expect(await screen.findByTestId("pregnancy-end-empty-body")).toBeTruthy();
    expect(screen.queryByTestId("pregnancy-end-delete-button")).toBeNull();
  });

  it("renders the pregnancy disclaimer on the end screen", async () => {
    await renderEnd(activeStorage());
    expect(await screen.findByTestId("pregnancy-end-disclaimer")).toBeTruthy();
  });

  it.each(["loss", "other"] as const)(
    "drops the pregnancy timing disclaimer on the %s step",
    async (reason) => {
      await renderEnd(activeStorage());

      await fireEvent.press(await screen.findByTestId(`pregnancy-end-reason-${reason}`));

      expect(await screen.findByTestId(`pregnancy-end-${reason}-card`)).toBeTruthy();
      expect(screen.queryByTestId("pregnancy-end-disclaimer")).toBeNull();
    },
  );

  describe("birth option visibility (CHANGE 2, week-20 loss-taxonomy gate)", () => {
    it("hides the birth option at 19+6, keeping loss and other", async () => {
      await renderEnd(activeStorage(), undefined, nowForGaDays(19 * 7 + 6));

      await screen.findByTestId("pregnancy-end-choice-card");
      expect(screen.queryByTestId("pregnancy-end-reason-birth")).toBeNull();
      expect(screen.getByTestId("pregnancy-end-reason-loss")).toBeTruthy();
      expect(screen.getByTestId("pregnancy-end-reason-other")).toBeTruthy();
    });

    it("shows all three reasons at 20+0", async () => {
      await renderEnd(activeStorage(), undefined, nowForGaDays(20 * 7));

      expect(await screen.findByTestId("pregnancy-end-reason-birth")).toBeTruthy();
      expect(screen.getByTestId("pregnancy-end-reason-loss")).toBeTruthy();
      expect(screen.getByTestId("pregnancy-end-reason-other")).toBeTruthy();
    });

    it("falls the birth deep link back to the choice screen below week 20, never the congratulations card", async () => {
      await renderEnd(activeStorage(), "birth", nowForGaDays(19 * 7 + 6));

      await screen.findByTestId("pregnancy-end-choice-card");
      expect(screen.queryByTestId("pregnancy-end-birth-card")).toBeNull();
      expect(screen.queryByTestId("pregnancy-end-birth-congratulations")).toBeNull();
      expect(screen.queryByTestId("pregnancy-end-reason-birth")).toBeNull();
    });

    it("still honors the birth deep link at 20+0 (at the threshold)", async () => {
      await renderEnd(activeStorage(), "birth", nowForGaDays(20 * 7));

      expect(await screen.findByTestId("pregnancy-end-birth-card")).toBeTruthy();
    });
  });

  describe("update due date(clinician re-dating)", () => {
    it("shows the row only while a pregnancy is active", async () => {
      await renderEnd(activeStorage());
      expect(
        await screen.findByTestId("pregnancy-end-update-due-date-row"),
      ).toBeTruthy();
    });

    it("hides the row when no pregnancy is active (manage/empty states)", async () => {
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listPregnancyRecords: jest.fn().mockResolvedValue([endedRecord()]),
      });
      await renderEnd(storage);

      await screen.findByTestId("pregnancy-end-manage-card");
      expect(
        screen.queryByTestId("pregnancy-end-update-due-date-row"),
      ).toBeNull();
    });

    it("prefills the current edd, then updates it end-to-end and navigates to the dashboard", async () => {
      const active = activeRecord();
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(active),
        listPregnancyRecords: jest.fn().mockResolvedValue([active]),
      });
      await renderEnd(storage);

      await fireEvent.press(
        await screen.findByTestId("pregnancy-end-update-due-date-row"),
      );

      const dateInput = await screen.findByTestId(
        "pregnancy-end-update-due-date-input",
      );
      // Prefilled from the active record's current edd.
      expect(dateInput.props.value).toBe(EDD);

      await fireEvent.press(
        screen.getByTestId("pregnancy-end-update-due-date-basis-manual"),
      );
      await fireEvent.changeText(dateInput, "2026-11-05");
      await fireEvent.press(
        screen.getByTestId("pregnancy-end-update-due-date-confirm-button"),
      );

      await waitFor(() =>
        expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
          expect.objectContaining({
            // Identity/history fields carry over untouched; only edd/eddBasis change.
            id: active.id,
            startedAt: active.startedAt,
            status: "active",
            edd: "2026-11-05",
            eddBasis: "manual",
          }),
        ),
      );
      expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
    });

    it("returns to the choice screen when cancelled, without saving", async () => {
      const storage = activeStorage();
      await renderEnd(storage);

      await fireEvent.press(
        await screen.findByTestId("pregnancy-end-update-due-date-row"),
      );
      await screen.findByTestId("pregnancy-end-update-due-date-step");

      await fireEvent.press(
        screen.getByTestId("pregnancy-end-update-due-date-back-button"),
      );

      expect(await screen.findByTestId("pregnancy-end-choice-card")).toBeTruthy();
      expect(storage.writePregnancyRecord).not.toHaveBeenCalled();
    });

    it("shows a validation error for an out-of-range date and does not save", async () => {
      const storage = activeStorage();
      await renderEnd(storage);

      await fireEvent.press(
        await screen.findByTestId("pregnancy-end-update-due-date-row"),
      );
      const dateInput = await screen.findByTestId(
        "pregnancy-end-update-due-date-input",
      );
      await fireEvent.changeText(dateInput, "2028-01-01");
      await fireEvent.press(
        screen.getByTestId("pregnancy-end-update-due-date-confirm-button"),
      );

      expect(
        await screen.findByTestId("pregnancy-end-update-due-date-error"),
      ).toBeTruthy();
      expect(storage.writePregnancyRecord).not.toHaveBeenCalled();
    });
  });

  describe("postpartum offer + management", () => {
    it("offers postpartum tracking after a confirmed birth when premium is unlocked, and starts it with the copied mode of delivery", async () => {
      mockOpenConfirmation.mockResolvedValue(true);
      const { storage, postpartumWrites } = statefulBirthStorage();
      await renderEnd(storage, "birth", new Date(2026, 5, 15), unlocked);

      await fireEvent.press(await screen.findByTestId("pregnancy-end-mode-cesarean"));
      await fireEvent.press(screen.getByTestId("pregnancy-end-confirm-button"));

      // The offer step appears instead of navigating straight to the dashboard.
      await screen.findByTestId("pregnancy-end-postpartum-offer-card");
      expect(mockReplace).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByTestId("pregnancy-end-postpartum-offer-start"));

      await waitFor(() => expect(postpartumWrites).toHaveLength(1));
      expect(postpartumWrites[0]).toEqual(
        expect.objectContaining({
          status: "active",
          // startedAt copied from the birth's endedAt (today), mode copied.
          startedAt: "2026-06-15",
          modeOfDelivery: "cesarean",
        }),
      );
      expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
    });

    it("declining the offer leaves no postpartum record and goes to the dashboard", async () => {
      mockOpenConfirmation.mockResolvedValue(true);
      const { storage, postpartumWrites } = statefulBirthStorage();
      await renderEnd(storage, "birth", new Date(2026, 5, 15), unlocked);

      await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));
      await fireEvent.press(
        await screen.findByTestId("pregnancy-end-postpartum-offer-decline"),
      );

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"),
      );
      expect(postpartumWrites).toHaveLength(0);
      expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
    });

    it("never offers postpartum after a loss, even when premium is unlocked (rule B8)", async () => {
      mockOpenConfirmation.mockResolvedValue(true);
      const storage = activeStorage();
      await renderEnd(storage, "loss", new Date(2026, 5, 15), unlocked);

      await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"),
      );
      expect(
        screen.queryByTestId("pregnancy-end-postpartum-offer-card"),
      ).toBeNull();
      expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
    });

    it("goes straight to the dashboard after a birth when premium is locked (offer gated)", async () => {
      mockOpenConfirmation.mockResolvedValue(true);
      const storage = activeStorage();
      await renderEnd(storage, "birth"); // default loadPostpartumUnlocked = locked

      await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"),
      );
      expect(
        screen.queryByTestId("pregnancy-end-postpartum-offer-card"),
      ).toBeNull();
    });

    it("never shows the offer on a bare ?reason=birth deep link (needs a just-confirmed birth in-session)", async () => {
      await renderEnd(activeStorage(), "birth", new Date(2026, 5, 15), unlocked);

      // The birth confirm step renders; the offer only appears AFTER confirming.
      expect(await screen.findByTestId("pregnancy-end-birth-card")).toBeTruthy();
      expect(
        screen.queryByTestId("pregnancy-end-postpartum-offer-card"),
      ).toBeNull();
    });

    it("offers a delayed start on the manage screen only within the 8-week window and unlocked", async () => {
      // Recent ended birth (endedAt 2026-05-01, ~45 days before now) + unlocked.
      const recent = {
        ...endedRecord(),
        endedAt: "2026-05-01",
        endReason: "birth" as const,
      };
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listPregnancyRecords: jest.fn().mockResolvedValue([recent]),
      });
      await renderEnd(storage, undefined, new Date(2026, 5, 15), unlocked);

      expect(
        await screen.findByTestId("pregnancy-end-postpartum-start-card"),
      ).toBeTruthy();
    });

    it("hides the delayed start beyond the 8-week window", async () => {
      const old = {
        ...endedRecord(),
        endedAt: "2026-01-01", // > 8 weeks before now
        endReason: "birth" as const,
      };
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listPregnancyRecords: jest.fn().mockResolvedValue([old]),
      });
      await renderEnd(storage, undefined, new Date(2026, 5, 15), unlocked);

      await screen.findByTestId("pregnancy-end-manage-card");
      expect(
        screen.queryByTestId("pregnancy-end-postpartum-start-card"),
      ).toBeNull();
    });

    it("hides the delayed start within the window when premium is locked", async () => {
      const recent = {
        ...endedRecord(),
        endedAt: "2026-05-01",
        endReason: "birth" as const,
      };
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listPregnancyRecords: jest.fn().mockResolvedValue([recent]),
      });
      await renderEnd(storage, undefined, new Date(2026, 5, 15)); // locked

      await screen.findByTestId("pregnancy-end-manage-card");
      expect(
        screen.queryByTestId("pregnancy-end-postpartum-start-card"),
      ).toBeNull();
    });

    it("shows End + Delete rows when a postpartum is active and ends it on confirm", async () => {
      mockOpenConfirmation.mockResolvedValue(true);
      const active = createPostpartumRecord({
        startedAt: "2026-06-01",
        modeOfDelivery: "vaginal",
      });
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listPregnancyRecords: jest.fn().mockResolvedValue([]),
        readActivePostpartum: jest.fn().mockResolvedValue(active),
        listPostpartumRecords: jest.fn().mockResolvedValue([active]),
      });
      await renderEnd(storage);

      await fireEvent.press(
        await screen.findByTestId("pregnancy-end-postpartum-end-button"),
      );

      await waitFor(() =>
        expect(storage.writePostpartumRecord).toHaveBeenCalledWith(
          expect.objectContaining({ status: "ended", endReason: "manual" }),
        ),
      );
      expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
      // The delete danger action is available too.
      expect(
        screen.getByTestId("pregnancy-end-postpartum-delete-card"),
      ).toBeTruthy();
    });

    it("hard-deletes postpartum data behind device auth + confirm, leaving pregnancy delete separate", async () => {
      mockChallenge.mockResolvedValue({ ok: true });
      mockOpenConfirmation.mockResolvedValue(true);
      const active = createPostpartumRecord({ startedAt: "2026-06-01" });
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listPregnancyRecords: jest.fn().mockResolvedValue([]),
        readActivePostpartum: jest.fn().mockResolvedValue(active),
        listPostpartumRecords: jest.fn().mockResolvedValue([active]),
      });
      await renderEnd(storage);

      await fireEvent.press(
        await screen.findByTestId("pregnancy-end-postpartum-delete-button"),
      );

      await waitFor(() =>
        expect(storage.deleteAllPostpartumData).toHaveBeenCalledTimes(1),
      );
      // Postpartum delete does not touch the pregnancy data class.
      expect(storage.deleteAllPregnancyData).not.toHaveBeenCalled();
      expect(mockBack).toHaveBeenCalled();
    });

    it("hard-deletes screening data behind device auth + confirm, separate from postpartum", async () => {
      mockChallenge.mockResolvedValue({ ok: true });
      mockOpenConfirmation.mockResolvedValue(true);
      const active = createPostpartumRecord({ startedAt: "2026-06-01" });
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listPregnancyRecords: jest.fn().mockResolvedValue([]),
        readActivePostpartum: jest.fn().mockResolvedValue(active),
        listPostpartumRecords: jest.fn().mockResolvedValue([active]),
        listScreeningResponses: jest.fn().mockResolvedValue([
          createScreeningResponse({
            date: "2026-06-15",
            answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
          }),
        ]),
      });
      await renderEnd(storage);

      await fireEvent.press(
        await screen.findByTestId("pregnancy-end-screening-delete-button"),
      );

      await waitFor(() =>
        expect(storage.deleteAllScreeningData).toHaveBeenCalledTimes(1),
      );
      // Screening delete is its own class — it never touches postpartum or
      // pregnancy data.
      expect(storage.deleteAllPostpartumData).not.toHaveBeenCalled();
      expect(storage.deleteAllPregnancyData).not.toHaveBeenCalled();
      expect(mockBack).toHaveBeenCalled();
    });

    it("does not delete screening data when the device-auth gate is unavailable", async () => {
      mockChallenge.mockResolvedValue({ ok: false, reason: "unavailable" });
      const storage = createLocalAppStorageMock({
        readActivePregnancy: jest.fn().mockResolvedValue(null),
        listPregnancyRecords: jest.fn().mockResolvedValue([]),
        listScreeningResponses: jest.fn().mockResolvedValue([
          createScreeningResponse({
            date: "2026-06-15",
            answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
          }),
        ]),
      });
      await renderEnd(storage);

      await fireEvent.press(
        await screen.findByTestId("pregnancy-end-screening-delete-button"),
      );

      await screen.findByTestId("pregnancy-end-screening-delete-error");
      expect(storage.deleteAllScreeningData).not.toHaveBeenCalled();
      expect(mockOpenConfirmation).not.toHaveBeenCalled();
    });
  });
describe("failure and device-auth paths", () => {
  it("surfaces a failed end without leaving the screen", async () => {
    mockOpenConfirmation.mockResolvedValueOnce(true);
    const storage = activeStorage();
    (storage.writePregnancyRecord as jest.Mock).mockRejectedValue(new Error("busy"));
    await renderEnd(storage, "birth");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

    expect(
      await screen.findByText(getPregnancyEndCopy("en").status.endFailed),
    ).toBeTruthy();
  });

  it("surfaces a failed postpartum start on the post-birth offer", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const { storage } = statefulBirthStorage();
    (storage.writePostpartumRecord as jest.Mock).mockRejectedValue(
      new Error("busy"),
    );
    await renderEnd(storage, "birth", new Date(2026, 5, 15), unlocked);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-mode-cesarean"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-confirm-button"));
    await screen.findByTestId("pregnancy-end-postpartum-offer-card");
    await fireEvent.press(screen.getByTestId("pregnancy-end-postpartum-offer-start"));

    expect(
      await screen.findByText(getPostpartumCopy("en").status.startFailed),
    ).toBeTruthy();
  });

  it("covers the 'other' reason path, cancel, and both end-postpartum sides", async () => {
    mockOpenConfirmation.mockResolvedValue(false);
    const storage = activeStorage();
    await renderEnd(storage, "other");

    // Declined confirm keeps the pregnancy.
    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));
    expect(storage.writePregnancyRecord).not.toHaveBeenCalled();

    // Back returns to the reason choice; cancel there leaves the screen.
    await fireEvent.press(screen.getByTestId("pregnancy-end-back-button"));
    await fireEvent.press(await screen.findByTestId("pregnancy-end-choice-cancel-button"));
    expect(mockBack).toHaveBeenCalled();
  });

  it("ends an active postpartum from the manage surface, then surfaces a failure on retry", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const write = jest.fn().mockRejectedValue(new Error("busy"));
    const storage = createLocalAppStorageMock({
      readActivePostpartum: jest.fn().mockResolvedValue({
          id: "pp_active",
          status: "active",
          startedAt: "2026-05-01",
          modeOfDelivery: null,
          endedAt: null,
          endReason: null,
        }),
      listPostpartumRecords: jest.fn().mockResolvedValue([{
          id: "pp_active",
          status: "active",
          startedAt: "2026-05-01",
          modeOfDelivery: null,
          endedAt: null,
          endReason: null,
        }]),
      writePostpartumRecord: write,
    });
    await renderEnd(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-postpartum-end-button"));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByTestId("pregnancy-end-postpartum-error"),
    ).toBeTruthy();
  });

  it("keeps postpartum when the manage-surface end confirm is declined", async () => {
    mockOpenConfirmation.mockResolvedValue(false);
    const storage = createLocalAppStorageMock({
      readActivePostpartum: jest.fn().mockResolvedValue({
        id: "pp_active",
        status: "active",
        startedAt: "2026-05-01",
        modeOfDelivery: null,
        endedAt: null,
        endReason: null,
      }),
      listPostpartumRecords: jest.fn().mockResolvedValue([{
        id: "pp_active",
        status: "active",
        startedAt: "2026-05-01",
        modeOfDelivery: null,
        endedAt: null,
        endReason: null,
      }]),
    });
    await renderEnd(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-postpartum-end-button"));
    await act(async () => {});
    expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
  });

  it("maps the pregnancy hard-delete auth and storage failures", async () => {
    const storage = activeStorage();
    (storage.deleteAllPregnancyData as jest.Mock).mockRejectedValue(
      new Error("busy"),
    );
    const del = getPregnancyEndCopy("en").delete;
    await renderEnd(storage);

    mockChallenge.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));
    expect(await screen.findByText(del.status.deviceAuthUnavailable)).toBeTruthy();

    mockChallenge.mockResolvedValueOnce({ ok: true });
    mockOpenConfirmation.mockResolvedValueOnce(true);
    await fireEvent.press(screen.getByTestId("pregnancy-end-delete-button"));
    expect(await screen.findByText(del.status.failed)).toBeTruthy();
  });

  it("maps the update-due-date validation errors through the shared wizard copy", async () => {
    const storage = activeStorage();
    (storage.writePregnancyRecord as jest.Mock).mockRejectedValue(
      new Error("busy"),
    );
    const validation = getPregnancyCopy("en").wizard.validation;
    await renderEnd(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-update-due-date-row"));
    const input = await screen.findByTestId("pregnancy-end-update-due-date-input");

    await fireEvent.changeText(input, "");
    await fireEvent.press(screen.getByTestId("pregnancy-end-update-due-date-confirm-button"));
    expect(await screen.findByText(validation.missingDate)).toBeTruthy();

    await fireEvent.changeText(input, "2026-99-99");
    await fireEvent.press(screen.getByTestId("pregnancy-end-update-due-date-confirm-button"));
    expect(await screen.findByText(validation.invalidDate)).toBeTruthy();

    // The number pad has no hyphen: the field puts them in.
    await fireEvent.changeText(input, "20261105");
    expect(input.props.value).toBe("2026-11-05");
    await fireEvent.press(screen.getByTestId("pregnancy-end-update-due-date-confirm-button"));
    expect(await screen.findByText(validation.saveFailed)).toBeTruthy();
  });


  it("maps every device-auth outcome for the postpartum delete", async () => {
    const storage = createLocalAppStorageMock({
      listPostpartumRecords: jest.fn().mockResolvedValue([
        {
          id: "pp1",
          status: "ended",
          startedAt: "2026-01-01",
          modeOfDelivery: null,
          endedAt: "2026-03-01",
          endReason: "manual",
        },
      ]),
    });
    const del = getPostpartumCopy("en").delete;
    await renderEnd(storage);

    mockChallenge.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
    await fireEvent.press(await screen.findByTestId("pregnancy-end-postpartum-delete-button"));
    expect(await screen.findByText(del.status.deviceAuthUnavailable)).toBeTruthy();

    mockChallenge.mockResolvedValueOnce({ ok: false, reason: "failed" });
    await fireEvent.press(screen.getByTestId("pregnancy-end-postpartum-delete-button"));
    expect(await screen.findByText(del.status.deviceAuthFailed)).toBeTruthy();

    mockChallenge.mockResolvedValueOnce({ ok: true });
    mockOpenConfirmation.mockResolvedValueOnce(true);
    (storage.deleteAllPostpartumData as jest.Mock).mockRejectedValue(new Error("busy"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-postpartum-delete-button"));
    expect(await screen.findByText(del.status.failed)).toBeTruthy();
  });

  it("maps device-auth failure and storage failure for the screening delete", async () => {
    const storage = createLocalAppStorageMock({
      listScreeningResponses: jest.fn().mockResolvedValue([
        {
          id: "s1",
          date: "2026-03-01",
          instrument: "epds",
          answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
          score: 0,
          selfHarmFlag: false,
        },
      ]),
    });
    const del = getScreeningCopy("en").delete;
    await renderEnd(storage);

    mockChallenge.mockResolvedValueOnce({ ok: false, reason: "failed" });
    await fireEvent.press(await screen.findByTestId("pregnancy-end-screening-delete-button"));
    expect(await screen.findByText(del.status.deviceAuthFailed)).toBeTruthy();

    mockChallenge.mockResolvedValueOnce({ ok: true });
    mockOpenConfirmation.mockResolvedValueOnce(true);
    (storage.deleteAllScreeningData as jest.Mock).mockRejectedValue(new Error("busy"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-screening-delete-button"));
    expect(await screen.findByText(del.status.failed)).toBeTruthy();
  });
});

describe("handler edges", () => {
  it("selecting Skip after a mode clears it back to null on the persisted record", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    await renderEnd(storage, "birth");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-mode-vaginal"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-mode-skip"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-confirm-button"));

    await waitFor(() =>
      expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
        expect.objectContaining({ endReason: "birth", modeOfDelivery: null }),
      ),
    );
  });

  it("surfaces a failed loss ending on the loss step", async () => {
    mockOpenConfirmation.mockResolvedValueOnce(true);
    const storage = activeStorage();
    (storage.writePregnancyRecord as jest.Mock).mockRejectedValue(
      new Error("busy"),
    );
    await renderEnd(storage, "loss");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

    expect(
      await screen.findByText(getPregnancyEndCopy("en").status.endFailed),
    ).toBeTruthy();
  });

  it("surfaces a failed delayed postpartum start on its manage card", async () => {
    const recent = {
      ...endedRecord(),
      endedAt: "2026-05-01",
      endReason: "birth" as const,
    };
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listPregnancyRecords: jest.fn().mockResolvedValue([recent]),
      writePostpartumRecord: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await renderEnd(storage, undefined, new Date(2026, 5, 15), unlocked);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-start-button"),
    );

    expect(
      await screen.findByText(getPostpartumCopy("en").status.startFailed),
    ).toBeTruthy();
    expect(
      screen.getByTestId("pregnancy-end-postpartum-start-card"),
    ).toBeTruthy();
  });

  it("stays silent when the pregnancy-delete device-auth challenge is cancelled", async () => {
    mockChallenge.mockResolvedValue({ ok: false, reason: "cancelled" });
    const storage = activeStorage();
    await renderEnd(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));

    await waitFor(() => expect(mockChallenge).toHaveBeenCalled());
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
    expect(screen.queryByTestId("pregnancy-end-delete-error")).toBeNull();
  });

  it("stays silent when the postpartum and screening delete challenges are cancelled", async () => {
    mockChallenge.mockResolvedValue({ ok: false, reason: "cancelled" });
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listPostpartumRecords: jest
        .fn()
        .mockResolvedValue([createPostpartumRecord({ startedAt: "2026-04-01" })]),
      listScreeningResponses: jest.fn().mockResolvedValue([
        createScreeningResponse({
          date: "2026-06-01",
          answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        }),
      ]),
    });
    await renderEnd(storage);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-delete-button"),
    );
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-screening-delete-button"),
    );

    await waitFor(() => expect(mockChallenge).toHaveBeenCalledTimes(2));
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("pregnancy-end-postpartum-delete-error"),
    ).toBeNull();
    expect(
      screen.queryByTestId("pregnancy-end-screening-delete-error"),
    ).toBeNull();
  });

  it("keeps postpartum and screening data when their delete confirms are declined", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(false);
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listPostpartumRecords: jest
        .fn()
        .mockResolvedValue([createPostpartumRecord({ startedAt: "2026-04-01" })]),
      listScreeningResponses: jest.fn().mockResolvedValue([
        createScreeningResponse({
          date: "2026-06-01",
          answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        }),
      ]),
    });
    await renderEnd(storage);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-delete-button"),
    );
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-screening-delete-button"),
    );

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(2));
    expect(storage.deleteAllPostpartumData).not.toHaveBeenCalled();
    expect(storage.deleteAllScreeningData).not.toHaveBeenCalled();
  });

  it("unmounts cleanly while the initial load is still in flight", async () => {
    let resolveRecords: (value: unknown) => void = () => {};
    const storage = createLocalAppStorageMock({
      listPregnancyRecords: jest.fn().mockReturnValue(
        new Promise((resolve) => {
          resolveRecords = resolve;
        }),
      ),
    });
    // `endedRecord()` is a birth ended 2026-05-01, i.e. inside the delayed-start
    // window relative to the injected now. On a still-mounted screen this batch
    // would therefore go on to read the unlock; that read staying at zero is
    // what proves the unmount stopped the load, rather than the fixture simply
    // having nothing left to do.
    const recent = endedRecord();
    const loadPostpartumUnlocked = jest.fn(() => Promise.resolve(true));
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    const view = await renderEnd(
      storage,
      undefined,
      new Date(2026, 5, 15),
      loadPostpartumUnlocked,
    );
    // The load is genuinely mid-flight: the read was issued and left pending.
    expect(storage.listPregnancyRecords).toHaveBeenCalledTimes(1);

    const container = view.container;

    await expect(view.unmount()).resolves.toBeUndefined();
    resolveRecords([recent]);
    await act(async () => {});

    // The resolved batch lands after teardown: the load stops at the unmount
    // boundary instead of running on into the unlock read.
    expect(loadPostpartumUnlocked).not.toHaveBeenCalled();
    expect(container.children).toHaveLength(0);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("unmounts cleanly while the delayed-start unlock check is still in flight", async () => {
    let resolveUnlock: (value: boolean) => void = () => {};
    const recent = {
      ...endedRecord(),
      endedAt: "2026-05-01",
      endReason: "birth" as const,
    };
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listPregnancyRecords: jest.fn().mockResolvedValue([recent]),
    });
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const view = await renderEnd(
      storage,
      undefined,
      new Date(2026, 5, 15),
      () =>
        new Promise<boolean>((resolve) => {
          resolveUnlock = resolve;
        }),
    );
    // Let the first storage batch resolve so the load reaches the unlock read.
    await act(async () => {});
    // The offer state is still undecided: the unlock read is pending, so the
    // screen has not rendered the delayed-start offer.
    expect(screen.queryByTestId("pregnancy-end-postpartum-start-card")).toBeNull();

    const container = view.container;

    await expect(view.unmount()).resolves.toBeUndefined();
    resolveUnlock(true);
    await act(async () => {});

    // The unlock answer arrives after teardown: it never repaints the offer.
    expect(container.children).toHaveLength(0);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("renders with default wiring when no storage or clock is injected", async () => {
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyEndScreen />
      </AppPreferencesTestProvider>,
    );

    expect(await screen.findByTestId("pregnancy-end-empty-card")).toBeTruthy();
  });
});

describe("PregnancyEndScreen reminder rebuild", () => {
  function renderWithScheduler(
    storage: ReturnType<typeof createLocalAppStorageMock>,
    scheduler: { sync: jest.Mock },
    reasonParam?: string,
  ) {
    return render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyEndScreen
          now={new Date(2026, 5, 15)}
          reasonParam={reasonParam}
          reminderScheduler={scheduler}
          storage={storage}
          loadPostpartumUnlocked={() => Promise.resolve(false)}
        />
      </AppPreferencesTestProvider>,
    );
  }

  function newScheduler() {
    return { sync: jest.fn().mockResolvedValue("scheduled") };
  }

  async function submitDueDate(
    storage: ReturnType<typeof createLocalAppStorageMock>,
    scheduler: { sync: jest.Mock },
  ) {
    await renderWithScheduler(storage, scheduler);
    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-update-due-date-row"),
    );
    const input = await screen.findByTestId("pregnancy-end-update-due-date-input");
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-update-due-date-basis-manual"),
    );
    await fireEvent.changeText(input, "2026-11-05");
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-update-due-date-confirm-button"),
    );
  }

  afterEach(() => {
    mockReplace.mockReset();
    mockBack.mockReset();
    mockOpenConfirmation.mockReset();
    mockChallenge.mockReset();
  });

  it("rebuilds once after a confirmed end, never before the record is written", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const scheduler = newScheduler();
    const storage = activeStorage();
    await renderWithScheduler(storage, scheduler, "birth");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

    await waitFor(() => expect(scheduler.sync).toHaveBeenCalledTimes(1));
    expect(
      jest.mocked(storage.writePregnancyRecord).mock.invocationCallOrder[0],
    ).toBeLessThan(scheduler.sync.mock.invocationCallOrder[0]!);
  });

  it("does not rebuild when the end fails to save", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const scheduler = newScheduler();
    const storage = activeStorage();
    (storage.writePregnancyRecord as jest.Mock).mockRejectedValue(new Error("busy"));
    await renderWithScheduler(storage, scheduler, "birth");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

    expect(
      await screen.findByText(getPregnancyEndCopy("en").status.endFailed),
    ).toBeTruthy();
    expect(scheduler.sync).not.toHaveBeenCalled();
  });

  it("rebuilds once after a due-date change, after the record is written", async () => {
    const active = activeRecord();
    const scheduler = newScheduler();
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(active),
      listPregnancyRecords: jest.fn().mockResolvedValue([active]),
    });

    await submitDueDate(storage, scheduler);

    await waitFor(() => expect(scheduler.sync).toHaveBeenCalledTimes(1));
    expect(storage.writePregnancyRecord).toHaveBeenCalledTimes(1);
    expect(
      jest.mocked(storage.writePregnancyRecord).mock.invocationCallOrder[0],
    ).toBeLessThan(scheduler.sync.mock.invocationCallOrder[0]!);
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
  });

  it("does not rebuild when the due-date change fails to save", async () => {
    const active = activeRecord();
    const scheduler = newScheduler();
    const storage = createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(active),
      listPregnancyRecords: jest.fn().mockResolvedValue([active]),
      writePregnancyRecord: jest.fn().mockRejectedValue(new Error("busy")),
    });

    await submitDueDate(storage, scheduler);

    expect(
      await screen.findByText(getPregnancyCopy("en").wizard.validation.saveFailed),
    ).toBeTruthy();
    expect(scheduler.sync).not.toHaveBeenCalled();
  });

  it("rebuilds once after delete-all, after the delete", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(true);
    const scheduler = newScheduler();
    const storage = activeStorage();
    await renderWithScheduler(storage, scheduler);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));

    await waitFor(() => expect(scheduler.sync).toHaveBeenCalledTimes(1));
    expect(storage.deleteAllPregnancyData).toHaveBeenCalledTimes(1);
    expect(
      jest.mocked(storage.deleteAllPregnancyData).mock.invocationCallOrder[0],
    ).toBeLessThan(scheduler.sync.mock.invocationCallOrder[0]!);
    expect(mockBack).toHaveBeenCalled();
  });

  it("does not rebuild when delete-all fails", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(true);
    const scheduler = newScheduler();
    const storage = activeStorage();
    (storage.deleteAllPregnancyData as jest.Mock).mockRejectedValue(
      new Error("busy"),
    );
    await renderWithScheduler(storage, scheduler);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));

    expect(
      await screen.findByText(getPregnancyEndCopy("en").delete.status.failed),
    ).toBeTruthy();
    expect(scheduler.sync).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });
});

describe("PregnancyEndScreen partner projection push", () => {
  function renderEnd(
    storage: ReturnType<typeof createLocalAppStorageMock>,
    reasonParam?: string,
  ) {
    return render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyEndScreen
          now={new Date(2026, 5, 15)}
          reasonParam={reasonParam}
          reminderScheduler={{ sync: jest.fn().mockResolvedValue("scheduled") }}
          storage={storage}
          loadPostpartumUnlocked={() => Promise.resolve(false)}
        />
      </AppPreferencesTestProvider>,
    );
  }

  beforeEach(() => {
    mockSyncPartnerProjections.mockClear();
  });

  afterEach(() => {
    mockReplace.mockReset();
    mockBack.mockReset();
    mockOpenConfirmation.mockReset();
    mockChallenge.mockReset();
  });

  it("pushes the partner projection once after a confirmed end, after the record is written", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    await renderEnd(storage, "birth");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

    await waitFor(() => expect(mockSyncPartnerProjections).toHaveBeenCalledTimes(1));
    expect(mockSyncPartnerProjections.mock.calls[0]![0]).toBe(storage);
    expect(
      jest.mocked(storage.writePregnancyRecord).mock.invocationCallOrder[0],
    ).toBeLessThan(mockSyncPartnerProjections.mock.invocationCallOrder[0]!);
  });

  it("does not push when the end fails to save", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    (storage.writePregnancyRecord as jest.Mock).mockRejectedValue(new Error("busy"));
    await renderEnd(storage, "birth");

    await fireEvent.press(await screen.findByTestId("pregnancy-end-confirm-button"));

    expect(
      await screen.findByText(getPregnancyEndCopy("en").status.endFailed),
    ).toBeTruthy();
    expect(mockSyncPartnerProjections).not.toHaveBeenCalled();
  });

  it("pushes the partner projection once after delete-all, after the delete", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    await renderEnd(storage);

    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockSyncPartnerProjections).toHaveBeenCalledTimes(1);
    expect(
      jest.mocked(storage.deleteAllPregnancyData).mock.invocationCallOrder[0],
    ).toBeLessThan(mockSyncPartnerProjections.mock.invocationCallOrder[0]!);
  });

  it("leaves the screen when the push fails", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(true);
    mockSyncPartnerProjections.mockRejectedValueOnce(new Error("network down"));
    await renderEnd(activeStorage());

    await fireEvent.press(await screen.findByTestId("pregnancy-end-delete-button"));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });
});

describe("PregnancyEndScreen postpartum status change refresh", () => {
  // An active postpartum gates predictions (cycle-postpartum-gate), so every
  // postpartum start/end/delete rebuilds reminders and pushes the partner
  // projection, exactly as the pregnancy end/delete handlers do.
  function renderManage(
    storage: ReturnType<typeof createLocalAppStorageMock>,
    scheduler: { sync: jest.Mock },
  ) {
    return render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyEndScreen
          now={new Date(2026, 5, 15)}
          reminderScheduler={scheduler}
          storage={storage}
          loadPostpartumUnlocked={unlocked}
        />
      </AppPreferencesTestProvider>,
    );
  }

  function newScheduler() {
    return { sync: jest.fn().mockResolvedValue("scheduled") };
  }

  function delayedStartStorage(
    overrides: Parameters<typeof createLocalAppStorageMock>[0] = {},
  ) {
    const recentBirth = {
      ...endedRecord(),
      endedAt: "2026-05-01",
      endReason: "birth" as const,
    };
    return createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listPregnancyRecords: jest.fn().mockResolvedValue([recentBirth]),
      ...overrides,
    });
  }

  function activePostpartumStorage(
    overrides: Parameters<typeof createLocalAppStorageMock>[0] = {},
  ) {
    const active = createPostpartumRecord({ startedAt: "2026-06-01" });
    return createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      listPregnancyRecords: jest.fn().mockResolvedValue([]),
      readActivePostpartum: jest.fn().mockResolvedValue(active),
      listPostpartumRecords: jest.fn().mockResolvedValue([active]),
      ...overrides,
    });
  }

  function expectRefreshedAfter(
    scheduler: { sync: jest.Mock },
    mutation: jest.Mock,
  ) {
    expect(scheduler.sync).toHaveBeenCalledTimes(1);
    expect(mockSyncPartnerProjections).toHaveBeenCalledTimes(1);
    const mutationOrder = mutation.mock.invocationCallOrder[0]!;
    expect(mutationOrder).toBeLessThan(scheduler.sync.mock.invocationCallOrder[0]!);
    expect(mutationOrder).toBeLessThan(
      mockSyncPartnerProjections.mock.invocationCallOrder[0]!,
    );
  }

  beforeEach(() => {
    mockSyncPartnerProjections.mockClear();
  });

  afterEach(() => {
    mockReplace.mockReset();
    mockBack.mockReset();
    mockOpenConfirmation.mockReset();
    mockChallenge.mockReset();
  });

  it("refreshes after a delayed postpartum start, after the record is written", async () => {
    const scheduler = newScheduler();
    const storage = delayedStartStorage();
    await renderManage(storage, scheduler);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-start-button"),
    );

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"));
    expectRefreshedAfter(scheduler, jest.mocked(storage.writePostpartumRecord));
  });

  it("does not refresh when the postpartum start fails to save", async () => {
    const scheduler = newScheduler();
    const storage = delayedStartStorage({
      writePostpartumRecord: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await renderManage(storage, scheduler);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-start-button"),
    );

    expect(
      await screen.findByText(getPostpartumCopy("en").status.startFailed),
    ).toBeTruthy();
    expect(scheduler.sync).not.toHaveBeenCalled();
    expect(mockSyncPartnerProjections).not.toHaveBeenCalled();
  });

  it("refreshes after a manual postpartum end, after the record is written", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const scheduler = newScheduler();
    const storage = activePostpartumStorage();
    await renderManage(storage, scheduler);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-end-button"),
    );

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"));
    expectRefreshedAfter(scheduler, jest.mocked(storage.writePostpartumRecord));
  });

  it("does not refresh when the postpartum end fails to save", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const scheduler = newScheduler();
    const storage = activePostpartumStorage({
      writePostpartumRecord: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await renderManage(storage, scheduler);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-end-button"),
    );

    expect(
      await screen.findByText(getPostpartumCopy("en").status.endFailed),
    ).toBeTruthy();
    expect(scheduler.sync).not.toHaveBeenCalled();
    expect(mockSyncPartnerProjections).not.toHaveBeenCalled();
  });

  it("refreshes after a postpartum hard delete, after the delete", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(true);
    const scheduler = newScheduler();
    const storage = activePostpartumStorage();
    await renderManage(storage, scheduler);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-delete-button"),
    );

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expectRefreshedAfter(scheduler, jest.mocked(storage.deleteAllPostpartumData));
  });

  it("does not refresh when the postpartum delete fails", async () => {
    mockChallenge.mockResolvedValue({ ok: true });
    mockOpenConfirmation.mockResolvedValue(true);
    const scheduler = newScheduler();
    const storage = activePostpartumStorage({
      deleteAllPostpartumData: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await renderManage(storage, scheduler);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-delete-button"),
    );

    expect(
      await screen.findByText(getPostpartumCopy("en").delete.status.failed),
    ).toBeTruthy();
    expect(scheduler.sync).not.toHaveBeenCalled();
    expect(mockSyncPartnerProjections).not.toHaveBeenCalled();
  });
});

describe("resolveUpdateEddError", () => {
  it("maps every update error code to the shared wizard validation copy", () => {
    const copy = getPregnancyCopy("en");
    expect(resolveUpdateEddError("no_active_pregnancy", copy)).toBe(
      copy.wizard.validation.saveFailed,
    );
    expect(resolveUpdateEddError("missing_date", copy)).toBe(
      copy.wizard.validation.missingDate,
    );
    expect(resolveUpdateEddError("invalid_date", copy)).toBe(
      copy.wizard.validation.invalidDate,
    );
    expect(resolveUpdateEddError("out_of_range", copy)).toBe(
      copy.wizard.validation.outOfRange,
    );
    expect(resolveUpdateEddError("save_failed", copy)).toBe(
      copy.wizard.validation.saveFailed,
    );
  });
});

describe("resolveUpdateDueDatePrefill", () => {
  it("opens a blank ultrasound form for the defensive null record", () => {
    expect(resolveUpdateDueDatePrefill(null)).toEqual({
      basis: "ultrasound",
      value: "",
    });
  });

  it("falls an LMP-based record back to the ultrasound toggle, keeping its edd", () => {
    expect(resolveUpdateDueDatePrefill(activeRecord())).toEqual({
      basis: "ultrasound",
      value: EDD,
    });
  });

  it("keeps a non-LMP basis as the starting toggle", () => {
    const manualRecord = { ...activeRecord(), eddBasis: "manual" as const };
    expect(resolveUpdateDueDatePrefill(manualRecord)).toEqual({
      basis: "manual",
      value: EDD,
    });
  });
});

});

describe("PregnancyEndScreen end date", () => {
  const endCopy = getPregnancyEndCopy("en");

  afterEach(() => {
    mockReplace.mockReset();
    mockOpenConfirmation.mockReset();
  });

  it.each([
    ["birth", endCopy.endDate.birthLabel],
    ["loss", endCopy.endDate.label],
    ["other", endCopy.endDate.label],
  ])("prefills today on the %s step under its own label", async (reason, label) => {
    const view = await renderEnd(activeStorage(), reason);

    const input = await screen.findByTestId("pregnancy-end-date-input");
    expect(input.props.value).toBe("2026-06-15");
    expect(screen.getByText(label)).toBeTruthy();
    await view.unmount();
  });

  it("passes a valid earlier date, typed as digits, to the ended record", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    const view = await renderEnd(storage, "birth");

    await fireEvent.changeText(
      await screen.findByTestId("pregnancy-end-date-input"),
      "20260610",
    );
    await fireEvent.press(screen.getByTestId("pregnancy-end-confirm-button"));

    await waitFor(() =>
      expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
        expect.objectContaining({ status: "ended", endedAt: "2026-06-10" }),
      ),
    );
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
    await view.unmount();
  });

  it("passes the chosen date on a loss ending", async () => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    const view = await renderEnd(storage, "loss");

    await fireEvent.changeText(
      await screen.findByTestId("pregnancy-end-date-input"),
      "2026-06-01",
    );
    await fireEvent.press(screen.getByTestId("pregnancy-end-confirm-button"));

    await waitFor(() =>
      expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
        expect.objectContaining({ endReason: "loss", endedAt: "2026-06-01" }),
      ),
    );
    await view.unmount();
  });

  it.each([
    ["", endCopy.endDate.errors.missingDate],
    ["15/06/2026", endCopy.endDate.errors.invalidDate],
    ["2026-06-16", endCopy.endDate.errors.future],
    ["2025-12-31", endCopy.endDate.errors.beforeStart],
  ])("blocks the confirm dialog for %j and shows the message", async (value, message) => {
    mockOpenConfirmation.mockResolvedValue(true);
    const storage = activeStorage();
    const view = await renderEnd(storage, "other");

    await fireEvent.changeText(
      await screen.findByTestId("pregnancy-end-date-input"),
      value,
    );
    await fireEvent.press(screen.getByTestId("pregnancy-end-confirm-button"));

    expect(await screen.findByText(message)).toBeTruthy();
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
    expect(storage.writePregnancyRecord).not.toHaveBeenCalled();

    await fireEvent.changeText(
      screen.getByTestId("pregnancy-end-date-input"),
      "2026-06-15",
    );
    expect(screen.queryByTestId("pregnancy-end-error")).toBeNull();
    await view.unmount();
  });
});

describe("PregnancyEndScreen postpartum birth details edit", () => {
  const postpartumCopy = getPostpartumCopy("en");
  const endCopy = getPregnancyEndCopy("en");

  function sourcePregnancy() {
    return {
      ...endedRecord(),
      endedAt: "2026-06-01",
      modeOfDelivery: "cesarean" as const,
    };
  }

  function postpartum() {
    return {
      ...createPostpartumRecord({
        startedAt: "2026-06-01",
        modeOfDelivery: "cesarean",
      }),
      id: "pp_edit",
    };
  }

  function editStorage(
    readActivePostpartum = jest.fn().mockResolvedValue(postpartum()),
  ) {
    return createLocalAppStorageMock({
      readActivePostpartum,
      listPostpartumRecords: jest.fn().mockResolvedValue([postpartum()]),
      listPregnancyRecords: jest.fn().mockResolvedValue([sourcePregnancy()]),
    });
  }

  async function openForm(
    storage: ReturnType<typeof createLocalAppStorageMock>,
    scheduler = { sync: jest.fn().mockResolvedValue("scheduled") },
    loadUnlocked: () => Promise<boolean> = jest.fn().mockResolvedValue(false),
  ) {
    const view = await render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyEndScreen
          now={new Date(2026, 5, 15)}
          reminderScheduler={scheduler}
          storage={storage}
          loadPostpartumUnlocked={loadUnlocked}
        />
      </AppPreferencesTestProvider>,
    );
    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-edit-button"),
    );
    return view;
  }

  afterEach(() => {
    mockReplace.mockReset();
  });

  it("opens prefilled with the stored birth date, and cancel closes it", async () => {
    const view = await openForm(editStorage());

    const input = await screen.findByTestId(
      "pregnancy-end-postpartum-edit-date-input",
    );
    expect(input.props.value).toBe("2026-06-01");
    expect(screen.getByText(endCopy.endDate.birthLabel)).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId("pregnancy-end-postpartum-edit-cancel-button"),
    );
    expect(screen.queryByTestId("pregnancy-end-postpartum-edit-form")).toBeNull();
    expect(screen.getByTestId("pregnancy-end-postpartum-edit-card")).toBeTruthy();
    expect(screen.getByText(postpartumCopy.manage.editHint)).toBeTruthy();
    await view.unmount();
  });

  it("saves both records, refreshes reminders and returns to the dashboard without the ownership check", async () => {
    const storage = editStorage();
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };
    const loadUnlocked = jest.fn().mockResolvedValue(true);
    const view = await openForm(storage, scheduler, loadUnlocked);

    await fireEvent.changeText(
      await screen.findByTestId("pregnancy-end-postpartum-edit-date-input"),
      "20260528",
    );
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-postpartum-edit-mode-vaginal"),
    );
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-postpartum-edit-save-button"),
    );

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"),
    );
    expect(storage.writePostpartumRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "pp_edit",
        startedAt: "2026-05-28",
        modeOfDelivery: "vaginal",
      }),
    );
    expect(storage.writePregnancyRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        endedAt: "2026-05-28",
        modeOfDelivery: "vaginal",
      }),
    );
    expect(scheduler.sync).toHaveBeenCalled();
    expect(loadUnlocked).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("clears the delivery mode when 'prefer not to say' is chosen", async () => {
    const storage = editStorage();
    const view = await openForm(storage);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-edit-mode-skip"),
    );
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-postpartum-edit-save-button"),
    );

    await waitFor(() =>
      expect(storage.writePostpartumRecord).toHaveBeenCalledWith(
        expect.objectContaining({ modeOfDelivery: null }),
      ),
    );
    await view.unmount();
  });

  it.each([
    ["", endCopy.endDate.errors.missingDate],
    ["2026-02-31", endCopy.endDate.errors.invalidDate],
    ["2026-06-16", endCopy.endDate.errors.future],
    ["2025-12-31", endCopy.endDate.errors.beforeStart],
  ])("shows the message for %j and writes nothing", async (value, message) => {
    const storage = editStorage();
    const view = await openForm(storage);

    await fireEvent.changeText(
      await screen.findByTestId("pregnancy-end-postpartum-edit-date-input"),
      value,
    );
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-postpartum-edit-save-button"),
    );

    expect(await screen.findByText(message)).toBeTruthy();
    expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();

    await fireEvent.changeText(
      screen.getByTestId("pregnancy-end-postpartum-edit-date-input"),
      "2026-06-02",
    );
    expect(
      screen.queryByTestId("pregnancy-end-postpartum-edit-error"),
    ).toBeNull();
    await view.unmount();
  });

  it("shows the generic message when the save fails or the record vanished", async () => {
    const failing = editStorage();
    (failing.writePostpartumRecord as jest.Mock).mockRejectedValue(
      new Error("io"),
    );
    const view = await openForm(failing);

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-edit-save-button"),
    );
    expect(
      await screen.findByText(postpartumCopy.manage.editFailed),
    ).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
    await view.unmount();

    const readActive = jest
      .fn()
      .mockResolvedValueOnce(postpartum())
      .mockResolvedValue(null);
    const vanished = await openForm(editStorage(readActive));
    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-edit-save-button"),
    );
    expect(
      await screen.findByText(postpartumCopy.manage.editFailed),
    ).toBeTruthy();
    await vanished.unmount();
  });
});

describe("PregnancyEndScreen screening history link", () => {
  function screeningStorage(
    overrides: Parameters<typeof createLocalAppStorageMock>[0] = {},
  ) {
    return createLocalAppStorageMock({
      listScreeningResponses: jest.fn().mockResolvedValue([
        createScreeningResponse({
          date: "2026-05-01",
          instrument: "phq9",
          answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        }),
      ]),
      ...overrides,
    });
  }

  afterEach(() => {
    mockPush.mockReset();
  });

  it("opens the check-in history after postpartum ended, with the module locked", async () => {
    const loadUnlocked = jest.fn(() => Promise.resolve(false));
    const ended = {
      ...createPostpartumRecord({ startedAt: "2026-01-01" }),
      status: "ended" as const,
      endedAt: "2026-04-01",
      endReason: "manual" as const,
    };
    await renderEnd(
      screeningStorage({ listPostpartumRecords: jest.fn().mockResolvedValue([ended]) }),
      undefined,
      new Date(2026, 5, 15),
      loadUnlocked,
    );

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-screening-history-button"),
    );

    expect(mockPush).toHaveBeenCalledWith("/postpartum-screening");
    expect(readPostpartumScreeningIntent()).toBe("history");
    expect(screen.getByText(getScreeningCopy("en").history.openCta)).toBeTruthy();
  });

  it("shows the history link while a pregnancy is active", async () => {
    await renderEnd(
      screeningStorage({
        listPregnancyRecords: jest.fn().mockResolvedValue([activeRecord()]),
      }),
    );

    expect(
      await screen.findByTestId("pregnancy-end-screening-history-card"),
    ).toBeTruthy();
  });

  it("shows the history link while a postpartum record is active", async () => {
    const active = createPostpartumRecord({ startedAt: "2026-06-01" });
    await renderEnd(
      screeningStorage({
        readActivePostpartum: jest.fn().mockResolvedValue(active),
        listPostpartumRecords: jest.fn().mockResolvedValue([active]),
      }),
    );

    expect(
      await screen.findByTestId("pregnancy-end-screening-history-card"),
    ).toBeTruthy();
  });

  it("has no history link when no check-in is saved", async () => {
    await renderEnd(
      createLocalAppStorageMock({
        listPregnancyRecords: jest.fn().mockResolvedValue([endedRecord()]),
      }),
    );

    await screen.findByTestId("pregnancy-end-manage-card");
    expect(screen.queryByTestId("pregnancy-end-screening-history-card")).toBeNull();
  });
});

describe("PregnancyEndScreen postpartum start from a birth date", () => {
  const NOW = new Date(2026, 5, 15);
  const postpartumCopy = getPostpartumCopy("en");

  function renderDirect(
    storage: ReturnType<typeof createLocalAppStorageMock>,
    options: {
      loadUnlocked?: () => Promise<boolean>;
      purchaseSupported?: boolean;
      scheduler?: { sync: jest.Mock };
    } = {},
  ) {
    return render(
      <AppPreferencesTestProvider languageOverride="en">
        <PregnancyEndScreen
          now={NOW}
          storage={storage}
          loadPostpartumUnlocked={options.loadUnlocked ?? unlocked}
          isPurchaseSupported={() => options.purchaseSupported ?? false}
          reminderScheduler={
            options.scheduler ?? { sync: jest.fn().mockResolvedValue("scheduled") }
          }
        />
      </AppPreferencesTestProvider>,
    );
  }

  function emptyStorage(
    overrides: Parameters<typeof createLocalAppStorageMock>[0] = {},
  ) {
    return createLocalAppStorageMock({
      readActivePregnancy: jest.fn().mockResolvedValue(null),
      readActivePostpartum: jest.fn().mockResolvedValue(null),
      ...overrides,
    });
  }

  async function openForm() {
    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-direct-start-button"),
    );
  }

  beforeEach(() => {
    mockSyncPartnerProjections.mockClear();
  });

  afterEach(() => {
    mockReplace.mockReset();
  });

  it("starts postpartum from the entered birth date and mode, then refreshes reminders and the partner projection", async () => {
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };
    const storage = emptyStorage();
    const loadUnlocked = jest.fn(() => Promise.resolve(true));
    await renderDirect(storage, { scheduler, loadUnlocked });

    expect(
      await screen.findByText(postpartumCopy.manage.directStartHint),
    ).toBeTruthy();
    // Ownership is read when the owner chooses the start, not on load.
    expect(loadUnlocked).not.toHaveBeenCalled();
    await openForm();
    expect(loadUnlocked).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(
      screen.getByTestId("pregnancy-end-direct-start-date-input"),
      "20260520",
    );
    await fireEvent.press(screen.getByTestId("pregnancy-end-direct-start-mode-cesarean"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-direct-start-confirm-button"));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"));
    const write = jest.mocked(storage.writePostpartumRecord);
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "active",
        startedAt: "2026-05-20",
        modeOfDelivery: "cesarean",
      }),
    );
    expect(storage.writePregnancyRecord).not.toHaveBeenCalled();
    expect(scheduler.sync).toHaveBeenCalledTimes(1);
    expect(mockSyncPartnerProjections).toHaveBeenCalledTimes(1);
    expect(write.mock.invocationCallOrder[0]!).toBeLessThan(
      scheduler.sync.mock.invocationCallOrder[0]!,
    );
  });

  it("stores no delivery mode when the owner switches back to prefer not to say", async () => {
    const storage = emptyStorage();
    await renderDirect(storage);

    await openForm();
    await fireEvent.changeText(
      screen.getByTestId("pregnancy-end-direct-start-date-input"),
      "2026-05-20",
    );
    await fireEvent.press(screen.getByTestId("pregnancy-end-direct-start-mode-vaginal"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-direct-start-mode-skip"));
    await fireEvent.press(screen.getByTestId("pregnancy-end-direct-start-confirm-button"));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard"));
    expect(storage.writePostpartumRecord).toHaveBeenCalledWith(
      expect.objectContaining({ startedAt: "2026-05-20", modeOfDelivery: null }),
    );
  });

  it("shows the window error for a birth date past the trackable window and writes nothing", async () => {
    const storage = emptyStorage();
    await renderDirect(storage);

    await openForm();
    await fireEvent.changeText(
      screen.getByTestId("pregnancy-end-direct-start-date-input"),
      "2025-11-01",
    );
    await fireEvent.press(screen.getByTestId("pregnancy-end-direct-start-confirm-button"));

    expect(
      await screen.findByText(postpartumCopy.manage.directStartOutsideWindow(26)),
    ).toBeTruthy();
    expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("closes the form on cancel without writing", async () => {
    const storage = emptyStorage();
    await renderDirect(storage);

    await openForm();
    await fireEvent.press(screen.getByTestId("pregnancy-end-direct-start-cancel-button"));

    expect(screen.queryByTestId("pregnancy-end-direct-start-form")).toBeNull();
    expect(screen.getByTestId("pregnancy-end-direct-start-card")).toBeTruthy();
    expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
  });

  it("offers the delayed start from a recent recorded birth instead of a birth-date start", async () => {
    await renderDirect(
      emptyStorage({
        listPregnancyRecords: jest.fn().mockResolvedValue([endedRecord()]),
      }),
    );

    expect(
      await screen.findByTestId("pregnancy-end-postpartum-start-card"),
    ).toBeTruthy();
    expect(screen.queryByTestId("pregnancy-end-direct-start-card")).toBeNull();
  });

  it("points a locked module at the one-time unlock when the build has a store, never opening the form", async () => {
    const storage = emptyStorage();
    await renderDirect(storage, {
      loadUnlocked: () => Promise.resolve(false),
      purchaseSupported: true,
    });

    await openForm();
    expect(screen.queryByTestId("pregnancy-end-direct-start-form")).toBeNull();
    expect(screen.getByText(postpartumCopy.manage.directStartLockedHint)).toBeTruthy();
    await fireEvent.press(
      screen.getByTestId("pregnancy-end-direct-start-unlock-button"),
    );

    expect(mockReplace).toHaveBeenCalledWith("/pregnancy-unlock");
    expect(mockReplace).not.toHaveBeenCalledWith("/backup-sync");
    expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
  });

  it("keeps the locked note informational in a build without a store", async () => {
    await renderDirect(emptyStorage(), {
      loadUnlocked: () => Promise.resolve(false),
      purchaseSupported: false,
    });

    await openForm();
    expect(
      screen.getByTestId("pregnancy-end-direct-start-locked-card"),
    ).toBeTruthy();
    expect(screen.queryByTestId("pregnancy-end-direct-start-unlock-button")).toBeNull();
    expect(screen.queryByTestId("pregnancy-end-direct-start-form")).toBeNull();
  });

  it("fails closed when the ownership read throws", async () => {
    await renderDirect(emptyStorage(), {
      loadUnlocked: () => Promise.reject(new Error("store down")),
    });

    await openForm();
    expect(screen.queryByTestId("pregnancy-end-direct-start-form")).toBeNull();
  });

  describe("after a pregnancy that ended without a birth", () => {
    const endedOn = (endedAt: string, endReason: "birth" | "loss" | "other") => ({
      ...endedRecord(),
      id: `pregnancy_${endReason}_${endedAt}`,
      endedAt,
      endReason,
    });

    it.each(["loss", "other"] as const)(
      "names no birth and shows no pregnancy footer when it ended as %s",
      async (endReason) => {
        await renderDirect(
          emptyStorage({
            listPregnancyRecords: jest.fn().mockResolvedValue([
              endedOn("2024-02-01", "birth"),
              endedOn("2026-05-01", endReason),
            ]),
          }),
        );

        await screen.findByTestId("pregnancy-end-manage-card");
        expect(screen.queryByTestId("pregnancy-end-direct-start-card")).toBeNull();
        expect(screen.queryByTestId("pregnancy-end-disclaimer")).toBeNull();
      },
    );

    it("offers the birth-date start again once a later pregnancy could have reached its due date", async () => {
      await renderDirect(
        emptyStorage({
          listPregnancyRecords: jest.fn().mockResolvedValue([endedOn("2025-09-08", "loss")]),
        }),
      );

      expect(await screen.findByTestId("pregnancy-end-direct-start-card")).toBeTruthy();
      expect(screen.queryByTestId("pregnancy-end-disclaimer")).toBeNull();
    });

    it("keeps hiding the birth-date start on the day before that", async () => {
      await renderDirect(
        emptyStorage({
          listPregnancyRecords: jest.fn().mockResolvedValue([endedOn("2025-09-09", "loss")]),
        }),
      );

      await screen.findByTestId("pregnancy-end-manage-card");
      expect(screen.queryByTestId("pregnancy-end-direct-start-card")).toBeNull();
    });

    it.each([
      ["a later recorded birth", [endedOn("2026-05-01", "birth")], []],
      [
        "a later postpartum record",
        [],
        [
          {
            ...createPostpartumRecord({ startedAt: "2026-05-01" }),
            status: "ended" as const,
            endedAt: "2026-05-20",
            endReason: "manual" as const,
          },
        ],
      ],
    ])("reads as after a birth once there is %s", async (_label, births, postpartum) => {
      await renderDirect(
        emptyStorage({
          listPregnancyRecords: jest
            .fn()
            .mockResolvedValue([endedOn("2025-06-01", "loss"), ...births]),
          listPostpartumRecords: jest.fn().mockResolvedValue(postpartum),
        }),
      );

      await screen.findByTestId("pregnancy-end-manage-card");
      expect(screen.getByTestId("pregnancy-end-disclaimer")).toBeTruthy();
    });
  });

  it("offers no birth-date start while a pregnancy is active", async () => {
    await renderDirect(
      emptyStorage({
        readActivePregnancy: jest.fn().mockResolvedValue(activeRecord()),
        listPregnancyRecords: jest.fn().mockResolvedValue([activeRecord()]),
      }),
    );

    await screen.findByTestId("pregnancy-end-choice-card");
    expect(screen.queryByTestId("pregnancy-end-direct-start-card")).toBeNull();
  });

  it("neither reads ownership nor offers a start while a postpartum record is active", async () => {
    const loadUnlocked = jest.fn(() => Promise.resolve(true));
    const active = createPostpartumRecord({ startedAt: "2026-06-01" });
    await renderDirect(
      emptyStorage({
        readActivePostpartum: jest.fn().mockResolvedValue(active),
        listPostpartumRecords: jest.fn().mockResolvedValue([active]),
      }),
      { loadUnlocked },
    );

    await screen.findByTestId("pregnancy-end-postpartum-manage-card");
    expect(loadUnlocked).not.toHaveBeenCalled();
    expect(screen.queryByTestId("pregnancy-end-postpartum-feeding-card")).not.toBeNull();
    expect(screen.queryByTestId("pregnancy-end-direct-start-card")).toBeNull();
  });

  it("records the feeding status with one tap, reading no ownership", async () => {
    const loadUnlocked = jest.fn(() => Promise.resolve(true));
    const active = createPostpartumRecord({ startedAt: "2026-06-01" });
    const writePostpartumRecord = jest.fn().mockResolvedValue(undefined);
    await renderDirect(
      emptyStorage({
        readActivePostpartum: jest.fn().mockResolvedValue(active),
        listPostpartumRecords: jest.fn().mockResolvedValue([active]),
        writePostpartumRecord,
      }),
      { loadUnlocked },
    );

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-feeding-partial"),
    );

    await waitFor(() =>
      expect(writePostpartumRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          id: active.id,
          feedingStatus: [expect.objectContaining({ status: "partial" })],
        }),
      ),
    );
    expect(loadUnlocked).not.toHaveBeenCalled();
  });

  it("ignores a tap on the status already in force and a tap while a save runs", async () => {
    const active = {
      ...createPostpartumRecord({ startedAt: "2026-06-01" }),
      feedingStatus: [{ since: "2026-06-01", status: "exclusive" as const }],
    };
    const writePostpartumRecord = jest.fn(() => new Promise<void>(() => {}));
    await renderDirect(
      emptyStorage({
        readActivePostpartum: jest.fn().mockResolvedValue(active),
        listPostpartumRecords: jest.fn().mockResolvedValue([active]),
        writePostpartumRecord,
      }),
      { loadUnlocked: jest.fn(() => Promise.resolve(true)) },
    );

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-feeding-exclusive"),
    );
    expect(writePostpartumRecord).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("pregnancy-end-postpartum-feeding-partial"));
    await waitFor(() => expect(writePostpartumRecord).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByTestId("pregnancy-end-postpartum-feeding-none"));
    expect(writePostpartumRecord).toHaveBeenCalledTimes(1);
  });

  it("shows an error and keeps the screen when the feeding status cannot be saved", async () => {
    const active = createPostpartumRecord({ startedAt: "2026-06-01" });
    await renderDirect(
      emptyStorage({
        readActivePostpartum: jest.fn().mockResolvedValue(active),
        listPostpartumRecords: jest.fn().mockResolvedValue([active]),
        writePostpartumRecord: jest.fn().mockRejectedValue(new Error("disk")),
      }),
      { loadUnlocked: jest.fn(() => Promise.resolve(true)) },
    );

    await fireEvent.press(
      await screen.findByTestId("pregnancy-end-postpartum-feeding-none"),
    );

    expect(
      await screen.findByTestId("pregnancy-end-postpartum-feeding-error"),
    ).toBeTruthy();
  });
});

describe("resolveDirectStartError", () => {
  const copy = getPregnancyEndCopy("en");
  const postpartumCopy = getPostpartumCopy("en");

  it.each([
    ["missing_date", copy.endDate.errors.missingDate],
    ["invalid_date", copy.endDate.errors.invalidDate],
    ["future", copy.endDate.errors.future],
    ["before_start", copy.endDate.errors.beforeStart],
    ["outside_window", postpartumCopy.manage.directStartOutsideWindow(26)],
    ["active_pregnancy_exists", postpartumCopy.status.startFailed],
    ["active_postpartum_exists", postpartumCopy.status.startFailed],
    ["save_failed", postpartumCopy.status.startFailed],
  ] as const)("maps %s", (code, message) => {
    expect(resolveDirectStartError(code, copy, postpartumCopy)).toBe(message);
  });
});
