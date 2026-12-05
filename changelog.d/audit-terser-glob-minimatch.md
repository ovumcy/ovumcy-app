### Security

- **Patched terser, minimatch and glob.** Floors raised to terser 5.51.3, minimatch 11.0.10 and glob 14.0.6; test-exclude moved to 7 so the glob 7 branch leaves the tree. All reach only build and test tooling, not the shipped app.
- **Maestro lint dependency pinned by hash.** The flow-validation job installs PyYAML with `--require-hashes`.
