# Ovumcy App Manual Smoke Checklist

This checklist is the minimum manual acceptance pass for `ovumcy-app`.

## When To Run It

- before opening the repository to public review
- before tagging a release
- after changes to onboarding, navigation, local persistence, branding, or platform-visible shell behavior

## Android

Run on an Android emulator or physical device.

1. Fresh install opens onboarding, not dashboard.
2. Step 1 day-chip date selection works and stays compact on a narrow screen.
3. Step 2 renders without clipped sliders, toggles, or buttons.
4. Finish redirects to dashboard.
5. Relaunch keeps the completed onboarding state.
6. Dashboard shows a real cycle snapshot and today-journal surface, not shell placeholder copy, with a "Today" heading and weekday date, a segmented phase ring (or a large day number) beside the forecast phase, a "≈" next-period row, and the ribbon or a collapsible cycle map. A moon/sun button at its top right switches light/dark in one tap; the theme persists after a restart, and the `Interface` settings screen shows it as saved (no unsaved-changes prompt). The journal card shows a period-day switch, five mood faces and two-column symptom tiles.
7. Editing a today-journal entry on the dashboard autosaves locally, shows save feedback, and persists after returning to the app. The Yesterday | Today switch on the journal card moves the card to yesterday (its date appears under the title) after writing any open edit on its own day; edits then land on yesterday only, and past midnight the card returns to the new today.
8. Calendar opens the current month with all visible weeks fitting above the tab bar on a narrow screen, and any extra calendar help stays secondary instead of pushing the month grid off-screen.
9. Selecting a marked day in the calendar opens the same saved day details instead of an empty editor.
10. Empty days open directly in the editor, existing entries can still be edited from summary mode, and switching days or deleting an entry does not lose the last saved local state or leave the editor stuck half-open.
11. The Settings tab opens as one index card of section rows (cycle, custom symptoms, tracking, reminders, interface, `Backup & sync`, export, restore, privacy, about, danger zone); each row opens its own screen, and a section screen has a back action to the index (on a wide window the index stays beside the section instead). The `Cycle Parameters` screen saves cycle parameters locally, the dashboard snapshot reflects the new values after returning, and the `Reminders` screen schedules device-only reminders (toggles, time, lead days) without an account, with clear permission feedback.
12. Changing a value on a settings section screen and then switching tabs, leaving the section (back action or hardware Back), or opening `Backup & sync` shows a three-way confirmation (`Save and leave`, `Leave without saving`, `Stay`); `Save and leave` persists before leaving, `Leave without saving` leaves without saving, and `Stay` — or dismissing the dialog via hardware Back, tap-outside, or Escape — keeps the unsaved edit and stays on the screen.
13. Interface settings can toggle screenshot protection; enabling it blocks screenshots and recent-app previews on supported release builds, while disabling it allows captures again after saving. The `App lock` card below the save button asks for the device check, applies at once, and from then on the lock screen covers the app on cold start and after the app returns from the background (also in the recents preview); `Unlock` opens the system prompt, cancelling it keeps the screen with a retry, and after a biometric lockout the next tap offers the device passcode.
14. Tracking toggles in settings update dashboard visibility correctly:
  - `Show intimacy section` keeps intimacy visible when on and hides it when off
  - `Track BBT` shows the BBT section with the selected temperature unit; a decimal reading (e.g. `36.50`) keeps the typed value instead of snapping to `0.00`, non-numeric characters are rejected, and switching the unit between °C and °F recalculates the shown value to the same temperature instead of relabelling the raw number
  - `Track cervical mucus` shows the cervical-mucus section
