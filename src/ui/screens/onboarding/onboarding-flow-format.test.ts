import { formatOnboardingLongDate } from "./onboarding-flow-format";

describe("formatOnboardingLongDate", () => {
  const day = new Date(2026, 11, 17);

  it("drops the year's trailing literal in Russian", () => {
    const label = formatOnboardingLongDate(day, "ru");
    expect(label).toBe("17 декабря 2026");
    expect(label).not.toMatch(/г\.?$/);
  });

  it("keeps the literals before the year", () => {
    expect(formatOnboardingLongDate(day, "en")).toBe("December 17, 2026");
    expect(formatOnboardingLongDate(day, "de")).toBe("17. Dezember 2026");
  });
});
