### Internal

- **The live managed contract job reaches the admin API on its own listener.** The pinned managed cloud serves `/admin/*` only on its loopback `ADMIN_BIND_ADDR`; the job sets it and the live suite sends admin calls to `OVUMCY_MANAGED_LIVE_ADMIN_BASE_URL`, falling back to the base URL for older pins.
