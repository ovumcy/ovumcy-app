### Fixed

- **A paid cloud plan the server has not registered yet is never dropped.** The app keeps
  retrying the handoff: at once on sign-in and "Check plan again", and at app start after a
  growing pause (1 hour, 6 hours, then daily) when the server turned it down.
