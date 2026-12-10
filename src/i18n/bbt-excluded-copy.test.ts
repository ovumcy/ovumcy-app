import { getStatsCopy } from "./stats-copy";

// The note under the BBT chart names the detection range in every locale and
// quotes the day-log tag labels the detector skips (ovumcy-web WEB-578).
describe("BBT excluded-reading copy", () => {
  it.each(["en", "de", "fr", "ru", "es", "it", "da", "ms"])(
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

  // ovumcy-web WEB-578 unit 9 stats.bbt_far_from_usual / bbt_new_thermometer.
  it.each(["en", "de", "fr", "ru", "es", "it", "da", "ms"])(
    "%s measurement note carries the reading's time and the usual one",
    (language) => {
      const copy = getStatsCopy(language);
      const note = copy.bbtFarFromUsual("08:30", "06:02");
      expect(note.indexOf("08:30")).toBeLessThan(note.indexOf("06:02"));
      expect(note.indexOf("08:30")).toBeGreaterThan(0);
      expect(copy.bbtNewThermometer.length).toBeGreaterThan(0);
    },
  );
});
