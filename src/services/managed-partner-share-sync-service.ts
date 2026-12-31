import type { PartnerShareAccessLevel } from "../models/partner-share";
import { computePartnerShareContentFingerprintHex } from "../security/partner-share-crypto";
import {
  isPartnerShareStoreClearedError,
  type PartnerShareGrantKeyRecord,
  type PartnerShareSecretStore,
  type PartnerShareSecretsRecord,
} from "../security/partner-share-secret-store";
import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { isDataSharingConsentCurrent } from "./data-sharing-consent-service";
import { loadManagedBillingSnapshot } from "./managed-premium-features-service";
import { loadManagedPartnerAccess } from "./managed-partner-access-service";
import {
  isPartnerPushDue,
  markPartnerEntryRemoval,
  mergePartnerPushTriggers,
  recordPartnerPushOutcome,
  type PartnerPushContent,
  type PartnerPushOutcome,
  type PartnerPushTrigger,
} from "./managed-partner-push-policy";
import {
  isManagedPartnerGrantReshareRequired,
  isOwnGrantKey,
  reconcileManagedPartnerShareKeys,
  reserveNextManagedPartnerProjectionGeneration,
  resolveManagedPartnerProjectionAccessLevel,
  uploadManagedPartnerProjection,
} from "./managed-partner-share-service";
import {
  backOffManagedPartnerProjectionPush,
  isManagedPartnerProjectionPushBackedOff,
  resetManagedPartnerProjectionPushBackoff,
} from "./managed-partner-projection-backoff";
import {
  buildPartnerSharedProjectionPayload,
  describePartnerSharedContent,
} from "./partner-shared-projection-service";
import { loadPregnancySpans } from "./cycle-history-records";
import { readLatestBirthDate } from "./cycle-postpartum-gate";
import { loadSyncSetupState } from "../sync/sync-setup-service";

type ManagedPartnerProjectionSyncResult = {
  skipped: boolean;
  syncedCount: number;
  // Grants whose key context the server will not accept: legacy grants and
  // grants re-keyed since this device derived its key.
  reshareRequiredGrantIDs: string[];
};

type ProjectionPassArgs = Parameters<typeof runManagedPartnerProjectionPass>;

type QueuedProjectionPass = {
  args: ProjectionPassArgs;
  promise: Promise<ManagedPartnerProjectionSyncResult>;
};

let activePass: Promise<ManagedPartnerProjectionSyncResult> | null = null;
let queuedPass: QueuedProjectionPass | null = null;

function startProjectionPass(
  args: ProjectionPassArgs,
): Promise<ManagedPartnerProjectionSyncResult> {
  // A pass starts only while none is active, so the settling pass is always
  // the active one.
  const pass = runManagedPartnerProjectionPass(...args).finally(() => {
    activePass = null;
  });
  activePass = pass;
  return pass;
}

// Passes never overlap. The lock spans the whole pass (storage read,
// generation reserve, build, PUT): with overlapping passes, one that read
// storage earlier could still reserve a higher generation or finish its PUT
// last, leaving the server holding older data. Triggers arriving while a pass
// runs share one trailing pass, built from the latest call's arguments and
// every call's trigger: a projection is a full snapshot, so that pass covers
// every change they saw.
export function syncManagedPartnerSharedProjections(
  ...args: ProjectionPassArgs
): Promise<ManagedPartnerProjectionSyncResult> {
  if (queuedPass) {
    const [storage, syncSecretStore, partnerShareSecretStore, now, trigger] = args;
    queuedPass.args = [
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
      mergePartnerPushTriggers(queuedPass.args[4] ?? {}, trigger ?? {}),
    ];
    return queuedPass.promise;
  }
  if (!activePass) {
    return startProjectionPass(args);
  }
  const queued: QueuedProjectionPass = {
    args,
    promise: activePass
      .catch(() => undefined)
      .then(() => {
        queuedPass = null;
        return startProjectionPass(queued.args);
      }),
  };
  queuedPass = queued;
  return queued.promise;
}

const NOTHING_SENT: ManagedPartnerProjectionSyncResult = {
  skipped: true,
  syncedCount: 0,
  reshareRequiredGrantIDs: [],
};

