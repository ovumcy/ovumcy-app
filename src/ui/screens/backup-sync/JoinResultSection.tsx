import { StyleSheet, Text } from "react-native";

import type { JoinAccountCopy } from "../../../i18n/join-account-copy";
import { listDeviceNames } from "../../../services/join-account-view-service";
import type { JoinedAccount } from "../../../sync/sync-state-join-run";
import { AppButton } from "../../components/AppButton";
import { FeatureCard } from "../../components/FeatureCard";
import type { AppThemeColors } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

export type JoinResultSectionProps = {
  account: JoinedAccount;
  copy: JoinAccountCopy;
  /** Empty when the import took every entry. */
  leftOutMessage: string;
  isDisabled: boolean;
  onDismiss: () => void;
  /** The list, where each of them can be removed. */
  onOpenList: () => void;
  onRestore: () => void;
  openListLabel: string;
  restoreLabel: string;
};

/** What a finished join leaves to know or to do. It stays until it is put away. */
export function JoinResultSection({
  account: { hasOtherBackup, stillListed },
  copy,
  leftOutMessage,
  isDisabled,
  onDismiss,
  onOpenList,
  onRestore,
  openListLabel,
  restoreLabel,
}: JoinResultSectionProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <FeatureCard testID="join-result" title={copy.joined.status}>
      {stillListed.length > 0 ? (
        <>
          <Text style={styles.important} testID="join-result-still-listed">
            {[copy.joined.stillListed, ...listDeviceNames(stillListed, copy)].join("\n")}
          </Text>
          <AppButton
            disabled={isDisabled}
            label={openListLabel}
            onPress={onOpenList}
            testID="join-result-open-list"
            variant="secondary"
          />
        </>
      ) : null}
      {leftOutMessage ? (
        <Text style={styles.body} testID="join-result-left-out">
          {leftOutMessage}
        </Text>
      ) : null}
      {hasOtherBackup ? (
        <>
          <Text style={styles.body} testID="join-result-other-backup">
            {copy.joined.otherBackup}
          </Text>
          <AppButton
            disabled={isDisabled}
            label={restoreLabel}
            onPress={onRestore}
            testID="join-result-restore"
            variant="secondary"
          />
        </>
      ) : null}
      <AppButton label={copy.joined.doneLabel} onPress={onDismiss} testID="join-result-done" />
    </FeatureCard>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    body: {
      color: colors.text,
      fontSize: 15,
      lineHeight: 22,
    },
    important: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
      lineHeight: 22,
    },
  });
