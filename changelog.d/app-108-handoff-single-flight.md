### Fixed

- **A cloud plan still waiting to be registered survives signing out and back in.** If the
  store fails right after sign-in, the app still retries at the next start. Checks that run at
  the same moment no longer stretch the retry pause twice.
