import { StyleSheet, Text } from "react-native";

import type { RecoveryKeyStepUpCopy } from "../../../i18n/recovery-key-stepup-copy";
import {
  buildRestartOutcomeLines,
  type RestartOfferView,
  type RestartOutcome,
  type RestartQuestionView,
} from "../../../services/restart-view-service";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import { FeatureCard } from "../../components/FeatureCard";
import { InlineBackButton } from "../../components/InlineBackButton";
import { ScreenScaffold } from "../../components/ScreenScaffold";
import { StatusBanner } from "../../components/StatusBanner";
import type { AppThemeColors } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import { BackupSyncRecoveryKeyStepUpSection } from "./BackupSyncRecoveryKeyStepUpSection";
import type { BackupSyncSignedDevicesConcern } from "./useBackupSyncSignedDevices";

export type RestartSectionProps = {
  isDisabled: boolean;
  // Why the last try ended, beside the offer to try again.
  message: string;
  offer: RestartOfferView;
  onRestart: () => void;
};

/** The one way back to a backup, whatever the server has done to it. */
export function RestartSection({ isDisabled, message, offer, onRestart }: RestartSectionProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <FeatureCard testID="restart-offer" title={offer.title}>
      {offer.lines.map((line) => (
        <Text key={line} style={styles.body}>
          {line}
        </Text>
      ))}
      {message ? (
        <StatusBanner message={message} testID="restart-offer-message" tone="error" />
      ) : null}
      <AppButton
        disabled={isDisabled}
        label={offer.label}
        onPress={onRestart}
        testID="restart-offer-start"
        variant="secondary"
      />
    </FeatureCard>
  );
}

/** What is replaced and lost, before anything is sent. A start-over needs a typed word. */
export function RestartQuestionScreen({
  cancelLabel,
  concern,
  view: { again, lines, word, erases, title, acceptLabel },
}: {
  cancelLabel: string;
  concern: BackupSyncSignedDevicesConcern;
  view: RestartQuestionView;
}) {
  const styles = useThemedStyles(createStyles);
  const { isConfirming, notice, typedWord } = concern;
  const { question: copy } = concern.restartCopy;
  const wordLabel = word === null ? "" : copy.wordLabel.replace("%s", () => word);
  const cancel = () => {
    void concern.cancel();
  };

  return (
    <ScreenScaffold
      description={copy.readFirst}
      title={title}
      topAccessory={
        <InlineBackButton label={cancelLabel} onPress={cancel} testID="restart-back" />
      }
    >
      {again ? (
        <StatusBanner
          autoDismissAfterMs={0}
          message={again}
          testID="restart-again"
          tone="error"
        />
      ) : null}
      <FeatureCard testID="restart-effects">
        {lines.map(({ text, isImportant }) => (
          <Text key={text} style={isImportant ? styles.important : styles.body}>
            {text}
          </Text>
        ))}
      </FeatureCard>
      {word === null ? null : (
        <FeatureCard testID="restart-word-card">
          <Text style={styles.important}>{wordLabel}</Text>
          <AppTextInput
            accessibilityLabel={wordLabel}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect={false}
            onChangeText={concern.handleChangeWord}
            spellCheck={false}
            style={styles.input}
            testID="restart-word"
            value={typedWord}
          />
        </FeatureCard>
      )}
      {notice ? <StatusBanner message={notice} testID="restart-notice" tone="error" /> : null}
      <AppButton
        disabled={isConfirming}
        label={acceptLabel}
        onPress={() => {
          void concern.handleContinueRestart();
        }}
        testID="restart-accept"
        variant={erases ? "danger" : "primary"}
      />
      <AppButton
        disabled={isConfirming}
        label={cancelLabel}
        onPress={cancel}
        testID="restart-cancel"
        variant="secondary"
      />
    </ScreenScaffold>
  );
}

/** What was done and what is left to do. It stays until OK. */
export function RestartResult({
  concern,
  onRestore,
  outcome,
  restoreLabel,
  stepUpCopy,
}: {
  concern: BackupSyncSignedDevicesConcern;
  onRestore: () => void;
  outcome: RestartOutcome;
  restoreLabel: string;
  stepUpCopy: RecoveryKeyStepUpCopy;
}) {
  const styles = useThemedStyles(createStyles);
  const { isBusy, isConfirming, names, phraseCopy, restartCopy, stepUpPrompt, view } = concern;
  const { result } = restartCopy;
  const sessions = {
    ended: result.sessionsEnded,
    needs_credentials: result.sessionsNeedCredentials,
    unknown: result.sessionsUnknown,
  }[outcome.sessions];

  return (
    <FeatureCard testID="restart-result" title={result.title}>
      {buildRestartOutcomeLines(outcome, restartCopy).map((line) => (
        <Text key={line} style={styles.important}>
          {line}
        </Text>
      ))}
      {outcome.needsPhraseChange ? (
        <AppButton
          disabled={isBusy || isConfirming || view?.status === "reading"}
          label={phraseCopy.changeLabel}
          onPress={() => {
            void concern.changePhrase();
          }}
          testID="restart-result-change-phrase"
        />
      ) : null}
      {outcome.hasOtherBackup ? (
        <>
          <Text style={styles.body} testID="restart-result-other-backup">
            {names.joined.otherBackup}
          </Text>
          <AppButton
            disabled={isBusy}
            label={restoreLabel}
            onPress={onRestore}
            testID="restart-result-restore"
            variant="secondary"
          />
        </>
      ) : null}
      <Text style={styles.body} testID="restart-result-sessions">
        {sessions}
      </Text>
      {stepUpPrompt ? (
        <BackupSyncRecoveryKeyStepUpSection
          copy={{ ...stepUpCopy, explanation: result.stepUpExplanation }}
          isBusy={isBusy}
          onCancel={concern.handleCancelStepUp}
          onSubmit={concern.handleSubmitStepUp}
          prompt={stepUpPrompt}
          testIDPrefix="restart-stepup"
        />
      ) : null}
      <AppButton
        label={names.joined.doneLabel}
        onPress={concern.dismissOutcome}
        testID="restart-result-done"
      />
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
    input: {
      backgroundColor: colors.surface,
      fontSize: 16,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
  });
