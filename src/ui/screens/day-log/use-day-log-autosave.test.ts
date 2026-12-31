import { act, renderHook, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { createEmptyDayLogRecord, type DayLogRecord } from "../../../models/day-log";
import { applyDayLogEdit, type DayLogEdit } from "../../../services/day-log-edit-service";
import type { DayLogSaveResult } from "../../../services/day-log-editor-service";
import { createDayLogDraft } from "./day-log-draft";
import { useDayLogAutosave } from "./use-day-log-autosave";

const DAY = "2026-03-14";
const labels = {
  saveFailedLabel: "Save failed",
  savedLabel: "Saved",
  savingLabel: "Saving",
};

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function saveOnto(row: DayLogRecord) {
  return async (edit: DayLogEdit): Promise<DayLogSaveResult> => ({
    ok: true,
    record: applyDayLogEdit(row, edit),
  });
}

async function renderAutosave({
  debounceMs = 100_000,
  labels: shownLabels = labels,
  onPersist = jest.fn(saveOnto(createEmptyDayLogRecord(DAY))),
  onSaved = jest.fn(),
}: {
  debounceMs?: number;
  labels?: typeof labels | null;
  onPersist?: jest.Mock<Promise<DayLogSaveResult>, [DayLogEdit]>;
  onSaved?: jest.Mock;
} = {}) {
  let epoch = 0;
  const draft = createDayLogDraft(() => epoch);
  const view = await renderHook(() =>
    useDayLogAutosave({ debounceMs, draft, labels: shownLabels, onPersist, onSaved }),
  );
  const edit = async (updates: Partial<DayLogRecord>, date = DAY) => {
    await act(async () => {
      draft.edit(createEmptyDayLogRecord(date), updates);
      view.result.current.scheduleSave();
    });
  };
  return {
    ...view,
    draft,
    edit,
    onPersist,
    onSaved,
    wipe: () => {
      epoch += 1;
    },
  };
}

const failOnce = () =>
  jest
    .fn(saveOnto(createEmptyDayLogRecord(DAY)))
    .mockResolvedValueOnce({ ok: false, reason: "failed" });

describe("useDayLogAutosave", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("debounces an edit, reports saving then saved status, and persists only the edited fields", async () => {
    jest.useFakeTimers();
    const persisted = createDeferred<DayLogSaveResult>();
    const { edit, onPersist, onSaved, result } = await renderAutosave({
      debounceMs: 5,
      onPersist: jest.fn().mockReturnValue(persisted.promise),
    });

    await edit({ mood: 4 });
    expect(onPersist).not.toHaveBeenCalled();
    expect(result.current.status).toEqual({ message: labels.savingLabel, tone: "info" });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5);
    });
    expect(onPersist).toHaveBeenCalledTimes(1);

    const record = { ...createEmptyDayLogRecord(DAY), mood: 4 };
    await act(async () => {
      persisted.resolve({ ok: true, record });
    });

    expect(onPersist.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ date: DAY, scalars: { mood: 4 } }),
    );
    expect(onSaved).toHaveBeenCalledWith(record, expect.any(Function));
    expect(result.current.status).toEqual({ message: labels.savedLabel, tone: "success" });
    expect(result.current.hasSaveError).toBe(false);
    expect(result.current.isAutosaving).toBe(false);
  });

  it("surfaces a save-failed error status, then clears it once a later save succeeds", async () => {
    const { edit, onPersist, result } = await renderAutosave({
      debounceMs: 5,
      onPersist: failOnce(),
    });

    await edit({ mood: 1 });
    await waitFor(() => expect(result.current.hasSaveError).toBe(true));
    expect(result.current.status).toEqual({ message: labels.saveFailedLabel, tone: "error" });

    await edit({ notes: "later" });
    await waitFor(() => expect(result.current.status?.tone).toBe("success"));
    expect(result.current.hasSaveError).toBe(false);
    // The failed edit goes with the later one.
    expect(onPersist.mock.calls[1]?.[0].scalars).toEqual({ mood: 1, notes: "later" });
  });

  it("keeps the save error and does not re-save when the record reloads after a failed save, then retries the failed edit on its own date", async () => {
    jest.useFakeTimers();
    const { draft, edit, onPersist, result } = await renderAutosave({
      debounceMs: 5,
      onPersist: failOnce(),
    });
    await edit({ mood: 1 });
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    expect(result.current.hasSaveError).toBe(true);

    // The civil date moves on: the screen loads the new day.
    await act(async () => {
      expect(
        draft.applyLoad(draft.startLoad(), createEmptyDayLogRecord("2026-03-15")),
      ).toEqual(createEmptyDayLogRecord("2026-03-15"));
      jest.advanceTimersByTime(500);
    });
    expect(onPersist).toHaveBeenCalledTimes(1);
    expect(result.current.hasSaveError).toBe(true);

    // An edit of the new day does not replace the one that failed.
    await edit({ mood: 5 }, "2026-03-15");
    await act(async () => {
      await result.current.saveNow();
    });
    expect(
      onPersist.mock.calls.slice(1).map(([saved]) => [saved.date, saved.scalars]),
    ).toEqual([
      [DAY, { mood: 1 }],
      ["2026-03-15", { mood: 5 }],
    ]);
    expect(result.current.status).toEqual({ message: labels.savedLabel, tone: "success" });
  });

  it("reports a flush that could not be stored and keeps the edit for the next one", async () => {
    const { edit, onPersist, result } = await renderAutosave({ onPersist: failOnce() });
    await edit({ mood: 2 });

    await act(async () => {
      await expect(result.current.flushPendingDraft()).resolves.toBe(false);
    });
    await act(async () => {
      await expect(result.current.flushPendingDraft()).resolves.toBe(true);
    });

    expect(onPersist).toHaveBeenCalledTimes(2);
    expect(onPersist.mock.calls[1]?.[0].scalars).toEqual({ mood: 2 });
    expect(result.current.hasSaveError).toBe(false);
  });

  it("does not flush true while a newer edit waits behind a running save", async () => {
    const first = createDeferred<DayLogSaveResult>();
    const { edit, onPersist, onSaved, result } = await renderAutosave({
      onPersist: jest
        .fn(saveOnto(createEmptyDayLogRecord(DAY)))
        .mockReturnValueOnce(first.promise),
    });
    await edit({ mood: 2 });
    await act(async () => {
      void result.current.saveNow();
    });
    await edit({ mood: 5 });
    let flushed: boolean | null = null;
    await act(async () => {
      void result.current.flushPendingDraft().then((value) => {
        flushed = value;
      });
    });
    expect(onPersist).toHaveBeenCalledTimes(1);
    expect(flushed).toBeNull();

    await act(async () => {
      first.resolve({ ok: true, record: createEmptyDayLogRecord(DAY) });
    });

    expect(flushed).toBe(true);
    expect(onPersist).toHaveBeenCalledTimes(2);
    expect(onPersist.mock.calls[1]?.[0].scalars).toEqual({ mood: 5 });
    // Only the last save reports success.
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ mood: 5 }),
      expect.any(Function),
    );
  });

  it("stores an edit whose pause ended during a save together with that save", async () => {
    jest.useFakeTimers();
    const first = createDeferred<DayLogSaveResult>();
    const { edit, onPersist, onSaved } = await renderAutosave({
      debounceMs: 5,
      onPersist: jest
        .fn(saveOnto(createEmptyDayLogRecord(DAY)))
        .mockReturnValueOnce(first.promise),
    });
    await edit({ mood: 2 });
    await act(async () => {
      jest.advanceTimersByTime(5);
    });
    await edit({ mood: 5 });
    await act(async () => {
      jest.advanceTimersByTime(5);
    });
    expect(onPersist).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.resolve({ ok: true, record: createEmptyDayLogRecord(DAY) });
    });
    expect(onPersist.mock.calls.map(([saved]) => saved.scalars)).toEqual([
      { mood: 2 },
      { mood: 5 },
    ]);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("leaves text still being typed when a save ends to its own pause", async () => {
    jest.useFakeTimers();
    const first = createDeferred<DayLogSaveResult>();
    const { edit, onPersist, onSaved, result } = await renderAutosave({
      debounceMs: 5,
      onPersist: jest
        .fn(saveOnto(createEmptyDayLogRecord(DAY)))
        .mockReturnValueOnce(first.promise),
    });
    await edit({ notes: "one" });
    await act(async () => {
      jest.advanceTimersByTime(5);
    });
    await edit({ notes: "one two" });
    await act(async () => {
      first.resolve({ ok: true, record: createEmptyDayLogRecord(DAY) });
    });
    expect(onPersist).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(result.current.isAutosaving).toBe(false);
    expect(result.current.status).toEqual({ message: labels.savingLabel, tone: "info" });

    await act(async () => {
      jest.advanceTimersByTime(5);
    });
    expect(onPersist.mock.calls[1]?.[0].scalars).toEqual({ notes: "one two" });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual({ message: labels.savedLabel, tone: "success" });
  });

  it("keeps the failure of a save that ended during the reload of an earlier one", async () => {
    const reload = createDeferred<void>();
    const { edit, result } = await renderAutosave({
      onPersist: jest
        .fn(saveOnto(createEmptyDayLogRecord(DAY)))
        .mockImplementationOnce(saveOnto(createEmptyDayLogRecord(DAY)))
        .mockResolvedValueOnce({ ok: false, reason: "failed" }),
      onSaved: jest.fn().mockReturnValueOnce(reload.promise),
    });
    await edit({ mood: 2 });
    await act(async () => {
      await result.current.flushPendingDraft();
    });
    await edit({ mood: 3 });
    await act(async () => {
      await expect(result.current.flushPendingDraft()).resolves.toBe(false);
    });
    expect(result.current.isAutosaving).toBe(true);

    await act(async () => {
      reload.resolve();
    });
    expect(result.current.isAutosaving).toBe(false);
    expect(result.current.hasSaveError).toBe(true);
    expect(result.current.status).toEqual({ message: labels.saveFailedLabel, tone: "error" });
  });

  it("shows the answer given for a save, and the plain label for a save that got none", async () => {
    const onSaved = jest
      .fn()
      .mockImplementationOnce(
        async (_record: DayLogRecord, answer: (text: string, tone: "info") => void) => {
          answer("Saved. Paused.", "info");
          throw new Error("share failed");
        },
      )
      .mockRejectedValueOnce(new Error("reload failed"));
    const { edit, result } = await renderAutosave({ onSaved });

    await edit({ mood: 2 });
    await act(async () => {
      await result.current.saveNow();
    });
    expect(result.current.status).toEqual({ message: "Saved. Paused.", tone: "info" });

    await edit({ mood: 3 });
    await act(async () => {
      await result.current.saveNow();
    });
    expect(result.current.status).toEqual({ message: labels.savedLabel, tone: "success" });
  });

  it("saves without a status while the labels are not loaded", async () => {
    const { edit, onPersist, result } = await renderAutosave({ labels: null });
    await edit({ mood: 2 });
    await act(async () => {
      await expect(result.current.flushPendingDraft()).resolves.toBe(true);
    });
    expect(onPersist).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBeNull();
  });

  it("does not bring back a day deleted while the screen was being left", async () => {
    const removal = createDeferred<boolean>();
    const { draft, edit, onPersist, result, unmount } = await renderAutosave();
    await edit({ mood: 3 });
    let deleted: Promise<boolean> | undefined;
    await act(async () => {
      deleted = result.current.deleteDay(DAY, () => removal.promise);
    });
    await unmount();
    removal.resolve(true);

    await expect(deleted).resolves.toBe(true);
    expect(draft.hasUnsaved()).toBe(false);
    expect(onPersist).not.toHaveBeenCalled();
  });

  it("saves an edit made while the reload of the previous save is still running", async () => {
    const reload = createDeferred<void>();
    const { edit, onPersist, result } = await renderAutosave({
      onSaved: jest.fn().mockReturnValueOnce(reload.promise),
    });
    await edit({ mood: 2 });
    await act(async () => {
      await result.current.flushPendingDraft();
    });
    await edit({ mood: 3 });
    await act(async () => {
      await expect(result.current.flushPendingDraft()).resolves.toBe(true);
    });
    expect(onPersist).toHaveBeenCalledTimes(2);

    await act(async () => {
      reload.resolve();
    });
    expect(result.current.status).toEqual({ message: labels.savedLabel, tone: "success" });
    expect(result.current.isAutosaving).toBe(false);
  });

  it("drops a day's draft once the day is deleted and holds saves until then", async () => {
    const removal = createDeferred<boolean>();
    const { edit, onPersist, result } = await renderAutosave({ debounceMs: 5 });
    await edit({ mood: 3 });

    let deleted: Promise<boolean> | undefined;
    await act(async () => {
      deleted = result.current.deleteDay(DAY, () => removal.promise);
      void result.current.flushPendingDraft();
    });
    expect(onPersist).not.toHaveBeenCalled();

    await act(async () => {
      removal.resolve(true);
      await expect(deleted).resolves.toBe(true);
    });
    await act(async () => {
      await result.current.flushPendingDraft();
    });
    expect(onPersist).not.toHaveBeenCalled();
    expect(result.current.status).toBeNull();
  });

  it("saves the draft after a delete that failed", async () => {
    const { edit, onPersist, result } = await renderAutosave({ debounceMs: 5 });
    await edit({ mood: 3 });
    await act(async () => {
      await expect(result.current.deleteDay(DAY, async () => false)).resolves.toBe(false);
    });
    await waitFor(() => expect(onPersist).toHaveBeenCalledTimes(1));
    expect(onPersist.mock.calls[0]?.[0].scalars).toEqual({ mood: 3 });
  });

  it.each<AppStateStatus>(["inactive", "background"])(
    "flushes the pending draft when the app goes %s",
    async (nextState) => {
      const handlers: ((state: AppStateStatus) => void)[] = [];
      jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
        handlers.push(handler as (state: AppStateStatus) => void);
        return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
      });
      const { edit, onPersist } = await renderAutosave();
      await edit({ mood: 3 });

      await act(async () => {
        handlers.forEach((handler) => handler("active"));
      });
      expect(onPersist).not.toHaveBeenCalled();
      await act(async () => {
        handlers.forEach((handler) => handler(nextState));
      });
      expect(onPersist).toHaveBeenCalledTimes(1);
    },
  );

  it("never writes a draft typed before the data was cleared", async () => {
    const { edit, onPersist, result, wipe } = await renderAutosave();
    await edit({ mood: 3 });
    wipe();
    await act(async () => {
      await expect(result.current.flushPendingDraft()).resolves.toBe(true);
    });
    expect(onPersist).not.toHaveBeenCalled();
  });

  it("lets go of an edit the storage refused because the data was cleared under it", async () => {
    const { edit, onPersist, onSaved, result } = await renderAutosave({
      onPersist: jest.fn().mockResolvedValue({ ok: false, reason: "data_cleared" }),
    });
    await edit({ mood: 3 });
    await act(async () => {
      await expect(result.current.flushPendingDraft()).resolves.toBe(true);
    });
    expect(onPersist).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(result.current.hasSaveError).toBe(false);
  });

  it("flushPendingDraft and saveNow are no-ops when nothing was edited", async () => {
    const { onPersist, result } = await renderAutosave();
    await act(async () => {
      await result.current.flushPendingDraft();
      await result.current.saveNow();
    });
    expect(onPersist).not.toHaveBeenCalled();
  });

  it("reports a flushed draft as written when the screen unmounts during the saved callback", async () => {
    const saved = createDeferred<void>();
    const { edit, onPersist, onSaved, result, unmount } = await renderAutosave({
      onSaved: jest.fn(() => saved.promise),
    });
    await edit({ mood: 3 });
    let flushed: Promise<boolean> | undefined;
    await act(async () => {
      flushed = result.current.flushPendingDraft();
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    await unmount();
    saved.resolve();

    await expect(flushed).resolves.toBe(true);
    expect(onPersist).toHaveBeenCalledTimes(1);
  });
});

