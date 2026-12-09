### Security

- **Sync responses are size-bounded while they download.** A sync or managed-cloud response larger
  than 64 MiB is now cut off as it streams in, also when the server does not declare its size or
  sends it compressed, and a backup too large to be downloaded again is refused before upload.
