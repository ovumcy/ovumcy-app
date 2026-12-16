### Internal

- **Supply-chain pin gate.** CI fails when a GitHub Action is not pinned by commit SHA, a container base image is not pinned by digest, a lockfile package lacks a sha512 integrity from the npm registry, an `npx` of an undeclared package has no exact version, or a download is piped into an interpreter.
