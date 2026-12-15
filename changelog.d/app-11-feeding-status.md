### Added

- **Feeding status after a birth.** Pregnancy-mode postpartum tracking can note how the baby is fed
  now (breast milk only or almost only, mixed, none). The breastfeeding card on the dashboard then
  says whether the three conditions it describes still hold or no longer hold, and that fertility
  can return before the first period. It stays education only, is never shown to a partner, and is
  part of the JSON backup and of sync.

### Changed

- **Backup formats move to version 4.** The JSON backup is written as `formatVersion` 4 and the sync
  snapshot as schema version 4. Older app versions refuse these backups with "update the app"
  instead of restoring them partly.
