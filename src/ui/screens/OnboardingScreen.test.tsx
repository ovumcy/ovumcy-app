import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import type { OnboardingRecord } from "../../models/onboarding";
import { buildCycleGuidanceState } from "../../services/onboarding-policy";
import type { LoadedOnboardingState } from "../../services/onboarding-screen-service";
import { buildOnboardingViewData } from "../../services/onboarding-view-service";
import { holdDown, mockWindowWidth } from "../../test/press-and-window";
import { OnboardingFlowScreen } from "./OnboardingFlowScreen";

function createOnboardingRecord(
  overrides?: Partial<OnboardingRecord>,
): OnboardingRecord {
  return {
    lastPeriodStart: null,
    cycleLength: 28,
    periodLength: 5,
    autoPeriodFill: true,
    irregularCycle: false,
    unpredictableCycle: false,
    ageGroup: "",
    usageGoal: "health",
    ...overrides,
  };
}

function createState(
  overrides?: Partial<LoadedOnboardingState>,
): LoadedOnboardingState {
  const record = createOnboardingRecord();

  return {
    record,
    selectedDate: record.lastPeriodStart ?? "",
    step: 1,
    stepTwoValues: {
      cycleLength: record.cycleLength,
      periodLength: record.periodLength,
      autoPeriodFill: record.autoPeriodFill,
      predictionMode: "regular",
      usageGoal: record.usageGoal,
    },
    ...overrides,
  };
}

async function renderFlow(
  state: LoadedOnboardingState,
  overrides?: Partial<ComponentProps<typeof OnboardingFlowScreen>>,
) {
  const now = new Date(2026, 2, 17);

  return await render(
    <OnboardingFlowScreen
      guidance={buildCycleGuidanceState(
        state.stepTwoValues.cycleLength,
        state.stepTwoValues.periodLength,
      )}
      isDarkTheme={false}
      isSaving={false}
      locale="en"
      onToggleTheme={jest.fn()}
      themeToggleLabel="Dark theme"
      onAutoPeriodFillChange={jest.fn()}
      onBack={jest.fn()}
      onCycleLengthChange={jest.fn()}
      onDateSelected={jest.fn()}
      onDismissStepOneError={jest.fn()}
      onDismissStepOneNotice={jest.fn()}
      onDismissStepTwoError={jest.fn()}
      onFinish={jest.fn()}
      onPredictionModeSelect={jest.fn()}
      onNext={jest.fn()}
      onOpenPrivacyNotice={jest.fn()}
      onPeriodLengthChange={jest.fn()}
      onSkipStepOne={jest.fn()}
      onSkipUsageGoal={jest.fn()}
      onUsageGoalSelect={jest.fn()}
      state={state}
      stepOneNotice={{
        dismissLabel: "Dismiss note",
        message: "Day 1 is the first day of full flow, not spotting.",
      }}
      stepOneError=""
      stepTwoError=""
      viewData={buildOnboardingViewData(state.record, now, "en")}
      {...overrides}
    />,
  );
}

