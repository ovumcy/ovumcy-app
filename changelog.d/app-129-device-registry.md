### Internal

- **Signed device registry of protocol v2.** The app can now build and check the signed list of an account's devices, seal and open the epoch key for each of them, and keep the list and the entry it trusts through a stop at any point. It tells a server that lost entries from one that shows another list, and neither from a wrong phrase. The local database gains a table for the list (schema version 19); a restore keeps it, and "Clear local data" and account deletion delete it. No screen or service uses any of this yet. Shared test vectors cover a refused case for every rule.
