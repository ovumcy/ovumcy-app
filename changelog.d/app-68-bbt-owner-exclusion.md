### Added

- **Leave one temperature reading out of the shift check.** The day editor gains a toggle beside the
  temperature, available once a reading is typed. A reading you mark is left out of the
  temperature-shift check: it stays on the stats chart in brackets with the reason "excluded by you",
  and in your records and export (`bbtExcluded` in JSON, `BBT excluded` as the last CSV column). It is
  never shared with a partner. An export made before this version imports with every reading counted.
