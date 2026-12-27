import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { getKickCounterCopy } from "../../../i18n/kick-counter-copy";
import { getSettingsCopy } from "../../../i18n/settings-copy";
import { MAX_KICK_COUNT, type PregnancyRecord } from "../../../models/pregnancy";
import type { ProfileRecord } from "../../../models/profile";
import { appStorage } from "../../../services/app-bootstrap-service";
import {
  buildKickCounterViewData,
  deleteKickCountSession,
  finishKickCountSession,
  listPregnancyKickSessions,
} from "../../../services/kick-counter-service";
import type { LocalReminderScheduler } from "../../../services/local-reminder-scheduler-contract";
import {
  rebuildLocalReminderScheduleFromStorage,
  type LocalReminderSyncResult,
} from "../../../services/local-reminder-sync-service";
import { createPlatformLocalReminderScheduler } from "../../../services/platform-local-reminder-scheduler";
import { formatLocalDate } from "../../../services/profile-settings-policy";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { openConfirmation } from "../../confirm/open-confirmation";
import { ScreenScaffold } from "../../components/ScreenScaffold";
import { useAppPreferences } from "../../providers/AppPreferencesProvider";
import { useLocalCivilNow } from "../day-log/use-local-civil-now";
import { KickCounterFlowScreen } from "./KickCounterFlowScreen";
import { useAskBeforeLeaving } from "./use-ask-before-leaving";

type KickCounterScreenProps = {
  storage?: LocalAppStorage;
  now?: Date;
  reminderScheduler?: LocalReminderScheduler;
};

type LoadStatus = "loading" | "ready";
// The in-progress counting session. One value instead of separate
// phase/startedAt/tapCount states so "counting" and "has a start instant and
// at least one tap" cannot drift apart: a non-null session IS the counting
// phase, and its tapCount starts at 1 (the starting tap) by construction.
type CountingSession = { startedAt: Date; tapCount: number };
type StatusState = { message: string; tone: "success" | "info" | "error" } | null;
type ReminderStatusState = { message: string; tone: "info" | "error" } | null;

const ELAPSED_TICK_MS = 1000;

