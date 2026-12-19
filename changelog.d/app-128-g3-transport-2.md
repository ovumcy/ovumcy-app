### Security

- **Pinned hosts after the pin-set expiry (SF-0001).** A build past its TLS pin-set expiry date now refuses the official managed hosts with an "update the app" message instead of silently falling back to CA-chain trust; self-hosted sync and local tracking are unaffected.
- **iOS cleartext and endpoint policy (SF-0012).** iOS no longer allows plain `http` to a local-network host (the Expo template's local-networking allowance is turned off, and the endpoint policy refuses it like on Android); only `localhost` and `127.0.0.1` stay available in a development-client or `local` build. Use `https` for a self-hosted server.

### Internal

- **Stale comment (SF-0011).** The endpoint-policy and pin comments now describe the platforms accurately.
