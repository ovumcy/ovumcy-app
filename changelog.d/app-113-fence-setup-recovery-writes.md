### Security

- **A local reset during key setup leaves no sync keys behind.** When "Clear local data" runs while
  new sync keys are being created, the device is being renamed or a password reset is signing the
  device out, the reset is no longer undone by the keys, session or settings those steps were
  saving.
