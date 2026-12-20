import { useState } from "react";
import { Platform, Share, StyleSheet, Text, View } from "react-native";

import type { PartnerCopy } from "../../../i18n/partner-copy";
import { formatBackupSyncLastSeen } from "../../../services/backup-sync-view-service";
import { isManagedPartnerGrantReshareRequired } from "../../../services/managed-partner-share-service";
import type {
  ManagedCloudPartnerAccessGrant,
  ManagedCloudPartnerAccessLevel,
  ManagedCloudPartnerAccessOverview,
  ManagedCloudPartnerInvite,
} from "../../../sync/managed-cloud-api-client";
import { AppButton } from "../../components/AppButton";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { FeatureCard } from "../../components/FeatureCard";
import { PremiumLockCard } from "../../components/PremiumLockCard";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

// The invite link carries the client-only invite secret in its fragment, so
// it goes only to the OS share sheet the user opens: never the clipboard, a
// log, or a route param. A failed or dismissed native sheet is not an error to
// surface, and its reason is not logged. On web, a browser with no share API
// at all would leave the owner with a non-selectable link and no way out, so
// that one case is decided up front and reported; a rejection from a browser
// that has the API (a cancel included) is swallowed like a native dismissal.
function shareInviteLink(
  inviteLink: string,
  dialogTitle: string,
  onWebUnavailable: () => void,
): void {
  if (
    Platform.OS === "web" &&
    (typeof navigator === "undefined" || typeof navigator.share !== "function")
  ) {
    onWebUnavailable();
    return;
  }
  void Share.share({ message: inviteLink }, { dialogTitle }).catch(() => {});
}

type SettingsPartnerAccessSectionProps = {
  copy: PartnerCopy;
  errorMessage: string;
  hasManagedSession: boolean;
  inviteAccessLevel: ManagedCloudPartnerAccessLevel;
  inviteLink: string;
  // True when a newer inbound link replaced an earlier pending invite.
  inviteReplaced?: boolean;
  isBusy: boolean;
  locale?: string | undefined;
  onAcceptInvite: () => void | Promise<void>;
  onAcceptInviteAsGuest: () => void | Promise<void>;
  onAccessLevelChange: (value: ManagedCloudPartnerAccessLevel) => void;
  onChooseSignIn: () => void;
  onIssueInvite: () => void | Promise<void>;
  onOpenGrant: (grantID: string) => void | Promise<void>;
  onRevokeGrant: (grantID: string) => void | Promise<void>;
  onRevokeInvite: (inviteID: string) => void | Promise<void>;
  overview: ManagedCloudPartnerAccessOverview | null;
  pendingInviteToken: string;
  // Owned grants this device can no longer push to (key context mismatch);
  // a grant listed without a source invite is flagged regardless.
  reshareRequiredGrantIDs?: readonly string[];
  showOwnerControls: boolean;
  statusMessage: string;
};

