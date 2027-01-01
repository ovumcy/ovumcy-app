# Ovumcy Web Parity Checklist

## Purpose

`ovumcy-web` is the canonical UX and visual contract for core owner flows in
`ovumcy-app` unless a native platform constraint makes strict parity
impossible.

This checklist captures the exact web contract to compare the app against
before and after UI changes.

## Canonical Sources

All paths are relative to the `ovumcy-web` repository root (the sibling repo
that owns the canonical web UX).

- Shared visual tokens and component geometry:
  - `ovumcy-web/web/src/css/input.css`
- Core web templates:
  - `ovumcy-web/internal/templates/onboarding.html`
  - `ovumcy-web/internal/templates/dashboard.html`
  - `ovumcy-web/internal/templates/calendar.html`
  - `ovumcy-web/internal/templates/stats.html`
  - `ovumcy-web/internal/templates/settings.html`

## Shared Visual Contract

### Tokens

Light / dark, mirrored in `src/ui/theme/tokens.ts` (contrast pinned by `tokens.test.ts`):

- Background: `#faf7f4` / `#18151d`
- Card background: `#fffefd` / `#24202c`
- Soft surface: `#f6f1ee` / `#2c2735`
- Text primary: `#332339` / `#f9f2fa`
- Text muted: `#6f6271` / `#bcb1c5`
- Accent (action fill, accent text): `#783eb0` / `#d4adff`; ink on the fill
  `#ffffff` / `#2a1838` (the dark primary button is a light fill with dark text)
- Selection fill (active tab, chosen chip): `#f4ecf9` / `#3a2e49`
- Field border (3:1): `#8b7e8d` / `#857a90`
- Hairline: `#eae3e5` / `#3c3444`
- Radii: card `24`, control `14`, pill
- No decorative page texture (glows, stripes); the forecast hatching on the
  calendar is meaningful and stays.

### Cards and Panels

- `.card`
  - border radius: `var(--radius-card)` (1.5rem)
  - border: `1px solid var(--border-hairline)`
  - flat card fill, soft shadow, no hover lift
- `.journal-hero`
  - border radius: `1.2rem`
- `.journal-panel`
  - border radius: `0.95rem`
  - padding: `0.9rem 1rem`

### Typography

- `.journal-title`
  - desktop: `clamp(1.7rem, 2.7vw, 2.25rem)`
  - mobile: `1.55rem`
- `.journal-subtitle`
  - desktop: `1.26rem`
  - mobile: `1.08rem`
- `.journal-kicker`
  - uppercase, compact, accent ink

### Buttons

- `.btn-primary`
  - min-height: `2.75rem`
  - horizontal padding: `0.58rem 1.12rem`
  - full rounded pill
  - solid accent fill (a flat colour, so its text contrast is verifiable)
- `.btn-secondary`
  - same height and pill geometry
  - card background with a visible border
- Destructive: soft red fill, red border and ink (app `danger`); the quieter
  destructive action keeps the card fill (app `danger_secondary`)
- Fields (`.input-field`): control radius, 1.5px `--border-field` edge, accent
  border while focused
- Buttons should feel compact and dense, not oversized.

### Sliders

- `.range-field`
  - track height: `0.56rem`
  - thumb size: `1.22rem`
  - accent track and thumb

### Binary Toggles

- `.period-toggle`
  - inline-flex pill
  - padding: `0.5rem 0.78rem`
  - rounded full card
  - active state uses soft warm highlight
- Toggle switch itself:
  - width: `2.6rem`
  - height: `1.38rem`
  - thumb size: `1.05rem`
- On mobile:
  - width becomes full
  - min-height: `3rem`
  - padding becomes `0.46rem 0.72rem`

### Mobile Tabbar

- `.mobile-tabbar-link`
  - font-size: `0.67rem`
  - padding: `0.42rem 0.28rem`
  - compact, not oversized
- Active tab:
  - selection fill with accent icon and label; solid bar, hairline top border

## Screen Contract

### Onboarding

#### Step 1

- Container:
  - `section.mx-auto.max-w-4xl`
  - one hero card only
- Hero card:
  - `p-6` mobile
  - `p-8` desktop
- Progress block order:
  - kicker
  - bordered panel
  - thin progress track
