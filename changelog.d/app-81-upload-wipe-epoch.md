### Security

- **Clearing local data during a backup no longer replaces the backup.** A sync upload that was
  still preparing when "Clear local data" or account deletion ran could seal the freshly reset
  database and overwrite the remote backup kept for a restore. The upload now stops before any
  network write once a wipe has started.