export function SettingsPartnerAccessSection({
  copy,
  errorMessage,
  hasManagedSession,
  inviteAccessLevel,
  inviteLink,
  inviteReplaced = false,
  isBusy,
  locale,
  onAcceptInvite,
  onAcceptInviteAsGuest,
  onAccessLevelChange,
  onChooseSignIn,
  onIssueInvite,
  onOpenGrant,
  onRevokeGrant,
  onRevokeInvite,
  overview,
  pendingInviteToken,
  reshareRequiredGrantIDs = [],
  showOwnerControls,
  statusMessage,
}: SettingsPartnerAccessSectionProps) {
  const styles = useThemedStyles(createStyles);
  const ownedInvites = overview?.owned.invites ?? [];
  // "Pending invites" should list only invites still awaiting a response: an
  // accepted invite already shows up as an active grant below, and a revoked
  // one is gone, so keeping either here makes the list lie about what is
  // actionable. An expired invite can no longer be accepted either; an
  // unparseable expiry stays listed so it can still be revoked. Expiry is
  // judged against the mount-time clock.
  const [nowMs] = useState(() => Date.now());
  const [shareUnavailable, setShareUnavailable] = useState(false);
  const pendingOwnedInvites = ownedInvites.filter(
    (invite) =>
      !invite.acceptedAt &&
      !invite.revokedAt &&
      !(Date.parse(invite.expiresAt) <= nowMs),
  );
  const ownedGrants = overview?.owned.grants ?? [];
  // "Active partner access" must list only live grants. A revoked grant stays in
  // owned.grants, but showing it here leaves the owner unsure whether a revoke
  // worked; filtering it out makes the success banner and the now-empty list
  // agree that access is gone.
  const activeOwnedGrants = ownedGrants.filter((grant) => !grant.revokedAt);
  // A grant the owner revoked no longer opens a shared view.
  const sharedWithMeGrants = (overview?.sharedWithMe ?? []).filter(
    (grant) => !grant.revokedAt,
  );
  const hasOwnerHistory = ownedInvites.length > 0 || ownedGrants.length > 0;
  const hasSharedAccess = sharedWithMeGrants.length > 0;

  return (
    <FeatureCard
      description={copy.subtitle}
      testID="settings-partner-section"
      title={copy.title}
    >
      <View style={styles.stack}>
        {statusMessage ? (
          <StatusBanner
            message={statusMessage}
            testID="settings-partner-status-banner"
            tone="success"
          />
        ) : null}

        {errorMessage ? (
          <StatusBanner
            message={errorMessage}
            testID="settings-partner-error-banner"
            tone="error"
          />
        ) : null}

        {pendingInviteToken ? (
          <View style={styles.card} testID="settings-partner-accept-card">
            <Text style={styles.sectionTitle}>{copy.acceptTitle}</Text>
            {inviteReplaced ? (
              <StatusBanner
                message={copy.inviteReplacedNotice}
                testID="settings-partner-invite-replaced-notice"
                tone="info"
              />
            ) : null}
            {hasManagedSession ? (
              <>
                <Text style={styles.helperText}>{copy.acceptReadyHint}</Text>
                <AppButton
                  disabled={isBusy}
                  label={copy.acceptActionLabel}
                  onPress={onAcceptInvite}
                  testID="settings-partner-accept-button"
                />
              </>
            ) : (
              // No managed session yet on this device: the invite is
              // single-use, so neither option here may fire automatically —
              // both require an explicit tap. "Accept as guest" redeems the
              // invite in one tap with no form; "Sign in to accept" leaves
              // the token untouched so whoever is accepting can instead sign
              // in with the account fields on this screen and then use the
              // ready-to-accept button above.
              // Web keeps secrets in memory only, so a reload after a guest
              // accept would lose the guest session while the single-use
              // invite is already spent: web offers no guest accept and
              // leaves the invite unredeemed for the app.
              <>
                {Platform.OS === "web" ? (
                  <Text
                    style={styles.helperText}
                    testID="settings-partner-accept-guest-web-hint"
                  >
                    {copy.acceptChoiceHintWeb}
                  </Text>
                ) : (
                  <>
                    <Text style={styles.helperText}>{copy.acceptChoiceHint}</Text>
                    <AppButton
                      disabled={isBusy}
                      label={copy.acceptAsGuestActionLabel}
                      onPress={onAcceptInviteAsGuest}
                      testID="settings-partner-accept-guest-button"
                    />
                  </>
                )}
                <AppButton
                  disabled={isBusy}
                  label={copy.acceptSignInActionLabel}
                  onPress={onChooseSignIn}
                  testID="settings-partner-signin-to-accept-button"
                  variant="secondary"
                />
              </>
            )}
          </View>
        ) : null}

        {showOwnerControls || hasOwnerHistory ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{copy.ownerTitle}</Text>
            <Text style={styles.helperText}>{copy.ownerHint}</Text>

            {showOwnerControls ? (
              <>
                <View style={styles.formGroup}>
                  <Text style={styles.fieldLabel}>{copy.accessLevelLabel}</Text>
                  <ChoiceGroup
                    groupLabel={copy.accessLevelLabel}
                    layout="grid2"
                    onSelect={(value) => {
                      onAccessLevelChange(value as ManagedCloudPartnerAccessLevel);
                    }}
                    options={[
                      {
                        value: "summary",
                        label: copy.accessLevelSummary,
                        secondaryLabel: copy.accessLevelSummaryHint,
                      },
                      {
                        value: "full",
                        label: copy.accessLevelFull,
                        secondaryLabel: copy.accessLevelFullHint,
                      },
                    ]}
                    selectedValue={inviteAccessLevel}
                    testIDPrefix="settings-partner-access-level"
                  />
                </View>

                <AppButton
                  disabled={isBusy}
                  label={copy.issueInviteLabel}
                  onPress={onIssueInvite}
                  testID="settings-partner-issue-button"
                />
              </>
            ) : (
              <PremiumLockCard
                description={copy.planLocked}
                eyebrowLabel={copy.premiumEyebrowLabel}
                testID="settings-partner-plan-lock"
                title={copy.premiumLockTitle}
              />
            )}

            {inviteLink ? (
              <View style={styles.linkCard} testID="settings-partner-invite-link-card">
                <Text style={styles.fieldLabel}>{copy.inviteLinkTitle}</Text>
                <Text
                  selectable={false}
                  style={styles.linkText}
                  testID="settings-partner-invite-link"
                >
                  {inviteLink}
                </Text>
                <Text style={styles.helperText}>{copy.inviteLinkHint}</Text>
                <AppButton
                  label={copy.shareInviteLinkLabel}
                  onPress={() => {
                    setShareUnavailable(false);
                    shareInviteLink(inviteLink, copy.shareInviteLinkLabel, () => {
                      setShareUnavailable(true);
                    });
                  }}
                  testID="settings-partner-share-invite-button"
                  variant="secondary"
                />
                {shareUnavailable ? (
                  <StatusBanner
                    message={copy.shareInviteLinkUnavailable}
                    testID="settings-partner-share-unavailable"
                    tone="error"
                  />
                ) : null}
              </View>
            ) : null}

            <PartnerInviteList
              copy={copy}
              invites={pendingOwnedInvites}
              onRevokeInvite={onRevokeInvite}
              styles={styles}
            />
            <PartnerGrantList
              copy={copy}
              grants={activeOwnedGrants}
              isReshareRequired={(grant) =>
                isManagedPartnerGrantReshareRequired(grant) ||
                reshareRequiredGrantIDs.includes(grant.id)
              }
              locale={locale}
              onOpenGrant={onOpenGrant}
              onRevokeGrant={onRevokeGrant}
              styles={styles}
            />
          </View>
        ) : null}

        {hasSharedAccess ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{copy.sharedWithMeTitle}</Text>
            <Text style={styles.helperText}>{copy.sharedWithMeHint}</Text>
            <PartnerSharedGrantList
              copy={copy}
              grants={sharedWithMeGrants}
              locale={locale}
              onOpenGrant={onOpenGrant}
              styles={styles}
            />
          </View>
        ) : null}
      </View>
    </FeatureCard>
  );
}