describe("OnboardingFlowScreen", () => {
  it("renders the step 1 onboarding copy and quick picks", async () => {
    await renderFlow(createState());

    expect(screen.getByText("When did your last period start?")).toBeTruthy();
    expect(screen.getByText("Choose a date from the last 60 days.")).toBeTruthy();
    expect(
      screen.getByText("Day 1 is the first day of full flow, not spotting."),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        "All your data stays on this device unless you choose sync later. Core tracking does not require an account.",
      ),
    ).toBeNull();
    expect(screen.getByTestId("onboarding-day-option-2026-03-17")).toBeTruthy();
    expect(screen.getByTestId("onboarding-day-option-2026-03-16")).toBeTruthy();
    expect(screen.queryByTestId("onboarding-date-field-button")).toBeNull();
  });

  it("states the local-first privacy posture before the first date is saved", async () => {
    const onOpenPrivacyNotice = jest.fn();
    await renderFlow(createState(), { onOpenPrivacyNotice });

    expect(
      screen.getByText(
        "Everything you enter is stored on this device. No account, no tracking.",
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("onboarding-privacy-notice-link"));

    expect(onOpenPrivacyNotice).toHaveBeenCalledTimes(1);
  });


  it("uses quick day options as the only step 1 date selection path", async () => {
    const onDateSelected = jest.fn();
    const state = createState();
    const now = new Date(2026, 2, 17);

    await render(
      <OnboardingFlowScreen
        guidance={buildCycleGuidanceState(
          state.stepTwoValues.cycleLength,
          state.stepTwoValues.periodLength,
        )}
        isDarkTheme={false}
        isSaving={false}
        locale="en"
        onToggleTheme={jest.fn()}
        themeToggleLabel="Dark theme"
        onAutoPeriodFillChange={jest.fn()}
        onBack={jest.fn()}
        onCycleLengthChange={jest.fn()}
        onDateSelected={onDateSelected}
        onDismissStepOneError={jest.fn()}
        onDismissStepOneNotice={jest.fn()}
        onDismissStepTwoError={jest.fn()}
        onFinish={jest.fn()}
        onPredictionModeSelect={jest.fn()}
        onNext={jest.fn()}
        onOpenPrivacyNotice={jest.fn()}
        onPeriodLengthChange={jest.fn()}
        onSkipStepOne={jest.fn()}
        onSkipUsageGoal={jest.fn()}
        onUsageGoalSelect={jest.fn()}
        state={state}
        stepOneNotice={{
          dismissLabel: "Dismiss note",
          message: "Day 1 is the first day of full flow, not spotting.",
        }}
        stepOneError=""
        stepTwoError=""
        viewData={buildOnboardingViewData(state.record, now, "en")}
      />,
    );

    await fireEvent.press(screen.getByTestId("onboarding-day-option-2026-03-16"));

    expect(onDateSelected).toHaveBeenCalledWith("2026-03-16");
  });

  it("keeps the step 1 progress label when returning with a saved date", async () => {
    await renderFlow(
      createState({
        record: createOnboardingRecord({
          lastPeriodStart: "2026-03-01",
        }),
        selectedDate: "2026-03-01",
        step: 1,
      }),
    );

    expect(screen.getByText("Step 1 of 2")).toBeTruthy();
    expect(screen.queryByText("Step 2 of 2")).toBeNull();
  });

  it("surfaces step 2 controls and forwards primary callbacks", async () => {
    const onCycleLengthChange = jest.fn();
    const onFinish = jest.fn();
    const onPredictionModeSelect = jest.fn();
    const state = createState({
      record: createOnboardingRecord({
        lastPeriodStart: "2026-03-17",
      }),
      selectedDate: "2026-03-17",
      step: 2,
    });
    const now = new Date(2026, 2, 17);

    await render(
      <OnboardingFlowScreen
        guidance={buildCycleGuidanceState(
          state.stepTwoValues.cycleLength,
          state.stepTwoValues.periodLength,
        )}
        isDarkTheme={false}
        isSaving={false}
        locale="en"
        onToggleTheme={jest.fn()}
        themeToggleLabel="Dark theme"
        onAutoPeriodFillChange={jest.fn()}
        onBack={jest.fn()}
        onCycleLengthChange={onCycleLengthChange}
        onDateSelected={jest.fn()}
        onDismissStepOneError={jest.fn()}
        onDismissStepOneNotice={jest.fn()}
        onDismissStepTwoError={jest.fn()}
        onFinish={onFinish}
        onPredictionModeSelect={onPredictionModeSelect}
        onNext={jest.fn()}
        onOpenPrivacyNotice={jest.fn()}
        onPeriodLengthChange={jest.fn()}
        onSkipStepOne={jest.fn()}
        onSkipUsageGoal={jest.fn()}
        onUsageGoalSelect={jest.fn()}
        state={state}
        stepOneNotice={null}
        stepOneError=""
        stepTwoError=""
        viewData={buildOnboardingViewData(state.record, now, "en")}
      />,
    );

    expect(screen.getByText("How predictable is your cycle?")).toBeTruthy();
    expect(screen.getByText("Usually irregular")).toBeTruthy();
    expect(screen.getByText("No predictions")).toBeTruthy();

    await fireEvent(
      screen.getByTestId("onboarding-cycle-length-slider"),
      "valueChange",
      35,
    );
    await fireEvent.press(screen.getByTestId("onboarding-prediction-mode-facts_only"));
    await fireEvent(screen.getByTestId("onboarding-finish-button"), "onPress");

    expect(onCycleLengthChange).toHaveBeenCalledWith(35);
    expect(onPredictionModeSelect).toHaveBeenCalledWith("facts_only");
    expect(onFinish).toHaveBeenCalled();
  });

  it("lets the user dismiss the day-one helper note", async () => {
    const onDismissStepOneNotice = jest.fn();

    await renderFlow(createState(), { onDismissStepOneNotice });

    await fireEvent.press(screen.getByTestId("onboarding-step-one-note-dismiss"));

    expect(onDismissStepOneNotice).toHaveBeenCalled();
  });

  it("lets the user dismiss a step-one error banner", async () => {
    await renderFlow(createState(), {
      stepOneError: "Failed to save onboarding data. Please try again.",
      stepOneNotice: null,
    });

    await fireEvent.press(screen.getByTestId("onboarding-step-one-error-dismiss"));

    expect(
      screen.queryByText("Failed to save onboarding data. Please try again."),
    ).toBeNull();
  });

  it("shows long-cycle and long-period guidance hints together", async () => {
    const now = new Date(2026, 2, 17);
    const record = createOnboardingRecord({ lastPeriodStart: "2026-03-17" });

    await renderFlow(
      createState({
        record,
        selectedDate: "2026-03-17",
        step: 2,
        stepTwoValues: {
          cycleLength: 50,
          periodLength: 9,
          autoPeriodFill: true,
          predictionMode: "regular",
          usageGoal: "health",
        },
      }),
    );

    const viewData = buildOnboardingViewData(record, now, "en");
    expect(screen.getByText(viewData.stepTwo.messages.infoCycleLong)).toBeTruthy();
    expect(screen.getByText(viewData.stepTwo.messages.infoPeriodLong)).toBeTruthy();
    expect(screen.queryByText(viewData.stepTwo.messages.infoCycleShort)).toBeNull();
  });

  it("shows the short-cycle guidance hint", async () => {
    const now = new Date(2026, 2, 17);
    const record = createOnboardingRecord({ lastPeriodStart: "2026-03-17" });

    await renderFlow(
      createState({
        record,
        selectedDate: "2026-03-17",
        step: 2,
        stepTwoValues: {
          cycleLength: 20,
          periodLength: 5,
          autoPeriodFill: true,
          predictionMode: "regular",
          usageGoal: "health",
        },
      }),
    );

    const viewData = buildOnboardingViewData(record, now, "en");
    expect(screen.getByText(viewData.stepTwo.messages.infoCycleShort)).toBeTruthy();
    expect(screen.queryByText(viewData.stepTwo.messages.infoCycleLong)).toBeNull();
  });

  it("announces the step title as a header and the progress as a progress bar", async () => {
    await renderFlow(createState());

    expect(
      screen.getByRole("header", {
        name: "When did your last period start?",
      }),
    ).toBeTruthy();

    const progress = screen.getByTestId("onboarding-progress");
    expect(progress.props.accessibilityRole).toBe("progressbar");
    expect(progress.props.accessibilityLabel).toBe("Step 1 of 2");
    expect(progress.props.accessibilityValue).toEqual({
      max: 100,
      min: 0,
      now: expect.any(Number),
    });
  });

  it("names every step 2 choice group so a radio says which question it answers", async () => {
    await renderFlow(
      createState({
        record: createOnboardingRecord({ lastPeriodStart: "2026-03-17" }),
        selectedDate: "2026-03-17",
        step: 2,
      }),
    );

    const expectations: [string, string][] = [
      ["onboarding-prediction-mode-group", "How predictable is your cycle?"],
      ["onboarding-usage-goal-group", "Why are you using Ovumcy?"],
    ];

    for (const [testID, label] of expectations) {
      const group = screen.getByTestId(testID);
      expect(group.props.accessibilityRole).toBe("radiogroup");
      expect(group.props.accessibilityLabel).toBe(label);
    }
  });

  it("asks no age on step 2 and offers a skip for the usage goal", async () => {
    const onSkipUsageGoal = jest.fn();
    await renderFlow(
      createState({
        record: createOnboardingRecord({ lastPeriodStart: "2026-03-17" }),
        selectedDate: "2026-03-17",
        step: 2,
      }),
      { onSkipUsageGoal },
    );

    expect(screen.queryByTestId("onboarding-age-group-group")).toBeNull();
    expect(screen.queryByText("Your age")).toBeNull();
    await fireEvent.press(screen.getByTestId("onboarding-usage-goal-skip"));
    expect(onSkipUsageGoal).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Skip this question")).toBeTruthy();
  });

  it("offers a skip for the step 1 date", async () => {
    const onSkipStepOne = jest.fn();
    await renderFlow(createState(), { onSkipStepOne });

    await fireEvent.press(screen.getByTestId("onboarding-skip-date-button"));
    expect(onSkipStepOne).toHaveBeenCalledTimes(1);
  });

  it("keeps the heading and the progress announced on the compact phone layout", async () => {
    // Under 430pt the flow switches to its compact type scale; the announced
    // structure must not change with the geometry.
    jest.spyOn(Dimensions, "get").mockReturnValue({
      fontScale: 1,
      height: 844,
      scale: 3,
      width: 390,
    });

    try {
      await renderFlow(createState());

      expect(
        screen.getByRole("header", {
          name: "When did your last period start?",
        }),
      ).toBeTruthy();
      expect(
        screen.getByTestId("onboarding-progress").props.accessibilityLabel,
      ).toBe("Step 1 of 2");
    } finally {
      jest.restoreAllMocks();
    }
  });

  it("keeps step 2 actions announced with a role and a disabled state", async () => {
    await renderFlow(
      createState({
        record: createOnboardingRecord({ lastPeriodStart: "2026-03-17" }),
        selectedDate: "2026-03-17",
        step: 2,
      }),
      { isSaving: true },
    );

    expect(
      screen.getByTestId("onboarding-finish-button").props.accessibilityRole,
    ).toBe("button");
    expect(
      screen.getByTestId("onboarding-finish-button").props.accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));
    expect(
      screen.getByTestId("onboarding-back-button").props.accessibilityRole,
    ).toBe("button");
  });
});

