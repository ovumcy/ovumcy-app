### Changed

- **A self-hosted server no longer gets your password.** Creating an account, signing in and every
  action that asks for the password send a proof that you know it, and the password stays on the
  phone. Your server has to be updated for this; the app says so when it is too old, and a phone that
  is already signed in keeps backing up.
- **An account from before needs one password reset with its recovery code.** The password may stay the
  same. The app asks for it, and your diary stays on the phone.

### Fixed

- Closing the screen while an account is being deleted or a device removed no longer leaves the result
  unsaid: nothing is sent if the request had not gone out yet, and otherwise the app tells you how it
  ended.