function PartnerInviteList({
  copy,
  invites,
  onRevokeInvite,
  styles,
}: {
  copy: PartnerCopy;
  invites: ManagedCloudPartnerInvite[];
  onRevokeInvite: (inviteID: string) => void | Promise<void>;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.subsection}>
            <Text style={styles.sectionTitle}>{copy.pendingInvitesTitle}</Text>
      {invites.length === 0 ? (
        <Text style={styles.helperText}>{copy.pendingInvitesEmpty}</Text>
      ) : (
        invites.map((invite) => (
          <View
            key={invite.id}
            style={styles.itemCard}
            testID={`settings-partner-invite-${invite.id}`}
          >
            <View
              accessibilityLabel={buildPartnerInviteAccessibilityLabel(invite, copy)}
              accessible
              style={styles.itemInfo}
              testID={`settings-partner-invite-info-${invite.id}`}
            >
              <Text style={styles.itemTitle}>{copy.pendingInviteLabel}</Text>
              <Text style={styles.helperText}>
                {invite.accessLevel === "full"
                  ? copy.accessLevelFull
                  : copy.accessLevelSummary}
              </Text>
            </View>
            <AppButton
              label={copy.revokeInviteLabel}
              onPress={() => {
                void onRevokeInvite(invite.id);
              }}
              testID={`settings-partner-revoke-invite-${invite.id}`}
              variant="secondary"
            />
          </View>
        ))
      )}
    </View>
  );
}

