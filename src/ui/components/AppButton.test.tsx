import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { darkColors, lightColors } from "../theme/tokens";
import { AppButton } from "./AppButton";

type Variant = "primary" | "secondary" | "danger" | "danger_secondary";

async function renderButton(variant: Variant, disabled = false) {
  await render(
    <AppPreferencesTestProvider>
      <AppButton disabled={disabled} label="Save" onPress={() => undefined} testID="button" variant={variant} />
    </AppPreferencesTestProvider>,
  );
  return StyleSheet.flatten(screen.getByTestId("button").props.style);
}

describe("AppButton", () => {
  it.each([
    ["primary", lightColors.accent],
    ["secondary", lightColors.surface],
    ["danger", lightColors.destructiveBg],
    ["danger_secondary", lightColors.surface],
  ] as const)("paints the %s variant from the web button set", async (variant, fill) => {
    expect((await renderButton(variant)).backgroundColor).toBe(fill);
  });

  it("fades a disabled button", async () => {
    expect((await renderButton("primary", true)).opacity).toBe(0.5);
    expect((await renderButton("primary")).opacity).toBeUndefined();
  });

  it("stays one reachable, named button when it is switched off under the focus", async () => {
    const button = (disabled: boolean) => (
      <AppPreferencesTestProvider>
        <AppButton disabled={disabled} label="Save" onPress={() => undefined} testID="button" />
      </AppPreferencesTestProvider>
    );
    const view = await render(button(false));
    const before = screen.getByTestId("button");

    await view.rerender(button(true));

    const after = screen.getByRole("button", { disabled: true, name: "Save" });
    expect(after).toBe(before);
    expect(after.props.accessible).toBe(true);
  });

  it("keeps the dark primary a light fill under dark ink", () => {
    expect(darkColors.accent).toBe("#d4adff");
    expect(darkColors.accentContrastText).toBe("#2a1838");
  });
});

describe("AppButton icon", () => {
  it.each(["primary", "secondary", "danger", "danger_secondary"] as const)(
    "inks the %s icon like its label",
    async (variant) => {
    await render(
      <AppPreferencesTestProvider>
        <AppButton icon="edit-2" label="Edit" onPress={() => undefined} testID="button" variant={variant} />
      </AppPreferencesTestProvider>,
    );
    const label = StyleSheet.flatten(screen.getByText("Edit").props.style);
    const icon = screen
      .getAllByText(/.+/, { includeHiddenElements: true })
      .find((node) => node !== screen.getByText("Edit"))!;
    expect(StyleSheet.flatten(icon.props.style).color).toBe(label.color);
    },
  );
});
