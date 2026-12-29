import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import type { JoinAccountCopy } from "../../../i18n/join-account-copy";
import { AppButton } from "../../components/AppButton";
import { FeatureCard } from "../../components/FeatureCard";
import { InlineBackButton } from "../../components/InlineBackButton";
import { ScreenScaffold } from "../../components/ScreenScaffold";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import type { OwnDeviceCodeView } from "./useBackupSyncDeviceCode";

export type OwnDeviceCodeScreenProps = {
  copy: JoinAccountCopy["ownCode"];
  onClose: () => void;
  onShowAgain: () => void;
  view: OwnDeviceCodeView;
};

/**
 * The code of this device, to be read off this screen. It can be neither selected nor
 * copied: a code that travels in a message is what somebody else could send too.
 */
export function OwnDeviceCodeScreen({
  copy,
  onClose,
  onShowAgain,
  view,
}: OwnDeviceCodeScreenProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <ScreenScaffold
      description={copy.intro}
      title={copy.title}
      topAccessory={
        <InlineBackButton label={copy.closeLabel} onPress={onClose} testID="own-code-back" />
      }
    >
      <FeatureCard>
        {view.status === "reading" ? (
          <View style={styles.reading} testID="own-code-reading">
            <ActivityIndicator accessibilityElementsHidden size="small" />
            <Text accessibilityLiveRegion="polite" style={styles.body}>
              {copy.reading}
            </Text>
          </View>
        ) : null}
        {view.status === "failed" ? (
          <StatusBanner message={view.message} testID="own-code-error" tone="error" />
        ) : null}
        {view.status === "shown" ? (
          <>
            <Text
              accessibilityLabel={spellCode(view.code)}
              selectable={false}
              style={styles.code}
              testID="own-code-value"
            >
              {view.code}
            </Text>
            {view.isCurrentList ? null : (
              <Text style={styles.body} testID="own-code-earlier-list">
                {copy.earlierList}
              </Text>
            )}
            <Text style={styles.body}>{copy.ownHands}</Text>
            <Text style={styles.body}>{copy.noPassword}</Text>
            <Text style={styles.helper}>{copy.newEachTime}</Text>
          </>
        ) : null}
      </FeatureCard>
      {view.status === "reading" ? null : (
        <AppButton
          label={copy.againLabel}
          onPress={onShowAgain}
          testID="own-code-again"
          variant="secondary"
        />
      )}
      <AppButton label={copy.closeLabel} onPress={onClose} testID="own-code-close" />
    </ScreenScaffold>
  );
}

/** Sign by sign for a screen reader, with a pause after each group. */
function spellCode(code: string): string {
  return code
    .split("-")
    .map((group) => [...group].join(" "))
    .join(", ");
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    body: {
      color: colors.text,
      fontSize: 15,
      lineHeight: 22,
    },
    code: {
      color: colors.text,
      fontFamily: "monospace",
      fontSize: 24,
      fontWeight: "700",
      letterSpacing: 1,
      lineHeight: 36,
    },
    helper: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    reading: {
      alignItems: "center",
      flexDirection: "row",
      gap: 10,
    },
  });
