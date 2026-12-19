import {
  createManagedSessionTag,
  createRetryKey,
} from "../security/sync-crypto";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { entitlementTokenStore } from "./app-wipe-scope-secret-stores";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIClient,
  type ManagedCloudAuthResult,
} from "./managed-cloud-api-client";
import {
  MANAGED_CLOUD_AUTH_BASE_URL,
  type SyncSecretsRecord,
} from "./sync-contract";
import { readSyncWipeEpoch, writeSyncSecretsUnlessWiped } from "./sync-wipe-epoch";

export type ManagedCloudAPIClientFactory = (baseURL: string) => ManagedCloudAPIClient;

/**
 * How close to its expiry an access session may get before it is renewed. The
 * managed cloud issues short access sessions (24h by default), so renewing
 * with a few minutes to spare keeps a long-running screen from firing a
 * request that expires mid-flight, without renewing on every read.
 */
export const MANAGED_SESSION_REFRESH_SKEW_MS = 5 * 60 * 1000;

export type EnsureFreshManagedSessionResult =
  | {
      ok: true;
      sessionToken: string;
      /** True only when this call actually exchanged a refresh token. */
      refreshed: boolean;
    }
  | {
      ok: false;
      /** No managed session on this device at all — nothing to refresh. */
      errorCode: "no_session";
    }
  | {
      ok: false;
      /**
       * The refresh chain is dead (revoked, expired, or already spent) and the
       * stored session has been cleared. The owner has to sign in again.
       */
      errorCode: "session_expired";
    };

export type RenewRejectedManagedSessionResult =
  | {
      ok: true;
      /** A session token other than the rejected one, safe to retry with. */
      sessionToken: string;
    }
  | { ok: false; errorCode: "no_session" }
  /** The session is gone and its credentials have been cleared. */
  | { ok: false; errorCode: "session_expired" }
  /**
   * The refresh could not be completed (network, rate limit, server fault).
   * The stored credentials are untouched: the refresh token may still be good.
   */
  | { ok: false; errorCode: "refresh_unavailable" };

type RefreshFlightOutcome =
  | { kind: "session"; sessionToken: string; refreshed: boolean }
  | { kind: "unavailable"; sessionToken: string }
  | { kind: "no_session" }
  | { kind: "expired" }
  /** Another managed session was stored while this flight ran. */
  | { kind: "superseded" };

type RefreshFlightTrigger =
  | { kind: "due"; now: Date }
  | { kind: "rejected"; sessionToken: string };

// A single in-flight refresh, shared by every concurrent caller. Refresh
// tokens are single-use and the server treats a second use of the same token
// as a leak — it revokes the whole family — so two parallel refreshes would
// sign the owner out of their own device. One device holds at most one managed
// session, so a single module-level slot is the whole coordination needed.
// The flight reads the stored record itself, after taking the slot: a caller's
// earlier read may predate a refresh that has since landed, and exchanging the
// refresh token from that read would spend a token the server already rotated.
let inFlightRefresh: Promise<RefreshFlightOutcome> | null = null;

// Advanced when the managed session ends on this device, and when a new one is
// established over it: a refresh begun under an earlier epoch must not write
// its tokens back over the wipe, nor over the session that replaced it.
let sessionEpoch = 0;

// Advanced only by an establish, managed or self-hosted. A sign-out that must
// spare a session established since its caller's call reads this, not the
// epoch, which also moves when an expiry clear of the caller's own session is
// still writing.
let establishCount = 0;

export function readManagedEstablishCount(): number {
  return establishCount;
}

type EstablishedSession = {
  count: number;
  managedSessionTag: string | null;
  // A digest, so no live bearer token outlives its session in this log.
  authSessionTokenDigest: string | null;
};

// The last few establishes, so a sign-out whose read raced one can tell the
// session it read from the one the establish stored. Bounded: a sign-out that
// fell further behind treats what it read as established since.
const ESTABLISHED_SESSION_LOG_LIMIT = 8;
let establishedSessions: EstablishedSession[] = [];

function digestSessionToken(token: string | null | undefined): string | null {
  return token ? bytesToHex(sha256(utf8ToBytes(token))) : null;
}

