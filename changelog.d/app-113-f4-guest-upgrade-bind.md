### Fixed

- **A repeated "Keep your access" now finishes the account switch.** If the reply to a guest upgrade
  was lost and the upgrade was tried again, the device stayed tied to its previous sync account and
  key. It now binds to the upgraded account exactly as a first-time success does, and a key that
  served another account is replaced behind the same confirm and device check.
