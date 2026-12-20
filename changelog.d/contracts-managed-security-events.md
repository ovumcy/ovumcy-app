### Internal

- **Cross-repo contracts follow managed security-event helpers.** The DELETE /account error-key contract now reads `internal/api/security_events.go`. The peer pins move to the current main tips. The sync live test enrolls TOTP on the previous step because the server no longer accepts a future step.
