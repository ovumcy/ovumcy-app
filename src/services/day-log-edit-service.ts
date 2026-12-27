import type { DayLogRecord } from "../models/day-log";
import { capDayLogNotes, sanitizeDayLogRecord } from "./day-log-policy";
import { applyDayMucusPatch, resolveDayMucusPair } from "./day-mucus-policy";

type DayLogListField = "cycleFactorKeys" | "symptomIDs";
type DayLogMucusField = "cervicalMucus" | "mucusAppearance" | "mucusSensation";
type DayLogScalarField = Exclude<
  keyof DayLogRecord,
  "autoFilledFrom" | "date" | DayLogListField | DayLogMucusField
>;

const LIST_FIELDS: readonly DayLogListField[] = ["cycleFactorKeys", "symptomIDs"];

// Typed as a full record, so a new day-log field fails the build here instead
// of being silently left out of every save.
const SCALAR_FIELD_SET: Record<DayLogScalarField, true> = {
  bbt: true,
  bbtExcluded: true,
  bbtSite: true,
  bbtTime: true,
  bpDiastolic: true,
  bpSystolic: true,
  cycleStart: true,
  flow: true,
  isPeriod: true,
  isUncertain: true,
  lhTest: true,
  mood: true,
  newThermometer: true,
  notes: true,
  pregnancyTest: true,
  sexActivity: true,
  weightKg: true,
};
const SCALAR_FIELDS = Object.keys(SCALAR_FIELD_SET) as DayLogScalarField[];

// What a person changed on one day, and nothing else. A screen may show an
// older copy of the day, so a save carries the edit, never the shown record.
export type DayLogEdit = {
  date: DayLogRecord["date"];
  // The storage's wipe count the edit was made under.
  dataEpoch: number;
  // The value each changed field was left at; undefined means cleared.
  scalars: { [Field in DayLogScalarField]?: DayLogRecord[Field] | undefined };
  // The observed half only: the other half stays what the stored row says.
  mucus: Partial<Pick<DayLogRecord, "mucusAppearance" | "mucusSensation">>;
  // The last state of each switched item: every symptom and factor is a switch
  // of its own, so one set elsewhere is not undone by another set here.
  items: Record<DayLogListField, Record<string, boolean>>;
};

export function buildNextDayLogRecordPatch(
  current: DayLogRecord,
  updates: Partial<DayLogRecord>,
): DayLogRecord {
  return toDraftRecord({ ...current, ...applyDayMucusPatch(current, updates) });
}

// The draft keeps the notes as typed (capped, not trimmed): trimming per
// keystroke would eat the space between two words. The save path sanitizes the
// record again and trims there. An edited day is the person's own from then on,
// so the mark of the fill that wrote it goes, whatever the edit says.
function toDraftRecord(record: DayLogRecord): DayLogRecord {
  const notes = capDayLogNotes(record.notes);
  const draft = { ...sanitizeDayLogRecord({ ...record, notes }), notes };
  delete draft.autoFilledFrom;
  return draft;
}

// The edit one patch makes to the shown day: the patched fields, plus the ones
// the patch cleared with them (the flow of a day that is no longer a period
// day, the details of a removed reading).
export function buildDayLogEdit(
  shown: DayLogRecord,
  updates: Partial<DayLogRecord>,
  dataEpoch: number,
): DayLogEdit {
  const next = buildNextDayLogRecordPatch(shown, updates);
  const edit: DayLogEdit = {
    date: shown.date,
    dataEpoch,
    items: { cycleFactorKeys: {}, symptomIDs: {} },
    mucus: {},
    scalars: {},
  };

  for (const field of SCALAR_FIELDS) {
    if (updates[field] !== undefined || shown[field] !== next[field]) {
      Object.assign(edit.scalars, { [field]: next[field] });
    }
  }
  // Flow describes a period day: a flow picked here holds even if the stored
  // row stopped being one meanwhile.
  if (updates.flow !== undefined && next.flow !== "none") {
    edit.scalars.isPeriod = next.isPeriod;
  }

  if (updates.cervicalMucus !== undefined) {
    const [mucusSensation, mucusAppearance] = resolveDayMucusPair(next);
    edit.mucus = { mucusAppearance, mucusSensation };
  } else {
    if (updates.mucusSensation !== undefined) {
      edit.mucus.mucusSensation = updates.mucusSensation;
    }
    if (updates.mucusAppearance !== undefined) {
      edit.mucus.mucusAppearance = updates.mucusAppearance;
    }
  }

  for (const field of LIST_FIELDS) {
    const before: readonly string[] = shown[field];
    const after: readonly string[] = next[field];
    for (const item of after) {
      if (!before.includes(item)) {
        edit.items[field][item] = true;
      }
    }
    for (const item of before) {
      if (!after.includes(item)) {
        edit.items[field][item] = false;
      }
    }
  }
  return edit;
}

// `later` was made after `earlier` on the same day, so it wins field by field.
export function mergeDayLogEdits(earlier: DayLogEdit, later: DayLogEdit): DayLogEdit {
  return {
    date: later.date,
    dataEpoch: later.dataEpoch,
    items: {
      cycleFactorKeys: { ...earlier.items.cycleFactorKeys, ...later.items.cycleFactorKeys },
      symptomIDs: { ...earlier.items.symptomIDs, ...later.items.symptomIDs },
    },
    mucus: { ...earlier.mucus, ...later.mucus },
    scalars: { ...earlier.scalars, ...later.scalars },
  };
}

// The day with the edit made to it, whatever the row says now. Every field the
// edit does not name keeps the row's value.
export function applyDayLogEdit(row: DayLogRecord, edit: DayLogEdit): DayLogRecord {
  return toDraftRecord({
    ...row,
    // A cleared optional field is undefined here; sanitize drops the key.
    ...(edit.scalars as Partial<DayLogRecord>),
    ...applyDayMucusPatch(row, edit.mucus),
    cycleFactorKeys: applyItems(row.cycleFactorKeys, edit.items.cycleFactorKeys),
    symptomIDs: applyItems(row.symptomIDs, edit.items.symptomIDs),
  });
}

function applyItems<Item extends string>(
  stored: readonly Item[],
  items: Readonly<Record<string, boolean>>,
): Item[] {
  const added = Object.keys(items).filter(
    (item) => items[item] === true && !(stored as readonly string[]).includes(item),
  ) as Item[];
  return [...stored.filter((item) => items[item] !== false), ...added];
}
