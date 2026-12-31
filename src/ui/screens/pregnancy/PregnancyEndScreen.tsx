import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";

import { getPostpartumCopy } from "../../../i18n/postpartum-copy";
import { getPregnancyCopy } from "../../../i18n/pregnancy-copy";
import { getPregnancyEndCopy } from "../../../i18n/pregnancy-end-copy";
import { getScreeningCopy } from "../../../i18n/screening-copy";
import {
  resolveCurrentFeedingStatus,
  type FeedingStatus,
  type PostpartumRecord,
} from "../../../models/postpartum";
import {
  PREGNANCY_END_REASON_VALUES,
  type ModeOfDelivery,
  type PregnancyEndReason,
  type PregnancyRecord,
} from "../../../models/pregnancy";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import { appStorage } from "../../../services/app-bootstrap-service";
import type { LocalReminderScheduler } from "../../../services/local-reminder-scheduler-contract";
import { rebuildLocalReminderScheduleFromStorage } from "../../../services/local-reminder-sync-service";
import { createPlatformLocalReminderScheduler } from "../../../services/platform-local-reminder-scheduler";
import { loadPregnancyModuleOwned } from "../../../services/pregnancy-entitlement-service";
import { isPregnancyPurchaseSupported } from "../../../services/pregnancy-purchase-service";
import {
  deleteAllPostpartumData,
  endPostpartum,
  hasRecentEndedBirthPregnancy,
  POSTPARTUM_TRACKABLE_WEEKS_MAX,
  startPostpartumFromBirth,
  startPostpartumFromBirthDate,
  setPostpartumFeedingStatus,
  updatePostpartumBirthDetails,
  type StartPostpartumFromBirthDateErrorCode,
} from "../../../services/postpartum-mode-service";
import { deleteAllScreeningData } from "../../../services/screening-service";
import {
  buildPregnancyStartPreview,
  deleteAllPregnancyData,
  endPregnancy,
  isNextDueDateReached,
  resolveLatestEndWithoutBirth,
  updateEddForActivePregnancy,
  validatePregnancyEndDate,
  type PregnancyEndDateErrorCode,
  type UpdateEddErrorCode,
  type UpdateEddInput,
} from "../../../services/pregnancy-mode-service";
import { resolveBirthOptionVisible } from "../../../services/pregnancy-timeline-service";
import {
  formatLocalDate,
  sanitizeLocalDateInput,
} from "../../../services/profile-settings-policy";
import type { PartnerShareSecretStore } from "../../../security/partner-share-secret-store";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { partnerShareSecretStore as defaultPartnerShareSecretStore } from "../../../sync/app-partner-share-service";
import { syncSecretStore as defaultSyncSecretStore } from "../../../sync/app-sync-service";
import { pushPartnerProjectionInBackground } from "./push-partner-projection-in-background";
import { openConfirmation } from "../../confirm/open-confirmation";
import { openPostpartumScreening } from "../../navigation/route-intent";
import { useAppPreferences } from "../../providers/AppPreferencesProvider";
import { useLocalCivilNow } from "../day-log/use-local-civil-now";
import {
  PregnancyEndFlowScreen,
  type DirectPostpartumStart,
  type UpdateDueDateBasis,
} from "./PregnancyEndFlowScreen";
import { useAskBeforeLeaving } from "./use-ask-before-leaving";

type PregnancyEndScreenProps = {
  // Coarse intent from the route (?reason=birth). No health data rides the
  // param, and even this is tolerated missing — everything else is re-derived
  // from storage/service.
  reasonParam?: string | undefined;
  storage?: LocalAppStorage;
  now?: Date;
  // Postpartum-mode ownership gate. Starting postpartum — both the
  // after-birth offer and the manage-screen delayed start — is a module
  // new-start, gated by the same on-device ownership check as the
  // pregnancy-mode entry card. Rendering an existing postpartum record is
  // never gated (lapse posture mirrors pregnancy). Injectable so tests can
  // drive locked/unlocked directly.
  loadPostpartumUnlocked?: () => Promise<boolean>;
  // Whether this build can sell the one-time unlock; without a store the
  // locked birth-date start stays informational rather than pointing nowhere.
  isPurchaseSupported?: () => boolean;
  partnerShareSecretStore?: PartnerShareSecretStore;
  reminderScheduler?: LocalReminderScheduler;
  syncSecretStore?: SyncSecretStore;
};

