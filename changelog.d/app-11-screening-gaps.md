### Fixed

- **Import names skipped check-ins.** The JSON import preview and result now say how many mood
  check-ins were skipped, including identical check-ins merged into one, instead of silently adding
  fewer than the file holds.
- **"All" export covers every record.** The export range now starts at the earliest record of any
  kind (check-ins, kick and contraction sessions, pregnancy and postpartum records), not only the
  first logged day, and a device with records but no logged days can export a JSON backup.
- **Check-in offer ignores future dates.** A mood check-in dated after today no longer holds back
  the postpartum check-in offer.
