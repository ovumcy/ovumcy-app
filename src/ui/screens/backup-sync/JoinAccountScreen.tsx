import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import type { JoinAccountCopy } from "../../../i18n/join-account-copy";
import {
  listDeviceLines,
  type JoinChoiceView,
} from "../../../services/join-account-view-service";
import type { JoinQuestion } from "../../../sync/sync-state-join-run";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import { FeatureCard } from "../../components/FeatureCard";
import { InlineBackButton } from "../../components/InlineBackButton";
import { recoveryPhraseInputProps } from "../../components/private-input-props";
import { ScreenScaffold } from "../../components/ScreenScaffold";
import { useSpokenMessages } from "../../components/speak";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

export type JoinAccountScreenProps = {
  cancelLabel: string;
  choice: JoinChoiceView;
  copy: JoinAccountCopy;
  isConfirming: boolean;
  isWorking: boolean;
  notice: string;
  onCancel: () => void;
  onChangeCode: (index: number, text: string) => void;
  onContinue: () => void;
  question: JoinQuestion;
};

/**
 * The question before this device joins an account. What is lost stands first, and the
 * way on stands under everything there is to read.
 */
export function JoinAccountScreen({
  cancelLabel,
  choice,
  copy,
  isConfirming,
  isWorking,
  notice,
  onCancel,
  onChangeCode,
  onContinue,
  question,
}: JoinAccountScreenProps) {
  const styles = useThemedStyles(createStyles);
  const { devices, diary, leavesOldPlace, problem, waitingLeavesOut } = question;
  const title = diary === "replaced" ? copy.titleReplaced : copy.title;
  useSpokenMessages(...choice.fields.map(({ message }) => message));

  if (isWorking) {
    return (
      <ScreenScaffold description={copy.working} title={title}>
        <View style={styles.working} testID="join-account-working">
          <ActivityIndicator
            accessibilityLabel={copy.working}
            accessibilityRole="progressbar"
            size="large"
          />
        </View>
      </ScreenScaffold>
    );
  }

  return (
    <ScreenScaffold
      description={copy.readFirst}
      title={title}
      topAccessory={
        <InlineBackButton label={cancelLabel} onPress={onCancel} testID="join-account-back" />
      }
    >
      {problem ? (
        <StatusBanner
          message={copy.problems[problem]}
          testID="join-account-problem"
          tone="error"
        />
      ) : null}

      <FeatureCard testID="join-account-consequences">
        <Text
          style={diary === "replaced" ? styles.loss : styles.body}
          testID="join-account-diary"
        >
          {copy.diary[diary]}
        </Text>
        <Text style={styles.loss} testID="join-account-leaves-out">
          {copy.leavesOut}
        </Text>
        {leavesOldPlace ? (
          <Text style={styles.body} testID="join-account-leaves-old-place">
            {copy.leavesOldPlace}
          </Text>
        ) : null}
      </FeatureCard>

      <FeatureCard title={copy.devicesTitle} testID="join-account-devices">
        {choice.devices.map((device) => (
          <View
            accessible
            key={device.deviceID}
            style={styles.device}
            testID={`join-account-device-${device.deviceID}`}
          >
            <Text style={styles.deviceTitle}>{device.title}</Text>
            <Text style={styles.body}>{device.name}</Text>
            <Text style={device.stays ? styles.kept : styles.refused}>{device.status}</Text>
          </View>
        ))}
        <Text style={styles.helper}>{copy.nameHint}</Text>
      </FeatureCard>

      <FeatureCard title={copy.codesTitle} testID="join-account-codes">
        {waitingLeavesOut ? (
          <Text style={styles.body} testID="join-account-waiting">
            {waitingLeavesOut.length === 0
              ? copy.waitingLeavesOutNobody
              : [
                  copy.waitingLeavesOut,
                  ...listDeviceLines(waitingLeavesOut, devices, copy),
                ].join("\n")}
          </Text>
        ) : null}
        <Text style={styles.body}>
          {copy.codesHint.replace("%s", () => copy.ownCode.openLabel)}
        </Text>
        {choice.fields.map((field, index) => (
          <View key={index} style={styles.field}>
            <Text style={styles.fieldLabel}>{copy.codeLabel}</Text>
            <AppTextInput
              accessibilityLabel={copy.codeLabel}
              {...recoveryPhraseInputProps}
              autoCapitalize="characters"
              editable={!isConfirming}
              onChangeText={(text) => onChangeCode(index, text)}
              style={styles.input}
              testID={`join-account-code-${index}`}
              value={field.text}
            />
            {field.message ? (
              <Text
                role={field.tone === "kept" ? "status" : "alert"}
                style={field.tone === "kept" ? styles.kept : styles.refused}
                testID={`join-account-code-message-${index}`}
              >
                {field.message}
              </Text>
            ) : null}
          </View>
        ))}
      </FeatureCard>

      {choice.hasRefusedCode ? (
        <Text style={styles.refused} testID="join-account-fix-codes">
          {copy.fixCodes}
        </Text>
      ) : null}
      {notice ? (
        <StatusBanner message={notice} testID="join-account-notice" tone="error" />
      ) : null}
      <AppButton
        disabled={!choice.canContinue || isConfirming}
        label={copy.continueLabel}
        onPress={onContinue}
        testID="join-account-continue"
        variant={diary === "replaced" ? "danger" : "primary"}
      />
      <AppButton
        disabled={isConfirming}
        label={cancelLabel}
        onPress={onCancel}
        testID="join-account-cancel"
        variant="secondary"
      />
    </ScreenScaffold>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    body: {
      color: colors.text,
      fontSize: 15,
      lineHeight: 22,
    },
    device: {
      gap: 2,
    },
    deviceTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
    field: {
      gap: spacing.xs,
    },
    fieldLabel: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
    helper: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    input: {
      backgroundColor: colors.surface,
      fontFamily: "monospace",
      fontSize: 16,
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    kept: {
      color: colors.statusSuccessText,
      fontSize: 14,
      lineHeight: 20,
    },
    loss: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
      lineHeight: 23,
    },
    refused: {
      color: colors.statusErrorText,
      fontSize: 14,
      lineHeight: 20,
    },
    working: {
      alignItems: "center",
      paddingVertical: 24,
    },
  });
