### Fixed

- **A rejected sync call no longer signs out a newer session.** When a backup, restore or account call is refused because its session ended, only that session is signed out; a cloud session you signed in with meanwhile stays connected, and so does its screen.
