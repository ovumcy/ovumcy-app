### Fixed

- **A backup with one malformed setting can be previewed again.** A backup whose profile carried an object where a number or text was expected (cycle length, period length, age group, goal, temperature unit, reminder time or lead days) stopped the import preview with an error. That field now falls back to its default, and the rest of the backup previews and restores as usual.
