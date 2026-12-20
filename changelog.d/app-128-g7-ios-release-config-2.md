### Security

- **iOS release configuration.** The iOS build no longer requests the push entitlement (reminders are local only), declares an App Store privacy manifest (no tracking, no collected data), and a production iOS build now refuses to ship while the universal-link association file is unpublished or still holds a placeholder.
