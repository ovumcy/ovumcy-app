### Security

- **A self-hosted session is sent only to the server that issued it.** After a move to another self-hosted server, a screen still showing the previous one could send it the new server's session token. The token is now stored together with its server's address and goes nowhere else. Existing sessions take over the saved address at the first start after the update, so nobody has to sign in again.
