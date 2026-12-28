# Architecture

Ovumcy is a privacy-critical, local-first React Native / Expo client for a
menstrual and fertility tracker. Special-category health data lives on the
device. Core tracking, predictions, stats and local CSV/JSON export work with no
account, sync or hosted service; sync is an optional layer on top.

This document is a map of the **internal layering**, the **boot sequence**, the
**storage backend** and the **lifecycle of a user action**. The security
controls it names are the test-backed claims in [`SECURITY.md`](../SECURITY.md)
and the sync design in [`docs/sync-trust-model.md`](sync-trust-model.md); this
file points at them and does not restate them. Test layers are described in
[`TESTING.md`](../TESTING.md), cycle-prediction rules in
[`docs/cycle-prediction.md`](cycle-prediction.md).

## Layers

```mermaid
flowchart TB
    app["app/ - Expo Router routes<br/>transport and navigation only"]
    ui["src/ui - screens, components, providers"]
    services["src/services - product logic, view-data assembly"]
    sync["src/sync - optional sync and managed-cloud clients"]
    storage["src/storage/local - repositories, migrations, adapters"]
    models["src/models - transport-free types and sanitizers"]
    cross["src/security - crypto, secret stores<br/>src/i18n - copy catalogs"]

    app --> ui
    ui --> services
    ui --> sync
    services --> storage
    services <--> sync
    sync --> storage
    storage --> models
    services --> models
    cross -. "used by every layer" .-> services
```

| Layer | Path | Responsibility |
| --- | --- | --- |
| Routes | `app/` | One thin file per route (`export default function XRoute() { return <XScreen /> }`); the root layout `_layout.tsx` also holds the providers and the stack navigator. No domain logic, no persistence. |
| UI | `src/ui` | Screens (`src/ui/screens`), components, the app-wide preferences provider, the confirm-dialog bridge, theme tokens, tab navigation. Holds feature UI state only. |
| Services | `src/services` | Reusable product logic: cycle prediction and day-log policies, view-data builders per screen, export/import, reminders, entitlement and billing reads. Takes a `LocalAppStorage` (and secret stores) as arguments. |
| Sync | `src/sync` | Optional sync and managed-cloud clients, endpoint and password policy, snapshot build/restore. Reads and writes local data only through `LocalAppStorage`. |
| Storage | `src/storage/local` | The only layer that knows the persistence backend. |
| Models | `src/models` | Record types and `sanitize*`/`normalize*` helpers with no I/O. |
| Cross-cutting | `src/security`, `src/i18n` | Payload encryption and secret stores; per-surface copy catalogs and language resolution. |

Dependency rules:

- Routes import screens; they do not import services or storage. The one exception is the root
  layout `app/_layout.tsx`, which also runs the launch tasks
  (`src/services/app-launch-tasks`: the stored-cycle-start repoint, the
  export-artifact sweep and the reminder rebuild) and renders nothing until the
  repoint has finished, failed or run past a ten-second timeout, so no screen
  reads a pre-repoint profile unless the repoint hangs; it
  also applies screen-capture protection
  (`src/security/app-screen-protection`) and wraps the app in the app-lock gate
  (`src/ui/navigation/AppLockGate`).
- Screens call services and pass them `appStorage`. They never import a concrete
  storage adapter; only tests do, to construct fixtures.
- Services depend on the `LocalAppStorage` interface in
  `src/storage/local/storage-contract.ts`, never on SQLite. Nothing above
  `src/storage` branches on the persistence technology.
- Sync is never required by a core local flow. A service that needs a session
  reads sync preferences and secrets and degrades to the local path when they
  are absent. `src/services` and `src/sync` are peers that import each other
  (for example `sync-setup-service` uses services, and
  `managed-partner-share-sync-service` uses `sync-setup-service`), so there is no strict order between them.
- Storage reaches up only for pure helpers: the adapters import the sanitizers
  in `src/services/day-log-policy.ts`, `onboarding-policy.ts` and
  `profile-settings-policy.ts`, and the sync preference types in
  `src/sync/sync-contract.ts`. None of these perform I/O.
- No layering rule is enforced mechanically by a lint rule or script; the
  structure is held by review and by the tests running services against the
  storage interface.

### Platform splits

Where behaviour differs per platform, a module is split by extension and Metro
picks the variant per target. Most splits are `{native,web}.ts` with a `.d.ts`
declaring the shared shape: `platform-local-app-storage`, the
`platform-*-store` secret stores in `src/security`, and `export-delivery`,
`export-artifact-cleanup` and `import-file-picker` in `src/services`. Two
differ: `platform-local-reminder-scheduler` has a plain `.ts` default beside its
`.native.ts` and `.web.ts`, and `export-pdf-runtime` has a plain `.ts` (native)
plus a `.web.ts` override.

