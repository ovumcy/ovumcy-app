import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import * as settingsScreenService from "../../../services/settings-screen-service";
import { loadSettingsScreenState } from "../../../services/settings-state-service";
import {
  buildSettingsViewData,
  type LoadedSettingsState,
} from "../../../services/settings-view-service";
import { createSettingsStorageMock } from "../../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../../test/create-sync-secret-store-mock";
import {
  runExportAction,
  runRefreshExportRangeAction,
} from "./settings-screen-export-actions";

jest.mock("../../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
}));
const mockChallenge = jest.mocked(requestSensitiveActionChallenge);

const now = new Date(2026, 2, 17);
const viewData = buildSettingsViewData(now, "en");

async function loadReadyState(): Promise<LoadedSettingsState> {
  const storage = createSettingsStorageMock();
  const syncSecretStore = createSyncSecretStoreMock();
  return loadSettingsScreenState(storage, syncSecretStore, now);
}

function createContext(deliverResult: { ok: true } | { ok: false; errorCode: string } = { ok: true }) {
  mockChallenge.mockReset();
  mockChallenge.mockResolvedValue({ ok: true });
  return {
    effectiveNow: now,
    exportDeliveryClient: {
      deliver: jest.fn().mockResolvedValue(deliverResult),
    },
    exportInFlight: { current: false },
    exportServiceDependencies: undefined,
    language: "en" as const,
    resetExportMessages: jest.fn(),
    setExportErrorMessage: jest.fn(),
    setExportStatusMessage: jest.fn(),
    setIsExporting: jest.fn(),
    setState: jest.fn(),
    storage: createSettingsStorageMock(),
    viewData,
  } satisfies Parameters<typeof runExportAction>[0];
}

describe("runRefreshExportRangeAction", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["invalid_from_date", () => viewData.export.errors.invalidFromDate],
    ["invalid_to_date", () => viewData.export.errors.invalidToDate],
    ["invalid_range", () => viewData.export.errors.invalidRange],
  ] as const)(
    "maps a %s refresh failure to the export error banner but still commits the returned state",
    async (errorCode, expected) => {
      const readyState = await loadReadyState();
      const context = createContext();
      const failedState = { ...readyState };
      jest
        .spyOn(settingsScreenService, "refreshSettingsExportState")
        .mockResolvedValue({ ok: false, errorCode, state: failedState });

      await runRefreshExportRangeAction(context, readyState, readyState.exportState.values);

      expect(context.resetExportMessages).toHaveBeenCalledTimes(1);
      // The range picker still commits the returned (unsuccessful) state so
      // the UI reflects whatever partial range the user typed.
      expect(context.setState).toHaveBeenCalledWith(failedState);
      expect(context.setExportErrorMessage).toHaveBeenCalledWith(expected());
    },
  );

  it("commits the refreshed state without an error message on success", async () => {
    const readyState = await loadReadyState();
    const context = createContext();
    const refreshedState = { ...readyState };
    jest
      .spyOn(settingsScreenService, "refreshSettingsExportState")
      .mockResolvedValue({ ok: true, state: refreshedState });

    await runRefreshExportRangeAction(context, readyState, readyState.exportState.values);

    expect(context.setState).toHaveBeenCalledWith(refreshedState);
    expect(context.setExportErrorMessage).not.toHaveBeenCalled();
  });
});

describe("runExportAction: preparation failures", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["pdf_locked", () => viewData.export.errors.pdfLocked],
    ["generic", () => viewData.export.errors.exportFailed],
  ] as const)(
    "maps a %s preparation failure and never calls the delivery client",
    async (errorCode, expected) => {
      const readyState = await loadReadyState();
      const context = createContext();
      jest
        .spyOn(settingsScreenService, "prepareSettingsExportArtifact")
        .mockResolvedValue({ ok: false, errorCode, state: readyState });

      await runExportAction(context, readyState, "pdf");

      expect(context.setExportErrorMessage).toHaveBeenCalledWith(expected());
      expect(context.exportDeliveryClient.deliver).not.toHaveBeenCalled();
      expect(context.setIsExporting).toHaveBeenLastCalledWith(false);
    },
  );
});

describe("runExportAction: delivery failures", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["delivery_unavailable", () => viewData.export.errors.deliveryUnavailable],
    ["delivery_failed", () => viewData.export.errors.deliveryFailed],
  ] as const)(
    "maps a %s delivery failure after a successful preparation",
    async (errorCode, expected) => {
      const readyState = await loadReadyState();
      const context = createContext({ ok: false, errorCode });
      const preparedArtifact = {
        filename: "ovumcy-export-2026-03-17.json",
        mimeType: "application/json",
        content: "{}",
      };
      jest.spyOn(settingsScreenService, "prepareSettingsExportArtifact").mockResolvedValue({
        ok: true,
        state: readyState,
        artifact: preparedArtifact,
      });

      await runExportAction(context, readyState, "json");

      expect(context.exportDeliveryClient.deliver).toHaveBeenCalledWith(preparedArtifact);
      expect(context.setExportErrorMessage).toHaveBeenCalledWith(expected());
      expect(context.setExportStatusMessage).not.toHaveBeenCalled();
      expect(context.setIsExporting).toHaveBeenLastCalledWith(false);
    },
  );
});

