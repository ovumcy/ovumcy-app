### Fixed

- **iPhone: no second copy of a picked backup file stays behind.** When restoring from a file, iOS puts a copy into the app's own temporary folder. The app deleted only the further copy it made itself. It now makes none, deletes the system's copy after reading, and removes older ones at launch.
