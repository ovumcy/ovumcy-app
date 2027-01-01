import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LockAwareModal } from "../navigation/app-lock-context";

import type { AppThemeColors } from "../theme/tokens";
import { radii, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";
import { AppButton } from "../components/AppButton";
import {
  type ConfirmationOutcome,
  type ConfirmationRequest,
  registerConfirmationListener,
} from "./confirmation-bridge";

type ConfirmDialogProviderProps = {
  children: ReactNode;
};

export function ConfirmDialogProvider({ children }: ConfirmDialogProviderProps) {
  const styles = useThemedStyles(createStyles);
  const [request, setRequest] = useState<ConfirmationRequest | null>(null);
  const pendingRequestRef = useRef<ConfirmationRequest | null>(null);

  useEffect(
    () =>
      registerConfirmationListener((next) => {
        pendingRequestRef.current = next;
        setRequest(next);
      }),
    [],
  );

  const resolveWith = (outcome: ConfirmationOutcome) => {
    const current = pendingRequestRef.current;
    if (!current) {
      return;
    }
    pendingRequestRef.current = null;
    current.resolve(outcome);
    setRequest(null);
  };

  return (
    <>
      {children}
      <LockAwareModal
        animationType="fade"
        onRequestClose={() => resolveWith("dismiss")}
        transparent
        visible={request !== null}
      >
        {/* Neither layer is a screen-reader node: a focusable wrapper would
            merge the message and buttons into one element. Screen-reader users
            dismiss with Back (onRequestClose) or the dialog's own buttons. */}
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={() => resolveWith("dismiss")}
          style={styles.backdrop}
          testID="confirm-dialog-backdrop"
        >
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            onPress={() => undefined}
            style={styles.dialog}
          >
            {/* A long message at a large font size scrolls, so the buttons
                stay on screen. */}
            <ScrollView
              bounces={false}
              style={styles.messageScroll}
              testID="confirm-dialog-message-scroll"
            >
              <Text style={styles.message} testID="confirm-dialog-message">
                {request?.message ?? ""}
              </Text>
            </ScrollView>
            <View
              style={[
                styles.actions,
                request?.neutralLabel ? styles.actionsStacked : null,
              ]}
            >
              {request?.neutralLabel ? (
                <AppButton
                  label={request.neutralLabel}
                  onPress={() => resolveWith("dismiss")}
                  testID="confirm-dialog-neutral"
                  variant="secondary"
                />
              ) : null}
              {request?.cancelLabel === null ? null : (
                <AppButton
                  label={request?.cancelLabel ?? ""}
                  onPress={() => resolveWith("reject")}
                  testID="confirm-dialog-cancel"
                  variant="secondary"
                />
              )}
              <AppButton
                label={request?.acceptLabel ?? ""}
                onPress={() => resolveWith("accept")}
                testID="confirm-dialog-accept"
              />
            </View>
          </Pressable>
        </Pressable>
      </LockAwareModal>
    </>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    backdrop: {
      alignItems: "center",
      backgroundColor: colors.scrim,
      flex: 1,
      justifyContent: "center",
      padding: spacing.lg,
    },
    dialog: {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      elevation: 8,
      flexShrink: 1,
      gap: spacing.lg,
      maxWidth: 420,
      padding: spacing.lg,
      shadowColor: colors.shadowStrong,
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 1,
      shadowRadius: 28,
      width: "100%",
    },
    messageScroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    message: {
      color: colors.text,
      fontSize: 15,
      lineHeight: 22,
    },
    actions: {
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "flex-end",
    },
    actionsStacked: {
      alignItems: "stretch",
      flexDirection: "column-reverse",
      justifyContent: "flex-start",
    },
  });
