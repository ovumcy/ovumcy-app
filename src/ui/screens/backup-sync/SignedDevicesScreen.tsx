import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import type { RecoveryKeyStepUpCopy } from "../../../i18n/recovery-key-stepup-copy";
import { listDeviceLines, listDeviceNames } from "../../../services/join-account-view-service";
import {
  buildSignedDeviceView,
  type SignedDeviceView,
} from "../../../services/signed-devices-view-service";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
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
import { BackupSyncRecoveryKeyStepUpSection } from "./BackupSyncRecoveryKeyStepUpSection";
import { RestartResult, RestartSection } from "./RestartScreen";
import type { BackupSyncSignedDevicesConcern } from "./useBackupSyncSignedDevices";

export type SignedDevicesScreenProps = {
  concern: BackupSyncSignedDevicesConcern;
  onRestore: () => void;
  // Opens over the list, which is there again after it.
  onShowCode: () => void;
  restoreLabel: string;
  stepUpCopy: RecoveryKeyStepUpCopy;
  // Of the button on the sync screen by which an unfinished change can be given up.
  uploadLabel: string;
};

/**
 * The devices of the account, with who let each one in. What needs an answer stands
 * above the list: what became of the recovery phrase, the end of a removal, one that has
 * not arrived, and a phrase that a removed device had set.
 */
