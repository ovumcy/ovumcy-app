### Security

- **Build hardening.** The base-URL guard now also runs on a local Android release Gradle build (SF-0019), where it also reads the `.env*` files the release bundler loads, so a local `.env.local` override fails the build, a CI job scans the Gradle dependency set for advisories (SF-0035), the EAS CLI is pinned to one version (SF-0032), the synthetic refresh retry keys are allowlisted in the secret scanner (SF-0033), and the Gradle build container runs unprivileged (SF-0037). No change to app behavior.
