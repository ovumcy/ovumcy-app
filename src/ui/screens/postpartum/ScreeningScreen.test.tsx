import { act, fireEvent, render, screen } from "@testing-library/react-native";

import {
  createScreeningResponse,
  type ScreeningResponse,
} from "../../../models/screening";
import { createPostpartumRecord } from "../../../models/postpartum";
import { createDefaultProfileRecord } from "../../../models/profile";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { createLocalAppStorageMock } from "../../../test/create-local-app-storage-mock";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { ScreeningScreen, questionAtIndex } from "./ScreeningScreen";

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush, back: mockBack }),
}));

// The default-wiring smoke renders without an injected storage; the real
// appStorage is the SQLite adapter, which has no backing database under Jest,
// so the bootstrap module resolves to an empty storage mock instead.
jest.mock("../../../services/app-bootstrap-service", () => {
  const { createLocalAppStorageMock } = jest.requireActual(
    "../../../test/create-local-app-storage-mock",
  );
  const { createPostpartumRecord } = jest.requireActual(
    "../../../models/postpartum",
  );
  return {
    appStorage: createLocalAppStorageMock({
      readActivePostpartum: jest
        .fn()
        .mockResolvedValue(createPostpartumRecord({ startedAt: "2026-06-10" })),
    }),
  };
});

const NOW = new Date(2026, 6, 1); // 2026-07-01

// The questionnaire opens only while a postpartum record is active.
function createPostpartumStorageMock(
  overrides: Partial<LocalAppStorage> = {},
): LocalAppStorage {
  return createLocalAppStorageMock({
    readActivePostpartum: jest
      .fn()
      .mockResolvedValue(createPostpartumRecord({ startedAt: "2026-06-10" })),
    ...overrides,
  });
}

async function renderScreening(
  storage: LocalAppStorage = createPostpartumStorageMock(),
  initialView: "questionnaire" | "history" = "questionnaire",
) {
  return await render(
    <AppPreferencesTestProvider languageOverride="en">
      <ScreeningScreen initialView={initialView} now={NOW} storage={storage} />
    </AppPreferencesTestProvider>,
  );
}

// Walk the whole questionnaire, selecting the option that scores `score` on each
// item (every PHQ-9 item shares the 0-3 scale).
async function completeWith(scores: number[]) {
  await fireEvent.press(await screen.findByTestId("screening-begin-button"));
  for (let index = 0; index < scores.length; index += 1) {
    await fireEvent.press(screen.getByTestId(`screening-option-${scores[index]}`));
    if (index < scores.length - 1) {
      await fireEvent.press(screen.getByTestId("screening-next-button"));
    } else {
      await fireEvent.press(screen.getByTestId("screening-finish-button"));
    }
  }
  // Finish triggers an async persist whose finally-block setState lands after
  // the result stage is set synchronously; flush it inside act so the trailing
  // update is not reported as an un-acted state change.
  await act(async () => {
    await Promise.resolve();
  });
}