export function SignedDevicesScreen({
  concern,
  onRestore,
  onShowCode,
  restoreLabel,
  stepUpCopy,
  uploadLabel,
}: SignedDevicesScreenProps) {
  const styles = useThemedStyles(createStyles);
  const { copy, isBusy, message, names, phraseCopy, phraseSettled, statement, view } = concern;
  const list = view?.status === "shown" ? view.list : null;
  // The card about the phrase finishes what waits then: the two go out together.
  const isPhraseUndecided = statement?.isUndecided === true;
  const offer =
    concern.listOffer && view?.status !== "reading" ? (
      <RestartSection
        isDisabled={isBusy || concern.isConfirming}
        message=""
        offer={concern.listOffer}
        onRestart={() => {
          void concern.restart();
        }}
      />
    ) : null;
  // After a refusal it stands below the message. Else it takes the place of the card
  // whose button asked for it, far below the top of the screen.
  const isOfferInPlace = list?.isFull === true && message === "" && !isPhraseUndecided;

  return (
    <ScreenScaffold
      description={copy.list.intro}
      title={copy.openLabel}
      topAccessory={
        <InlineBackButton
          label={copy.list.closeLabel}
          onPress={concern.close}
          testID="signed-devices-back"
        />
      }
    >
      {message ? (
        <StatusBanner message={message} testID="signed-devices-message" tone="error" />
      ) : null}
      {concern.keySent ? (
        <StatusBanner
          autoDismissAfterMs={0}
          message={copy.phraseKey.sent}
          testID="signed-devices-key-sent"
          tone="success"
        />
      ) : null}
      <PhraseStatement concern={concern} uploadLabel={uploadLabel} />
      <RemovalResult
        concern={concern}
        onRestore={onRestore}
        restoreLabel={restoreLabel}
        stepUpCopy={stepUpCopy}
      />
      {concern.restarted ? (
        <RestartResult
          concern={concern}
          onRestore={onRestore}
          outcome={concern.restarted}
          restoreLabel={restoreLabel}
          stepUpCopy={stepUpCopy}
        />
      ) : null}
      {isOfferInPlace ? null : offer}
      {view?.status === "reading" ? (
        <View style={styles.reading} testID="signed-devices-reading">
          <ActivityIndicator accessibilityElementsHidden size="small" />
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {copy.list.reading}
          </Text>
        </View>
      ) : null}
      {view?.status === "failed" ? (
        <StatusBanner message={view.message} testID="signed-devices-error" tone="error" />
      ) : null}

      {list ? (
        <>
          {list.isCurrentList ? null : (
            <StatusBanner message={copy.list.earlierList} testID="signed-devices-earlier-list" />
          )}
          {list.waitingRemoval.length > 0 && !isPhraseUndecided ? (
            <FeatureCard testID="signed-devices-waiting" title={copy.waiting.title}>
              <Text style={styles.body}>
                {[
                  copy.waiting.body,
                  ...listDeviceLines(list.waitingRemoval, list.devices, names),
                ].join("\n")}
              </Text>
              <AppButton
                disabled={isBusy}
                label={copy.waiting.finishLabel}
                onPress={() => {
                  void concern.remove(list.waitingRemoval[0]!.deviceID, { isAgreed: true });
                }}
                testID="signed-devices-finish"
              />
            </FeatureCard>
          ) : null}
          {list.canSendPackage && concern.hasReturnedKey ? (
            <PhraseKey concern={concern} hasReturned />
          ) : null}
          {list.hasOpenPhrase ? <OpenPhrase concern={concern} /> : null}
          {phraseSettled && !list.hasOpenPhrase ? (
            <StatusBanner
              autoDismissAfterMs={0}
              message={copy.openPhrase.settled}
              testID="signed-devices-phrase-settled"
              tone="success"
            />
          ) : null}
          <FeatureCard testID="signed-devices-list">
            {list.devices.map((entry) => {
              const device = buildSignedDeviceView(
                entry,
                list.devices,
                { copy, names },
                list.wrongKeyFrom,
              );
              return (
                <View key={device.deviceID} style={styles.device}>
                  <SignedDeviceText concern={concern} device={device} />
                  {device.isThisDevice ? null : (
                    <AppButton
                      disabled={isBusy}
                      label={device.removeLabel}
                      onPress={() => {
                        void concern.remove(device.deviceID);
                      }}
                      testID={`signed-device-remove-${device.deviceID}`}
                      variant="secondary"
                    />
                  )}
                </View>
              );
            })}
            <Text style={styles.helper}>{names.nameHint}</Text>
            {list.devices.length === 1 ? (
              <Text style={styles.body} testID="signed-devices-only-this">
                {copy.list.onlyThisDevice}
              </Text>
            ) : (
              <Text style={styles.helper} testID="signed-devices-own-earlier">
                {copy.list.ownEarlierEntry}
              </Text>
            )}
          </FeatureCard>
          {isOfferInPlace && offer ? <View accessibilityLiveRegion="polite">{offer}</View> : null}
          {isPhraseUndecided || offer ? null : (
            <FeatureCard testID="signed-devices-add" title={copy.list.addTitle}>
              <Text style={styles.body}>{list.isFull ? copy.list.addFull : copy.list.addBody}</Text>
              <AppButton
                disabled={isBusy || concern.isConfirming}
                label={list.isFull ? copy.list.addFullLabel : names.ownCode.openLabel}
                onPress={list.isFull ? concern.changeFullList : onShowCode}
                testID={list.isFull ? "signed-devices-full" : "signed-devices-show-code"}
                variant="secondary"
              />
            </FeatureCard>
          )}
          {isPhraseUndecided || list.hasOpenPhrase ? null : (
            <FeatureCard testID="signed-devices-change-phrase-card" title={phraseCopy.card.title}>
              <Text style={styles.body}>{phraseCopy.card.body}</Text>
              <ChangePhraseButton concern={concern} testID="signed-devices-change-phrase" />
            </FeatureCard>
          )}
          {list.canSendPackage && !concern.hasReturnedKey ? (
            <PhraseKey concern={concern} hasReturned={false} />
          ) : null}
        </>
      ) : null}

      {view?.status === "reading" ? null : (
        <AppButton
          disabled={isBusy}
          label={copy.list.refreshLabel}
          onPress={() => {
            void concern.open();
          }}
          testID="signed-devices-refresh"
          variant="secondary"
        />
      )}
      <AppButton
        label={copy.list.closeLabel}
        onPress={concern.close}
        testID="signed-devices-close"
      />
    </ScreenScaffold>
  );
}