15. Enabling `Unpredictable cycle` switches dashboard copy to facts-only mode instead of showing fake predictions.
16. After three completed cycles exist in local history, the `Insights` tab stops showing the empty state and renders reliability plus cycle-length cards.
17. Settings allows creating a custom symptom, and the new symptom appears in the dashboard and calendar day editor for new entries.
18. Archiving a custom symptom removes it from new-entry symptom pickers without breaking older day entries that already used it.
19. The settings export/restore screen shows the current entry summary; `Export as CSV` and `Export as JSON` always open a local share or save flow without leaking data into a URL, while `Export as PDF` stays locked unless the current managed cloud account has an active plan.
20. The settings hub shows a `Backup & sync` summary card with real status, destination, and last-sync details, and opens a dedicated `Backup & sync` screen for recovery phrase, account, plan, and sync actions.
21. If managed `Partner access` is unlocked, owner-side controls create a link-only invite without asking for partner email, show the canonical invite URL, and allow revoke of pending or accepted access.
22. On the dedicated `Backup & sync` screen, `Managed` mode keeps cloud account and billing outside the sync endpoint, while `Self-hosted` mode still exposes server endpoint plus inline account registration or login on the owner's server.
23. With a connected managed or self-hosted account, `Backup & sync` shows a `Delete account` action alongside sync/restore/disconnect. Tapping it prompts a device-security challenge, then a standard destructive confirm; if the managed account has an active or canceling plan or a store-billed trial (a Google Play intro offer — the server-granted signup trial does not count), or its billing status could not be confirmed (shown as a "could not confirm your subscription status" warning), a second, distinctly-worded confirm warns that deleting the account does NOT cancel a subscription and requires a separate acknowledgment. Confirming deletes the account and its data on the connected server, wipes local data, and returns the app to onboarding; dismissing any step (device challenge, either confirm) leaves the account and local data untouched.
24. The danger-zone section screen requires typed confirmation before clearing local data, and a confirmed clear returns the app to onboarding.
25. Bottom tabs render and switch without broken icons or duplicate labels, and stay clearly above the Android system navigation buttons.
26. No account, sync, or cloud requirement is shown for core local use.
27. Pregnancy test field appears in the day editor with `None`, `Negative`, and `Positive` options. Selecting `Positive` autosaves locally and, after returning to dashboard, replaces the cycle hero prediction copy with the localized "predictions paused" banner (the ring shows a dash, not "Add a cycle start"). Calendar stops painting predicted period and fertile-window cells for the upcoming weeks until a new period is logged.
28. Without an Ovumcy Cloud plan, stats premium sections render as unified paywall lock cards (PREMIUM eyebrow, section title, description, `Open Ovumcy Cloud` CTA) instead of disappearing. Tapping the CTA navigates to `Backup & sync` so the upgrade path stays discoverable.
29. With an active Ovumcy Cloud plan, the same stats sections render real advanced-fertility, advanced-insight, and extended-report cards driven by canonical local history.
30. With a valid partner invite link opened on a device that has no managed session, the `Backup & sync` screen shows the accept card immediately — no `Advanced` toggle, no onboarding wizard — with an explicit `Accept as guest` choice beside sign-in; nothing is redeemed until the guest button is tapped, and after accepting, the read-only shared view opens while owner tabs still require onboarding.
31. Pregnancy module, locked: with the module not unlocked, a positive pregnancy test surfaces the dashboard entry card in its locked form — a card that names the one-time unlock and opens the one-time purchase screen (store price, `Buy`, `Restore purchases`), never plan options or a subscription screen. A cancelled or declined purchase leaves the module locked; a pending payment shows as pending. On iOS and web, where no store is wired, the card stays informational with nothing to press. Everything already logged stays readable.
32. Pregnancy module, unlocked: starting pregnancy tracking walks basis -> date -> confirm with a live due-date and week+day preview, and the dashboard then shows pregnancy mode (week hero, baby-this-week, milestones, red flags, disclaimer) in place of the cycle predictions. Calendar and stats stop painting predictions for as long as the record is active.
33. Kick counter (from week 28) counts taps against the ten-movement target, keeps the elapsed timer running while counting, and files a finished session into its history; discarding, and leaving the screen while a count is running (the back button and the back gesture), ask for confirmation first and leave no record.
34. Contraction timer starts and stops a contraction from one control, lists completed contractions with duration and interval, and its window summary highlights the 5-1-1 education line only when the pattern actually matches. Leaving the screen while a contraction is being timed asks first; finishing the session stores that contraction and files the session into its history, where it stays when the timer is opened again. At term the birth hand-off appears.
35. Ending a pregnancy asks for an explicit confirmation whose dismissal keeps tracking; a birth ending offers postpartum tracking once (only when the module is unlocked), and a loss or other ending goes straight back to the dashboard with neutral copy and no offer. Until the next period, the still-paused predictions are explained as paused until that period, never as "after a positive pregnancy test".
36. Postpartum mode shows recovery and lochia guidance for the current phase; until a cycle start is logged after the birth, the cycle block waits for the first period after birth instead of projecting from the pre-pregnancy start, and marking a cycle start within 15 days of the birth asks for confirmation, counting from the birth. The mood check-in offer appears on its own cadence. Completing the PHQ-9 check-in shows the result immediately; answering the self-harm item non-zero adds the crisis-support card with the personal contact and an inline edit, which stays visible with no plan or account.
37. Deleting pregnancy data, postpartum data, and check-in data are three separate actions, each behind device authentication plus a confirm, and each leaves the other two classes and all day-log data intact.

