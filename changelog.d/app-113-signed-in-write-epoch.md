### Security

- **A local reset during sign-in leaves nothing behind.** Signing in, finishing a two-factor
  sign-in, recovering with the phrase or upgrading a guest account no longer writes a connected
  sync setup into storage that a "Clear local data" just reset.
- **A guest upgrade checks which account the stored sync key belongs to.** The confirmation before
  replacing a key bound to another account now reads the saved setup, not a possibly outdated copy.
