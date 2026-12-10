### Fixed

- **Signing in again during a sign-out keeps the new session.** A password reset, removing this device from a self-hosted server, or any automatic sign-out no longer signs out a session you started meanwhile, and no longer drops its pending partner invite or recovery-phrase change. A recovery-phrase change confirmed while you signed out still shows the new phrase, and a pending change is dropped when a session expires.
