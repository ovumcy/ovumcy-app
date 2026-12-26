import type { DayLogRecord } from "../../../models/day-log";
import {
  applyDayLogEdit,
  buildDayLogEdit,
  mergeDayLogEdits,
  type DayLogEdit,
} from "../../../services/day-log-edit-service";
import { trimDayLogNotes } from "../../../services/day-log-policy";

// The edits made since the last save took some, and the number that orders
// them against saves and loads.
type EditBatch = { edit: DayLogEdit; version: number };

type DayDraft = {
  batches: EditBatch[];
  // Batches up to here were handed to a save or a delete; later typing opens
  // a new one.
  closedVersion: number;
  // Batches up to here are in the stored row.
  storedVersion: number;
};

export type DayLogLoadToken = {
  order: number;
  storedVersions: ReadonlyMap<string, number>;
};

export type UnsavedDayLogEdit = { edit: DayLogEdit; version: number };

export type DayLogDraft = ReturnType<typeof createDayLogDraft>;

// What a day screen holds beyond the rows it loaded: every edit until a load
// that began after its save has shown it. The loaded row is never the source of
// a save, and an edit is never the source of a field nobody touched.
export function createDayLogDraft(readDataEpoch: () => number) {
  const days = new Map<string, DayDraft>();
  let lastVersion = 0;
  let lastLoadOrder = 0;
  let appliedLoadOrder = 0;

  // Edits made before a wipe or a restore have no day to go to.
  function readDay(date: string): DayDraft | null {
    const day = days.get(date);
    if (day && day.batches.some(({ edit }) => edit.dataEpoch !== readDataEpoch())) {
      days.delete(date);
      return null;
    }
    return day ?? null;
  }

  function show(row: DayLogRecord): DayLogRecord {
    return (readDay(row.date)?.batches ?? []).reduce(
      (shown, { edit }) => applyDayLogEdit(shown, edit),
      row,
    );
  }

  function unsavedBatches(day: DayDraft): EditBatch[] {
    return day.batches.filter(({ version }) => version > day.storedVersion);
  }

  return {
    // The row with this screen's edits on top.
    show,

    edit(row: DayLogRecord, updates: Partial<DayLogRecord>): void {
      const edit = buildDayLogEdit(show(row), updates, readDataEpoch());
      const day = readDay(row.date) ?? {
        batches: [],
        closedVersion: 0,
        storedVersion: 0,
      };
      days.set(row.date, day);
      const open = day.batches.at(-1);
      if (open && open.version > day.closedVersion) {
        open.edit = mergeDayLogEdits(open.edit, edit);
        return;
      }
      lastVersion += 1;
      day.batches.push({ edit, version: lastVersion });
    },

    hasUnsaved(): boolean {
      return [...days.keys()].some((date) => {
        const day = readDay(date);
        return day !== null && unsavedBatches(day).length > 0;
      });
    },

    // Hands one day's unsaved edits over to a save, skipping the days it has
    // already failed on. An edit that outlived a wipe is still handed over: the
    // storage, which knows the wipes in order, is what refuses it.
    takeUnsaved(skipDates: ReadonlySet<string>): UnsavedDayLogEdit | null {
      for (const [date, day] of days) {
        const [first, ...later] = unsavedBatches(day);
        if (!first || skipDates.has(date)) {
          continue;
        }
        const version = later.at(-1)?.version ?? first.version;
        day.closedVersion = version;
        return {
          edit: later.reduce((edit, batch) => mergeDayLogEdits(edit, batch.edit), first.edit),
          version,
        };
      }
      return null;
    },

    markStored(date: string, version: number): void {
      const day = days.get(date);
      if (day) {
        day.storedVersion = Math.max(day.storedVersion, version);
      }
    },

    // The version a delete covers: edits made after this call survive it.
    closeDay(date: string): number {
      const day = days.get(date);
      if (day) {
        day.closedVersion = day.batches.at(-1)?.version ?? day.closedVersion;
      }
      return day?.closedVersion ?? 0;
    },

    discard(date: string, version: number): void {
      const day = days.get(date);
      if (day) {
        day.batches = day.batches.filter((batch) => batch.version > version);
      }
    },

    // Taken before the first read of a load.
    startLoad(): DayLogLoadToken {
      lastLoadOrder += 1;
      return {
        order: lastLoadOrder,
        storedVersions: new Map(
          [...days].map(([date, day]) => [date, day.storedVersion]),
        ),
      };
    },

    // The day to show for a finished load, or null when a load begun later is
    // already on screen. Edits stored before the load began are in its rows and
    // are let go; the rest stay on top.
    applyLoad(token: DayLogLoadToken, loaded: DayLogRecord): DayLogRecord | null {
      if (token.order < appliedLoadOrder) {
        return null;
      }
      appliedLoadOrder = token.order;
      for (const [date, day] of days) {
        const storedVersion = token.storedVersions.get(date) ?? 0;
        const kept = day.batches.filter(({ version }) => version > storedVersion);
        const typedNotes = keepTypedNotes(
          day.batches.filter(({ version }) => version <= storedVersion),
          loaded,
        );
        day.batches = typedNotes ? [typedNotes, ...kept] : kept;
      }
      return show(loaded);
    },
  };
}

// The stored note is trimmed. While it is otherwise what was typed, the typed
// one stays on screen, so a reload between two words does not eat the space.
function keepTypedNotes(
  stored: readonly EditBatch[],
  loaded: DayLogRecord,
): EditBatch | null {
  const last = stored.at(-1);
  if (!last || last.edit.date !== loaded.date) {
    return null;
  }
  const notes = stored.reduce<string | undefined>(
    (typed, { edit }) => edit.scalars.notes ?? typed,
    undefined,
  );
  if (notes === undefined || notes === loaded.notes || trimDayLogNotes(notes) !== loaded.notes) {
    return null;
  }
  return {
    edit: {
      ...last.edit,
      items: { cycleFactorKeys: {}, symptomIDs: {} },
      mucus: {},
      scalars: { notes },
    },
    version: last.version,
  };
}