## iOS

Run on an iOS simulator or physical device.

1. Fresh install opens onboarding, not dashboard.
2. Step 1 day-chip date selection works and stays compact on a narrow screen.
3. Step 2 renders without clipped sliders, toggles, or buttons.
4. Finish redirects to dashboard.
5. Relaunch keeps the completed onboarding state.
6. Dashboard shows a real cycle snapshot and today-journal surface, not shell placeholder copy, with a "Today" heading and weekday date, a segmented phase ring (or a large day number) beside the forecast phase, a "≈" next-period row, and the ribbon or a collapsible cycle map. A moon/sun button at its top right switches light/dark in one tap; the theme persists after a restart, and the `Interface` settings screen shows it as saved (no unsaved-changes prompt). The journal card shows a period-day switch, five mood faces and two-column symptom tiles.
7. Editing a today-journal entry on the dashboard autosaves locally, shows save feedback, and persists after returning to the app. The Yesterday | Today switch on the journal card moves the card to yesterday (its date appears under the title) after writing any open edit on its own day; edits then land on yesterday only, and past midnight the card returns to the new today.
8. Calendar opens the current month with all visible weeks fitting above the tab bar on a narrow screen, and any extra calendar help stays secondary instead of pushing the month grid off-screen.
9. Selecting a marked day in the calendar opens the same saved day details instead of an empty editor.
10. Empty days open directly in the editor, existing entries can still be edited from summary mode, and switching days or deleting an entry does not lose the last saved local state or leave the editor stuck half-open.
11. The Settings tab opens as one index card of section rows (cycle, custom symptoms, tracking, reminders, interface, `Backup & sync`, export, restore, privacy, about, danger zone); each row opens its own screen, and a section screen has a back action to the index (on a wide window the index stays beside the section instead). The `Cycle Parameters` screen saves cycle parameters locally, the dashboard snapshot reflects the new values after returning, and the `Reminders` screen schedules device-only reminders (toggles, time, lead days) without an account, with clear permission feedback.
12. Changing a value on a settings section screen and then switching tabs, leaving the section (back action or hardware Back), or opening `Backup & sync` shows a three-way confirmation (`Save and leave`, `Leave without saving`, `Stay`); `Save and leave` persists before leaving, `Leave without saving` leaves without saving, and `Stay` — or dismissing the dialog via hardware Back, tap-outside, or Escape — keeps the unsaved edit and stays on the screen.
13. Interface settings can toggle screenshot protection; enabling it blocks screenshots and app-switcher previews on supported release builds, while disabling it allows captures again after saving. The `App lock` card below the save button asks for Face ID / Touch ID or the passcode, applies at once, and from then on the lock screen covers the app on cold start and as soon as it leaves the foreground, including the app-switcher snapshot; cancelling the prompt keeps the screen with a retry.
14. Tracking toggles in settings update dashboard visibility correctly:
  - `Show intimacy section` keeps intimacy visible when on and hides it when off
  - `Track BBT` shows the BBT section with the selected temperature unit; a decimal reading (e.g. `36.50`) keeps the typed value instead of snapping to `0.00`, non-numeric characters are rejected, and switching the unit between °C and °F recalculates the shown value to the same temperature instead of relabelling the raw number
  - `Track cervical mucus` shows the cervical-mucus section
