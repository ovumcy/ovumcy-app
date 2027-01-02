### Changed

- **A new recovery code signs out every device on a self-hosted server too.** A current sync server ends all sessions when the code is replaced, as Ovumcy Cloud does. The text beside the button now says so beforehand, for both. The app shows the new code first and asks for a new sign-in once the code is saved; the data on the device stays. An older server keeps its sessions, and the app then stays signed in.
