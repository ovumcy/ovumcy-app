# Cycle prediction — how the math works

This document describes, in full, how Ovumcy App estimates ovulation, the fertile
window, and the next period. It exists so that anyone — users, contributors,
auditors — can read exactly what the app computes on-device and verify it against
the code.

The prediction math is **identical to `ovumcy-web`'s Free-tier prediction** —
Ovumcy App mirrors web's owner-flow baseline, so the same constants and steps run
locally here. The pure policy lives in
[`src/services/cycle-prediction-policy.ts`](../src/services/cycle-prediction-policy.ts)
(`predictCycleWindow`, `calcOvulationDay`, `resolveLutealPhase`) and is guarded by
[`src/services/cycle-prediction-policy.test.ts`](../src/services/cycle-prediction-policy.test.ts).

> [!IMPORTANT]
> **This is a calendar-based estimate, not medical advice and not a method of
> contraception.** Predictions are statistical guesses derived from cycle
> dates. They cannot detect ovulation, do not account for illness, stress,
> medication, or hormonal conditions, and are unreliable for irregular cycles.
> Do not rely on them to avoid or achieve pregnancy. Consult a qualified
> healthcare professional for medical decisions.

## Inputs

| Input | Meaning | Source |
|-------|---------|--------|
| `cycleStartDate` | First day of the current menstrual period (cycle day 1) | Canonical `profile.lastPeriodStart` / logged period days |
| `cycleLength` | Length of the cycle in days | Median of observed cycles, or the owner's configured value |
| `lutealPhase` | Days that **follow** ovulation, up to the day before the next period | **14-day** default (`DEFAULT_LUTEAL_PHASE_DAYS`), refined toward the owner's own value from logged BBT / cervical-mucus signals when enough cycles carry them |

## The model

The model rests on one physiological assumption: **the luteal phase (ovulation →
next period) is relatively stable per person** — modelled at ~14 days by default,
and refined toward the owner's own value when logged signals allow — while the
follicular phase (period → ovulation) absorbs the variation in cycle length. So
ovulation is counted *backwards* from the next expected period.

The `lutealPhase` parameter counts the days that **follow** ovulation. On a
28-day cycle with a 14, ovulation is cycle day 14 and the parameter covers cycle
days 15–28. It is therefore one day shorter than the calendar span from the
ovulation date to the next period start, which counts the ovulation day itself.
Every step below reads it that way, in both directions.

### Constants

| Constant | Value | Role |
|----------|-------|------|
| `DEFAULT_LUTEAL_PHASE_DAYS` | 14 | Default luteal phase, used when it is not refined from logged signals |
| `MIN_LUTEAL_PHASE_DAYS` | 10 | Lower clamp for the luteal phase |
| `MIN_OVULATION_CYCLE_DAY` | 5 | Ovulation may not fall before cycle day 5 |
| `MIN_CYCLE_LENGTH` | 15 | Shortest cycle that yields a prediction (`MIN_LUTEAL_PHASE_DAYS + MIN_OVULATION_CYCLE_DAY`) |

### Step 1 — resolve the luteal phase (`resolveLutealPhase`)

```
luteal ≤ 0          → 14   (default)
0 < luteal < 10     → 10   (minimum)
luteal ≥ 10         → luteal
```

### Step 2 — ovulation day (`calcOvulationDay`, 1-based within the cycle)

```
if cycleLength < 15:                      no prediction
maxSupportedLuteal = cycleLength − 5
if maxSupportedLuteal < 10:               no prediction   (equivalent to the 15-day floor)
if resolvedLuteal > maxSupportedLuteal:   resolvedLuteal = maxSupportedLuteal   (prediction marked non-exact: isExact = false)
ovulationDay = cycleLength − resolvedLuteal
if ovulationDay < 5:                      no prediction
```

`cycleStartDate` is cycle day 1, so the ovulation **date** is
`cycleStartDate + (ovulationDay − 1)` days.

### Step 2a — the same arithmetic, run backwards (`calcLutealPhase`)

Personalization travels this arithmetic in the other direction: an ovulation
*observed* from logged signals is turned back into the `lutealPhase` Step 2
consumes. That is Step 2 solved for the luteal phase, and nothing more:

```
observedLuteal = cycleLength − observedOvulationDay
```

