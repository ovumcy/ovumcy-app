import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import type { PhraseChoice } from "../../../services/signed-devices-view-service";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { FeatureCard } from "../../components/FeatureCard";
import { InlineBackButton } from "../../components/InlineBackButton";
import { recoveryPhraseInputProps } from "../../components/private-input-props";
import { ScreenScaffold } from "../../components/ScreenScaffold";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import { SignedDeviceText } from "./SignedDevicesScreen";
import type { BackupSyncSignedDevicesConcern } from "./useBackupSyncSignedDevices";

export type RemoveDeviceScreenProps = {
  cancelLabel: string;
  concern: BackupSyncSignedDevicesConcern;
};

/** The two questions of a removal, and the wait before, between and after them. */
export function RemoveDeviceScreen(props: RemoveDeviceScreenProps) {
  const { stage } = props.concern;
  switch (stage?.kind) {
    case "removal":
      return <RemovalQuestionScreen {...props} />;
    case "copy":
      return <CopyQuestionScreen {...props} />;
    default:
      return <WaitScreen {...props} />;
  }
}

function WaitScreen({ cancelLabel, concern }: RemoveDeviceScreenProps) {
  const styles = useThemedStyles(createStyles);
  const { copy, stage } = concern;
  const isWorking = stage?.kind === "working";
  const text = isWorking ? copy.question.working : copy.list.reading;

  return (
    <ScreenScaffold description={text} title={copy.openLabel}>
      <View style={styles.working} testID={isWorking ? "removal-working" : "removal-reading"}>
        <ActivityIndicator
          accessibilityLabel={text}
          accessibilityRole="progressbar"
          size="large"
        />
      </View>
      {isWorking ? null : (
        <AppButton
          label={cancelLabel}
          onPress={concern.cancelRemoval}
          testID="removal-reading-cancel"
          variant="secondary"
        />
      )}
    </ScreenScaffold>
  );
}

/** Nothing is chosen beforehand, and Continue opens only once everything is answered. */
function RemovalQuestionScreen({ cancelLabel, concern }: RemoveDeviceScreenProps) {
  const styles = useThemedStyles(createStyles);
  const { choice, choiceView, handleChangeChoice, isConfirming, stage } = concern;
  const { question: copy } = concern.copy;
  if (stage?.kind !== "removal" || !choiceView) {
    return null;
  }
  const { problem } = stage.question;
  const { answer, device, letIn, phrase } = choiceView;

  return (
    <ScreenScaffold
      description={copy.readFirst}
      title={copy.title}
      topAccessory={
        <InlineBackButton
          label={cancelLabel}
          onPress={concern.cancelRemoval}
          testID="removal-back"
        />
      }
    >
      {problem ? (
        <StatusBanner
          message={copy.problems[problem]}
          testID="removal-problem"
          tone="error"
        />
      ) : null}

      <FeatureCard testID="removal-device" title={copy.deviceTitle}>
        <SignedDeviceText concern={concern} device={device} />
        <Text style={styles.important}>{copy.effect}</Text>
        <Text style={styles.body}>{copy.signIn}</Text>
        <Text style={styles.body}>{copy.partners}</Text>
      </FeatureCard>

      {letIn.length > 0 ? (
        <FeatureCard testID="removal-let-in" title={copy.letInTitle}>
          <Text style={styles.body}>{copy.letInHint}</Text>
          {letIn.map((entry) => (
            <View key={entry.deviceID} style={styles.device}>
              <SignedDeviceText concern={concern} device={entry} />
              <ChoiceGroup
                appearance="radio"
                groupLabel={`${entry.title}. ${entry.name}`}
                onSelect={(value) =>
                  handleChangeChoice({
                    stays: { ...choice.stays, [entry.deviceID]: value === "stays" },
                  })
                }
                options={[
                  { value: "stays", label: copy.stays },
                  { value: "goes", label: copy.goes },
                ]}
                selectedValue={
                  entry.stays === null ? undefined : entry.stays ? "stays" : "goes"
                }
                testIDPrefix={`removal-choice-${entry.deviceID}`}
              />
            </View>
          ))}
        </FeatureCard>
      ) : null}

      {phrase ? (
        <FeatureCard testID="removal-phrase" title={copy.phraseTitle}>
          <Text style={styles.important}>{phrase.setBy}</Text>
          <Text style={styles.body}>{copy.phraseRisk}</Text>
          <Text style={styles.important}>{copy.phraseQuestion}</Text>
          <ChoiceGroup<PhraseChoice>
            appearance="radio"
            groupLabel={copy.phraseQuestion}
            onSelect={(value) => handleChangeChoice({ phrase: value })}
            options={[
              { value: "own_now", label: copy.phraseOwnNow },
              { value: "own_later", label: copy.phraseOwnLater },
              { value: "not_own", label: copy.phraseNotOwn },
            ]}
            selectedValue={phrase.choice ?? undefined}
            testIDPrefix="removal-phrase"
          />
          {phrase.needsPhrase ? (
            <>
              <Text style={styles.important}>{copy.phraseLabel}</Text>
              <AppTextInput
                accessibilityLabel={copy.phraseLabel}
                {...recoveryPhraseInputProps}
                editable={!isConfirming}
                multiline
                onChangeText={(text) => handleChangeChoice({ typedPhrase: text })}
                style={styles.input}
                testID="removal-phrase-input"
                value={choice.typedPhrase}
              />
            </>
          ) : null}
          {phrase.consequence ? (
            <Text
              accessibilityLiveRegion="polite"
              style={styles.warning}
              testID="removal-phrase-consequence"
            >
              {phrase.consequence}
            </Text>
          ) : null}
        </FeatureCard>
      ) : null}

      {answer === null ? (
        <Text style={styles.warning} testID="removal-open-answers">
          {copy.openAnswers}
        </Text>
      ) : null}
      <Answers
        cancelLabel={cancelLabel}
        concern={concern}
        isReady={answer !== null}
        label={copy.continueLabel}
        onContinue={concern.handleContinueRemoval}
      />
    </ScreenScaffold>
  );
}

