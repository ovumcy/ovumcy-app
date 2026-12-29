### Internal

- Key stretching (scrypt) for the coming sign-in that never sends the password: a local Android
  module on the bundled Conscrypt and `@noble/hashes` on web, behind one interface, with fixed
  vectors in the unit tests and on Android emulators. Nothing in the app calls it yet.