// A managed session is named by its tag alone: an establish may carry over
// the previous record's sync token, which then names nothing new.
function recordEstablish(
  identity: { managedSessionTag: string | null } | { authSessionToken: string | null | undefined },
): void {
  establishCount += 1;
  establishedSessions = [
    ...establishedSessions.slice(1 - ESTABLISHED_SESSION_LOG_LIMIT),
    "managedSessionTag" in identity
      ? {
          count: establishCount,
          managedSessionTag: identity.managedSessionTag,
          authSessionTokenDigest: null,
        }
      : {
          count: establishCount,
          managedSessionTag: null,
          authSessionTokenDigest: digestSessionToken(identity.authSessionToken),
        },
  ];
}

/**
 * isSessionEstablishedSince reports whether `secrets`, read after
 * `sinceEstablish` (`readManagedEstablishCount`) was taken, may belong to a
 * session established since: its managed session tag, or for a self-hosted
 * establish its sync session token, is one an establish since then stored. A
 * read that raced an establish and still returned the earlier record answers
 * false, so the earlier session is still signed out. No record, or an
 * establish gap past the log, answers true.
 */
export function isSessionEstablishedSince(
  sinceEstablish: number,
  secrets: SyncSecretsRecord | null,
): boolean {
  if (establishCount === sinceEstablish) {
    return false;
  }
  if (!secrets) {
    return true;
  }
  const since = establishedSessions.filter((entry) => entry.count > sinceEstablish);
  if (since.length !== establishCount - sinceEstablish) {
    return true;
  }
  const tokenDigest = digestSessionToken(secrets.authSessionToken);
  return since.some(
    (entry) =>
      (entry.managedSessionTag !== null &&
        entry.managedSessionTag === secrets.managedSessionTag) ||
      (entry.authSessionTokenDigest !== null &&
        entry.authSessionTokenDigest === tokenDigest),
  );
}

let settleWaiters = 0;

/** Waits out a refresh already in flight, so the caller reads its tokens. */
export async function settleInFlightManagedRefresh(): Promise<void> {
  // While a sign-out waits here the flight sends no resend: one could outlast
  // the sign-out's wait and mint a pair nobody revokes.
  settleWaiters += 1;
  try {
    await inFlightRefresh?.catch(() => undefined);
  } finally {
    settleWaiters -= 1;
  }
}

/** Keeps any refresh still in flight from reviving the session that ended. */
export function endManagedSessionRefresh(): void {
  sessionEpoch += 1;
}

// The server ended the session: the same boundary as a sign-out, minus the
// sign-out's own bookkeeping. The epoch moves before any await, so nothing
// lands between the caller's record check and its write; a failed token clear
// is left to the next one (the cached token can only narrow and is bound to
// this account). A wipe since `wipeEpoch` owns the record: the clear writes
// nothing, or the key it keeps would outlive the wipe.
async function clearExpiredManagedSession(
  secretStore: SyncSecretStore,
  secrets: SyncSecretsRecord,
  wipeEpoch: number,
): Promise<void> {
  endManagedSessionRefresh();
  if (
    !(await writeSyncSecretsUnlessWiped(
      secretStore,
      clearManagedSessionFromSecrets(secrets),
      wipeEpoch,
    ))
  ) {
    return;
  }
  await entitlementTokenStore.clearEntitlementToken().catch(() => undefined);
}

/** Changes whenever a managed session ends or is replaced on this device. */
export function readManagedSessionEpoch(): number {
  return sessionEpoch;
}

/**
 * ensureFreshManagedSession returns a managed access token that is safe to use
 * right now, renewing it first when it is about to expire.
 *
 * It is deliberately forgiving in every direction except a dead refresh chain:
 * a device whose server never issued a refresh token keeps using its long-lived
 * session unchanged, and a network failure returns the existing token rather
 * than clearing it — being offline must never look like being signed out.
 */
