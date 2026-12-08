### Security

- **No half-done key replacement on an older sync server.** A self-hosted server without the
  atomic rekey route no longer gets a new recovery-key package ahead of its backup. Replacing a
  different stored key there now stops before any write and asks for a server update, so a refused
  upload can no longer leave the old backup under a key that does not open it.
