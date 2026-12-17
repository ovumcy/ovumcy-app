import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { MultiSelectChipGroup } from "./MultiSelectChipGroup";

describe("MultiSelectChipGroup", () => {
  it("switches compact chips to one column in a narrow card", async () => {
    await render(
      <MultiSelectChipGroup
        compact
        onToggle={() => {}}
        options={[
          { value: "stress", label: "Стресс", icon: "⚡" },
          { value: "medication_change", label: "Смена лекарств", icon: "💊" },
        ]}
        selectedValues={[]}
        testIDPrefix="factor"
      />,
    );

    await fireEvent(screen.getByTestId("factor-group"), "layout", {
      nativeEvent: { layout: { height: 80, width: 300, x: 0, y: 0 } },
    });

    expect(
      StyleSheet.flatten(screen.getByTestId("factor-medication_change").props.style),
    ).toEqual(
      expect.objectContaining({
        flexBasis: "100%",
        flexGrow: 1,
        minWidth: 0,
      }),
    );
  });

  it("keeps two columns for compact chips when the card is wide enough", async () => {
    await render(
      <MultiSelectChipGroup
        compact
        onToggle={() => {}}
        options={[
          { value: "stress", label: "Стресс", icon: "⚡" },
          { value: "medication_change", label: "Смена лекарств", icon: "💊" },
        ]}
        selectedValues={[]}
        testIDPrefix="factor"
      />,
    );

    await fireEvent(screen.getByTestId("factor-group"), "layout", {
      nativeEvent: { layout: { height: 80, width: 400, x: 0, y: 0 } },
    });

    expect(
      StyleSheet.flatten(screen.getByTestId("factor-medication_change").props.style),
    ).toEqual(
      expect.objectContaining({
        flexBasis: "48%",
        flexGrow: 1,
        minWidth: 0,
      }),
    );
  });

  it("names the group and announces each chip by its word, not its emoji", async () => {
    await render(
      <MultiSelectChipGroup
        groupLabel="Cycle factors"
        onToggle={() => {}}
        options={[
          { value: "stress", label: "Stress", icon: "⚡" },
          { value: "medication_change", label: "Medication change", icon: "💊" },
        ]}
        selectedValues={["stress"]}
        testIDPrefix="factor"
      />,
    );

    expect(screen.getByTestId("factor-group").props.accessibilityLabel).toBe(
      "Cycle factors",
    );
    expect(
      screen.getByRole("checkbox", { name: "Stress", checked: true }),
    ).toBeTruthy();
    expect(
      screen.getByRole("checkbox", {
        name: "Medication change",
        checked: false,
      }),
    ).toBeTruthy();
  });

  it("stacks symptom tiles in one column when the card is too narrow for two", async () => {
    await render(
      <MultiSelectChipGroup
        onToggle={() => {}}
        options={[
          { value: "cramps", label: "Cramps" },
          { value: "bloating", label: "Bloating" },
        ]}
        selectedValues={["cramps"]}
        testIDPrefix="symptom"
        variant="tile"
      />,
    );

    await fireEvent(screen.getByTestId("symptom-group"), "layout", {
      nativeEvent: { layout: { height: 80, width: 240, x: 0, y: 0 } },
    });

    expect(StyleSheet.flatten(screen.getByTestId("symptom-bloating").props.style)).toEqual(
      expect.objectContaining({ flexBasis: "100%" }),
    );

    await fireEvent(screen.getByTestId("symptom-group"), "layout", {
      nativeEvent: { layout: { height: 80, width: 320, x: 0, y: 0 } },
    });

    expect(
      StyleSheet.flatten(screen.getByTestId("symptom-bloating").props.style).flexBasis,
    ).not.toBe("100%");
  });
});