function resolveInitialReason(
  value: string | undefined,
): PregnancyEndReason | null {
  return PREGNANCY_END_REASON_VALUES.includes(value as PregnancyEndReason)
    ? (value as PregnancyEndReason)
    : null;
}

export function PregnancyEndScreen({
  reasonParam,
  storage = appStorage,
  now,
  loadPostpartumUnlocked = loadPregnancyModuleOwned,
  isPurchaseSupported = isPregnancyPurchaseSupported,
  partnerShareSecretStore = defaultPartnerShareSecretStore,
  reminderScheduler = createPlatformLocalReminderScheduler(),
  syncSecretStore = defaultSyncSecretStore,
}: PregnancyEndScreenProps) {
  const router = useRouter();
  const { language } = useAppPreferences();
  const effectiveNow = useLocalCivilNow({ now });
  const [status, setStatus] = useState<"loading" | "ready">("loading");
  const [hasActive, setHasActive] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [endedWithoutBirth, setEndedWithoutBirth] = useState(false);
  // Defaults visible so nothing flashes hidden before the load resolves;
  // status stays "loading" until this is settled, so the default is never
  // actually rendered to the choice screen.
  const [birthOptionVisible, setBirthOptionVisible] = useState(true);
  const [reason, setReason] = useState<PregnancyEndReason | null>(() =>
    resolveInitialReason(reasonParam),
  );
  const [modeOfDelivery, setModeOfDelivery] = useState<ModeOfDelivery | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  // Update due date (clinician re-dating). The active record itself is
  // kept (not just the `hasActive` flag) so the row's step can prefill from
  // its current edd/basis; updateEddForActivePregnancy re-reads the active
  // record itself, so this copy is only ever used for prefill/display.
  const [activePregnancyRecord, setActivePregnancyRecord] =
    useState<PregnancyRecord | null>(null);
  const [updateDueDateActive, setUpdateDueDateActive] = useState(false);
  const [updateDueDateBasis, setUpdateDueDateBasis] =
    useState<UpdateDueDateBasis>("ultrasound");
  const [updateDueDateValue, setUpdateDueDateValue] = useState("");
  const [isUpdatingDueDate, setIsUpdatingDueDate] = useState(false);
  const [updateDueDateError, setUpdateDueDateError] = useState("");
  // Postpartum. `postpartumOfferActive` is the one-time after-birth offer
  // step; the manage flags drive the End / delayed-Start / Delete rows shown
  // only when no pregnancy is active.
  const [postpartumOfferActive, setPostpartumOfferActive] = useState(false);
  const [hasActivePostpartum, setHasActivePostpartum] = useState(false);
  const [hasPostpartumData, setHasPostpartumData] = useState(false);
  const [postpartumStartOfferVisible, setPostpartumStartOfferVisible] =
    useState(false);
  const [isStartingPostpartum, setIsStartingPostpartum] = useState(false);
  const [isEndingPostpartum, setIsEndingPostpartum] = useState(false);
  const [isDeletingPostpartum, setIsDeletingPostpartum] = useState(false);
  const [postpartumError, setPostpartumError] = useState("");
  const [postpartumDeleteError, setPostpartumDeleteError] = useState("");
  // Screening. A "Delete check-in data" row appears when any screening
  // response exists — its own device-auth + confirm delete, independent of the
  // postpartum delete (separate sensitive class, explicit consent per class).
  const [hasScreeningData, setHasScreeningData] = useState(false);
  const [isDeletingScreening, setIsDeletingScreening] = useState(false);
  const [screeningDeleteError, setScreeningDeleteError] = useState("");
  // End date shared by the birth / loss / other steps: today until one is typed.
  const [typedEndDate, setTypedEndDate] = useState<string | null>(null);
  const endDateValue = typedEndDate ?? formatLocalDate(effectiveNow);
  // Postpartum birth-details edit form.
  const [activePostpartumRecord, setActivePostpartumRecord] =
    useState<PostpartumRecord | null>(null);
  const [editBirthActive, setEditBirthActive] = useState(false);
  const [editBirthDate, setEditBirthDate] = useState("");
  const [editBirthMode, setEditBirthMode] = useState<ModeOfDelivery | null>(
    null,
  );
  const [editBirthError, setEditBirthError] = useState("");
  const [isSavingBirthEdit, setIsSavingBirthEdit] = useState(false);
  const [feedingError, setFeedingError] = useState("");
  const [isSavingFeeding, setIsSavingFeeding] = useState(false);
  // Postpartum start from a birth date alone (no pregnancy recorded here).
  const [directStartOffered, setDirectStartOffered] = useState(false);
  const [directStart, setDirectStart] = useState<DirectPostpartumStart>("closed");
  const [isCheckingDirectStart, setIsCheckingDirectStart] = useState(false);
  const [directStartDate, setDirectStartDate] = useState("");
  const [directStartMode, setDirectStartMode] = useState<ModeOfDelivery | null>(
    null,
  );
  const [directStartError, setDirectStartError] = useState("");
  const [isStartingDirect, setIsStartingDirect] = useState(false);
  const copy = getPregnancyEndCopy(language);
  const pregnancyCopy = getPregnancyCopy(language);
  const postpartumCopy = getPostpartumCopy(language);
  const screeningCopy = getScreeningCopy(language);
  const dueDatePrefill = resolveUpdateDueDatePrefill(activePregnancyRecord);
  const hasUnsavedInput =
    (reason !== null &&
      !postpartumOfferActive &&
      (endDateValue !== formatLocalDate(effectiveNow) || modeOfDelivery !== null)) ||
    (updateDueDateActive &&
      (updateDueDateBasis !== dueDatePrefill.basis ||
        updateDueDateValue !== dueDatePrefill.value)) ||
    (editBirthActive &&
      (editBirthDate !== activePostpartumRecord?.startedAt ||
        editBirthMode !== activePostpartumRecord.modeOfDelivery)) ||
    (directStart === "form" && (directStartDate !== "" || directStartMode !== null));
  // Each of these leaves the screen once it succeeds, with a form beside it still
  // open or not, and must not be stopped by the question.
  const isActing =
    isSaving ||
    isUpdatingDueDate ||
    isSavingBirthEdit ||
    isStartingDirect ||
    isEndingPostpartum ||
    isDeleting ||
    isDeletingPostpartum ||
    isDeletingScreening;
  useAskBeforeLeaving(hasUnsavedInput && !isActing, pregnancyCopy.leaveForm);

  useEffect(() => {
    let isMounted = true;

    void (async () => {
      // One batch derives every flag; the end/delete services re-read the
      // active record themselves, so the screen never threads records into
      // them.
      const [records, activePostpartum, postpartumRecords, screeningResponses] =
        await Promise.all([
          storage.listPregnancyRecords(),
          storage.readActivePostpartum(),
          storage.listPostpartumRecords(),
          storage.listScreeningResponses(),
        ]);
      if (!isMounted) {
        return;
      }
      const active = records.find((record) => record.status === "active") ?? null;
      // No active record: the birth choice is moot (this screen shows the
      // manage/empty state instead), so default visible rather than hidden.
      const visible = active
        ? resolveBirthOptionVisible(active.edd, formatLocalDate(effectiveNow))
        : true;

      // Delayed postpartum-start offer: only when nothing is active and a
      // recent ended-birth pregnancy exists (within the delayed-start window)
      // AND the module is owned — starting postpartum is a module new-start,
      // so a locked module blocks the delayed start just like the after-birth
      // offer. The unlock call runs only in that narrow state.
      const today = formatLocalDate(effectiveNow);
      let startOfferVisible = false;
      if (
        !active &&
        !activePostpartum &&
        hasRecentEndedBirthPregnancy(records, today)
      ) {
        startOfferVisible = await loadPostpartumUnlocked();
        if (!isMounted) {
          return;
        }
      }

      setHasActive(active !== null);
      setHasEnded(records.some((record) => record.status === "ended"));
      setBirthOptionVisible(visible);
      setActivePregnancyRecord(active);
      setHasActivePostpartum(activePostpartum !== null);
      setActivePostpartumRecord(activePostpartum);
      setHasPostpartumData(postpartumRecords.length > 0);
      setHasScreeningData(screeningResponses.length > 0);
      setPostpartumStartOfferVisible(startOfferVisible);
      // Otherwise, with nothing active, the owner may start from a birth date
      // alone; ownership is read only once that start is chosen. After an ending
      // without a birth it is not offered until a next pregnancy could be due.
      const endWithoutBirth = resolveLatestEndWithoutBirth(records, postpartumRecords);
      setEndedWithoutBirth(endWithoutBirth !== null);
      setDirectStartOffered(
        !active &&
          !activePostpartum &&
          !startOfferVisible &&
          (endWithoutBirth === null || isNextDueDateReached(endWithoutBirth, today)),
      );
      // A deep link's ?reason=birth pre-selects the birth step synchronously,
      // before this load resolves. If the gate turns out closed, fall back to
      // the choice screen -- never flash the congratulations card for a
      // below-threshold GA.
      setReason((current) => (current === "birth" && !visible ? null : current));
      setStatus("ready");
    })();

    return () => {
      isMounted = false;
    };
  }, [storage, effectiveNow, loadPostpartumUnlocked]);

  const currentUpdateInput = useMemo<UpdateEddInput>(
    () => ({ eddBasis: updateDueDateBasis, edd: updateDueDateValue }),
    [updateDueDateBasis, updateDueDateValue],
  );

  // Multiples: plural congratulations/mode-of-delivery copy is decided
  // off the ACTIVE record (already loaded for the update-due-date prefill),
  // never off a route param or any per-baby detail this screen doesn't have.
  const isMultiples = (activePregnancyRecord?.fetusCount ?? 1) >= 2;

  const updateDueDatePreview = useMemo(
    () => buildPregnancyStartPreview(currentUpdateInput, effectiveNow, language),
    [currentUpdateInput, effectiveNow, language],
  );

  function handleSelectReason(next: PregnancyEndReason) {
    setError("");
    setReason(next);
  }

  function handleBack() {
    // Return to the choice screen (does not leave the route).
    setError("");
    setReason(null);
  }

  function handleCancel() {
    router.back();
  }

  // The reason rides in from the step that rendered the confirm button (the
  // flow screen only offers Confirm inside a chosen reason's step), mirroring
  // the dashboard cycle-return offer's data-with-the-press contract.
  async function handleConfirmEnd(reason: PregnancyEndReason) {
    // The date is checked before the dialog so a typo never reaches the
    // irreversible confirm.
    const endDate = endDateValue.trim();
    const dateError = validatePregnancyEndDate(
      endDate,
      activePregnancyRecord,
      effectiveNow,
    );
    if (dateError) {
      setError(resolveEndDateError(dateError, copy));
      return;
    }

    const dialog =
      reason === "birth"
        ? copy.birth.dialog
        : reason === "loss"
          ? copy.loss.dialog
          : copy.other.dialog;

    // Two-button destructive confirm. openConfirmation resolves false for BOTH
    // the cancel button and a dismissal (backdrop/Back/Escape), so ending only
    // happens on an explicit accept — a dismissal always keeps tracking.
    const confirmed = await openConfirmation(
      `${dialog.title}\n\n${dialog.body}`,
      dialog.confirm,
      dialog.cancel,
    );
    if (!confirmed) {
      return;
    }

    setIsSaving(true);
    setError("");

    const result = await endPregnancy(
      storage,
      {
        reason,
        endedAt: endDate,
        // modeOfDelivery is only meaningful (and only offered) for a birth; the
        // service also forces it to null for other reasons as defense in depth.
        ...(reason === "birth" && modeOfDelivery ? { modeOfDelivery } : {}),
      },
      effectiveNow,
    );
    if (!result.ok) {
      setError(copy.status.endFailed);
      setIsSaving(false);
      return;
    }

    // Ending the record lifts the reminder suppression and stops kick counts.
    await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });
    pushPartnerProjectionInBackground(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
    );

    // After a confirmed BIRTH only (never loss/other — domain rule B8), offer
    // postpartum tracking, but only when the premium capability is unlocked
    // (starting postpartum is a premium new-start). Locked, or a loss/other
    // ending, goes straight to the dashboard exactly as before. The offer step
    // is reachable ONLY from this just-confirmed-birth path — a bare deep link
    // never sets postpartumOfferActive.
    if (reason === "birth") {
      const unlocked = await loadPostpartumUnlocked();
      if (unlocked) {
        setIsSaving(false);
        setPostpartumOfferActive(true);
        return;
      }
    }

    router.replace("/(tabs)/dashboard");
  }

  function handleEndDateChange(value: string) {
    setError("");
    setTypedEndDate(sanitizeLocalDateInput(value));
  }

  function handleEditBirthPress() {
    setEditBirthError("");
    // The edit row renders only while a postpartum record is active, and that
    // record is loaded in the same pass as the flag that shows the row.
    const record = activePostpartumRecord as PostpartumRecord;
    setEditBirthDate(record.startedAt);
    setEditBirthMode(record.modeOfDelivery);
    setEditBirthActive(true);
  }

  function handleEditBirthDateChange(value: string) {
    setEditBirthError("");
    setEditBirthDate(sanitizeLocalDateInput(value));
  }

  function handleCancelBirthEdit() {
    setEditBirthError("");
    setEditBirthActive(false);
  }

  // Editing already-logged birth details is not new entry, so no module
  // ownership check runs here.
  async function handleSaveBirthEdit() {
    setEditBirthError("");
    setIsSavingBirthEdit(true);

    const result = await updatePostpartumBirthDetails(
      storage,
      { startedAt: editBirthDate, modeOfDelivery: editBirthMode },
      effectiveNow,
    );
    if (!result.ok) {
      setEditBirthError(
        result.errorCode === "no_active_postpartum" ||
          result.errorCode === "save_failed"
          ? postpartumCopy.manage.editFailed
          : resolveEndDateError(result.errorCode, copy),
      );
      setIsSavingBirthEdit(false);
      return;
    }

    // The birth date feeds the postpartum-derived reminders and the partner
    // projection, so both are refreshed like the other handlers.
    await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });
    pushPartnerProjectionInBackground(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
    );

    router.replace("/(tabs)/dashboard");
  }

  // Logging inside an already-started postpartum record is not new entry, so
  // no module ownership check runs here. The feeding status never reaches the
  // partner projection or reminders, so neither is refreshed.
  async function handleFeedingStatusSelect(status: FeedingStatus) {
    setFeedingError("");
    setIsSavingFeeding(true);
    const result = await setPostpartumFeedingStatus(
      storage,
      status,
      effectiveNow,
    );
    if (result.ok) {
      setActivePostpartumRecord(result.record);
    } else {
      setFeedingError(postpartumCopy.manage.feeding.saveFailed);
    }
    setIsSavingFeeding(false);
  }

  async function handleStartPostpartum() {
    setPostpartumError("");
    setIsStartingPostpartum(true);

    const result = await startPostpartumFromBirth(storage, {
      now: effectiveNow,
    });
    if (!result.ok) {
      setPostpartumError(postpartumCopy.status.startFailed);
      setIsStartingPostpartum(false);
      return;
    }

    // An active postpartum suppresses predictions until the first cycle after
    // birth (cycle-postpartum-gate), so reminders and the partner projection
    // follow every postpartum status change.
    await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });
    pushPartnerProjectionInBackground(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
    );

    router.replace("/(tabs)/dashboard");
  }

  // Starting from a birth date is a module new-start: ownership is read when
  // the owner chooses it (fail-closed), never on load.
  async function handleDirectStartPress() {
    setDirectStartError("");
    setDirectStartDate("");
    setDirectStartMode(null);
    setIsCheckingDirectStart(true);
    const owned = await loadPostpartumUnlocked().catch(() => false);
    setIsCheckingDirectStart(false);
    setDirectStart(owned ? "form" : "locked");
  }

  function handleDirectStartDateChange(value: string) {
    setDirectStartError("");
    setDirectStartDate(sanitizeLocalDateInput(value));
  }

  function handleCancelDirectStart() {
    setDirectStartError("");
    setDirectStart("closed");
  }

  async function handleConfirmDirectStart() {
    setDirectStartError("");
    setIsStartingDirect(true);

    const result = await startPostpartumFromBirthDate(
      storage,
      { birthDate: directStartDate, modeOfDelivery: directStartMode },
      effectiveNow,
    );
    if (!result.ok) {
      setDirectStartError(
        resolveDirectStartError(result.errorCode, copy, postpartumCopy),
      );
      setIsStartingDirect(false);
      return;
    }

    // An active postpartum suppresses predictions until the first cycle after
    // birth, so reminders and the partner projection follow the new record.
    await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });
    pushPartnerProjectionInBackground(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
    );

    router.replace("/(tabs)/dashboard");
  }

  // As on the pregnancy start screen, `replace` keeps a stale locked copy of
  // this screen off the stack behind the unlock screen.
  function handleUnlockPress() {
    router.replace("/pregnancy-unlock");
  }

  // Reading saved check-ins is never gated by an active record or ownership.
  function handleOpenScreeningHistory() {
    openPostpartumScreening(router, "history");
  }

  function handleDeclinePostpartum() {
    // "Not now": leave no postpartum record, go to the dashboard exactly as a
    // birth ending did before the offer existed.
    router.replace("/(tabs)/dashboard");
  }

  async function handleEndPostpartum() {
    // Two-button destructive confirm; a dismissal keeps tracking (openConfirmation
    // resolves false for both cancel and dismissal).
    const confirmed = await openConfirmation(
      `${postpartumCopy.manage.endDialog.title}\n\n${postpartumCopy.manage.endDialog.body}`,
      postpartumCopy.manage.endDialog.confirm,
      postpartumCopy.manage.endDialog.cancel,
    );
    if (!confirmed) {
      return;
    }

    setPostpartumError("");
    setIsEndingPostpartum(true);

    const result = await endPostpartum(
      storage,
      { reason: "manual" },
      effectiveNow,
    );
    if (!result.ok) {
      setPostpartumError(postpartumCopy.status.endFailed);
      setIsEndingPostpartum(false);
      return;
    }

    await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });
    pushPartnerProjectionInBackground(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
    );

    router.replace("/(tabs)/dashboard");
  }

  async function handleDeletePostpartum() {
    setPostpartumDeleteError("");

    // Destructive hard delete: device-auth gate first, then an explicit confirm
    // dialog — the same pattern as the pregnancy delete, but its own action
    // clearing only postpartum data.
    const challenge = await requestSensitiveActionChallenge(
      postpartumCopy.delete.deviceAuthPrompt,
      { allowWebBypass: true },
    );
    if (!challenge.ok) {
      if (challenge.reason === "unavailable") {
        setPostpartumDeleteError(postpartumCopy.delete.status.deviceAuthUnavailable);
      } else if (challenge.reason === "failed") {
        setPostpartumDeleteError(postpartumCopy.delete.status.deviceAuthFailed);
      }
      return;
    }

    const confirmed = await openConfirmation(
      `${postpartumCopy.delete.dialog.title}\n\n${postpartumCopy.delete.dialog.body}`,
      postpartumCopy.delete.dialog.confirm,
      postpartumCopy.delete.dialog.cancel,
    );
    if (!confirmed) {
      return;
    }

    setIsDeletingPostpartum(true);
    const result = await deleteAllPostpartumData(storage);
    if (!result.ok) {
      setPostpartumDeleteError(postpartumCopy.delete.status.failed);
      setIsDeletingPostpartum(false);
      return;
    }

    await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });
    pushPartnerProjectionInBackground(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
    );

    router.back();
  }

  async function handleDeleteScreening() {
    setScreeningDeleteError("");

    // Destructive hard delete of the screening data class: device-auth gate
    // first, then an explicit confirm dialog — the SAME pattern as the
    // pregnancy/postpartum deletes, but its own action removing only screening
    // data (never coupled to the postpartum delete — separate sensitive class).
    const challenge = await requestSensitiveActionChallenge(
      screeningCopy.delete.deviceAuthPrompt,
      { allowWebBypass: true },
    );
    if (!challenge.ok) {
      if (challenge.reason === "unavailable") {
        setScreeningDeleteError(
          screeningCopy.delete.status.deviceAuthUnavailable,
        );
      } else if (challenge.reason === "failed") {
        setScreeningDeleteError(screeningCopy.delete.status.deviceAuthFailed);
      }
      return;
    }

    const confirmed = await openConfirmation(
      `${screeningCopy.delete.dialog.title}\n\n${screeningCopy.delete.dialog.body}`,
      screeningCopy.delete.dialog.confirm,
      screeningCopy.delete.dialog.cancel,
    );
    if (!confirmed) {
      return;
    }

    setIsDeletingScreening(true);
    const result = await deleteAllScreeningData(storage);
    if (!result.ok) {
      setScreeningDeleteError(screeningCopy.delete.status.failed);
      setIsDeletingScreening(false);
      return;
    }

    router.back();
  }

  function handleUpdateDueDatePress() {
    setUpdateDueDateError("");
    const prefill = resolveUpdateDueDatePrefill(activePregnancyRecord);
    setUpdateDueDateBasis(prefill.basis);
    setUpdateDueDateValue(prefill.value);
    setUpdateDueDateActive(true);
  }

  function handleUpdateDueDateBasisSelect(value: UpdateDueDateBasis) {
    setUpdateDueDateError("");
    setUpdateDueDateBasis(value);
  }

  function handleUpdateDueDateChange(value: string) {
    setUpdateDueDateError("");
    setUpdateDueDateValue(sanitizeLocalDateInput(value));
  }

  function handleCancelUpdateDueDate() {
    setUpdateDueDateError("");
    setUpdateDueDateActive(false);
  }

  async function handleConfirmUpdateDueDate() {
    setIsUpdatingDueDate(true);
    setUpdateDueDateError("");

    const result = await updateEddForActivePregnancy(
      storage,
      currentUpdateInput,
      effectiveNow,
    );
    if (!result.ok) {
      setUpdateDueDateError(resolveUpdateEddError(result.errorCode, pregnancyCopy));
      setIsUpdatingDueDate(false);
      return;
    }

    // A new due date moves the gestational week the kick reminder starts at.
    await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });

    // Success-free (no celebratory copy) -- the dashboard simply renders the
    // updated W+D, same direct navigation as startPregnancy/endPregnancy.
    router.replace("/(tabs)/dashboard");
  }

  async function handleDelete() {
    setDeleteError("");

    // Destructive hard delete: device-auth gate first, then an explicit confirm
    // dialog — mirroring the settings/account danger-zone flows.
    const challenge = await requestSensitiveActionChallenge(
      copy.delete.deviceAuthPrompt,
      { allowWebBypass: true },
    );
    if (!challenge.ok) {
      if (challenge.reason === "unavailable") {
        setDeleteError(copy.delete.status.deviceAuthUnavailable);
      } else if (challenge.reason === "failed") {
        setDeleteError(copy.delete.status.deviceAuthFailed);
      }
      return;
    }

    const confirmed = await openConfirmation(
      `${copy.delete.dialog.title}\n\n${copy.delete.dialog.body}`,
      copy.delete.dialog.confirm,
      copy.delete.dialog.cancel,
    );
    if (!confirmed) {
      return;
    }

    setIsDeleting(true);
    const result = await deleteAllPregnancyData(storage);
    if (!result.ok) {
      setDeleteError(copy.delete.status.failed);
      setIsDeleting(false);
      return;
    }

    // Deleting an active record lifts the reminder suppression it applied.
    await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler, {
      now,
    });
    pushPartnerProjectionInBackground(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
    );
    router.back();
  }

  return (
    <PregnancyEndFlowScreen
      birthOptionVisible={birthOptionVisible}
      deleteError={deleteError}
      error={error}
      hasActivePregnancy={hasActive}
      hasEndedRecords={hasEnded}
      endedWithoutBirth={endedWithoutBirth}
      isDeleting={isDeleting}
      isMultiples={isMultiples}
      isSaving={isSaving}
      isUpdatingDueDate={isUpdatingDueDate}
      language={language}
      modeOfDelivery={modeOfDelivery}
      onBack={handleBack}
      onCancel={handleCancel}
      onCancelUpdateDueDate={handleCancelUpdateDueDate}
      onConfirmEnd={handleConfirmEnd}
      onConfirmUpdateDueDate={handleConfirmUpdateDueDate}
      onDeletePress={handleDelete}
      onSelectModeOfDelivery={setModeOfDelivery}
      onSelectReason={handleSelectReason}
      onUpdateDueDateBasisSelect={handleUpdateDueDateBasisSelect}
      onUpdateDueDateChange={handleUpdateDueDateChange}
      onUpdateDueDatePress={handleUpdateDueDatePress}
      reason={reason}
      status={status}
      updateDueDateActive={updateDueDateActive}
      updateDueDateBasis={updateDueDateBasis}
      updateDueDateError={updateDueDateError}
      updateDueDatePreview={updateDueDatePreview}
      updateDueDateValue={updateDueDateValue}
      postpartumOfferActive={postpartumOfferActive}
      hasActivePostpartum={hasActivePostpartum}
      hasPostpartumData={hasPostpartumData}
      postpartumStartOfferVisible={postpartumStartOfferVisible}
      isStartingPostpartum={isStartingPostpartum}
      isEndingPostpartum={isEndingPostpartum}
      isDeletingPostpartum={isDeletingPostpartum}
      postpartumError={postpartumError}
      postpartumDeleteError={postpartumDeleteError}
      onStartPostpartum={handleStartPostpartum}
      onDeclinePostpartum={handleDeclinePostpartum}
      onEndPostpartum={handleEndPostpartum}
      onDeletePostpartum={handleDeletePostpartum}
      hasScreeningData={hasScreeningData}
      isDeletingScreening={isDeletingScreening}
      screeningDeleteError={screeningDeleteError}
      onDeleteScreening={handleDeleteScreening}
      endDateValue={endDateValue}
      onEndDateChange={handleEndDateChange}
      editBirthActive={editBirthActive}
      editBirthDate={editBirthDate}
      editBirthMode={editBirthMode}
      editBirthError={editBirthError}
      isSavingBirthEdit={isSavingBirthEdit}
      onEditBirthPress={handleEditBirthPress}
      onEditBirthDateChange={handleEditBirthDateChange}
      onEditBirthModeSelect={setEditBirthMode}
      onSaveBirthEdit={handleSaveBirthEdit}
      onCancelBirthEdit={handleCancelBirthEdit}
      feedingStatus={
        activePostpartumRecord
          ? resolveCurrentFeedingStatus(activePostpartumRecord)
          : null
      }
      feedingError={feedingError}
      isSavingFeeding={isSavingFeeding}
      onFeedingStatusSelect={handleFeedingStatusSelect}
      directStartOffered={directStartOffered}
      directStart={directStart}
      isCheckingDirectStart={isCheckingDirectStart}
      directStartDate={directStartDate}
      directStartMode={directStartMode}
      directStartError={directStartError}
      isStartingDirect={isStartingDirect}
      onDirectStartPress={handleDirectStartPress}
      onDirectStartDateChange={handleDirectStartDateChange}
      onDirectStartModeSelect={setDirectStartMode}
      onConfirmDirectStart={handleConfirmDirectStart}
      onCancelDirectStart={handleCancelDirectStart}
      onUnlockPress={isPurchaseSupported() ? handleUnlockPress : undefined}
      onOpenScreeningHistory={handleOpenScreeningHistory}
    />
  );
}

