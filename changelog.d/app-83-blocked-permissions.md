### Security

- **Android no longer declares photo, storage or overlay permissions.** The release manifest drops
  `READ_MEDIA_IMAGES`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `DETECT_SCREEN_CAPTURE`,
  `SYSTEM_ALERT_WINDOW` and FCM `c2dm RECEIVE`, which library manifests added but no feature uses.
  Screenshot blocking (`FLAG_SECURE`), local reminders, import and export are unchanged.
