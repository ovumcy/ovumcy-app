### Security

- **Android release hardening.** The release build no longer ships unused Firebase push-messaging components, the sharing file providers expose only the cache directory where exports are written, vendor launcher-badge permissions are dropped, and the permission set and minimum SDK (Android 7.0) are pinned by tests. Local reminders are unchanged.
