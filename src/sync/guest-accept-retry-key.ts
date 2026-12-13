import { createRetryKey } from "../security/sync-crypto";

// The server honours a retry for ten minutes after the accept; the key is made
// before it, so counting from the key's creation stays inside that window.
const GUEST_ACCEPT_RETRY_WINDOW_MS = 10 * 60 * 1000;

// In memory only, never stored or logged: the key of the one accept whose
// answer was lost, with the invite token it was sent with.
let pendingGuestAccept: {
  inviteToken: string;
  retryKey: string;
  createdAtMs: number;
} | null = null;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;

function forget(): void {
  pendingGuestAccept = null;
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer);
    expiryTimer = null;
  }
}

export function guestAcceptRetryKeyFor(inviteToken: string): string {
  const nowMs = Date.now();
  const elapsedMs = nowMs - (pendingGuestAccept?.createdAtMs ?? nowMs);
  if (
    pendingGuestAccept?.inviteToken !== inviteToken ||
    elapsedMs < 0 ||
    elapsedMs >= GUEST_ACCEPT_RETRY_WINDOW_MS
  ) {
    forget();
    const minted = { inviteToken, retryKey: createRetryKey(), createdAtMs: nowMs };
    pendingGuestAccept = minted;
    // Past the window the server no longer honours it; drop it from memory.
    expiryTimer = setTimeout(forget, GUEST_ACCEPT_RETRY_WINDOW_MS);
    // Node (tests, tooling) would otherwise stay alive for the window.
    (expiryTimer as { unref?: () => void }).unref?.();
    return minted.retryKey;
  }
  return pendingGuestAccept.retryKey;
}

/**
 * Spends the kept key once the caller has persisted the session the accept
 * returned. Until then the key stays: a refusal says nothing about an earlier
 * send that landed (a rate limit is answered before the invite is read), and a
 * session that never reached secure storage is recovered only by resending
 * this key — the invite itself is already consumed.
 */
export function spendGuestAcceptRetryKey(inviteToken: string): void {
  if (pendingGuestAccept?.inviteToken === inviteToken) {
    forget();
  }
}

/**
 * Forgets the kept key at every end of the local session (sign-out, 401,
 * disconnect, wipe): the key would sign this device in to a guest account
 * again.
 */
export function clearGuestAcceptRetryKey(): void {
  forget();
}
