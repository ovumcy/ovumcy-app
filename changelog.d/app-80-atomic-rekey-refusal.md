### Security

- **No half-done key replacement on an older sync server.** A self-hosted server without the
  atomic rekey route no longer has a different stored recovery-key package replaced ahead of its
  backup. That replacement now stops before any write and asks for a server update or a sign-in
  with the account's current recovery phrase, so a refused upload can no longer leave the old
  backup under a key that does not open it.