function PartnerGrantList({
  copy,
  grants,
  isReshareRequired,
  locale,
  onOpenGrant,
  onRevokeGrant,
  styles,
}: {
  copy: PartnerCopy;
  grants: ManagedCloudPartnerAccessGrant[];
  isReshareRequired: (grant: ManagedCloudPartnerAccessGrant) => boolean;
  locale?: string | undefined;
  onOpenGrant: (grantID: string) => void | Promise<void>;
  onRevokeGrant: (grantID: string) => void | Promise<void>;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.subsection}>
      <Text style={styles.sectionTitle}>{copy.activePartnersTitle}</Text>
      {grants.length === 0 ? (
        <Text style={styles.helperText}>{copy.activePartnersEmpty}</Text>
      ) : (
        grants.map((grant) => (
          <View
            key={grant.id}
            style={styles.itemCard}
            testID={`settings-partner-grant-${grant.id}`}
          >
            <View
              accessibilityLabel={buildPartnerGrantAccessibilityLabel(
                grant,
                copy,
                locale,
                isReshareRequired(grant),
              )}
              accessible
              style={styles.itemInfo}
              testID={`settings-partner-grant-info-${grant.id}`}
            >
              <Text style={styles.itemTitle}>{copy.activePartnerLabel}</Text>
              <Text style={styles.helperText}>
                {grant.accessLevel === "full"
                  ? copy.accessLevelFull
                  : copy.accessLevelSummary}
              </Text>
              <Text style={styles.helperText}>
                {grant.accessLevel === "full"
                  ? copy.accessLevelFullHint
                  : copy.accessLevelSummaryHint}
              </Text>
              <Text style={styles.helperText}>
                {copy.lastSeenLabel}:{" "}
                {formatBackupSyncLastSeen(grant.lastSeenAt, locale, copy.lastSeenNever)}
              </Text>
              {isReshareRequired(grant) ? (
                <Text
                  style={styles.helperText}
                  testID={`settings-partner-grant-reshare-${grant.id}`}
                >
                  {copy.grantReshareRequiredHint}
                </Text>
              ) : null}
            </View>
            <AppButton
              label={copy.openSharedViewLabel}
              onPress={() => {
                void onOpenGrant(grant.id);
              }}
              testID={`settings-partner-open-grant-${grant.id}`}
              variant="secondary"
            />
            <AppButton
              label={copy.revokeGrantLabel}
              onPress={() => {
                void onRevokeGrant(grant.id);
              }}
              testID={`settings-partner-revoke-grant-${grant.id}`}
              variant="secondary"
            />
          </View>
        ))
      )}
    </View>
  );
}

