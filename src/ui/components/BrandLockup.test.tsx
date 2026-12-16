import { render, screen } from "@testing-library/react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { BrandLockup } from "./BrandLockup";

const logoSource = async (themeOverride: "light" | "dark") => {
  await render(
    <AppPreferencesTestProvider themeOverride={themeOverride}>
      <BrandLockup subtitle="Private cycle tracking" />
    </AppPreferencesTestProvider>,
  );
  const logo = await screen.findByLabelText("Ovumcy");
  return JSON.stringify(logo.props.source);
};

describe("BrandLockup", () => {
  it("announces one accessible name, Ovumcy, and keeps the subtitle", async () => {
    await render(
      <AppPreferencesTestProvider>
        <BrandLockup subtitle="Private cycle tracking" />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getAllByLabelText("Ovumcy")).toHaveLength(1);
    expect(screen.getByRole("image", { name: "Ovumcy" })).toBeTruthy();
    expect(screen.getByText("Private cycle tracking")).toBeTruthy();
  });

  it("renders the wordmark variant that matches the active theme", async () => {
    const light = await logoSource("light");
    await screen.unmount();
    const dark = await logoSource("dark");

    expect(light).toContain("ovumcy-logo-light");
    expect(dark).toContain("ovumcy-logo-dark");
  });
});
