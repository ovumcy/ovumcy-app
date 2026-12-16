### Internal

- **Reproducible Android release build.** The release APK and AAB can be built from a commit in a pinned Linux image and compared entry by entry; a weekly workflow builds each commit twice and compares. The Gradle distribution the wrapper downloads is now verified by sha256.
