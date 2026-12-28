### Internal

- **One encoding per sealing key.** The sealing code of protocol v2, which the app does not use yet, refuses an X25519 key written in a second form (top bit set, or a value at or above 2^255 − 19). The specification states the check in rule 8 and says in rule 4 that keys are compared as encoded; two shared test vectors cover it.
