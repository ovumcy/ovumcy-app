### Fixed

- **Restoring a backup on a phone already set up keeps the period start given at setup.** The start was held only in the settings of the file, which such a phone does not take, so that period was lost. It now goes onto its own day. A start the phone already has in that period stays, and the restore says that the one in the file was left out.
- **A restore says what it left out.** Pregnancy, postpartum and timer records that could not be added are counted, and "Everything in this backup is already on this device" is shown only when that is true.
- **A backup of a newer app version is no longer called an invalid file.** The message asks you to update the app.
- **A hidden custom symptom stays hidden after a restore.**
- **The export range you chose stays when you leave Settings and come back.** It was reset to all time.
- **Settings left open overnight use today's date**, so an export made the next day includes that day.

### Changed

- After a JSON export the app asks you to check that the file was saved. Closing the share sheet without saving also counts as shared, and the app cannot tell.
- The PDF report says when the chosen range holds more completed cycles or pregnancy tests than it lists, and the export screen names the limits: the last 6 cycles and the last 24 tests.