Both directions have to use one indexing, or an observation trains a value that
predicts a different day than the one observed. What using one buys:

> An ovulation observed on cycle day **N** predicts cycle day **N** again on a
> next cycle of the same length — unless the luteal phase that observation
> implies no longer fits the cycle, in which case Step 2's clamp applies and the
> prediction is marked non-exact.

The exception is not hypothetical, so the table below carries a row for it: on a
15-day cycle an ovulation observed on day 4 implies an 11-day luteal phase, which
is physiologically ordinary and still more than that cycle can hold, and the
reserve clamp is what stops the estimate from landing before cycle day 5.

The table is asserted row for row by the "Step 2a reference vectors" cases
in [`src/services/cycle-prediction-policy.test.ts`](../src/services/cycle-prediction-policy.test.ts).
The invariant itself is a claim about the *observation* path, so it is pinned
where that path runs, by
[`src/services/cycle-luteal-round-trip.test.ts`](../src/services/cycle-luteal-round-trip.test.ts):
those cases read an ovulation out of logged temperature or mucus entries and
follow it all the way to a rendered date. A test of the two formulas alone could
never catch a drift here, and not by oversight: they are exact inverses by
construction, so the pair always agrees. What can drift is a third thing — the
step that reads an ovulation out of the logs and works out which argument to
hand them.

| cycleLength | observed ovulation | → lutealPhase | → predicted ovulation |
|-------------|--------------------|---------------|-----------------------|
| 28 | day 14 | 14 (the model default) | day 14 |
| 28 | day 15 | 13 | day 15 |
| 21 | day 8  | 13 | day 8  |
| 35 | day 21 | 14 | day 21 |
| 40 | day 26 | 14 | day 26 |
| 30 | day 20 | 10 (equal to the floor, not clamped to it) | day 20 |
| 15 | day 4  | 11, clamped to 10 by Step 2 | day 5 (non-exact) |

Measuring the ovulation-to-next-period span instead and feeding it back in as
the parameter moves every personalized prediction one day early — the ovulation
date and both edges of the fertile window alike.

Every surface that reports an observed luteal length reads it the same way and
derives it through the same inverse: the prediction's own inference, the premium
stats "Observed luteal phase" average, and the short-luteal warning. One reading
across all of them, so the same physiology is never reported as two different
numbers. That warning compares the same quantity against a 10-day threshold —
the clinical definition counts the days *following* ovulation too — but it is
deliberately reluctant: it needs at least **three** cycles with a usable
ovulation anchor and stays silent unless **every one of them** is under the
threshold, so a single short cycle never raises it.

### Step 3 — fertile window (`predictCycleWindow`)

The fertile window is the **6-day range ending on ovulation day**, reflecting
that sperm can survive several days and the egg is viable for about a day:

```
fertilityEnd   = ovulationDate
fertilityStart = ovulationDate − 5 days
if fertilityStart < cycleStartDate:  fertilityStart = cycleStartDate   (short-cycle clamp)
```

On short cycles the window may overlap menstruation; it is never allowed to
start before the period.

### Step 4 — next period

```
nextPeriodStart = cycleStartDate + cycleLength days
```

A window is only returned when the ovulation date falls strictly before the next
period start; otherwise the result is non-calculable (empty).

How many days that period is shown for comes from the recorded ones. The length of
a recorded period is the unbroken run of period days from the cycle's start, up to
**14** days, the longest period length the settings accept: a longer run counts as
14, and a day without a period entry ends the count. The predicted length is the
rounded average over the last six cycles. The current period joins that average
once the configured period length has passed since its start: until then it is only
as long as it has been logged so far, and the six are taken from the cycles before
it. Before the first completed cycle, and when no recorded length is left to
average, the predicted length is the configured value itself. The limit of 14 is an
engineering choice, not a clinical boundary, and no stored day changes because of
it.

A period can reach the predicted ovulation day: one of 12 to 14 days in a cycle of
ordinary length, a shorter one in a short cycle. For the running cycle, the
predicted period then ends the day before the ovulation, in the calendar and on the
dashboard's cycle ring and ribbon. A day logged as a period stays a period: the
calendar and the named phase say so even where the ring counts that day past the
period. While fertility details are withheld the period is shown whole, since a cut
would point at the withheld day.

### A note on dates and time zones