describe("createDayLogDraft", () => {
  const row = createEmptyDayLogRecord(DAY);

  it("keeps newer text over a reload that began before it was saved", () => {
    const draft = createDayLogDraft(() => 0);
    draft.edit(row, { notes: "first" });
    const saved = draft.takeUnsaved(new Set())!;
    draft.markStored(DAY, saved.version);
    const reload = draft.startLoad();
    draft.edit(row, { notes: "first and second" });

    expect(draft.applyLoad(reload, { ...row, mood: 4, notes: "first" })).toEqual(
      expect.objectContaining({ mood: 4, notes: "first and second" }),
    );
    expect(draft.takeUnsaved(new Set())?.edit.scalars).toEqual({
      notes: "first and second",
    });
  });

  it("shows a stored edit until a load that contains it, then trusts the row", () => {
    const draft = createDayLogDraft(() => 0);
    const early = draft.startLoad();
    draft.edit(row, { mood: 3 });
    draft.markStored(DAY, draft.takeUnsaved(new Set())!.version);

    expect(draft.applyLoad(early, row)?.mood).toBe(3);
    expect(draft.applyLoad(draft.startLoad(), { ...row, mood: 5 })?.mood).toBe(5);
  });

  it("lets go of a day wiped while its save was running", () => {
    let epoch = 0;
    const draft = createDayLogDraft(() => epoch);
    draft.edit(row, { mood: 3 });
    const { version } = draft.takeUnsaved(new Set())!;
    epoch += 1;
    expect(draft.show(row)).toEqual(row);
    draft.markStored(DAY, version);

    draft.edit(row, { notes: "after the wipe" });
    expect(draft.takeUnsaved(new Set())?.edit.scalars).toEqual({ notes: "after the wipe" });
  });

  it("keeps what is typed after the delete of a day whose edits were all stored", () => {
    const draft = createDayLogDraft(() => 0);
    draft.edit(row, { mood: 3 });
    const { version } = draft.takeUnsaved(new Set())!;
    draft.markStored(DAY, version);
    draft.applyLoad(draft.startLoad(), { ...row, mood: 3 });

    const deletedVersion = draft.closeDay(DAY);
    expect(deletedVersion).toBe(version);
    draft.edit(row, { notes: "typed after" });
    draft.discard(DAY, deletedVersion);

    expect(draft.takeUnsaved(new Set())?.edit.scalars).toEqual({ notes: "typed after" });
  });

  it("shows nothing for a load overtaken by a later one", () => {
    const draft = createDayLogDraft(() => 0);
    const early = draft.startLoad();
    const late = draft.startLoad();
    expect(draft.applyLoad(late, row)).toEqual(row);
    expect(draft.applyLoad(early, row)).toBeNull();
  });

  it("keeps the space typed after a word when the reload brings the trimmed note", () => {
    const draft = createDayLogDraft(() => 0);
    draft.edit(row, { notes: "one " });
    draft.markStored(DAY, draft.takeUnsaved(new Set())!.version);

    expect(draft.applyLoad(draft.startLoad(), { ...row, notes: "one" })?.notes).toBe("one ");
    expect(draft.hasUnsaved()).toBe(false);
    expect(draft.applyLoad(draft.startLoad(), { ...row, notes: "other" })?.notes).toBe("other");
  });
});
