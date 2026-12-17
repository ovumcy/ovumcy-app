import { useCallback, useEffect, useRef, useState } from "react";

import type { DayLogRecord } from "../../../models/day-log";

export const DAY_LOG_AUTOSAVE_DEBOUNCE_MS = 700;

type AutosaveDraft = {
  record: DayLogRecord;
  version: number;
};

type AutosaveLabels = {
  saveFailedLabel: string;
  savedLabel: string;
  savingLabel: string;
};

type PersistDayLogDraft = (
  record: DayLogRecord,
) => Promise<{ ok: true; record: DayLogRecord } | { ok: false }>;

type UseDayLogAutosaveOptions = {
  debounceMs?: number;
  // Bumped once per edit, in the same render as the edited `record`; a record
  // change without a bump is treated as a reload, not an edit.
  draftVersion: number;
  labels: AutosaveLabels | null;
  onPersist: PersistDayLogDraft;
  onSaved?: ((record: DayLogRecord) => Promise<void> | void) | undefined;
  record: DayLogRecord | null;
};

type AutosaveStatusState = {
  message: string;
  tone: "error" | "info" | "success";
} | null;

export function useDayLogAutosave({
  debounceMs = DAY_LOG_AUTOSAVE_DEBOUNCE_MS,
  draftVersion,
  labels,
  onPersist,
  onSaved,
  record,
}: UseDayLogAutosaveOptions) {
  const [hasSaveError, setHasSaveError] = useState(false);
  const [isAutosaving, setIsAutosaving] = useState(false);
  const [status, setStatus] = useState<AutosaveStatusState>(null);
  const isMountedRef = useRef(true);
  const isSavingRef = useRef(false);
  const lastSavedVersionRef = useRef(draftVersion);
  const latestDraftVersionRef = useRef(draftVersion);
  const latestLabelsRef = useRef(labels);
  const latestPersistRef = useRef(onPersist);
  // The last draft handed to the scheduler: a failed save stays here so an
  // explicit save or a flush retries the edit itself, not a record the
  // screen reloaded afterwards.
  const latestDraftRef = useRef<AutosaveDraft | null>(null);
  const latestSavedCallbackRef = useRef(onSaved);
  const pendingDraftRef = useRef<AutosaveDraft | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latestDraftVersionRef.current = draftVersion;
  }, [draftVersion]);

  useEffect(() => {
    latestLabelsRef.current = labels;
  }, [labels]);

  useEffect(() => {
    latestPersistRef.current = onPersist;
  }, [onPersist]);

  useEffect(() => {
    latestSavedCallbackRef.current = onSaved;
  }, [onSaved]);

  // Resolves false only when the persist itself failed; a draft queued
  // behind a running save is written on its own date when that save ends.
  const flushDraft = useCallback(async (draft: AutosaveDraft): Promise<boolean> => {
    const activeLabels = latestLabelsRef.current;
    if (!activeLabels || draft.version <= lastSavedVersionRef.current) {
      return true;
    }

    if (isSavingRef.current) {
      pendingDraftRef.current = draft;
      return true;
    }

    isSavingRef.current = true;
    if (isMountedRef.current) {
      setIsAutosaving(true);
      setStatus({
        message: activeLabels.savingLabel,
        tone: "info",
      });
    }

    try {
      const result = await latestPersistRef.current(draft.record);
      if (!isMountedRef.current) {
        return result.ok;
      }

      if (!result.ok) {
        setHasSaveError(true);
        setStatus({
          message: activeLabels.saveFailedLabel,
          tone: "error",
        });
        return false;
      }

      lastSavedVersionRef.current = draft.version;
      setHasSaveError(false);

      if (latestDraftVersionRef.current === draft.version) {
        await latestSavedCallbackRef.current?.(result.record);
        if (!isMountedRef.current) {
          return true;
        }

        setStatus({
          message: activeLabels.savedLabel,
          tone: "success",
        });
      }
      return true;
    } finally {
      isSavingRef.current = false;
      if (isMountedRef.current) {
        setIsAutosaving(false);
      }

      const pendingDraft = pendingDraftRef.current;
      pendingDraftRef.current = null;
      if (pendingDraft && pendingDraft.version > lastSavedVersionRef.current) {
        void flushDraft(pendingDraft);
      }
    }
  }, []);

  const scheduleDraft = useCallback((draft: AutosaveDraft) => {
    const activeLabels = latestLabelsRef.current;
    if (!activeLabels) {
      return;
    }

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    setHasSaveError(false);
    setStatus({
      message: activeLabels.savingLabel,
      tone: "info",
    });
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      void flushDraft(draft);
    }, debounceMs);
  }, [debounceMs, flushDraft]);

  useEffect(() => {
    if (!record || !latestLabelsRef.current) {
      return;
    }

    // A new record under an unchanged draft version is a reload (focus
    // refresh, civil-date rollover, another selected day), not an edit: it
    // must not replace the pending or failed draft, re-save the loaded data,
    // or clear a save error.
    if (
      draftVersion <= lastSavedVersionRef.current ||
      latestDraftRef.current?.version === draftVersion
    ) {
      return;
    }

    const draft = {
      record,
      version: draftVersion,
    };
    latestDraftRef.current = draft;
    scheduleDraft(draft);
  }, [draftVersion, record, scheduleDraft]);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      pendingDraftRef.current = null;
    };
  }, []);

  function resetAutosave(version = latestDraftVersionRef.current) {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    pendingDraftRef.current = null;
    latestDraftRef.current = null;
    lastSavedVersionRef.current = version;
    setHasSaveError(false);
    setStatus(null);
  }

  const flushPendingDraft = useCallback(async (): Promise<boolean> => {
    const draft = latestDraftRef.current;
    if (!draft) {
      return true;
    }

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    pendingDraftRef.current = null;
    return flushDraft(draft);
  }, [flushDraft]);

  // Drops the shown status without touching drafts: a queued save still runs.
  const clearStatus = useCallback(() => {
    setStatus(null);
  }, []);

  async function saveNow() {
    const draft = latestDraftRef.current;
    if (!draft) {
      return;
    }

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    await flushDraft(draft);
  }

  return {
    clearStatus,
    hasSaveError,
    isAutosaving,
    flushPendingDraft,
    resetAutosave,
    saveNow,
    status,
  };
}
