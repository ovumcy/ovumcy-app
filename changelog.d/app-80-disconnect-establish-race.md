### Fixed

- Disconnect now signs out the session it read even when a new sign-in landed during the read, and leaves a session established while it runs signed in: no logout resend, no local, partner-share, consent or invite clear for that new session.
