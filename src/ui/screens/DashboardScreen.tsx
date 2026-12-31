import type { PostpartumCycleReturnOfferViewData } from "../../services/postpartum-mode-service";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { buildCrisisSupportViewData } from "../../i18n/crisis-copy";
import { getDashboardCopy } from "../../i18n/dashboard-copy";
import { getPostpartumCopy } from "../../i18n/postpartum-copy";
import { getShellCopy } from "../../i18n/shell-copy";
import { appStorage } from "../../services/app-bootstrap-service";
import {
  formatLocalDate,
  sanitizeCrisisContactValues,
} from "../../services/profile-settings-policy";
import { loadManagedPremiumFeaturesForCurrentSession } from "../../services/managed-premium-features-service";
import { syncManagedPartnerSharedProjections } from "../../services/managed-partner-share-sync-service";
import {
  buildClearEntryPrompt,
  clearDayLogEditorRecord,
  resolveBleedingSafetyHint,
  saveDayLogEdit,
} from "../../services/day-log-editor-service";
import {
  loadDashboardScreenState,
  type JournalEntryDay,
  type LoadedDashboardState,
} from "../../services/dashboard-view-service";
import type { LocalReminderScheduler } from "../../services/local-reminder-scheduler-contract";
import { syncLocalReminderSchedule } from "../../services/local-reminder-sync-service";
import {
  acknowledgeUnreadableEntriesNotice,
  loadUnreadableEntriesNoticeMessage,
} from "../../services/unreadable-entries-notice-service";
import {
  buildManualCycleStartViewData,
} from "../../services/manual-cycle-start-service";
import { endPostpartum } from "../../services/postpartum-mode-service";
import { pushPartnerProjectionInBackground } from "./pregnancy/push-partner-projection-in-background";
import { isPregnancyPurchaseSupported } from "../../services/pregnancy-purchase-service";
import { createPlatformLocalReminderScheduler } from "../../services/platform-local-reminder-scheduler";
import {
  createEmptyDayLogRecord,
  hasDayLogData,
  type DayLogRecord,
} from "../../models/day-log";
import type { SyncSecretStore } from "../../security/sync-secret-store";
import type { PartnerShareSecretStore } from "../../security/partner-share-secret-store";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import { partnerShareSecretStore as defaultPartnerShareSecretStore } from "../../sync/app-partner-share-service";
import { syncSecretStore as defaultSyncSecretStore } from "../../sync/app-sync-service";
import { ScreenScaffold } from "../components/ScreenScaffold";
import { openConfirmation } from "../confirm/open-confirmation";
import {
  openPostpartumScreening,
  openPregnancyEnd,
} from "../navigation/route-intent";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { confirmPeriodOff } from "./day-log/confirm-period-off";
import { createDayLogDraft } from "./day-log/day-log-draft";
import { runManualCycleStartAction } from "./day-log/run-manual-cycle-start-action";
import { useDayLogAutosave } from "./day-log/use-day-log-autosave";
import { useLocalCivilNow } from "./day-log/use-local-civil-now";
import { DashboardOverviewScreen } from "./DashboardOverviewScreen";
import { useQuickThemeToggle } from "./use-quick-theme-toggle";
import { useLocalFirstPremium } from "./use-local-first-premium";

