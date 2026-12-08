### Security

- **Android no longer declares photo, storage or overlay permissions.** The release manifest drops
  `READ_MEDIA_IMAGES`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW` and
  FCM `c2dm RECEIVE`, which library manifests added but no feature uses. `DETECT_SCREEN_CAPTURE`
  stays: the screenshot-blocking module needs it to start on Android 14 and later.