All date arithmetic here operates on **calendar dates** (`YYYY-MM-DD`), not
instants. Day offsets and day-count differences are anchored so that one
calendar day always counts as exactly one day, independent of the device time
zone and of any daylight-saving transition between two dates — matching the
UTC-anchored day arithmetic in `ovumcy-web`'s Go source of truth. The results
are therefore the same on every device for the same input dates.

## Worked examples

These vectors are the same as `ovumcy-web`'s reference vectors; Ovumcy App
reproduces them because it runs the identical constants and steps.

| cycleStartDate | cycleLength | lutealPhase | → ovulation | fertile window | next period | exact? |
|----------------|-------------|-------------|-------------|----------------|-------------|--------|
| 2026-03-10 | 28 | 14 | 2026-03-23 | 2026-03-18 … 2026-03-23 | 2026-04-07 | yes |
| 2026-06-01 | 30 | 0 (→14) | 2026-06-16 | 2026-06-11 … 2026-06-16 | 2026-07-01 | yes |
| 2026-01-01 | 21 | 14 | 2026-01-07 | 2026-01-02 … 2026-01-07 | 2026-01-22 | yes |
| 2026-02-01 | 15 | 14 (→10) | 2026-02-05 | 2026-02-01 … 2026-02-05 | 2026-02-16 | no (luteal clamped, window clamped to period start) |
| any | 14 | any | — | — | — | no prediction (cycle too short) |

## How cycle length and luteal phase are chosen

- **Cycle length** is the median of the owner's recent observed cycles (a cycle
  being the gap between two detected period starts). The median is used rather
  than the mean, so a single missed-log gap that merges two cycles cannot skew
  the estimate. When there is not enough history, the owner's configured value
  is used.
- **Luteal phase** defaults to the fixed 14-day model value, but is refined for
  the owner when their logs carry enough signal: when basal body temperature
  (`detectSustainedThermalShift`) or cervical-mucus entries let the app read an
  observed ovulation day across several cycles, each observation becomes a luteal
  length by Step 2a and the average of them (lower-clamped at 10 days) replaces
  the default. A cycle whose inferred luteal length falls outside a physiological
  10–20 day window is **discarded**, not pulled to the nearest edge of it — an
  implausible inference is treated as a bad reading rather than as a 10 or a 20 —
  and the refinement needs at least two surviving cycles, so a single odd reading
  cannot move the estimate on its own. That window bounds the parameter, not the
  ovulation-to-next-period span, so a cycle whose span sits exactly on the lower
  edge is discarded. The cervical-mucus signal estimates ovulation as the day
  after the last egg-white (peak-quality) mucus day of the cycle; self-observed
  peak days can differ from reference ovulation by a day or more, which is
  another reason the inferred luteal length stays an estimate. With little or no such
  data the fixed 14-day default stands — a population default estimate, never a
  personal truth. The population mean actually sits a little below 14 (around
  12 days), and individual luteal phases vary widely from person to person and
  cycle to cycle (commonly 11–17 days), so 14 is a deliberately conservative
  fallback, not a target — that variability is one reason predictions remain
  estimates.
- For irregular cycles the app widens the prediction into a range rather than a
  single date, and surfaces variability statistics (shortest/longest cycle and
  the sample standard deviation) computed over the same recent-cycle window as
  the median, so an old outlier stops affecting them once it ages out.

## Observed-ovulation signals (retrospective, indicative)

Logged basal body temperature (BBT) and cervical mucus never predict a *future*
ovulation — they only refine the luteal phase and mark a *past* ovulation
retrospectively. Both mirror ovumcy-web (`internal/services/cycle_signals.go`).

