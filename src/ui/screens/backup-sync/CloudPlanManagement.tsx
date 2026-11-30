import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { type CloudPlanCopy, getCloudPlanCopy } from "../../../i18n/cloud-plan-copy";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import { appStorage } from "../../../services/app-bootstrap-service";
import type {
  PlayPaymentProblem,
  StorePlanManagement,
} from "../../../services/backup-sync-view-service";
import { switchCloudSubscriptionToYearly } from "../../../services/cloud-purchase-handoff-service";
import {
  cloudSubscriptionStore,
  loadCloudSubscriptionPlans,
} from "../../../services/cloud-subscription-service";
import { openStoreSubscriptionPage } from "../../../services/store-subscription-page-service";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { syncSecretStore as defaultSyncSecretStore } from "../../../sync/app-sync-service";
import { AppButton } from "../../components/AppButton";
import { StatusBanner } from "../../components/StatusBanner";
import { useAppPreferences } from "../../providers/AppPreferencesProvider";
import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

type CloudPlanManagementProps = {
  mode: Exclude<StorePlanManagement, null>;
  // Shown only in "fix_payment" mode.
  paymentProblem?: PlayPaymentProblem | null;
  disabled?: boolean;
  // A completed sheet grants nothing here: the caller hands the new purchase
  // over and re-reads the billing snapshot, which alone shows the yearly plan.
  onSwitchCompleted: () => unknown;
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore;
};

type Feedback = { tone: "info" | "error"; message: string } | null;

export function CloudPlanManagement({
  mode,
  paymentProblem = null,
  disabled = false,
  onSwitchCompleted,
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: CloudPlanManagementProps) {
  const { language } = useAppPreferences();
  const styles = useThemedStyles(createStyles);
  const copy = getCloudPlanCopy(language);
  // Without a store wired (switched off, iOS, web) there is no Google Play
  // page or sheet to lead to.
  const [storeAvailable] = useState(() => cloudSubscriptionStore() !== null);
  const [yearlyPrice, setYearlyPrice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!storeAvailable || mode !== "switch_to_yearly") {
      return;
    }
    let active = true;
    void loadCloudSubscriptionPlans().then((plans) => {
      const yearly = plans.find((plan) => plan.basePlanId === "yearly");
      if (active && yearly) {
        setYearlyPrice(yearly.displayPrice);
      }
    });
    return () => {
      active = false;
    };
  }, [mode, storeAvailable]);

  if (!storeAvailable) {
    // No Play page to lead to here, but the payment problem is still said.
    return mode === "fix_payment" ? (
      <View style={styles.container} testID="settings-sync-cloud-plan-management">
        <StatusBanner
          message={describePaymentProblem(copy, paymentProblem)}
          testID="settings-sync-cloud-plan-payment-problem"
          tone="error"
        />
      </View>
    ) : null;
  }

  async function handleSwitch() {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await switchCloudSubscriptionToYearly({
        storage,
        secretStore: syncSecretStore,
      });
      if (result === "completed") {
        setFeedback({ tone: "info", message: copy.switchCompleted });
        // The button stays off through the plan check that follows: the
        // snapshot, not the sheet, says whether the plan changed.
        await Promise.resolve(onSwitchCompleted()).catch(() => undefined);
      } else if (result === "not_switchable") {
        setFeedback({ tone: "info", message: copy.notSwitchable });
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

  async function handleManage() {
    if (!(await openStoreSubscriptionPage())) {
      setFeedback({ tone: "error", message: copy.manageUnavailable });
    }
  }

  const fixPayment = mode === "fix_payment";

  return (
    <View style={styles.container} testID="settings-sync-cloud-plan-management">
      {fixPayment ? (
        <StatusBanner
          message={describePaymentProblem(copy, paymentProblem)}
          testID="settings-sync-cloud-plan-payment-problem"
          tone="error"
        />
      ) : null}
      {mode === "switch_to_yearly" && yearlyPrice !== null ? (
        <>
          <AppButton
            disabled={disabled || busy}
            label={copy.switchToYearlyLabel(yearlyPrice)}
            onPress={handleSwitch}
            testID="settings-sync-cloud-plan-switch-yearly"
          />
          <Text style={styles.note}>{copy.switchNote}</Text>
        </>
      ) : null}
      <AppButton
        disabled={disabled}
        label={fixPayment ? copy.fixPaymentLabel : copy.manageSubscriptionLabel}
        onPress={handleManage}
        testID="settings-sync-cloud-plan-manage"
        variant={fixPayment ? "primary" : "secondary"}
      />
      {feedback ? (
        <StatusBanner
          message={feedback.message}
          testID="settings-sync-cloud-plan-management-feedback"
          tone={feedback.tone}
        />
      ) : null}
    </View>
  );
}

function describePaymentProblem(
  copy: CloudPlanCopy,
  problem: PlayPaymentProblem | null,
): string {
  if (problem?.kind === "hold") {
    return copy.paymentOnHold;
  }
  if (problem?.kind === "grace" && problem.daysRemaining !== null) {
    return copy.paymentProblemGrace(problem.daysRemaining);
  }
  return copy.paymentProblem;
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
  });
}
