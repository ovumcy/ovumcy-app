import type {
  PartnerShareOwnerPushState,
  PartnerShareSecretStore,
} from "../security/partner-share-secret-store";

// When a partner projection may leave the phone. Every upload shows the managed
// cloud a moment at which the diary was used, so an ordinary change waits for
// the next opening of the app and goes out at most once per interval.
const PUSH_INTERVAL_MS = 6 * 60 * 60 * 1000;
// An unchanged projection is sent again before the partner's view calls it
// stale (PARTNER_SNAPSHOT_STALE_DAYS, 14 days).
const REFRESH_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;

export type PartnerPushTrigger = {
  // The app was opened or came back to the foreground.
  appOpened?: boolean;
  // The person deleted a day; the partner's copy must lose it now.
  entryRemoved?: boolean;
};

export type PartnerPushContent = Pick<
  PartnerShareOwnerPushState,
  "contentHex" | "predictionsHeld" | "sharedDays"
>;

export function mergePartnerPushTriggers(
  left: PartnerPushTrigger,
  right: PartnerPushTrigger,
): PartnerPushTrigger {
  return {
    appOpened: left.appOpened === true || right.appOpened === true,
    entryRemoved: left.entryRemoved === true || right.entryRemoved === true,
  };
}

export function isPartnerPushDue(
  state: PartnerShareOwnerPushState | undefined,
  current: PartnerPushContent,
  trigger: PartnerPushTrigger,
  clockMs: number,
): boolean {
  // A new or renewed invite: the partner has nothing to read yet.
  if (!state) {
    return true;
  }
  const changed = state.contentHex !== current.contentHex;
  const elapsedMs = clockMs - Date.parse(state.checkedAtISO);
  // A clock that went back must not hold pushes until it catches up.
  const ageMs = elapsedMs >= 0 ? elapsedMs : Number.POSITIVE_INFINITY;
  // The server answered no: asking again on every opening would only show it
  // the openings.
  if (state.refused) {
    return (
      (trigger.entryRemoved === true && changed) ||
      (trigger.appOpened === true && ageMs >= PUSH_INTERVAL_MS)
    );
  }
  const mustNotWait =
    trigger.entryRemoved === true ||
    state.pushNow === true ||
    current.sharedDays < state.sharedDays ||
    current.predictionsHeld !== state.predictionsHeld;
  if (changed && mustNotWait) {
    return true;
  }
  return (
    trigger.appOpened === true &&
    ageMs >= (changed ? PUSH_INTERVAL_MS : REFRESH_INTERVAL_MS)
  );
}

/**
 * Remembers a deletion before any request, so one made offline still goes out
 * at the first chance instead of waiting as an ordinary change. A mark whose
 * content is back to what the partner has is dropped.
 */
export async function markPartnerEntryRemoval(
  partnerShareSecretStore: PartnerShareSecretStore,
  changedByGrantID: ReadonlyMap<string, boolean>,
  entryRemoved: boolean,
  clearEpoch: number,
): Promise<void> {
  await partnerShareSecretStore.mutatePartnerShareSecrets(
    (record) => {
      for (const [grantID, changed] of changedByGrantID) {
        const state = record.ownerPushStateByGrantID[grantID];
        if (!state) {
          continue;
        }
        if (!changed) {
          delete state.pushNow;
        } else if (entryRemoved) {
          state.pushNow = true;
        }
      }
    },
    { clearEpoch },
  );
}

export type PartnerPushOutcome =
  // The server holds this content.
  | "sent"
  // The server answered, but took nothing; the content still has to go out.
  | "refused";

export async function recordPartnerPushOutcome(
  partnerShareSecretStore: PartnerShareSecretStore,
  grants: readonly { grantID: string; keyHex: string; content: PartnerPushContent }[],
  outcome: PartnerPushOutcome,
  clockMs: number,
  clearEpoch: number,
): Promise<void> {
  if (grants.length === 0) {
    return;
  }
  const checkedAtISO = new Date(clockMs).toISOString();
  await partnerShareSecretStore.mutatePartnerShareSecrets(
    (record) => {
      for (const { grantID, keyHex, content } of grants) {
        // Revoked or re-keyed while the request was in flight.
        if (record.grantKeysByGrantID[grantID]?.keyHex !== keyHex) {
          continue;
        }
        const previous = record.ownerPushStateByGrantID[grantID];
        record.ownerPushStateByGrantID[grantID] =
          outcome === "sent"
            ? { ...content, checkedAtISO }
            : {
                ...(previous ?? { ...content, contentHex: "" }),
                checkedAtISO,
                refused: true,
              };
      }
    },
    { clearEpoch },
  );
}
