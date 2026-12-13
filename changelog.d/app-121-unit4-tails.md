### Fixed

- **A sign-in during an upload is kept.** An upload that finishes while the device signs in to another account no longer writes the old account's sync state over the new one.

### Internal

- The cross-repo check pins that ovumcy-managed never answers account deletion with a billing-route refusal, and imports `Buffer` explicitly.