type DashboardScreenProps = {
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

export function DashboardScreen({
  autosaveDebounceMs,
  storage = appStorage,
  now,
  partnerShareSecretStore = defaultPartnerShareSecretStore,
  reminderScheduler = createPlatformLocalReminderScheduler(),
  syncSecretStore = defaultSyncSecretStore,
}: DashboardScreenProps) {
  const { colors, language } = useAppPreferences();
  const { isDarkTheme, toggleTheme } = useQuickThemeToggle(storage);
  const router = useRouter();
  // The autosave hook below needs the date, and the rollover needs the
  // autosave flush; the ref breaks that cycle.
  const flushBeforeRolloverRef = useRef<(() => Promise<unknown>) | null>(null);
  const effectiveNow = useLocalCivilNow({
    now,
    onBeforeRollover: async () => {
      await flushBeforeRolloverRef.current?.();
    },
  });
  // The journal card's day. Kept with the civil date it was chosen on, so a
  // choice made before midnight falls back to the new today instead of
  // silently shifting to the day that was "today" when it was made.
  const [entryChoice, setEntryChoice] = useState<{
    civilDate: string;
    day: JournalEntryDay;
  }>(() => ({ civilDate: formatLocalDate(effectiveNow), day: "today" }));
  const civilToday = formatLocalDate(effectiveNow);
  const entryDay: JournalEntryDay =
    entryChoice.day === "yesterday" && entryChoice.civilDate === civilToday
      ? "yesterday"
      : "today";
  // Any civil-date change, a clock set back included, drops the choice.
  if (entryChoice.civilDate !== civilToday) {
    setEntryChoice({ civilDate: civilToday, day: "today" });
  }
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [state, setState] = useState<LoadedDashboardState | null>(null);
  const [status, setStatus] = useState<EditorStatusState>(null);
  const [draft] = useState(() => createDayLogDraft(() => storage.readLocalDataEpoch()));
  // Cycle-return offer accept flow: disables the offer's
  // accept/keep row while the confirm-then-end round trip is in flight,
  // mirroring PregnancyEndScreen's isEndingPostpartum guard.
  const [isClosingPostpartum, setIsClosingPostpartum] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const shellCopy = getShellCopy(language);
  const dashboardCopy = getDashboardCopy(language);
  const postpartumCopy = getPostpartumCopy(language);

  const runLocalFirstPass = useLocalFirstPremium();

  const loadLocalFirst = useCallback(
    async () => {
      const { loaded } = await runLocalFirstPass({
        loadLocal: async (premiumFeatures) => {
          const token = draft.startLoad();
          const loadedState = await loadDashboardScreenState(storage, effectiveNow, language, {
            showAdvancedFertility: premiumFeatures.advancedFertility,
            entryDay,
          });
          return { loaded: loadedState, token };
        },
        loadPremium: () =>
          loadManagedPremiumFeaturesForCurrentSession(storage, syncSecretStore),
        apply: ({ loaded: loadedState, token }) => {
          // A load shows the stored day with the edits it does not contain on
          // top.
          const entry = draft.applyLoad(token, loadedState.entry);
          /* istanbul ignore else -- a pass overtaken by a later one never applies its load */
          if (entry) {
            setState({ ...loadedState, entry });
            setIsLoading(false);
          }
        },
      });
      return loaded;
    },
    [draft, effectiveNow, entryDay, language, runLocalFirstPass, storage, syncSecretStore],
  );

  const refresh = useCallback(async (options?: {
    onLoaded?: (loadedState: LoadedDashboardState) => void;
    syncReminders?: boolean;
  }) => {
    const loadedState = await loadLocalFirst();
    options?.onLoaded?.(loadedState);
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
  }, [language, loadLocalFirst, now, reminderScheduler, storage]);

  useFocusEffect(
    useCallback(() => {
      let isFocused = true;
      // After the load: its reads remove rows found unreadable since launch
      // and mark them, so the notice names them on this same visit.
      const showNotice = async () => {
        const message = await loadUnreadableEntriesNoticeMessage(storage, language);
        if (isFocused && message) {
          setNoticeMessage(message);
        }
      };
      // Only after a load that rendered the overview: the mark is cleared
      // once the message is set, and the loading screen has no banner.
      void loadLocalFirst().then(showNotice);
      return () => {
        isFocused = false;
      };
    }, [language, loadLocalFirst, storage]),
  );

  useEffect(() => {
    if (noticeMessage) {
      void acknowledgeUnreadableEntriesNotice(storage);
    }
  }, [noticeMessage, storage]);

  const {
    clearStatus: clearAutosaveStatus,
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
    onSaved: async (record, answer) => {
      await refresh({
        // Contextual day-save feedback (ovumcy-web day-feedback policy): the
        // generic "Saved" is replaced by the phase-aware message, including the
        // pregnancy-pause red-flag. Only a load made after the save knows it.
        onLoaded: ({ viewData }) => answer(viewData.daySaveMessage, viewData.daySaveTone),
        syncReminders: true,
      });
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

  useEffect(() => {
    flushBeforeRolloverRef.current = flushPendingDraft;
  }, [flushPendingDraft]);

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
        eyebrow={shellCopy.tabs.dashboard}
        title={shellCopy.loading.dashboardTitle}
        description={shellCopy.loading.dashboardDescription}
      >
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator
            accessibilityLabel={shellCopy.loading.dashboardTitle}
            accessibilityRole="progressbar"
            color={colors.accentText}
            size="large"
          />
        </View>
      </ScreenScaffold>
    );
  }

  // The pause note stays on the screen, but not past the pause it speaks of,
  // which a change in the calendar can end.
  const isOutdatedNote =
    autosaveStatus?.tone === "info" &&
    autosaveStatus.message !== state.editorViewData.actions.savingLabel &&
    autosaveStatus.message !== state.viewData.daySaveMessage;
  const shownStatus = status ?? (isOutdatedNote ? null : autosaveStatus);

  const manualCycleStart = buildManualCycleStartViewData(
    state.profile,
    state.historyRecords,
    state.entry,
    effectiveNow,
    language,
    {
      namesYesterday: true,
      predictionsSuppressed: state.predictionsSuppressed,
    },
  );

  // Crisis-support view-data for the postpartum support-resources row. Built
  // from copy + the owner's local profile contact only — NO premium/plan read,
  // so it stays available in read-only lapse states. The postpartum-mode service
  // owns the row labels/context; the container owns the personal-contact card so
  // the crisis contact never rides the postpartum view-data.
  const crisisSupport = buildCrisisSupportViewData(
    language,
    state.profile.crisisContactName,
    state.profile.crisisContactPhone,
  );

  async function handleSelectEntryDay(day: JournalEntryDay) {
    // The open draft is written on its own day before the card moves; a
    // failed write keeps the card, and its error, on that day.
    const flushed = await flushPendingDraft();
    if (!flushed) {
      return;
    }
    setStatus(null);
    clearAutosaveStatus();
    setEntryChoice({ civilDate: formatLocalDate(effectiveNow), day });
  }

  const handlePatch = async (updates: Partial<DayLogRecord>) => {
    const { entry } = state;
    setStatus(null);
    if (updates.isPeriod === false && entry.isPeriod) {
      const answer = await confirmPeriodOff({
        cancelLabel: dashboardCopy.cancelAction,
        confirmPrompt: openConfirmation,
        date: entry.date,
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

    draft.edit(entry, updates);
    scheduleSave();
    setState((current) =>
      current && { ...current, entry: draft.show(current.entry) },
    );
  };

  async function handleDelete() {
    if (!state) {
      return;
    }

    const persistedEntry = state.historyRecords.find(
      (record) => record.date === state.entry.date && hasDayLogData(record),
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

    const { date } = state.entry;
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
      current && current.entry.date === date
        ? {
            ...current,
            entry: draft.show(createEmptyDayLogRecord(date)),
          }
        : current,
    );
    await refresh({ syncReminders: true });
    await syncManagedPartnerSharedProjections(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      effectiveNow,
      { entryRemoved: true },
    );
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
      date: state.entry.date,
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

    await refresh({ syncReminders: true });
    await syncManagedPartnerSharedProjections(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      effectiveNow,
    );
    setStatus({
      message: dashboardCopy.manualCycleStartSaved,
      tone: "success",
    });
    setIsSaving(false);
  }

  // The pressed card hands its own offer view-data in, so the handler never
  // re-reads screen state (no stale-press race, no unreachable guard).
  async function handleAcceptCycleReturn(
    offer: PostpartumCycleReturnOfferViewData,
  ) {
    // Two-button confirm; a dismissal (backdrop/Back/cancel) keeps tracking --
    // openConfirmation resolves false for both, mirroring
    // PregnancyEndScreen.handleEndPostpartum's manual-end dialog.
    const confirmed = await openConfirmation(
      `${offer.confirmDialog.title}\n\n${offer.confirmDialog.body}`,
      offer.confirmDialog.confirmLabel,
      offer.confirmDialog.cancelLabel,
    );
    if (!confirmed) {
      return;
    }

    setIsClosingPostpartum(true);
    setStatus(null);

    const result = await endPostpartum(
      storage,
      { reason: "cycle_returned" },
      effectiveNow,
    );
    if (!result.ok) {
      setStatus({ message: postpartumCopy.status.endFailed, tone: "error" });
      setIsClosingPostpartum(false);
      return;
    }

    // Reloads readActivePostpartum() (now null) so the dashboard re-renders
    // in plain cycle mode with zero postpartum traces.
    await refresh({ syncReminders: true });
    pushPartnerProjectionInBackground(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      effectiveNow,
    );
    setIsClosingPostpartum(false);
  }

  async function handleSaveCrisisContact(contact: {
    name: string;
    phone: string;
  }) {
    // Merge ONLY the two crisis fields onto the latest profile (never clobber
    // other settings), normalized in the policy layer, then refresh so the row
    // re-renders with the saved contact. No premium/plan gate on this path.
    const sanitized = sanitizeCrisisContactValues(contact);
    await storage.updateProfileRecord((stored) => ({ ...stored, ...sanitized }));
    await refresh();
  }

  return (
    <DashboardOverviewScreen
      bleedingSafetyHint={resolveBleedingSafetyHint(
        state.entry,
        state.historyRecords,
        language,
      )}
      entryExists={hasDayLogData(state.entry)}
      entrySwitch={state.entrySwitch}
      onSelectEntryDay={(day) => void handleSelectEntryDay(day)}
      isSaving={isSaving || isAutosaving}
      onDelete={handleDelete}
      onManualCycleStart={handleManualCycleStart}
      onPatch={(updates) => void handlePatch(updates)}
      onSave={saveNow}
      isDarkTheme={isDarkTheme}
      onToggleTheme={toggleTheme}
      record={state.entry}
      showsSaveAction={hasSaveError}
      statusMessage={shownStatus?.message ?? ""}
      statusTone={shownStatus?.tone}
      noticeMessage={noticeMessage ?? ""}
      onDismissNotice={() => setNoticeMessage(null)}
      manualCycleStart={manualCycleStart}
      viewData={state.viewData}
      editorViewData={state.editorViewData}
      onStartPregnancyPress={() => router.push("/pregnancy-start")}
      // The only lock card on this dashboard is the pregnancy module's, and
      // the module is a one-time on-device unlock — not a tier of the cloud
      // subscription. It opens the one-time purchase screen; `Backup & sync`
      // is the wrong door: it would sell a plan that neither grants nor
      // revokes this module. A build with no store keeps the card
      // informational rather than offering an unlock that cannot succeed.
      onPremiumCTAPress={
        isPregnancyPurchaseSupported()
          ? () => router.push("/pregnancy-unlock")
          : undefined
      }
      onBirthPress={() => openPregnancyEnd(router, "birth")}
      onManagePregnancyPress={() => openPregnancyEnd(router)}
      onManagePostpartumPress={() => openPregnancyEnd(router)}
      onAcceptCycleReturn={handleAcceptCycleReturn}
      isAcceptingCycleReturn={isClosingPostpartum}
      onStartScreeningPress={() => openPostpartumScreening(router)}
      onOpenScreeningHistoryPress={() =>
        openPostpartumScreening(router, "history")
      }
      onKickCounterPress={() => router.push("/kick-counter")}
      onContractionTimerPress={() => router.push("/contraction-timer")}
      crisisSupport={crisisSupport}
      onSaveCrisisContact={handleSaveCrisisContact}
    />
  );
}