export async function ensureFreshManagedSession(
  secretStore: SyncSecretStore,
  now: Date = new Date(),
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<EnsureFreshManagedSessionResult> {
  for (;;) {
    const secrets = await secretStore.readSyncSecrets();
    if (!secrets?.managedAuthSessionToken) {
      return { ok: false, errorCode: "no_session" };
    }

    const sessionToken = secrets.managedAuthSessionToken;
    if (
      !secrets.managedRefreshToken ||
      !isDueForRefresh(secrets.managedAuthSessionExpiresAt, now)
    ) {
      // No refresh token: a legacy session, or a managed deployment without
      // refresh tokens, long-lived by construction — nothing to renew.
      return { ok: true, sessionToken, refreshed: false };
    }

    const outcome = await (inFlightRefresh ??
      startRefreshFlight(secretStore, { kind: "due", now }, managedClientFactory));
    switch (outcome.kind) {
      case "session":
        return { ok: true, sessionToken: outcome.sessionToken, refreshed: outcome.refreshed };
      case "unavailable":
        return { ok: true, sessionToken: outcome.sessionToken, refreshed: false };
      case "no_session":
        return { ok: false, errorCode: "no_session" };
      case "expired":
        return { ok: false, errorCode: "session_expired" };
      case "superseded":
        // Callers answer session_expired by clearing whatever is stored, and
        // what is stored now is the session that replaced this one.
        continue;
    }
  }
}

/**
 * renewRejectedManagedSession answers a 401 on `rejectedSessionToken`: it
 * yields a different token to retry with — one a concurrent refresh already
 * stored, or one this call obtains by spending the refresh token — whatever
 * the stored expiry says.
 *
 * A rejected access token alone never clears a refresh token. Credentials are
 * cleared only when the server refuses the refresh token itself, or when the
 * rejected session has no refresh token to fall back on (a legacy session the
 * 401 has already ended).
 */
export async function renewRejectedManagedSession(
  secretStore: SyncSecretStore,
  rejectedSessionToken: string,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<RenewRejectedManagedSessionResult> {
  for (;;) {
    const joined = inFlightRefresh;
    const outcome = await (joined ??
      startRefreshFlight(
        secretStore,
        { kind: "rejected", sessionToken: rejectedSessionToken },
        managedClientFactory,
      ));
    switch (outcome.kind) {
      case "session":
        if (outcome.sessionToken !== rejectedSessionToken) {
          return { ok: true, sessionToken: outcome.sessionToken };
        }
        if (!joined) {
          // The exchange handed back the rejected token itself: nothing new
          // to retry with, and looping would only spend another refresh.
          return { ok: false, errorCode: "refresh_unavailable" };
        }
        // A scheduled refresh that found nothing due; this 401 needs its own.
        continue;
      case "unavailable":
        if (joined && outcome.sessionToken !== rejectedSessionToken) {
          continue;
        }
        return { ok: false, errorCode: "refresh_unavailable" };
      case "no_session":
        return { ok: false, errorCode: "no_session" };
      case "expired":
        return { ok: false, errorCode: "session_expired" };
      case "superseded":
        // The next flight reads the replacing session and hands it back.
        continue;
    }
  }
}

/**
 * applyManagedAuthResultToSecrets folds a fresh auth result into a secrets
 * record. Every managed sign-in path routes its result through here so the
 * session token, its expiry, and the refresh pair are always written together
 * — a half-updated record would either renew against a spent token or expire
 * with a usable one sitting unused beside it.
 */
export function applyManagedAuthResultToSecrets(
  secrets: SyncSecretsRecord,
  auth: ManagedCloudAuthResult,
): SyncSecretsRecord {
  // The retry key belonged to the refresh token this result replaces.
  const {
    managedRefreshRetryKey: _spent,
    managedRefreshRetryKeyCreatedAt: _spentAt,
    ...rest
  } = secrets;
  return {
    ...rest,
    managedAuthSessionToken: auth.sessionToken,
    managedAuthSessionExpiresAt: auth.sessionExpiresAt || null,
    managedRefreshToken: auth.refreshToken ?? null,
    managedRefreshTokenExpiresAt: auth.refreshTokenExpiresAt ?? null,
  };
}

/**
 * clearManagedSessionFromSecrets drops every managed credential at once. Used
 * when the server has told us the session is gone, so no stale token or
 * unusable refresh token is left behind to be retried.
 */
export function clearManagedSessionFromSecrets(
  secrets: SyncSecretsRecord,
): SyncSecretsRecord {
  // The tag goes with the session: a later establish that missed
  // withNewManagedSessionTag then caches nothing instead of inheriting it.
  const {
    managedSessionTag: _ended,
    managedRefreshRetryKey: _endedKey,
    managedRefreshRetryKeyCreatedAt: _endedKeyAt,
    ...rest
  } = secrets;
  return {
    ...rest,
    managedAuthSessionToken: null,
    managedAuthSessionExpiresAt: null,
    managedRefreshToken: null,
    managedRefreshTokenExpiresAt: null,
  };
}

/**
 * keepManagedSessionOf carries the managed credentials of `current` (a record
 * read just before the write) onto `next`. A write that builds `next` from a
 * read taken before a network await would otherwise put back a refresh token
 * a renewal has since rotated away, and the server revokes the family on its
 * next use.
 */
export function keepManagedSessionOf(
  next: SyncSecretsRecord,
  current: SyncSecretsRecord,
): SyncSecretsRecord {
  // The tag and retry key are taken from `current` only, never left over from
  // `next`.
  const {
    managedSessionTag: _stale,
    managedRefreshRetryKey: _staleKey,
    managedRefreshRetryKeyCreatedAt: _staleKeyAt,
    ...rest
  } = next;
  return {
    ...rest,
    managedAuthSessionToken: current.managedAuthSessionToken,
    managedAuthSessionExpiresAt: current.managedAuthSessionExpiresAt,
    managedRefreshToken: current.managedRefreshToken,
    managedRefreshTokenExpiresAt: current.managedRefreshTokenExpiresAt,
    ...managedSessionTagOf(current),
    ...managedRefreshRetryKeyOf(current),
  };
}

/**
 * writeNewManagedSession stores `secrets` as a newly established managed
 * session. Every session establish (not a refresh rotation) goes through it.
 * The epoch moves in the same synchronous step that issues the write, so a
 * refresh of the previous session either wrote first or sees the move and
 * writes nothing.
 */
export function writeNewManagedSession(
  secretStore: Pick<SyncSecretStore, "writeSyncSecrets" | "clearSyncSecrets">,
  secrets: SyncSecretsRecord,
  wipeEpoch: number,
): Promise<boolean> {
  endManagedSessionRefresh();
  // A retry key left over from the previous session's refresh token.
  const {
    managedRefreshRetryKey: _previous,
    managedRefreshRetryKeyCreatedAt: _previousAt,
    ...rest
  } = secrets;
  const established = withNewManagedSessionTag(rest);
  recordEstablish({ managedSessionTag: established.managedSessionTag as string });
  return writeSyncSecretsUnlessWiped(secretStore, established, wipeEpoch);
}

/**
 * writeNewSelfHostedSession stores `secrets` as a newly established
 * self-hosted session. It moves the establish count in the same synchronous
 * step that issues the write, so a guarded sign-out begun earlier spares it.
 */
export function writeNewSelfHostedSession(
  secretStore: Pick<SyncSecretStore, "writeSyncSecrets" | "clearSyncSecrets">,
  secrets: SyncSecretsRecord,
  wipeEpoch: number,
): Promise<boolean> {
  recordEstablish({ authSessionToken: secrets.authSessionToken });
  return writeSyncSecretsUnlessWiped(secretStore, secrets, wipeEpoch);
}

/**
 * withNewManagedSessionTag marks `secrets` as a newly established managed
 * session, so a billing snapshot cached under any earlier session never
 * matches.
 */
export function withNewManagedSessionTag(
  secrets: SyncSecretsRecord,
): SyncSecretsRecord {
  return { ...secrets, managedSessionTag: createManagedSessionTag() };
}

// The session tag of `current`, for a record rebuilt around its session.
export function managedSessionTagOf(
  current: SyncSecretsRecord | null | undefined,
): { managedSessionTag?: string } {
  return current?.managedSessionTag
    ? { managedSessionTag: current.managedSessionTag }
    : {};
}

// The refresh retry key of `current`, for a record rebuilt around its session.
export function managedRefreshRetryKeyOf(
  current: SyncSecretsRecord | null | undefined,
): Pick<SyncSecretsRecord, "managedRefreshRetryKey" | "managedRefreshRetryKeyCreatedAt"> {
  if (!current?.managedRefreshRetryKey) {
    return {};
  }
  return current.managedRefreshRetryKeyCreatedAt
    ? {
        managedRefreshRetryKey: current.managedRefreshRetryKey,
        managedRefreshRetryKeyCreatedAt: current.managedRefreshRetryKeyCreatedAt,
      }
    : { managedRefreshRetryKey: current.managedRefreshRetryKey };
}

/** Test seam: drops the shared in-flight refresh between cases. */
export function resetManagedSessionRefreshStateForTests(): void {
  inFlightRefresh = null;
}

// Must be called with the slot empty and with no await between that check and
// this call, so two flights can never exchange at once.
function startRefreshFlight(
  secretStore: SyncSecretStore,
  trigger: RefreshFlightTrigger,
  managedClientFactory: ManagedCloudAPIClientFactory,
): Promise<RefreshFlightOutcome> {
  // The slot cannot hold another flight while this one runs, so clearing it
  // unconditionally releases only this flight.
  inFlightRefresh = runRefreshFlight(secretStore, trigger, managedClientFactory).finally(
    () => {
      inFlightRefresh = null;
    },
  );
  return inFlightRefresh;
}

async function runRefreshFlight(
  secretStore: SyncSecretStore,
  trigger: RefreshFlightTrigger,
  managedClientFactory: ManagedCloudAPIClientFactory,
): Promise<RefreshFlightOutcome> {
  const epoch = sessionEpoch;
  const wipeEpoch = readSyncWipeEpoch();
  const secrets = await secretStore.readSyncSecrets();
  const sessionToken = secrets?.managedAuthSessionToken;
  if (!secrets || !sessionToken) {
    return { kind: "no_session" };
  }

  if (trigger.kind === "rejected" && sessionToken !== trigger.sessionToken) {
    // Another refresh already replaced the rejected token.
    return { kind: "session", sessionToken, refreshed: false };
  }

  const refreshToken = secrets.managedRefreshToken;
  if (!refreshToken) {
    if (trigger.kind === "due") {
      return { kind: "session", sessionToken, refreshed: false };
    }
    if (epoch !== sessionEpoch) {
      return endedOrSuperseded(secretStore, null, sessionToken);
    }
    await clearExpiredManagedSession(secretStore, secrets, wipeEpoch);
    return { kind: "expired" };
  }

  if (
    trigger.kind === "due" &&
    !isDueForRefresh(secrets.managedAuthSessionExpiresAt, trigger.now)
  ) {
    return { kind: "session", sessionToken, refreshed: false };
  }

  return exchangeRefreshToken(
    secretStore,
    { refreshToken, currentSessionToken: sessionToken },
    { session: epoch, wipe: wipeEpoch },
    managedClientFactory,
  );
}

async function exchangeRefreshToken(
  secretStore: SyncSecretStore,
  tokens: { refreshToken: string; currentSessionToken: string },
  epochs: { session: number; wipe: number },
  managedClientFactory: ManagedCloudAPIClientFactory,
): Promise<RefreshFlightOutcome> {
  const epoch = epochs.session;
  const sessionAndWipeUnmoved = () =>
    epoch === sessionEpoch && readSyncWipeEpoch() === epochs.wipe;
  const retryKey = await storeRefreshRetryKey(secretStore, tokens, epochs);
  if (retryKey === null || !sessionAndWipeUnmoved()) {
    return endedOrSuperseded(
      secretStore,
      await secretStore.readSyncSecrets(),
      tokens.currentSessionToken,
    );
  }
  const client = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
  let result = await client.refreshSession(tokens.refreshToken, retryKey.key);
  // The same token and key again: a first request the server applied answers
  // with a fresh pair (its lost one revoked), one it never saw refreshes as
  // usual. Only while the server's two-minute retry window is surely open.
  if (
    !result.ok &&
    isLostRefreshResponse(result.errorCode) &&
    sessionAndWipeUnmoved() &&
    settleWaiters === 0 &&
    isWithinRefreshRetryWindow(retryKey.createdAt, Date.now())
  ) {
    result = await client.refreshSession(tokens.refreshToken, retryKey.key);
  }
  // SF-0005: an answer that carries no usable session token or no successor
  // refresh token is not a rotation; storing it would drop the refresh token
  // and leave a blank session. Treated like an unreadable answer.
  if (
    result.ok &&
    (result.auth.sessionToken.trim().length === 0 ||
      !result.auth.refreshToken ||
      Boolean(result.auth.totpChallenge))
  ) {
    result = { ok: false, errorCode: "invalid_response" };
  }
  // The server revoked the whole family; keeping it would only fail again.
  const refused = !result.ok && result.errorCode === "unauthorized";

  if (!result.ok && !refused && epoch === sessionEpoch) {
    // Network trouble, rate limiting, or a server error. The session may well
    // still be valid — hand back what we have and let the actual request decide.
    return { kind: "unavailable", sessionToken: tokens.currentSessionToken };
  }

  // The record is re-read after the await: anything else that changed it in
  // the meantime (a recovery package, a sync session) must survive. A record
  // that no longer holds this session, or an epoch a session end or establish
  // moved, is not this refresh's to write. Nothing awaits between this check
  // and the write.
  const fresh = await secretStore.readSyncSecrets();
  if (
    !fresh ||
    epoch !== sessionEpoch ||
    fresh.managedAuthSessionToken !== tokens.currentSessionToken
  ) {
    return endedOrSuperseded(secretStore, fresh, tokens.currentSessionToken);
  }
  if (!result.ok) {
    await clearExpiredManagedSession(secretStore, fresh, epochs.wipe);
    return { kind: "expired" };
  }
  if (
    !(await writeSyncSecretsUnlessWiped(
      secretStore,
      applyManagedAuthResultToSecrets(fresh, result.auth),
      epochs.wipe,
    ))
  ) {
    return { kind: "expired" };
  }
  return { kind: "session", sessionToken: result.auth.sessionToken, refreshed: true };
}

// The retry key for this exchange, stored before the request so a resend after
// a lost response (or a process kill) carries the same one. A key already
// stored belongs to this refresh token: every rotation and session end drops
// it. Once the server's retry window has passed since the key was made, a
// fresh one goes out instead. Null when the session ended or changed
// meanwhile. A failed store still sends the key, but nothing remembers it: the
// next exchange of this token, in this process too, makes another one.
async function storeRefreshRetryKey(
  secretStore: SyncSecretStore,
  tokens: { refreshToken: string; currentSessionToken: string },
  epochs: { session: number; wipe: number },
): Promise<{ key: string; createdAt: string } | null> {
  const current = await secretStore.readSyncSecrets();
  if (
    !current ||
    epochs.session !== sessionEpoch ||
    current.managedAuthSessionToken !== tokens.currentSessionToken ||
    current.managedRefreshToken !== tokens.refreshToken
  ) {
    return null;
  }
  const nowMs = Date.now();
  if (
    current.managedRefreshRetryKey &&
    current.managedRefreshRetryKeyCreatedAt &&
    isWithinRefreshRetryWindow(current.managedRefreshRetryKeyCreatedAt, nowMs)
  ) {
    return {
      key: current.managedRefreshRetryKey,
      createdAt: current.managedRefreshRetryKeyCreatedAt,
    };
  }
  const retryKey = {
    key: createRetryKey(),
    createdAt: new Date(nowMs).toISOString(),
  };
  const stored = await writeSyncSecretsUnlessWiped(
    secretStore,
    {
      ...current,
      managedRefreshRetryKey: retryKey.key,
      managedRefreshRetryKeyCreatedAt: retryKey.createdAt,
    },
    epochs.wipe,
  ).catch(() => readSyncWipeEpoch() === epochs.wipe);
  return stored ? retryKey : null;
}

// The server's retry window for a refresh token and its key.
const REFRESH_RETRY_WINDOW_MS = 2 * 60 * 1000;

// Counted from the key's creation, which precedes the server's first sight of
// it, so the window closes here no later than on the server. A key without a
// readable creation time, or one stamped in the future (the clock was set
// back), counts as expired.
function isWithinRefreshRetryWindow(createdAt: string, nowMs: number): boolean {
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs)) {
    return false;
  }
  const ageMs = nowMs - createdMs;
  return ageMs >= 0 && ageMs < REFRESH_RETRY_WINDOW_MS;
}