export function KickCounterScreen({
  storage = appStorage,
  now,
  reminderScheduler = createPlatformLocalReminderScheduler(),
}: KickCounterScreenProps) {
  const { colors, language } = useAppPreferences();
  const effectiveNow = useLocalCivilNow({ now });
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [activePregnancy, setActivePregnancy] = useState<PregnancyRecord | null>(
    null,
  );
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [sessions, setSessions] = useState<
    Awaited<ReturnType<LocalAppStorage["listKickSessions"]>>
  >([]);
  const [session, setSession] = useState<CountingSession | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<StatusState>(null);
  const [reminderStatus, setReminderStatus] = useState<ReminderStatusState>(null);
  const copy = getKickCounterCopy(language);
  // A count being saved is on its way to storage and needs no question.
  useAskBeforeLeaving(session !== null && !isSaving, copy.counter.discardConfirm);

  useEffect(() => {
    let isMounted = true;

    void (async () => {
      const [pregnancy, profileRecord] = await Promise.all([
        storage.readActivePregnancy(),
        storage.readProfileRecord(),
      ]);
      const sessionsResult = pregnancy
        ? await listPregnancyKickSessions(storage, pregnancy)
        : [];
      if (!isMounted) {
        return;
      }
      setActivePregnancy(pregnancy);
      setProfile(profileRecord);
      setSessions(sessionsResult);
      setLoadStatus("ready");
    })();

    return () => {
      isMounted = false;
    };
  }, [storage]);

  // Keyed to the start instant (a stable reference for the whole counting
  // session), not to `session` itself, so taps do not restart the interval.
  const sessionStartedAt = session ? session.startedAt : null;
  useEffect(() => {
    if (!sessionStartedAt) {
      return;
    }

    const interval = setInterval(() => {
      setElapsedMs(Date.now() - sessionStartedAt.getTime());
    }, ELAPSED_TICK_MS);

    return () => clearInterval(interval);
  }, [sessionStartedAt]);

  const viewData = useMemo(
    () =>
      buildKickCounterViewData(
        activePregnancy,
        formatLocalDate(effectiveNow),
        sessions,
        language,
      ),
    [activePregnancy, effectiveNow, language, sessions],
  );

  async function refreshSessions() {
    if (!activePregnancy) {
      setSessions([]);
      return;
    }
    setSessions(await listPregnancyKickSessions(storage, activePregnancy));
  }

  function resetSession() {
    setSession(null);
    setElapsedMs(0);
  }

  function handleTap() {
    if (!session) {
      setElapsedMs(0);
      setSession({ startedAt: new Date(), tapCount: 1 });
      return;
    }

    setSession({
      ...session,
      tapCount: Math.min(session.tapCount + 1, MAX_KICK_COUNT),
    });
  }

  async function handleFinish() {
    if (!session) {
      return;
    }

    setIsSaving(true);
    setStatus(null);

    const result = await finishKickCountSession(
      storage,
      { startedAt: session.startedAt, kickCount: session.tapCount },
      new Date(),
    );
    if (!result.ok) {
      setStatus({ message: copy.counter.saveFailedStatus, tone: "error" });
      setIsSaving(false);
      return;
    }

    resetSession();
    await refreshSessions();
    // The info tone stays on screen; a success hides itself after a moment.
    setStatus(
      result.shortened
        ? { message: copy.counter.savedAtLimitStatus, tone: "info" }
        : { message: copy.counter.savedStatus, tone: "success" },
    );
    setIsSaving(false);
  }

  async function handleDiscard() {
    if (!session) {
      return;
    }

    const confirmed = await openConfirmation(
      `${copy.counter.discardConfirm.title}\n\n${copy.counter.discardConfirm.body}`,
      copy.counter.discardConfirm.confirm,
      copy.counter.discardConfirm.cancel,
    );
    if (!confirmed) {
      return;
    }

    resetSession();
    setStatus(null);
  }

  async function handleDeleteSession(id: string) {
    const confirmed = await openConfirmation(
      `${copy.history.deleteConfirm.title}\n\n${copy.history.deleteConfirm.body}`,
      copy.history.deleteConfirm.confirm,
      copy.history.deleteConfirm.cancel,
    );
    if (!confirmed) {
      return;
    }

    const result = await deleteKickCountSession(storage, id);
    if (!result.ok) {
      setStatus({ message: copy.history.deleteFailedStatus, tone: "error" });
      return;
    }

    await refreshSessions();
    setStatus(null);
  }

  async function handleReminderToggle(value: boolean) {
    setReminderStatus(null);
    // Merged onto the stored profile (not the mount-time copy) so the toggle never
    // clobbers profile fields written elsewhere since this screen loaded.
    try {
      setProfile(
        await storage.updateProfileRecord((stored) => ({
          ...stored,
          kickCountReminderEnabled: value,
        })),
      );
    } catch {
      setReminderStatus({
        message: getSettingsCopy(language).reminders.errors.saveFailed,
        tone: "error",
      });
      return;
    }
    // The toggle is a plan input: schedule or cancel the kick reminder now,
    // not at some later unrelated save.
    const result = await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });
    if (value) {
      setReminderStatus(resolveReminderStatus(result));
    }
  }

  // Why a reminder that was just switched on will not come, or null when it will.
  function resolveReminderStatus(result: LocalReminderSyncResult): ReminderStatusState {
    const { permissionDenied, unavailable } = getSettingsCopy(language).reminders;
    switch (result) {
      case "permission_denied":
        return { message: permissionDenied, tone: "error" };
      case "failed":
        return { message: unavailable, tone: "error" };
      case "unavailable":
        return { message: unavailable, tone: "info" };
      default:
        return null;
    }
  }

  if (loadStatus === "loading") {
    return (
      <ScreenScaffold
        description={copy.counter.subtitle}
        eyebrow={copy.counter.title}
        title={copy.counter.title}
      >
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator color={colors.accentText} size="large" />
        </View>
      </ScreenScaffold>
    );
  }

  return (
    <KickCounterFlowScreen
      elapsedMinutes={Math.floor(elapsedMs / 60000)}
      isSaving={isSaving}
      language={language}
      onDeleteSession={handleDeleteSession}
      onDiscard={handleDiscard}
      onFinish={handleFinish}
      onReminderToggle={handleReminderToggle}
      onTap={handleTap}
      reminderEnabled={profile?.kickCountReminderEnabled === true}
      reminderStatus={reminderStatus}
      sessionPhase={session ? "counting" : "idle"}
      statusMessage={status?.message ?? ""}
      statusTone={status?.tone}
      tapCount={session ? session.tapCount : 0}
      viewData={viewData}
    />
  );
}