function PartnerSharedGrantList({
  copy,
  grants,
  locale,
  onOpenGrant,
  styles,
}: {
  copy: PartnerCopy;
  grants: ManagedCloudPartnerAccessGrant[];
  locale?: string | undefined;
  onOpenGrant: (grantID: string) => void | Promise<void>;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.subsection}>
      {grants.length === 0 ? (
        <Text style={styles.helperText}>{copy.sharedWithMeEmpty}</Text>
      ) : (
        grants.map((grant) => (
          <View
            key={grant.id}
            style={styles.itemCard}
            testID={`settings-partner-shared-grant-${grant.id}`}
          >
            <View
              accessibilityLabel={buildPartnerSharedGrantAccessibilityLabel(
                grant,
                copy,
                locale,
              )}
              accessible
              style={styles.itemInfo}
              testID={`settings-partner-shared-grant-info-${grant.id}`}
            >
              <Text style={styles.itemTitle}>
                {copy.sharedGrantLabel}
              </Text>
              <Text style={styles.helperText}>
                {grant.accessLevel === "full"
                  ? copy.accessLevelFullHint
                  : copy.accessLevelSummaryHint}
              </Text>
              <Text style={styles.helperText}>
                {copy.lastSeenLabel}:{" "}
                {formatBackupSyncLastSeen(grant.lastSeenAt, locale, copy.lastSeenNever)}
              </Text>
              {isManagedPartnerGrantReshareRequired(grant) ? (
                <Text
                  style={styles.helperText}
                  testID={`settings-partner-shared-grant-legacy-${grant.id}`}
                >
                  {copy.sharedGrantLegacyHint}
                </Text>
              ) : null}
            </View>
            <AppButton
              label={copy.openSharedViewLabel}
              onPress={() => {
                void onOpenGrant(grant.id);
              }}
              testID={`settings-partner-open-shared-grant-${grant.id}`}
              variant="secondary"
            />
          </View>
        ))
      )}
    </View>
  );
}

function buildPartnerInviteAccessibilityLabel(
  invite: ManagedCloudPartnerInvite,
  copy: PartnerCopy,
): string {
  const accessLevelLabel =
    invite.accessLevel === "full" ? copy.accessLevelFull : copy.accessLevelSummary;

  return [copy.pendingInviteLabel, accessLevelLabel]
    .filter((value) => value.trim().length > 0)
    .join(". ");
}

function buildPartnerGrantAccessibilityLabel(
  grant: ManagedCloudPartnerAccessGrant,
  copy: PartnerCopy,
  locale: string | undefined,
  reshareRequired: boolean,
): string {
  const accessLevelLabel =
    grant.accessLevel === "full" ? copy.accessLevelFull : copy.accessLevelSummary;
  const accessLevelHint =
    grant.accessLevel === "full" ? copy.accessLevelFullHint : copy.accessLevelSummaryHint;

  return [
    copy.activePartnerLabel,
    accessLevelLabel,
    accessLevelHint,
    `${copy.lastSeenLabel}: ${formatBackupSyncLastSeen(grant.lastSeenAt, locale, copy.lastSeenNever)}`,
    reshareRequired ? copy.grantReshareRequiredHint : "",
  ]
    .filter((value) => value.trim().length > 0)
    .join(". ");
}

function buildPartnerSharedGrantAccessibilityLabel(
  grant: ManagedCloudPartnerAccessGrant,
  copy: PartnerCopy,
  locale: string | undefined,
): string {
  const accessLevelHint =
    grant.accessLevel === "full" ? copy.accessLevelFullHint : copy.accessLevelSummaryHint;

  return [
    copy.sharedGrantLabel,
    accessLevelHint,
    `${copy.lastSeenLabel}: ${formatBackupSyncLastSeen(grant.lastSeenAt, locale, copy.lastSeenNever)}`,
  ]
    .filter((value) => value.trim().length > 0)
    .join(". ");
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    stack: {
      gap: spacing.md,
    },
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: 18,
      borderWidth: 1,
      gap: spacing.md,
      padding: spacing.md,
    },
    subsection: {
      gap: spacing.sm,
    },
    formGroup: {
      gap: spacing.sm,
    },
    fieldLabel: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
    helperText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
    },
    linkCard: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      gap: spacing.sm,
      padding: spacing.md,
    },
    linkText: {
      color: colors.text,
      fontSize: 14,
      lineHeight: 21,
    },
    itemCard: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      gap: spacing.sm,
      padding: spacing.md,
    },
    itemInfo: {
      gap: spacing.sm,
    },
    itemTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
  });
