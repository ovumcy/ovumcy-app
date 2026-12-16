# Supply-chain controls

What keeps the inputs of a build fixed and reviewable. Gradle artifacts have their own page:
[gradle-dependency-verification.md](gradle-dependency-verification.md).

## Pin gate

`scripts/check-supply-chain-pins.mjs` runs in the `quality` job (through its test file, which
also checks the repository itself) and fails when:

| Input | Required |
|---|---|
| `uses:` in a workflow or composite action | a full 40-character commit SHA; `docker://` images a `@sha256:` digest; local `./` actions exempt |
| `FROM` in any Dockerfile | a `@sha256:` digest (`scratch` and earlier stage names exempt) |
| Every `package-lock.json` package | `resolved` under `https://registry.npmjs.org/` and a `sha512-` integrity (`npm ci` then refuses any tarball that does not match) |
| `npx <package>` in a `package.json` script | an exact version, unless the package is a declared dependency (then the lockfile pins it) |
| Workflows, Dockerfiles, `scripts/` | no download piped into a shell or interpreter; fetch to a file and check a pinned hash instead, as the Maestro CLI step and the Gradle image do |

Dependabot moves the pins (`.github/dependabot.yml`: npm, GitHub Actions); a bump is a reviewed
diff, never a floating tag.

Run locally: `node --test scripts/check-supply-chain-pins.test.mjs`.
