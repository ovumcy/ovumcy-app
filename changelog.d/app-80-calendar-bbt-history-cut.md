### Fixed

- **A positive pregnancy test older than two years keeps predictions paused.** The cycle history
  every prediction surface reads now reaches back to a positive test with no cycle start logged
  after it, so a single fresh bleeding day no longer brings predictions back.
- **The calendar follows a confirmed temperature shift.** When the temperatures confirm ovulation
  on a different day than estimated, the current cycle's ovulation day and fertile window move to
  the confirmed day instead of staying on the estimate, matching the web app.
