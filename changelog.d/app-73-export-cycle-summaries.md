### Added

- **Cycle summaries in export.** A new "Include detected cycle summaries" switch in the export section,
  off by default, adds a `cycles` section to the JSON export and a "Cycle summaries as CSV" button for a
  separate spreadsheet. Each completed cycle in the range is listed with its start, length, what the
  recorded temperatures showed and the rule that confirmed a shift, the cycle day of the first higher
  reading, how many readings the shift check left out, the first day on a new thermometer and the last
  day of peak-type mucus. It describes recorded days only: no luteal estimate, no predictions. Restoring
  a backup ignores the section, and it is never shared with a partner.
