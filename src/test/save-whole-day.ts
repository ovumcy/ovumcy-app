import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { buildDayLogEdit } from "../services/day-log-edit-service";
import { saveDayLogEdit } from "../services/day-log-editor-service";
import type { LocalAppStorage } from "../storage/local/storage-contract";

// A save in which every field of the day was set on the screen, from an empty
// day to `record`.
export function saveWholeDay(storage: LocalAppStorage, record: DayLogRecord, now: Date) {
  return saveDayLogEdit(
    storage,
    buildDayLogEdit(
      createEmptyDayLogRecord(record.date),
      record,
      storage.readLocalDataEpoch(),
    ),
    now,
  );
}
