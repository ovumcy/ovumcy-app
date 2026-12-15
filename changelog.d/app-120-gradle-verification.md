### Security

- **Android builds verify their dependencies.** Every Maven artifact the Android build downloads
  must match a committed sha256 checksum, or the build fails; a reproducible Linux script
  regenerates the checksum file when native dependencies change.
