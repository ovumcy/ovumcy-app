### Fixed

- **Importing a very large file on Android no longer copies it first.** The backup picker used to
  copy the whole chosen file into the app's cache before the 10 MiB import limit could refuse it.
  Android now reads the chosen file in place and stops one byte past the limit, so an oversized
  file is refused quickly and nothing is left behind.
