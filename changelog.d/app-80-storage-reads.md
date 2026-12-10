### Fixed

- **Clear data can no longer leave readable data behind.** The local-data key is dropped even when the database cannot be opened or the old storage cannot be cleared, so anything the wipe missed is reset at the next start.
- **One damaged day entry or symptom no longer breaks the whole list.** The damaged row is skipped instead of failing every screen that reads the list.
