import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import type { DayLogRecord } from "../../../models/day-log";
import type { DayLogEdit } from "../../../services/day-log-edit-service";
import type { DayLogSaveResult } from "../../../services/day-log-editor-service";
import type { DayLogDraft } from "./day-log-draft";

export const DAY_LOG_AUTOSAVE_DEBOUNCE_MS = 700;

type AutosaveLabels = {
  saveFailedLabel: string;
  savedLabel: string;
  savingLabel: string;
};

type UseDayLogAutosaveOptions = {
  debounceMs?: number;
  draft: DayLogDraft;
  labels: AutosaveLabels | null;
  onPersist: (edit: DayLogEdit) => Promise<DayLogSaveResult>;
  // `answer` replaces savedLabel for this save, with a text that depends on the
  // days as stored now.
  onSaved?:
    | ((record: DayLogRecord, answer: AnswerToSave) => Promise<void> | void)
    | undefined;
};

type AnswerToSave = (message: string, tone?: "info" | "success") => void;

type AutosaveStatusState = {
  message: string;
  tone: "error" | "info" | "success";
} | null;

// Writes the draft: a pause in typing after each edit, at once when the screen
// is left, the app leaves the foreground or a caller flushes it. One save runs
// at a time and takes whatever is unsaved by then.
export function useDayLogAutosave({
  debounceMs = DAY_LOG_AUTOSAVE_DEBOUNCE_MS,
  draft,
  labels,
  onPersist,
  onSaved,
}: UseDayLogAutosaveOptions) {
  const [hasSaveError, setHasSaveError] = useState(false);
  const [isAutosaving, setIsAutosaving] = useState(false);
  const [status, setStatus] = useState<AutosaveStatusState>(null);
  const isMountedRef = useRef(true);
  const latestLabelsRef = useRef(labels);
  const latestPersistRef = useRef(onPersist);
  const latestSavedCallbackRef = useRef(onSaved);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef<Promise<boolean> | null>(null);
  // Set while a day is being deleted: a save that landed after the delete
  // would bring the day back.
  const holdRef = useRef<Promise<void> | null>(null);
  const followUpRef = useRef<Promise<void> | null>(null);
  const followUpRecordRef = useRef<DayLogRecord | null>(null);

  useEffect(() => {
    latestLabelsRef.current = labels;
  }, [labels]);

  useEffect(() => {
    latestPersistRef.current = onPersist;
  }, [onPersist]);

  useEffect(() => {
    latestSavedCallbackRef.current = onSaved;
  }, [onSaved]);

  const showStatus = useCallback(
    (label: keyof AutosaveLabels, tone: "error" | "info" | "success") => {
      const message = latestLabelsRef.current?.[label];
      if (message !== undefined) {
        setStatus({ message, tone });
      }
    },
    [],
  );

  const cancelScheduledSave = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  // The reload and the shares that follow a save. Kept apart from the save, so
  // a slow one never holds back the next edit or a flush.
  const followUp = useCallback(
    (record: DayLogRecord) => {
      followUpRecordRef.current = record;
      followUpRef.current ??= (async () => {
        let savedLabel: string | undefined;
        let savedTone: "info" | "success" = "success";
        const answer: AnswerToSave = (message, tone = "success") => {
          savedLabel = message;
          savedTone = tone;
        };
        while (followUpRecordRef.current) {
          const next = followUpRecordRef.current;
          followUpRecordRef.current = null;
          savedLabel = latestLabelsRef.current?.savedLabel;
          savedTone = "success";
          try {
            await latestSavedCallbackRef.current?.(next, answer);
          } catch {
            // The day is stored; the next load or save repeats the rest.
          }
        }
        followUpRef.current = null;
        if (!isMountedRef.current || saveRef.current) {
          return;
        }
        setIsAutosaving(false);
        if (savedLabel !== undefined && !draft.hasUnsaved()) {
          setStatus({ message: savedLabel, tone: savedTone });
        }
      })();
    },
    [draft],
  );

  // Resolves false when an edit could not be stored; it stays in the draft.
  const save = useCallback(async (): Promise<boolean> => {
    while (holdRef.current) {
      await holdRef.current;
    }
    if (saveRef.current) {
      return saveRef.current;
    }
    if (!draft.hasUnsaved()) {
      return true;
    }

    const run = (async () => {
      let savedRecord: DayLogRecord | null = null;
      const failedDates = new Set<string>();
      if (isMountedRef.current) {
        setIsAutosaving(true);
        showStatus("savingLabel", "info");
      }

      for (
        let unsaved = draft.takeUnsaved(failedDates);
        unsaved;
        // Text typed meanwhile waits for its own pause, unless a flush
        // cancelled it.
        unsaved = timeoutRef.current ? null : draft.takeUnsaved(failedDates)
      ) {
        const { edit, version } = unsaved;
        const result = await latestPersistRef.current(edit);
        if (result.ok) {
          draft.markStored(edit.date, version);
          savedRecord = result.record;
        } else if (result.reason === "data_cleared") {
          draft.discard(edit.date, version);
        } else {
          failedDates.add(edit.date);
        }
      }

      const failed = failedDates.size > 0;
      saveRef.current = null;
      if (isMountedRef.current) {
        setHasSaveError(failed);
        if (failed) {
          showStatus("saveFailedLabel", "error");
        }
        if (savedRecord && !timeoutRef.current) {
          followUp(savedRecord);
        } else if (!followUpRef.current) {
          setIsAutosaving(false);
        }
      }
      return !failed;
    })();
    saveRef.current = run;
    return run;
  }, [draft, followUp, showStatus]);

  const scheduleSave = useCallback(() => {
    cancelScheduledSave();
    setHasSaveError(false);
    showStatus("savingLabel", "info");
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      void save();
    }, debounceMs);
  }, [cancelScheduledSave, debounceMs, save, showStatus]);

  // Resolves true once nothing typed so far is only in memory.
  const flushPendingDraft = useCallback(async (): Promise<boolean> => {
    cancelScheduledSave();
    if (saveRef.current) {
      await saveRef.current;
    }
    do {
      cancelScheduledSave();
      if (!(await save())) {
        return false;
      }
    } while (draft.hasUnsaved());
    return true;
  }, [cancelScheduledSave, draft, save]);

  const saveNow = useCallback(async () => {
    await flushPendingDraft();
    await followUpRef.current;
  }, [flushPendingDraft]);

  // Runs a day's delete with saves held back, and lets the day's draft go only
  // once the day is deleted; after a failure it is saved as usual.
  const deleteDay = useCallback(
    async (date: DayLogRecord["date"], remove: () => Promise<boolean>): Promise<boolean> => {
      let release!: () => void;
      holdRef.current = new Promise<void>((resolve) => {
        release = resolve;
      });
      cancelScheduledSave();
      let removed = false;
      try {
        await saveRef.current;
        const version = draft.closeDay(date);
        removed = await remove();
        if (removed) {
          draft.discard(date, version);
        }
      } finally {
        holdRef.current = null;
        release();
        if (isMountedRef.current) {
          if (draft.hasUnsaved()) {
            scheduleSave();
          } else if (removed) {
            setHasSaveError(false);
            setStatus(null);
          }
        }
      }
      return removed;
    },
    [cancelScheduledSave, draft, scheduleSave],
  );

  // Drops the shown status without touching the draft: a queued save still runs.
  const clearStatus = useCallback(() => {
    setStatus(null);
  }, []);

  // The system may stop the app at any moment after it leaves the foreground.
  // Under app lock the screen stays mounted below the lock and its storage key
  // stays the same, so this writes only what was typed while it was open; a
  // draft older than a wipe or a restore is refused by the storage.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        void flushPendingDraft();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [flushPendingDraft]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelScheduledSave();
    };
  }, [cancelScheduledSave]);

  return {
    clearStatus,
    deleteDay,
    flushPendingDraft,
    hasSaveError,
    isAutosaving,
    saveNow,
    scheduleSave,
    status,
  };
}