## Boot sequence

1. `index.js` first imports the web invite-token scrub
   (`src/security/web-invite-token-scrub-bootstrap.ts`), so the token is removed
   from `window.location` before any router code reads the URL. It then renders
   the expo-router app.
2. `app/_layout.tsx` (`RootLayout`) starts the launch tasks in a mount effect
   (`runAppLaunchTasks`): the export-artifact sweep, then a reminder schedule
   rebuild from stored data. The sweep, `cleanupStaleExportArtifacts()`,
   removes leftovers from the platform cache. On native it deletes files whose
   names start with `ovumcy-export-` or `ovumcy-private-export-` plus the
   document-picker cache directory, and it swallows failures. A process kill
   mid-share bypasses the delivery code's `try/finally`, which is why the sweep
   runs on boot. The web variant is a no-op counterpart for the preview build.
3. `AppPreferencesProvider` reads the profile record through `appStorage` and
   resolves the interface language and theme overrides and the screen-capture
   protection and app-lock flags. `RootNavigator` applies `useAppScreenProtection`,
   mounts the app-lock gate (with app lock on, nothing below it mounts before the
   first unlock), the confirm-dialog provider and declares the `Stack`.
4. `app/index.tsx` renders `AppEntryScreen`, which calls
   `resolveInitialEntryHref` in `src/services/app-bootstrap-service.ts`. That
   reads the bootstrap state and returns `/(tabs)/dashboard` when onboarding is
   complete, `/backup-sync` when it is not but a sync session is stored (a partner
   who only reads a shared view), and `/onboarding` otherwise; the screen does a
   `router.replace`.
5. `app/(tabs)/_layout.tsx` renders `ProtectedTabsLayout`, which resolves
   the same entry and, once onboarding is complete, refreshes managed
   partner-share projections on mount and whenever the app returns to the
   foreground (best-effort; failures are swallowed).

`appStorage` is created once in `app-bootstrap-service.ts` through
`createPlatformLocalAppStorage()`. The first storage call hydrates the database
(see below); there is no separate start-up migration step.

## Request flow: saving a day log

The day-log editor on the dashboard and calendar autosaves. The path of one
edit:

1. **UI.** `DayLogEditorCard` reports changes to `CalendarScreen` or
   `DashboardScreen`. Both keep them in `createDayLogDraft`
   (`src/ui/screens/day-log/day-log-draft.ts`) as edits per date: the fields
   that were changed, never a whole record. The edits are shown on top of
   whatever the screen loads until a load that started after their save, so a
   reload never replaces newer text. `useDayLogAutosave`
   (`src/ui/screens/day-log/use-day-log-autosave.ts`) saves them after 700 ms
   (`DAY_LOG_AUTOSAVE_DEBOUNCE_MS`), one save at a time, and at once when the
   app leaves the foreground, the screen loses focus, another day is opened or a
   cycle start is marked. A failed save keeps the edits: the calendar stays on
   the day, a start is not marked, and the retry action saves them on their own
   date. Deleting a day drops its edits only once the day is deleted.
2. **Service.** The screen passes `saveDayLogEdit(storage, edit, now)`
   (`src/services/day-log-editor-service.ts`) as `onPersist`. In one
   `storage.updateDayLogs` step it reads the stored row, puts the edit on it,
   and judges period auto-fill and the stored cycle start on the merged row, so
   a screen holding an older copy changes only the fields edited on it. An edit
   made before the local data was cleared is refused
   (`storage.readLocalDataEpoch`). A storage error is returned as
   `{ ok: false }`; the UI shows the failed state rather than throwing.
   Settings follow the same rule: each section writes only its changed fields
   with `storage.updateProfileRecord`, and `saveCycleSettings` plans a moved
   period start (`src/services/period-start-move-service.ts`) and commits the
   day-log writes, deletes and the profile in one `updateDayLogs`.
3. **Storage.** In the SQLite adapter, `writeDayLogRecord` is queued on a
   serialized operation queue and awaits the reset barrier. `upsertDayLogRecord`
   sanitizes the record again, derives an opaque row key (a SHA-256 over
   namespace, the local-data key and the date, so the `day` column does not hold
   the calendar date), and upserts the row. The plaintext shadow columns receive
   the empty-record defaults; the real values exist only inside
   `encrypted_payload`, produced by `encryptLocalDataRecord` with the table name
   and row key bound as associated data.