- Panel order:
  - title
  - subtitle
  - day-1 tip
  - privacy copy
  - field label
  - localized date field
  - day grid
  - primary CTA
  - skip action (the date is optional; no start → Today and calendar show their no-anchor state)
  - status area
- Day grid:
  - max height: `18rem`
  - columns: `3` mobile, `4` tablet, `6` desktop
  - chip min-height: `2.7rem`
  - chip primary text: `0.82rem`
  - chip secondary text: `0.68rem`
  - "Today" chip slightly taller: `3.05rem`

#### Step 2

- Panel order:
  - title
  - cycle slider
  - period slider
  - validation / guidance messages
  - auto-period-fill toggle (off by default for a new profile, as web)
  - irregular-cycle toggle
  - usage-goal choices + "Skip this question" (submits step 2 with the default goal)
  - back + finish actions
  - status area
- No age question: age is set in Settings only
  (web `TestOnboardingStep2DropsAgeAndKeepsASkippableModeChoice`)
- Finishing onboarding sets a still-default week start from the interface language (Monday for
  de/es/fr/it/ru), as web does
- Form rhythm:
  - overall `space-y-6`
  - fields compact, no extra wrapper chrome

### Dashboard

- First fold order:
  - status line
  - prediction explainer and warnings
  - factor hint or missed-days prompt when needed
  - today editor card
- Today editor:
  - period toggle
  - symptoms
  - mood
  - cycle factors
  - flow if period
  - intimacy
  - cervical mucus if enabled
  - BBT if enabled
  - note disclosure
  - autosave status row, with an explicit save action shown only as retry on failure
  - Yesterday | Today switch beside the title (web `dashboard-entry-switch`); the app edits
    yesterday in place instead of opening the calendar editor, names the date under the title,
    and returns to today at local midnight; while yesterday is open, the manual cycle-start
    action under the card says it marks yesterday
- No extra summary card should push the editor down before the main journal.
- Cycle hero (web `dashboard_cycle_hero.go`, `dashboard_cycle_ribbon.html`):
  - phase ring, then the cycle ribbon under it; each can be hidden in Settings → Interface,
    both shown by default, and both hidden reads as the ribbon shown
  - the ribbon, the ring and the phase-card dots use web's ribbon palette (`ribbon*` tokens)
  - the ribbon is drawn only when the hero names dates: none under
    either pregnancy signal, postpartum awaiting a cycle, the stale band or overdue gate,
    unpredictable mode, or an irregular cycle without enough history
- Fertile details (web `FertilityProjectionSuppressed`): the ovulation date, fertile window and
  every phase past menstrual are withheld below `3` completed cycles and while a period day is
  logged today/yesterday outside the anchor's bleeding episode; the next period stays. An
  irregular cycle below `3` completed cycles names no date at all, next period included. The
  ribbon then draws menstrual days plus "withheld".
- No cycle start yet (onboarding date skipped): Today offers "Add a cycle start" and predicts
  nothing.

### Calendar

- Header card:
  - month label and title on the left
  - actions on the right
  - button order:
    - prev
    - next
    - today
- Main layout:
  - `grid gap-6`
  - desktop: `2fr 1fr`
  - month grid and day editor should share the first usable fold
- Calendar grid:
  - weekday row above cells
  - `7` columns
  - gap: `0.5rem`
- `.calendar-cell`
  - min-height: `5.2rem`
  - mobile min-height: `4.9rem`
  - padding: `0.5rem`
  - mobile padding: `0.42rem`
  - border radius: `0.9rem`
- Selected day:
  - 2px accent ring, not a tall pillar-like column
- Today:
  - accent day number plus an inset 1px accent line; no in-cell pill
- Legend:
  - inside the month card after a divider, listing only the states the month draws;
    estimates keep the `(estimate)` wording plus a `≈` mark
  - the forecast disclaimer sits under the card with an info icon
- Day editor:
  - separate aside/card
  - should not be pushed far below the month grid on mobile
  - defaults to view-first summary mode for days that already have data
  - empty past or current days may open directly in edit mode
  - summary mode shows `Edit entry` / `Add entry`, not a permanently open editor
  - summary card: kicker, long date, state pill, then label/value rows in web order (period,
    flow, mood, symptoms, factors, observations, notes); the cycle start is an accent `+` action

