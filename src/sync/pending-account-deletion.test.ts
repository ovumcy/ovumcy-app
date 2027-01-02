import { createManagedCloudAPIClient } from "./managed-cloud-api-client";

async function session(fields: Record<string, unknown>) {
  const fetch = jest.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        account_id: "account-1",
        login: "AAAA-BBBB-CCCC-DDDD",
        session_expires_at: "2027-02-01T00:00:00Z",
        sync_entitlement: {
          sync_allowed: false,
          source: "none",
          updated_at: "2027-01-01T00:00:00Z",
          effective_at: "2027-01-01T00:00:00Z",
          explanation: "none",
        },
        totp_enabled: true,
        ...fields,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  const result = await createManagedCloudAPIClient(
    "https://managed.example",
    fetch,
  ).getSession("session-1");
  if (!result.ok) throw new Error(result.errorCode);
  return result.session;
}

const AT = "2027-01-05T10:00:00Z";

describe("the waiting deletion an Ovumcy Cloud session answer reports", () => {
  it.each([
    ["an older server sends nothing", {}, undefined],
    [
      "a date",
      { pending_account_deletion_effective_at: AT },
      { effectiveAt: AT },
    ],
    [
      "a date that cannot be read",
      { pending_account_deletion_effective_at: "soon" },
      { effectiveAt: null },
    ],
  ])("%s", async (_name, fields, expected) => {
    const view = await session(fields);
    expect(view.pendingAccountDeletion).toEqual(expected);
    expect(view.pendingPasswordReset).toBeUndefined();
  });

  it("reads it beside a held reset", async () => {
    const view = await session({
      pending_password_reset_effective_at: AT,
      pending_account_deletion_effective_at: AT,
    });
    expect(view.pendingPasswordReset).toEqual({ effectiveAt: AT });
    expect(view.pendingAccountDeletion).toEqual({ effectiveAt: AT });
  });
});