export function resolveDirectStartError(
  code: StartPostpartumFromBirthDateErrorCode,
  copy: ReturnType<typeof getPregnancyEndCopy>,
  postpartumCopy: ReturnType<typeof getPostpartumCopy>,
): string {
  switch (code) {
    case "missing_date":
    case "invalid_date":
    case "future":
    case "before_start":
      return resolveEndDateError(code, copy);
    case "outside_window":
      return postpartumCopy.manage.directStartOutsideWindow(
        POSTPARTUM_TRACKABLE_WEEKS_MAX,
      );
    case "active_pregnancy_exists":
    case "active_postpartum_exists":
    case "save_failed":
      return postpartumCopy.status.startFailed;
  }
}

// Prefills the update-due-date step from the currently active record so it
// edits the current value rather than opening blank. "lmp" is never offered
// there (see UpdateDueDateBasis), so a record that was originally LMP-based
// falls back to "ultrasound" as a reasonable default starting toggle; a null
// record (the row is only rendered while a pregnancy is active, so this is
// the defensive shape) opens the blank ultrasound form.
export function resolveUpdateDueDatePrefill(record: PregnancyRecord | null): {
  basis: UpdateDueDateBasis;
  value: string;
} {
  return {
    basis: record && record.eddBasis !== "lmp" ? record.eddBasis : "ultrasound",
    value: record ? record.edd : "",
  };
}

