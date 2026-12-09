### Fixed

- **Large partner shares no longer retry an upload the server always refuses.** The app now measures the whole upload body against the cloud's 2 MiB limit, not only the encrypted data, which grows by about a third once encoded. An oversized share stops before it is sent instead of failing on the server once a minute.
