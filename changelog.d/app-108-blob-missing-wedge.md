### Fixed

- **Uploads recover when the server lost the backup.** After a managed account was purged and re-subscribed, or a self-hosted server was restored empty, every upload from a device that had synced before was refused for good until it reconnected. The upload now writes once more as a first upload would, still refusing if another device created a backup in the meantime.
