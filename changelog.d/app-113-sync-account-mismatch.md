### Security

- **Sync never runs under another account's session.** A device whose sync key belongs to one
  account no longer syncs while its session is on a different one (possible after an account
  upgrade whose reply was lost). Sync ends the session instead; signing back in replaces the key
  after the usual confirmation.