4. **Back in the UI.** `onSaved` refreshes the screen's view data (prediction
   and calendar inputs are recomputed from storage), re-syncs the local reminder
   schedule, and calls `syncManagedPartnerSharedProjections`, which returns
   without side effects unless a managed session with partner access exists.

Reads follow the same path in reverse: screen, `*-view-service` or
`*-screen-service`, repository read, decrypt, `sanitize*`.

## Storage

### Interface and adapters

`LocalAppStorage` (`storage-contract.ts`) is a single repository interface:
bootstrap state, profile, sync preferences, onboarding, day logs, symptoms,
managed billing cache, pregnancy, kick and contraction sessions, postpartum
records, screening responses, and `clearAllLocalData`. It has three
implementations of the same interface:

| Adapter | Used when |
| --- | --- |
| `sqlite-app-storage.ts` (expo-sqlite, `ovumcy-local.db`) | Native builds, via `platform-local-app-storage.native.ts`, a process-wide singleton on `globalThis` so a re-evaluated bundle does not open a second connection. |
| `volatile-web-app-storage.ts` (in-memory) | Web preview, via `platform-local-app-storage.web.ts`. State lives in a closure and is lost on reload. The web key store is also in-memory. Preview is not durable or strongly protected storage. |
| `async-storage-app-storage.ts` | Not a runtime backend. Only its read/clear helpers are used as the *legacy source* for a one-time import into SQLite (below). |

### Encrypted payloads

Each row of the SQLite tables carries an `encrypted_payload` column holding a
JSON envelope (algorithm tag `xchacha20poly1305`, nonce, ciphertext) over the
JSON-serialized record. The key is a random 32-byte device-local key held in
platform secure storage (`expo-secure-store`, after-first-unlock, this device
only; in memory on web). The associated data binds the table name and row key
(`ovumcy-local-v1|<table>|<row key>`), so ciphertext cannot be moved between
rows or tables. The remaining plaintext columns are the minimum needed to
select rows (for example a `status` or a `day`), or defaults. See
[`SECURITY.md`](../SECURITY.md) for the threat model, accepted residual risks
and the test matrix; the primitives are in `src/security/payload-crypto.ts` and
`local-data-crypto.ts`.

### Schema and migrations

`sqlite-schema-migrations.ts` owns the DDL and `ensureLocalAppSchema`. There is
no migration runner keyed on `PRAGMA user_version`. Every hydrate runs the whole
sequence:

- `CREATE TABLE IF NOT EXISTS` for the base tables;
- reconcile steps per table that add missing columns with `ALTER TABLE ... ADD
  COLUMN`, treating a "duplicate column name" error as already applied;
- idempotent `CREATE TABLE IF NOT EXISTS` steps for tables added later
  (managed billing cache v13, pregnancy tables v14, postpartum v15, screening
  v16, the unreadable-entries notice singleton v17, the reminder marks v18, the
  device registry of the next sync protocol v19);
- a final `PRAGMA user_version = DATABASE_VERSION` (currently 19), which records
  the version but does not select which steps run. It is written only when the
  stored value differs, and a refused write is retried at the next launch.

A launch that has nothing to repair changes no byte of the database, so the
diary still opens when the phone's storage is full. The reminder marks and the
device registry are optional: when their table cannot be created, a temporary one
stands in until the next launch. Registry rows are not opened at launch, because
a server decides how long the list is; a read of them ends before the first row
that does not open. A restore leaves them, every wipe deletes them.

Schema changes are additive: a new column or table is added as another
idempotent step and its version constant is bumped. Three steps do touch
existing data: the legacy `onboarding_profile` table is folded into
`profile_settings` once and then dropped, `bootstrap_state.profile_version` is
raised on hydrate when it is lower, and rows without an encrypted payload are deleted rather
than adopted (see Hydration).

No release predates schema version 16. The older reconcile steps, and the v1
`onboarding_profile` fold (whose payload-less row the hydrate sweep then
deletes), only ever ran on development databases: they stay idempotent but are
not a supported upgrade path, and the unit tests run every step against a fake
database, not real SQLite.

### Hydration

