import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { MoodFaceScale } from "./MoodFaceScale";

const options = [
  { value: 1, label: "1", secondaryLabel: "Awful" },
  { value: 2, label: "2", secondaryLabel: "Low" },
  { value: 3, label: "Okay" },
];

async function renderScale(selectedValue: number) {
  const onSelect = jest.fn();
  const onClearSelection = jest.fn();
  await render(
    <AppPreferencesTestProvider>
      <MoodFaceScale
        groupLabel="Mood"
        onClearSelection={onClearSelection}
        onSelect={onSelect}
        options={options}
        selectedValue={selectedValue}
        testIDPrefix="mood"
      />
    </AppPreferencesTestProvider>,
  );
  return { onSelect, onClearSelection };
}

describe("MoodFaceScale", () => {
  it("names each face by its word and falls back to the label when no word is given", async () => {
    await renderScale(3);

    expect(screen.getByTestId("mood-1").props.accessibilityLabel).toBe("Awful");
    expect(screen.getByTestId("mood-3").props.accessibilityLabel).toBe("Okay");
    expect(screen.getByTestId("mood-selected-label")).toHaveTextContent("Okay");
    expect(screen.getByTestId("mood-3").props.accessibilityState).toEqual({ checked: true });
  });

  it("shows the chosen word beside the title", async () => {
    await renderScale(2);
    expect(screen.getByTestId("mood-selected-label")).toHaveTextContent("Low");
  });

  it("shows no word before a choice", async () => {
    await renderScale(0);
    expect(screen.queryByTestId("mood-selected-label")).toBeNull();
  });

  it("selects a face, and a second tap on the chosen face clears it", async () => {
    const { onSelect, onClearSelection } = await renderScale(2);

    await fireEvent.press(screen.getByTestId("mood-1"));
    expect(onSelect).toHaveBeenCalledWith(1);

    await fireEvent.press(screen.getByTestId("mood-2"));
    expect(onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("takes a full touch press and leaves the tile undimmed afterwards", async () => {
    const { onSelect } = await renderScale(0);
    const user = userEvent.setup();

    await user.press(screen.getByTestId("mood-1"));

    expect(onSelect).toHaveBeenCalledWith(1);
    expect(StyleSheet.flatten(screen.getByTestId("mood-1").props.style).opacity).toBeUndefined();
  });
});