15. Enabling `Unpredictable cycle` switches dashboard copy to facts-only mode instead of showing fake predictions.
16. After three completed cycles exist in local history, the `Insights` tab stops showing the empty state and renders reliability plus cycle-length cards.
17. Settings allows creating a custom symptom, and the new symptom appears in the dashboard and calendar day editor for new entries.
18. Archiving a custom symptom removes it from new-entry symptom pickers without breaking older day entries that already used it.
19. The settings export/restore screen shows the current entry summary; `Export as CSV` and `Export as JSON` always open a local share or save flow without leaking data into a URL, while `Export as PDF` stays locked unless the current managed cloud account has an active plan.
20. The settings hub shows a `Backup & sync` summary card with real status, destination, and last-sync details, and opens a dedicated `Backup & sync` screen for recovery phrase, account, plan, and sync actions.
21. If managed `Partner access` is unlocked, owner-side controls create a link-only invite without asking for partner email, show the canonical invite URL, and allow revoke of pending or accepted access.
22. On the dedicated `Backup & sync` screen, `Managed` mode keeps cloud account and billing outside the sync endpoint, while `Self-hosted` mode still exposes server endpoint plus inline account registration or login on the owner's server.
23. With a connected managed or self-hosted account, `Backup & sync` shows a `Delete account` action alongside sync/restore/disconnect. Tapping it prompts a device-security challenge, then a standard destructive confirm; if the managed account has an active or canceling plan or a store-billed trial (a Google Play intro offer — the server-granted signup trial does not count), or its billing status could not be confirmed (shown as a "could not confirm your subscription status" warning), a second, distinctly-worded confirm warns that deleting the account does NOT cancel a subscription and requires a separate acknowledgment. Confirming deletes the account and its data on the connected server, wipes local data, and returns the app to onboarding; dismissing any step (device challenge, either confirm) leaves the account and local data untouched.
24. The danger-zone section screen requires typed confirmation before clearing local data, and a confirmed clear returns the app to onboarding.
25. Bottom tabs render and switch without broken icons or duplicate labels, and stay clearly above the iOS home indicator or system navigation area.
26. No account, sync, or cloud requirement is shown for core local use.
27. Pregnancy test field appears in the day editor with `None`, `Negative`, and `Positive` options. Selecting `Positive` autosaves locally and, after returning to dashboard, replaces the cycle hero prediction copy with the localized "predictions paused" banner (the ring shows a dash, not "Add a cycle start"). Calendar stops painting predicted period and fertile-window cells for the upcoming weeks until a new period is logged.
28. Without an Ovumcy Cloud plan, stats premium sections render as unified paywall lock cards (PREMIUM eyebrow, section title, description, `Open Ovumcy Cloud` CTA) instead of disappearing. Tapping the CTA navigates to `Backup & sync` so the upgrade path stays discoverable.
29. With an active Ovumcy Cloud plan, the same stats sections render real advanced-fertility, advanced-insight, and extended-report cards driven by canonical local history.
30. With a valid partner invite link opened on a device that has no managed session, the `Backup & sync` screen shows the accept card immediately — no `Advanced` toggle, no onboarding wizard — with an explicit `Accept as guest` choice beside sign-in; nothing is redeemed until the guest button is tapped, and after accepting, the read-only shared view opens while owner tabs still require onboarding.
31. Pregnancy module, locked: with the module not unlocked, a positive pregnancy test surfaces the dashboard entry card in its locked form — a card that names the one-time unlock and opens the one-time purchase screen (store price, `Buy`, `Restore purchases`), never plan options or a subscription screen. A cancelled or declined purchase leaves the module locked; a pending payment shows as pending. On iOS and web, where no store is wired, the card stays informational with nothing to press. Everything already logged stays readable.
32. Pregnancy module, unlocked: starting pregnancy tracking walks basis -> date -> confirm with a live due-date and week+day preview, and the dashboard then shows pregnancy mode (week hero, baby-this-week, milestones, red flags, disclaimer) in place of the cycle predictions. Calendar and stats stop painting predictions for as long as the record is active.
33. Kick counter (from week 28) counts taps against the ten-movement target, keeps the elapsed timer running while counting, and files a finished session into its history; discarding, and leaving the screen while a count is running (the back button and the back gesture), ask for confirmation first and leave no record.
34. Contraction timer starts and stops a contraction from one control, lists completed contractions with duration and interval, and its window summary highlights the 5-1-1 education line only when the pattern actually matches. Leaving the screen while a contraction is being timed asks first; finishing the session stores that contraction and files the session into its history, where it stays when the timer is opened again. At term the birth hand-off appears.
35. Ending a pregnancy asks for an explicit confirmation whose dismissal keeps tracking; a birth ending offers postpartum tracking once (only when the module is unlocked), and a loss or other ending goes straight back to the dashboard with neutral copy and no offer. Until the next period, the still-paused predictions are explained as paused until that period, never as "after a positive pregnancy test".
36. Postpartum mode shows recovery and lochia guidance for the current phase; until a cycle start is logged after the birth, the cycle block waits for the first period after birth instead of projecting from the pre-pregnancy start, and marking a cycle start within 15 days of the birth asks for confirmation, counting from the birth. The mood check-in offer appears on its own cadence. Completing the PHQ-9 check-in shows the result immediately; answering the self-harm item non-zero adds the crisis-support card with the personal contact and an inline edit, which stays visible with no plan or account.
37. Deleting pregnancy data, postpartum data, and check-in data are three separate actions, each behind device authentication plus a confirm, and each leaves the other two classes and all day-log data intact.