`createSQLiteAppStorage` lazily hydrates the database on first use, in this
order: open the database and wrap it in a serialized queue; `ensureLocalAppSchema`;
resolve the local-data key (below); import legacy AsyncStorage data if SQLite
has no bootstrap or profile row; delete every row whose encrypted payload is
empty, and every row whose payload does not open, without reading their
plaintext columns (`dropUnauthenticatedLocalDataRows` — plaintext columns were
only ever written by pre-release builds, and a writer with database-file access
could otherwise clear a payload and inject a record); seed the singleton rows.
The deletions count per table and, in the same transaction, set the encrypted
`unreadable_entries_notice` mark naming what kind of user entries went (other
entries, a pregnancy record, a postpartum record); the dashboard shows that
notice once and then clears the mark. An ACTIVE pregnancy or postpartum record
that no longer opens is deleted like any other row, so prediction suppression
lifts only together with that notice. A pregnancy-family row that opens but
fails sanitize is kept (never surfaced). One retry is made
when the native open fails with an invalid-handle error. All operations run
through a queue, and `clearAllLocalData` raises a reset barrier so that no read
or write interleaves with the wipe. Clear data wipes the tables, then drops the
local-data key and clears the legacy source, attempting each step even when an
earlier one failed and reporting the first failure: with the key gone, rows the
wipe could not reach (a database that no longer opens included) read as
encrypted data without a key, which the next hydrate resets. A day-log or
symptom row that stops authenticating after hydrate is skipped by every read,
so one damaged row never fails a whole list; a day-log, pregnancy or postpartum
row found that way is also deleted, with the notice mark, by that read, so the
lifted pause or suppression is named in the same session.

The legacy import carries only the bootstrap state and the profile, then clears
every legacy key, day logs and symptoms included. Nothing is lost by that: native
builds have stored day logs in SQLite since the AsyncStorage adapter gained them,
and the only build that ever kept day logs in AsyncStorage was the web build,
which never runs this import (web now uses the volatile in-memory store). No
release predates SQLite.

### Key mismatch reset

`resolveLocalDataKey` (`sqlite-local-data-key.ts`) reads the key from secure
storage and canary-decrypts the first payload in `bootstrap_state`,
then `profile_settings`, and every other encrypted table (day logs, symptoms,
sync preferences, the managed billing cache, and the pregnancy, kick,
contraction, postpartum and screening tables); when a table's first row does
not authenticate, up to four more rows after it and four from its end are read
before any verdict. Any one row that authenticates proves the key, and a row
that fails among rows that authenticate never wipes. If no probed row
authenticates and one fails authentication (for example the database was
restored without the key, or the key was regenerated), or the stored key is not
a 32-byte hex key, it wipes every local table with `wipeLocalAppTables` in one
transaction, then generates and stores a new key, and continues. An unparseable
canary envelope is skipped and a SQLite read error propagates; neither wipes.
If there is no stored key but encrypted rows exist, it wipes them before
creating a key. The wipe covers every local table. The
result is a fresh, usable install rather than a crash or partially readable
data. A user-initiated "delete all local data" uses the same wipe, then clears
the legacy store and the key and reseeds.

## Entitlements

Two independent entitlement sources exist, and neither grants or revokes the
other. The rules
are in [`SECURITY.md`](../SECURITY.md) and
[`docs/sync-trust-model.md`](sync-trust-model.md); only the shape is given here.

- **Managed billing.** Premium surfaces (advanced fertility, advanced insights,
  doctor PDF, extended reports, partner access) read the managed
  billing snapshot through `src/services/managed-premium-features-service.ts`.
  The snapshot requires a managed sync mode and a present managed session. When
  the live fetch fails at the transport level (no response, a request past the
  30-second timeout, or a 502/503/504 gateway answer — a 500 server fault is
  an answer, not a transport failure), a
  persisted last-known-good copy is served to display surfaces — never to
  server-checked paths, and never after an explicit refusal — for a bounded
  window (`MANAGED_BILLING_CACHE_TTL_MS`, 72 hours), stored encrypted in
  `managed_billing_cache`. The snapshot also carries a `reminders` flag, which
  nothing gates on. A verified signed entitlement token, read through
  `EntitlementTokenGate`, overrides the snapshot for the two purely local
  features (doctor PDF, advanced insights); the gate is built on the production
  path but is inert until the managed cloud issues tokens, so today the snapshot
  values stand. Baseline
  tracking, local analytics, CSV/JSON export and local reminders are never gated.
  Nothing in the app buys a plan today; the store subscription and its
  purchase-token handoff to the managed cloud are modeled, not implemented, in
  `docs/sync-trust-model.md` (*Purchase flows*).