- **BBT — the "3-over-6" coverline rule** (`detectSustainedThermalShift`). The
  detection series is one undisturbed reading per calendar day; days tagged
  `illness`, `sleep_disruption` or `alcohol` are excluded entirely, so a fever neither
  inflates the coverline nor fakes a rise. The sliding coverline is the
  **maximum** (not the mean) of the 6 immediately preceding recorded
  temperatures. A shift is three calendar-consecutive recorded days: the first
  two strictly above the coverline and the third at least **0.2 °C** above it
  (the standard rule). Two published symptothermal exceptions (web WEB-578)
  also confirm a shift; each needs a **fourth** calendar-consecutive recorded
  day, and they never combine:
  - **Fourth reading** — days 1–3 above the coverline but the third short of
    the 0.2 °C margin: a fourth day strictly above the coverline confirms.
  - **One dip** — day 1 above; exactly one of days 2–3 at or below the
    coverline (not counted), the other above; the fourth day at least 0.2 °C
    above.

  Candidates run in cycle-day order and the standard rule first, so a shift
  the standard rule confirmed keeps its day; an exception only finds a shift
  where none was confirmed, or an earlier one (moving the ovulation estimate
  and the luteal sample with it). Thresholds are compared on the stored
  hundredth-of-a-degree grid, where adding the margin is exact. The stats chart
  names the rule that confirmed the drawn shift. Because basal temperature
  rises the day *after* ovulation, the estimated ovulation date is the calendar
  day **before** the first elevated day (`inferBBTOvulationDate` =
  first-elevated − 1). Even a detected shift is a **probable retrospective
  signal**, accurate only to **±1–2 days** — treat the marker as *indicative,
  not diagnostic*: prospective studies find BBT alone identifies the exact
  ovulation day imperfectly.
- **Dashboard banner** (web WEB-578). Where the calendar names the running
  cycle's confirmed ovulation day, the dashboard describes the shift after the
  fact: the first elevated day and how many detection readings since then are
  strictly above the coverline (a dip is a reading, not counted). It is worded
  as an estimate from recorded temperatures, sits above the disclaimer and
  states no fertility status. Both read one gate,
  `resolveConfirmedCurrentCycleShift` (web `ConfirmedCurrentCycleShift`):
  BBT tracking on, a cycle start on or before today, at least one completed
  cycle, and neither unpredictable mode nor pregnancy suppression; the overdue
  gate does not withhold it. The dashboard also hides it after a birth with no
  cycle start since.
- **Detection range** (`bbtDetectionExclusion`, web WEB-578). A reading below
  **35.0 °C** or above **37.8 °C** (inclusive bounds) also leaves the detection
  series. The input still accepts 34.0–43.0 °C so a typo is caught without
  refusing a real thermometer value; inside that, a value below 35.0 °C points to
  a measurement problem and one above 37.8 °C is fever-range and would lift the
  coverline or count as an elevated day. The bound is compared on the stored
  hundredth-of-a-degree grid, so a reading entered in °F (95.00–100.04 °F) lands
  on the same side as its Celsius value. Range wins over a factor tag.
- **Owner exclusion** (`bbtExcluded`, web WEB-578 unit 7). The day editor has a
  "leave this reading out" toggle beside the temperature. A reading the owner
  excludes leaves the detection series the same way a tagged one does; the stats
  chart keeps the point, in brackets, with the reason "excluded by you", and the
  reading stays stored and exported. Range comes first (an out-of-range reading
  is named out of range), then the owner's exclusion, then a factor tag. The
  toggle is disabled until a reading is typed, and every write path drops it
  beside no reading. It only changes which readings the detector evaluates: no
  fertile or not-fertile status is derived from it, and the partner projection
  never carries it.
- **Excluded readings stay visible.** Every reading the detector skips — out of
  range or on a tagged day — stays on the stats BBT chart, drawn in square
  brackets (its accessibility label names the reason), and a note under the
  chart names the range in the chart's unit. Nothing is deleted or rewritten.
- **Measurement details (opt-in)** (`bbtTime`, `bbtSite`, `newThermometer`,
  web WEB-578 unit 9). With the "BBT measurement details" tracking setting on
  (`trackBBTDetails`, off by default, shown beside the BBT field only), the day
  editor records beside a reading the local time it was taken (`HH:MM`), the
  site — oral, vaginal, rectal or armpit (axillary); methods treat axillary as
  the least reliable site — and a "new thermometer" marker for the first reading
  on a new device. They appear once a reading is typed, and a day without a
  reading stores none of them. On the stats BBT chart a reading taken far from
  the usual time carries the note "measured at HH:MM, usual HH:MM"
  (`buildBBTMeasurementNotes`): the usual time is the median of the times of
  the chart's **other** timed readings, read around the clock, at least 3 of
  them are needed, and "far" is 60 minutes or more (23:30 and 00:15 are 45
  minutes apart). A new-thermometer reading is marked. Both are display only:
  they never change detection and never exclude a reading (only the owner's
  exclusion above does), no fertility claim is derived from any detail, and the
  partner projection carries neither the details nor the setting.
