### Internal

- **Backup envelope of protocol v2.** A writer and a reader for the v5 format: a signed header with a counter and a link to the backup before it, encryption bound to that header, and padding that hides the exact size. The reader tells damage, a rollback, an unknown author and a diverged history apart. The app does not use it yet; backups are written and restored as before. Shared test vectors cover good and refused envelopes.
