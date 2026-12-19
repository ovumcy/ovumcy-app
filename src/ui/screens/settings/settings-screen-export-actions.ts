import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import type { ExportDeliveryClient } from "../../../services/export-delivery";
import type { ExportArtifactKind } from "../../../models/export";
import type {
  ExportBuildOptions,
  ExportServiceDependencies,
} from "../../../services/export-service";
import {
  prepareSettingsExportArtifact,
  refreshSettingsExportState,
} from "../../../services/settings-screen-service";
import type {
  LoadedSettingsState,
  SettingsViewData,
} from "../../../services/settings-view-service";
import { selectDeviceAuthGateCopy } from "../../../i18n/device-auth-gate-copy";
import type { InterfaceLanguage } from "../../../models/profile";
import { runDeviceAuthGate } from "../device-auth-gate";
import { resolveSettingsExportErrorMessage } from "./settings-screen-messages";

type ExportActionContext = {
  effectiveNow: Date;
  exportDeliveryClient: ExportDeliveryClient;
  // Set synchronously, so a second tap before `isExporting` re-renders the
  // button disabled cannot start a second export of the same data.
  exportInFlight: { current: boolean };
  exportServiceDependencies?: ExportServiceDependencies | undefined;
  language: InterfaceLanguage;
  resetExportMessages: () => void;
  setExportErrorMessage: (value: string) => void;
  setExportStatusMessage: (value: string) => void;
  setIsExporting: (value: boolean) => void;
  setState: (value: LoadedSettingsState) => void;
  storage: LocalAppStorage;
  viewData: SettingsViewData;
};

export async function runRefreshExportRangeAction(
  context: ExportActionContext,
  readyState: LoadedSettingsState,
  nextValues: LoadedSettingsState["exportState"]["values"],
) {
  const {
    effectiveNow,
    resetExportMessages,
    setExportErrorMessage,
    setState,
    storage,
    viewData,
  } = context;

  resetExportMessages();
  const result = await refreshSettingsExportState(
    storage,
    readyState,
    nextValues,
    effectiveNow,
  );
  setState(result.state);
  if (!result.ok) {
    setExportErrorMessage(
      resolveSettingsExportErrorMessage(result.errorCode, viewData),
    );
  }
}

export async function runExportAction(
  context: ExportActionContext,
  readyState: LoadedSettingsState,
  format: ExportArtifactKind,
  options: ExportBuildOptions = {},
) {
  const {
    effectiveNow,
    exportDeliveryClient,
    exportInFlight,
    exportServiceDependencies,
    language,
    resetExportMessages,
    setExportErrorMessage,
    setExportStatusMessage,
    setIsExporting,
    setState,
    storage,
    viewData,
  } = context;

  if (exportInFlight.current) {
    return;
  }
  exportInFlight.current = true;
  resetExportMessages();
  setIsExporting(true);

  try {
    // Export stays available without an account or sync, and on a device with
    // no screen lock (nothing to challenge); where device security exists the
    // challenge stands in front of it. A refusal builds no file.
    const gateCopy = selectDeviceAuthGateCopy(language);
    const gate = await runDeviceAuthGate(gateCopy.exportPrompt, gateCopy, {
      allowWebBypass: true,
      proceedWithoutDeviceSecurity: true,
    });
    if (!gate.ok) {
      if (gate.message) {
        setExportErrorMessage(gate.message);
      }
      return;
    }

    const result = await prepareSettingsExportArtifact(
      storage,
      readyState,
      format,
      effectiveNow,
      exportServiceDependencies,
      options,
    );
    setState(result.state);
    if (!result.ok) {
      setExportErrorMessage(
        resolveSettingsExportErrorMessage(result.errorCode, viewData),
      );
      return;
    }

    const deliveryResult = await exportDeliveryClient.deliver(result.artifact);
    if (!deliveryResult.ok) {
      setExportErrorMessage(
        resolveSettingsExportErrorMessage(deliveryResult.errorCode, viewData),
      );
      return;
    }

    setExportStatusMessage(
      format === "json"
        ? viewData.export.status.jsonReady
        : format === "pdf"
          ? viewData.export.status.pdfReady
          : format === "cycles"
            ? viewData.export.status.cyclesReady
            : viewData.export.status.csvReady,
    );
  } catch {
    setExportErrorMessage(viewData.export.errors.exportFailed);
  } finally {
    exportInFlight.current = false;
    setIsExporting(false);
  }
}
