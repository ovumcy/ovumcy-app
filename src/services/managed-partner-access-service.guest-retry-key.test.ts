import { REFRESH_RETRY_KEY_SHAPE } from "../test/refresh-retry-key";
import {
  acceptManagedPartnerInviteAsGuest,
  clearGuestAcceptRetryKey,
  resetGuestAcceptRetryKeyForTests,
  spendGuestAcceptRetryKey,
} from "./managed-partner-access-service";

const ACCEPTED = {
  account_id: "guest-account-1",
  session_token: "guest-session-1",
  session_expires_at: "2026-04-12T00:00:00.000Z",
  grant: {
    id: "grant-9",
    owner_account_id: "owner-1",
    partner_account_id: "guest-account-1",
    access_level: "full",
    source_invite_id: "invite-9",
    accepted_at: "2026-04-05T08:00:00.000Z",
    last_seen_at: "2026-04-05T08:00:00.000Z",
    created_at: "2026-04-05T08:00:00.000Z",
    updated_at: "2026-04-05T08:00:00.000Z",
  },
  invite: {
    id: "invite-9",
    owner_account_id: "owner-1",
    access_level: "full",
    status: "accepted",
    expires_at: "2026-04-10T00:00:00.000Z",
    accepted_at: "2026-04-05T08:00:00.000Z",
    accepted_account_id: "guest-account-1",
    created_by: "owner-1",
    created_at: "2026-04-01T00:00:00.000Z",
    updated_at: "2026-04-05T08:00:00.000Z",
  },
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const accepted = () => answer(201, ACCEPTED);
const refused = () => answer(400, { error: "invalid_partner_invite" });
const lost = () => Promise.reject(new TypeError("Network request failed"));

function sentBodies(): { invite_token: string; retry_key?: string }[] {
  return (global.fetch as jest.Mock).mock.calls.map(
    (call) => JSON.parse(String(call[1]?.body)) as { invite_token: string; retry_key?: string },
  );
}

describe("guest accept retry key", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetGuestAcceptRetryKeyForTests();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("sends a fresh retry key with the invite token", async () => {
    global.fetch = jest.fn().mockResolvedValue(accepted()) as typeof fetch;

    await expect(acceptManagedPartnerInviteAsGuest("invite-a")).resolves.toEqual(
      expect.objectContaining({ ok: true }),
    );

    const [body] = sentBodies();
    expect(body?.invite_token).toBe("invite-a");
    expect(body?.retry_key).toMatch(REFRESH_RETRY_KEY_SHAPE);
  });

  it("resends the same token with the same key once after a lost answer", async () => {
    global.fetch = jest
      .fn()
      .mockImplementationOnce(lost)
      .mockResolvedValueOnce(accepted()) as typeof fetch;

    await expect(acceptManagedPartnerInviteAsGuest("invite-a")).resolves.toEqual(
      expect.objectContaining({ ok: true }),
    );

    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
  });

  it("does not resend an answered refusal", async () => {
    global.fetch = jest.fn().mockResolvedValue(refused()) as typeof fetch;

    await expect(acceptManagedPartnerInviteAsGuest("invite-a")).resolves.toEqual({
      ok: false,
      errorCode: "invalid_partner_invite",
    });
    expect(sentBodies()).toHaveLength(1);
  });

  it("keeps the key of a still-unanswered accept for the user's retry of the same invite only", async () => {
    global.fetch = jest.fn().mockImplementation(lost) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    global.fetch = jest.fn().mockResolvedValue(accepted()) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    const [retry] = sentBodies();
    global.fetch = jest.fn().mockResolvedValue(accepted()) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-b");
    const [other] = sentBodies();

    expect(retry?.retry_key).toMatch(REFRESH_RETRY_KEY_SHAPE);
    expect(other?.retry_key).toMatch(REFRESH_RETRY_KEY_SHAPE);
    expect(other?.retry_key).not.toBe(retry?.retry_key);
  });

  it("shares one exchange between overlapping accepts of the same invite", async () => {
    global.fetch = jest.fn().mockImplementation(async () => accepted()) as typeof fetch;

    const [first, second] = await Promise.all([
      acceptManagedPartnerInviteAsGuest("invite-a"),
      acceptManagedPartnerInviteAsGuest("invite-a"),
    ]);

    expect(sentBodies()).toHaveLength(1);
    expect(second).toBe(first);
  });

  it("starts a new key once the server's ten-minute retry window has passed", async () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(1_000_000);
    try {
      global.fetch = jest.fn().mockImplementation(lost) as typeof fetch;
      await acceptManagedPartnerInviteAsGuest("invite-a");
      const [first] = sentBodies();
      now.mockReturnValue(1_000_000 + 10 * 60 * 1000);
      global.fetch = jest.fn().mockResolvedValue(refused()) as typeof fetch;
      await acceptManagedPartnerInviteAsGuest("invite-a");
      const [late] = sentBodies();

      expect(late?.retry_key).toMatch(REFRESH_RETRY_KEY_SHAPE);
      expect(late?.retry_key).not.toBe(first?.retry_key);
    } finally {
      now.mockRestore();
    }
  });

  it("keeps the key through refusals and a session until the caller spends it", async () => {
    global.fetch = jest.fn().mockImplementation(lost) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    const [first] = sentBodies();
    global.fetch = jest
      .fn()
      .mockResolvedValue(answer(429, { error: "rate_limited" })) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    const [afterRateLimit] = sentBodies();
    global.fetch = jest.fn().mockResolvedValue(accepted()) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    const [afterRefusal] = sentBodies();
    global.fetch = jest.fn().mockResolvedValue(refused()) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    const [afterUnpersistedSession] = sentBodies();
    spendGuestAcceptRetryKey("invite-a");
    global.fetch = jest.fn().mockResolvedValue(refused()) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    const [afterSession] = sentBodies();

    expect(afterRateLimit?.retry_key).toBe(first?.retry_key);
    expect(afterRefusal?.retry_key).toBe(first?.retry_key);
    expect(afterUnpersistedSession?.retry_key).toBe(first?.retry_key);
    expect(afterSession?.retry_key).toMatch(REFRESH_RETRY_KEY_SHAPE);
    expect(afterSession?.retry_key).not.toBe(first?.retry_key);
  });

  it("spending one invite's key after its session leaves another invite's kept key alone", async () => {
    let answerA: (response: Response) => void = () => undefined;
    global.fetch = jest.fn((_url: unknown, init?: RequestInit) =>
      String(init?.body).includes("invite-a")
        ? new Promise<Response>((resolve) => {
            answerA = resolve;
          })
        : lost(),
    ) as typeof fetch;
    const acceptA = acceptManagedPartnerInviteAsGuest("invite-a");
    await acceptManagedPartnerInviteAsGuest("invite-b");
    const keyB = sentBodies().find((body) => body.invite_token === "invite-b")?.retry_key;
    answerA(accepted());
    await acceptA;
    spendGuestAcceptRetryKey("invite-a");
    global.fetch = jest.fn().mockResolvedValue(refused()) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-b");
    const [retryB] = sentBodies();

    expect(retryB?.retry_key).toBe(keyB);
  });

  it("forgets the kept key when the device's session state is cleared", async () => {
    global.fetch = jest.fn().mockImplementation(lost) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    const [first] = sentBodies();
    clearGuestAcceptRetryKey();
    global.fetch = jest.fn().mockResolvedValue(refused()) as typeof fetch;
    await acceptManagedPartnerInviteAsGuest("invite-a");
    const [afterClear] = sentBodies();

    expect(afterClear?.retry_key).toMatch(REFRESH_RETRY_KEY_SHAPE);
    expect(afterClear?.retry_key).not.toBe(first?.retry_key);
  });

  it("drops the kept key from memory when the retry window ends", async () => {
    jest.useFakeTimers({ doNotFake: ["Date", "nextTick", "queueMicrotask"] });
    try {
      global.fetch = jest.fn().mockImplementation(lost) as typeof fetch;
      await acceptManagedPartnerInviteAsGuest("invite-a");
      const [first] = sentBodies();
      jest.advanceTimersByTime(10 * 60 * 1000 - 1);
      global.fetch = jest.fn().mockImplementation(lost) as typeof fetch;
      await acceptManagedPartnerInviteAsGuest("invite-a");
      const [beforeEnd] = sentBodies();
      jest.advanceTimersByTime(1);
      global.fetch = jest.fn().mockResolvedValue(refused()) as typeof fetch;
      await acceptManagedPartnerInviteAsGuest("invite-a");
      const [afterEnd] = sentBodies();

      // Date is real here, so only the timer can have dropped the key.
      expect(beforeEnd?.retry_key).toBe(first?.retry_key);
      expect(afterEnd?.retry_key).toMatch(REFRESH_RETRY_KEY_SHAPE);
      expect(afterEnd?.retry_key).not.toBe(first?.retry_key);
      clearGuestAcceptRetryKey();
      // A forgotten key leaves no timer holding it.
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
