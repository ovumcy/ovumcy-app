### Fixed

- **An interrupted sync restore can no longer leave the app looking like a fresh device.** If the
  app was closed or killed right after a restore cleared the local data, the "restore unfinished"
  mark could be missing, so the empty device could upload and replace your backup. The mark and the
  last-synced position now commit together with the wipe, so an interrupted restore always stays
  marked and blocks uploads until you run the restore again.
