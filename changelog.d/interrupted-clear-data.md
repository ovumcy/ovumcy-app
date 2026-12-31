### Fixed

- **"Clear local data" finishes even if the app is closed half way.** If the system ended the app while
  it was deleting, the diary could be gone while keys and sign-in data stayed on the device. The next
  start now deletes what is left before it opens anything. The same goes for the data on the device
  when an account is deleted.
