import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { RecoveryKeyStepUpCopy } from "../../../i18n/recovery-key-stepup-copy";
import {
  buildCredentialLines,
  type BeforeChangeView,
} from "../../../services/phrase-change-view-service";
import { buildRestartCredentialLines } from "../../../services/restart-view-service";
import type { CredentialQuestion } from "../../../sync/sync-state-phrase-run";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import { BinaryToggleCard } from "../../components/BinaryToggleCard";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { FeatureCard } from "../../components/FeatureCard";
import { InlineBackButton } from "../../components/InlineBackButton";
import { recoveryPhraseInputProps } from "../../components/private-input-props";
import { ScreenScaffold } from "../../components/ScreenScaffold";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import { BackupSyncRecoveryKeyStepUpSection } from "./BackupSyncRecoveryKeyStepUpSection";
import { SignedDeviceText } from "./SignedDevicesScreen";
import type { BackupSyncSignedDevicesConcern } from "./useBackupSyncSignedDevices";

type ChangePhraseScreenProps = {
  cancelLabel: string;
  concern: BackupSyncSignedDevicesConcern;
};

/** What a question has to say about the phrase before it is answered. */
export function PhraseNewsCard({ lines, title }: { lines: readonly string[]; title: string }) {
  const styles = useThemedStyles(createStyles);
  return lines.length > 0 ? (
    <FeatureCard testID="question-phrase-news" title={title}>
      {lines.map((line) => (
        <Text key={line} style={styles.body}>
          {line}
        </Text>
      ))}
    </FeatureCard>
  ) : null;
}

/** Devices let in by one that is gone: each stays or goes with the same change. */
export function BeforeChangeScreen({
  cancelLabel,
  concern,
  view: { answer, letIn, needsRemoval, problem },
}: ChangePhraseScreenProps & { view: BeforeChangeView }) {
  const styles = useThemedStyles(createStyles);
  const { copy, isConfirming, notice, phraseCopy, questionNews } = concern;
  const { before } = phraseCopy;

  return (
    <ScreenScaffold
      description={copy.question.readFirst}
      title={before.title}
      topAccessory={
        <InlineBackButton
          label={cancelLabel}
          onPress={() => {
            void concern.cancel();
          }}
          testID="phrase-before-back"
        />
      }
    >
      {problem ? (
        <StatusBanner message={problem} testID="phrase-before-problem" tone="error" />
      ) : null}
      <PhraseNewsCard lines={questionNews} title={phraseCopy.result.title} />
      {letIn.length > 0 ? (
        <FeatureCard testID="phrase-before-let-in" title={copy.question.letInTitle}>
          <Text style={styles.body}>{before.letInHint}</Text>
          {needsRemoval ? <Text style={styles.important}>{before.needsRemoval}</Text> : null}
          {letIn.map((entry) => (
            <View key={entry.deviceID} style={styles.device}>
              <SignedDeviceText concern={concern} device={entry} />
              <ChoiceGroup
                appearance="radio"
                groupLabel={`${entry.title}. ${entry.name}`}
                onSelect={(value) => concern.handleChangeStays(entry.deviceID, value === "stays")}
                options={[
                  { value: "stays", label: copy.question.stays },
                  { value: "goes", label: copy.question.goes },
                ]}
                selectedValue={
                  entry.stays === null ? undefined : entry.stays ? "stays" : "goes"
                }
                testIDPrefix={`phrase-choice-${entry.deviceID}`}
              />
            </View>
          ))}
        </FeatureCard>
      ) : null}
      {answer === null ? (
        <Text style={styles.warning} testID="phrase-before-open-answers">
          {copy.question.openAnswers}
        </Text>
      ) : null}
      {notice ? (
        <StatusBanner message={notice} testID="phrase-before-notice" tone="error" />
      ) : null}
      <AppButton
        disabled={answer === null || isConfirming}
        label={before.accept}
        onPress={() => {
          void concern.handleContinueChange();
        }}
        testID="phrase-before-continue"
      />
      <AppButton
        disabled={isConfirming}
        label={cancelLabel}
        onPress={() => {
          void concern.cancel();
        }}
        testID="phrase-before-cancel"
        variant="secondary"
      />
    </ScreenScaffold>
  );
}

