### Fixed

- **Accepting a partner invite as a guest no longer burns the invite when saving the session fails.** The retry key is kept until the guest session is stored, so tapping accept again recovers the same guest account instead of being refused.
- **Sync no longer asks you to restore your own earlier backup over newer edits.** An upload that cannot record which backup it is writing now stops before writing anything, and a first upload whose earlier reply was lost no longer asks to overwrite the device's own backup.