- **Cervical mucus — the peak-day heuristic** (`inferEggWhiteOvulationDate`). The
  last day of fertile-quality (egg-white) mucus is the peak signal; ovulation
  most commonly follows it by about a day, so the estimate is the **day after
  the last egg-white day** (clamped to stay before the next cycle start). This is
  a coarse, probable signal, weaker than the BBT shift, and is only a fallback
  when no sustained thermal shift is present.
- **A completed cycle without a shift** (`completedCycleWithoutTemperatureShift`,
  ovumcy-web `CompletedCycleWithoutTemperatureShift`). When the temperatures
  were recorded densely enough to answer — at least 9 readings the shift check
  uses (the 6-reading coverline window plus the 3-day streak), on at least two
  thirds of the cycle's days (`bbtSeriesAssessable`) — and the check finds
  **no** shift, the cycle names no observed ovulation: the mucus fallback is not
  consulted, since it would name an ovulation the cycle's own temperature
  record does not show. Such a cycle contributes no luteal sample (neither to
  `inferUserLutealPhase` nor, through an LH peak, to the observed luteal stats).
  While BBT is tracked, the calendar's historical pass shades no estimated
  window or ovulation for it, and the stats cycle history (the recent-cycles
  list and the extended reports) tags it "no shift" with a one-line note. Both
  thresholds are an engineering heuristic, not a clinical criterion, and the
  tag describes the readings, never the owner's body. The stats cycle history
  table (`buildStatsCycleHistory`, ovumcy-web WEB-587) states the same verdict
  for every completed cycle, newest first: shift confirmed and by which rule,
  no shift, or not assessable, with the count of readings the check skipped.
  The luteal length of a confirmed cycle is counted from that cycle's estimated
  ovulation, marked as an estimate and withheld while predictions are
  suppressed (either pregnancy signal, a birth with no cycle start since,
  unpredictable mode, the overdue gate). With BBT measurement details on, it
  also names the first new-thermometer day and how many readings sat far from
  the usual time, by the chart's own annotation. It describes past cycles only:
  no window, no projection, no cross-cycle summary, and it is never shared.

Neither signal is a *confirmation* of ovulation. The free stats BBT chart draws
the coverline and a "probable ovulation" marker only once a shift is detected;
until then there is nothing physiologically meaningful to draw.

An optional switch lays the previous completed cycle's readings over the chart
as dotted marks, by cycle day (`buildStatsBBTPreviousCycleValues`). Marks sit
only on the days this cycle has charted, so the overlay never reaches past
today, and it carries no coverline, marker or shift verdict of its own: a past
cycle is a comparison, never a forecast for this one. A previous cycle with
fewer than five readings is not overlaid. The switch starts off and is
remembered while the app runs, never on the profile (which syncs). In °F every
reading prints to the hundredth with trailing zeros trimmed; Celsius keeps two
decimals.

## Where a cycle starts

Every consumer of a cycle start — the completed-cycle count and lengths, the
running-cycle anchor, the calendar's recorded start, luteal inference, the
postpartum "new cycle" check and the pregnancy pause — reads one rule,
`collectCycleStartDates` in
[`src/services/cycle-history-service.ts`](../src/services/cycle-history-service.ts)
(ovumcy-web `CycleBoundaries`). Period days up to today merge into a cluster until
a gap of 5 or more empty days. A cluster opens a cycle on its earliest

1. non-spotting day carrying a cycle-start mark that is not flagged uncertain, else
2. non-spotting day followed by a consecutive non-spotting day, else
3. non-spotting day dated today or yesterday (the period may still be running; it
   stops counting once a later day passes without a second period day).

A spotting day never opens a cycle, even when marked; an uncertain mark counts as
no mark; a cluster matching none of the three opens no cycle and does not split
the cycle around it. A day counts as spotting when its flow is spotting, or when
the Spotting symptom is its only bleeding signal (no flow chosen). The manual
cycle-start action is shown disabled on a spotting day, with the reason, and
refuses the mark: it would open no cycle and would make a spotting day the
stored start.

