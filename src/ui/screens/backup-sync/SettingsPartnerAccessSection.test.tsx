import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform, Share } from "react-native";

import { getPartnerCopy } from "../../../i18n/partner-copy";
import type {
  ManagedCloudPartnerAccessGrant,
  ManagedCloudPartnerAccessOverview,
  ManagedCloudPartnerInvite,
} from "../../../sync/managed-cloud-api-client";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { SettingsPartnerAccessSection } from "./SettingsPartnerAccessSection";

const copy = getPartnerCopy("en");

function noop() {}

function createInvite(
  overrides: Partial<ManagedCloudPartnerInvite> = {},
): ManagedCloudPartnerInvite {
  return {
    id: "invite-1",
    ownerAccountID: "owner-1",
    accessLevel: "full",
    status: "pending",
    expiresAt: "2099-04-01T00:00:00.000Z",
    acceptedAt: null,
    acceptedAccountID: null,
    revokedAt: null,
    revokedReason: "",
    createdBy: "owner-1",
    createdAt: "2026-03-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
    ...overrides,
  };
}

function createGrant(
  overrides: Partial<ManagedCloudPartnerAccessGrant> = {},
): ManagedCloudPartnerAccessGrant {
  return {
    id: "grant-1",
    ownerAccountID: "owner-1",
    partnerAccountID: "partner-1",
    accessLevel: "summary",
    sourceInviteID: "invite-1",
    acceptedAt: "2026-03-05T00:00:00.000Z",
    lastSeenAt: "2026-03-10T00:00:00.000Z",
    revokedAt: null,
    revokedReason: "",
    createdAt: "2026-03-05T00:00:00.000Z",
    updatedAt: "2026-03-05T00:00:00.000Z",
    ...overrides,
  };
}

function createBaseProps() {
  return {
    copy,
    errorMessage: "",
    hasManagedSession: false,
    inviteAccessLevel: "full" as const,
    inviteLink: "",
    isBusy: false,
    locale: "en",
    onAcceptInvite: noop,
    onAcceptInviteAsGuest: noop,
    onAccessLevelChange: noop,
    onChooseSignIn: noop,
    onIssueInvite: noop,
    onOpenGrant: noop,
    onRevokeGrant: noop,
    onRevokeInvite: noop,
    overview: null as ManagedCloudPartnerAccessOverview | null,
    pendingInviteToken: "",
    showOwnerControls: false,
    statusMessage: "",
  };
}