/** One stop for a screen reader: which device, whether it is this one, who let it in. */
export function SignedDeviceText({
  concern: { copy },
  device,
}: {
  concern: Pick<BackupSyncSignedDevicesConcern, "copy">;
  device: SignedDeviceView;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View accessible style={styles.deviceText} testID={`signed-device-${device.deviceID}`}>
      <Text style={styles.deviceTitle}>{device.title}</Text>
      {device.isThisDevice ? <Text style={styles.own}>{copy.list.thisDevice}</Text> : null}
      <Text style={styles.body}>{device.name}</Text>
      <Text style={styles.body}>{device.origin}</Text>
      {device.sentWrongKey ? <Text style={styles.warning}>{copy.list.wrongKey}</Text> : null}
    </View>
  );
}

function ChangePhraseButton({
  concern: { changePhrase, isBusy, isConfirming, phraseCopy },
  isMain = false,
  testID,
}: {
  concern: BackupSyncSignedDevicesConcern;
  isMain?: boolean;
  testID: string;
}) {
  return (
    <AppButton
      disabled={isBusy || isConfirming}
      label={phraseCopy.changeLabel}
      onPress={() => {
        void changePhrase();
      }}
      testID={testID}
      variant={isMain ? "primary" : "secondary"}
    />
  );
}

/**
 * Which phrase opens the backup, after a change of it here or on another device. It stays
 * until the person says that they have read it, and an undecided one until it is decided.
 */
function PhraseStatement({
  concern,
  uploadLabel,
}: Pick<SignedDevicesScreenProps, "concern" | "uploadLabel">) {
  const styles = useThemedStyles(createStyles);
  const { isBusy, isConfirming, names, phraseCopy, restartCopy, statement, view } = concern;
  if (statement === null) {
    return null;
  }
  const { result, credentials } = phraseCopy;
  const waiting = statement.isStartOver ? restartCopy.waiting : phraseCopy.waiting;
  if (!statement.isUndecided) {
    return (
      <FeatureCard testID="phrase-statement" title={result.title}>
        {statement.lines.map((line) => (
          <Text key={line} style={styles.body}>
            {line}
          </Text>
        ))}
        <AppButton
          disabled={isBusy}
          label={result.readLabel}
          onPress={() => {
            void concern.acknowledgePhraseNews();
          }}
          testID="phrase-statement-read"
        />
      </FeatureCard>
    );
  }
  const list = view?.status === "shown" ? view.list : null;
  const { howToEnd } = statement.isFirstBackup ? restartCopy.firstBackup : waiting;
  return (
    <FeatureCard testID="phrase-undecided" title={waiting.title}>
      {statement.lines.map((line) => (
        <Text key={line} style={styles.deviceTitle}>
          {line}
        </Text>
      ))}
      <Text style={styles.body}>{howToEnd.replace("%s", () => uploadLabel)}</Text>
      {list && list.waitingRemoval.length > 0 ? (
        <Text style={styles.body} testID="phrase-undecided-removes">
          {[
            credentials.removes,
            ...listDeviceLines(list.waitingRemoval, list.devices, names),
          ].join("\n")}
        </Text>
      ) : null}
      {view?.status === "reading" ? null : (
        <AppButton
          disabled={isBusy || isConfirming}
          label={waiting.finishLabel}
          onPress={() => {
            void concern.changePhrase();
          }}
          testID="phrase-undecided-finish"
        />
      )}
    </FeatureCard>
  );
}