function CopyQuestionScreen({ cancelLabel, concern }: RemoveDeviceScreenProps) {
  const styles = useThemedStyles(createStyles);
  const { copyTexts } = concern;
  const { copy } = concern.copy;
  if (!copyTexts) {
    return null;
  }

  return (
    <ScreenScaffold
      description={concern.copy.question.readFirst}
      title={copy.title}
      topAccessory={
        <InlineBackButton
          label={cancelLabel}
          onPress={concern.cancelRemoval}
          testID="removal-copy-back"
        />
      }
    >
      <FeatureCard testID="removal-copy">
        {copyTexts.important.map((text) => (
          <Text key={text} style={styles.important}>
            {text}
          </Text>
        ))}
        {copyTexts.details.map((text) => (
          <Text key={text} style={styles.body}>
            {text}
          </Text>
        ))}
      </FeatureCard>
      <Answers
        cancelLabel={cancelLabel}
        concern={concern}
        isReady
        label={copy.acceptLabel}
        onContinue={concern.handleContinueCopy}
      />
    </ScreenScaffold>
  );
}

function Answers({
  cancelLabel,
  concern: { cancelRemoval, isConfirming, notice },
  isReady,
  label,
  onContinue,
}: RemoveDeviceScreenProps & {
  isReady: boolean;
  label: string;
  onContinue: () => Promise<void>;
}) {
  return (
    <>
      {notice ? <StatusBanner message={notice} testID="removal-notice" tone="error" /> : null}
      <AppButton
        disabled={!isReady || isConfirming}
        label={label}
        onPress={() => {
          void onContinue();
        }}
        testID="removal-continue"
        variant="danger"
      />
      <AppButton
        disabled={isConfirming}
        label={cancelLabel}
        onPress={cancelRemoval}
        testID="removal-cancel"
        variant="secondary"
      />
    </>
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
      gap: spacing.sm,
    },
    important: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
      lineHeight: 22,
    },
    input: {
      backgroundColor: colors.surface,
      fontSize: 16,
      minHeight: 88,
      paddingHorizontal: 14,
      paddingVertical: 12,
      textAlignVertical: "top",
    },
    warning: {
      color: colors.statusErrorText,
      fontSize: 15,
      lineHeight: 22,
    },
    working: {
      alignItems: "center",
      paddingVertical: 24,
    },
  });
