### Fixed

- **A first upload no longer asks to overwrite a backup this device itself wrote.** When the reply to an earlier upload was lost, the next upload recognises its own backup and replaces it without the overwrite prompt. Signing in to another account, setting up new keys or accepting a partner invite as a guest still resets that recognition, so the prompt stays for any backup this device's current data did not produce.
- **Failed uploads no longer crowd out the record of a lost upload.** An upload that stops at the recovery-key step, before sending its backup, forgets it, and an upload started from out-of-date sync settings stops before writing anything.
