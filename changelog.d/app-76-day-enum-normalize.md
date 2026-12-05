### Fixed

- **A positive pregnancy test pauses predictions however it was written.** A day brought in through a JSON import whose test result had different letter case or stray spaces (such as " Positive ") was read as "no test", so predictions kept running. Pregnancy test, LH test, sex activity, cervical mucus and flow values are now trimmed and lower-cased before they are read.
