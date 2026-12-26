### Fixed

- **A backup the app wrote can be read back however long it is.** A restore refused a file over 10 MiB, which years of long notes can exceed; the limit is now 64 MiB.
- **Finishing setup stores the first period and the settings together.** If storing them fails, setup stays open instead of the app opening without the days you entered, and a cycle start already marked on one of those days is kept.
- **Days saved under a date your time zone skipped are exported and restored.** Such a date (30 December 2011 in Samoa) was refused by a restore, and a history beginning on it could not be exported at all.