// Failures after which the request may have reached the server and its answer
// was lost: no response, an unreadable one, or a server fault (the refresh call
// maps a 5xx to `network_failed`; `generic` is a 4xx the server answered).
function isLostRefreshResponse(errorCode: string): boolean {
  return errorCode === "network_failed" || errorCode === "invalid_response";
}

// Callers answer `expired` by clearing whatever is stored, so a refresh whose
// session another one replaced reports `superseded` instead. A read taken just
// before an establish still shows the old token: when it does, read once more.
async function endedOrSuperseded(
  secretStore: SyncSecretStore,
  fresh: SyncSecretsRecord | null,
  sessionToken: string,
): Promise<{ kind: "superseded" } | { kind: "expired" }> {
  const isOther = (token: string | null | undefined) =>
    Boolean(token) && token !== sessionToken;
  if (
    isOther(fresh?.managedAuthSessionToken) ||
    isOther((await secretStore.readSyncSecrets())?.managedAuthSessionToken)
  ) {
    return { kind: "superseded" };
  }
  return { kind: "expired" };
}

function isDueForRefresh(expiresAt: string | null, now: Date): boolean {
  if (!expiresAt) {
    // A session whose expiry the server never reported cannot be renewed on a
    // schedule; leave it alone and let a real 401 drive re-authentication.
    return false;
  }

  const expiryMs = Date.parse(expiresAt);
  if (Number.isNaN(expiryMs)) {
    return false;
  }

  return expiryMs - now.getTime() <= MANAGED_SESSION_REFRESH_SKEW_MS;
}