describe("ScreeningScreen", () => {
  afterEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockBack.mockReset();
  });

  it("shows the PHQ-9 attribution, privacy note and disclaimer on the intro step", async () => {
    await renderScreening();

    const attribution = await screen.findByTestId("screening-attribution");
    expect(attribution.props.children).toContain("PHQ-9");
    expect(screen.getByText(/general depression questionnaire, not a diagnosis, and its result can be inaccurate/)).toBeTruthy();
    expect(
      screen.getByTestId("screening-privacy-note").props.children,
    ).toContain("encrypted");
  });

  it("completes the flow and persists exactly one response with the computed score", async () => {
    const storage = createPostpartumStorageMock();
    await renderScreening(storage);

    await completeWith(new Array<number>(9).fill(0));

    await screen.findByTestId("screening-result-card");
    expect(storage.writeScreeningResponse).toHaveBeenCalledTimes(1);
    expect(storage.writeScreeningResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        instrument: "phq9",
        date: "2026-07-01",
        score: 0,
        selfHarmFlag: false,
      }),
    );

    // Result shown but no navigation yet; Done returns to the dashboard.
    expect(mockReplace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("screening-done-button"));
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
  });

  it("dates a check-in finished after midnight on the new day", async () => {
    jest.useFakeTimers({ now: new Date(2026, 6, 1, 23, 58) });
    try {
      const storage = createPostpartumStorageMock();
      await render(
        <AppPreferencesTestProvider languageOverride="en">
          <ScreeningScreen storage={storage} />
        </AppPreferencesTestProvider>,
      );
      await screen.findByTestId("screening-begin-button");
      jest.setSystemTime(new Date(2026, 6, 2, 0, 3));
      await completeWith(new Array<number>(9).fill(0));
      await screen.findByTestId("screening-result-card");
      expect(storage.writeScreeningResponse).toHaveBeenCalledWith(
        expect.objectContaining({ date: "2026-07-02" }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("persists nothing when the questionnaire is abandoned partway through", async () => {
    const storage = createPostpartumStorageMock();
    await renderScreening(storage);

    await fireEvent.press(await screen.findByTestId("screening-begin-button"));
    await fireEvent.press(screen.getByTestId("screening-option-2"));
    // Step back off the first question -> returns to intro, discarding answers.
    await fireEvent.press(screen.getByTestId("screening-back-button"));

    expect(await screen.findByTestId("screening-begin-button")).toBeTruthy();
    expect(storage.writeScreeningResponse).not.toHaveBeenCalled();
  });

  it("renders the crisis-support block (not the interim urgent card) when item 9 is answered non-zero", async () => {
    const storage = createPostpartumStorageMock();
    await renderScreening(storage);

    // All items scored 0 except item 9 scored 1 -> total 1, band minimal, flag set.
    await completeWith([0, 0, 0, 0, 0, 0, 0, 0, 1]);

    await screen.findByTestId("screening-result-card");
    expect(screen.getByTestId("screening-crisis-support")).toBeTruthy();
    // The interim inline urgent-support card is gone.
    expect(screen.queryByTestId("screening-urgent-support")).toBeNull();
    expect(storage.writeScreeningResponse).toHaveBeenCalledWith(
      expect.objectContaining({ score: 1, selfHarmFlag: true }),
    );
  });

  it("does not render the crisis block for a clear item 9", async () => {
    await renderScreening();
    await completeWith(new Array<number>(9).fill(0));
    await screen.findByTestId("screening-result-card");
    expect(screen.queryByTestId("screening-crisis-support")).toBeNull();
  });

  it("shows a saved personal crisis contact and persists an inline edit through the profile path", async () => {
    const storage = createPostpartumStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue({
        ...createDefaultProfileRecord(),
        crisisContactName: "Mum",
        crisisContactPhone: "07700 900000",
      }),
    });
    await renderScreening(storage);

    await completeWith([0, 0, 0, 0, 0, 0, 0, 0, 1]);

    // The loaded contact renders as plain text on the crisis card.
    expect(
      await screen.findByText("Your support contact: Mum — 07700 900000"),
    ).toBeTruthy();

    // Edit + save routes through storage.writeProfileRecord, merging only the
    // two crisis fields (normalized/trimmed) without clobbering other settings.
    await fireEvent.press(screen.getByTestId("screening-crisis-support-edit-button"));
    await fireEvent.changeText(
      screen.getByTestId("screening-crisis-support-name-input"),
      "  Aunt Jo  ",
    );
    await fireEvent.changeText(
      screen.getByTestId("screening-crisis-support-phone-input"),
      "0123 456",
    );
    await act(async () => {
      await fireEvent.press(
        screen.getByTestId("screening-crisis-support-save-button"),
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

  it("history view lists past check-ins with date, instrument and score only, never the answers", async () => {
    const responses: ScreeningResponse[] = [
      // A check-in stored before the switch to PHQ-9 stays readable.
      createScreeningResponse({
        instrument: "epds",
        date: "2026-06-01",
        answers: [3, 3, 3, 0, 0, 0, 0, 0, 0, 0], // score 9
      }),
      createScreeningResponse({
        date: "2026-06-20",
        answers: [1, 2, 0, 3, 1, 0, 2, 1, 2], // score 12
      }),
    ];
    const storage = createPostpartumStorageMock({
      listScreeningResponses: jest.fn().mockResolvedValue(responses),
    });
    await renderScreening(storage, "history");

    // Newest first, date + score visible in one row label.
    expect(await screen.findByText(/June 20, 2026.*PHQ-9, score 12 of 27/)).toBeTruthy();
    expect(screen.getByText(/June 1, 2026.*EPDS, score 9 of 30/)).toBeTruthy();
    expect(screen.queryByText(/2026-06-20/)).toBeNull();
    // The scaffold heading is the only "Your check-ins" title on screen.
    expect(screen.getAllByText("Your check-ins")).toHaveLength(1);

    // The per-item answers / question text never appear in the history view.
    expect(
      screen.queryByText("Little interest or pleasure in doing things"),
    ).toBeNull();
    expect(screen.queryByTestId("screening-question-card")).toBeNull();
  });

  it("history view shows an empty state when there are no responses", async () => {
    await renderScreening(createPostpartumStorageMock(), "history");
    expect(await screen.findByTestId("screening-history-empty")).toBeTruthy();
  });

  it("surfaces a save failure and keeps the questionnaire recoverable", async () => {
    const storage = createPostpartumStorageMock({
      writeScreeningResponse: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await renderScreening(storage);

    await completeWith([0, 0, 0, 0, 0, 0, 0, 0, 0]);

    expect(await screen.findByTestId("screening-save-error")).toBeTruthy();
  });


  it("guards next-with-no-selection, steps back to the previous question, and backs out of question one", async () => {
    await renderScreening();
    await fireEvent.press(await screen.findByTestId("screening-begin-button"));

    // Next with nothing selected: guarded, stays on question 1.
    await fireEvent.press(screen.getByTestId("screening-next-button"));
    // Answer and advance, then step back to question 1.
    await fireEvent.press(screen.getByTestId("screening-option-0"));
    await fireEvent.press(screen.getByTestId("screening-next-button"));
    await fireEvent.press(screen.getByTestId("screening-back-button"));
    // Back from question one returns to the intro, not out of the screen.
    await fireEvent.press(screen.getByTestId("screening-back-button"));
    expect(await screen.findByTestId("screening-begin-button")).toBeTruthy();
  });

  it("defaults now to the real clock and unmounts cleanly mid-load", async () => {
    let resolveProfile: (value: unknown) => void = () => {};
    const storage = createPostpartumStorageMock({
      readProfileRecord: jest.fn().mockReturnValue(
        new Promise((resolve) => {
          resolveProfile = resolve;
        }),
      ),
    });
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    // No `now` prop: the screen falls back to the real clock and still renders.
    const view = await render(
      <AppPreferencesTestProvider languageOverride="en">
        <ScreeningScreen initialView="questionnaire" storage={storage} />
      </AppPreferencesTestProvider>,
    );
    expect(screen.getByTestId("screening-intro-card")).toBeTruthy();
    // The crisis-contact load is genuinely mid-flight: the read was issued and
    // left pending.
    expect(storage.readProfileRecord).toHaveBeenCalledTimes(1);

    const container = view.container;

    await expect(view.unmount()).resolves.toBeUndefined();
    resolveProfile({ crisisContactName: undefined, crisisContactPhone: undefined });
    await act(async () => {});

    // The profile resolves onto a torn-down tree: nothing is rendered and React
    // reports no error.
    expect(container.children).toHaveLength(0);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("treats a profile without crisis-contact fields as an empty contact", async () => {
    // A pre-module profile simply has no crisis keys at all; the load resolves
    // them to empty strings rather than rendering a contact line.
    const {
      crisisContactName: _name,
      crisisContactPhone: _phone,
      ...legacyProfile
    } = createDefaultProfileRecord();
    const storage = createPostpartumStorageMock({
      readProfileRecord: jest.fn().mockResolvedValue(legacyProfile),
    });
    await renderScreening(storage);

    await completeWith([0, 0, 0, 0, 0, 0, 0, 0, 1]);

    await screen.findByTestId("screening-crisis-support");
    expect(screen.queryByText(/Your support contact:/)).toBeNull();
  });

  it("closes the history view through the back action", async () => {
    await renderScreening(createPostpartumStorageMock(), "history");

    await fireEvent.press(await screen.findByTestId("screening-history-back-button"));
    expect(mockBack).toHaveBeenCalled();
  });

  it("unmounts cleanly while the history list is still loading", async () => {
    let resolveResponses: (value: unknown) => void = () => {};
    const storage = createPostpartumStorageMock({
      listScreeningResponses: jest.fn().mockReturnValue(
        new Promise((resolve) => {
          resolveResponses = resolve;
        }),
      ),
    });
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    const view = await renderScreening(storage, "history");
    // The history load is genuinely mid-flight: the read was issued and left
    // pending, so no rows are painted yet.
    expect(storage.listScreeningResponses).toHaveBeenCalledTimes(1);

    const container = view.container;

    await expect(view.unmount()).resolves.toBeUndefined();
    resolveResponses([]);
    await act(async () => {});

    // The response list resolves onto a torn-down tree: nothing is rendered and
    // React reports no error.
    expect(container.children).toHaveLength(0);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("renders with default wiring when no storage or clock is injected", async () => {
    await render(
      <AppPreferencesTestProvider languageOverride="en">
        <ScreeningScreen />
      </AppPreferencesTestProvider>,
    );

    expect(await screen.findByTestId("screening-intro-card")).toBeTruthy();
    await act(async () => {});
  });

  it.each([
    ["no postpartum record is active", jest.fn().mockResolvedValue(null)],
    [
      "the active-record read fails",
      jest.fn().mockRejectedValue(new Error("read failed")),
    ],
  ])(
    "sends a questionnaire deep link home when %s, rendering and writing nothing",
    async (_label, readActivePostpartum) => {
      const storage = createLocalAppStorageMock({ readActivePostpartum });
      await renderScreening(storage);

      await act(async () => {});
      expect(mockReplace).toHaveBeenCalledWith("/(tabs)/dashboard");
      expect(screen.queryByTestId("screening-intro-card")).toBeNull();
      expect(screen.queryByTestId("screening-begin-button")).toBeNull();
      expect(storage.writeScreeningResponse).not.toHaveBeenCalled();
    },
  );

  it("ignores an active-record read that lands after unmount", async () => {
    let resolveActive: (value: unknown) => void = () => {};
    const storage = createLocalAppStorageMock({
      readActivePostpartum: jest.fn().mockReturnValue(
        new Promise((resolve) => {
          resolveActive = resolve;
        }),
      ),
    });
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const view = await renderScreening(storage);
    expect(screen.queryByTestId("screening-intro-card")).toBeNull();

    await view.unmount();
    resolveActive(null);
    await act(async () => {});

    expect(mockReplace).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("keeps past check-ins readable with no active postpartum record", async () => {
    const storage = createLocalAppStorageMock({
      listScreeningResponses: jest.fn().mockResolvedValue([
        createScreeningResponse({
          date: "2026-06-20",
          answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        }),
      ]),
    });
    await renderScreening(storage, "history");

    expect(await screen.findByTestId("screening-history-card")).toBeTruthy();
    expect(storage.readActivePostpartum).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("questionAtIndex", () => {
  it("returns the element in range and null past either end", () => {
    expect(questionAtIndex(["a", "b"], 1)).toBe("b");
    expect(questionAtIndex(["a", "b"], 2)).toBeNull();
    expect(questionAtIndex([], 0)).toBeNull();
  });
});
