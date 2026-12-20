### Security

- **iOS release configuration.** The iOS build no longer requests the push entitlement (reminders are local only), declares an App Store privacy manifest (no tracking; the managed account ID is the one collected data type), and an iOS build of any profile except development and local now refuses to ship while the universal-link association file is unpublished or still holds a placeholder. The Apple Team ID itself is still pending an Apple developer account.
