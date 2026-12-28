### Internal

- **A place for the device's own keys.** The signing and sealing keys of the next sync protocol get a secure-storage entry of their own, which every path that wipes or resets the sync secrets deletes. The app does not create these keys yet. An entry that cannot be read, is damaged or comes from another version is reported as such and never taken for "no keys".

### Removed

- The unused random `deviceSecretHex` in the stored sync secrets. Nothing ever read it; existing records stay readable and lose it at their next write.