`profile.lastPeriodStart` joins the clusters as an explicit non-spotting day, as
web's onboarding start does (it also marks the unmarked day onboarding seeds on
its date). The read side trusts the field as stored; the write paths keep it
current (web `withdrawOnboardingStartOn`): a save on its date that un-ticks a
period row, marks spotting or carries an uncertain cycle-start mark, and
clearing that day, repoint it to the latest cycle boundary among rows dated on
or before today (`repointStoredCycleStart`, the same cluster reading as the
anchor and the pregnancy pause; null when none is left). A BBT, note or symptom
save on a date with no row keeps it. Manual uncertain marks are not mirrored
into it; confirmed marks are. Rows and profile are written as one storage unit.
An additive JSON import applies the same rule to a day it adds on that date
(spotting or an uncertain mark repoints, a BBT/note-only day keeps it), after
every other imported day and in one unit with that row. Data stored under the
earlier rule (any non-period row withdrew it) is re-read once at launch behind a
stored version. The version never leaves the device (sync snapshot, JSON
export), since an older client would carry a version it does not honour, so
every sync restore and every JSON import that restores the profile re-reads it
as well. A repoint still pending after ten seconds no longer holds the launch
screen.

## Projection and anchor layer

The section above is the pure *window* math for a single known cycle start.
Production layers a small **projection** step on top of it, so a dashboard that
opens weeks after the last logged period still shows a sensible current cycle
instead of a stale or blank one. This layer lives in
[`src/services/cycle-history-service.ts`](../src/services/cycle-history-service.ts)
(`buildCurrentCycleProjection`) and mirrors `ovumcy-web`'s
`DashboardUpcomingPredictions` step for step.

1. **Prediction length (median-first).** The cycle length used to project is the
   median of the recent observed cycles (`predictedCycleLength`), falling back to
   the mean only when no median exists, and to the owner's configured value until
   there are enough completed cycles. The median is deliberately chosen so that a
   single missed-log gap — which merges two real cycles into one ~60–90 day
   pseudo-cycle and would drag the mean ~10 days late — does not skew the
   estimate.
2. **Project the current-cycle start forward.** From the logged anchor
   (`profile.lastPeriodStart` / the latest logged period start) the anchor is
   rolled forward by whole cycle lengths until it contains `today`
   (`projectCycleStartForward`, web `ProjectCycleStart`), yielding the projected
   current-cycle start and a 1-based current cycle day. The **logged anchor
   itself is preserved** — calendar, stats, reminders and the doctor PDF stay
   bound to the real logged history, exactly as web keeps `stats.LastPeriodStart`.
3. **Displayed next period.** The logged anchor plus the prediction length: the
   period that closes the **running** cycle (web `RunningCycleNextPeriodStart`).
   It is never rolled forward with the step-2 start, and the ovulation roll in
   step 4 never disturbs it. From cycle day *m*+1 (*m* = prediction length) that
   period is due today and then late, so the surfaces keep naming that date —
   already behind `today` — instead of a date a whole cycle away. **Overdue gate:**
   once the raw cycle day counted from the logged anchor exceeds *m* + 7
   (`cycleDayLooksLong`, strictly greater, web `DashboardCycleOverdue`), the
   projection withholds every projected date — next period and its window, the
   current and upcoming ovulation — and the projected phase (only a logged period
   still reads as menstrual). The gate is evaluated before any other branch, so
   a history whose window cannot place an ovulation is withheld the same way.
   The logged anchor stays, and the cycle day is the **raw** day counted from it
   (web shows `stats.CurrentCycleDay` unrolled), not the step-2 rolled day. The
   calendar grid paints no predicted period, fertile window or ovulation cell
   past the gate (web `PredictionsSuppressed` in `calendar_days.go`); logged
   days keep their recorded state. **Stale band:** from the day the raw cycle day
   exceeds the overdue length (the shorter of the prediction and reference
   lengths, web `CycleDataStale`) up to the gate, the projection also withholds
   both ovulation dates (the rolled window's and the upcoming one, which
   describe a cycle not yet started) and the ovulation range, and reads the
   phase as unknown (a logged period day still reads menstrual). The published
   `currentCycleDay` stays the step-2 rolled day (the shared vectors pin it);
   stats and the partner snapshot display the raw day instead
   (`resolveDisplayCycleDay`), as the dashboard hero shows "~N".
