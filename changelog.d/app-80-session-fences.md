### Security

- **A rejected request is never retried under a different account.** If you signed out and into another
  account while a request was still failing, the app could replay it with the new account's session. It
  now stops and reports the original failure.
- **A partner invite accepted as a guest no longer overwrites a session you signed in to meanwhile.**
- **A recovery phrase you have not yet confirmed is shown again only after you unlock the device.**
  Opening Backup & Sync used to reveal it straight away.
- **Removing this device from the device list now clears a pending partner invite** when that signs this device out.

### Fixed

- **Accepting a partner invite as a guest no longer leaves the screen signed out when saving the share
  key fails.** The screen now shows the session it just created, together with the error.