describe("OnboardingFlowScreen step 1 picker", () => {
  it("picks today and yesterday from the shortcuts", async () => {
    const onDateSelected = jest.fn();
    await renderFlow(createState(), { onDateSelected });

    await fireEvent.press(screen.getByTestId("onboarding-shortcut-today"));
    await fireEvent.press(screen.getByTestId("onboarding-shortcut-yesterday"));

    expect(onDateSelected.mock.calls).toEqual([["2026-03-17"], ["2026-03-16"]]);
  });

  it("pages back through the allowed months and no further", async () => {
    const onDateSelected = jest.fn();
    await renderFlow(createState(), { onDateSelected });

    expect(screen.getByTestId("onboarding-month-title")).toHaveTextContent("March 2026");
    expect(screen.getByTestId("onboarding-month-next")).toBeDisabled();
    expect(screen.queryByTestId("onboarding-day-option-2026-03-18")).toBeNull();

    await fireEvent.press(screen.getByTestId("onboarding-month-previous"));
    expect(screen.getByTestId("onboarding-month-title")).toHaveTextContent("February 2026");
    await fireEvent.press(screen.getByTestId("onboarding-day-option-2026-02-10"));
    expect(onDateSelected).toHaveBeenCalledWith("2026-02-10");

    await fireEvent.press(screen.getByTestId("onboarding-month-previous"));
    expect(screen.getByTestId("onboarding-month-title")).toHaveTextContent("January 2026");
    expect(screen.getByTestId("onboarding-month-previous")).toBeDisabled();
    await fireEvent.press(screen.getByTestId("onboarding-month-next"));
    expect(screen.getByTestId("onboarding-month-title")).toHaveTextContent("February 2026");
  });

  it("shows the chosen date and the step-two footer copy", async () => {
    await renderFlow(createState({ selectedDate: "2026-03-10" }));
    expect(screen.getByTestId("onboarding-selected-date")).toHaveTextContent("March 10, 2026");

    await renderFlow(createState({ step: 2 }));
    expect(screen.getByText("You can change these values later in Settings.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Increase: Typical cycle length" })).toBeTruthy();
  });
});