// Maps each end-date validation code to its message.
export function resolveEndDateError(
  code: PregnancyEndDateErrorCode,
  copy: ReturnType<typeof getPregnancyEndCopy>,
): string {
  switch (code) {
    case "missing_date":
      return copy.endDate.errors.missingDate;
    case "invalid_date":
      return copy.endDate.errors.invalidDate;
    case "future":
      return copy.endDate.errors.future;
    case "before_start":
      return copy.endDate.errors.beforeStart;
  }
}

// Maps every service error code to its wizard copy. Exported so the mapping
// stays pinned code-by-code: the single-step form's own gates keep most codes
// from ever surfacing through the screen (updateEddForActivePregnancy
// re-validates as defense in depth).
export function resolveUpdateEddError(
  code: UpdateEddErrorCode,
  pregnancyCopy: ReturnType<typeof getPregnancyCopy>,
): string {
  switch (code) {
    case "no_active_pregnancy":
      return pregnancyCopy.wizard.validation.saveFailed;
    case "missing_date":
      return pregnancyCopy.wizard.validation.missingDate;
    case "invalid_date":
      return pregnancyCopy.wizard.validation.invalidDate;
    case "out_of_range":
      return pregnancyCopy.wizard.validation.outOfRange;
    case "save_failed":
      return pregnancyCopy.wizard.validation.saveFailed;
  }
}
