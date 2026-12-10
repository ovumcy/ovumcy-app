### Security

- **Post-quantum key exchange on Android.** The app bundles Conscrypt 2.10.0 and installs it as the first security provider, so its TLS connections offer the hybrid X25519MLKEM768 key exchange on every supported Android version. Certificate pinning of the managed hosts is unchanged: trust decisions stay with the platform's network security config.

### Dependencies

- `org.conscrypt:conscrypt-android` 2.10.0 (Android only).
