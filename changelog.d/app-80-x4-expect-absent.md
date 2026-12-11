### Security

- **A recovery-phrase change on a re-created Ovumcy Cloud account no longer overwrites a
  concurrent one.** After the app re-creates the sync account, its phrase change asks the server
  to store the new package only while none is stored, so a phrase another device set there first
  is kept and this change stops with the "changed on another device" message.
