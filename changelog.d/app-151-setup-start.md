### Fixed

- **The last period you gave at setup stays when you mark another one.** Marking an older or a newer period start replaced it, and that period disappeared from the calendar, the statistics and the predictions, because no logged day held it.
- **An "All time" export begins at the last period start given at setup.** The CSV left that start out when it was older than the first logged day, and the days of that cycle had no cycle number in CSV and JSON.