## Web Smoke

Run when web support, branding, or app-shell navigation is touched.

1. `npm run e2e:web`
2. Manual browser check:
   - `/` opens onboarding on a clean local state
   - the onboarding step-1 privacy line links to `/privacy` before any date is saved, and browser back returns to the unfinished step
   - onboarding finish leads to dashboard
   - dashboard renders cycle snapshot with a distinct ovulation marker, uniform phase cards, and the today-journal editor section
   - editing a day entry on the dashboard autosaves and updates local state without a page error
   - enabling `Track BBT` shows the BBT field; a decimal reading is accepted and preserved, and switching the BBT unit between °C and °F recalculates the displayed value to the same temperature
   - calendar shows markers for the saved entry and opens the same day details when that day is selected
   - after three completed cycles exist, insights render reliability and cycle-length cards instead of the empty unlock state
   - the settings tab opens as a hub with one navigation row per section route (`/settings/cycle`, `/settings/symptoms`, `/settings/tracking`, `/settings/reminders`, `/settings/interface`, `/settings/data`, `/settings/import`, `/settings/danger`) and each section screen offers a back action to the hub
   - the settings symptoms screen can create a custom symptom and that symptom appears in dashboard and calendar day editors for new entries
   - changing a settings value and then switching tabs, leaving the section, or opening `Backup & sync` shows a three-way confirmation with working `Save and leave`, `Leave without saving`, and `Stay` outcomes, where dismissing the dialog keeps editing
   - the interface section screen can save and re-open a screenshot-protection toggle without throwing runtime errors in the browser shell
   - the settings hub shows a `Backup & sync` summary card, the interface screen shows explicit `Interface` controls, and the dedicated `Backup & sync` screen supports local encrypted sync preparation with a one-time recovery phrase while keeping `Managed` cloud auth separate from the sync endpoint
   - the settings reminders screen renders without runtime errors, stays device-local, keeps the reminder toggles, time, and lead-days controls usable without any account, and offers nothing to buy — reminders are free, so no premium lock card appears at any entitlement state
   - the settings export/restore screen reflects the current logged range, CSV/JSON downloads succeed with local file downloads instead of opening sensitive data in the URL, and PDF stays disabled until an active managed cloud plan is present
   - if managed `Partner access` is unlocked, the owner can create a link-only invite without entering partner email, copy the canonical invite URL, and still revoke pending or accepted access
   - opening a valid partner invite link in a fresh browser session (no managed session) lands on `Backup & sync` with the accept card visible immediately — no onboarding wizard, token scrubbed from the URL bar — and nothing is redeemed until `Accept as guest` or sign-in is explicitly chosen
   - the day editor includes a pregnancy test field with `None`, `Negative`, `Positive` choices; logging `Positive` from the dashboard journal surfaces the localized predictions-paused banner on dashboard reload and removes predicted period and fertility cells from the calendar grid for the upcoming weeks
   - without an Ovumcy Cloud plan, stats premium sections render as unified `PREMIUM` lock cards with an `Open Ovumcy Cloud` CTA that routes to `Backup & sync`, instead of silently disappearing
   - the danger-zone section screen requires typed confirmation before clearing local data, and a confirmed clear returns the browser shell to onboarding
   - reloading the web preview resets the app to onboarding instead of retaining health data as durable browser storage
   - settings saves local profile and dashboard visibility changes follow the saved toggles
   - enabling `Unpredictable cycle` changes dashboard to facts-only copy
   - favicon is visible on a fresh browser session
   - no broken tab icons or shell glyphs appear

