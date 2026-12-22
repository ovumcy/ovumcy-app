### Dependencies

- **Expo SDK 58 patch releases.** `expo` 58.1.5, `expo-linking` 58.0.18, `expo-router` 58.1.2,
  `expo-sharing` 58.0.25, `expo-splash-screen` 58.0.16, `expo-sqlite` 58.0.20 and `jest-expo`
  58.0.18, the versions the SDK now expects.

### Security

- **Raised `css-select` to 7 under `react-native-svg`.** An `overrides` floor clears the `domutils`
  CPU-exhaustion and stack-overflow advisories (GHSA-42h4-gpjh-8xhf and four related), fixed only in
  `domutils` 4.1. The app bundle contains neither package. Remove the override once `react-native-svg`
  itself takes a fixed `css-select`.
