import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import type { RecoveryKeyStepUpCopy } from "../../../i18n/recovery-key-stepup-copy";
import type {
  PhraseChoice,
  PhraseTime,
  RemovalChoiceView,
} from "../../../services/signed-devices-view-service";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import { BinaryToggleCard } from "../../components/BinaryToggleCard";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { FeatureCard } from "../../components/FeatureCard";
import { InlineBackButton } from "../../components/InlineBackButton";
import { recoveryPhraseInputProps } from "../../components/private-input-props";
import { ScreenScaffold } from "../../components/ScreenScaffold";
import { useSpokenMessages } from "../../components/speak";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import {
  BeforeChangeScreen,
  NewPhraseScreen,
  PhraseCredentialsScreen,
  PhraseNewsCard,
} from "./ChangePhraseScreen";
import { RestartQuestionScreen } from "./RestartScreen";
import { SignedDeviceText } from "./SignedDevicesScreen";
import type { BackupSyncSignedDevicesConcern } from "./useBackupSyncSignedDevices";

export type RemoveDeviceScreenProps = {
  cancelLabel: string;
  concern: BackupSyncSignedDevicesConcern;
  stepUpCopy: RecoveryKeyStepUpCopy;
};

/**
 * The questions of a removal, of a change of the phrase and of a backup that is brought
 * back, and the wait before, between and after them.
 */
export function RemoveDeviceScreen({ stepUpCopy, ...props }: RemoveDeviceScreenProps) {
  const { beforeChangeView, choiceView, copyTexts, restartView, stage } = props.concern;
  if (restartView) {
    return <RestartQuestionScreen {...props} view={restartView} />;
  }
  if (choiceView) {
    return <RemovalQuestionScreen {...props} view={choiceView} />;
  }
  if (beforeChangeView) {
    return <BeforeChangeScreen {...props} view={beforeChangeView} />;
  }
  if (stage?.kind === "phrase") {
    return <NewPhraseScreen {...props} recoveryPhrase={stage.recoveryPhrase} />;
  }
  if (stage?.kind === "credentials") {
    const { codeRequired, question, restart } = stage;
    return (
      <PhraseCredentialsScreen {...props} {...{ codeRequired, question, restart, stepUpCopy }} />
    );
  }
  return copyTexts ? (
    <CopyQuestionScreen {...props} texts={copyTexts} />
  ) : (
    <WaitScreen {...props} />
  );
}

type QuestionProps = Omit<RemoveDeviceScreenProps, "stepUpCopy">;

function WaitScreen({ cancelLabel, concern }: QuestionProps) {
  const styles = useThemedStyles(createStyles);
  const { copy, phraseCopy, restartCopy, runKind, stage } = concern;
  const isWorking = stage?.kind === "working";
  const { title, working } =
    runKind === "removal"
      ? { title: copy.openLabel, working: copy.question.working }
      : runKind === "restart"
        ? { title: restartCopy.result.title, working: restartCopy.working }
        : { title: phraseCopy.card.title, working: phraseCopy.working };
  const text = isWorking ? working : copy.list.reading;

  return (
    <ScreenScaffold description={text} title={title}>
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
          onPress={() => {
            void concern.cancel();
          }}
          testID="removal-reading-cancel"
          variant="secondary"
        />
      )}
    </ScreenScaffold>
  );
}

/** Nothing is chosen beforehand, and Continue opens only once everything is answered. */
function RemovalQuestionScreen({
  cancelLabel,
  concern,
  view: { alsoNewPhrase, answer, device, letIn, phrase, problem },
}: QuestionProps & { view: RemovalChoiceView }) {
  const styles = useThemedStyles(createStyles);
  const { choice, handleChangeChoice, isConfirming, phraseCopy, questionNews } = concern;
  const { question: copy } = concern.copy;
  const { removal } = phraseCopy;
  useSpokenMessages(
    phrase?.when === "now" || alsoNewPhrase ? removal.nowHint : "",
    phrase?.consequence ?? "",
  );

  return (
    <ScreenScaffold
      description={copy.readFirst}
      title={copy.title}
      topAccessory={
        <InlineBackButton
          label={cancelLabel}
          onPress={() => {
            void concern.cancel();
          }}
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
      <PhraseNewsCard lines={questionNews} title={phraseCopy.result.title} />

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
          {phrase.times.length > 0 ? (
            <>
              <Text style={styles.important}>{removal.whenQuestion}</Text>
              <ChoiceGroup<PhraseTime>
                appearance="radio"
                groupLabel={removal.whenQuestion}
                onSelect={(value) => handleChangeChoice({ when: value })}
                options={phrase.times.map((value) => ({ value, label: removal[value] }))}
                selectedValue={phrase.when ?? undefined}
                testIDPrefix="removal-phrase-when"
              />
              {phrase.when === "now" ? (
                <Text
                  role="status"
                  style={styles.body}
                  testID="removal-phrase-now-hint"
                >
                  {removal.nowHint}
                </Text>
              ) : null}
            </>
          ) : null}
          {phrase.consequence ? (
            <Text
              role="status"
              style={styles.warning}
              testID="removal-phrase-consequence"
            >
              {phrase.consequence}
            </Text>
          ) : null}
        </FeatureCard>
      ) : null}
      {alsoNewPhrase === null ? null : (
        <FeatureCard testID="removal-also-phrase" title={copy.phraseTitle}>
          <Text style={styles.body}>{removal.alsoHint}</Text>
          <BinaryToggleCard
            compact
            label={removal.alsoLabel}
            onValueChange={(value) => handleChangeChoice({ alsoNewPhrase: value })}
            testID="removal-also-phrase-toggle"
            value={alsoNewPhrase}
          />
          {alsoNewPhrase ? (
            <Text role="status" style={styles.body}>
              {removal.nowHint}
            </Text>
          ) : null}
        </FeatureCard>
      )}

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

function CopyQuestionScreen({
  cancelLabel,
  concern,
  texts,
}: QuestionProps & {
  texts: NonNullable<BackupSyncSignedDevicesConcern["copyTexts"]>;
}) {
  const styles = useThemedStyles(createStyles);
  const { copy } = concern.copy;

  return (
    <ScreenScaffold
      description={concern.copy.question.readFirst}
      title={copy.title}
      topAccessory={
        <InlineBackButton
          label={cancelLabel}
          onPress={() => {
            void concern.cancel();
          }}
          testID="removal-copy-back"
        />
      }
    >
      <FeatureCard testID="removal-copy">
        {texts.important.map((text) => (
          <Text key={text} style={styles.important}>
            {text}
          </Text>
        ))}
        {texts.details.map((text) => (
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
  concern: { cancel, isConfirming, notice },
  isReady,
  label,
  onContinue,
}: QuestionProps & {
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
        onPress={() => {
          void cancel();
        }}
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
