### Added

- **Warning about a password reset you did not ask for.** While a recovery-code reset waits on your account, Backup & sync and Account Security show when it takes effect and let you cancel it with your current password (a self-hosted server also asks for the authenticator code).

### Fixed

- **A delayed password reset is no longer shown as finished.** On an account with two-factor on, the server holds a recovery-code reset for a safety delay. The app now says when it takes effect, that the old password and old recovery code work until then, and that the new code works only afterwards. Entering a current authenticator code applies the reset at once and keeps two-factor on.

### Internal

- The cross-repo contract check also fails on a required response field the app never reads, and reads schemas written inline. Peer pins refreshed for ovumcy-managed and ovumcy-web.
