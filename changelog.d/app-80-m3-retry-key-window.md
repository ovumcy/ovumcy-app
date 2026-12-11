### Fixed

- **A session renewal retried long after a lost answer starts afresh.** The app only repeats a renewal request as "the same request" within the two minutes Ovumcy Cloud remembers it; after that it sends a new one.
