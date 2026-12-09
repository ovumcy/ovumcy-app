### Fixed

- **Two devices can no longer both claim an empty sync account.** When neither had uploaded yet,
  each device's first backup replaced the other's. Against a sync server that supports it, the
  first upload now lands only while the account is still empty, and the second device is asked to
  restore the first device's backup instead of overwriting it.
- **An upload no longer drops its overwrite protection on an unrelated server error.** A server
  that understands the protection is never retried without it.