async function runManagedPartnerProjectionPass(
  storage: LocalAppStorage,
  syncSecretStore: SyncSecretStore,
  partnerShareSecretStore: PartnerShareSecretStore,
  now: Date,
  trigger: PartnerPushTrigger = {},
): Promise<ManagedPartnerProjectionSyncResult> {
  const syncState = await loadSyncSetupState(storage, syncSecretStore);
  if (!syncState.hasAuthSession || syncState.preferences.mode !== "managed") {
    // The rate limit is per account: a back-off armed by a previous session
    // must not hold the next account's pushes.
    resetManagedPartnerProjectionPushBackoff();
    return NOTHING_SENT;
  }
  // Every caller (app-active refresh, screen saves, Backup & Sync) lands here,
  // so this is the one gate: without partner-share consent nothing leaves.
  if (!isDataSharingConsentCurrent(syncState.preferences, "partner_share")) {
    return NOTHING_SENT;
  }

  // Captured before the pass's first network call. A partner-share clear
  // (disconnect, local reset) after it ends the pass: its reconcile and
  // reserve writes must not land in the cleared store.
  const clearEpoch = partnerShareSecretStore.readPartnerShareClearEpoch();
  try {
    return await projectManagedPartnerShares(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      now,
      trigger,
      syncState,
      clearEpoch,
    );
  } catch (error) {
    if (isPartnerShareStoreClearedError(error)) {
      return NOTHING_SENT;
    }
    throw error;
  }
}

async function readProjectionSource(storage: LocalAppStorage, now: Date) {
  const [profile, symptomRecords, summary, activePregnancy, activePostpartum] =
    await Promise.all([
      storage.readProfileRecord(),
      storage.listSymptomRecords(),
      storage.readDayLogSummary(),
      storage.readActivePregnancy(),
      storage.readActivePostpartum(),
    ]);
  const dayLogs =
    summary.hasData && summary.dateFrom && summary.dateTo
      ? await storage.listDayLogRecordsInRange(summary.dateFrom, summary.dateTo)
      : [];
  const evidenceRead = await loadPregnancySpans(storage, dayLogs, now, "on_evidence", {
    activePregnancy,
    activePostpartum,
  });
  const everyRead = await loadPregnancySpans(storage, dayLogs, now, "always", {
    pregnancies: evidenceRead.pregnancies ?? undefined,
    postpartumRecords: evidenceRead.postpartumRecords ?? undefined,
  });
  const latestBirthDate = await readLatestBirthDate(storage, everyRead);
  return {
    records: { dayLogs, profile, symptomRecords },
    optionsFor: (accessLevel: PartnerShareAccessLevel) => ({
      // A summary shows the owner's own figures, so every recorded pregnancy
      // stays out of them. A full payload carries no figures: there the spans
      // could only hold back predictions, which would be a new sign.
      pregnancySpans: accessLevel === "summary" ? everyRead.spans : evidenceRead.spans,
      // Mirrors the stats/calendar suppressPredictions pattern: an ACTIVE pregnancy
      // record must suppress partner-facing predictions even when the
      // day-log pause itself has already been lifted by a later period
      // log. The builder additionally recomputes the owner's own
      // (not-yet-lifted) pause internally, since that signal cannot
      // survive the day-log pregnancyTest redaction.
      suppressPredictions: activePregnancy !== null,
      ...(latestBirthDate !== null ? { latestBirthDate } : {}),
    }),
  };
}

// The content is compared at the level pinned on this phone, whatever level the
// server lists: the listing is not known yet when a push is decided.
function createContentReader(
  source: Awaited<ReturnType<typeof readProjectionSource>>,
  now: Date,
) {
  const byLevel = new Map<string, ReturnType<typeof describePartnerSharedContent>>();
  return (key: PartnerShareGrantKeyRecord): PartnerPushContent => {
    const accessLevel = resolveManagedPartnerProjectionAccessLevel(key.accessLevel, "full");
    let content = byLevel.get(accessLevel);
    if (!content) {
      content = describePartnerSharedContent(
        { ...source.records, accessLevel },
        now,
        source.optionsFor(accessLevel),
      );
      byLevel.set(accessLevel, content);
    }
    return {
      contentHex: computePartnerShareContentFingerprintHex(key.keyHex, content.serialized),
      sharedDays: content.sharedDays,
      predictionsHeld: content.predictionsHeld,
    };
  };
}

