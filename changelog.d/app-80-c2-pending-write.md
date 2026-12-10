### Fixed

- **Backup upload recovers from a lost reply.** When the connection dropped right after a backup was saved, later uploads no longer report that another device changed the backup: the device remembers its own unconfirmed writes and continues from them.