## Accessibility Checks

Screen readers and OS text scaling cannot be verified from CI: the automated
suites assert that names, roles, states, and font-scaling caps are present, but
only a device pass shows what a user actually hears and sees. Run this on both
platforms, on the narrowest phone available.

Screen reader (VoiceOver on iOS, TalkBack on Android):

1. Swipe through onboarding step 1 and step 2. The step title is announced as a
   heading, the progress line as a progress indicator, every day chip as a
   button that says whether it is selected, and each option group announces the
   question it answers before its options.
2. On the dashboard, the period-day switch reports whether today is marked and
   each mood face announces its word, not a face. Every day-log field announces its own
   label; the notes and BBT inputs are named, not bare text fields.
3. On the calendar, move through the month grid: each day announces its date and
   what is recorded or predicted for it, and the selected day says so. The
   legend entries announce the state each swatch stands for, and the day card's
   state pill announces the state with its meaning.
4. On insights, each stat panel is announced as one sentence (title, figure,
   qualifier) instead of loose fragments, and each chart announces its summary.
5. On the settings hub, every navigation row announces its destination, and each
   section screen announces its heading first. Confirm the save action reports
   its disabled state.
6. On backup and sync, the mode picker announces what it switches, and the
   recovery, account, plan, and sync actions each announce a role and a state.
   Sign in with an empty password twice: the refusal is heard both times, and
   nothing that was typed is read out with it.
7. Nothing decorative is in the reading order: the page background, the
   calendar state swatches, and the insights skeleton placeholders are skipped.

OS text size (iOS Settings → Accessibility → Display & Text Size → Larger Text
at the largest non-accessibility size, then the largest accessibility size;
Android Settings → Display → Font size at maximum):

8. The calendar month grid keeps all six week rows on screen with every day
   still tappable, no clipped day numbers, and no cell overlapping another.
9. The insights line charts keep their value and axis labels inside the chart
   card (chart text is SVG and does not scale; the chart accessibility label
   reads every value).
10. The dashboard cycle hero keeps the phase cards legible without text spilling
    outside the card, and the ring stays intact.
11. The bottom tab bar keeps all four labels readable and unclipped, and stays
    clear of the system navigation area.
12. Every screen's primary action stays reachable — nothing is pushed off the
    bottom or sideways, and no screen scrolls horizontally.

## Privacy Checks

During the same pass, confirm:

- onboarding completion works without an account
- the privacy notice is reachable from onboarding and from settings, and its policy button opens `https://ovumcy.com/privacy` in the platform browser (a device without a browser shows the address instead of failing silently)
- no sensitive values appear in URLs
- no debug logging prints health-related onboarding data
- app behavior still makes sense with sync absent
- web preview does not retain health data after a browser reload or a new session
- exported filenames stay generic and do not include notes, symptom names, or user identifiers
- recovery phrase is only available through the explicit backup and export flow, not direct text selection or clipboard copy
