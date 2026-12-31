import * as Linking from "expo-linking";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigation } from "expo-router/react-navigation";

import { selectAccountChangeRecoveryCopy } from "../../../i18n/account-change-recovery-copy";
import { getShellCopy } from "../../../i18n/shell-copy";
import { getPartnerCopy } from "../../../i18n/partner-copy";
import { appStorage, readHasCompletedOnboarding } from "../../../services/app-bootstrap-service";
import {
  buildBackupSyncDirtyState,
  hasSameSyncTarget,
  keepUnsavedSyncDraft,
  revertBackupSyncDraftState,
  type BackupSyncErrorScope,
} from "../../../services/backup-sync-view-service";
import {
  hasCurrentDataSharingConsent,
  recordDataSharingConsent,
} from "../../../services/data-sharing-consent-service";
import { loadManagedPartnerAccess } from "../../../services/managed-partner-access-service";
import type { DataSharingConsentPurpose } from "../../../sync/sync-contract";
import {
  listManagedPartnerGrantsNeedingReshare,
  reconcileManagedPartnerShareKeys,
} from "../../../services/managed-partner-share-service";
import { syncManagedPartnerSharedProjections } from "../../../services/managed-partner-share-sync-service";
import { loadManagedPremiumFeatures } from "../../../services/managed-premium-features-service";
import {
  handOffCloudPurchases,
  type CloudPurchaseHandoffStatus,
} from "../../../services/cloud-purchase-handoff-service";
import { readDismissedBillingOfferIDs } from "../../../services/offers-service";
import {
  backupSyncDraftClearsStoredSecrets,
  saveBackupSyncDraft,
} from "../../../services/backup-sync-screen-service";
import {
  requestSensitiveActionChallenge,
  type SensitiveActionChallengeOptions,
} from "../../../security/sensitive-action-auth";
import { openConfirmation } from "../../confirm/open-confirmation";
import {
  createPlatformExportDeliveryClient,
  type ExportDeliveryClient,
} from "../../../services/export-delivery";
import { loadSettingsScreenState } from "../../../services/settings-state-service";
import {
  loadAccountChangeRecoveryPhraseState,
  type AccountChangeRecoveryPhraseState,
} from "../../../sync/account-change-recovery-phrase";
import { peekUnacknowledgedManagedRecoveryPhrase } from "../../../sync/managed-recovery-rotation-service";
import {
  buildSettingsViewData,
  type LoadedSettingsState,
} from "../../../services/settings-view-service";
import {
  attachManagedPartnerInviteSecret,
  managedPartnerInviteTokenRemainingMs,
  readManagedPartnerInviteToken,
  stashManagedPartnerInviteToken,
  takeManagedPartnerInviteReplacedNotice,
} from "../../../security/managed-partner-invite-token-buffer";
import {
  parsePartnerInviteLink,
  parsePartnerInviteSecretFromFragment,
} from "../../../security/partner-invite-link";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import {
  isPartnerShareStoreClearedError,
  type PartnerShareSecretStore,
  type PartnerShareSecretsRecord,
} from "../../../security/partner-share-secret-store";
import type { WipeScopeSecretStores } from "../../../security/wipe-scope-secrets";
import { partnerShareSecretStore as defaultPartnerShareSecretStore } from "../../../sync/app-partner-share-service";
import { syncSecretStore as defaultSyncSecretStore } from "../../../sync/app-sync-service";
import {
  certPinStore as defaultCertPinStore,
  deviceKeyStore as defaultDeviceKeyStore,
  entitlementTokenStore as defaultEntitlementTokenStore,
} from "../../../sync/app-wipe-scope-secret-stores";
import { loadSyncSetupState } from "../../../sync/sync-setup-service";
import { useAppPreferences } from "../../providers/AppPreferencesProvider";
import type {
  ManagedCloudPartnerAccessOverview,
} from "../../../sync/managed-cloud-api-client";
import { useLocalCivilNow } from "../day-log/use-local-civil-now";
import { resolvePartnerErrorMessage } from "./backup-sync-partner-errors";

