import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { getCloudPlanCopy } from "../../../i18n/cloud-plan-copy";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import { appStorage } from "../../../services/app-bootstrap-service";
import type { StorePlanManagement } from "../../../services/backup-sync-view-service";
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
  // After a completed sheet the button stays off until a plan check remounts
  // this component: the snapshot, not the sheet, says the plan changed.
  const [awaitingPlanCheck, setAwaitingPlanCheck] = useState(false);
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
    return null;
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
        setAwaitingPlanCheck(true);
        setFeedback({ tone: "info", message: copy.switchCompleted });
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

  return (
    <View style={styles.container} testID="settings-sync-cloud-plan-management">
      {mode === "switch_to_yearly" && yearlyPrice !== null ? (
        <>
          <AppButton
            disabled={disabled || busy || awaitingPlanCheck}
            label={copy.switchToYearlyLabel(yearlyPrice)}
            onPress={handleSwitch}
            testID="settings-sync-cloud-plan-switch-yearly"
          />
          <Text style={styles.note}>{copy.switchNote}</Text>
        </>
      ) : null}
      <AppButton
        disabled={disabled}
        label={copy.manageSubscriptionLabel}
        onPress={handleManage}
        testID="settings-sync-cloud-plan-manage"
        variant="secondary"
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
