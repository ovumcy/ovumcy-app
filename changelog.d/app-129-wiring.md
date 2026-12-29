### Internal

- **Backup and restore can run under sync protocol v2, behind the build switch.** With the switch on, "Sync now" and "Restore" use the signed list of devices: the first backup asks for the confirmed recovery phrase, a later one never replaces another phone's backup unasked, and a server without protocol v2 gets no data. The switch is off, and a recorded run of protocol v1 holds the requests, their order and what is stored to what they were.
- **A screen closed while Ovumcy Cloud checks the account asks for no sync session.** This concerns entering the current recovery phrase below a refused backup.