describe("OnboardingFlowScreen resumed date", () => {
  it("moves the calendar to a date that arrives after mount", async () => {
    const view = await renderFlow(createState());
    expect(screen.getByTestId("onboarding-month-title")).toHaveTextContent("March 2026");

    const resumed = createState({ selectedDate: "2026-02-10" });
    await view.rerender(
      <OnboardingFlowScreen
        guidance={buildCycleGuidanceState(28, 5)}
        isDarkTheme={false}
        isSaving={false}
        locale="en"
        onAutoPeriodFillChange={jest.fn()}
        onBack={jest.fn()}
        onCycleLengthChange={jest.fn()}
        onDateSelected={jest.fn()}
        onFinish={jest.fn()}
        onPredictionModeSelect={jest.fn()}
        onNext={jest.fn()}
        onOpenPrivacyNotice={jest.fn()}
        onPeriodLengthChange={jest.fn()}
        onSkipStepOne={jest.fn()}
        onSkipUsageGoal={jest.fn()}
        onToggleTheme={jest.fn()}
        onUsageGoalSelect={jest.fn()}
        state={resumed}
        stepOneNotice={null}
        stepOneError=""
        stepTwoError=""
        themeToggleLabel="Dark theme"
        viewData={buildOnboardingViewData(resumed.record, new Date(2026, 2, 17), "en")}
      />,
    );

    expect(screen.getByTestId("onboarding-month-title")).toHaveTextContent("February 2026");
    expect(screen.getByRole("button", { name: "February 10, 2026", selected: true })).toBeTruthy();
  });
});