describe("runExportAction: cycle summaries", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["cycles", undefined, () => viewData.export.status.cyclesReady],
    ["json", { includeCycleSummaries: true }, () => viewData.export.status.jsonReady],
  ] as const)(
    "passes the %s export's opt-in through and reports its status",
    async (format, options, expected) => {
      const readyState = await loadReadyState();
      const context = createContext();
      const prepare = jest
        .spyOn(settingsScreenService, "prepareSettingsExportArtifact")
        .mockResolvedValue({
          ok: true,
          state: readyState,
          artifact: { filename: "ovumcy-export-cycles-2026-03-17.csv", mimeType: "text/csv", content: "" },
        });

      await runExportAction(context, readyState, format, options);

      expect(prepare).toHaveBeenCalledWith(
        context.storage,
        readyState,
        format,
        now,
        undefined,
        options ?? {},
      );
      expect(context.setExportStatusMessage).toHaveBeenCalledWith(expected());
    },
  );
});

describe("runExportAction: re-entrancy and thrown failures", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it("ignores a second export started while the first is still in flight", async () => {
    const readyState = await loadReadyState();
    const context = createContext();
    let release: () => void = () => undefined;
    const prepare = jest
      .spyOn(settingsScreenService, "prepareSettingsExportArtifact")
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            release = () =>
              resolve({
                ok: true,
                state: readyState,
                artifact: { filename: "ovumcy-export-2026-03-17.csv", mimeType: "text/csv", content: "" },
              });
          }),
      );

    const first = runExportAction(context, readyState, "csv");
    while (prepare.mock.calls.length === 0) {
      await Promise.resolve();
    }
    await runExportAction(context, readyState, "csv");
    release();
    await first;

    expect(prepare).toHaveBeenCalledTimes(1);
    expect(context.exportDeliveryClient.deliver).toHaveBeenCalledTimes(1);
    expect(context.exportInFlight.current).toBe(false);
  });

  it.each([
    ["preparation", "prepare"],
    ["delivery", "deliver"],
  ] as const)(
    "clears the exporting state and reports a failure when %s throws",
    async (_label, stage) => {
      const readyState = await loadReadyState();
      const context = createContext();
      const prepare = jest.spyOn(settingsScreenService, "prepareSettingsExportArtifact");
      if (stage === "prepare") {
        prepare.mockRejectedValue(new Error("boom"));
      } else {
        prepare.mockResolvedValue({
          ok: true,
          state: readyState,
          artifact: { filename: "ovumcy-export-2026-03-17.csv", mimeType: "text/csv", content: "" },
        });
        context.exportDeliveryClient.deliver.mockRejectedValue(new Error("boom"));
      }

      await expect(runExportAction(context, readyState, "csv")).resolves.toBeUndefined();

      expect(context.setExportErrorMessage).toHaveBeenCalledWith(
        viewData.export.errors.exportFailed,
      );
      expect(context.setIsExporting).toHaveBeenLastCalledWith(false);
      expect(context.exportInFlight.current).toBe(false);
      expect(context.setExportStatusMessage).not.toHaveBeenCalled();
    },
  );
});

describe("runExportAction: device-auth gate", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  const artifact = {
    filename: "ovumcy-export-2026-03-17.csv",
    mimeType: "text/csv",
    content: "",
  };

  it.each(["csv", "json", "pdf", "cycles"] as const)(
    "asks for the device challenge before preparing a %s export",
    async (format) => {
      const readyState = await loadReadyState();
      const context = createContext();
      const prepare = jest
        .spyOn(settingsScreenService, "prepareSettingsExportArtifact")
        .mockResolvedValue({ ok: true, state: readyState, artifact });

      await runExportAction(context, readyState, format);

      expect(mockChallenge).toHaveBeenCalledTimes(1);
      expect(mockChallenge).toHaveBeenCalledWith(expect.any(String), {
        allowWebBypass: true,
        proceedWithoutDeviceSecurity: true,
      });
      expect(mockChallenge.mock.invocationCallOrder[0]).toBeLessThan(
        prepare.mock.invocationCallOrder[0] ?? 0,
      );
      expect(context.exportDeliveryClient.deliver).toHaveBeenCalledWith(artifact);
    },
  );

  it.each([
    ["cancelled", ""],
    ["failed", "Unable to confirm device security right now. Please try again."],
    [
      "unavailable",
      "Set up a device passcode or biometrics on this device to continue.",
    ],
  ] as const)("a %s challenge builds and delivers nothing", async (reason, message) => {
    const readyState = await loadReadyState();
    const context = createContext();
    mockChallenge.mockResolvedValue({ ok: false, reason });
    const prepare = jest.spyOn(settingsScreenService, "prepareSettingsExportArtifact");

    for (const format of ["csv", "json", "pdf", "cycles"] as const) {
      await runExportAction(context, readyState, format);
    }

    expect(prepare).not.toHaveBeenCalled();
    expect(context.exportDeliveryClient.deliver).not.toHaveBeenCalled();
    expect(context.setExportStatusMessage).not.toHaveBeenCalled();
    if (message) {
      expect(context.setExportErrorMessage).toHaveBeenCalledWith(message);
    } else {
      expect(context.setExportErrorMessage).not.toHaveBeenCalled();
    }
    expect(context.exportInFlight.current).toBe(false);
    expect(context.setIsExporting).toHaveBeenLastCalledWith(false);
  });
});
