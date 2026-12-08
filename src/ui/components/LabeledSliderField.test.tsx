import { fireEvent, render, screen } from "@testing-library/react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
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