describe("OnboardingFlowScreen held and edge states", () => {
  it("keeps the shown month when the selected date is cleared", async () => {
    const view = await renderFlow(createState({ selectedDate: "2026-02-10" }));
    expect(screen.getByTestId("onboarding-month-title")).toHaveTextContent("February 2026");

    const cleared = createState();
    await view.rerender(
      <OnboardingFlowScreen
        guidance={buildCycleGuidanceState(28, 5)}
        isDarkTheme={false}
        isSaving={false}
        locale="en"
        onAutoPeriodFillChange={jest.fn()}
        onBack={jest.fn()}
        onCycleLengthChange={jest.fn()}
        onDateSelected={jest.fn()}
        onFinish={jest.fn()}
        onPredictionModeSelect={jest.fn()}
        onNext={jest.fn()}
        onOpenPrivacyNotice={jest.fn()}
        onPeriodLengthChange={jest.fn()}
        onSkipStepOne={jest.fn()}
        onSkipUsageGoal={jest.fn()}
        onToggleTheme={jest.fn()}
        onUsageGoalSelect={jest.fn()}
        state={cleared}
        stepOneNotice={null}
        stepOneError=""
        stepTwoError=""
        themeToggleLabel="Dark theme"
        viewData={buildOnboardingViewData(cleared.record, new Date(2026, 2, 17), "en")}
      />,
    );

    expect(screen.getByTestId("onboarding-month-title")).toHaveTextContent("February 2026");
    expect(screen.queryByTestId("onboarding-selected-date")).toBeNull();
  });

  it("dims step-one controls while they are held", async () => {
    await renderFlow(createState());

    for (const testID of [
      "onboarding-shortcut-today",
      "onboarding-month-previous",
      "onboarding-day-option-2026-03-10",
      "onboarding-next-button",
      "onboarding-skip-date-button",
    ]) {
      const control = screen.getByTestId(testID);
      await holdDown(control);
      expect(control).toHaveStyle({ opacity: 0.8 });
    }
  });

  it("dims the step-two back button while it is held", async () => {
    await renderFlow(createState({ step: 2 }));

    const back = screen.getByTestId("onboarding-back-button");
    await holdDown(back);
    expect(back).toHaveStyle({ opacity: 0.8 });
  });

  it("lays out every guidance hint compactly and locks the goal skip while saving", async () => {
    const restore = mockWindowWidth(390);
    try {
      const state = createState({ step: 2 });
      await renderFlow(state, {
        guidance: {
          ...buildCycleGuidanceState(28, 5),
          adjusted: true,
          cycleLong: true,
          cycleShort: true,
          periodLong: true,
        },
        isSaving: true,
      });
      const viewData = buildOnboardingViewData(state.record, new Date(2026, 2, 17), "en");

      for (const message of [
        viewData.stepTwo.messages.infoAdjusted,
        viewData.stepTwo.messages.infoPeriodLong,
        viewData.stepTwo.messages.infoCycleLong,
        viewData.stepTwo.messages.infoCycleShort,
      ]) {
        expect(screen.getByText(message)).toBeTruthy();
      }
      expect(screen.getByTestId("onboarding-usage-goal-skip")).toBeDisabled();
    } finally {
      restore.mockRestore();
    }
  });

  it("locks the goal skip while the cycle values conflict", async () => {
    await renderFlow(createState({ step: 2 }), {
      guidance: { ...buildCycleGuidanceState(28, 5), invalid: true },
    });

    expect(screen.getByTestId("onboarding-usage-goal-skip")).toBeDisabled();
    expect(screen.getByTestId("onboarding-step-two-error")).toBeTruthy();
  });
});
