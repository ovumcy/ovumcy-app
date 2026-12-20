### Security

- **Android release hardening.** The release build no longer ships unused Firebase push-messaging components, the sharing file providers expose only an `exports/` cache subdirectory (where every export is now written and which the boot sweep removes) instead of the whole cache, vendor launcher-badge permissions are dropped, and the permission set and minimum SDK (Android 7.0) are pinned: the release build now checks the merged manifest, dependencies included, against the permission allowlist. Local reminders are unchanged.
