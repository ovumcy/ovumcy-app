### Security

- **A local reset during sign-in leaves no sync keys behind.** When "Clear local data" runs while a
  sign-in, two-factor sign-in, phrase recovery, guest accept or guest upgrade is saving its sync
  keys, the keys it just saved are deleted again instead of surviving the reset.