// A route param that expo-router may hand back as a single string or (if the
// query key ever repeats) as an array — both the token-capture effect below
// and the onboarding-bypass check in the focus-load effect need the same
// single trimmed value.
function resolveSingleRouteParam(
  rawInviteToken: string | string[] | undefined,
): string {
  const value = Array.isArray(rawInviteToken)
    ? rawInviteToken[0] ?? ""
    : rawInviteToken ?? "";
  return String(value).trim();
}

export type BackupSyncSessionCoreOptions = {
  certPinStore?: WipeScopeSecretStores["certPinStore"] | undefined;
  deviceKeyStore?: WipeScopeSecretStores["deviceKeyStore"] | undefined;
  entitlementTokenStore?: WipeScopeSecretStores["entitlementTokenStore"] | undefined;
  exportDeliveryClient?: ExportDeliveryClient | undefined;
  now?: Date | undefined;
  partnerShareSecretStore?: PartnerShareSecretStore | undefined;
  storage?: LocalAppStorage | undefined;
  syncSecretStore?: SyncSecretStore | undefined;
};

/**
 * Shared state and orchestration primitives that the backup-sync concern hooks
 * (recovery materials, account connection, sync actions, managed plan, partner
 * access, account deletion) all depend on. Everything here is genuinely
 * cross-concern: the single loaded settings `state`, the on-focus load effect
 * that resets recovery/partner/offer state atomically, the draft-save that also
 * clears the revealed recovery phrase, the partner-access reload called from
 * almost every mutation, and the pending partner-invite buffer. Splitting these
 * into per-concern islands would reorder effects and duplicate resets, so they
 * stay in one core hook the concern hooks receive by reference.
 */
export type BackupSyncSessionCore = ReturnType<typeof useBackupSyncSessionCore>;

