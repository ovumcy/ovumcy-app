### Internal

- **Local data key is resolved once per launch.** SF-0007: the key resolved while opening local
  storage is reused instead of being read and checked a second time; any reset it triggers uses
  the same rollback handling. SF-0009: clearing the cached entitlement token now attempts every
  stored chunk even when one delete fails.