/** The point stays until the phrase is changed or the person has answered for it. */
function OpenPhrase({ concern }: { concern: BackupSyncSignedDevicesConcern }) {
  const styles = useThemedStyles(createStyles);
  const { copy, handleChangePhraseForm, isBusy, phraseForm } = concern;
  const { setItMyself, typedPhrase, message } = phraseForm;
  useSpokenMessages(setItMyself === false ? copy.result.openPhrase : "");

  return (
    <FeatureCard testID="signed-devices-open-phrase" title={copy.openPhrase.title}>
      <Text style={styles.body}>{copy.openPhrase.body}</Text>
      <Text style={styles.deviceTitle}>{copy.openPhrase.question}</Text>
      <ChoiceGroup
        appearance="radio"
        groupLabel={copy.openPhrase.question}
        onSelect={(value) => handleChangePhraseForm({ setItMyself: value === "yes" })}
        options={[
          { value: "yes", label: copy.openPhrase.yes },
          { value: "no", label: copy.openPhrase.no },
        ]}
        selectedValue={setItMyself === null ? undefined : setItMyself ? "yes" : "no"}
        testIDPrefix="signed-devices-open-phrase"
      />
      {setItMyself === false ? (
        <Text
          role="status"
          style={styles.warning}
          testID="signed-devices-open-phrase-not-own"
        >
          {copy.result.openPhrase}
        </Text>
      ) : null}
      {setItMyself === true ? (
        <>
          <Text style={styles.deviceTitle}>{copy.question.phraseLabel}</Text>
          <AppTextInput
            accessibilityLabel={copy.question.phraseLabel}
            {...recoveryPhraseInputProps}
            editable={!isBusy}
            multiline
            onChangeText={(text) => handleChangePhraseForm({ typedPhrase: text })}
            style={styles.input}
            testID="signed-devices-open-phrase-input"
            value={typedPhrase}
          />
          {message ? (
            <StatusBanner
              message={message}
              testID="signed-devices-open-phrase-error"
              tone="error"
            />
          ) : null}
          <AppButton
            disabled={isBusy || typedPhrase.trim() === ""}
            label={copy.openPhrase.submitLabel}
            onPress={() => {
              void concern.handleSubmitOpenPhrase();
            }}
            testID="signed-devices-open-phrase-submit"
          />
        </>
      ) : null}
      {concern.statement?.isUndecided ? null : (
        <ChangePhraseButton
          concern={concern}
          isMain={setItMyself === false}
          testID="signed-devices-open-phrase-change"
        />
      )}
    </FeatureCard>
  );
}

/**
 * The key by which the phrase opens the backup can be sent from this device. Above the
 * list when the server shows an earlier one again, else below it.
 */
