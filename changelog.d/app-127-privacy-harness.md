### Internal

- **A privacy verification harness runs the sync client against a live community server as a hostile operator.** It scans all traffic, app logs and the server's database and log for per-run canary health values and key material in any common encoding, and checks that the app refuses altered, relabelled, foreign and replayed blobs, a substituted recovery package and a cross-origin redirect (`npm run test:verify:privacy`, `docs/security/verification-harness.md`).