export function useBackupSyncSessionCore({
  certPinStore = defaultCertPinStore,
  deviceKeyStore = defaultDeviceKeyStore,
  entitlementTokenStore = defaultEntitlementTokenStore,
  exportDeliveryClient = createPlatformExportDeliveryClient(),
  now,
  partnerShareSecretStore = defaultPartnerShareSecretStore,
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: BackupSyncSessionCoreOptions) {
  const { colors, language, syncProfilePreferences } = useAppPreferences();
  const navigation = useNavigation();
  const router = useRouter();
  const searchParams = useLocalSearchParams<{
    invite_token?: string | string[];
    "#"?: string | string[];
  }>();
  // For what the screen shows. A load or an action reads the clock itself: a new
  // day must not run the focus load again, which clears a recovery code on screen.
  const effectiveNow = useLocalCivilNow({ now });
  const readCurrentTime = useCallback(() => now ?? new Date(), [now]);
  const [isLoading, setIsLoading] = useState(true);
  const [state, setState] = useState<LoadedSettingsState | null>(null);
  const shownStateRef = useRef(state);
  useEffect(() => {
    shownStateRef.current = state;
  }, [state]);
  // False for a partner who only reads a shared view: Back has no settings to
  // return to, so the screen offers the setup of their own diary instead.
  const [hasOwnDiary, setHasOwnDiary] = useState(true);
  const [errorState, setErrorState] = useState<{
    code: string;
    scope: BackupSyncErrorScope;
    retryAfterSeconds?: number | undefined;
    deviceName?: string | undefined;
  } | null>(null);
  const [accountStatus, setAccountStatus] = useState<{
    message: string;
    tone: "success" | "info" | "error";
  }>({ message: "", tone: "success" });
  // "info" for a result that is not all done: the banner takes a success away
  // after a moment, and such a note has to stay.
  const setAccountStatusMessage = useCallback(
    (message: string, tone: "success" | "info" | "error" = "success") =>
      setAccountStatus({ message, tone }),
    [],
  );
  const [generatedRecoveryPhrase, setGeneratedRecoveryPhrase] = useState("");
  const [generatedRecoveryCode, setGeneratedRecoveryCode] = useState("");
  // The managed Account ID that arrives with a registration's recovery code;
  // shown in the same one-time reveal and held in memory only.
  const [generatedAccountLogin, setGeneratedAccountLogin] = useState("");
  // Only which offer the screen shows; the phrase itself stays in its
  // in-memory buffer until the gated reveal.
  const [accountChangeRecoveryPhrase, setAccountChangeRecoveryPhrase] =
    useState<AccountChangeRecoveryPhraseState>("none");
  const [recoveryPhraseInputValue, setRecoveryPhraseInputValue] = useState("");
  const [partnerOverview, setPartnerOverview] =
    useState<ManagedCloudPartnerAccessOverview | null>(null);
  const [partnerReshareRequiredGrantIDs, setPartnerReshareRequiredGrantIDs] = useState<
    string[]
  >([]);
  const [partnerStatusMessage, setPartnerStatusMessage] = useState("");
  const [partnerErrorMessage, setPartnerErrorMessage] = useState("");
  const [pendingPartnerInviteToken, setPendingPartnerInviteToken] = useState(() =>
    readManagedPartnerInviteToken(),
  );
  // The web pre-render scrub can already have replaced a pending invite
  // before this screen mounts.
  const [isPartnerInviteReplaced, setIsPartnerInviteReplaced] = useState(() =>
    takeManagedPartnerInviteReplacedNotice(),
  );
  const [showPartnerOwnerControls, setShowPartnerOwnerControls] = useState(false);
  const [isSavingSyncDraft, setIsSavingSyncDraft] = useState(false);
  const [dismissedOfferIDs, setDismissedOfferIDs] = useState<string[]>([]);
  const [pendingDataSharingConsent, setPendingDataSharingConsent] =
    useState<DataSharingConsentPurpose | null>(null);
  // Bumped after a consent is recorded, so views of the stored consent reload.
  const [dataSharingConsentChangeCount, setDataSharingConsentChangeCount] =
    useState(0);
  const dataSharingConsentResolverRef = useRef<
    ((accepted: boolean) => void) | null
  >(null);
  const dataSharingConsentInFlightRef = useRef(false);
  // The focus load is memoized; this hands it the current consent prompt.
  const askPartnerShareConsentRef = useRef<
    (nextState: LoadedSettingsState) => Promise<void>
  >(async () => {});
  useEffect(
    () => () => {
      const resolve = dataSharingConsentResolverRef.current;
      dataSharingConsentResolverRef.current = null;
      resolve?.(false);
    },
    [],
  );
  const shellCopy = getShellCopy(language);
  const partnerCopy = getPartnerCopy(language);
  const viewData = buildSettingsViewData(effectiveNow, language);
  const isSyncDirty = buildBackupSyncDirtyState(state);

  function captureInboundInvite(inviteToken: string, inviteSecretHex: string) {
    stashManagedPartnerInviteToken(inviteToken, inviteSecretHex);
    if (takeManagedPartnerInviteReplacedNotice()) {
      setIsPartnerInviteReplaced(true);
    }
    setPendingPartnerInviteToken(inviteToken);
  }

  const routeInviteToken = searchParams.invite_token;
  const routeFragment = searchParams["#"];
  useEffect(() => {
    const trimmedInviteToken = resolveSingleRouteParam(routeInviteToken);
    if (trimmedInviteToken.length === 0) {
      return;
    }

    captureInboundInvite(
      trimmedInviteToken,
      parsePartnerInviteSecretFromFragment(resolveSingleRouteParam(routeFragment)),
    );
    router.replace("/backup-sync");
  }, [router, routeInviteToken, routeFragment]);

  // The raw link and the route params can update in either order. The link
  // that launched the app is read once per buffered token and its secret
  // attaches only to the invite already buffered under that token, so it can
  // never resurrect a redeemed invite. A link arriving while the app runs is
  // a fresh capture of its own. Neither is kept in hook state: expo-router
  // drops the fragment of custom-scheme links, so the secret is read from the
  // raw link here and the link is dropped after parsing.
  useEffect(() => {
    let isActive = true;
    void Linking.getInitialURL()
      .then((initialURL) => {
        if (!isActive) {
          return;
        }
        const { inviteToken, inviteSecretHex } = parsePartnerInviteLink(initialURL);
        attachManagedPartnerInviteSecret(inviteToken, inviteSecretHex);
      })
      .catch(() => {});
    return () => {
      isActive = false;
    };
  }, [pendingPartnerInviteToken]);

  useEffect(() => {
    const subscription = Linking.addEventListener("url", ({ url }) => {
      const { inviteToken, inviteSecretHex } = parsePartnerInviteLink(url);
      if (inviteToken.length > 0) {
        captureInboundInvite(inviteToken, inviteSecretHex);
      }
    });
    return () => {
      subscription.remove();
    };
    // captureInboundInvite only calls stable state setters.
  }, []);

  // The notice describes the pending invite, so it ends with it.
  useEffect(() => {
    if (pendingPartnerInviteToken.length === 0) {
      setIsPartnerInviteReplaced(false);
    }
  }, [pendingPartnerInviteToken]);

  // The state copy expires with the buffer, so a screen left open cannot
  // redeem a token past its TTL.
  useEffect(() => {
    if (pendingPartnerInviteToken.length === 0) {
      return;
    }
    const timer = setTimeout(() => {
      setPendingPartnerInviteToken(readManagedPartnerInviteToken());
    }, managedPartnerInviteTokenRemainingMs());
    return () => clearTimeout(timer);
  }, [pendingPartnerInviteToken]);

  const resetPartnerFeedback = useCallback(() => {
    setPartnerErrorMessage("");
    setPartnerStatusMessage("");
  }, []);

  const loadPartnerState = useCallback(
    async (loadedState: LoadedSettingsState) => {
      if (
        loadedState.syncPreferences.mode !== "managed" ||
        !loadedState.hasSyncSession
      ) {
        return {
          errorMessage: "",
          overview: null as ManagedCloudPartnerAccessOverview | null,
          reshareRequiredGrantIDs: [] as string[],
          showOwnerControls: false,
          needsPartnerShareConsent: false,
        };
      }

      const clearEpoch = partnerShareSecretStore.readPartnerShareClearEpoch();
      const premiumFeatures = await loadManagedPremiumFeatures(
        storage,
        syncSecretStore,
        loadedState.syncPreferences.mode,
        undefined,
        undefined,
        { liveOnly: true },
      );

      const listingStartedAt = new Date();
      const partnerResult = await loadManagedPartnerAccess(
        syncSecretStore,
        loadedState.syncPreferences.mode,
      );
      if (!partnerResult.ok) {
        return {
          errorMessage: resolvePartnerErrorMessage(
            partnerResult.errorCode,
            partnerCopy,
          ),
          overview: null as ManagedCloudPartnerAccessOverview | null,
          reshareRequiredGrantIDs: [] as string[],
          showOwnerControls: premiumFeatures.partnerAccess,
          needsPartnerShareConsent: false,
        };
      }

      let partnerShareSecrets: PartnerShareSecretsRecord;
      try {
        partnerShareSecrets = await reconcileManagedPartnerShareKeys(
          partnerShareSecretStore,
          partnerResult.value,
          readCurrentTime(),
          clearEpoch,
          listingStartedAt,
        );
      } catch (error) {
        // Cleared (disconnect, local reset) while the listing was in flight:
        // the listing belongs to a session that is gone.
        if (isPartnerShareStoreClearedError(error)) {
          return {
            errorMessage: "",
            overview: null as ManagedCloudPartnerAccessOverview | null,
            reshareRequiredGrantIDs: [] as string[],
            showOwnerControls: false,
            needsPartnerShareConsent: false,
          };
        }
        throw error;
      }
      // The push itself refuses without consent; this only decides whether
      // the screen asks for it once it has rendered.
      const needsPartnerShareConsent =
        premiumFeatures.partnerAccess &&
        partnerResult.value.owned.grants.some((grant) => grant.revokedAt === null) &&
        !(await hasCurrentDataSharingConsent(storage, "partner_share"));
      // The push re-lists grants and may meet a re-share this listing missed.
      let pushedReshareGrantIDs: string[] = [];
      if (partnerResult.value.owned.grants.length > 0) {
        const pushResult = await syncManagedPartnerSharedProjections(
          storage,
          syncSecretStore,
          partnerShareSecretStore,
          readCurrentTime(),
        );
        pushedReshareGrantIDs = pushResult.reshareRequiredGrantIDs;
      }

      return {
        errorMessage: "",
        overview: partnerResult.value,
        reshareRequiredGrantIDs: [
          ...new Set([
            ...listManagedPartnerGrantsNeedingReshare(partnerResult.value, partnerShareSecrets),
            ...pushedReshareGrantIDs,
          ]),
        ],
        showOwnerControls: premiumFeatures.partnerAccess,
        needsPartnerShareConsent,
      };
    },
    [partnerCopy, partnerShareSecretStore, readCurrentTime, storage, syncSecretStore],
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      async function load() {
        const hasCompletedOnboarding = await readHasCompletedOnboarding(storage);
        if (!isMounted) {
          return;
        }

        setHasOwnDiary(hasCompletedOnboarding);
        if (!hasCompletedOnboarding) {
          // A guest partner (issue #118) never runs the owner's cycle-tracking
          // wizard — `hasCompletedOnboarding` stays false for them by design
          // (docs/sync-trust-model.md, "Guest Partner Access"). Two arrivals
          // must both reach the accept/shared UI instead of the wizard:
          // - carrying a token to redeem right now (buffered on web via the
          //   pre-render URL scrub, or still in the route param on native
          //   before the sibling effect above has stashed it — check both,
          //   the buffer alone would race the capture effect on native);
          // - refocusing this screen after already redeeming one earlier in
          //   the same visit (e.g. back from the read-only shared view, or a
          //   web reload while sitting on that view) — by then the
          //   single-use token is spent and cleared, so the only signal left
          //   is the live guest session `persistGuestPartnerSession` created.
          const hasPendingInviteToken =
            readManagedPartnerInviteToken().length > 0 ||
            resolveSingleRouteParam(searchParams.invite_token).length > 0;

          let hasExistingSyncSession = false;
          if (!hasPendingInviteToken) {
            const syncSetupState = await loadSyncSetupState(storage, syncSecretStore);
            if (!isMounted) {
              return;
            }
            hasExistingSyncSession = syncSetupState.hasAuthSession;
          }

          if (!hasPendingInviteToken && !hasExistingSyncSession) {
            router.replace("/onboarding");
            return;
          }
        }

        // Opening the plan step is a plan check: a store purchase still owed
        // is handed over. The screen never waits on the store; a handoff that
        // lands reloads the settings state below, after the first render.
        // Never throws.
        const handoff = handOffCloudPurchases({
          storage,
          secretStore: syncSecretStore,
        });
        const loadedState = await loadSettingsScreenState(
          storage,
          syncSecretStore,
          readCurrentTime(),
        );
        if (!isMounted) {
          return;
        }
        const accountChangePhraseState =
          await loadAccountChangeRecoveryPhraseState(syncSecretStore);
        if (!isMounted) {
          return;
        }

        const shown = shownStateRef.current;
        setState(keepUnsavedSyncDraft(shown, loadedState));
        // A confirmed managed rotation the user has not acknowledged is shown
        // again once the device challenge passes (below): the server already
        // retired the old phrase, but the reveal stays behind device auth.
        setGeneratedRecoveryPhrase("");
        setAccountChangeRecoveryPhrase(accountChangePhraseState);
        setGeneratedRecoveryCode("");
        setGeneratedAccountLogin("");
        if (!shown || !hasSameSyncTarget(shown, loadedState)) {
          setRecoveryPhraseInputValue("");
        }
        resetPartnerFeedback();
        const [partnerState, dismissedIDs] = await Promise.all([
          loadPartnerState(loadedState),
          readDismissedBillingOfferIDs(storage),
        ]);
        if (!isMounted) {
          return;
        }
        setShowPartnerOwnerControls(partnerState.showOwnerControls);
        setPartnerOverview(partnerState.overview);
        setPartnerReshareRequiredGrantIDs(partnerState.reshareRequiredGrantIDs);
        setPartnerErrorMessage(partnerState.errorMessage);
        setDismissedOfferIDs(dismissedIDs);
        setIsLoading(false);
        if (peekUnacknowledgedManagedRecoveryPhrase() !== null) {
          void revealPendingManagedPhrase();
        }
        // Asked only after the screen renders: the dialog is part of it.
        if (partnerState.needsPartnerShareConsent) {
          void askPartnerShareConsentRef.current(loadedState);
        }
        void reloadAfterHandoff(handoff);
      }

      // A failed or cancelled challenge leaves the phrase unrevealed and still
      // pending, so the next load asks again.
      async function revealPendingManagedPhrase() {
        const challengeResult = await requestSensitiveActionChallenge(
          selectAccountChangeRecoveryCopy(language).deviceAuthPrompt,
        );
        if (!isMounted) {
          return;
        }
        if (!challengeResult.ok) {
          if (challengeResult.reason === "unavailable") {
            setErrorState({ code: "deviceAuthUnavailable", scope: "local" });
          } else if (challengeResult.reason === "failed") {
            setErrorState({ code: "deviceAuthFailed", scope: "local" });
          }
          return;
        }
        setGeneratedRecoveryPhrase(peekUnacknowledgedManagedRecoveryPhrase() ?? "");
      }

      // Premium follows only the snapshot read after a completed handoff.
      async function reloadAfterHandoff(
        handoff: Promise<CloudPurchaseHandoffStatus>,
      ) {
        if ((await handoff) !== "handed_over" || !isMounted) {
          return;
        }
        try {
          const reloadedState = await loadSettingsScreenState(
            storage,
            syncSecretStore,
            readCurrentTime(),
          );
          if (isMounted) {
            setState((current) => keepUnsavedSyncDraft(current, reloadedState));
          }
        } catch {
          // The state already shown stands; the next plan check re-reads.
        }
      }

      setIsLoading(true);
      void load();

      return () => {
        isMounted = false;
      };
      // searchParams.invite_token is intentionally left out below: the
      // sibling capture effect above strips it from the URL via
      // router.replace("/backup-sync") moments after mount, and reacting to
      // that change would re-run this entire load a second time for that
      // alone. The onboarding-bypass check inside load() also falls back to
      // the still-buffered token and, once it is redeemed, the live sync
      // session — so the decision stays correct without depending on this
      // array.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      loadPartnerState,
      readCurrentTime,
      resetPartnerFeedback,
      router,
      storage,
      syncSecretStore,
    ]),
  );

  const resetFeedbackMessages = useCallback(() => {
    setErrorState(null);
    setAccountStatusMessage("");
  }, [setAccountStatusMessage]);

  const revertUnsavedSync = useCallback(() => {
    resetFeedbackMessages();
    setState((current) =>
      current ? revertBackupSyncDraftState(current) : current,
    );
  }, [resetFeedbackMessages]);

  // A reload right after a consent withdrawal passes askPartnerShareConsent
  // false: a grant whose revoke failed must not reopen the dialog at once.
  async function reloadPartnerAccess(
    nextState: LoadedSettingsState,
    options: { askPartnerShareConsent?: boolean } = {},
  ) {
    const partnerState = await loadPartnerState(nextState);
    setShowPartnerOwnerControls(partnerState.showOwnerControls);
    setPartnerOverview(partnerState.overview);
    setPartnerReshareRequiredGrantIDs(partnerState.reshareRequiredGrantIDs);
    setPartnerErrorMessage(partnerState.errorMessage);
    if (
      partnerState.needsPartnerShareConsent &&
      options.askPartnerShareConsent !== false
    ) {
      void askPartnerShareConsent(nextState);
    }
  }

  // Shows what the device holds now, after a call refused because this screen's
  // copy was out of date. Null when it cannot be read.
  async function reloadStoredState(): Promise<LoadedSettingsState | null> {
    const stored = await loadSettingsScreenState(
      storage,
      syncSecretStore,
      readCurrentTime(),
    ).catch(() => null);
    if (stored) {
      setState(stored);
      await reloadPartnerAccess(stored);
    }
    return stored;
  }

  // Live grants without partner-share consent: ask, and push only on yes.
  async function askPartnerShareConsent(nextState: LoadedSettingsState) {
    if (!(await ensureDataSharingConsent("partner_share"))) {
      return;
    }
    try {
      await reloadPartnerAccess(nextState);
    } catch {
      setPartnerErrorMessage(partnerCopy.errors.generic);
    }
  }
  useEffect(() => {
    askPartnerShareConsentRef.current = askPartnerShareConsent;
  });

  // Resolves true only when consent for `purpose` at the current revision is
  // stored, or the user accepts the consent dialog now and the acceptance is
  // recorded. Any other outcome resolves false, and the caller sends nothing.
  async function ensureDataSharingConsent(
    purpose: DataSharingConsentPurpose,
  ): Promise<boolean> {
    // Held from the first read until the answer is recorded: a second request
    // in that window is dropped rather than racing the first.
    if (dataSharingConsentInFlightRef.current) {
      return false;
    }
    dataSharingConsentInFlightRef.current = true;
    try {
      if (await hasCurrentDataSharingConsent(storage, purpose)) {
        return true;
      }
      const accepted = await new Promise<boolean>((resolve) => {
        dataSharingConsentResolverRef.current = resolve;
        setPendingDataSharingConsent(purpose);
      });
      if (!accepted) {
        return false;
      }
      await recordDataSharingConsent(storage, purpose, now ?? new Date());
      setDataSharingConsentChangeCount((count) => count + 1);
      return true;
    } catch {
      return false;
    } finally {
      dataSharingConsentInFlightRef.current = false;
    }
  }

  function answerDataSharingConsent(accepted: boolean) {
    const resolve = dataSharingConsentResolverRef.current;
    dataSharingConsentResolverRef.current = null;
    setPendingDataSharingConsent(null);
    resolve?.(accepted);
  }

  // Explicit confirm, then device auth, before a step that removes or replaces
  // this device's sync keys. A dismissed dialog or a denied challenge resolves
  // false and the caller changes nothing.
  async function confirmSyncKeyRemoval(
    prompt: { message: string; accept: string; deviceAuthPrompt: string },
    scope: BackupSyncErrorScope,
    challengeOptions?: SensitiveActionChallengeOptions,
  ): Promise<boolean> {
    const confirmed = await openConfirmation(
      prompt.message,
      prompt.accept,
      viewData.common.cancelAction,
    );
    if (!confirmed) {
      return false;
    }
    const challengeResult = await requestSensitiveActionChallenge(
      prompt.deviceAuthPrompt,
      challengeOptions,
    );
    if (!challengeResult.ok) {
      if (challengeResult.reason === "unavailable") {
        setErrorState({ code: "deviceAuthUnavailable", scope });
      } else if (challengeResult.reason === "failed") {
        setErrorState({ code: "deviceAuthFailed", scope });
      }
      return false;
    }
    return true;
  }

  async function saveSyncDraftIfNeeded(scope: BackupSyncErrorScope) {
    if (!state) {
      return null;
    }
    if (!buildBackupSyncDirtyState(state)) {
      return state;
    }

    const clearsStoredSecrets = backupSyncDraftClearsStoredSecrets(state);
    if (
      clearsStoredSecrets &&
      !(await confirmSyncKeyRemoval(
        {
          message: viewData.account.syncTargetChangePrompt,
          accept: viewData.account.syncTargetChangeAccept,
          deviceAuthPrompt: viewData.account.syncTargetChangeDeviceAuthPrompt,
        },
        scope,
      ))
    ) {
      return null;
    }

    setIsSavingSyncDraft(true);
    const syncResult = await saveBackupSyncDraft(
      storage,
      syncSecretStore,
      state,
      clearsStoredSecrets ? { allowStoredSecretReset: true } : {},
    );
    setIsSavingSyncDraft(false);
    if (!syncResult.ok) {
      setErrorState({
        code: syncResult.errorCode,
        scope,
      });
      return null;
    }

    if (!syncResult.state.hasStoredSyncSecrets) {
      setGeneratedRecoveryPhrase("");
      setGeneratedRecoveryCode("");
      setGeneratedAccountLogin("");
      setAccountChangeRecoveryPhrase("none");
    }
    setState(syncResult.state);
    return syncResult.state;
  }

  return {
    // Resolved dependencies
    certPinStore,
    deviceKeyStore,
    entitlementTokenStore,
    exportDeliveryClient,
    partnerShareSecretStore,
    storage,
    syncSecretStore,
    // Preferences + copy + derived view data
    colors,
    language,
    syncProfilePreferences,
    shellCopy,
    partnerCopy,
    viewData,
    // Navigation
    navigation,
    router,
    // Consent before health data leaves the device
    pendingDataSharingConsent,
    ensureDataSharingConsent,
    answerDataSharingConsent,
    dataSharingConsentChangeCount,
    // Root state
    effectiveNow,
    readCurrentTime,
    isLoading,
    isPartnerInviteReplaced,
    state,
    setState,
    hasOwnDiary,
    isSyncDirty,
    // Feedback
    errorState,
    setErrorState,
    accountStatus,
    setAccountStatusMessage,
    resetFeedbackMessages,
    revertUnsavedSync,
    // Recovery-phrase state (shared: focus-load reset + draft-save clear + recovery hook)
    generatedRecoveryPhrase,
    setGeneratedRecoveryPhrase,
    generatedRecoveryCode,
    setGeneratedRecoveryCode,
    generatedAccountLogin,
    setGeneratedAccountLogin,
    accountChangeRecoveryPhrase,
    setAccountChangeRecoveryPhrase,
    recoveryPhraseInputValue,
    setRecoveryPhraseInputValue,
    // Partner buffer + partner-access snapshot
    pendingPartnerInviteToken,
    setPendingPartnerInviteToken,
    partnerOverview,
    setPartnerOverview,
    partnerReshareRequiredGrantIDs,
    partnerStatusMessage,
    setPartnerStatusMessage,
    partnerErrorMessage,
    setPartnerErrorMessage,
    showPartnerOwnerControls,
    setShowPartnerOwnerControls,
    resetPartnerFeedback,
    loadPartnerState,
    reloadPartnerAccess,
    reloadStoredState,
    // Offers
    dismissedOfferIDs,
    setDismissedOfferIDs,
    // Sync-draft
    isSavingSyncDraft,
    saveSyncDraftIfNeeded,
    confirmSyncKeyRemoval,
  };
}
