### Fixed

- **A positive pregnancy test pauses predictions however it was written.** A day restored from a backup or synced from another device with a test result in different letter case or with stray spaces (such as " Positive ") was read as "no test", so predictions kept running. Pregnancy test, LH test, sex activity, cervical mucus and flow values are now trimmed and lower-cased before they are read.