describe("SettingsPartnerAccessSection", () => {
  it("wires the revoke/open controls for pending invites and owned and shared grants, across both access levels", async () => {
    const onRevokeInvite = jest.fn();
    const onOpenGrant = jest.fn();
    const onRevokeGrant = jest.fn();
    const overview: ManagedCloudPartnerAccessOverview = {
      owned: {
        invites: [createInvite({ id: "invite-1", accessLevel: "summary" })],
        grants: [createGrant({ id: "grant-1", accessLevel: "full" })],
      },
      sharedWithMe: [
        createGrant({
          id: "grant-9",
          partnerAccountID: "me",
          accessLevel: "full",
        }),
      ],
    };

    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          onOpenGrant={onOpenGrant}
          onRevokeGrant={onRevokeGrant}
          onRevokeInvite={onRevokeInvite}
          overview={overview}
          showOwnerControls
        />
      </AppPreferencesTestProvider>,
    );

    // Pending invite renders with the "summary" access level (the "full"
    // arm is exercised via the owned grant below).
    expect(screen.getByTestId("settings-partner-invite-invite-1")).toBeTruthy();
    expect(
      screen.getByTestId("settings-partner-invite-info-invite-1").props
        .accessibilityLabel,
    ).toContain(copy.accessLevelSummary);
    await fireEvent.press(screen.getByTestId("settings-partner-revoke-invite-invite-1"));
    expect(onRevokeInvite).toHaveBeenCalledWith("invite-1");

    // Owned grant renders with "full" (the "summary" arm is exercised by
    // the invite above).
    expect(
      screen.getByTestId("settings-partner-grant-info-grant-1").props
        .accessibilityLabel,
    ).toContain(copy.accessLevelFull);
    await fireEvent.press(screen.getByTestId("settings-partner-open-grant-grant-1"));
    await fireEvent.press(screen.getByTestId("settings-partner-revoke-grant-grant-1"));
    expect(onOpenGrant).toHaveBeenCalledWith("grant-1");
    expect(onRevokeGrant).toHaveBeenCalledWith("grant-1");

    // Shared-with-me grant open action.
    expect(screen.getByTestId("settings-partner-shared-grant-grant-9")).toBeTruthy();
    await fireEvent.press(
      screen.getByTestId("settings-partner-open-shared-grant-grant-9"),
    );
    expect(onOpenGrant).toHaveBeenCalledWith("grant-9");
  });

  it("shows the premium lock card instead of owner controls when the plan is locked, even with existing invite history", async () => {
    const overview: ManagedCloudPartnerAccessOverview = {
      owned: {
        invites: [createInvite()],
        grants: [],
      },
      sharedWithMe: [],
    };

    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          overview={overview}
          showOwnerControls={false}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("settings-partner-plan-lock")).toBeTruthy();
    expect(screen.getByText(copy.premiumLockTitle)).toBeTruthy();
    expect(screen.queryByTestId("settings-partner-issue-button")).toBeNull();
    expect(
      screen.queryByTestId("settings-partner-access-level-full"),
    ).toBeNull();
    // The invite/grant history lists still render underneath the lock card.
    expect(screen.getByTestId("settings-partner-invite-invite-1")).toBeTruthy();
  });

  it("shares the invite link only through the OS share sheet and keeps it non-selectable", async () => {
    const link = `https://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=${"11".repeat(32)}`;
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });

    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          inviteLink={link}
          showOwnerControls
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("settings-partner-invite-link").props.selectable).toBe(false);
    expect(screen.queryByTestId("settings-partner-share-invite-button")).toBeTruthy();
    expect(screen.getByText(copy.shareInviteLinkLabel)).toBeTruthy();

    await fireEvent.press(screen.getByTestId("settings-partner-share-invite-button"));

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(shareSpy).toHaveBeenCalledWith(
      { message: link },
      { dialogTitle: copy.shareInviteLinkLabel },
    );
    shareSpy.mockRestore();
  });

  it("offers no share action while no invite link is held", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection {...createBaseProps()} showOwnerControls />
      </AppPreferencesTestProvider>,
    );

    expect(screen.queryByTestId("settings-partner-share-invite-button")).toBeNull();
  });

  it("tells the user a newer invite link replaced the earlier one, only while an invite is pending", async () => {
    const { rerender } = await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          inviteReplaced
          pendingInviteToken="tok"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("settings-partner-invite-replaced-notice")).toBeTruthy();
    expect(screen.getByText(copy.inviteReplacedNotice)).toBeTruthy();

    await rerender(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection {...createBaseProps()} pendingInviteToken="tok" />
      </AppPreferencesTestProvider>,
    );
    expect(screen.queryByTestId("settings-partner-invite-replaced-notice")).toBeNull();
  });

  it("tells a web owner when the browser has no share sheet for the invite link", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "web");
    const original = Object.getOwnPropertyDescriptor(globalThis.navigator, "share");
    Object.defineProperty(globalThis.navigator, "share", {
      configurable: true,
      value: undefined,
    });
    try {
      const shareSpy = jest.spyOn(Share, "share").mockRejectedValue(new Error("x"));
      shareSpy.mockClear();
      await render(
        <AppPreferencesTestProvider>
          <SettingsPartnerAccessSection
            {...createBaseProps()}
            inviteLink="https://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=ab"
            showOwnerControls
          />
        </AppPreferencesTestProvider>,
      );
      expect(screen.queryByTestId("settings-partner-share-unavailable")).toBeNull();
      await fireEvent.press(screen.getByTestId("settings-partner-share-invite-button"));
      expect(await screen.findByTestId("settings-partner-share-unavailable")).toBeTruthy();
      expect(screen.getByText(copy.shareInviteLinkUnavailable)).toBeTruthy();
      expect(shareSpy).not.toHaveBeenCalled();
    } finally {
      restore.restore();
      if (original) {
        Object.defineProperty(globalThis.navigator, "share", original);
      } else {
        delete (globalThis.navigator as { share?: unknown }).share;
      }
    }
  });

  it("shows no notice when a web browser with a share API is cancelled", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "web");
    const original = Object.getOwnPropertyDescriptor(globalThis.navigator, "share");
    Object.defineProperty(globalThis.navigator, "share", {
      configurable: true,
      value: jest.fn(),
    });
    try {
      const abort = new Error("cancelled");
      abort.name = "AbortError";
      const shareSpy = jest.spyOn(Share, "share").mockRejectedValue(abort);
      shareSpy.mockClear();
      await render(
        <AppPreferencesTestProvider>
          <SettingsPartnerAccessSection
            {...createBaseProps()}
            inviteLink="https://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=ab"
            showOwnerControls
          />
        </AppPreferencesTestProvider>,
      );
      await fireEvent.press(screen.getByTestId("settings-partner-share-invite-button"));
      expect(shareSpy).toHaveBeenCalledTimes(1);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(screen.queryByTestId("settings-partner-share-unavailable")).toBeNull();
    } finally {
      restore.restore();
      if (original) {
        Object.defineProperty(globalThis.navigator, "share", original);
      } else {
        delete (globalThis.navigator as { share?: unknown }).share;
      }
    }
  });

  it("shows no notice when a native share sheet fails or is dismissed", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "android");
    try {
      const shareSpy = jest
        .spyOn(Share, "share")
        .mockRejectedValue(new Error("dismissed"));
      shareSpy.mockClear();
      await render(
        <AppPreferencesTestProvider>
          <SettingsPartnerAccessSection
            {...createBaseProps()}
            inviteLink="https://invite.ovumcy.cloud/backup-sync?invite_token=tok#k=ab"
            showOwnerControls
          />
        </AppPreferencesTestProvider>,
      );
      await fireEvent.press(screen.getByTestId("settings-partner-share-invite-button"));
      expect(shareSpy).toHaveBeenCalledTimes(1);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(screen.queryByTestId("settings-partner-share-unavailable")).toBeNull();
    } finally {
      restore.restore();
    }
  });

  it("offers no guest accept on web and leaves the invite for the app", async () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });
    try {
      await render(
        <AppPreferencesTestProvider>
          <SettingsPartnerAccessSection {...createBaseProps()} pendingInviteToken="tok" />
        </AppPreferencesTestProvider>,
      );

      expect(screen.queryByTestId("settings-partner-accept-guest-button")).toBeNull();
      expect(screen.getByText(copy.acceptChoiceHintWeb)).toBeTruthy();
      expect(screen.getByTestId("settings-partner-signin-to-accept-button")).toBeTruthy();
    } finally {
      Object.defineProperty(Platform, "OS", { configurable: true, value: originalOS });
    }
  });

  it("offers the guest accept on a native build", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection {...createBaseProps()} pendingInviteToken="tok" />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("settings-partner-accept-guest-button")).toBeTruthy();
    expect(screen.queryByTestId("settings-partner-accept-guest-web-hint")).toBeNull();
  });

  it("shows the error banner when errorMessage is set", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          errorMessage={copy.errors.networkFailed}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("settings-partner-error-banner")).toBeTruthy();
    expect(screen.getByText(copy.errors.networkFailed)).toBeTruthy();
  });

  it("prompts a re-share on a legacy grant and on a grant flagged by the key-context check", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          hasManagedSession
          showOwnerControls
          overview={{
            owned: {
              invites: [],
              grants: [
                createGrant({ id: "grant-legacy", sourceInviteID: null }),
                createGrant({ id: "grant-2", sourceInviteID: "invite-2" }),
                createGrant({ id: "grant-3", sourceInviteID: "invite-3" }),
              ],
            },
            sharedWithMe: [],
          }}
          reshareRequiredGrantIDs={["grant-3"]}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("settings-partner-grant-reshare-grant-legacy")).toBeTruthy();
    expect(screen.getByTestId("settings-partner-grant-reshare-grant-3")).toBeTruthy();
    expect(screen.queryByTestId("settings-partner-grant-reshare-grant-2")).toBeNull();
    expect(
      screen.getByTestId("settings-partner-grant-info-grant-legacy").props.accessibilityLabel,
    ).toContain(copy.grantReshareRequiredHint);
  });

  it("tells the partner to ask for a new invite on a shared grant with no source invite, and only then", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          hasManagedSession
          overview={{
            owned: { invites: [], grants: [] },
            sharedWithMe: [
              createGrant({ id: "grant-legacy", sourceInviteID: null }),
              createGrant({ id: "grant-ok", sourceInviteID: "invite-2" }),
              createGrant({
                id: "grant-revoked",
                sourceInviteID: null,
                revokedAt: "2026-03-09T00:00:00.000Z",
              }),
            ],
          }}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("settings-partner-shared-grant-legacy-grant-legacy")).toBeTruthy();
    expect(screen.getByText(copy.sharedGrantLegacyHint)).toBeTruthy();
    expect(screen.queryByTestId("settings-partner-shared-grant-legacy-grant-ok")).toBeNull();
    expect(screen.queryByTestId("settings-partner-shared-grant-legacy-grant-revoked")).toBeNull();
  });

  it("lists no expired invite as pending and keeps one whose expiry cannot be read", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          hasManagedSession
          overview={{
            owned: {
              invites: [
                createInvite({ id: "invite-expired", expiresAt: "2020-01-01T00:00:00.000Z" }),
                createInvite({ id: "invite-live" }),
                createInvite({ id: "invite-unreadable", expiresAt: "not-a-date" }),
              ],
              grants: [],
            },
            sharedWithMe: [],
          }}
          showOwnerControls
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.queryByTestId("settings-partner-revoke-invite-invite-expired")).toBeNull();
    expect(screen.getByTestId("settings-partner-revoke-invite-invite-live")).toBeTruthy();
    expect(screen.getByTestId("settings-partner-revoke-invite-invite-unreadable")).toBeTruthy();
  });

  it("lists no revoked grant as shared with this account", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          hasManagedSession
          overview={{
            owned: { invites: [], grants: [] },
            sharedWithMe: [
              createGrant({ id: "grant-revoked", revokedAt: "2026-03-09T00:00:00.000Z" }),
            ],
          }}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.queryByTestId("settings-partner-shared-grant-grant-revoked")).toBeNull();
    expect(screen.queryByText(copy.sharedWithMeTitle)).toBeNull();
  });

  it("labels the last-seen time as a fetch of the shared view, not a read receipt", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SettingsPartnerAccessSection
          {...createBaseProps()}
          hasManagedSession
          overview={{
            owned: { invites: [], grants: [createGrant({ lastSeenAt: null })] },
            sharedWithMe: [],
          }}
          showOwnerControls
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(`${copy.lastSeenLabel}: ${copy.lastSeenNever}`)).toBeTruthy();
    expect(copy.lastSeenNever).not.toMatch(/open/i);
  });
});