- **Pregnancy module.** Ownership is a one-time on-device unlock resolved by
  `loadPregnancyModuleOwned` in `src/services/pregnancy-entitlement-service.ts`.
  It fails closed: a source error or any non-`true` answer reads as not owned.
  The source is the store's record of a one-time `pregnancy_module` purchase,
  read on the device by `src/services/pregnancy-store-entitlement-source.ts`
  with no server, no billing snapshot and no stored copy in the chain; a build
  flag can add ownership in development builds only. It gates only starting
  new tracking: the dashboard's pregnancy entry card (read only while
  predictions are paused and no pregnancy or postpartum record is active), the
  pregnancy start screen, and the postpartum start — the after-birth offer, the
  delayed offer and the start from a birth date alone. An active pregnancy or
  postpartum record renders fully from local data whatever ownership later
  says, and reads and exports of data already logged never consult it.
  `src/billing` holds the store boundary: `store-contract.ts` is the
  transport-free contract (no consume operation, no purchase token), and
  `store-client.native.ts` is the only file that imports the store library
  (`expo-iap`, pinned exactly) — Google Play today, every other platform
  answers "store unavailable". `src/services/pregnancy-purchase-service.ts`
  buys, restores and acknowledges, and
  `src/services/pregnancy-begun-purchase-service.ts` keeps the "purchase begun"
  mark that lets a launch task follow an unfinished one; the unlock screen is `/pregnancy-unlock`,
  the only route a locked pregnancy surface opens. The model is the
  *Purchase flows* section of `docs/sync-trust-model.md`.

## Optional sync

`src/sync` is a pluggable layer. It holds the sync contract and preference
types (`sync-contract.ts`), the HTTP clients for a self-hosted community server
and the managed cloud, endpoint and password policy, certificate pinning,
account session, recovery and TOTP services, and snapshot build/restore. It
reaches local data only through `LocalAppStorage` and keeps secrets in the
platform secret stores in `src/security`, never in the SQLite database. Sync
preferences themselves are an ordinary encrypted record in `sync_preferences`
(default mode `managed`, setup status `not_configured`). The sync and managed
cloud base URLs default to the project hosts and can be overridden at build time
with `EXPO_PUBLIC_OVUMCY_SYNC_BASE_URL` and `EXPO_PUBLIC_OVUMCY_MANAGED_BASE_URL`.
Setup, sign-in and backup flows are reached from the backup-sync routes
(`app/backup-sync.tsx`, `app/sync-account-security.tsx`) and the services behind
them. The trust model, key handling and envelope rules are in
[`docs/sync-trust-model.md`](sync-trust-model.md).

## i18n runtime

There is no external i18n library or runtime catalog loader. Each surface has a
typed copy module in `src/i18n` (for example `day-log-copy.ts`,
`dashboard-copy.ts`) exporting a `get<Surface>Copy(language)` function that
returns the strings for one of the eight supported languages: English, Russian,
Spanish, German, French, Italian, Danish and Malay. `runtime.ts` resolves a language: a locale
tag is reduced to its primary subtag and normalized, with English as the
fallback, and `resolveDeviceLanguage` reads the device locale through `Intl`.
`resolveEffectiveLanguage` picks the active language: the profile's language
override when set, the device language otherwise (English when the device
language is unsupported). `AppPreferencesProvider` supplies it to screens and
the doctor PDF uses it for its labels. Russian
plural forms come from `ru-plural.ts`. Services that produce user-visible text
take a language or locale argument instead of reading global state.

## Testing seams

Detail on suites and commands is in [`TESTING.md`](../TESTING.md). The seams the
architecture provides:

- **Storage interface.** Services and screens accept a `LocalAppStorage`
  argument (screens default to `appStorage`). Tests pass an in-memory adapter or
  the mock in `src/test/create-local-app-storage-mock.ts`; the SQLite adapter
  takes an injectable `openDatabase`, `localDataKeyStore` and
  `legacyStorageSource`.
- **Secret stores.** Sync, device-key, partner-share, entitlement-token and
  local-data key stores are interfaces with injectable fakes (`src/test`, in-memory key store).
- **Clock and platform flags.** Services take `now` or `isDevelopment`-style
  options with real defaults.
- **Providers.** Screen tests wrap components in
  `src/test/AppPreferencesTestProvider.tsx`.
- **Platform splits.** Native and web variants have their own test files
  (`*.native.test.ts`, `*.web.test.ts`).
- **End-to-end.** The Playwright web smoke test in `e2e/` drives the web export
  against the in-memory adapter; Maestro flows are described in
  [`docs/e2e-maestro.md`](e2e-maestro.md).