function PhraseKey({
  concern: { copy, isBusy, sendPhraseKey },
  hasReturned,
}: {
  concern: BackupSyncSignedDevicesConcern;
  hasReturned: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const { phraseKey } = copy;
  return (
    <FeatureCard
      testID={hasReturned ? "signed-devices-returned-key" : "signed-devices-phrase-key"}
      title={hasReturned ? phraseKey.returnedTitle : phraseKey.title}
    >
      <Text style={styles.body}>{hasReturned ? phraseKey.returnedBody : phraseKey.body}</Text>
      <AppButton
        disabled={isBusy}
        label={phraseKey.sendLabel}
        onPress={() => {
          void sendPhraseKey();
        }}
        testID="signed-devices-send-key"
        variant={hasReturned ? "primary" : "secondary"}
      />
    </FeatureCard>
  );
}

/**
 * What a finished removal or change of the phrase has done, and what is left to do. It
 * stays until OK. Which phrase is in use stands in the card above it.
 */
function RemovalResult({
  concern,
  onRestore,
  restoreLabel,
  stepUpCopy,
}: Omit<SignedDevicesScreenProps, "onShowCode" | "uploadLabel">) {
  const styles = useThemedStyles(createStyles);
  const { copy, isBusy, names, outcome, phraseCopy, statement, stepUpPrompt } = concern;
  if (outcome === null) {
    return null;
  }
  const { result } = copy;
  const { deviceID, isPhraseChange } = outcome;
  const hasNewPhrase = outcome.newPhrase === "in_force" || outcome.status === "phrase_changed";
  const sessions = {
    ended: result.sessionsEnded,
    needs_credentials: result.sessionsNeedCredentials,
    unknown: result.sessionsUnknown,
  }[outcome.sessions];

  return (
    <FeatureCard
      testID="removal-result"
      title={isPhraseChange ? phraseCopy.card.title : result.title}
    >
      {outcome.status === "already_gone" ? (
        <Text style={styles.body} testID="removal-result-already-gone">
          {result.alreadyGone}
        </Text>
      ) : null}
      {outcome.status === "kept" ? (
        <Text style={styles.body} testID="removal-result-kept">
          {isPhraseChange
            ? [
                phraseCopy.result.removalFinished,
                ...(statement === null ? [phraseCopy.result.earlierStays] : []),
              ].join(" ")
            : result.kept}
        </Text>
      ) : null}
      {outcome.removed.length > 0 ? (
        <Text style={styles.deviceTitle} testID="removal-result-removed">
          {[result.removed, ...listDeviceNames(outcome.removed, names)].join("\n")}
        </Text>
      ) : null}
      {outcome.usedOwnDiary ? (
        <Text style={styles.body} testID="removal-result-own-diary">
          {result.usedOwnDiary}
        </Text>
      ) : null}
      {deviceID === null && outcome.sessions !== "needs_credentials" ? null : (
        <Text style={styles.body} testID="removal-result-sessions">
          {sessions}
        </Text>
      )}
      {stepUpPrompt ? (
        <BackupSyncRecoveryKeyStepUpSection
          copy={{ ...stepUpCopy, explanation: result.stepUpExplanation }}
          isBusy={isBusy}
          onCancel={concern.handleCancelStepUp}
          onSubmit={concern.handleSubmitStepUp}
          prompt={stepUpPrompt}
          testIDPrefix="signed-devices-stepup"
        />
      ) : outcome.sessions === "ended" || deviceID === null ? null : (
        <AppButton
          disabled={isBusy}
          label={result.askAgainLabel}
          onPress={() => {
            void concern.remove(deviceID, { isAgreed: true });
          }}
          testID="removal-result-ask-again"
          variant="secondary"
        />
      )}
      {outcome.hasOpenPhrase ? (
        <>
          <Text style={styles.warning} testID="removal-result-open-phrase">
            {result.openPhrase}
          </Text>
          {statement?.isUndecided ? null : (
            <ChangePhraseButton
              concern={concern}
              isMain
              testID="removal-result-change-phrase"
            />
          )}
        </>
      ) : null}
      {outcome.hasOtherBackup ? (
        <>
          <Text style={styles.body} testID="removal-result-other-backup">
            {names.joined.otherBackup}
          </Text>
          <AppButton
            disabled={isBusy}
            label={restoreLabel}
            onPress={onRestore}
            testID="removal-result-restore"
            variant="secondary"
          />
        </>
      ) : null}
      <Text style={styles.body}>{result.openEverywhere}</Text>
      {hasNewPhrase ? null : <Text style={styles.body}>{result.phraseKnown}</Text>}
      {deviceID === null ? null : <Text style={styles.body}>{copy.question.partners}</Text>}
      <AppButton
        label={names.joined.doneLabel}
        onPress={concern.dismissOutcome}
        testID="removal-result-done"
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
    device: {
      gap: spacing.sm,
    },
    deviceText: {
      gap: 2,
    },
    deviceTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
      lineHeight: 22,
    },
    helper: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    input: {
      backgroundColor: colors.surface,
      fontSize: 16,
      minHeight: 88,
      paddingHorizontal: 14,
      paddingVertical: 12,
      textAlignVertical: "top",
    },
    own: {
      color: colors.statusSuccessText,
      fontSize: 14,
      lineHeight: 20,
    },
    reading: {
      alignItems: "center",
      flexDirection: "row",
      gap: 10,
    },
    warning: {
      color: colors.statusErrorText,
      fontSize: 15,
      lineHeight: 22,
    },
  });
