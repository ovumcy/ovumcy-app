### Changed

- **The Android APK is now byte-identical across rebuilds.** It no longer carries the build tool's encrypted dependency report, which only Google can read and which changed on every build; the App Bundle uploaded to Play keeps the plain report.
