### Fixed

- **A restore that fails leaves your data as it was.** Restoring from Backup & sync used to clear this device before writing the backup, so an error halfway could leave the diary empty until a new restore succeeded. The old data is now replaced in a single step, only once everything is ready.
- **A damaged entry in a backup no longer stops the restore.** A symptom that cannot be read is left out, a setting that cannot be read returns to its default, and everything else is restored.
- **A failed restore says so.** The message used to ask you to prepare encrypted sync first.
