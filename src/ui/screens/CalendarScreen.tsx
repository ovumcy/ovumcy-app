import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import {
  createEmptyDayLogRecord,
  hasDayLogData,
  type DayLogRecord,
} from "../../models/day-log";
import type { CalendarPredictionNoticeKey } from "../../models/profile";
import { getCalendarCopy } from "../../i18n/calendar-copy";
import { getDashboardCopy } from "../../i18n/dashboard-copy";
import { getShellCopy } from "../../i18n/shell-copy";
import { appStorage } from "../../services/app-bootstrap-service";
import {
  loadCalendarScreenState,
  type LoadedCalendarState,
} from "../../services/calendar-view-service";
import { dismissCalendarPredictionNotice } from "../../services/calendar-notice-service";
import { loadManagedPremiumFeaturesForCurrentSession } from "../../services/managed-premium-features-service";
import { syncManagedPartnerSharedProjections } from "../../services/managed-partner-share-sync-service";
import type { LocalReminderScheduler } from "../../services/local-reminder-scheduler-contract";
import { syncLocalReminderSchedule } from "../../services/local-reminder-sync-service";
import {
  buildManualCycleStartViewData,
} from "../../services/manual-cycle-start-service";
import {
  buildClearEntryPrompt,
  clearDayLogEditorRecord,
  isMarkTooFarAhead,
  resolveBleedingSafetyHint,
  saveDayLogEdit,
} from "../../services/day-log-editor-service";
import { createPlatformLocalReminderScheduler } from "../../services/platform-local-reminder-scheduler";
import { formatLocalDate } from "../../services/profile-settings-policy";
import type { SyncSecretStore } from "../../security/sync-secret-store";
import type { PartnerShareSecretStore } from "../../security/partner-share-secret-store";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import { partnerShareSecretStore as defaultPartnerShareSecretStore } from "../../sync/app-partner-share-service";
import { syncSecretStore as defaultSyncSecretStore } from "../../sync/app-sync-service";
import type { ManagedCloudPremiumFeatures } from "../../sync/managed-cloud-api-client";
import { ScreenScaffold } from "../components/ScreenScaffold";
import { openConfirmation } from "../confirm/open-confirmation";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { confirmPeriodOff } from "./day-log/confirm-period-off";
import { createDayLogDraft } from "./day-log/day-log-draft";
import { runManualCycleStartAction } from "./day-log/run-manual-cycle-start-action";
import { useDayLogAutosave } from "./day-log/use-day-log-autosave";
import { useLocalCivilNow } from "./day-log/use-local-civil-now";
import { CalendarOverviewScreen } from "./CalendarOverviewScreen";
import { useQuickThemeToggle } from "./use-quick-theme-toggle";

type CalendarScreenProps = {
  autosaveDebounceMs?: number;
  storage?: LocalAppStorage;
  now?: Date;
  partnerShareSecretStore?: PartnerShareSecretStore;
  reminderScheduler?: LocalReminderScheduler;
  syncSecretStore?: SyncSecretStore;
};

type EditorStatusState = {
  message: string;
  tone: "success" | "error";
} | null;

type CalendarEditorMode = "view" | "edit";

function buildMonthAnchorDate(monthValue: string): string {
  return `${monthValue}-01`;
}

