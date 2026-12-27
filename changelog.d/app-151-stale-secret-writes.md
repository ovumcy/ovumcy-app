### Fixed

- **A late sign-in no longer brings a replaced sync key back.** When a sign-in or a phrase recovery answered only after new keys had been created, the old key returned unseen, and the next backup opened with the old recovery phrase instead of the one shown last. The late answer is now refused, and the app asks to sign in again if you are still waiting for it.
- **A cloud action from an out-of-date screen no longer ends the sign-in to your own server.** The screen reloads instead.
