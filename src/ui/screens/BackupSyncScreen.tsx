import { ActivityIndicator, StyleSheet, View } from "react-native";

import { appStorage } from "../../services/app-bootstrap-service";
import {
  createPlatformExportDeliveryClient,
  type ExportDeliveryClient,
} from "../../services/export-delivery";
import type { SyncSecretStore } from "../../security/sync-secret-store";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import { syncSecretStore as defaultSyncSecretStore } from "../../sync/app-sync-service";
import { PROTOCOL_V2_ENABLED } from "../../sync/protocol-v2-switch";
import { ScreenScaffold } from "../components/ScreenScaffold";
import { JoinAccountScreen } from "./backup-sync/JoinAccountScreen";
import { OwnDeviceCodeScreen } from "./backup-sync/OwnDeviceCodeScreen";
import { RemoveDeviceScreen } from "./backup-sync/RemoveDeviceScreen";
import { SignedDevicesScreen } from "./backup-sync/SignedDevicesScreen";
import { useBackupSyncScreenController } from "./backup-sync/useBackupSyncScreenController";
import { BackupSyncFlowScreen } from "./BackupSyncFlowScreen";

type BackupSyncScreenProps = {
  exportDeliveryClient?: ExportDeliveryClient;
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore;
  now?: Date;
};

export function BackupSyncScreen({
  exportDeliveryClient = createPlatformExportDeliveryClient(),
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
  now,
}: BackupSyncScreenProps) {
  const {
    accentColor,
    deviceRemoval,
    flowProps,
    joinQuestion,
    loadingDescription,
    loadingTitle,
    ownDeviceCode,
    signedDevices,
  } = useBackupSyncScreenController({
    exportDeliveryClient,
    now,
    storage,
    syncSecretStore,
  });

  if (!flowProps) {
    return (
      <ScreenScaffold description={loadingDescription} title={loadingTitle}>
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator
            accessibilityLabel={loadingTitle}
            accessibilityRole="progressbar"
            color={accentColor}
            size="large"
          />
        </View>
      </ScreenScaffold>
    );
  }

  const flow = <BackupSyncFlowScreen {...flowProps} />;
  if (!PROTOCOL_V2_ENABLED) {
    return flow;
  }
  const inPlace = joinQuestion ? (
    <JoinAccountScreen {...joinQuestion} />
  ) : ownDeviceCode ? (
    <OwnDeviceCodeScreen {...ownDeviceCode} />
  ) : deviceRemoval ? (
    <RemoveDeviceScreen {...deviceRemoval} />
  ) : signedDevices ? (
    <SignedDevicesScreen {...signedDevices} />
  ) : null;
  // The flow stays mounted: the typed phrase lives in it, and is still there after a no.
  return (
    <>
      <View style={inPlace ? styles.hidden : styles.shown}>{flow}</View>
      {inPlace}
    </>
  );
}

const styles = StyleSheet.create({
  hidden: {
    display: "none",
  },
  shown: {
    flex: 1,
  },
});
