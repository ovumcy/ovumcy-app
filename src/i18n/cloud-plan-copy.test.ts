import type { InterfaceLanguage } from "../models/profile";
import { getCloudPlanCopy } from "./cloud-plan-copy";

const LANGUAGES: InterfaceLanguage[] = ["en", "ru", "es", "de", "fr", "it", "da", "ms"];

describe("cloud plan copy", () => {
  it.each(LANGUAGES)("is complete in %s and inserts the store's price verbatim", (language) => {
    const copy = getCloudPlanCopy(language);

    for (const text of [
      copy.title,
      copy.freeTrialNote,
      copy.purchaseCompleted,
      copy.purchaseUnavailable,
      copy.switchNote,
      copy.switchCompleted,
      copy.notSwitchable,
      copy.manageSubscriptionLabel,
      copy.manageUnavailable,
    ]) {
      expect(text.trim()).not.toBe("");
    }
    expect(copy.monthlyLabel("RSD 470,00")).toContain("RSD 470,00");
    expect(copy.yearlyLabel("RSD 4.100,00")).toContain("RSD 4.100,00");
    expect(copy.monthlyLabel("X")).not.toBe(copy.yearlyLabel("X"));
    expect(copy.switchToYearlyLabel("RSD 4.100,00")).toContain("RSD 4.100,00");
    if (language !== "en") {
      expect(copy.switchNote).not.toBe(getCloudPlanCopy("en").switchNote);
      expect(copy.manageSubscriptionLabel).not.toBe(getCloudPlanCopy("en").manageSubscriptionLabel);
    }
    if (language !== "en") {
      expect(copy.title).not.toBe(getCloudPlanCopy("en").title);
    }
  });

  it.each(LANGUAGES)("says a Google Play payment problem in %s with the day count", (language) => {
    const copy = getCloudPlanCopy(language);

    for (const text of [copy.paymentProblem, copy.paymentOnHold, copy.fixPaymentLabel]) {
      expect(text.trim()).not.toBe("");
    }
    expect(copy.paymentProblemGrace(1)).toContain("1");
    expect(copy.paymentProblemGrace(5)).toContain("5");
    // Malay marks no grammatical number: one form serves every count.
    if (language !== "ms") {
      expect(copy.paymentProblemGrace(1)).not.toBe(copy.paymentProblemGrace(5).replace("5", "1"));
    }
    if (language !== "en") {
      expect(copy.fixPaymentLabel).not.toBe(getCloudPlanCopy("en").fixPaymentLabel);
    }
  });

  it("falls back to English for a language it has no copy for", () => {
    expect(getCloudPlanCopy("pt" as InterfaceLanguage)).toBe(getCloudPlanCopy("en"));
  });

  it("writes no price into any string", () => {
    for (const language of LANGUAGES) {
      const copy = getCloudPlanCopy(language);
      const all = [
        copy.title,
        copy.freeTrialNote,
        copy.purchaseCompleted,
        copy.purchaseUnavailable,
        copy.monthlyLabel(""),
        copy.yearlyLabel(""),
        copy.switchToYearlyLabel(""),
        copy.switchNote,
        copy.switchCompleted,
        copy.notSwitchable,
        copy.manageSubscriptionLabel,
        copy.manageUnavailable,
      ].join(" ");
      expect(all).not.toMatch(/\d|€|\$|EUR|USD/);
    }
  });
});
