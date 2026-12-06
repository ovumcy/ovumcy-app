import { getStatsCopy } from "./stats-copy";

// The note under the BBT chart names the detection range in every locale and
// quotes the day-log tag labels the detector skips (ovumcy-web WEB-578).
describe("BBT excluded-reading copy", () => {
  it.each(["en", "de", "fr", "ru", "es", "it"])(
    "%s note carries both bounds and the reason labels are set",
    (language) => {
      const copy = getStatsCopy(language);
      const note = copy.bbtExcludedNote("35 °C", "37.8 °C");
      expect(note).toContain("35 °C");
      expect(note).toContain("37.8 °C");
      expect(copy.bbtExcludedOutOfRange.length).toBeGreaterThan(0);
      expect(copy.bbtExcludedDisturbed.length).toBeGreaterThan(0);
      expect(copy.bbtExcludedManual.length).toBeGreaterThan(0);
      expect(copy.bbtExcludedManual).not.toBe(copy.bbtExcludedDisturbed);
    },
  );
});