function ownerKeysOf(
  secrets: PartnerShareSecretsRecord,
): [string, PartnerShareGrantKeyRecord][] {
  return Object.entries(secrets.grantKeysByGrantID).filter(([, key]) => key.role !== "partner");
}

async function projectManagedPartnerShares(
  storage: LocalAppStorage,
  syncSecretStore: SyncSecretStore,
  partnerShareSecretStore: PartnerShareSecretStore,
  now: Date,
  trigger: PartnerPushTrigger,
  syncState: Awaited<ReturnType<typeof loadSyncSetupState>>,
  clearEpoch: number,
): Promise<ManagedPartnerProjectionSyncResult> {
  // The phone's clock, not `now`: a screen keeps its `now` until midnight.
  const clockMs = Date.now();
  const storedSecrets = await partnerShareSecretStore.readPartnerShareSecrets();
  const storedKeys = ownerKeysOf(storedSecrets);
  // Only a listing tells whether an open invite was accepted.
  const awaitsInvite =
    trigger.appOpened === true &&
    Object.keys(storedSecrets.pendingInviteKeysByInviteID).length > 0;
  if (storedKeys.length === 0 && !awaitsInvite) {
    return NOTHING_SENT;
  }

  // Everything up to `due` is decided on the phone: a request, the listing
  // included, would already show the server that the app is in use.
  const source = await readProjectionSource(storage, now);
  const contentFor = createContentReader(source, now);
  const candidates = storedKeys.map(([grantID, key]) => ({
    grantID,
    keyHex: key.keyHex,
    content: contentFor(key),
    state: storedSecrets.ownerPushStateByGrantID[grantID],
  }));
  const changedByGrantID = new Map(
    candidates.map(({ grantID, content, state }) => [
      grantID,
      state?.contentHex !== content.contentHex,
    ]),
  );
  if (
    candidates.some(
      ({ grantID, state }) =>
        state &&
        (changedByGrantID.get(grantID)
          ? trigger.entryRemoved === true && !state.pushNow
          : state.pushNow === true),
    )
  ) {
    await markPartnerEntryRemoval(
      partnerShareSecretStore,
      changedByGrantID,
      trigger.entryRemoved === true,
      clearEpoch,
    );
  }
  if (isManagedPartnerProjectionPushBackedOff()) {
    return NOTHING_SENT;
  }
  const due = candidates.filter(({ content, state }) =>
    isPartnerPushDue(state, content, trigger, clockMs),
  );
  if (due.length === 0 && !awaitsInvite) {
    return NOTHING_SENT;
  }
  const record = (grants: typeof due, outcome: PartnerPushOutcome) =>
    recordPartnerPushOutcome(partnerShareSecretStore, grants, outcome, clockMs, clearEpoch);

  const billing = await loadManagedBillingSnapshot(
    storage,
    syncSecretStore,
    syncState.preferences.mode,
    undefined,
    undefined,
    { liveOnly: true },
  );
  if (!billing) {
    return NOTHING_SENT;
  }
  if (!billing.premiumFeatures.partnerAccess) {
    await record(due, "refused");
    return NOTHING_SENT;
  }

  const listingStartedAt = new Date();
  const partnerAccessResult = await loadManagedPartnerAccess(
    syncSecretStore,
    syncState.preferences.mode,
  );
  if (!partnerAccessResult.ok) {
    return NOTHING_SENT;
  }

  const partnerShareSecrets = await reconcileManagedPartnerShareKeys(
    partnerShareSecretStore,
    partnerAccessResult.value,
    now,
    clearEpoch,
    listingStartedAt,
  );
  const dueByGrantID = new Map(due.map((grant) => [grant.grantID, grant]));
  for (const [grantID, key] of ownerKeysOf(partnerShareSecrets)) {
    const known = candidates.find((grant) => grant.grantID === grantID);
    if (known?.keyHex !== key.keyHex) {
      dueByGrantID.set(grantID, {
        grantID,
        keyHex: key.keyHex,
        content: contentFor(key),
        state: undefined,
      });
    }
  }

  const grants = partnerAccessResult.value.owned.grants.filter(
    (grant) => grant.revokedAt === null,
  );
  let syncedCount = 0;
  const reshareRequiredGrantIDs: string[] = [];
  // Due grants this phone can upload nothing for: absent from the listing, of
  // another account, or waiting for a new invite. Left due, each would cost a
  // listing at every opening.
  const unreachable = new Map(dueByGrantID);
  for (const grant of grants) {
    const ownerGrantKey = partnerShareSecrets.grantKeysByGrantID[grant.id];
    if (isManagedPartnerGrantReshareRequired(grant, ownerGrantKey)) {
      reshareRequiredGrantIDs.push(grant.id);
      continue;
    }
    // No local owner key for this account: the grant is keyed on another
    // owner device (or the key is a received one), so a projection built here
    // could never be encrypted for it and must not spend a generation.
    if (!ownerGrantKey || !isOwnGrantKey(ownerGrantKey, grant.ownerAccountID)) {
      continue;
    }
    unreachable.delete(grant.id);
  }
  await record([...unreachable.values()], "refused");
  if (grants.length === 0) {
    return NOTHING_SENT;
  }

  for (const grant of grants) {
    const dueGrant = dueByGrantID.get(grant.id);
    if (!dueGrant || unreachable.has(grant.id)) {
      continue;
    }
    // Reserve the next monotonic generation BEFORE building the payload so
    // the value lives inside the AEAD-protected ciphertext (partner-side F5
    // anti-replay check rejects regressions below the last-seen marker). The
    // counter is incremented and persisted even if the upload below fails:
    // gaps in the sequence are intentional and safe — only regression is
    // treated as tampering.
    const generation = await reserveNextManagedPartnerProjectionGeneration(
      partnerShareSecretStore,
      grant.id,
      clearEpoch,
    );
    const accessLevel = resolveManagedPartnerProjectionAccessLevel(
      partnerShareSecrets.grantKeysByGrantID[grant.id]?.accessLevel,
      grant.accessLevel,
    );
    const projection = buildPartnerSharedProjectionPayload(
      {
        ...source.records,
        accessLevel,
        generatedAt: now.toISOString(),
        generation,
        grantID: grant.id,
        ownerAccountID: grant.ownerAccountID,
      },
      source.optionsFor(accessLevel),
    );

    const uploadResult = await uploadManagedPartnerProjection(
      syncSecretStore,
      syncState.preferences.mode,
      {
        projection,
        partnerShareSecretStore,
        listedSourceInviteID: grant.sourceInviteID,
      },
    );
    if (uploadResult.ok) {
      syncedCount += 1;
      await record([dueGrant], "sent");
    } else if (uploadResult.errorCode === "partner_grant_rekeyed") {
      reshareRequiredGrantIDs.push(grant.id);
      await record([dueGrant], "refused");
    } else if (uploadResult.errorCode === "rate_limited") {
      // The limit is per account, so the remaining grants would 429 too.
      backOffManagedPartnerProjectionPush(uploadResult.retryAfterSeconds);
      break;
    } else if (
      uploadResult.errorCode === "payload_too_large" ||
      uploadResult.errorCode === "invalid_partner_projection" ||
      uploadResult.errorCode === "partner_access_unavailable" ||
      uploadResult.errorCode === "partner_access_not_found" ||
      uploadResult.errorCode === "partner_projection_not_found" ||
      uploadResult.errorCode === "generic"
    ) {
      // A refusal of the body itself (too large, malformed — the managed
      // client reads 400 `invalid_json` as `generic`) repeats on every sync,
      // and so does a refusal of the grant (403 access unavailable, 404: the
      // grant was revoked or is gone) until the next listing drops it; hold
      // later pushes for the default window. The remaining grants in
      // this pass still run: a summary-level grant's payload is far smaller
      // than a full-level one's.
      backOffManagedPartnerProjectionPush(undefined);
      await record([dueGrant], "refused");
    }
  }

  return {
    skipped: false,
    syncedCount,
    reshareRequiredGrantIDs,
  };
}
