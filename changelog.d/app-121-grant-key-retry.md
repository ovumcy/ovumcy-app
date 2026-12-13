### Fixed

- **Accepting a partner invite can be retried when saving its key fails.** The invite is used up on the server at the first accept, so the retry now saves the key locally instead of asking the server again, which would refuse it.
- **A guest invite's retry key is forgotten at every sign-out, on disconnect, on Clear local data and when its ten-minute window ends.**
