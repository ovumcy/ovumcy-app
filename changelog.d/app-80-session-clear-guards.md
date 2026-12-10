### Fixed

- **Signing in again during a sign-out keeps the new session.** A password reset, removing this device from a self-hosted server, or any automatic sign-out no longer signs out a session you started meanwhile, nor drops its pending recovery-phrase change. A recovery-phrase change confirmed while you signed out still shows the new phrase, a pending change is dropped when a session expires, and turning off two-factor drops a partner invite waiting on this device.