### Stats

- Top order:
  - title + completed-cycle count
  - empty state hero when insights are locked
  - otherwise notice panels
  - top cards (the phase tile spans the phone width), then the disclaimer
  - factor context
  - BBT line chart (readings table disclosure), then the cycle-length line chart
    (range · median subtitle, `Actual` / `Average · N d` legend)
- Empty state:
  - one hero illustration block
  - compact progress meter
- Top cards:
  - `3` or `4` columns on desktop depending on reliability card
  - compact `stat-card` geometry
- Unlock thresholds:
  - `< 3 completed cycles`: empty hero (web `statsMinimumInsightsCycles` = 3), plus the recent
    completed-cycle list below once `2` cycles are complete
  - `3 completed cycles`: top cards, cycle-length chart, symptom frequency
  - `3+ completed cycles`: stronger reliability state and deeper stats sections as data allows
- Recent completed cycles (web Insights cycle stack, `stats_cycle_ribbon.go`):
  - Free list of the latest `4` completed cycles (start, cycle length, period length), newest
    first, shown from `2` completed cycles — same cap and minimum as web
  - fed by the shared completed-cycle summaries through the stats view service; it is recorded
    history, so it stays visible while predictions are suppressed (active pregnancy or day-log pause)
  - the shared-axis drawing is the cycle stack card ("Your recent cycles, side by side"),
    placed above this list from `3` completed cycles (inside the insights branch, as on web): the
    latest `4` completed cycles oldest first on one axis capped at `60` days with the hatched
    cap, the row summary as the row's accessibility label, the fertile line, the logged dot and
    the no-shift tag and note; its inferred phases ride `showHistoricalPhases` and the history
    table's suppression gates; the drawing shares its encoding with the Today ribbon
    (`cycle-ribbon-primitives.tsx`)
  - deviation: the date and length labels cap their text scale at the dense tier, with the row
    summary carrying the full text
  - the typical/variable comparison wording stays in the premium extended reports; when those are
    unlocked they replace the free list rather than repeat its rows
- History statements (web "What your history shows", `stats_history_statements.go`):
  - Free cycle-length trend: the recent half of the last `6` completed cycles against the earlier
    half (odd window drops the middle cycle), from `3` completed cycles; shorter / longer by the
    rounded day difference with its comparison window, or steady at `0`
  - Free symptom-phase recurrence: in how many completed phase occurrences a symptom was logged,
    out of the occurrences with any logged day; shown from `3` occurrences, `2` hits and a strict
    majority, strongest first, at most `3` — same thresholds and order as web
  - phases come from the same gap-based completed-cycle buckets as the phase insights; fertile is
    never a statement phase
  - recorded history only (no projected date), so they stay visible under every prediction
    suppression signal: active pregnancy, the day-log pause and the overdue gate

### Settings

- Web renders one settings page with a section index; the app splits the same content into a
  settings index plus one route per section (`/settings/cycle`, `/settings/symptoms`,
  `/settings/tracking`, `/settings/reminders`, `/settings/interface`,
  `/settings/data` for export, `/settings/import` for restore, `/settings/danger`). This is an
  allowed navigation deviation for phone-scale cognitive load; each section's
  content, copy, and control order below are unchanged and stay the parity
  contract. From 900 pt wide the index keeps its own column (the hub included) and stays beside
  the open section, as on web's wide layout; tapping the open section's row does nothing;
  narrower, a section opens on its own screen with a back action. Web's phone layout expands a
  section inside the list instead; the app keeps one route per section so each keeps its own
  save action and leave guard.
