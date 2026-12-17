import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ChoiceGroup } from "./ChoiceGroup";

describe("ChoiceGroup", () => {
  it("names the group with the field label so a radio announces what it answers", async () => {
    await render(
      <ChoiceGroup
        groupLabel="Prediction mode"
        onSelect={() => {}}
        options={[
          { value: "regular", label: "Regular" },
          { value: "irregular", label: "Unpredictable" },
        ]}
        selectedValue="regular"
        testIDPrefix="prediction-mode"
      />,
    );

    const group = screen.getByTestId("prediction-mode-group");
    expect(group.props.accessibilityRole).toBe("radiogroup");
    expect(group.props.accessibilityLabel).toBe("Prediction mode");

    expect(
      screen.getByRole("radio", { name: "Regular", checked: true }),
    ).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: "Unpredictable", checked: false }),
    ).toBeTruthy();
  });

  it("leaves the group unnamed when no field label introduces it", async () => {
    await render(
      <ChoiceGroup
        onSelect={() => {}}
        options={[{ value: "a", label: "A" }]}
        testIDPrefix="unlabelled"
      />,
    );

    expect(
      screen.getByTestId("unlabelled-group").props.accessibilityLabel,
    ).toBeUndefined();
  });
});

describe("ChoiceGroup radio rows", () => {
  it("draws one row per option with the mark on the checked one only", async () => {
    const onSelect = jest.fn();
    await render(
      <ChoiceGroup
        appearance="radio"
        groupLabel="Goal"
        onSelect={onSelect}
        options={[
          { value: "health", label: "Health", secondaryLabel: "Track" },
          { value: "avoid", label: "Avoid" },
        ]}
        selectedValue="health"
        testIDPrefix="goal"
      />,
    );

    expect(screen.getByRole("radio", { name: "Health Track", checked: true })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Avoid", checked: false })).toBeTruthy();
    await fireEvent.press(screen.getByTestId("goal-avoid"));
    expect(onSelect).toHaveBeenCalledWith("avoid");
  });
});

describe("ChoiceGroup check tiles", () => {
  it("gives only the chosen tile the accent edge, and its check stays out of the name", async () => {
    await render(
      <ChoiceGroup
        appearance="check"
        groupLabel="Theme"
        onSelect={jest.fn()}
        options={[
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ]}
        selectedValue="light"
        testIDPrefix="theme"
      />,
    );

    expect(screen.getByRole("radio", { name: "Light", checked: true })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Dark", checked: false })).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId("theme-light").props.style)).toMatchObject({
      borderWidth: 2,
    });
    expect(StyleSheet.flatten(screen.getByTestId("theme-dark").props.style)).toMatchObject({
      borderWidth: 1,
    });
  });
});

describe("ChoiceGroup centered content", () => {
  it("centres tile labels but keeps radio rows start-aligned", async () => {
    const options = [{ value: "a", label: "Alpha", secondaryLabel: "First" }];
    const view = await render(
      <ChoiceGroup
        contentAlign="center"
        onSelect={() => {}}
        options={options}
        testIDPrefix="tiles"
      />,
    );
    expect(screen.getByText("Alpha")).toHaveStyle({ textAlign: "center" });
    expect(screen.getByText("First")).toHaveStyle({ textAlign: "center" });

    await view.rerender(
      <ChoiceGroup
        appearance="radio"
        contentAlign="center"
        onSelect={() => {}}
        options={options}
        testIDPrefix="tiles"
      />,
    );
    expect(screen.getByText("Alpha")).not.toHaveStyle({ textAlign: "center" });
    expect(screen.getByText("First")).not.toHaveStyle({ textAlign: "center" });
  });
});
