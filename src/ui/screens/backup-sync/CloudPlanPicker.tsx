import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type {
  CloudSubscriptionBasePlanId,
  StoreSubscriptionPlan,
} from "../../../billing/store-contract";
import { getCloudPlanCopy } from "../../../i18n/cloud-plan-copy";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import { appStorage } from "../../../services/app-bootstrap-service";
import {
  purchaseCloudSubscription,
  type CloudPurchaseHandoffStatus,
} from "../../../services/cloud-purchase-handoff-service";
import { loadCloudSubscriptionPlans } from "../../../services/cloud-subscription-service";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { syncSecretStore as defaultSyncSecretStore } from "../../../sync/app-sync-service";
import { AppButton } from "../../components/AppButton";
import { StatusBanner } from "../../components/StatusBanner";
import { useAppPreferences } from "../../providers/AppPreferencesProvider";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

type CloudPlanPickerProps = {
  disabled?: boolean;
  // A completed sheet grants nothing here: the caller hands the purchase over
  // and re-reads the billing snapshot, the only premium authority. It answers
  // the handoff's status.
  onPurchaseCompleted: () => unknown;
  // The handoff status of the plan check that mounted this picker; the plan
  // step remounts it on every "Check plan again", which reloads the plans and
  // re-enables the buttons.
  initialHandoffStatus?: unknown;
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore;
};

type Feedback = { tone: "info" | "error"; message: string } | null;

function boundFeedback(status: unknown, message: string): Feedback {
  const bound: CloudPurchaseHandoffStatus = "bound_to_other_account";
  return status === bound ? { tone: "error", message } : null;
}

export function CloudPlanPicker({
  disabled = false,
  onPurchaseCompleted,
  initialHandoffStatus,
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: CloudPlanPickerProps) {
  const { language } = useAppPreferences();
  const styles = useThemedStyles(createStyles);
  const copy = getCloudPlanCopy(language);
  const [plans, setPlans] = useState<readonly StoreSubscriptionPlan[]>([]);
  const [busy, setBusy] = useState(false);
  // After a completed sheet the buttons stay off until a plan check remounts
  // the picker: a second sheet would only meet "already owned".
  const [awaitingPlanCheck, setAwaitingPlanCheck] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(() =>
    boundFeedback(initialHandoffStatus, copy.boundToOtherAccount),
  );
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    void loadCloudSubscriptionPlans().then((loaded) => {
      if (active) {
        setPlans(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (plans.length === 0) {
    return null;
  }

  async function handlePurchase(basePlanId: CloudSubscriptionBasePlanId) {
    // State lags a re-render; a second tap in the same frame must not open a
    // second sheet.
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await purchaseCloudSubscription(basePlanId, {
        storage,
        secretStore: syncSecretStore,
      });
      if (result === "completed") {
        setAwaitingPlanCheck(true);
        setFeedback({ tone: "info", message: copy.purchaseCompleted });
        // The purchase stands whether or not this handoff and re-read succeed;
        // the plan step's own retry and the launch task cover a failed one.
        const status = await Promise.resolve(onPurchaseCompleted()).catch(
          () => undefined,
        );
        const bound = boundFeedback(status, copy.boundToOtherAccount);
        if (bound) {
          setFeedback(bound);
        }
      } else if (result === "already_owned") {
        setFeedback({ tone: "info", message: copy.alreadyOwned });
      } else if (result === "account_unconfirmed") {
        setFeedback({ tone: "error", message: copy.accountUnconfirmed });
      } else if (result === "unavailable") {
        setFeedback({ tone: "error", message: copy.purchaseUnavailable });
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  // A trial note under both buttons would promise a trial on a plan the store
  // offered without one.
  const everyPlanHasTrial = plans.every((plan) => plan.freeTrial);

  return (
    <View style={styles.container} testID="settings-sync-cloud-plan-picker">
      <Text accessibilityRole="header" style={styles.title}>
        {copy.title}
      </Text>
      {plans.map((plan) => (
        <AppButton
          disabled={disabled || busy || awaitingPlanCheck}
          key={plan.basePlanId}
          label={
            plan.basePlanId === "monthly"
              ? copy.monthlyLabel(plan.displayPrice)
              : copy.yearlyLabel(plan.displayPrice)
          }
          onPress={() => handlePurchase(plan.basePlanId)}
          testID={`settings-sync-cloud-plan-${plan.basePlanId}`}
          variant={plan.basePlanId === "yearly" ? "primary" : "secondary"}
        />
      ))}
      {everyPlanHasTrial ? (
        <Text style={styles.note} testID="settings-sync-cloud-plan-trial">{copy.freeTrialNote}</Text>
      ) : null}
      {feedback ? (
        <StatusBanner
          message={feedback.message}
          testID="settings-sync-cloud-plan-feedback"
          tone={feedback.tone}
        />
      ) : null}
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: {
      gap: spacing.sm,
    },
    note: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    title: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
  });
}
