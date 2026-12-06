### Added

- **BBT measurement details.** A new tracking setting, "Show BBT measurement details" (off by default,
  offered beside the BBT field), adds the time of the reading, where it was taken (oral, vaginal, rectal or
  armpit) and a "new thermometer" marker beside the temperature in the day editor, once a reading is typed.
  The stats BBT chart notes a reading taken an hour or more from your usual time (the median of the cycle's
  other readings, once there are three) and marks a new thermometer. The note is information only: it never
  changes the temperature-shift check. The export carries the details (`bbtTime`, `bbtSite`,
  `newThermometer` in JSON; `BBT time`, `BBT site`, `New thermometer` as the last CSV columns); an older
  export imports without them. They are never shared with a partner.
