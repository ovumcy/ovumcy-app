### Fixed

- **Self-hosted sync on Android requires https.** Android builds block plain http, so a
  home-network `http://` server address used to save and then fail on every connect. The settings
  form now refuses it with a clear message, and an address typed without a scheme gets https.
  Emulator and loopback development addresses keep working.