/** Shown once, and in use only after the app has said so. */
export function NewPhraseScreen({
  cancelLabel,
  concern,
  recoveryPhrase,
}: ChangePhraseScreenProps & { recoveryPhrase: string }) {
  const styles = useThemedStyles(createStyles);
  const { isConfirming, phraseCopy, runKind } = concern;
  const { shown } = phraseCopy;
  // Tied to the phrase itself: another one needs a new yes.
  const [writtenDown, setWrittenDown] = useState<string | null>(null);
  const isWrittenDown = writtenDown === recoveryPhrase;

  return (
    <ScreenScaffold
      description={shown.write}
      title={shown.title}
      topAccessory={
        <InlineBackButton
          label={cancelLabel}
          onPress={() => {
            void concern.cancel();
          }}
          testID="new-phrase-back"
        />
      }
    >
      <FeatureCard testID="new-phrase-card">
        <Text style={styles.phrase} testID="new-phrase">
          {recoveryPhrase}
        </Text>
        <Text style={styles.important} testID="new-phrase-not-in-use">
          {runKind === "first_phrase" ? shown.firstNotInUseYet : shown.notInUseYet}
        </Text>
        <BinaryToggleCard
          compact
          label={shown.acknowledge}
          onValueChange={(value) => setWrittenDown(value ? recoveryPhrase : null)}
          testID="new-phrase-written-down"
          value={isWrittenDown}
        />
      </FeatureCard>
      <AppButton
        disabled={!isWrittenDown || isConfirming}
        label={concern.copy.question.continueLabel}
        onPress={concern.handleWrittenDown}
        testID="new-phrase-continue"
      />
      <AppButton
        disabled={isConfirming}
        label={cancelLabel}
        onPress={() => {
          void concern.cancel();
        }}
        testID="new-phrase-cancel"
        variant="secondary"
      />
    </ScreenScaffold>
  );
}

/** Who asks for the change. Only after this anything is sent. */
export function PhraseCredentialsScreen({
  cancelLabel,
  codeRequired,
  concern,
  question,
  restart,
  stepUpCopy,
}: ChangePhraseScreenProps & {
  codeRequired: boolean;
  question: CredentialQuestion;
  // Null for a change of the phrase.
  restart: { isStartOver: boolean; isUnasked: boolean } | null;
  stepUpCopy: RecoveryKeyStepUpCopy;
}) {
  const styles = useThemedStyles(createStyles);
  const { copy, isConfirming, names, notice, phraseCopy, restartCopy, typedNewPhrase } = concern;
  const { credentials } = phraseCopy;
  const { needsNewPhrase, problem } = question;
  const texts = { copy, names, phrase: phraseCopy, restart: restartCopy };
  const { explanation, important } =
    restart === null
      ? buildCredentialLines(question, texts)
      : buildRestartCredentialLines(question, restart, restartCopy);
  const problemMessage =
    problem === "phrase_wrong"
      ? restart === null
        ? credentials.phraseWrong
        : question.isFirstBackup === true
          ? restartCopy.firstBackup.phraseWrong
          : restartCopy.credentials.phraseWrong
      : problem === "permission_expired"
        ? credentials.permissionExpired
        : "";

  return (
    <ScreenScaffold
      description={explanation}
      title={restart === null ? phraseCopy.card.title : restartCopy.credentials.title}
      topAccessory={
        <InlineBackButton
          label={cancelLabel}
          onPress={() => {
            void concern.cancel();
          }}
          testID="phrase-credentials-back"
        />
      }
    >
      {problemMessage ? (
        <StatusBanner
          message={problemMessage}
          testID="phrase-credentials-problem"
          tone="error"
        />
      ) : null}
      {important.length > 0 ? (
        <FeatureCard testID="phrase-credentials-effects">
          {important.map((line) => (
            <Text key={line} style={styles.important}>
              {line}
            </Text>
          ))}
        </FeatureCard>
      ) : null}
      {needsNewPhrase ? (
        <FeatureCard testID="phrase-credentials-phrase">
          <Text style={styles.important}>{credentials.phraseLabel}</Text>
          <AppTextInput
            accessibilityLabel={credentials.phraseLabel}
            {...recoveryPhraseInputProps}
            multiline
            onChangeText={concern.handleChangeNewPhrase}
            style={styles.input}
            testID="phrase-credentials-phrase-input"
            value={typedNewPhrase}
          />
        </FeatureCard>
      ) : null}
      {notice ? (
        <StatusBanner message={notice} testID="phrase-credentials-notice" tone="error" />
      ) : null}
      <BackupSyncRecoveryKeyStepUpSection
        copy={{ ...stepUpCopy, explanation: "" }}
        isBusy={isConfirming}
        // A start-over is finished without its phrase too, and says what is left to do then.
        isSubmitBlocked={restart === null && needsNewPhrase && typedNewPhrase.trim() === ""}
        onCancel={() => {
          void concern.cancel();
        }}
        onSubmit={concern.handleSubmitCredentials}
        prompt={{
          codeRequired,
          errorCode: problem === "phrase_wrong" || problem === "permission_expired" ? null : problem,
        }}
        testIDPrefix="phrase-credentials"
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
    phrase: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "600",
      letterSpacing: 0.3,
      lineHeight: 30,
    },
    warning: {
      color: colors.statusErrorText,
      fontSize: 15,
      lineHeight: 22,
    },
  });
