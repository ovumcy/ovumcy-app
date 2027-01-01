# Data Export and Import Format

Ovumcy exports the owner's data locally, from the **Export data** section of Settings. Nothing is uploaded: the file is built on the device from the local repositories and handed to the operating system's share sheet (a browser download on the web build). JSON and CSV export and JSON import are Free-tier, need no account, no sync and no network, and are never blocked by the premium or pregnancy-mode state; only the PDF report below is premium.

- **JSON** — a full backup envelope: settings, symptom catalog, per-day records and the pregnancy-mode collections. It is the only one of the app's own formats the app can restore.
- **CSV** — one row per logged day, for spreadsheets. Not restorable.
- **Cycle summaries** — opt-in: one row per completed cycle, as the JSON `cycles` section and as its own CSV file. Not restorable. See [Cycle summaries](#cycle-summaries).
- **PDF** — a premium doctor report, generated on-device. It lists the last 6 completed cycles and the last 24 pregnancy tests of the range; where the range holds more, the report gives both numbers, and the export screen names the limits. Not a backup and not restorable. See [SECURITY.md](../SECURITY.md) for its entitlement gate and [sync-trust-model.md](sync-trust-model.md) for where it is built. It is out of scope for the rest of this document.

The ovumcy-web counterpart is a different format. The app restores the days, symptoms and cycle start of a web JSON export (see [A file from ovumcy-web](#a-file-from-ovumcy-web)); the web does not import the app's file (see [web-parity-checklist.md](web-parity-checklist.md)). Where web differs in a way a consumer could trip over, a line below says so.

## Range and summary

Both formats take a date range, chosen with a preset or two custom dates:

| Preset   | Range                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------- |
| `all`    | Earliest record date through the upper bound (so a future-dated record extends it past today).       |
| `30`     | The last 30 days ending today, inclusive, clamped to the earliest record date.                       |
| `90`     | The last 90 days, same rule.                                                                         |
| `365`    | The last 365 days, same rule.                                                                        |
| `custom` | Any `YYYY-MM-DD` pair accepted by the rules below. A range equal to a preset's is reported as that preset. |

Record dates span every collection the JSON backup carries: logged days, kick and contraction session days, screening check-in days, the start and end dates of pregnancy and postpartum records, and the stored cycle start unless it is after today. The bounds are the earliest record date and the upper bound, which is the later of the latest record date and today (device local time); the same bounds serve CSV and PDF, which have no rows before their first logged day but the CSV row of the stored cycle start. A custom range is refused when either date is not a real calendar date, when `from` is after the upper bound, when `to` falls outside the bounds, or when `to` is before `from`; a `from` earlier than the earliest record date is accepted. A device with records but no logged days still has bounds and exports. With no records at all there are no bounds: the presets yield an empty range, which fails validation, while a custom pair of real dates is accepted and produces a file with no day records.

Before a file is produced the Settings screen shows a summary of the selected range: the number of logged days, whether any exist, and the earliest and latest logged day inside the range. The range is re-validated against fresh storage when the file is built, so a stale selection never exports a different window than the one validated.

The selected range stays when the person leaves Settings and comes back. A preset is counted from the current day, also when Settings has been open since an earlier one, and a custom end date left at the upper bound moves with it; every other custom date stays as chosen.

What the range applies to is stated per collection below. Web differs: its range uses `from`/`to` query parameters and covers entries only.

## Delivery and artifact lifecycle

The file is named `ovumcy-export-YYYY-MM-DD.<csv|json|pdf>`, and the cycle summaries file `ovumcy-export-cycles-YYYY-MM-DD.csv`, dated by the device's local day. Web differs: it names the latter `ovumcy-cycles-<date>.csv`; the app keeps the `ovumcy-export-` prefix so the sweep below covers it. Text formats are UTF-8, with no byte-order mark, and a trailing newline. CSV lines end in `\n`.

On Android and iOS the artifact is written into the app cache directory, handed to the share sheet, and deleted in a `finally` block as soon as the share sheet returns, whether the share succeeded or failed. The share sheet does not report a cancel, so after a JSON export the app asks the person to check that the file was saved. If the process is killed while the sheet is open, that `finally` never runs, so the root layout sweeps the cache at every app start and deletes files whose names start with `ovumcy-export-` or `ovumcy-private-export-` (the latter belongs to the recovery-phrase export). The sweep never touches other cache entries. It also removes the document picker's cache subdirectory, where a JSON import copy can be left behind by a kill. The sweep is best-effort and silent. The web build creates an in-memory blob, triggers the download, and revokes the object URL half a second later; it writes no file and needs no sweep. The behaviour and its tests are listed in [SECURITY.md](../SECURITY.md#export-and-import-artifact-cleanup).

## JSON export

```json
{
  "app": "ovumcy",
  "formatVersion": 4,
  "exportedAt": "2026-05-17T11:32:01.000Z",
  "preset": "all",
  "range": { "fromDate": "2026-01-01", "toDate": "2026-05-17" },
  "summary": {
    "totalEntries": 142,
    "hasData": true,
    "dateFrom": "2026-01-01",
    "dateTo": "2026-05-17"
  },
  "profile": { "...": "..." },
  "symptoms": [{ "...": "..." }],
  "dayLogs": [{ "...": "..." }],
  "pregnancies": [],
  "kickSessions": [],
  "contractionSessions": [],
  "postpartumRecords": [],
  "screeningResponses": []
}
```

The file is pretty-printed with two-space indentation. Keys are camelCase, in the order above. Web differs: its file is a flat snake_case `{exported_at, entries}` list.

| Key                                     | Contents                                                                                                                                              | Range applied                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `app`, `formatVersion`                  | The literal `"ovumcy"` and the schema version `4`.                                                                                                    | n/a                                |
| `exportedAt`                            | UTC instant of the export, ISO 8601 with milliseconds. Web differs: it writes local time with an offset.                                              | n/a                                |
| `preset`, `range`, `summary`            | The selection and its summary as validated. `range` holds `YYYY-MM-DD` strings; `summary.dateFrom`/`dateTo` are `null` when empty.                    | n/a                                |
| `profile`                               | The whole settings record: cycle and tracking settings, reminders, appearance, the screen-capture-protection preference, the stored cycle start, and the optional crisis-support contact name and phone. | No, always complete                |
| `symptoms`                              | The whole symptom catalog, built-in and custom, including archived entries: `id`, `slug`, `label`, `icon`, `color`, `isArchived`, `sortOrder`, `isDefault`. | No, always complete                |
| `dayLogs`                               | Recorded days inside the range, ascending by date. A day the person emptied is not listed.                                                             | Yes                                |
| `pregnancies`                           | Every pregnancy record on the device.                                                                                                                 | No, episodic                       |
| `kickSessions`, `contractionSessions`   | Kick-count and contraction sessions.                                                                                                                  | Yes, by session date               |
| `postpartumRecords`                     | Every postpartum record on the device, with its optional `feedingStatus` change list (`since` date, `status` `exclusive`/`partial`/`none`). | No, episodic                       |
| `screeningResponses`                    | Mood-screening responses (`instrument` `phq9`, or `epds` for check-ins stored before PHQ-9), including the answer vector.                             | Yes, by completion date            |
| `cycles`                                | Optional, last: present only when **Include detected cycle summaries** is on, as an array (empty when no cycle qualifies). See [Cycle summaries](#cycle-summaries). Restore ignores it. | Yes, see that section              |

Not exported: sync credentials and device keys, the premium entitlement state and any recovery phrase. The recovery phrase has its own, separate export.

A `dayLogs` entry has the fields below. Enum values are lowercase strings, exactly the stored values.

| Field                                        | Type                | Notes                                                                                                                                   |
| -------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `date`                                       | `YYYY-MM-DD`        | Local calendar day.                                                                                                                     |
| `isPeriod`, `cycleStart`, `isUncertain`      | boolean             | Period day, manually marked cycle start, day flagged as uncertain.                                                                      |
| `flow`                                       | string              | `none`, `spotting`, `light`, `medium`, `heavy`.                                                                                         |
| `mood`                                       | integer             | Mood rating; `0` means unset.                                                                                                           |
| `sexActivity`                                | string              | `none`, `protected`, `unprotected`.                                                                                                     |
| `bbt`                                        | number              | Basal body temperature in Celsius, always, whatever the display unit; `0` means not measured. Accepted range on input is 34 to 43.       |
| `cervicalMucus`                              | string              | `none`, `dry`, `moist`, `creamy`, `eggwhite`. Derived from the pair below: the most fertile quality, so `eggwhite` for peak-type mucus (a `wet` sensation or a `stretchy` appearance), then `creamy`, `moist`, `dry`, `none`. |
| `mucusSensation`, `mucusAppearance`          | string, optional    | What was felt (`none`, `dry`, `moist`, `wet`) and seen (`none`, `creamy`, `stretchy`). Written only when `cervicalMucus` cannot carry the pair; absent, the pair is `cervicalMucus` mapped: `dry`/`moist` to the sensation, `creamy` to `creamy`, `eggwhite` to `stretchy`. Restore reads an unknown value as absent. Web names them `mucus_sensation`/`mucus_appearance` and always writes them. |
| `lhTest`                                     | string              | `none`, `negative`, `high`, `peak`. Web logs LH too, on a plain `none`/`negative`/`positive` scale.                                     |
| `pregnancyTest`                              | string              | `none`, `negative`, `positive`.                                                                                                         |
| `cycleFactorKeys`                            | array of strings    | From `stress`, `illness`, `travel`, `sleep_disruption`, `medication_change`, `alcohol`.                                                 |
| `symptomIDs`                                 | array of strings    | Ids into the file's own `symptoms` list.                                                                                                |
| `notes`                                      | string              | Free text, at most 2000 characters.                                                                                                     |
| `weightKg`, `bpSystolic`, `bpDiastolic`      | number, optional    | Pregnancy- and postpartum-mode metrics; the key is absent when not logged.                                                              |
| `bbtExcluded`                                | boolean, optional   | `true` when the owner left that day's reading out of the temperature-shift check; the reading itself stays in `bbt`. Written only as `true` beside a reading, absent otherwise. Restore reads an absent value as counted and drops a `true` beside no reading, so a file written before it existed imports with every reading counted. The CSV column `BBT excluded` is `Yes` under the same rule. Web names it `bbt_excluded` and always writes it. |
| `bbtTime`                                    | string, optional    | Local wall-clock time the reading was taken, `HH:MM` (`00:00`–`23:59`). Absent when not recorded and always absent beside no reading. Restore reads an absent key, a malformed time or a time beside no reading as not recorded, so a file written before it existed imports with no details. Web names it `bbt_time` and writes `""` for none (WEB-578 unit 9). |
| `bbtSite`                                    | string, optional    | Where the reading was taken: `oral`, `vaginal`, `rectal` or `axillary`. Absent when not recorded and beside no reading; restore reads an unknown site as not recorded. Web names it `bbt_site` and writes `""` for none. |
| `newThermometer`                             | boolean, optional   | `true` when the owner marked the reading as the first on a new thermometer. Written only as `true` beside a reading, absent otherwise; restore drops a `true` beside no reading. Web names it `new_thermometer` and always writes it. |
| `autoFilledFrom`                             | `YYYY-MM-DD`, optional | The period start whose tick made automatic period fill mark this day. Written only on a period day that holds nothing else and was not edited since; absent, the day counts as entered by hand. Taking the tick off that start clears only the days that name it, also after a restore. Restore keeps the day and drops the key when it is not a date in exactly this form, not before the day, or on a day that holds anything else. A file over a chosen range leaves the key out where that start is before the range, so those days restore as entered by hand; a file over all data keeps it, also where the start itself was cleared since. The CSV and the PDF leave it out; web's file has no counterpart. |
| `cycleNumber`, `cycleDay`                    | integer, optional   | Export-only placement of the day: cycles are numbered from 1 at the first cycle start inside the range, the start day being cycle day 1. Absent before that start: a cycle opened before the range carries no position. Restore ignores both. Same rule as web's `cycle_number`/`cycle_day` (WEB-587). |

A cycle start here is the one the app's cycle history uses: the opening day of a period cluster, or the stored cycle start. It is computed over the whole history, so the range only decides which starts are counted. Web differs: a period day dated after today can open a cycle there, while the app treats future period days as predictions and never as a start.

Web differs: it emits `symptoms` as a fixed object of booleans and custom names as `other_symptoms`. The app keeps ids and the catalog so a restore can rebuild custom symptoms. Pregnancy, postpartum and screening records follow the shapes in `src/models/pregnancy.ts`, `src/models/postpartum.ts` and `src/models/screening.ts`.

## CSV export

One header row, then one row per logged day inside the range, ascending by date. The shared columns are web's (`exportCSVHeaders`), in web's order, under web's names and with web's cell values, so either file reads the same column at the same position; the app-only pregnancy metrics follow them. Columns, in order:

```
Date, Period, Flow, Mood rating, Sex activity, BBT (C), Cervical mucus,
Cramps, Headache, Acne, Mood, Bloating, Fatigue, Breast tenderness,
Back pain, Nausea, Spotting, Irritability, Insomnia, Food cravings, Diarrhea,
Constipation, Swelling, Cycle factors, Other, Notes, Pregnancy test, Cycle start,
Uncertain, LH test, BBT excluded, BBT time, BBT site, New thermometer,
Mucus sensation, Mucus appearance, Cycle number, Cycle day,
Weight (kg), BP systolic (mmHg), BP diastolic (mmHg), Kick count
```

Cell semantics:

- `Date` is `YYYY-MM-DD`.
- Boolean cells (`Period`, the 16 symptom columns, `Cycle start`, `Uncertain`, `BBT excluded`, `New thermometer`) are `Yes` or `No`.
- `Flow`, `Sex activity`, `Cervical mucus`, `Pregnancy test`, `Mucus sensation` and `Mucus appearance` carry a sentence-case label (`Medium`, `Egg white`) and `None` when nothing was recorded. `LH test` carries its label (`Negative`, `High`, `Peak`) and is empty for none, as on web. `Cervical mucus` is derived from the pair, as in the JSON.
- `BBT (C)` is the stored Celsius reading with two decimals, empty when not measured, whatever unit the app displays.
- `BBT time` is `HH:MM` and `BBT site` the same lowercase value as the JSON `bbtSite`; both are empty when nothing was recorded. On a day without a reading the three detail columns are empty and `New thermometer` is `No`.
- `Mood rating`, the weight and blood-pressure columns and `Kick count` are empty when unset. `Kick count` is the total of that day's kick-count sessions.
- `Cycle number` and `Cycle day` place the day in a cycle, by the rule given for the JSON `cycleNumber`/`cycleDay` fields; both are empty before the first cycle start inside the range.
- The 16 symptom columns, the same built-in set as web's, are filled from the day's symptoms by label. `Mood swings` counts as `Mood`. Every other symptom, built-in or custom, is listed by name in `Other`, sorted alphabetically and joined with `; `.
- `Cycle factors` is a `; `-joined list of labels, for example `Sleep disruption; Stress`.
- Formula injection: `Cycle factors`, `Other` and `Notes` are the cells built from free text. At the start of the cell and after every `;`, a piece whose first visible character (past spaces, control and invisible format characters) is `=`, `+`, `-`, `@` or their full-width forms, a tab, CR or LF gets a leading `'`, as on web.
- Quoting: every cell containing a comma, semicolon, double quote, CR or LF is wrapped in double quotes with inner quotes doubled, so a semicolon-delimited spreadsheet locale or a bare CR cannot split a cell. A multi-value cell (`Cycle factors`, `Other`) joins its items with `; ` and is therefore always quoted.

Neither the app nor web imports a CSV; restore reads the JSON export, whose shape this layout does not touch.

Collections that do not fit one row per day are JSON-only: pregnancies, contraction sessions, postpartum records and screening responses. Settings, the symptom catalog and the crisis contact are JSON-only too. The CSV carries no version marker.

## Cycle summaries

An opt-in description of each completed cycle, twin of web's (WEB-587). The **Include detected cycle summaries** switch in the export section is off on every visit and is not stored. While it is on, the JSON export carries a `cycles` section and a **Cycle summaries as CSV** button produces the same rows as their own CSV file; with it off, neither appears and the other files are unchanged. The CSV is delivered, deleted and swept like every export.

A cycle is listed when it opened inside the range and its last day (the day before the next start) is inside it too; oldest first. Completed means the next start is before today, as in the Stats cycle history table, whose cycles and temperature-shift description these rows are. `cycle` is the number the same cycle's days carry in `cycleNumber`. Every value describes recorded days, whatever BBT tracking is set to now: nothing is projected and nothing is summarised across cycles. The table's luteal length is left out, being counted from an estimated ovulation. Partner share and sync never carry them.

| JSON field               | CSV column                         | Notes                                                                                                                                                                 |
| ------------------------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cycle`                  | `Cycle`                            | The cycle's `cycleNumber`.                                                                                                                                            |
| `start`                  | `Start`                            | `YYYY-MM-DD`.                                                                                                                                                         |
| `length`                 | `Length`                           | Days up to the next start.                                                                                                                                            |
| `shift`                  | `Temperature shift`                | `confirmed`, `no_shift` or `not_assessable` (CSV: `Confirmed`, `None detected`, `Not assessable`): what the temperature-shift check found in the cycle's readings; `not_assessable` when too few were recorded to tell. |
| `shiftRule`              | `Shift rule`                       | The rule that confirmed the shift: `standard`, `fourth_reading`, `one_dip` (CSV: `Standard`, `Fourth reading`, `One dip`); `""` without one.                         |
| `firstHighCycleDay`      | `First higher reading (cycle day)` | Cycle day of the shift's first higher reading; `0` (CSV: empty) without a shift.                                                                                      |
| `excludedReadings`       | `Excluded readings`                | Readings the shift check leaves out, as the Stats table counts them: excluded by the owner, outside 35.0–37.8 °C, or on an illness, sleep-disruption or alcohol day.   |
| `newThermometerCycleDay` | `New thermometer (cycle day)`      | First reading marked as taken on a new thermometer; `0` / empty when none.                                                                                            |
| `lastPeakMucusCycleDay`  | `Last peak-type mucus (cycle day)` | Last day recording a `wet` sensation or a `stretchy` appearance; `0` / empty when none.                                                                               |

Web differs: its JSON keys are snake_case (`shift_rule`, `first_high_cycle_day`, …), as the rest of its file is. Every CSV cell is a count, a date or a fixed label, so none needs the formula-injection guard.

## Import (restore)

The **Restore from backup** section of Settings restores a JSON export made by this app or by ovumcy-web. It is free, offline and runs entirely on the device, in three steps: pick, preview, confirm.

1. **Pick.** The system document picker offers JSON files. A file over 64 MiB is refused: on native at most one byte past the cap is read, whatever the picker reports. Android reads the picked file in place; iOS reads the copy the system puts into the app's temporary directory, which is deleted after the read attempt, whatever its outcome, and swept at the next launch if the app was killed before that.
2. **Preview.** The file is parsed and a dry run counts what the restore would do, per category, without writing anything. The backup range shown is read from the day logs in the file, never from its own summary block. The preview and the apply share one code path.
3. **Confirm.** Only after an explicit confirmation is the file applied. The dry run is repeated first: if the device changed since the preview and the counts differ, nothing is written, the preview shows the new counts and asks for a fresh confirmation.

The restore is strictly additive. Nothing a person entered on the device is overwritten, merged into or deleted; only a period day that the app wrote by itself can give its place to the file's (below). So importing the same file twice changes nothing the second time. Because it is additive, it asks for the preview and the confirmation only; it does not request device authentication. Restoring a sync backup is a different action and does.

- **Days the app filled in.** The setup comes before the first restore on a new device and, with automatic period fill on, writes the days of the last period. Such a day gives its place to the file's record, as on web, so the details of that period come back, and it is counted with the restored days. Two kinds of day qualify, and only while they hold nothing but the period: a day an automatic fill marked that nobody saved since (`autoFilledFrom`), and the day of the stored last period start, which the setup writes as the person's own answer. That day carries no mark of its own. It is taken for the setup's while a day filled from it is still there, or while automatic fill is on and the day after it is not stored; a start day ticked by hand and left with nothing but the period can look the same, and the file only adds to it. Otherwise it stays as it is. On the start day the answer given here stands: a record of the file with no period, with spotting or with an uncertain start is skipped. So is a record that says no more than the day on the device, which keeps its fill mark. A day filled from a start other than the stored one takes only a plain period day of the file, one without spotting and without a start mark, so that start stays where it was ticked. The stored start does not change.
- **Day logs.** Any other date the device already stores is skipped, and a day the person emptied is stored as an empty day: one whose period mark or other entries were taken off, or one cleared with **Clear entry**. So a day emptied since the backup stays empty. On web a deleted day is not kept and comes back from the file; a day emptied by taking its entries off stays empty there too. A day that only automatic period fill had marked, and that was unmarked together with the period start, counts as never recorded and is filled again. Versions before this one stored such days as empty; they cannot be told apart from days the person emptied and stay empty. After **Clear all local data**, and on a new device, every day of the file is restored. When the file repeats a date, the first record for it decides that date and each later record for the same date is counted as rejected, as in the web restore. A date that was never stored receives the imported record, after it has been passed through the same normalization as a save from the day screen: unknown enum values fall back to `none`, notes are cut to 2000 characters, out-of-range values are dropped. Each field is rebuilt by name and type-checked, so an unknown key is dropped and a value of the wrong type (a non-boolean flag, non-string notes, a list that is not a list) falls back to its default instead of being stored or failing the import partway. A record with no parseable `date` is counted as rejected; a record that is empty after normalization is counted as skipped.
  A record added on the date of the stored last period start that is spotting or carries an uncertain cycle-start mark moves that start to the latest cycle start left, exactly as saving the same day from the day screen does, and is written together with it; apart from the settings a person chooses to take (below), this derived field is the one value an import into a configured device can change.
- **Unrecognised data.** A day with a value the app does not take (an unknown word, a value of the wrong type, a number out of range, notes over the limit, a symptom missing from the list) is kept without that value. The preview and the result name how many days that happened to, a day left with nothing to add included; a skipped or rejected date is not counted. A value dropped by a rule of the app, such as a flow on a day without a period, is not unrecognised data. A cycle-start mark in a period that already has a start on the device is left out, so one period never ends up with two; its day is restored without the mark and counted among these days.
- **Custom symptoms.** Only user-created symptoms are restored. Built-in ones are never duplicated. A custom symptom whose label already exists is not created again, and days in the file that referenced it are remapped to the existing one. A new symptom is created only when at least one day that references it is written: if every referencing day is skipped, or no day references it, nothing is added, and the preview counts the same symptoms the restore creates. New symptoms get new local ids, and one that was hidden stays hidden. The symptom list holds at most 200 custom symptoms, hidden ones included and built-in ones not counted, as on web, and Settings applies the same limit when a symptom is created: a new symptom that no longer fits is left out, its marks are dropped from the imported days, and the preview and the result name how many were left out. A backup whose list exceeds the limit is still accepted, and an export always writes the full list. A file with more than 2000 symptoms is refused as too large.
- **Profile.** Restored only on a pristine install: every field of the current profile must equal the default profile, the device must hold no recorded day (an emptied day is not one), and the imported profile must differ from the defaults. A single user-entered value, even the interface language, or a single recorded day keeps the current profile as it is; the day logs of the file are still added. The preview applies the same test. The imported values are re-validated field by field. A last period start after the day of the import is dropped (Settings and onboarding refuse one too); the rest of the profile is still restored. Screen-capture protection can only be turned on by a restore, never off. Reminder switches and cycle-day reminder rules are restored only when the preview's reminder option, off by default and shown only when the file turns a reminder on, is selected.
  In practice a pristine install is not reached through the app: onboarding records a last period start before Settings can be opened, so on a device set up through onboarding, a new phone included, the profile of the file is not restored whole. The day logs and other records of the file are still added.
- **Settings on a device that was set up.** When the profile is not restored and the file has other values for settings this device still has at their defaults, the preview says that they will not be applied and offers them as a choice, off by default. With the choice on, only settings still at their defaults here are taken; a value set on this device stays. Settings that belong together are taken together or not at all: cycle and period length, the two cycle-regularity switches, the two cycle displays, and the name and number of the support contact. The preview names a support contact that will be added. The last period start, the app lock, screen-capture protection and closed notices are never taken this way. Reminders have their own option, which works the same way: they are taken only when none is set up here.
- **Last period start of the file.** When the profile is not restored, a start that only the file's settings hold (given at setup, with no period day of the file opening that cycle) goes onto its own day: a period day with a cycle-start mark is added, or the period day the file has on that date is marked. It is left out when the device already has another start in the same period, when it has its own row on that date, or when the file records the date without a period or as spotting; the preview and the result say so. A start after the day of the import is dropped.
- **Pregnancy, kick, contraction, postpartum and screening records.** Each record is sanitized and skipped when invalid, when a contraction session holds no contractions, when a record with the same content already exists, or when a pregnancy or postpartum record with the same start date, or a contraction session with the same start time, already exists (the same record, edited since the backup, so an ended record never comes back as a second, active one). Every record written gets a new random id; the id in the file is never stored as a key. An imported active pregnancy or active postpartum record is skipped while a different one is already active. The score and self-harm flag of a screening response are recomputed from its answers, never taken from the file. The preview and the result name how many screening check-ins were skipped, identical check-ins merged by content included; of the other collections together they name how many records were left out because they cannot be read or because another record is active. The preview says that everything is already on the device only when nothing was left out.

### A file from ovumcy-web

The JSON export of ovumcy-web (`{exported_at, entries, …}`, with no `app` and no `formatVersion`) goes through the same three steps and the same rules. It carries no settings, so nothing but days, symptoms and the cycle start is restored, and everything else on the device stays as it is. CSV files of the web are not accepted.

| In the web file                    | In the app                                                                                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Fields of an entry                 | The day-log field of the same meaning (`period` → `isPeriod`, `mood_rating` → `mood`, …). `cycle_number` and `cycle_day` are ignored, as in the app's own file. |
| `lh_test: "positive"`              | `peak`: the web records one positive result, the surge itself. The app's `high` has no web counterpart.                                        |
| `symptoms` flags                   | The built-in symptom; `mood` is **Mood swings**.                                                                                               |
| `other_symptoms` names             | A custom symptom, matched by name as above. A name the app reserves for a built-in symptom, in any of its languages, becomes that symptom.      |
| `last_period_start`                | A cycle-start mark on that day. With no entry for the date, a period day with the mark is added; an entry without a period, with spotting or with an uncertain mark stays as recorded. A date after the day of the import is left out. The start kept in the app's own settings is not replaced. |

Rejected as a whole, with nothing written:

| Cause                                                                                | Error                 |
| ------------------------------------------------------------------------------------ | --------------------- |
| Not valid JSON, or a top-level value that is not an object                           | `malformed`           |
| `app` is `"ovumcy"` and `formatVersion` is a whole number above `4`: the message asks for an app update | `newer_version` |
| Not a web export, and `app` is not `"ovumcy"` or `formatVersion` is no known version | `unrecognized_format` |
| More than 20 000 day logs, kick sessions, contraction sessions or screening responses, more than 200 pregnancies or postpartum records | `too_large`           |

A missing collection is read as empty, so a version 1 or 2 file restores as before. The export-only `cycles` section, like the per-day `cycleNumber`/`cycleDay`, is ignored, so a file with it restores exactly as one without. CSV files cannot be imported.

## Stability

- The JSON envelope is versioned by `formatVersion`. Version 1 held profile, symptoms and day logs; version 2 added the pregnancy collections; version 3 added postpartum records and screening responses; version 4 added a postpartum record's optional `feedingStatus`. New collections have so far been introduced under a new version, and the importer keeps reading every earlier version unchanged; optional per-day fields, and the opt-in export-only `cycles` section, are added without one. Renaming or removing a key, or changing a value vocabulary, is a breaking change and ships with a migration note in `CHANGELOG.md`.
- CSV columns are stable by position. New columns are appended at the end only; existing columns are not reordered or removed. The `BBT` header text follows the display unit by design.
- A file with an unknown `formatVersion` is refused rather than partly applied, so a newer export never half-restores on an older app.
