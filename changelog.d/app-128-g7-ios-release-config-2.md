### Security

- **iOS release configuration.** The iOS build no longer requests the push entitlement (reminders are local only), declares an App Store privacy manifest (no tracking; the account ID, the random device ID and the device label are the collected data types, all for app functionality), and an iOS build of any profile except development and local now refuses to ship while the universal-link association file is unpublished or still holds a placeholder. The Apple Team ID itself is still pending an Apple developer account.