4. **Roll the ovulation forward (upcoming ovulation).** The ovulation for the
   projected cycle may already be in the past (the owner is mid/late luteal). For
   a "next ovulation" surface this is rolled forward by whole cycles until it
   lands on or after `today` (`shiftCycleStartToFutureOvulation`, web
   `ShiftCycleStartToFutureOvulation`). This rolled **upcoming ovulation** is kept
   separate from the current cycle's ovulation date: the current-cycle date still
   drives the phase (follicular / fertile / ovulation / luteal) and the
   history-bounded calendar and PDF markers, mirroring how web keeps
   `stats.OvulationDate` distinct from the dashboard upcoming prediction. The
   projection publishes it only outside the stale band (see step 3): the worked
   examples below show the pure roll, which the vectors pin, while a day past
   the overdue length carries no upcoming ovulation on the surfaces.

All of this arithmetic is calendar-day based and therefore DST-immune: the
Europe/Berlin spring-forward case below projects identically to a UTC run.

### Worked examples (projection)

Recent cycle lengths are newest-last; `today` and the anchor are calendar dates.

| recent cycle lengths | lastPeriodStart | today | prediction length | projected start (cycle day) | displayed next period | upcoming ovulation |
|----------------------|-----------------|-------|-------------------|-----------------------------|-----------------------|--------------------|
| 28, 28, 28, 28, 60 | 2026-01-01 | 2026-01-19 | 28 (median, not mean 34) | 2026-01-01 (day 19) | 2026-01-29 | 2026-02-11 |
| 28, 28, 28 | 2026-03-15 | 2026-04-12 (Europe/Berlin) | 28 | 2026-04-12 (day 1) | 2026-04-12 | 2026-04-25 |
| 30, 30 | 2026-06-01 | 2026-07-01 | 30 | 2026-07-01 (day 1) | 2026-07-01 | 2026-07-16 |

In the first row the projected cycle's own ovulation (2026-01-14, cycle day 14)
has already passed `today`, so the upcoming ovulation rolls one whole cycle
forward to 2026-02-11 while the displayed next period stays on the running
cycle. In the other two rows `today` is cycle day *m*+1 of the running cycle:
the projected start rolls to `today` (day 1) and the ovulation follows it, but
the displayed next period is the running cycle's own — due `today` — not the
date one cycle later.

## Pregnancy pause (app-specific)

Independently of the math above, a positive pregnancy test more recent than every
recorded cycle start **pauses** predictions across dashboard, calendar, stats,
local reminders, the doctor PDF and the partner projection until a later cycle
start is logged. The pause lives in
`cycle-history-service.buildCurrentCycleProjection` (not in this pure policy) and
is a cross-cutting **Medical safety** invariant of the security constitution.

"A later cycle start" is a boundary of the same clusters the anchor reads (see
*Where a cycle starts*), minus the today rule (3): only a marked start or a
two-day run lifts the pause (the ovumcy-web rule). Consequently:

- a day under an uncertain mark, and a spotting day, never lift the pause;
- a lone unflagged period day, including one dated today or yesterday, does not
  lift it (it would otherwise flicker back the next day when no second day follows);
- a start dated on the same calendar day as the positive test does not lift it —
  the positive result wins ties;
- a stored start without a logged period day on its date counts like a marked
  start, exactly as in the anchor;
- because the pause and the anchor read one cluster boundary, a lifted pause always
  leaves the anchor after the positive test — predictions never resume anchored on
  bleeding that began before it.

The pause is only one of two suppression signals. An ACTIVE pregnancy record
suppresses predictions on its own, regardless of the pause: a period logged
mid-pregnancy can lift the day-log pause, yet predictions stay hidden while the
record is active. The paused projection keeps its cycle anchor, so every
anchor-driven surface — dashboard, calendar, stats, reminders, doctor PDF and the
partner projection (forced to the facts-only shape) — combines both signals itself.

A third signal covers the time after a birth. The latest recorded birth
(`resolveLatestBirthDate` in
[`src/services/cycle-postpartum-gate.ts`](../src/services/cycle-postpartum-gate.ts)):
the end date of a pregnancy record ended with reason `birth`, or the start date of
any postpartum record, active or ended. Until a cycle start strictly after that
date is logged (`isAwaitingFirstCycleAfterBirth`), every surface above suppresses
predictions as it does for the pause, because the anchor may still sit before the
pregnancy. The signal is free safety logic: it never reads pregnancy-module
ownership, and declining, ending or deleting postpartum tracking leaves the birth
on record, so predictions stay off. A pregnancy that ended in a loss or for another
reason is not a birth and does not set it.

