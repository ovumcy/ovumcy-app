import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { CurrentPhraseCopy } from "../../../i18n/current-phrase-copy";
import { AppButton } from "../../components/AppButton";
import { AppTextInput } from "../../components/AppTextInput";
import { recoveryPhraseInputProps } from "../../components/private-input-props";
import { useSpokenMessages } from "../../components/speak";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

export type BackupSyncCurrentPhraseSectionProps = {
  copy: CurrentPhraseCopy;
  errorMessage: string;
  isBusy: boolean;
  isDisabled: boolean;
  label: string;
  onSubmit: (phrase: string) => void | Promise<void>;
  placeholder: string;
};

/**
 * The typed phrase lives only in this component's state. It goes when the
 * refusal above it does: on success, on any edit elsewhere on the screen, and
 * when the screen closes. A refused phrase stays, so a typo can be corrected.
 */
export function BackupSyncCurrentPhraseSection({
  copy,
  errorMessage,
  isBusy,
  isDisabled,
  label,
  onSubmit,
  placeholder,
}: BackupSyncCurrentPhraseSectionProps) {
  const styles = useThemedStyles(createStyles);
  const [phrase, setPhrase] = useState("");
  useSpokenMessages(errorMessage);

  return (
    <View style={styles.card} testID="sync-current-phrase">
      <Text style={styles.fieldLabel}>{label}</Text>
      <AppTextInput
        accessibilityLabel={label}
        {...recoveryPhraseInputProps}
        editable={!isDisabled}
        multiline
        onChangeText={setPhrase}
        placeholder={placeholder}
        style={styles.input}
        testID="sync-current-phrase-input"
        value={phrase}
      />
      {errorMessage ? (
        <Text
          role="alert"
          style={styles.errorText}
          testID="sync-current-phrase-error"
        >
          {errorMessage}
        </Text>
      ) : null}
      <Text accessibilityLiveRegion="polite" style={styles.helperText}>
        {isBusy ? copy.inProgressLabel : copy.hint}
      </Text>
      <AppButton
        disabled={isDisabled || phrase.trim().length === 0}
        label={copy.submitLabel}
        onPress={() => {
          void onSubmit(phrase);
        }}
        testID="sync-current-phrase-submit"
      />
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    card: {
      gap: spacing.sm,
    },
    errorText: {
      color: colors.statusErrorText,
      fontSize: 13,
      lineHeight: 18,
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
    input: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      color: colors.text,
      fontSize: 16,
      minHeight: 92,
      paddingHorizontal: 14,
      paddingVertical: 12,
      textAlignVertical: "top",
    },
  });
}
