### Changed

- **The limit of 200 symptoms counts your own symptoms only.** Built-in symptoms took part of it before. Ovumcy Web counts the same way.
- **Moving the last period start in Settings keeps other starts marked in the same period.** They were unmarked without a word. Ovumcy Web keeps them too.

### Fixed

- **A start marked for a day ahead does not replace the last period start.** The day log says that the date is still ahead and leaves the current cycle as it is.
- **Removing a period start clears the whole auto-filled period.** After the period length was shortened in Settings, the last filled days stayed behind.
- **Restoring a backup never gives one period two starts.** A start from the file is left out when that period already has one on the phone, and the preview counts the day.
- **A restore that stops half-way says so.** The message tells that a part may already be added and that the same file can be restored again.
- **The day note says when it has reached 2000 characters.** Further text was dropped without a word, and an emoji at the limit could be cut in half.
- **Settings are reported as saved when only the reminders could not be planned.** The screen reported a failed save.
- **A quick second tap on "Add symptom" no longer adds or refuses the symptom twice.**
- **A cycle-day reminder field takes only days it can use.** A number out of range was accepted and then ignored.
- **A last period start older than a year is refused with the reason.** The message spoke only of a date in the future.