## Assumptions and limitations

- Luteal phase defaults to a constant 14-day estimate and is only refined when
  enough logged BBT / cervical-mucus signal exists; in reality it varies between
  people and cycles, so the default is never a personal truth.
- Predictions are **calendar-based** and cannot observe the body. Logged BBT /
  cervical-mucus signals only refine the luteal phase and mark past ovulation as
  a **probable retrospective signal (±1–2 days, indicative, not diagnostic)** —
  they never confirm ovulation, and never predict a future one.
- Accuracy degrades sharply for irregular or very short/long cycles.
- The model is **not** a fertility-awareness contraceptive method (which require
  trained tracking of multiple biomarkers).

## Physiological basis

The ~14-day luteal phase and the "6-day fertile window ending at ovulation" are
standard reproductive-physiology concepts (e.g. the fertile-window work of
Wilcox et al., *NEJM* 1995). Ovumcy applies them as a transparent calendar
estimate, nothing more.

## Verifying this document

The prediction policy is guarded by
[`src/services/cycle-prediction-policy.test.ts`](../src/services/cycle-prediction-policy.test.ts),
which asserts the core behaviors: day-14 ovulation for a normal 28-day cycle, the
short-supported-cycle clamp (non-exact), cycles below the 15-day floor returning
non-calculable, and the ovulation-before-next-period invariant. The algorithm is
identical to `ovumcy-web`'s Free prediction.

Every worked-example vector above is pinned to the code by a **shared
golden-vector fixture**,
[`src/services/__fixtures__/cycle-prediction-golden-vectors.json`](../src/services/__fixtures__/cycle-prediction-golden-vectors.json),
consumed by [`src/services/cycle-prediction-reference.test.ts`](../src/services/cycle-prediction-reference.test.ts).
The file is a byte-identical copy of `ovumcy-web`'s
`internal/services/testdata/cycle-prediction-golden-vectors.json`, which is
authoritative: it is re-vendored verbatim, never edited here, and
`scripts/check-cross-repo-contracts.mjs` fails on any byte drift. Web's Go
reference test (`internal/services/cycles_reference_test.go`) consumes the same
numbers, so a change to either the Go (`cycles.go`) or TypeScript
(`cycle-prediction-policy.ts`) implementation that breaks parity fails CI. If you
change the math, update the fixture, this document, and both reference tests in
the same change.

The fixture's `cycleBoundaries` section pins *Where a cycle starts* together with
its two readers, the anchor and the pregnancy pause: V1–V6 straddle a positive test
with a spotting, lone, uncertain or marked-spotting first day, S1–S7 cover the
today rule, unqualified clusters, the same-day tie and the stored start, and every
case asserts that a lifted pause leaves the anchor after the test. It is consumed by
[`src/services/cycle-boundaries-reference.test.ts`](../src/services/cycle-boundaries-reference.test.ts)
here and by web's `internal/services/cycle_boundaries_reference_test.go`.

The fixture's `irregularRange` section (the irregular-mode fertile window,
consumed by web's `TestIrregularRangeWindow_GoldenVectors`) has no consumer in
this repository yet: it is vendored with the file and ignored by the app tests.

The retrospective observed-ovulation signals (the "3-over-6" BBT detector and
the cervical-mucus peak-day heuristic) are guarded by
[`src/services/observed-ovulation-service.test.ts`](../src/services/observed-ovulation-service.test.ts),
including the illness / sleep_disruption / alcohol exclusion, the max-coverline behavior,
the ovulation = day-before-first-elevated anchor, and the egg-white day-after
clamp.

The same fixture carries an additive `projection` section that pins the
projection/anchor layer (median-first length, forward-projected start, displayed
next period, and the upcoming-ovulation roll). It is consumed by
[`src/services/cycle-projection-reference.test.ts`](../src/services/cycle-projection-reference.test.ts)
here and by `ovumcy-web`'s `internal/services/cycle_projection_reference_test.go`,
which replay the identical projection sequence against the same numbers; the app
test reads the displayed next period from the production projection
(`buildCurrentCycleProjection`) rather than recomputing it. The file
is vendored **byte-identical** between the repositories, so a projection-math
change must likewise update the fixture, this document, and both projection
reference tests together.
