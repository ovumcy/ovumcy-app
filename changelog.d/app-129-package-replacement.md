### Internal

- **Replacing the recovery package under the next sync protocol.** The specification now says how a
  device replaces the recovery package without changing the list of devices: it signs the new
  package together with the one it replaces. The app has the signature and its check, with shared
  test vectors. Nothing uses them yet, so nothing changes for users.