- Index (one card of icon + label + chevron rows, mirrors web's order; logo + theme switch
  above the title):
  - cycle
  - symptoms
  - tracking
  - pregnancy / postpartum (app-only, when shown)
  - reminders (app-only, in the slot of web's outbound-data section)
  - interface
  - account (`Backup & sync`, with the sync status under the label; sign-out lives there)
  - your data (export)
  - restore from backup (import)
  - privacy notice and about (app-only)
  - danger zone (destructive ink, last)
- Cycle section:
  - sliders
  - last period start field: accepts the last 365 days, ending today; an
    untouched start is saved as it is
  - messages
  - auto-period-fill
  - irregular cycle
  - unpredictable cycle
  - age group
  - usage goal
  - save action
  - a changed last period start moves with its day logs in one commit, as
    web's `planPeriodStartMove` does: the start mark moves, the old
    auto-filled run is removed, and the new run is filled up to today under
    the auto-fill setting. A day the fill wrote names the ticked day it came
    from (`autoFilledFrom`, where web derives a creation stamp), and the old
    run is the unedited days that name the old start; an un-tick of a period
    start clears by the same rule, on this device, after a restore and on a
    second device. Days filled before the key existed count as entered by hand
    and stay, as web keeps its rows without a stamp. An un-tick that clears
    other days or moves a cycle start asks first and counts those days, as web
    does (`readPeriodOffQuestion`, web `periodOffEffectFor`). Divergences: the old run
    goes only while auto-fill is on and the start row holds nothing else, and
    the new run ends before a day that holds data and no period. When a start moved
    earlier leaves a later period behind (days ticked after the old start, or
    an old-run row holding data), the stored start becomes that later period's
    start, so it matches the projection anchor, and the status line says the
    start was taken from the logged days. A date logged as spotting is refused
    (spotting opens no cycle) and nothing is written.
    Pinned by `src/services/period-start-move-service.test.ts`,
    `src/services/auto-fill-mark.test.ts` and
    `src/services/period-off-question.test.ts`.
- Tracking section:
  - full-width toggle list
  - state text inside toggles
  - temperature unit switch
  - secondary save action
- Interface section:
  - language block
  - theme block
  - cycle views: ring and ribbon toggles (web `settings_interface.html`; web keeps the choice
    per browser, the app in the device's encrypted profile)
  - app lock (app only, native builds): a switch that applies at once behind the device check,
    and a lock screen whose Unlock button calls the system prompt; web has no counterpart
- Backup & sync section:
  - local encrypted sync setup block
  - managed account status block
  - recovery phrase block
  - plan and sync status block
- Export section:
  - from / to date fields
  - presets
  - optional inline export calendar panel
  - export buttons:
    - CSV
    - JSON
  - app-owned managed export perk:
    - PDF only when the current managed cloud account has an active plan
  - CSV shared columns are web's `exportCSVHeaders` in web's order, names and cell values
    (`Yes`/`No`, `None`, sentence-case labels, `BBT (C)` always Celsius); the app-only
    pregnancy metrics (weight, blood pressure, kick count) follow them
  - the LH test field is a free Tracking toggle ("Show LH test field", off by default), as
    on web (`TrackLHTest`); only the derived LH-peak insights stay Premium
  - summary lines and local data hint
- Reminders section:
  - appears between tracking and interface
  - keeps local-only privacy copy visible
  - stores reminder preferences locally
  - local device reminders (toggles, reminder time, lead-days control) are
    free-tier, mirroring web's free reminder settings (`reminder_lead_days`,
    web #123: 0–14, default 3, clamped never rejected)
  - per-cycle-day reminders (web `cycle_day_reminders`: day 1-90, hour,
    label up to 64 characters, at most 10 rules) are free-tier and edited in
    the same section; the label reaches the local notification only behind a
    per-rule opt-in (web `SendLabel`), default off. Divergence: unpredictable
    mode also withholds them, and web's per-cycle send watermark and "held"
    notice have no local counterpart (see `docs/notifications.md`)
  - carries no premium affordance at all: reminders are free on both products,
    so there is no locked state to show and every reminder control is usable
    whatever the billing snapshot says
  - reminder **delivery channels differ by product and this is intentional**,
    not a parity gap: web delivers reminders server-side — the dashboard
    reminder banner, an outbound webhook (web #124), and a subscribable `.ics`
    calendar feed — whereas the app delivers on-device through local
    notifications (`expo-notifications`), scheduled purely from local data with
    no server round-trip. The app has no server-side reminder channel at all.
    No code change closes this difference; it follows from the app being
    local-first and owning its own notification channel.
- Danger zone:
  - clear-data path

#### Settings Density Rules

- cycle toggles use a short pill plus hint below, not a tall multi-line card
- tracking toggles keep their hint inside the card, but the state text reads as a small badge
- age-group choices stack as one column on narrow mobile widths
- temperature-unit choices stay in a two-column switch
- usage-goal choices remain a compact single-column stack
- export action row keeps `CSV` and `JSON`, with `PDF` appearing as a managed-only perk when available

## Allowed App Deviations

- Native date picker implementation may differ, but field copy and hierarchy must
  stay the same.
- Desktop side-by-side layouts may stack on mobile, but the selected-day editor
  should remain close to the month grid and not require a long exploratory
  scroll.
- Native controls may replace browser controls only if geometry, color, and
  density remain aligned with the web contract.
- Until account-backed sync transport exists, the mobile app may replace web
  profile/password/recovery/logout controls with a real local encrypted sync
  setup section that covers mode selection, endpoint input, device label, and
  one-time recovery phrase preparation. The absence of live account auth must be
  explicit, not silent.
- Mobile bottom tabs remain a platform-specific navigation deviation from the
  web nav chrome.
- Backup portability between the products is one-way (app #104, revisited in
  APP-151): the app's import accepts web's JSON export, and web's import does
  not accept the app's. The JSON export/backup schemas stay deliberately
  separate, and neither CSV is an import format on either side (web exposes no
  CSV import route). The app's JSON export format (`ExportBackupEnvelope` in
  `src/models/export.ts`, with structure `{app, formatVersion, exportedAt,
  preset, range, summary, profile, symptoms, dayLogs}` plus the pregnancy,
  postpartum and screening collections added in format versions 2 and 3; see
  [export.md](export.md)) is the app-canonical
  backup/restore format; `parseImportEnvelope`
  (`src/services/import-service.ts`) restores this shape, and web's after
  `src/services/web-export-file.ts` has converted its days, symptoms and cycle
  start; any other file is rejected (`unrecognized_format`), so a foreign file
  fails closed instead of partially applying. Web's JSON export (`ExportJSONEntry` in
  `ovumcy-web/internal/services/export_service.go`) is a flat snake_case
  `{entries: [...]}` list of per-day records with no profile/settings and no
  envelope metadata; web's own `POST /api/v1/imports/json`
  (`ovumcy-web/internal/api/handlers_import_json.go`) likewise restores only
  an owner's own prior web export back into their own account. Business
  reason: web is the Free-tier reference implementation, built around its own
  server-side storage model and single-owner request/response import; the app
  is the mobile-first, local-first baseline, and an owner who moves from the
  site to the phone brings the record along without an account. Both CSV and
  JSON remain Free-tier local-first exports on each side. Review rule: a change
  to web's JSON export needs a look at the app's converter, and the other
  direction stays out: a web-compatible export output of the app, or a web
  import path for the app's file, requires an explicit product call, not an
  incidental parity change.
- Kept different on purpose (APP-151, 2026-12-26): a day cleared with **Clear entry** stays empty
  when an older copy is imported, because the app keeps an empty row for it
  (`clearDayLogEditorRecord`); web removes a deleted day, so its import brings the day back. A day
  the app only filled by itself and unmarked again keeps no row and comes back from the copy.
- Kept different on purpose (APP-61, 2026-11-27): the `.ics` reminder feed is web-only; JSON
  export formats differ (above); pregnancy weeks show only inside the paid pregnancy module;
  reminders are local notifications in the app and webhooks in web. Everywhere else in the free
  part ovumcy-web is the reference when the two disagree.

## APP-61 Walkthrough (2026-11-27, web e30f739d)

Side-by-side walk of the free part, RU locale. Closed: period auto-fill default off and analytics
at `3` completed cycles (#435), age labels (#432), week start from the language (#435), the
fertility gate (#437), onboarding step 1 skip and step 2 without age (#438), the Today ribbon and
ring/ribbon toggles (#440), the CSV `Swelling` column (#442), the About screen with the font
notice (#444), the CSV bare `mood` alias (#447), the About build number on web (#448), the ring
and phase-card dots on the ribbon palette (#449), the irregular range as an unknown band on the
ribbon, ring and phase cards (#450), axis labels kept inside a 60-day ribbon (#451), the
Interface language chip under a device locale (#452), the irregular range's widened fertile
window (web `irregularFertilityWindow`, `[ovulation(min) - 5, ovulation(max)]`) on the calendar,
the Today ribbon, the day-save message and the fertile reminder, with the current phase unknown
past the estimate inside it (web `ovulationTimingUndetermined`) (#454), the RU glossary and the
paused hero's accessibility label (#436), one full stop between the hero label's sentences
(#455), the current phase card outlined on Android, where shadows do not draw and the Ovulation
card's accent border read as the highlight (web renders no phase cards), the RU copy audit's
leftovers: «Вы» throughout, «месячные»/«прогноз» on the calendar, statistics and doctor PDF, web
terms for two-factor authentication, the recovery-code action, LH and the backup screen, no English
or slang left in RU strings (#457), the Stats perimenopause hint (`ageVariabilityHint`) worded
as web `stats.perimenopause_hint` (a 7-day difference that recurs within the next 10 cycles) in
every locale, the paid-module RU copy (#461), the Insights recent-cycle list from `2` completed
cycles while the rest stays behind `3` (#462, owner decision GOV-407), the CSV and JSON cycle
number and cycle day per exported day (#481), the web 2.4.1 settings UX (#483), and the CSV row for
the stored cycle start: `Cycle start` marked on its day, or a bare row in date order when nothing
was logged there, inside the export range only (web `WithOnboardingStartRow`).

Still open: the README Tiers trial wording (only the Play 1-month trial) waits on the managed
store subscription (MNG-55). `cross-repo-manifest.json` pins refreshed 2026-12-06 against web
`db4fcaab`; all seven contracts in sync.

## Current App State

- Core onboarding, dashboard, calendar, insights, settings, and export flows
  now align closely with the canonical web contract.
- Remaining deviations are intentional product-capability gaps, not silent UI
  drift:
  - dashboard and calendar journals use autosave with explicit retry-only save
    affordances instead of a permanent save row;
  - local device reminders are free-tier (web parity: reminders shipped in
    web's free owner flow — lead-days setting #123, webhook delivery #124,
    daily scheduler #125): the on-device channel derives purely from local
    data and reads no billing state, and the upcoming-period reminder honors
    the shared lead-days setting; the app-only fertile-window reminder keeps
    a fixed 1-day pre-window lead because its anchor (window start) already
    precedes ovulation, unlike web's ovulation-date anchor; web's dashboard
    reminder banner (`dashboard_reminder_banner.go`) needs no app equivalent
    because the app dashboard hero already surfaces the next-period estimate
    persistently; the app ships no server-delivered reminder channel of its own;
  - managed partner access is a link-only owner-management flow under `Backup & sync`;
    the app shares the canonical invite URL returned by the managed cloud and
    does not ask for partner email or promise partner email delivery;
  - account-backed auth and recovery flows are replaced by local encrypted sync
    setup only;
  - PDF export is an app-managed perk gated by an active managed cloud plan,
    while CSV and JSON remain local-first exports;
  - in-app account deletion (`src/sync/account-deletion-service.ts`, shipped in
    commit `07af34b`) permanently deletes the connected managed or self-hosted
    account and all its server data, then wipes local data the same way the
    danger-zone `Clear all local data` flow does; a live managed subscription
    still requires a separate, distinctly-worded acknowledgment that deleting
    the account does not cancel an active Ovumcy Cloud subscription;
  - free offline JSON import (`src/services/import-service.ts` + the settings
    `Restore from backup` section) mirrors web's `POST /api/v1/imports/json`
    settings-import capability with the same strictly additive semantics, and a
    period day only the setup or the auto-fill wrote gives its place to the
    file's on both (`src/services/import-stored-days.ts`, web
    `import_stored_days.go`). Divergence: web dates its rows and so also gives up
    a marked start day saved once, by the setup or in Settings; the app keeps
    every day with a start mark, on the start day also skips a file's
    spotting or uncertain start, and gives a day filled from any other start
    only to a plain period day, so that start does not move. The app adds a two-phase preview → confirm
    step on top of web's one-shot form, opens web's JSON export as well as its
    own, and additionally restores the backup's profile when the local profile is
    still pristine (untouched defaults); on any other device the start held only
    in the backup's settings goes onto its own day, as `last_period_start` of
    a web file does;
  - mobile bottom tabs remain platform-native chrome;
  - Stats "Current phase" detection (`detectCurrentPhase` in
    `src/services/cycle-history-service.ts`) now matches web's phase
    precedence (`resolveCyclePhase` / owner-surface `DetectCurrentPhase` in
    `ovumcy-web/internal/services/cycles.go` and `cycle_baseline.go`):
    `StatsPhase` gained a `fertile` member covering the fertility window
    excluding the ovulation day itself, and an unlogged day still inside the
    projected period window (cycle day within the period length of the
    current anchor) now reads as `menstrual` instead of falling through to
    `follicular`/`unknown`. `phaseLabels.fertile` / `phaseIcons.fertile`
    (already shipped in all six locales) are reachable from the Stats screen.
  - Dashboard cycle projection (`buildCurrentCycleProjection` in
    `src/services/cycle-history-service.ts`) now mirrors web's
    `DashboardUpcomingPredictions` forward-roll. After projecting the logged
    anchor forward to the current cycle (`ProjectCycleStart`), the ovulation is
    rolled forward by whole cycles (`ShiftCycleStartToFutureOvulation`) into a
    separate `upcomingOvulationDate`, so a "next ovulation" value never resolves
    to a past date. The current-cycle `ovulationDate` (phase ring, calendar and
    doctor-PDF markers) and the logged anchor stay untouched — web keeps
    `stats.OvulationDate` and `stats.LastPeriodStart` the same way. Pinned by the
    shared golden-vector fixture's additive `projection` section
    (`cycle-projection-reference.test.ts` ↔ web
    `cycle_projection_reference_test.go`). The upcoming-ovulation **date** (web
    `DisplayOvulationDate`, `dashboard.html:122`) now renders on the dashboard
    hero next to the existing next-period line
    (`DashboardCycleHeroViewData.upcomingOvulationLabel`,
    `src/services/dashboard-view-service.ts`, rendered by
    `src/ui/screens/dashboard/DashboardCycleHero.tsx`), reusing the
    already-present `dashboardCopy.ovulation` label and the hero's existing
    `formatDisplayDate` helper: present whenever `upcomingOvulationDate` is
    non-null, absent entirely under the pregnancy-pause and unpredictable-cycle
    branches (and any other null-producing path), never a separate "unavailable"
    string. Decision (2026-07-20): the low-reliability softening of
    `DisplayOvulationDate` is now ported (medical-safety: avoid a falsely precise
    ovulation day for a sparse/irregular history). The shared projection
    (`buildCurrentCycleProjection` -> `resolveUpcomingOvulationDisplay`,
    `src/services/cycle-history-service.ts`) mirrors web's
    `dashboardNeedsOvulationData` and `DashboardOvulationRange`
    (`dashboard_cycle.go:169-341`): an irregular cycle with fewer than three
    completed cycles hides the concrete date and surfaces
    `dashboardCopy.ovulationNeedsMoreCycles`
    (`upcomingOvulationNeedsMoreCycles`), and an irregular cycle with a reliable
    trend shows the next-period range shifted back by the luteal phase as an
    ovulation range (`upcomingOvulationWindowStart/EndDate`, rendered via
    `dashboardCopy.ovulationRange`). Regular cycles still show one concrete date,
    now appending `dashboardCopy.ovulationApproximate` when the luteal phase was
    clamped (web `DisplayOvulationExact`). Residual deviation: web's
    `impossible`/`DisplayOvulationUnavailable` text state and the "blank ovulation
    but keep an approximate next-period date" stale-hero path are not modeled —
    the app keeps hiding the ovulation element entirely (never a separate
    "Cannot be calculated" string), which is conservative (no false info) rather
    than a false-precision risk.
  - Projected period length now matches web's rolling `AveragePeriodLength`
    instead of the profile-configured `periodLength`, closing the former allowed
    deviation. `cycle-history-service.resolveProjectedPeriodLength` averages the
    logged period-day counts of the last six observed cycles (`cycles.go`
    `recentPositivePeriodLengths`), the running one only once the configured
    period length has passed since its start (web `runningPeriodHasEnded`; until
    then it is dropped before the six are taken), and folds the mean through
    `predictedPeriodLength` (round-half-up). The configured period length stands
    in until the first cycle completes (web `ApplyUserCycleBaseline` bootstrap,
    `cycle_baseline.go`) and when no positive length is left to average. The
    figure is computed once and carried on
    `StatsCycleProjection.projectedPeriodLength`, so the `detectCurrentPhase`
    menstrual boundary (web `resolveCyclePhase`, `cycles.go:424`), the calendar
    current/predicted/historical period painting (web `calendar_days.go`), and
    the dashboard cycle-hero menstrual phase card (web `dashboard_cycle_hero.go:54`)
    all read one value. Consecutive period-day counting caps at 14 days
    (`MAX_PERIOD_LENGTH`), as web `buildCycles` does with
    `MaxOnboardingPeriodLength` (`countLoggedPeriodLength` in
    `cycle-history-service.ts` vs web `cycles.go`). A projected period that reaches
    a published ovulation day ends the day before it, at every length
    (`cutPeriodAtOvulation`), in the phase, the calendar band of the running
    cycle, the hero phase cards and the ribbon. A day logged as a period names the
    phase on the hero and in the ribbon's summary whatever span its number falls
    in, as web `dashboardCycleHeroCurrentPhase` does. Kept different on purpose:
    where the ovulation comes no later than the day after the period (measured as
    11 days at most), web draws neither ring nor ribbon; the app refuses the
    ribbon only and keeps the ring and phase cards, because it takes the phase
    name from the cards. Regression: `long-period-projection.test.ts`. Cycle
    starts read web's
    `CycleBoundaries` rule (`collectCycleStartDates`; spotting never opens a
    cycle, an uncertain mark counts as no mark, an unqualified cluster opens
    none), pinned by the fixture's `cycleBoundaries` vectors;
    `profile.lastPeriodStart` always joins, and un-ticks, spotting or uncertain
    marks on its date repoint the field on the write side as web does
    (`stored-cycle-start-write-path.test.ts`).
    Regression: `cycle-history-service.test.ts`
    ("projected period length" suite) plus the updated dashboard hero phase-card
    expectation.

## Remaining Product Gaps

1. Account-backed sync transport and multi-device restore
2. A future non-mobile nav model if the app ever stops using native tabs

## App-Only Extensions Beyond Web Parity

The following surfaces are intentionally richer in the app than on the canonical web product. They are app-domain extensions, not parity targets.

- Pregnancy test day-log field with automatic prediction pause across dashboard, calendar, and stats.
- Unified premium paywall placeholders (`PremiumLockCard`) on stats premium sections, settings PDF export, and the backup-sync partner area.
- Short luteal phase warning in advanced insights, derived from the same canonical local cycle history.
- Doctor PDF with a colored month-grid calendar (period, fertile window, observed ovulation marker, predicted ovulation solid gray border) and three premium analytic sections (advanced fertility signals, cycle comparison, short luteal warning).
- Eight-locale interface coverage for paywall, day-log, calendar, dashboard, and PDF surfaces (English, Russian, German, French, Spanish, Italian, Danish, Malay).
- Medical-safety prediction disclaimer on the managed-only partner shared cycle view (`src/ui/screens/PartnerSharedScreen.tsx`), reusing the shared `PredictionDisclaimer` and the same `predictionDisclaimer` copy as the owner surfaces. Web's partner view carries no disclaimer; the app renders it unconditionally (populated and empty states alike) so the "estimates, not medical advice or contraception" invariant holds on every surface showing a next-period/ovulation window.
- **The pregnancy / postpartum / screening module in full.** Pregnancy mode (start wizard, dashboard, milestones, baby-this-week, kick counter, contraction timer with the 5-1-1 window summary, end-of-pregnancy flow incl. clinician re-dating), postpartum mode (recovery matrix, lochia and LAM education, cycle-return offer), and the PHQ-9 mood check-in with its crisis-support surface exist **only** in the app. The canonical web product has no counterpart to any of them: no route, no template, no stored collection — so there is nothing to diff against and nothing to port back. Two review rules follow. First, do not record any part of this module as a parity gap; the checklist's premise is that web is a **floor for Free**, and this module sits outside that floor. Second, keep it distinct from the free-tier **pregnancy test** day-log field above, which *is* web-paritied (same CSV column order, same prediction-pause behaviour): a positive test pauses predictions for every owner, while pregnancy *mode* is the separate one-time-unlock module. The two share a domain word and nothing else — conflating them would either paywall a free field or claim web parity for a surface web does not have.