export function CalendarScreen({
  autosaveDebounceMs,
  storage = appStorage,
  now,
  partnerShareSecretStore = defaultPartnerShareSecretStore,
  reminderScheduler = createPlatformLocalReminderScheduler(),
  syncSecretStore = defaultSyncSecretStore,
}: CalendarScreenProps) {
  const { colors, language } = useAppPreferences();
  const { isDarkTheme, toggleTheme } = useQuickThemeToggle(storage);
  // The autosave hook below needs the date, and the rollover needs the
  // autosave flush and the current selection; the ref breaks that cycle.
  const rolloverRef = useRef<((previous: Date, next: Date) => Promise<void>) | null>(
    null,
  );
  const effectiveNow = useLocalCivilNow({
    now,
    onBeforeRollover: (previous, next) => rolloverRef.current?.(previous, next),
  });
  const [monthValue, setMonthValue] = useState(() =>
    formatLocalDate(effectiveNow).slice(0, 7),
  );
  const [selectedDate, setSelectedDate] = useState(() => formatLocalDate(effectiveNow));
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [state, setState] = useState<LoadedCalendarState | null>(null);
  const [status, setStatus] = useState<EditorStatusState>(null);
  const [editorMode, setEditorMode] = useState<CalendarEditorMode>("view");
  const [draft] = useState(() => createDayLogDraft(() => storage.readLocalDataEpoch()));
  // Session-scoped notice dismissals (dismissalScope: "session") live here and
  // are never persisted, so the notice returns on the next screen mount.
  const [sessionDismissedNoticeKey, setSessionDismissedNoticeKey] =
    useState<CalendarPredictionNoticeKey | null>(null);
  // Managed billing truth for the one premium gate this screen has
  // (`showAdvancedFertility`, the derived fertility summary), together with
  // the focus revision it was read at. It is resolved once per focus by the
  // focus effect below and reused by every local reload, so month and day
  // selection — and day-log saves — stay offline-only. `null` means "not
  // resolved yet": the first local load waits for it, so the day panel never
  // renders without a summary that a paying device immediately adds.
  // `revision` is what makes a return to the screen rebuild the local view, since the managed read can legitimately
  // answer with the very same features object (an account-less device gets a
  // shared constant back every time).
  const [premiumRead, setPremiumRead] = useState<{
    features: ManagedCloudPremiumFeatures;
    revision: number;
  } | null>(null);
  const shellCopy = getShellCopy(language);
  const dashboardCopy = getDashboardCopy(language);

  // Shows the stored day with the edits the load does not contain on top; a
  // load overtaken by a later one, or no longer wanted, shows nothing.
  const loadSelection = useCallback(async (isWanted: () => boolean = () => true) => {
    const token = draft.startLoad();
    const loadedState = await loadCalendarScreenState(
      storage,
      effectiveNow,
      monthValue,
      selectedDate,
      language,
      {
        showAdvancedFertility: premiumRead?.features.advancedFertility === true,
      },
    );
    const selectedRecord = isWanted()
      ? draft.applyLoad(token, loadedState.selectedRecord)
      : null;
    if (selectedRecord) {
      setState({ ...loadedState, selectedRecord });
      setIsLoading(false);
    }
    return loadedState;
  }, [draft, effectiveNow, language, monthValue, premiumRead, selectedDate, storage]);

  const refreshForActiveSelection = useCallback(async (options?: { syncReminders?: boolean }) => {
    const loadedState = await loadSelection();
    if (options?.syncReminders) {
      await syncLocalReminderSchedule(
        storage,
        reminderScheduler,
        loadedState.profile,
        {
          locale: language,
          // the injected instant only: without one the rebuild reads the
          // clock, so a screen open past midnight never plans from yesterday
          now,
        },
      );
    }
    return loadedState;
  }, [language, loadSelection, now, reminderScheduler, storage]);

  // Refresh-on-focus: the managed billing read is the only network round trip
  // this screen makes, so it is scoped to focus alone. The dependency list
  // holds nothing the user can change while the screen is focused — picking a
  // day or a month must never re-enter it.
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      void (async () => {
        // The day on screen is from the previous visit. It is reloaded at once
        // with the features already known: a note typed into the older copy
        // while the network answers would replace the newer one.
        setPremiumRead((current) =>
          current ? { ...current, revision: current.revision + 1 } : current,
        );
        const loadedFeatures = await loadManagedPremiumFeaturesForCurrentSession(
          storage,
          syncSecretStore,
        );
        if (!isMounted) {
          return;
        }

        setPremiumRead((current) => ({
          features: loadedFeatures,
          revision: (current?.revision ?? 0) + 1,
        }));
      })();

      return () => {
        isMounted = false;
      };
    }, [storage, syncSecretStore]),
  );

  // Selection-driven derivation, purely local: day-log reads plus view-data
  // assembly for the active month and day. Re-runs on every focus as well,
  // because `premiumRead` carries the focus revision.
  useEffect(() => {
    if (!premiumRead) {
      return;
    }

    let isMounted = true;
    void (async () => {
      await loadSelection(() => isMounted);
    })();

    return () => {
      isMounted = false;
    };
  }, [loadSelection, premiumRead]);

  const {
    deleteDay,
    flushPendingDraft,
    hasSaveError,
    isAutosaving,
    saveNow,
    scheduleSave,
    status: autosaveStatus,
  } = useDayLogAutosave({
    draft,
    labels: state
      ? {
          saveFailedLabel: state.editorViewData.actions.saveFailedLabel,
          savedLabel: state.editorViewData.actions.savedLabel,
          savingLabel: state.editorViewData.actions.savingLabel,
        }
      : null,
    onPersist: (edit) => saveDayLogEdit(storage, edit, effectiveNow),
    onSaved: async (record) => {
      await refreshForActiveSelection({ syncReminders: true });
      await syncManagedPartnerSharedProjections(
        storage,
        syncSecretStore,
        partnerShareSecretStore,
        effectiveNow,
        // A day emptied in the editor is a removal too.
        { entryRemoved: !hasDayLogData(record) },
      );
    },
    ...(autosaveDebounceMs !== undefined ? { debounceMs: autosaveDebounceMs } : {}),
  });

  // A draft is saved on its own date. A selection resting on the old today in
  // view mode follows the civil date; an open editor, and a day whose draft
  // could not be saved, keep their explicit date.
  useEffect(() => {
    rolloverRef.current = async (previous, next) => {
      const flushed = await flushPendingDraft();
      if (
        flushed &&
        editorMode === "view" &&
        selectedDate === formatLocalDate(previous)
      ) {
        const nextToday = formatLocalDate(next);
        setMonthValue(nextToday.slice(0, 7));
        setSelectedDate(nextToday);
      }
    };
  }, [editorMode, flushPendingDraft, selectedDate]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        void flushPendingDraft();
      };
    }, [flushPendingDraft]),
  );

  if (isLoading || !state) {
    return (
      <ScreenScaffold
        eyebrow={shellCopy.tabs.calendar}
        title={shellCopy.loading.calendarTitle}
        description={shellCopy.loading.calendarDescription}
      >
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator
            accessibilityLabel={shellCopy.loading.calendarTitle}
            accessibilityRole="progressbar"
            color={colors.accentText}
            size="large"
          />
        </View>
      </ScreenScaffold>
    );
  }

  const manualCycleStart = buildManualCycleStartViewData(
    state.profile,
    state.records,
    state.selectedRecord,
    effectiveNow,
    language,
    { predictionsSuppressed: state.predictionsSuppressed },
  );

  const handlePatch = async (updates: Partial<DayLogRecord>) => {
    const { selectedRecord } = state;
    setStatus(null);
    if (isMarkTooFarAhead(selectedRecord, updates, effectiveNow)) {
      setStatus({ message: getCalendarCopy(language).farFutureMarkRefused, tone: "error" });
      return;
    }
    if (updates.isPeriod === false && selectedRecord.isPeriod) {
      const answer = await confirmPeriodOff({
        cancelLabel: dashboardCopy.cancelAction,
        confirmPrompt: openConfirmation,
        date: selectedRecord.date,
        flushPendingDraft,
        locale: language,
        now: effectiveNow,
        storage,
      });
      if (answer === "failed") {
        setStatus({
          message: state.editorViewData.actions.saveFailedLabel,
          tone: "error",
        });
      }
      if (answer !== "confirmed") {
        return;
      }
    }

    draft.edit(selectedRecord, updates);
    scheduleSave();
    setState((current) =>
      current && { ...current, selectedRecord: draft.show(current.selectedRecord) },
    );
  };

  async function handleDelete() {
    if (!state) {
      return;
    }

    const persistedEntry = state.records.find(
      (record) => record.date === state.selectedRecord.date && hasDayLogData(record),
    );
    if (persistedEntry) {
      const confirmed = await openConfirmation(
        buildClearEntryPrompt(persistedEntry, state.editorViewData),
        state.editorViewData.actions.deleteLabel,
        dashboardCopy.cancelAction,
      );
      if (!confirmed) {
        return;
      }
    }

    setIsSaving(true);
    setStatus(null);

    const { date } = state.selectedRecord;
    const deleted = await deleteDay(
      date,
      async () => (await clearDayLogEditorRecord(storage, date, effectiveNow)).ok,
    );
    if (!deleted) {
      setStatus({
        message: state.editorViewData.actions.deleteFailedLabel,
        tone: "error",
      });
      setIsSaving(false);
      return;
    }

    setState((current) =>
      current && current.selectedRecord.date === date
        ? {
            ...current,
            selectedRecord: draft.show(createEmptyDayLogRecord(date)),
          }
        : current,
    );
    await refreshForActiveSelection({ syncReminders: true });
    await syncManagedPartnerSharedProjections(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      effectiveNow,
      { entryRemoved: true },
    );
    setEditorMode("view");
    setStatus({
      message: state.editorViewData.actions.deletedLabel,
      tone: "success",
    });
    setIsSaving(false);
  }

  async function handleManualCycleStart() {
    if (!state || !manualCycleStart) {
      return;
    }

    setIsSaving(true);
    setStatus(null);
    // The mark is made on the stored day, so what is typed on it goes in first.
    if (!(await flushPendingDraft())) {
      setIsSaving(false);
      return;
    }

    const result = await runManualCycleStartAction({
      cancelLabel: dashboardCopy.cancelAction,
      confirmPrompt: openConfirmation,
      date: state.selectedRecord.date,
      locale: language,
      manualCycleStart,
      now: effectiveNow,
      storage,
    });
    if (result === null) {
      setIsSaving(false);
      return;
    }

    if (!result.ok) {
      setStatus({
        message: result.errorMessage,
        tone: "error",
      });
      setIsSaving(false);
      return;
    }

    await refreshForActiveSelection({ syncReminders: true });
    await syncManagedPartnerSharedProjections(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      effectiveNow,
    );
    setEditorMode("view");
    setStatus({
      message: dashboardCopy.manualCycleStartSaved,
      tone: "success",
    });
    setIsSaving(false);
  }

  async function handleDismissPredictionNotice() {
    if (!state?.viewData.predictionNotice) {
      return;
    }

    const notice = state.viewData.predictionNotice;
    if (notice.dismissalScope === "session") {
      setSessionDismissedNoticeKey(notice.key);
      return;
    }

    await dismissCalendarPredictionNotice(storage, notice.key);
    await refreshForActiveSelection();
  }

  const visibleViewData =
    state.viewData.predictionNotice &&
    state.viewData.predictionNotice.key === sessionDismissedNoticeKey
      ? { ...state.viewData, predictionNotice: null }
      : state.viewData;

  return (
    <CalendarOverviewScreen
      bleedingSafetyHint={resolveBleedingSafetyHint(
        state.selectedRecord,
        state.records,
        language,
      )}
      entryExists={hasDayLogData(state.selectedRecord)}
      editorViewData={state.editorViewData}
      isDarkTheme={isDarkTheme}
      isEditing={editorMode === "edit"}
      isFutureDate={selectedDate > formatLocalDate(effectiveNow)}
      isSaving={isSaving || isAutosaving}
      manualCycleStart={manualCycleStart}
      onAddEntry={() => {
        setStatus(null);
        setEditorMode("edit");
      }}
      onCancelEdit={() => {
        setStatus(null);
        setEditorMode("view");
      }}
      onDelete={handleDelete}
      onDismissPredictionNotice={handleDismissPredictionNotice}
      onManualCycleStart={handleManualCycleStart}
      onNextMonth={async () => {
        if (!(await flushPendingDraft())) {
          return;
        }
        const nextMonthValue = state.viewData.nextMonthValue;
        setStatus(null);
        setEditorMode("view");
        setMonthValue(nextMonthValue);
        setSelectedDate(buildMonthAnchorDate(nextMonthValue));
      }}
      onPatch={(updates) => void handlePatch(updates)}
      onPrevMonth={async () => {
        if (!(await flushPendingDraft())) {
          return;
        }
        const prevMonthValue = state.viewData.prevMonthValue;
        setStatus(null);
        setEditorMode("view");
        setMonthValue(prevMonthValue);
        setSelectedDate(buildMonthAnchorDate(prevMonthValue));
      }}
      onSave={saveNow}
      onSelectDay={async (day) => {
        if (!(await flushPendingDraft())) {
          return;
        }
        setStatus(null);
        setSelectedDate(day.date);
        setEditorMode(day.openEditDirectly ? "edit" : "view");
      }}
      onStartEdit={() => {
        setStatus(null);
        setEditorMode("edit");
      }}
      onToday={async () => {
        if (!(await flushPendingDraft())) {
          return;
        }
        const today = formatLocalDate(effectiveNow);
        setStatus(null);
        setMonthValue(today.slice(0, 7));
        setSelectedDate(today);
        setEditorMode("view");
      }}
      onToggleTheme={toggleTheme}
      record={state.selectedRecord ?? createEmptyDayLogRecord(selectedDate)}
      showsSaveAction={hasSaveError}
      statusMessage={status?.message ?? autosaveStatus?.message ?? ""}
      statusTone={status?.tone ?? autosaveStatus?.tone}
      summaryViewData={state.selectedDaySummary}
      themeToggleLabel={dashboardCopy.darkThemeToggle}
      viewData={visibleViewData}
    />
  );
}
