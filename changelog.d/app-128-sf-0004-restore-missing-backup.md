### Fixed

- **A restore that finds no backup no longer lets the next upload skip the overwrite check.** The stored rollback floor is dropped together with the unfinished-restore mark, so the next upload probes the server and asks before replacing any backup it finds; an account with no backup still uploads its first one without a prompt.
