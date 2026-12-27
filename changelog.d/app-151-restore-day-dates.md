### Fixed

- **Restoring a sync backup skips a day with an impossible date.** A damaged day record, such as one dated 30 February or an entry that is not a day at all, is left out, and every other day is restored. An entry that is not a day used to stop the restore partway.
