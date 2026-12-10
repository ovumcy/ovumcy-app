### Fixed

- **Dismissing an offer or starting a store purchase can no longer be undone by a billing refresh running at the same time.** Billing cache changes are now applied in one storage step.

### Security

- **Winding the device clock back can no longer reopen an expired offline premium grace.** The app now remembers the latest time it checked the cached plan, even when it refused it as expired.
