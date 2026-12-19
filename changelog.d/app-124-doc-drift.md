### Fixed

- **Security docs match the sync key design.** SECURITY.md and the privacy notice no longer mention sync subkeys (the master key is the payload key), the privacy endpoint table lists the rekey and recovery-phrase change calls, the trust model states that a phrase change keeps the master key, and SECURITY.md no longer contradicts itself on when signed entitlement tokens take effect.
