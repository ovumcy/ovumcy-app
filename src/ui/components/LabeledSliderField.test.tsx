import { fireEvent, render, screen } from "@testing-library/react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { holdDown } from "../../test/press-and-window";
import { LabeledSliderField } from "./LabeledSliderField";

function renderSlider(value: number, onValueChange: (value: number) => void) {
  return render(
    <AppPreferencesTestProvider>
      <LabeledSliderField
        label="Cycle length"
        maximumValue={60}
        minimumValue={15}
        onValueChange={onValueChange}
        testID="slider"
        value={value}
      />
    </AppPreferencesTestProvider>,
  );
}

describe("LabeledSliderField accessibility", () => {
  it("exposes its range and current value to assistive tech", async () => {
    await renderSlider(28, () => {});

    const slider = await screen.findByTestId("slider");

    expect(slider.props.accessibilityValue).toEqual({ max: 60, min: 15, now: 28 });
    expect(slider.props["aria-valuenow"]).toBe(28);
    expect(slider.props["aria-valuemin"]).toBe(15);
    expect(slider.props["aria-valuemax"]).toBe(60);
    expect(slider.props.accessibilityActions).toEqual([
      { name: "increment" },
      { name: "decrement" },
    ]);
  });

  it("steps by one on increment and decrement actions and stays inside the range", async () => {
    const onValueChange = jest.fn();
    await renderSlider(28, onValueChange);
    const slider = await screen.findByTestId("slider");

    slider.props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } });
    slider.props.onAccessibilityAction({ nativeEvent: { actionName: "decrement" } });
    slider.props.onAccessibilityAction({ nativeEvent: { actionName: "activate" } });

    expect(onValueChange.mock.calls).toEqual([[29], [27]]);
  });

  it("does not step past the minimum or maximum", async () => {
    const onValueChange = jest.fn();
    await renderSlider(60, onValueChange);
    const slider = await screen.findByTestId("slider");

    slider.props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } });
    await fireEvent(slider, "keyDown", { nativeEvent: { key: "ArrowRight" } });

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("moves with the arrow, Home and End keys", async () => {
    const onValueChange = jest.fn();
    await renderSlider(28, onValueChange);
    const slider = await screen.findByTestId("slider");

    await fireEvent(slider, "keyDown", { nativeEvent: { key: "ArrowRight" } });
    await fireEvent(slider, "keyDown", { nativeEvent: { key: "ArrowDown" } });
    await fireEvent(slider, "keyDown", { nativeEvent: { key: "Home" } });
    await fireEvent(slider, "keyDown", { nativeEvent: { key: "End" } });
    await fireEvent(slider, "keyDown", { nativeEvent: { key: "a" } });

    expect(onValueChange.mock.calls).toEqual([[29], [27], [15], [60]]);
  });
});

describe("LabeledSliderField stepper", () => {
  async function renderStepper(value: number, onValueChange: (value: number) => void) {
    await render(
      <AppPreferencesTestProvider>
        <LabeledSliderField
          label="Cycle length"
          maximumValue={30}
          minimumValue={20}
          onValueChange={onValueChange}
          stepper={{ decreaseLabel: "Decrease: %s", increaseLabel: "Increase: %s" }}
          testID="slider"
          value={value}
          valueSuffix=" d"
        />
      </AppPreferencesTestProvider>,
    );
  }

  it("names each button after the field and moves the value by one", async () => {
    const onValueChange = jest.fn();
    await renderStepper(25, onValueChange);

    await fireEvent.press(screen.getByRole("button", { name: "Decrease: Cycle length" }));
    await fireEvent.press(screen.getByRole("button", { name: "Increase: Cycle length" }));

    expect(onValueChange.mock.calls).toEqual([[24], [26]]);
    expect(screen.getByText("25 d")).toBeTruthy();
  });

  it("disables the button that would leave the range", async () => {
    const onValueChange = jest.fn();
    await renderStepper(20, onValueChange);

    const decrease = screen.getByTestId("slider-decrease");
    expect(decrease).toBeDisabled();
    await fireEvent.press(decrease);
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe("LabeledSliderField pressed and compact states", () => {
  it("dims a held stepper button", async () => {
    await render(
      <AppPreferencesTestProvider>
        <LabeledSliderField
          label="Cycle length"
          maximumValue={30}
          minimumValue={20}
          onValueChange={() => {}}
          stepper={{ decreaseLabel: "Decrease: %s", increaseLabel: "Increase: %s" }}
          testID="slider"
          value={25}
        />
      </AppPreferencesTestProvider>,
    );

    const increase = screen.getByTestId("slider-increase");
    await holdDown(increase);
    expect(increase).toHaveStyle({ opacity: 0.75 });
  });

  it("shows the inline value in the compact layout without a stepper", async () => {
    await render(
      <AppPreferencesTestProvider>
        <LabeledSliderField
          compact
          label="Cycle length"
          maximumValue={30}
          minimumValue={20}
          onValueChange={() => {}}
          testID="slider"
          value={25}
          valueSuffix=" d"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText("25 d")).toBeTruthy();
    expect(screen.queryByTestId("slider-increase")).toBeNull();
  });
});
