import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AccessibilityInfo, Keyboard, Platform, View } from "react-native";

import { getDeviceCopy } from "../../i18n/device-copy";
import { getPartnerCopy } from "../../i18n/partner-copy";
import { getSettingsCopy } from "../../i18n/settings-copy";
import { selectManagedRecoveryRotationCopy } from "../../i18n/managed-recovery-rotation-copy";
import {
  createSyncSecretsRecord,
  unwrapMasterKeyWithRecoveryPhrase,
} from "../../security/sync-crypto";
import { clearPendingManagedRecoveryRotation } from "../../sync/managed-recovery-rotation-service";
import { clearManagedPartnerInviteToken } from "../../security/managed-partner-invite-token-buffer";
import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import * as backupSyncScreenService from "../../services/backup-sync-screen-service";
import { DATA_SHARING_CONSENT_REVISION } from "../../services/data-sharing-consent-service";
import { formatBackupSyncLastSeen } from "../../services/backup-sync-view-service";
import {
  createEmptySettingsManagedPremiumAccess,
  createLoadedSettingsState,
} from "../../services/settings-view-service";
import { createSettingsStorageMock } from "../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import {
  answerFirstSteps,
  createOpaqueServer,
  DRAWN_ACCOUNT_ID,
  putFirstStepsInFrontOfFetch,
  TICKET,
} from "../../test/opaque-server";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "../../sync/sync-contract";
import { openConfirmation, openLeaveConfirmation } from "../confirm/open-confirmation";
import { useBackupSyncPendingReset } from "./backup-sync/useBackupSyncPendingReset";
import { BackupSyncScreen } from "./BackupSyncScreen";

const mockUseEffect = React.useEffect;
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
const mockDispatch = jest.fn();
const mockPush = jest.fn();
const mockRouter = {
  back: mockBack,
  dismissTo: mockDismissTo,
  push: mockPush,
  replace: mockReplace,
};
let mockSearchParams: { invite_token?: string | string[]; "#"?: string } = {};
const MOCK_INVITE_FRAGMENT = `k=${"11".repeat(32)}`;
let preventRemoveCallback:
  | ((options: { data: { action: { type: string } } }) => void)
  | null = null;

jest.mock("../../security/platform-scrypt", () => ({
  scryptBytes: jest.requireActual("../../test/opaque-server").stretchForTest,
}));
jest.mock("expo-router", () => {
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      mockUseEffect(effect, [effect]);
    },
    useLocalSearchParams: () => mockSearchParams,
    useRouter: () => mockRouter,
  };
});

jest.mock("expo-router/react-navigation", () => {
  return {
    useNavigation: () => ({
      dispatch: mockDispatch,
    }),
    usePreventRemove: (
      preventRemove: boolean,
      callback: (options: { data: { action: { type: string } } }) => void,
    ) => {
      preventRemoveCallback = preventRemove ? callback : null;
    },
  };
});

jest.mock("../confirm/open-confirmation", () => {
  return {
    openConfirmation: jest.fn(),
    openLeaveConfirmation: jest.fn(),
  };
});

jest.mock("../../security/sensitive-action-auth", () => {
  return {
    requestSensitiveActionChallenge: jest.fn(),
  };
});

// The hook reads the live session on its own; the fetch fixtures here answer in
// call order, so it is stubbed and tested beside its source.
jest.mock("./backup-sync/useBackupSyncPendingReset", () => ({
  useBackupSyncPendingReset: jest.fn(() => null),
}));

const mockUsePendingReset = jest.mocked(useBackupSyncPendingReset);
const mockOpenConfirmation = jest.mocked(openConfirmation);
const mockOpenLeaveConfirmation = jest.mocked(openLeaveConfirmation);
const mockRequestSensitiveActionChallenge = jest.mocked(
  requestSensitiveActionChallenge,
);
const originalFetch = global.fetch;
const originalPlatformOS = Platform.OS;

function createJSONResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function agreeToDataSharingConsent() {
  await fireEvent.press(await screen.findByTestId("data-sharing-consent-agree"));
}

describe("BackupSyncScreen", () => {
  // The first render in a file loads React Native's lazily required components
  // inside the timed test body; paying that once here keeps every test within
  // the suite-wide timeout on a cold runner.
  beforeAll(async () => {
    const view = await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 17)}
        storage={createSettingsStorageMock()}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );
    await screen.findByTestId("settings-sync-section", undefined, { timeout: 60_000 });
    await view.unmount();
    jest.clearAllMocks();
  }, 90_000);

  beforeEach(() => {
    clearManagedPartnerInviteToken();
    if (!global.requestAnimationFrame) {
      global.requestAnimationFrame = ((callback: FrameRequestCallback) => {
        callback(0);
        return 0;
      }) as typeof requestAnimationFrame;
    }

    preventRemoveCallback = null;
    mockDispatch.mockReset();
    mockBack.mockReset();
    mockDismissTo.mockReset();
    mockOpenConfirmation.mockReset();
    mockOpenLeaveConfirmation.mockReset();
    mockRequestSensitiveActionChallenge.mockReset();
    mockRequestSensitiveActionChallenge.mockResolvedValue({ ok: true });
    mockReplace.mockReset();
    mockSearchParams = {};
    global.fetch = originalFetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: originalPlatformOS,
    });
  });

  it("names the sync-mode choice group so a radio says what it switches", async () => {
    const storage = createSettingsStorageMock();
    const syncSecretStore = createSyncSecretStoreMock();

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 17)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    const modeGroup = screen.getByTestId("settings-sync-mode-group");
    expect(modeGroup.props.accessibilityRole).toBe("radiogroup");
    expect(modeGroup.props.accessibilityLabel).toBe("Sync mode");

    // The device-label field is a bare input: without a name it announces as
    // "text field" with only the placeholder to go on.
    expect(
      screen.getByTestId("settings-sync-device-label-input").props
        .accessibilityLabel,
    ).toBeTruthy();
  });

  it("warns about a held password reset and links to the account security screen", async () => {
    mockUsePendingReset.mockReturnValue({
      pendingReset: { effectiveAt: null },
      pendingDeletion: null,
    });
    try {
      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 17)}
          storage={createSettingsStorageMock()}
          syncSecretStore={createSyncSecretStoreMock()}
        />,
      );
      expect(
        await screen.findByTestId("backup-sync-pending-reset-banner"),
      ).toBeTruthy();
      await fireEvent.press(screen.getByTestId("backup-sync-pending-reset-link"));
      expect(mockPush).toHaveBeenCalledWith("/sync-account-security");
    } finally {
      mockUsePendingReset.mockReturnValue(null);
    }
  });

  it("warns about a waiting account deletion in its own words", async () => {
    mockUsePendingReset.mockReturnValue({
      pendingReset: null,
      pendingDeletion: { effectiveAt: null },
    });
    try {
      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 17)}
          storage={createSettingsStorageMock()}
          syncSecretStore={createSyncSecretStoreMock()}
        />,
      );
      expect(
        await screen.findByText(/asked on the website to delete the account/),
      ).toBeTruthy();
      expect(screen.getByText("Review the deletion")).toBeTruthy();
    } finally {
      mockUsePendingReset.mockReturnValue(null);
    }
  });

  it("prepares local encrypted sync and reveals the recovery phrase once", async () => {
    const storage = createSettingsStorageMock();
    const syncSecretStore = createSyncSecretStoreMock();

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 17)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    await fireEvent.changeText(
      screen.getByTestId("settings-sync-device-label-input"),
      "Pixel 7",
    );
    await fireEvent.press(screen.getByTestId("settings-sync-prepare-button"));

    await waitFor(() =>
      expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: "managed",
          normalizedEndpoint: "https://sync.ovumcy.cloud",
          deviceLabel: "Pixel 7",
          setupStatus: "local_ready",
        }),
        { restoreInProgress: false, pendingBlobWrites: [] },
      ),
    );
    expect(screen.getByTestId("settings-sync-recovery-export-button")).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId("settings-sync-recovery-phrase").props.children)
        .toEqual(expect.any(String)),
    );
    await expect(syncSecretStore.readSyncSecrets()).resolves.not.toBeNull();
  });

  it(
    "recovers sync access on a new device from the recovery phrase",
    async () => {
      const storage = createSettingsStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue({
          mode: "self_hosted",
          endpointInput: "192.168.1.20:8080",
          normalizedEndpoint: "",
          deviceLabel: "Recovered Pixel",
          setupStatus: "not_configured",
          preparedAt: null,
          lastRemoteGeneration: null,
          lastSyncedAt: null,
        }),
      });
      const syncSecretStore = createSyncSecretStoreMock();
      const originalSecrets = createSyncSecretsRecord(
        "Original device",
        new Date("2026-03-20T08:00:00.000Z"),
      );
      const restoredPreferences = {
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted" as const,
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Recovered Pixel",
        setupStatus: "connected" as const,
        preparedAt: "2026-03-20T08:05:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      };
      const recoverSpy = jest
        .spyOn(backupSyncScreenService, "recoverBackupSyncAccess")
        .mockResolvedValue({
          ok: true,
          state: createLoadedSettingsState(
            {
              lastPeriodStart: "2026-03-10",
              cycleLength: 28,
              periodLength: 5,
              autoPeriodFill: true,
              irregularCycle: false,
              unpredictableCycle: false,
              ageGroup: "",
              usageGoal: "health",
              trackBBT: false,
              temperatureUnit: "c",
              trackCervicalMucus: false,
              hideSexChip: false,
              hideNotes: false,
              languageOverride: "en",
              themeOverride: "light",
              screenCaptureProtectionEnabled: true,
            },
            restoredPreferences,
            true,
            true,
            [],
            {
              values: {
                preset: "all",
                fromDate: "2026-03-10",
                toDate: "2026-03-20",
              },
              availableSummary: {
                totalEntries: 1,
                hasData: true,
                dateFrom: "2026-03-10",
                dateTo: "2026-03-10",
              },
              summary: {
                totalEntries: 1,
                hasData: true,
                dateFrom: "2026-03-10",
                dateTo: "2026-03-10",
              },
              bounds: {
                minDate: "2026-03-10",
                maxDate: "2026-03-20",
              },
            },
            restoredPreferences,
            {
              mode: "self_hosted",
              syncEnabled: true,
              recoverySupported: true,
              pushSupported: false,
              portalSupported: false,
              advancedCloudInsights: false,
              maxDevices: 5,
              maxBlobBytes: 1024,
            },
            createEmptySettingsManagedPremiumAccess(),
          ),
        });

      try {
        await render(
          <BackupSyncScreen
            now={new Date(2026, 2, 20)}
            storage={storage}
            syncSecretStore={syncSecretStore}
          />,
        );

        await screen.findByTestId("settings-sync-section");
        await fireEvent.press(screen.getByTestId("settings-sync-account-pane-restore"));
        expect(screen.getByTestId("settings-sync-recovery-import-block")).toBeTruthy();

        await fireEvent.changeText(
          screen.getByTestId("settings-sync-login-input"),
          "alice@example.com",
        );
        await fireEvent.changeText(
          screen.getByTestId("settings-sync-password-input"),
          "correct horse battery staple",
        );
        await fireEvent.changeText(
          screen.getByTestId("settings-sync-recovery-input"),
          originalSecrets.recoveryPhrase,
        );
        await fireEvent.press(screen.getByTestId("settings-sync-recover-button"));
        await agreeToDataSharingConsent();

        await waitFor(() =>
          expect(screen.getByTestId("settings-sync-upload-button")).toBeTruthy(),
        );
        expect(recoverSpy).toHaveBeenCalled();
      } finally {
        recoverSpy.mockRestore();
      }
    },
    15000,
  );

  it("shows connected sync actions when the device already has an auth session", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: 123,
        lastSyncedAt: "2026-03-20T08:10:00.000Z",
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: "session-1",
      authSessionBaseURL: "https://192.168.1.20:8080",
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          mode: "self_hosted",
          sync_enabled: true,
          recovery_supported: true,
          push_supported: false,
          portal_supported: false,
          advanced_cloud_insights: false,
          max_devices: 5,
          max_blob_bytes: 1024,
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    ) as typeof fetch;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    expect(screen.getByTestId("settings-sync-upload-button")).toBeTruthy();
    expect(screen.getByTestId("settings-sync-restore-button")).toBeTruthy();
    expect(screen.getByTestId("settings-sync-disconnect-button")).toBeTruthy();
    expect(screen.queryByTestId("settings-sync-login-button")).toBeNull();
    expect(screen.queryByTestId("settings-sync-register-button")).toBeNull();
  });

  it("opens the recovery-key step-up when an upload asks for it", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: 123,
        lastSyncedAt: "2026-03-20T08:10:00.000Z",
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      ...createSyncSecretsRecord("Pixel 7", new Date("2026-03-19T08:15:00.000Z"))
        .record,
      authSessionToken: "session-1",
      authSessionBaseURL: "https://192.168.1.20:8080",
    });
    global.fetch = jest.fn().mockResolvedValue(
      createJSONResponse({
        mode: "self_hosted",
        sync_enabled: true,
        recovery_supported: true,
        push_supported: false,
        portal_supported: false,
        advanced_cloud_insights: false,
        max_devices: 5,
        max_blob_bytes: 1024,
      }),
    ) as typeof fetch;
    const uploadSpy = jest
      .spyOn(backupSyncScreenService, "uploadBackupSyncSnapshot")
      .mockResolvedValue({
        ok: false,
        errorCode: "recovery_key_step_up_required",
      } as never);

    try {
      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 20)}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );
      await screen.findByTestId("settings-sync-section");

      await fireEvent.press(screen.getByTestId("settings-sync-upload-button"));
      await agreeToDataSharingConsent();

      expect(
        await screen.findByTestId("sync-recovery-key-stepup-password"),
      ).toBeTruthy();
      const actionsStep = screen.getByTestId("settings-sync-actions-step");
      expect(
        within(actionsStep).getByTestId("sync-recovery-key-stepup-password"),
      ).toBeTruthy();
      expect(within(actionsStep).getByTestId("settings-sync-upload-button")).toBeTruthy();
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    } finally {
      uploadSpy.mockRestore();
    }
  });

  function createConnectedSelfHostedDeviceFixture(
    options: { twoFactor?: boolean } = {},
  ) {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: 123,
        lastSyncedAt: "2026-03-20T08:10:00.000Z",
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    const writeSecrets = syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: "session-1",
      authSessionBaseURL: "https://192.168.1.20:8080",
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });

    let remoteDevices = [
      {
        device_id: "device-1",
        device_label: "Pixel 7",
        created_at: "2026-03-19T08:15:00.000Z",
        last_seen_at: "2026-03-20T08:10:00.000Z",
      },
      {
        device_id: "device-2",
        device_label: "Old tablet",
        created_at: "2026-03-20T09:00:00.000Z",
        last_seen_at: "2026-03-20T09:30:00.000Z",
      },
    ];
    const deletedDeviceIDs: string[] = [];
    const removalBodies: Record<string, unknown>[] = [];
    const server = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/sync/capabilities")) {
        return createJSONResponse({
          mode: "self_hosted",
          sync_enabled: true,
          recovery_supported: true,
          push_supported: false,
          portal_supported: false,
          advanced_cloud_insights: false,
          max_devices: 5,
          max_blob_bytes: 1024,
        });
      }
      if (method === "GET" && url.endsWith("/sync/devices")) {
        return createJSONResponse({ devices: remoteDevices });
      }
      if (method === "DELETE" && url.includes("/sync/devices/")) {
        const deviceID = url.slice(url.lastIndexOf("/") + 1);
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        removalBodies.push(body);
        if (options.twoFactor && !new Headers(init?.headers).has("Ovumcy-Proof")) {
          return createJSONResponse({ error: "invalid_current_password" }, 401);
        }
        deletedDeviceIDs.push(deviceID);
        remoteDevices = remoteDevices.filter(
          (device) => device.device_id !== deviceID,
        );
        return createJSONResponse({ status: "removed" });
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    };
    global.fetch = jest.fn(
      answerFirstSteps(server, createOpaqueServer("correct-password")),
    ) as unknown as typeof fetch;

    return { storage, syncSecretStore, writeSecrets, deletedDeviceIDs, removalBodies };
  }

  it("tells the user this install was signed out after removing its own device", async () => {
    const fixture = createConnectedSelfHostedDeviceFixture();
    await fixture.writeSecrets;
    const deviceCopy = getDeviceCopy("en");
    mockOpenConfirmation.mockResolvedValue(true);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={fixture.storage}
        syncSecretStore={fixture.syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(await screen.findByTestId("backup-sync-advanced-toggle"));
    await fireEvent.press(
      await screen.findByTestId("settings-sync-devices-load-button"),
    );
    await screen.findByTestId("settings-sync-device-device-1");
    await fireEvent.press(screen.getByTestId("settings-sync-device-remove-device-1"));

    await waitFor(() => expect(fixture.deletedDeviceIDs).toEqual(["device-1"]));
    expect(await screen.findByText(deviceCopy.statusRemovedSignedOut)).toBeTruthy();
    expect(screen.queryByTestId("settings-sync-devices-section")).toBeNull();
  });

  it("asks a two-factor self-hosted server's password and code before removing a device", async () => {
    const fixture = createConnectedSelfHostedDeviceFixture({ twoFactor: true });
    await fixture.writeSecrets;
    mockOpenConfirmation.mockResolvedValue(true);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={fixture.storage}
        syncSecretStore={fixture.syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(await screen.findByTestId("backup-sync-advanced-toggle"));
    await fireEvent.press(
      await screen.findByTestId("settings-sync-devices-load-button"),
    );
    await screen.findByTestId("settings-sync-device-device-2");
    await fireEvent.press(screen.getByTestId("settings-sync-device-remove-device-2"));

    await fireEvent.changeText(
      await screen.findByTestId("sync-device-removal-stepup-password"),
      "correct-password",
    );
    await fireEvent.changeText(
      screen.getByTestId("sync-device-removal-stepup-code"),
      "123456",
    );
    await fireEvent.press(screen.getByTestId("sync-device-removal-stepup-confirm"));

    await waitFor(() => expect(fixture.deletedDeviceIDs).toEqual(["device-2"]));
    expect(fixture.removalBodies.at(-1)).toEqual({ code: "123456" });
    await waitFor(() =>
      expect(screen.queryByTestId("sync-device-removal-stepup-password")).toBeNull(),
    );
    await screen.findByTestId("settings-sync-devices-status-banner");
  });

  it("lists sync devices on demand with a this-device badge and last-seen line", async () => {
    const fixture = createConnectedSelfHostedDeviceFixture();
    await fixture.writeSecrets;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={fixture.storage}
        syncSecretStore={fixture.syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(await screen.findByTestId("backup-sync-advanced-toggle"));
    await screen.findByTestId("settings-sync-devices-section");

    // Nothing is fetched until the owner asks for the list.
    expect(screen.queryByTestId("settings-sync-device-device-1")).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-sync-devices-load-button"));

    await screen.findByTestId("settings-sync-device-device-1");
    expect(screen.getByTestId("settings-sync-device-device-2")).toBeTruthy();
    expect(
      screen.getByTestId("settings-sync-device-current-device-1"),
    ).toBeTruthy();
    expect(
      screen.queryByTestId("settings-sync-device-current-device-2"),
    ).toBeNull();
    expect(screen.getByText("Pixel 7")).toBeTruthy();
    expect(screen.getByText("Old tablet")).toBeTruthy();
    // The raw timestamp never renders; the line is locale-formatted.
    expect(screen.queryByText(/2026-03-20T09:30:00/)).toBeNull();

    // Each device row groups its label, this-device badge, and last-seen
    // line into one composed accessibility label so a screen reader
    // announces the row as a single phrase, independent of the (untouched)
    // Remove button next to it.
    const deviceCopy = getDeviceCopy("en");
    const device1LastSeen = (
      screen.getByTestId("settings-sync-device-last-seen-device-1").props
        .children as string[]
    ).join("");
    expect(
      screen.getByTestId("settings-sync-device-info-device-1").props
        .accessibilityLabel,
    ).toBe(`Pixel 7. ${deviceCopy.thisDeviceBadge}. ${device1LastSeen}`);

    const device2LastSeen = (
      screen.getByTestId("settings-sync-device-last-seen-device-2").props
        .children as string[]
    ).join("");
    expect(
      screen.getByTestId("settings-sync-device-info-device-2").props
        .accessibilityLabel,
    ).toBe(`Old tablet. ${device2LastSeen}`);
  });

  it("removes another device only after an explicit confirm and refreshes the list", async () => {
    const fixture = createConnectedSelfHostedDeviceFixture();
    await fixture.writeSecrets;
    const deviceCopy = getDeviceCopy("en");
    mockOpenConfirmation.mockResolvedValue(true);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={fixture.storage}
        syncSecretStore={fixture.syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(await screen.findByTestId("backup-sync-advanced-toggle"));
    await fireEvent.press(
      await screen.findByTestId("settings-sync-devices-load-button"),
    );
    await screen.findByTestId("settings-sync-device-device-2");

    await fireEvent.press(screen.getByTestId("settings-sync-device-remove-device-2"));

    await waitFor(() =>
      expect(fixture.deletedDeviceIDs).toEqual(["device-2"]),
    );
    expect(mockOpenConfirmation).toHaveBeenCalledWith(
      deviceCopy.removeSelfHostedDevicePrompt("Old tablet"),
      deviceCopy.removeConfirmAction,
      expect.any(String),
    );
    await screen.findByTestId("settings-sync-devices-status-banner");
    await waitFor(() =>
      expect(screen.queryByTestId("settings-sync-device-device-2")).toBeNull(),
    );
    expect(screen.getByTestId("settings-sync-device-device-1")).toBeTruthy();
  });

  it("keeps a device when the removal confirm is dismissed and words the current-device confirm distinctly", async () => {
    const fixture = createConnectedSelfHostedDeviceFixture();
    await fixture.writeSecrets;
    const deviceCopy = getDeviceCopy("en");
    // Dismissal resolves false = keep the device attached.
    mockOpenConfirmation.mockResolvedValue(false);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={fixture.storage}
        syncSecretStore={fixture.syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(await screen.findByTestId("backup-sync-advanced-toggle"));
    await fireEvent.press(
      await screen.findByTestId("settings-sync-devices-load-button"),
    );
    await screen.findByTestId("settings-sync-device-device-1");

    await fireEvent.press(screen.getByTestId("settings-sync-device-remove-device-1"));

    await waitFor(() =>
      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        deviceCopy.removeCurrentSelfHostedDevicePrompt("Pixel 7"),
        deviceCopy.removeConfirmAction,
        expect.any(String),
      ),
    );
    expect(fixture.deletedDeviceIDs).toEqual([]);
    expect(screen.getByTestId("settings-sync-device-device-1")).toBeTruthy();
  });

  it("keeps managed sync locked when the signed-in cloud account has no active plan", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/session")) {
        return new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-21T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: false,
              source: "manual",
              updated_at: "2026-03-20T08:05:00.000Z",
              effective_at: "2026-03-20T08:05:00.000Z",
              explanation: "plan inactive",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      if (url.includes("/account/billing")) {
        return new Response(
          JSON.stringify({
            has_active_plan: false,
            premium_features: {
              advanced_fertility: false,
              advanced_insights: false,
              doctor_pdf: false,
              extended_reports: false,
              partner_access: false,
              reminders: false,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      if (url.includes("/account/partner/access")) {
        return createJSONResponse({
          owned: {
            invites: [],
            grants: [],
          },
          shared_with_me: [],
        });
      }

      throw new Error(`Unexpected fetch in test: ${url}`);
    }) as typeof fetch;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    expect(screen.queryByTestId("settings-sync-upload-button")).toBeNull();
    expect(screen.queryByTestId("settings-sync-restore-button")).toBeNull();
    expect(screen.getByTestId("settings-sync-disconnect-button")).toBeTruthy();
    expect(screen.getByTestId("settings-sync-plan-blocked-banner")).toBeTruthy();
  });

  it("shows managed partner owner controls and issues an invite link for premium accounts", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        createJSONResponse({
          account_id: "managed-account-1",
          login: "a3f9-0c12-77be-4d01",
          session_expires_at: "2026-03-21T08:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "manual",
            updated_at: "2026-03-20T08:05:00.000Z",
            effective_at: "2026-03-20T08:05:00.000Z",
            explanation: "plan active",
          },
        }),
      )
      // Settings now probes the session again to bind the entitlement-token
      // gate (buildEntitlementTokenGate -> getSession). This fixture answers it
      // with a non-session payload, so the gate stays inert and doctorPDF and
      // the other snapshot features are read straight from the billing snapshot.
      .mockResolvedValueOnce(createJSONResponse({}, 503))
      .mockResolvedValueOnce(
        createJSONResponse({
          has_active_plan: true,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: true,
          },
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          has_active_plan: true,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: true,
          },
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          owned: {
            invites: [],
            grants: [],
          },
          shared_with_me: [],
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse(
          {
            invite: {
              id: "invite-1",
              owner_account_id: "managed-account-1",
              access_level: "full",
              status: "pending",
              expires_at: "2099-04-10T00:00:00.000Z",
              created_by: "managed-account-1",
              created_at: "2026-04-03T00:00:00.000Z",
              updated_at: "2026-04-03T00:00:00.000Z",
            },
            invite_url: "https://invite.ovumcy.cloud/backup-sync?invite_token=invite-token-1-fixture-padding",
          },
          201,
        ),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          has_active_plan: true,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: true,
          },
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          owned: {
            invites: [
              {
                id: "invite-1",
                owner_account_id: "managed-account-1",
                access_level: "full",
                status: "pending",
                expires_at: "2099-04-10T00:00:00.000Z",
                created_by: "managed-account-1",
                created_at: "2026-04-03T00:00:00.000Z",
                updated_at: "2026-04-03T00:00:00.000Z",
              },
            ],
            grants: [],
          },
          shared_with_me: [],
        }));
    global.fetch = fetchMock as typeof fetch;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    // No pending invite token: the partner section stays behind "Advanced"
    // exactly like every other advanced-only control, unchanged.
    await screen.findByTestId("backup-sync-advanced-toggle");
    expect(screen.queryByTestId("settings-partner-section")).toBeNull();

    await fireEvent.press(screen.getByTestId("backup-sync-advanced-toggle"));
    await screen.findByTestId("settings-partner-section");
    expect(screen.queryByTestId("settings-partner-plan-lock")).toBeNull();

    await fireEvent.press(screen.getByTestId("settings-partner-access-level-full"));
    await fireEvent.press(screen.getByTestId("settings-partner-issue-button"));
    await agreeToDataSharingConsent();

    await screen.findByTestId("settings-partner-invite-link-card");
    // The shared link is the server's URL plus a client-generated secret in
    // the fragment; the server's response never carries that secret.
    expect(screen.getByTestId("settings-partner-invite-link").props.children).toMatch(
      /^https:\/\/invite\.ovumcy\.cloud\/backup-sync\?invite_token=invite-token-1-fixture-padding#k=[0-9a-f]{64}$/,
    );
    expect(screen.getByTestId("settings-partner-invite-invite-1")).toBeTruthy();
    // The pending-invite row groups its label and access level into one
    // composed accessibility label; the Revoke button next to it stays a
    // separate, independently reachable element.
    const partnerCopy = getPartnerCopy("en");
    expect(
      screen.getByTestId("settings-partner-invite-info-invite-1").props
        .accessibilityLabel,
    ).toBe(
      [partnerCopy.pendingInviteLabel, partnerCopy.accessLevelFull].join(". "),
    );
    expect(screen.getByText("Partner invite link created.")).toBeTruthy();
    const issueInviteCall = fetchMock.mock.calls.find(
      ([url, init]: [unknown, unknown?]) =>
        String(url).includes("/account/partner/invites") &&
        (init as RequestInit | undefined)?.method === "POST",
    );
    expect(issueInviteCall).toBeDefined();
    const issueInviteBody = JSON.parse(
      String((issueInviteCall?.[1] as RequestInit | undefined)?.body ?? "{}"),
    ) as { access_level?: string; invited_email?: string; email_notifications_allowed?: boolean };
    expect(issueInviteBody.access_level).toBe("full");
    expect(issueInviteBody.invited_email).toBeUndefined();
    expect(issueInviteBody.email_notifications_allowed).toBeUndefined();
  });

  it("accepts a managed partner invite from the route token and clears the pending card", async () => {
    mockSearchParams = { invite_token: "invite-token-1-fixture-padding", "#": MOCK_INVITE_FRAGMENT };

    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        createJSONResponse({
          account_id: "managed-account-1",
          login: "a3f9-0c12-77be-4d01",
          session_expires_at: "2026-03-21T08:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "manual",
            updated_at: "2026-03-20T08:05:00.000Z",
            effective_at: "2026-03-20T08:05:00.000Z",
            explanation: "plan active",
          },
        }),
      )
      // Settings now probes the session again to bind the entitlement-token
      // gate (buildEntitlementTokenGate -> getSession); a non-session payload
      // keeps the gate inert so snapshot features are read as-is.
      .mockResolvedValueOnce(createJSONResponse({}, 503))
      .mockResolvedValueOnce(
        createJSONResponse({
          has_active_plan: false,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: false,
          },
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          has_active_plan: false,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: false,
          },
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          owned: {
            invites: [],
            grants: [],
          },
          shared_with_me: [],
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          invite: {
            id: "invite-1",
            owner_account_id: "owner-1",
            access_level: "summary",
            status: "accepted",
            expires_at: "2026-04-10T00:00:00.000Z",
            accepted_at: "2026-04-05T08:00:00.000Z",
            accepted_account_id: "managed-account-1",
            created_by: "owner-1",
            created_at: "2026-04-03T00:00:00.000Z",
            updated_at: "2026-04-05T08:00:00.000Z",
          },
          grant: {
            id: "grant-1",
            owner_account_id: "owner-1",
            partner_account_id: "managed-account-1",
            access_level: "summary",
            source_invite_id: "invite-1",
            accepted_at: "2026-04-05T08:00:00.000Z",
            last_seen_at: "2026-04-05T08:05:00.000Z",
            created_at: "2026-04-05T08:00:00.000Z",
            updated_at: "2026-04-05T08:05:00.000Z",
          },
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          has_active_plan: false,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: false,
          },
        }),
      )
      .mockResolvedValueOnce(
        createJSONResponse({
          owned: {
            invites: [],
            grants: [],
          },
          shared_with_me: [
            {
              id: "grant-1",
              owner_account_id: "owner-1",
              partner_account_id: "managed-account-1",
              access_level: "summary",
              source_invite_id: "invite-1",
              accepted_at: "2026-04-05T08:00:00.000Z",
              last_seen_at: "2026-04-05T08:05:00.000Z",
              created_at: "2026-04-05T08:00:00.000Z",
              updated_at: "2026-04-05T08:05:00.000Z",
            },
          ],
        }),
      ) as typeof fetch;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    // A buffered invite token surfaces the ready-to-accept button immediately
    // — no tap on "Advanced" required.
    await screen.findByTestId("settings-partner-accept-card");
    expect(screen.getByTestId("settings-partner-accept-button")).toBeTruthy();
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/backup-sync"),
    );
    mockReplace.mockClear();
    await fireEvent.press(screen.getByTestId("settings-partner-accept-button"));

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/backup-sync"),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("settings-partner-accept-card")).toBeNull(),
    );
    expect(screen.getByTestId("settings-partner-status-banner")).toBeTruthy();
    expect(screen.getByTestId("settings-partner-shared-grant-grant-1")).toBeTruthy();
  });

  it("shows an explicit guest-vs-sign-in choice when a pending invite arrives with no managed session, and never auto-redeems on render", async () => {
    mockSearchParams = { invite_token: "invite-token-guest-fixture-padding", "#": MOCK_INVITE_FRAGMENT };

    const storage = createSettingsStorageMock();
    // A brand-new device: no local sync secrets and no managed session at
    // all — the default mode from createDefaultSyncPreferencesRecord is
    // already "managed", so this is the realistic first-open shape.
    const syncSecretStore = createSyncSecretStoreMock();
    const fetchMock = jest.fn().mockResolvedValue(createJSONResponse({}));
    global.fetch = fetchMock as typeof fetch;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    // A buffered invite token surfaces the guest-vs-sign-in choice
    // immediately — no tap on "Advanced" required.
    await screen.findByTestId("settings-partner-accept-card");

    expect(screen.getByTestId("settings-partner-accept-guest-button")).toBeTruthy();
    expect(screen.getByTestId("settings-partner-signin-to-accept-button")).toBeTruthy();
    // The single ready-to-accept button is a with-session-only affordance —
    // it must not render at all while there is no managed session.
    expect(screen.queryByTestId("settings-partner-accept-button")).toBeNull();
    // Landing on the screen and revealing the choice must never itself
    // redeem the single-use token.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a partner invite as a guest with one tap and shows the shared grant", async () => {
    mockSearchParams = { invite_token: "invite-token-guest-fixture-padding", "#": MOCK_INVITE_FRAGMENT };

    const storage = createSettingsStorageMock();
    const syncSecretStore = createSyncSecretStoreMock();
    const fetchMock = jest
      .fn()
      // POST /auth/partner/invites/accept (guest, unauthenticated)
      .mockResolvedValueOnce(
        createJSONResponse(
          {
            account_id: "guest-account-1",
            session_token: "guest-session-1",
            session_expires_at: "2026-04-12T00:00:00.000Z",
            grant: {
              id: "grant-9",
              owner_account_id: "owner-1",
              partner_account_id: "guest-account-1",
              access_level: "full",
              source_invite_id: "invite-9",
              accepted_at: "2026-04-05T08:00:00.000Z",
              last_seen_at: "2026-04-05T08:00:00.000Z",
              created_at: "2026-04-05T08:00:00.000Z",
              updated_at: "2026-04-05T08:00:00.000Z",
            },
            invite: {
              id: "invite-9",
              owner_account_id: "owner-1",
              access_level: "full",
              status: "accepted",
              expires_at: "2026-04-10T00:00:00.000Z",
              accepted_at: "2026-04-05T08:00:00.000Z",
              accepted_account_id: "guest-account-1",
              created_by: "owner-1",
              created_at: "2026-04-01T00:00:00.000Z",
              updated_at: "2026-04-05T08:00:00.000Z",
            },
          },
          201,
        ),
      )
      // GET /account/billing — resolveManagedPremiumAccessAfterConnect,
      // called inside acceptBackupSyncPartnerInviteAsGuest.
      .mockResolvedValueOnce(
        createJSONResponse({
          has_active_plan: false,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: false,
          },
        }),
      )
      // GET /account/billing — loadPartnerState's own loadManagedPremiumFeatures
      // call during the post-accept reloadPartnerAccess.
      .mockResolvedValueOnce(
        createJSONResponse({
          has_active_plan: false,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: false,
          },
        }),
      )
      // GET /account/partner/access — loadPartnerState's loadManagedPartnerAccess.
      .mockResolvedValueOnce(
        createJSONResponse({
          owned: { invites: [], grants: [] },
          shared_with_me: [
            {
              id: "grant-9",
              owner_account_id: "owner-1",
              partner_account_id: "guest-account-1",
              access_level: "full",
              source_invite_id: "invite-9",
              accepted_at: "2026-04-05T08:00:00.000Z",
              last_seen_at: "2026-04-05T08:00:00.000Z",
              created_at: "2026-04-05T08:00:00.000Z",
              updated_at: "2026-04-05T08:00:00.000Z",
            },
          ],
        }),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    // Visible immediately: no tap on "Advanced" before the guest button
    // appears.
    await screen.findByTestId("settings-partner-accept-guest-button");

    await fireEvent.press(screen.getByTestId("settings-partner-accept-guest-button"));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/backup-sync"));
    await waitFor(() =>
      expect(screen.queryByTestId("settings-partner-accept-card")).toBeNull(),
    );
    expect(screen.getByTestId("settings-partner-status-banner")).toBeTruthy();
    expect(screen.getByTestId("settings-partner-shared-grant-grant-9")).toBeTruthy();

    // The shared-with-me row for this guest-accepted grant groups its label,
    // access hint, and last-seen line into one composed accessibility label,
    // the same as any other shared grant row — guest acceptance does not
    // change the row shape.
    const partnerCopy = getPartnerCopy("en");
    expect(
      screen.getByTestId("settings-partner-shared-grant-info-grant-9").props
        .accessibilityLabel,
    ).toBe(
      [
        partnerCopy.sharedGrantLabel,
        partnerCopy.accessLevelFullHint,
        `${partnerCopy.lastSeenLabel}: ${formatBackupSyncLastSeen("2026-04-05T08:00:00.000Z", "en", partnerCopy.lastSeenNever)}`,
      ].join(". "),
    );

    // The guest-accept call specifically must never carry a bearer token.
    const guestAcceptCall = fetchMock.mock.calls[0];
    expect(String(guestAcceptCall[0])).toContain("/auth/partner/invites/accept");
    expect((guestAcceptCall[1]?.headers as Headers).has("Authorization")).toBe(
      false,
    );

    await expect(syncSecretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ managedAuthSessionToken: "guest-session-1" }),
    );
  });

  it("choosing sign in instead of guest accept leaves the pending invite token untouched", async () => {
    mockSearchParams = { invite_token: "invite-token-guest-fixture-padding", "#": MOCK_INVITE_FRAGMENT };

    const storage = createSettingsStorageMock();
    const syncSecretStore = createSyncSecretStoreMock();
    const fetchMock = jest.fn().mockResolvedValue(createJSONResponse({}));
    global.fetch = fetchMock as typeof fetch;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    // Visible immediately: no tap on "Advanced" before the choice appears.
    await screen.findByTestId("settings-partner-signin-to-accept-button");

    await fireEvent.press(screen.getByTestId("settings-partner-signin-to-accept-button"));

    // The card and both choice buttons must stay exactly as they were: the
    // token is single-use, and choosing "sign in instead" must not spend it
    // (the owner can still tap "Accept as guest" afterward).
    expect(screen.getByTestId("settings-partner-accept-card")).toBeTruthy();
    expect(screen.getByTestId("settings-partner-accept-guest-button")).toBeTruthy();
    expect(screen.getByTestId("settings-partner-signin-to-accept-button")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // APP-107: the invite is why the screen opened, so its accept card leads
  // the setup steps instead of sitting below step 4 and Advanced.
  it("leads with the invite accept card, ahead of the setup steps", async () => {
    mockSearchParams = { invite_token: "invite-token-guest-fixture-padding", "#": MOCK_INVITE_FRAGMENT };

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={createSettingsStorageMock()}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );

    await screen.findByTestId("settings-partner-accept-card");
    const order = screen
      .getAllByTestId(/^(settings-partner-accept-card|settings-sync-account-step|backup-sync-advanced-toggle)$/)
      .map((node) => node.props.testID as string);
    expect(order).toEqual([
      "settings-partner-accept-card",
      "settings-sync-account-step",
      "backup-sync-advanced-toggle",
    ]);

  });

  it("shows no accept card when no invite is pending", async () => {
    const storage = createSettingsStorageMock();
    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );

    await screen.findByTestId("settings-sync-account-step");
    expect(screen.queryByTestId("settings-partner-accept-card")).toBeNull();
  });

  it("scrolls the sign-in step into view when 'Sign in to accept' is pressed", async () => {
    mockSearchParams = { invite_token: "invite-token-guest-fixture-padding", "#": MOCK_INVITE_FRAGMENT };
    const measureLayout = jest
      .spyOn((View as unknown as { prototype: { measureLayout: (...args: unknown[]) => void } }).prototype, "measureLayout")
      .mockImplementation((_relativeTo: unknown, onSuccess: unknown) => {
        (onSuccess as (x: number, y: number) => void)(0, 640);
      });

    try {
      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 20)}
          storage={createSettingsStorageMock()}
          syncSecretStore={createSyncSecretStoreMock()}
        />,
      );

      await fireEvent.press(await screen.findByTestId("settings-partner-signin-to-accept-button"));

      expect(measureLayout).toHaveBeenCalledWith(expect.anything(), expect.any(Function));
    } finally {
      measureLayout.mockRestore();
    }
  });

  describe("onboarding bypass for a guest partner invite (issue #118)", () => {
    function createUnonboardedStorage(overrides: Parameters<typeof createSettingsStorageMock>[0] = {}) {
      return createSettingsStorageMock({
        readBootstrapState: jest.fn().mockResolvedValue({
          hasCompletedOnboarding: false,
          profileVersion: 2,
          incompleteOnboardingStep: 1,
        }),
        ...overrides,
      });
    }

    it("reaches the accept card directly on a brand-new device with a buffered invite token, without the onboarding wizard", async () => {
      mockSearchParams = { invite_token: "invite-token-guest-fixture-padding", "#": MOCK_INVITE_FRAGMENT };

      const storage = createUnonboardedStorage();
      const syncSecretStore = createSyncSecretStoreMock();
      const fetchMock = jest.fn().mockResolvedValue(createJSONResponse({}));
      global.fetch = fetchMock as typeof fetch;

      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 20)}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );

      // The guest-vs-sign-in choice is reachable directly — no detour through
      // "/onboarding" for a device that never completed the owner's
      // cycle-tracking wizard.
      await screen.findByTestId("settings-partner-accept-card");
      expect(screen.getByTestId("settings-partner-accept-guest-button")).toBeTruthy();
      expect(screen.getByTestId("settings-partner-signin-to-accept-button")).toBeTruthy();
      expect(mockReplace).not.toHaveBeenCalledWith("/onboarding");
      // Landing on the screen must never itself redeem the single-use token.
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("still routes a brand-new device with no buffered token to onboarding, unchanged", async () => {
      const storage = createUnonboardedStorage();
      const syncSecretStore = createSyncSecretStoreMock();

      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 20)}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith("/onboarding"),
      );
    });

    it("does not bounce a guest back to onboarding when refocusing after the single-use token is already spent", async () => {
      // No invite_token in the URL this time — the token was already
      // redeemed earlier in the same visit (e.g. the guest tapped "view
      // shared data", then navigated back). The only remaining signal that
      // this is a legitimate guest, not a fresh unauthenticated device, is
      // the live session persistGuestPartnerSession left behind.
      const storage = createUnonboardedStorage();
      const syncSecretStore = createSyncSecretStoreMock();
      await syncSecretStore.writeSyncSecrets({
        device: {
          deviceID: "guest-device-1",
          deviceLabel: "",
          createdAt: "2026-04-05T08:00:00.000Z",
        },
        masterKeyHex: "aa",
        wrappedKey: {
          algorithm: "xchacha20poly1305",
          kdf: "bip39_seed_hkdf_sha256",
          mnemonicWordCount: 12,
          wrapNonceHex: "cc",
          wrappedMasterKeyHex: "dd",
          phraseFingerprintHex: "ee",
        },
        authSessionToken: null,
        managedAuthSessionToken: "guest-session-1",
        managedAuthSessionExpiresAt: null,
        managedRefreshToken: null,
        managedRefreshTokenExpiresAt: null,
      });

      global.fetch = jest.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/auth/session")) {
          return createJSONResponse({
            account_id: "guest-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-04-12T00:00:00.000Z",
            sync_entitlement: {
              sync_allowed: false,
              source: "guest_partner",
              updated_at: "2026-04-05T08:00:00.000Z",
              effective_at: "2026-04-05T08:00:00.000Z",
              explanation: "guest partner",
            },
          });
        }
        if (url.includes("/account/billing")) {
          return createJSONResponse({
            has_active_plan: false,
            premium_features: {
              advanced_fertility: false,
              advanced_insights: false,
              doctor_pdf: false,
              extended_reports: false,
              partner_access: false,
              reminders: false,
            },
          });
        }
        if (url.includes("/account/partner/access")) {
          return createJSONResponse({
            owned: { invites: [], grants: [] },
            shared_with_me: [
              {
                id: "grant-9",
                owner_account_id: "owner-1",
                partner_account_id: "guest-account-1",
                access_level: "full",
                source_invite_id: "invite-9",
                accepted_at: "2026-04-05T08:00:00.000Z",
                last_seen_at: "2026-04-05T08:00:00.000Z",
                created_at: "2026-04-05T08:00:00.000Z",
                updated_at: "2026-04-05T08:00:00.000Z",
              },
            ],
          });
        }
        throw new Error(`Unexpected fetch in test: ${url}`);
      }) as typeof fetch;

      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 20)}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );

      await screen.findByTestId("settings-sync-section");
      expect(mockReplace).not.toHaveBeenCalledWith("/onboarding");

      // There are no settings to go back to: the button names the setup it opens.
      expect(screen.getByText("Start your own diary")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("backup-sync-back-button"));
      expect(mockPush).toHaveBeenCalledWith("/onboarding");
      expect(mockDismissTo).not.toHaveBeenCalled();
    });
  });

  it("formats partner last seen values and explains access levels in the partner section", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: "managed-session-1",
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    const rawLastSeen = "2026-04-05T10:30:00.000Z";
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/session")) {
        return createJSONResponse({
          account_id: "managed-account-1",
          login: "a3f9-0c12-77be-4d01",
          session_expires_at: "2026-03-21T08:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "manual",
            updated_at: "2026-03-20T08:05:00.000Z",
            effective_at: "2026-03-20T08:05:00.000Z",
            explanation: "plan active",
          },
        });
      }

      if (url.includes("/account/billing")) {
        return createJSONResponse({
          has_active_plan: true,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: false,
            extended_reports: false,
            partner_access: true,
            reminders: false,
          },
        });
      }

      if (url.includes("/account/partner/access")) {
        return createJSONResponse({
          owned: {
            invites: [],
            grants: [
              {
                id: "grant-1",
                owner_account_id: "managed-account-1",
                partner_account_id: "partner-account-1",
                access_level: "summary",
                source_invite_id: "invite-1",
                accepted_at: "2026-04-04T10:30:00.000Z",
                last_seen_at: rawLastSeen,
                created_at: "2026-04-04T10:30:00.000Z",
                updated_at: "2026-04-05T10:30:00.000Z",
              },
            ],
          },
          shared_with_me: [],
        });
      }

      throw new Error(`Unexpected fetch in test: ${url}`);
    }) as typeof fetch;

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await fireEvent.press(await screen.findByTestId("backup-sync-advanced-toggle"));
    await screen.findByTestId("settings-partner-grant-grant-1");
    expect(
      screen.getAllByText(
        "Share the lighter summary view instead of detailed day-by-day history.",
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(rawLastSeen)).toBeNull();
    expect(
      screen.getByText(
        `Shared view last fetched: ${formatBackupSyncLastSeen(rawLastSeen, "en", "Not fetched yet.")}`,
      ),
    ).toBeTruthy();

    // The active-grant row groups its label, access level, hint, and
    // last-seen line into one composed accessibility label; the Open/Revoke
    // buttons next to it stay separate, independently reachable elements.
    const partnerCopy = getPartnerCopy("en");
    expect(
      screen.getByTestId("settings-partner-grant-info-grant-1").props
        .accessibilityLabel,
    ).toBe(
      [
        partnerCopy.activePartnerLabel,
        partnerCopy.accessLevelSummary,
        partnerCopy.accessLevelSummaryHint,
        `${partnerCopy.lastSeenLabel}: ${formatBackupSyncLastSeen(rawLastSeen, "en", partnerCopy.lastSeenNever)}`,
        // This phone holds no key for the grant.
        partnerCopy.grantReshareRequiredHint,
      ].join(". "),
    );
  });

  it("shows managed cloud account fields on the dedicated backup and sync screen", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "not_configured",
        preparedAt: null,
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    expect(screen.getByTestId("settings-sync-login-input")).toBeTruthy();
    expect(screen.getByTestId("settings-sync-password-input")).toBeTruthy();
    expect(screen.getByTestId("settings-sync-register-button")).toBeTruthy();
    expect(screen.getByTestId("settings-sync-login-button")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("settings-sync-account-pane-restore"));
    expect(screen.getByTestId("settings-sync-recovery-import-block")).toBeTruthy();
    expect(screen.queryByTestId("settings-sync-managed-account-banner")).toBeNull();
  });

  it("lifts the account actions above the keyboard when the sync password gains focus", async () => {
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(false);
    const addListener = jest.spyOn(Keyboard, "addListener");
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "not_configured",
        preparedAt: null,
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );
    await fireEvent(await screen.findByTestId("settings-sync-password-input"), "focus");

    expect(addListener).toHaveBeenCalledWith("keyboardDidShow", expect.any(Function));
    addListener.mockRestore();
  });

  it("keeps the device label empty until the owner enters a real value", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "",
        setupStatus: "not_configured",
        preparedAt: null,
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    expect(screen.getByTestId("settings-sync-device-label-input").props.value).toBe("");
    expect(screen.getByTestId("settings-sync-device-label-input").props.placeholder).not.toBe(
      "Pixel 7",
    );
  });

  it("uses a text endpoint field on web so the browser does not mark hostnames invalid", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "self_hosted",
        endpointInput: "",
        normalizedEndpoint: "",
        deviceLabel: "",
        setupStatus: "not_configured",
        preparedAt: null,
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "web",
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    expect(screen.getByTestId("settings-sync-endpoint-input").props.keyboardType).toBe(
      "default",
    );
  });

  it("shows the backup and sync title only once on the dedicated screen", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "not_configured",
        preparedAt: null,
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    expect(screen.getAllByText(/backup & sync|резервная копия и sync/i)).toHaveLength(
      1,
    );
  });

  it("uses the inline back button instead of a native header route chrome", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "not_configured",
        preparedAt: null,
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={createSyncSecretStoreMock()}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    await fireEvent.press(screen.getByTestId("backup-sync-back-button"));

    // APP-106: back returns to the hub already in history, whose focus reload
    // refreshes the sync card; replace stacked a fresh hub over a stale one.
    expect(mockDismissTo).toHaveBeenCalledWith("/(tabs)/settings");
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("requires confirmation before recreating local sync keys", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    mockOpenConfirmation.mockResolvedValue(false);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 17)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    await fireEvent.press(screen.getByTestId("settings-sync-prepare-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("blocks sync key recreation when device security challenge is unavailable", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    mockOpenConfirmation.mockResolvedValue(true);
    mockRequestSensitiveActionChallenge.mockResolvedValue({
      ok: false,
      reason: "unavailable",
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 17)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    await fireEvent.press(screen.getByTestId("settings-sync-prepare-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(mockRequestSensitiveActionChallenge).toHaveBeenCalledTimes(1),
    );
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("blocks sync disconnect until the device security challenge passes", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: 123,
        lastSyncedAt: "2026-03-20T08:10:00.000Z",
      }),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-19T08:15:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: "session-1",
      authSessionBaseURL: "https://192.168.1.20:8080",
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          mode: "self_hosted",
          sync_enabled: true,
          recovery_supported: true,
          push_supported: false,
          portal_supported: false,
          advanced_cloud_insights: false,
          max_devices: 5,
          max_blob_bytes: 1024,
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    ) as typeof fetch;
    mockOpenConfirmation.mockResolvedValue(true);
    mockRequestSensitiveActionChallenge.mockResolvedValue({
      ok: false,
      reason: "unavailable",
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");

    await fireEvent.press(screen.getByTestId("settings-sync-disconnect-button"));

    await waitFor(() =>
      expect(mockRequestSensitiveActionChallenge).toHaveBeenCalledTimes(1),
    );
    // Device-auth runs first: a failed challenge stops the flow before the
    // confirmation dialog and before the sync session is torn down.
    expect(mockOpenConfirmation).not.toHaveBeenCalled();
  });

  it("discards unsaved sync draft changes before leaving the screen", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "not_configured",
        preparedAt: null,
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    mockOpenLeaveConfirmation.mockResolvedValue("reject");

    await render(<BackupSyncScreen now={new Date(2026, 2, 17)} storage={storage} />);

    await screen.findByTestId("settings-sync-section");

    await fireEvent.changeText(
      screen.getByTestId("settings-sync-device-label-input"),
      "Draft device",
    );

    expect(preventRemoveCallback).toEqual(expect.any(Function));

    await act(async () => {
      preventRemoveCallback?.({ data: { action: { type: "NAVIGATE" } } });
    });

    await waitFor(() =>
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: "NAVIGATE" }),
      ),
    );
    expect(screen.getByTestId("settings-sync-device-label-input").props.value).toBe(
      "Pixel 7",
    );
  });

  describe("managed register with a generated Account ID", () => {
    const registerPreferences = {
      mode: "managed" as const,
      endpointInput: "",
      normalizedEndpoint: "https://sync.ovumcy.cloud",
      deviceLabel: "Pixel 7",
      setupStatus: "local_ready" as const,
      preparedAt: "2026-05-17T08:00:00.000Z",
      lastRemoteGeneration: null,
      lastSyncedAt: null,
      guestSessionExpiresAt: null,
      guestSessionRenewable: false,
      accountId: null,
    };

    async function renderRegisterScreen(
      preferences: SyncPreferencesRecord = registerPreferences,
    ) {
      const storage = createSettingsStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
      });
      const syncSecretStore = createSyncSecretStoreMock();
      await syncSecretStore.writeSyncSecrets({
        device: {
          deviceID: "device-1",
          deviceLabel: "Pixel 7",
          createdAt: "2026-05-17T08:00:00.000Z",
        },
        masterKeyHex: "aa",
        wrappedKey: {
          algorithm: "xchacha20poly1305",
          kdf: "bip39_seed_hkdf_sha256",
          mnemonicWordCount: 12,
          wrapNonceHex: "cc",
          wrappedMasterKeyHex: "dd",
          phraseFingerprintHex: "ee",
        },
        authSessionToken: null,
        managedAuthSessionToken: null,
        managedAuthSessionExpiresAt: null,
        managedRefreshToken: null,
        managedRefreshTokenExpiresAt: null,
      });
      await render(
        <BackupSyncScreen
          now={new Date("2026-05-17T08:00:00.000Z")}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );
      await screen.findByTestId("settings-sync-section");
    }

    it("labels the login field as the Account ID and explains that a new account needs only a password", async () => {
      const settingsCopy = getSettingsCopy("en");
      await renderRegisterScreen();

      expect(
        screen.getByTestId("settings-sync-login-input").props.accessibilityLabel,
      ).toBe(settingsCopy.account.managedLoginLabel);
      expect(
        screen.getByTestId("settings-sync-managed-login-hint").props.children,
      ).toBe(settingsCopy.account.managedLoginHint);
    });

    it("shows the recovery kit with the Account ID after a register and clears both on acknowledgement", async () => {
      const settingsCopy = getSettingsCopy("en");
      const registeredState = createLoadedSettingsState(
        {
          lastPeriodStart: "2026-05-01",
          cycleLength: 28,
          periodLength: 5,
          autoPeriodFill: true,
          irregularCycle: false,
          unpredictableCycle: false,
          ageGroup: "",
          usageGoal: "health",
          trackBBT: false,
          temperatureUnit: "c",
          trackCervicalMucus: false,
          hideSexChip: false,
          hideNotes: false,
          languageOverride: "en",
          themeOverride: "light",
          screenCaptureProtectionEnabled: true,
        },
        { ...registerPreferences, setupStatus: "connected" as const },
        true,
        true,
        [],
        {
          values: { preset: "all", fromDate: "2026-05-01", toDate: "2026-05-17" },
          availableSummary: {
            totalEntries: 1,
            hasData: true,
            dateFrom: "2026-05-01",
            dateTo: "2026-05-17",
          },
          summary: {
            totalEntries: 1,
            hasData: true,
            dateFrom: "2026-05-01",
            dateTo: "2026-05-17",
          },
          bounds: { minDate: "2026-05-01", maxDate: "2026-05-17" },
        },
        { ...registerPreferences, setupStatus: "connected" as const },
        {
          mode: "managed",
          syncEnabled: true,
          recoverySupported: false,
          pushSupported: false,
          portalSupported: false,
          advancedCloudInsights: false,
          maxDevices: 5,
          maxBlobBytes: 1024,
        },
        { ...createEmptySettingsManagedPremiumAccess(), planStatus: "active" },
      );
      const connectSpy = jest
        .spyOn(backupSyncScreenService, "connectBackupSyncAccount")
        .mockResolvedValue({
          ok: true,
          connected: true,
          state: registeredState,
          recoveryCode: "abcd1234abcd1234abcd1234abcd1234",
          accountLogin: "a3f9-0c12-77be-4d01",
        });

      try {
        await renderRegisterScreen();
        await fireEvent.changeText(
          screen.getByTestId("settings-sync-password-input"),
          "correct horse battery staple",
        );
        await fireEvent.press(screen.getByTestId("settings-sync-register-button"));
        await agreeToDataSharingConsent();

        const accountIdNode = await screen.findByTestId("settings-sync-account-id-value");
        expect(accountIdNode.props.children).toBe("a3f9-0c12-77be-4d01");
        expect(
          screen.getByTestId("settings-sync-recovery-code-value").props.children,
        ).toBe("abcd1234abcd1234abcd1234abcd1234");
        expect(screen.getByText(settingsCopy.account.recoveryKitTitle)).toBeTruthy();
        expect(connectSpy.mock.calls[0]?.[3]).toMatchObject({
          login: "",
          password: "correct horse battery staple",
        });

        await fireEvent.press(
          screen.getByTestId("settings-sync-recovery-code-confirm-button"),
        );
        await waitFor(() =>
          expect(screen.queryByTestId("settings-sync-account-id-value")).toBeNull(),
        );
        expect(screen.queryByTestId("settings-sync-recovery-code-value")).toBeNull();
      } finally {
        connectSpy.mockRestore();
      }
    });

    it("shows the Account ID message under the login field when the server rejects it", async () => {
      const settingsCopy = getSettingsCopy("en");
      const connectSpy = jest
        .spyOn(backupSyncScreenService, "connectBackupSyncAccount")
        .mockResolvedValue({ ok: false, errorCode: "account_id_invalid" });

      try {
        await renderRegisterScreen();
        await fireEvent.changeText(
          screen.getByTestId("settings-sync-login-input"),
          "not-an-account-id",
        );
        await fireEvent.changeText(
          screen.getByTestId("settings-sync-password-input"),
          "correct horse battery staple",
        );
        await fireEvent.press(screen.getByTestId("settings-sync-login-button"));
        await agreeToDataSharingConsent();

        expect(
          await screen.findByText(settingsCopy.account.errors.accountIdInvalid),
        ).toBeTruthy();
      } finally {
        connectSpy.mockRestore();
      }
    });

    it.each([
      ["before anything is sent", "", "passwordRequired"],
      ["by the server", "typed-secret", "accountIdInvalid"],
    ] as const)(
      "speaks a sign-in refused %s, and the same refusal again",
      async (_name, password, message) => {
        const refusal = getSettingsCopy("en").account.errors[message];
        const connectSpy = jest.spyOn(backupSyncScreenService, "connectBackupSyncAccount");
        if (password) {
          connectSpy.mockResolvedValue({ ok: false, errorCode: "account_id_invalid" });
        }
        const announce = jest
          .spyOn(AccessibilityInfo, "announceForAccessibility")
          .mockImplementation(() => undefined);
        announce.mockClear();
        const timesSpoken = () =>
          announce.mock.calls.filter(([text]) => text === refusal).length;

        try {
          // The consent is given, so nothing stands between the press and the refusal.
          const consent = {
            revision: DATA_SHARING_CONSENT_REVISION,
            givenAt: "2026-05-17T08:00:00.000Z",
          };
          await renderRegisterScreen({
            ...registerPreferences,
            dataSharingConsent: { managed_sync: consent },
          });
          await fireEvent.changeText(
            screen.getByTestId("settings-sync-login-input"),
            "a3f9-0c12-77be-4d01",
          );
          await fireEvent.changeText(
            screen.getByTestId("settings-sync-password-input"),
            password,
          );
          await fireEvent.press(screen.getByTestId("settings-sync-login-button"));
          expect(await screen.findByText(refusal)).toBeTruthy();
          expect(timesSpoken()).toBe(1);

          await fireEvent.press(screen.getByTestId("settings-sync-login-button"));
          await waitFor(() => expect(timesSpoken()).toBe(2));

          const all = JSON.stringify(announce.mock.calls);
          expect(all).not.toContain("typed-secret");
          expect(all).not.toContain("a3f9");
        } finally {
          announce.mockRestore();
          connectSpy.mockRestore();
        }
      },
    );
  });

  it("drives a managed login through the TOTP challenge and finalises the connection", async () => {
    const preparedPreferences = {
      mode: "managed" as const,
      endpointInput: "",
      normalizedEndpoint: "https://sync.ovumcy.cloud",
      deviceLabel: "Pixel 7",
      setupStatus: "local_ready" as const,
      preparedAt: "2026-05-17T08:00:00.000Z",
      lastRemoteGeneration: null,
      lastSyncedAt: null,
      guestSessionExpiresAt: null,
      guestSessionRenewable: false,
      accountId: null,
    };
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(preparedPreferences),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-05-17T08:00:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });

    // `connectBackupSyncAccount` is the controller's entry point for the
    // password step. Returning the totp-challenge branch tells the screen to
    // swap the setup section for the dedicated 6-digit prompt instead of
    // persisting a (non-existent) session token.
    const connectSpy = jest
      .spyOn(backupSyncScreenService, "connectBackupSyncAccount")
      .mockResolvedValue({
        ok: true,
        totpChallengeRequired: true,
        challengeID: "challenge-123",
        challengeExpiresAt: "2026-05-17T08:05:00.000Z",
        accountID: "managed-account-1",
        preferences: preparedPreferences,
        start: { wipeEpoch: 0, establishCount: 0, keyTag: null },
      });

    const connectedPreferences = {
      ...preparedPreferences,
      setupStatus: "connected" as const,
    };
    const completeSpy = jest
      .spyOn(backupSyncScreenService, "completeBackupSyncTOTPChallenge")
      .mockResolvedValue({
        ok: true,
        connected: true,
        state: createLoadedSettingsState(
          {
            lastPeriodStart: "2026-05-01",
            cycleLength: 28,
            periodLength: 5,
            autoPeriodFill: true,
            irregularCycle: false,
            unpredictableCycle: false,
            ageGroup: "",
            usageGoal: "health",
            trackBBT: false,
            temperatureUnit: "c",
            trackCervicalMucus: false,
            hideSexChip: false,
            hideNotes: false,
            languageOverride: "en",
            themeOverride: "light",
            screenCaptureProtectionEnabled: true,
          },
          connectedPreferences,
          true,
          true,
          [],
          {
            values: {
              preset: "all",
              fromDate: "2026-05-01",
              toDate: "2026-05-17",
            },
            availableSummary: {
              totalEntries: 1,
              hasData: true,
              dateFrom: "2026-05-01",
              dateTo: "2026-05-17",
            },
            summary: {
              totalEntries: 1,
              hasData: true,
              dateFrom: "2026-05-01",
              dateTo: "2026-05-17",
            },
            bounds: {
              minDate: "2026-05-01",
              maxDate: "2026-05-17",
            },
          },
          connectedPreferences,
          {
            mode: "managed",
            syncEnabled: true,
            recoverySupported: false,
            pushSupported: false,
            portalSupported: false,
            advancedCloudInsights: false,
            maxDevices: 5,
            maxBlobBytes: 1024,
          },
          {
            ...createEmptySettingsManagedPremiumAccess(),
            planStatus: "active",
          },
        ),
      });

    try {
      await render(
        <BackupSyncScreen
          now={new Date("2026-05-17T08:00:00.000Z")}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );

      await screen.findByTestId("settings-sync-section");

      await fireEvent.changeText(
        screen.getByTestId("settings-sync-login-input"),
        "owner@example.com",
      );
      await fireEvent.changeText(
        screen.getByTestId("settings-sync-password-input"),
        "correct horse battery staple",
      );
      await fireEvent.press(screen.getByTestId("settings-sync-login-button"));
      await agreeToDataSharingConsent();

      // The challenge prompt is rendered once connect returns the deferred
      // result. Until the user submits the code there must be no session
      // token written to the secret store.
      await screen.findByTestId("backup-sync-totp-challenge-submit");
      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId("settings-sync-upload-button")).toBeNull();

      await fireEvent.changeText(
        screen.getByTestId("backup-sync-totp-challenge-code"),
        "123456",
      );
      await fireEvent.press(
        screen.getByTestId("backup-sync-totp-challenge-submit"),
      );

      await waitFor(() => expect(completeSpy).toHaveBeenCalledTimes(1));
      expect(completeSpy.mock.calls[0]?.[3]).toEqual(preparedPreferences);
      expect(completeSpy.mock.calls[0]?.[4]).toEqual({
        challengeID: "challenge-123",
        code: "123456",
        start: { wipeEpoch: 0, establishCount: 0, keyTag: null },
      });

      // After a successful challenge the prompt is gone and the screen
      // transitions to the connected layout.
      await waitFor(() =>
        expect(
          screen.queryByTestId("backup-sync-totp-challenge-submit"),
        ).toBeNull(),
      );
      expect(screen.getByTestId("settings-sync-upload-button")).toBeTruthy();
    } finally {
      connectSpy.mockRestore();
      completeSpy.mockRestore();
    }
  });

  it("clears a TOTP challenge when the server reports it expired and surfaces the localized banner", async () => {
    const preparedPreferences = {
      mode: "managed" as const,
      endpointInput: "",
      normalizedEndpoint: "https://sync.ovumcy.cloud",
      deviceLabel: "Pixel 7",
      setupStatus: "local_ready" as const,
      preparedAt: "2026-05-17T08:00:00.000Z",
      lastRemoteGeneration: null,
      lastSyncedAt: null,
      guestSessionExpiresAt: null,
      guestSessionRenewable: false,
      accountId: null,
    };
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(preparedPreferences),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets({
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-05-17T08:00:00.000Z",
      },
      masterKeyHex: "aa",
      wrappedKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "cc",
        wrappedMasterKeyHex: "dd",
        phraseFingerprintHex: "ee",
      },
      authSessionToken: null,
      managedAuthSessionToken: null,
      managedAuthSessionExpiresAt: null,
      managedRefreshToken: null,
      managedRefreshTokenExpiresAt: null,
    });
    const connectSpy = jest
      .spyOn(backupSyncScreenService, "connectBackupSyncAccount")
      .mockResolvedValue({
        ok: true,
        totpChallengeRequired: true,
        challengeID: "challenge-stale",
        challengeExpiresAt: "2026-05-17T08:05:00.000Z",
        accountID: "managed-account-1",
        preferences: preparedPreferences,
        start: { wipeEpoch: 0, establishCount: 0, keyTag: null },
      });
    const completeSpy = jest
      .spyOn(backupSyncScreenService, "completeBackupSyncTOTPChallenge")
      .mockResolvedValue({
        ok: false,
        errorCode: "totp_challenge_invalid",
      });

    try {
      await render(
        <BackupSyncScreen
          now={new Date("2026-05-17T08:00:00.000Z")}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );

      await screen.findByTestId("settings-sync-section");
      await fireEvent.changeText(
        screen.getByTestId("settings-sync-login-input"),
        "owner@example.com",
      );
      await fireEvent.changeText(
        screen.getByTestId("settings-sync-password-input"),
        "correct horse battery staple",
      );
      await fireEvent.press(screen.getByTestId("settings-sync-login-button"));
      await agreeToDataSharingConsent();

      await screen.findByTestId("backup-sync-totp-challenge-submit");
      await fireEvent.changeText(
        screen.getByTestId("backup-sync-totp-challenge-code"),
        "000000",
      );
      await fireEvent.press(
        screen.getByTestId("backup-sync-totp-challenge-submit"),
      );

      await waitFor(() => expect(completeSpy).toHaveBeenCalledTimes(1));

      // Expired/invalid challenge must drop the prompt and route the owner
      // back to the login form so they re-enter their password.
      await waitFor(
        () =>
          expect(
            screen.queryByTestId("backup-sync-totp-challenge-submit"),
          ).toBeNull(),
        { timeout: 5000 },
      );
      expect(connectSpy).toHaveBeenCalled();
      expect(screen.getByTestId("settings-sync-login-button")).toBeTruthy();
    } finally {
      connectSpy.mockRestore();
      completeSpy.mockRestore();
    }
  });

  // The renewal controls are gone with the managed backend's web-checkout
  // surface. A server that predates that removal still sends billing_management
  // with every flag set: the snapshot must parse and the screen must render no
  // renewal affordance regardless.
  it("renders no manage-renewal row even when the server still sends billing_management", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(createConnectedManagedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets(createConnectedManagedSecrets());
    global.fetch = createManagedBillingFetchMock({
      billing: {
        has_active_plan: true,
        premium_features: { partner_access: false },
        billing_management: {
          can_manage_renewal: true,
          can_cancel_at_period_end: true,
          can_resume_renewal: true,
        },
      },
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await screen.findByTestId("settings-sync-plan-banner");

    expect(screen.queryByTestId("settings-sync-renewal-row")).toBeNull();
    expect(screen.queryByTestId("settings-sync-renewal-cancel-button")).toBeNull();
    expect(screen.queryByTestId("settings-sync-renewal-resume-button")).toBeNull();
  });

  it("states the EU withdrawal and refund terms on the plan step", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(createConnectedManagedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets(createConnectedManagedSecrets());
    global.fetch = createManagedBillingFetchMock({
      billing: {
        has_active_plan: false,
        premium_features: { partner_access: false },
      },
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await screen.findByTestId("settings-sync-plan-banner");

    expect(screen.getByTestId("settings-sync-withdrawal-notice")).toBeTruthy();
    expect(screen.queryByTestId("settings-sync-renewal-row")).toBeNull();
    expect(screen.getByText(/14 days to withdraw/)).toBeTruthy();
  });

  it("renders billing offers in the plan area and persists dismissal", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(createConnectedManagedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets(createConnectedManagedSecrets());
    global.fetch = createManagedBillingFetchMock({
      billing: {
        has_active_plan: true,
        premium_features: {},
        offers: [
          {
            id: "promo-1",
            kind: "subscription_promo",
            audience: ["trial"],
            startsAt: null,
            endsAt: null,
            copy: {
              en: {
                title: "Yearly saves 20%",
                body: "Switch to the yearly plan.",
                cta: "See plans",
              },
            },
            action: {
              type: "play_checkout",
              productId: "premium",
              basePlanId: "yearly",
            },
          },
        ],
      },
    });

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-offer-promo-1");
    expect(screen.getByTestId("settings-sync-offer-promo-1-title").props.children).toBe(
      "Yearly saves 20%",
    );
    // play_checkout stays inert until Play Billing lands.
    expect(
      screen.getByTestId("settings-sync-offer-promo-1-cta").props
        .accessibilityState,
    ).toEqual(expect.objectContaining({ disabled: true }));

    await fireEvent.press(screen.getByTestId("settings-sync-offer-promo-1-dismiss"));

    await waitFor(() =>
      expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          dismissedOfferIDs: ["promo-1"],
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("settings-sync-offer-promo-1")).toBeNull(),
    );
  });

  it("shows a distinct subscription-warning dialog for an active managed subscription, and a dismissal keeps the account untouched", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(createConnectedManagedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets(createConnectedManagedSecrets());
    global.fetch = createManagedDeletionFetchMock({
      billing: {
        has_active_plan: true,
        premium_features: {},
        active_subscription: {
          status: "active",
          current_period_ends_at: "2026-04-20T00:00:00.000Z",
          cancel_at_period_end: false,
        },
      },
    });
    const settingsCopy = getSettingsCopy("en");
    // Accept the standard destructive confirm, then dismiss the distinct
    // subscription warning that follows it.
    mockOpenConfirmation.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(screen.getByTestId("settings-sync-delete-account-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(2));
    expect(mockOpenConfirmation).toHaveBeenNthCalledWith(
      1,
      settingsCopy.account.deleteAccountPrompt,
      settingsCopy.account.deleteAccountAccept,
      settingsCopy.common.cancelAction,
    );
    expect(mockOpenConfirmation).toHaveBeenNthCalledWith(
      2,
      `${settingsCopy.account.deleteAccountSubscriptionWarningTitle}\n\n${settingsCopy.account.deleteAccountSubscriptionWarningMessage}`,
      settingsCopy.account.deleteAccountSubscriptionWarningAccept,
      settingsCopy.common.cancelAction,
    );

    // A dismissal is the safe answer, exactly like every other destructive
    // confirm in this screen: nothing about the account is touched.
    expect(storage.clearAllLocalData).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    await expect(syncSecretStore.readSyncSecrets()).resolves.not.toBeNull();
  });

  it("proceeds with the destructive deletion only once both the standard confirm and the subscription warning are explicitly accepted", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(createConnectedManagedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets(createConnectedManagedSecrets());
    global.fetch = createManagedDeletionFetchMock({
      billing: {
        has_active_plan: true,
        premium_features: {},
        active_subscription: {
          status: "active",
          current_period_ends_at: "2026-04-20T00:00:00.000Z",
          cancel_at_period_end: false,
        },
      },
    });
    mockOpenConfirmation.mockResolvedValue(true);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(screen.getByTestId("settings-sync-delete-account-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(2));
    const deletionStep = screen.getByTestId("settings-sync-actions-step");
    expect(
      await within(deletionStep).findByTestId("sync-delete-account-stepup-password"),
    ).toBeTruthy();
    expect(
      within(deletionStep).getByTestId("settings-sync-delete-account-button"),
    ).toBeTruthy();
    await confirmDeletionWithPassword("very secure password 12345");
    await waitFor(() =>
      expect(storage.clearAllLocalData).toHaveBeenCalledTimes(1),
    );
    const deleteCall = jest
      .mocked(global.fetch)
      .mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(deleteCall?.[1]?.body).toBe("{}");
    expect(new Headers(deleteCall?.[1]?.headers).has("Ovumcy-Proof")).toBe(true);
    expect(mockReplace).toHaveBeenCalledWith(
      expect.stringContaining("/onboarding?reset="),
    );
    await expect(syncSecretStore.readSyncSecrets()).resolves.toBeNull();
  });

  it("shows the subscription warning for a Google Play intro-offer trial, which converts to a paid plan in the store", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(createConnectedManagedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets(createConnectedManagedSecrets());
    global.fetch = createManagedDeletionFetchMock({
      billing: {
        has_active_plan: true,
        premium_features: {},
        active_subscription: {
          status: "trialing",
          source: "google_play",
          current_period_ends_at: "2026-04-20T00:00:00.000Z",
          cancel_at_period_end: false,
        },
      },
    });
    mockOpenConfirmation.mockResolvedValue(false);
    mockOpenConfirmation.mockResolvedValueOnce(true);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(screen.getByTestId("settings-sync-delete-account-button"));

    await waitFor(() => expect(mockOpenConfirmation).toHaveBeenCalledTimes(2));
    const account = getSettingsCopy("en").account;
    expect(mockOpenConfirmation).toHaveBeenLastCalledWith(
      `${account.deleteAccountSubscriptionWarningTitle}\n\n${account.deleteAccountSubscriptionWarningMessage}`,
      account.deleteAccountSubscriptionWarningAccept,
      expect.any(String),
    );
    expect(storage.clearAllLocalData).not.toHaveBeenCalled();
  });

  it("skips the subscription warning for the server-granted signup trial (no store billing to cancel) and deletes after the single confirm", async () => {
    const storage = createSettingsStorageMock({
      readSyncPreferencesRecord: jest
        .fn()
        .mockResolvedValue(createConnectedManagedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock();
    await syncSecretStore.writeSyncSecrets(createConnectedManagedSecrets());
    global.fetch = createManagedDeletionFetchMock({
      billing: {
        has_active_plan: true,
        premium_features: {},
        active_subscription: {
          status: "trialing",
          source: "trial",
          current_period_ends_at: "2026-04-20T00:00:00.000Z",
          cancel_at_period_end: false,
        },
      },
    });
    const settingsCopy = getSettingsCopy("en");
    mockOpenConfirmation.mockResolvedValue(true);

    await render(
      <BackupSyncScreen
        now={new Date(2026, 2, 20)}
        storage={storage}
        syncSecretStore={syncSecretStore}
      />,
    );

    await screen.findByTestId("settings-sync-section");
    await fireEvent.press(screen.getByTestId("settings-sync-delete-account-button"));
    await confirmDeletionWithPassword("very secure password 12345");

    await waitFor(() =>
      expect(storage.clearAllLocalData).toHaveBeenCalledTimes(1),
    );
    // Only the standard destructive confirm shows for the signup trial: it
    // carries no payment method, so the second warning never appears.
    expect(mockOpenConfirmation).toHaveBeenCalledTimes(1);
    expect(mockOpenConfirmation).toHaveBeenCalledWith(
      settingsCopy.account.deleteAccountPrompt,
      settingsCopy.account.deleteAccountAccept,
      settingsCopy.common.cancelAction,
    );
    expect(mockReplace).toHaveBeenCalledWith(
      expect.stringContaining("/onboarding?reset="),
    );
  });

  describe("guest account upgrade (ovumcy-app#118)", () => {
    const partnerCopy = getPartnerCopy("en");

    function createGuestSecrets() {
      return {
        device: {
          deviceID: "guest-device-1",
          deviceLabel: "",
          createdAt: "2026-04-05T08:00:00.000Z",
        },
        masterKeyHex: "aa",
        wrappedKey: {
          algorithm: "xchacha20poly1305" as const,
          kdf: "bip39_seed_hkdf_sha256" as const,
          mnemonicWordCount: 12 as const,
          wrapNonceHex: "cc",
          wrappedMasterKeyHex: "dd",
          phraseFingerprintHex: "ee",
        },
        authSessionToken: null,
        managedAuthSessionToken: "guest-session-1",
        managedAuthSessionExpiresAt: null,
        managedRefreshToken: null,
        managedRefreshTokenExpiresAt: null,
      };
    }

    // Fetch mock for the initial focus-load only (getSession, billing,
    // partner access) — matches the "does not bounce a guest back to
    // onboarding" fixture above. Each test that submits the upgrade form
    // swaps global.fetch to a dedicated mock of the submit path's calls:
    // POST /account/upgrade, plus GET /auth/session on account_not_guest.
    function createGuestLoadFetchMock(guestSessionExpiresAt: string): typeof fetch {
      return jest.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/auth/session")) {
          return createJSONResponse({
            account_id: "guest-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: guestSessionExpiresAt,
            sync_entitlement: {
              sync_allowed: false,
              source: "guest_partner",
              updated_at: "2026-04-05T08:00:00.000Z",
              effective_at: "2026-04-05T08:00:00.000Z",
              explanation: "guest partner",
            },
          });
        }
        if (url.includes("/account/billing")) {
          return createJSONResponse({
            has_active_plan: false,
            premium_features: {
              advanced_fertility: false,
              advanced_insights: false,
              doctor_pdf: false,
              extended_reports: false,
              partner_access: false,
              reminders: false,
            },
          });
        }
        if (url.includes("/account/partner/access")) {
          return createJSONResponse({
            owned: { invites: [], grants: [] },
            shared_with_me: [
              {
                id: "grant-9",
                owner_account_id: "owner-1",
                partner_account_id: "guest-account-1",
                access_level: "full",
                source_invite_id: "invite-9",
                accepted_at: "2026-04-05T08:00:00.000Z",
                last_seen_at: "2026-04-05T08:00:00.000Z",
                created_at: "2026-04-05T08:00:00.000Z",
                updated_at: "2026-04-05T08:00:00.000Z",
              },
            ],
          });
        }
        throw new Error(`Unexpected fetch in test: ${url}`);
      }) as typeof fetch;
    }

    async function renderGuestScreen(options: {
      guestSessionExpiresAt: string;
      now?: Date;
    }) {
      const storage = createSettingsStorageMock({
        readBootstrapState: jest.fn().mockResolvedValue({
          hasCompletedOnboarding: false,
          profileVersion: 2,
          incompleteOnboardingStep: null,
        }),
        readSyncPreferencesRecord: jest.fn().mockResolvedValue({
          ...createDefaultSyncPreferencesRecord(),
          mode: "managed",
          setupStatus: "connected",
          guestSessionExpiresAt: options.guestSessionExpiresAt,
        }),
      });
      const syncSecretStore = createSyncSecretStoreMock();
      await syncSecretStore.writeSyncSecrets(createGuestSecrets());
      global.fetch = createGuestLoadFetchMock(options.guestSessionExpiresAt);

      await render(
        <BackupSyncScreen
          now={options.now ?? new Date(2026, 3, 5)}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );
      await screen.findByTestId("backup-sync-guest-upgrade-cta");
      return { storage, syncSecretStore };
    }

    it("shows the Keep-your-access CTA immediately for a guest session, with no Advanced tap needed", async () => {
      await renderGuestScreen({ guestSessionExpiresAt: "2026-05-05T08:00:00.000Z" });
      // Immediately visible with no invite token buffered and "Advanced"
      // never tapped — proving this CTA does NOT ride the same
      // advancedOpen/hasShownPartnerSectionForToken gate
      // SettingsPartnerAccessSection sits behind (that section stays
      // collapsed here, confirming the two are independent).
      expect(screen.queryByTestId("settings-partner-section")).toBeNull();
    });

    it("never shows the Keep-your-access CTA for a full (non-guest) managed session", async () => {
      const ownerStorage = createSettingsStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(
          createConnectedManagedPreferences(),
        ),
      });
      const ownerSecretStore = createSyncSecretStoreMock();
      await ownerSecretStore.writeSyncSecrets(createConnectedManagedSecrets());
      global.fetch = createManagedBillingFetchMock({
        billing: {
          has_active_plan: true,
          premium_features: {
            advanced_fertility: true,
            advanced_insights: true,
            doctor_pdf: true,
            extended_reports: true,
            partner_access: true,
            reminders: true,
          },
        },
      });

      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 20)}
          storage={ownerStorage}
          syncSecretStore={ownerSecretStore}
        />,
      );
      await screen.findByTestId("settings-sync-section");
      expect(screen.queryByTestId("backup-sync-guest-upgrade-cta")).toBeNull();
    });

    it("gates the form behind device security, and shows the unavailable message when the gate fails", async () => {
      await renderGuestScreen({ guestSessionExpiresAt: "2026-05-05T08:00:00.000Z" });

      mockRequestSensitiveActionChallenge.mockResolvedValueOnce({
        ok: false,
        reason: "unavailable",
      });
      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-cta"));

      await waitFor(() =>
        expect(mockRequestSensitiveActionChallenge).toHaveBeenCalledWith(
          partnerCopy.guestUpgrade.deviceAuthPrompt,
        ),
      );
      expect(screen.queryByTestId("backup-sync-guest-upgrade-form-modal")).toBeNull();
      expect(
        await screen.findByText(partnerCopy.guestUpgrade.errors.deviceAuthUnavailable),
      ).toBeTruthy();

      // A second tap that passes the gate opens the form.
      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-cta"));
      await screen.findByTestId("backup-sync-guest-upgrade-form-modal");
    });

    it("validates the password before submitting, with no network call and no email field", async () => {
      await renderGuestScreen({ guestSessionExpiresAt: "2026-05-05T08:00:00.000Z" });
      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-cta"));
      await screen.findByTestId("backup-sync-guest-upgrade-form-modal");
      expect(screen.queryByTestId("backup-sync-guest-upgrade-email-input")).toBeNull();

      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as unknown as typeof fetch;

      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-submit-button"));
      expect(
        await screen.findByText(partnerCopy.guestUpgrade.errors.passwordRequired),
      ).toBeTruthy();

      await fireEvent.changeText(
        screen.getByTestId("backup-sync-guest-upgrade-password-input"),
        "short",
      );
      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-submit-button"));
      expect(
        await screen.findByText(partnerCopy.guestUpgrade.errors.newPassword.password_too_short),
      ).toBeTruthy();

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("on success shows the one-time recovery code, keeps it through a system back, hides it on acknowledgement, and the CTA disappears", async () => {
      await renderGuestScreen({ guestSessionExpiresAt: "2026-05-05T08:00:00.000Z" });
      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-cta"));
      await screen.findByTestId("backup-sync-guest-upgrade-form-modal");

      await fireEvent.changeText(
        screen.getByTestId("backup-sync-guest-upgrade-password-input"),
        "very secure password 12345",
      );

      global.fetch = jest.fn().mockResolvedValueOnce(
        createJSONResponse({
          account_id: "guest-account-1",
          login: "a3f9-0c12-77be-4d01",
          recovery_code: "fresh1234fresh1234fresh1234fresh",
        }),
      ) as unknown as typeof fetch;
      putFirstStepsInFrontOfFetch();

      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-submit-button"));

      const codeNode = await screen.findByTestId(
        "backup-sync-guest-upgrade-recovery-code-value",
      );
      expect(codeNode.props.children).toBe("fresh1234fresh1234fresh1234fresh");
      expect(codeNode.props.selectable).toBe(false);
      const accountIdNode = screen.getByTestId(
        "backup-sync-guest-upgrade-account-id-value",
      );
      expect(accountIdNode.props.selectable).toBe(false);
      expect(accountIdNode.props.children).toBe("a3f9-0c12-77be-4d01");
      // The form itself is gone once the reveal is up.
      expect(screen.queryByTestId("backup-sync-guest-upgrade-form-modal")).toBeNull();
      // The CTA/nudge card is gone too — the account is no longer a guest —
      // but the reveal must stay visible regardless (see GuestUpgradeSection).
      expect(screen.queryByTestId("backup-sync-guest-upgrade-cta")).toBeNull();

      const upgradeCall = (global.fetch as jest.Mock).mock.calls[1];
      expect(String(upgradeCall[0])).toContain("/account/upgrade");
      const upgradeBody = JSON.parse(String(upgradeCall[1]?.body));
      expect(upgradeBody).toEqual({
        login: DRAWN_ACCOUNT_ID,
        ticket: TICKET,
        registration_record: expect.any(String),
      });
      expect((upgradeCall[1]?.headers as Headers).get("Authorization")).toBe(
        "Bearer guest-session-1",
      );

      // The system back gesture is not an acknowledgement: the only copy stays.
      const codeModal = screen.container
        .queryAll((node) => node.type === "Modal")
        .find((modal) => modal.props.visible);
      await act(() => {
        codeModal?.props.onRequestClose();
      });
      expect(
        screen.getByTestId("backup-sync-guest-upgrade-recovery-code-modal"),
      ).toBeTruthy();

      await fireEvent.press(
        screen.getByTestId("backup-sync-guest-upgrade-recovery-code-confirm-button"),
      );
      await waitFor(() =>
        expect(
          screen.queryByTestId("backup-sync-guest-upgrade-recovery-code-modal"),
        ).toBeNull(),
      );
    });

    it("hides the CTA on account_not_guest without leaving the form open", async () => {
      await renderGuestScreen({ guestSessionExpiresAt: "2026-05-05T08:00:00.000Z" });
      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-cta"));
      await screen.findByTestId("backup-sync-guest-upgrade-form-modal");

      await fireEvent.changeText(
        screen.getByTestId("backup-sync-guest-upgrade-password-input"),
        "very secure password 12345",
      );

      // account_not_guest reads the session to bind the device to its account.
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(createJSONResponse({ error: "account_not_guest" }, 409))
        .mockResolvedValueOnce(
          createJSONResponse({
            account_id: "guest-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-05-05T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: false,
              source: "none",
              updated_at: "2026-04-05T08:00:00.000Z",
              effective_at: "2026-04-05T08:00:00.000Z",
              explanation: "upgraded",
            },
          }),
        ) as unknown as typeof fetch;
      putFirstStepsInFrontOfFetch();

      await fireEvent.press(screen.getByTestId("backup-sync-guest-upgrade-submit-button"));

      await waitFor(
        () =>
          expect(screen.queryByTestId("backup-sync-guest-upgrade-cta")).toBeNull(),
        { timeout: 5000 },
      );
      expect(screen.queryByTestId("backup-sync-guest-upgrade-form-modal")).toBeNull();
      expect(
        screen.queryByTestId("backup-sync-guest-upgrade-recovery-code-modal"),
      ).toBeNull();
    });

    it("shows the expiry nudge when the guest session is close to expiring, and not when it is far out", async () => {
      // now = 2026-04-05T12:00:00.000Z, expires = 2026-04-08T00:00:00.000Z:
      // 2.5 days remaining rounds up to 3 — inside the 7-day nudge window.
      await renderGuestScreen({
        guestSessionExpiresAt: "2026-04-08T00:00:00.000Z",
        now: new Date("2026-04-05T12:00:00.000Z"),
      });
      expect(
        await screen.findByText(partnerCopy.guestUpgrade.nudgeMessage(3)),
      ).toBeTruthy();
    });

    it("does not show the expiry nudge when the guest session is not close to expiring", async () => {
      await renderGuestScreen({
        guestSessionExpiresAt: "2026-06-05T00:00:00.000Z",
        now: new Date("2026-04-05T12:00:00.000Z"),
      });
      expect(screen.queryByTestId("backup-sync-guest-upgrade-nudge")).toBeNull();
    });
  });

  // Trust-model gap found incidentally during the #118 guest-upgrade work
  // (predates it): docs/sync-trust-model.md's "Guest Partner Access" section
  // states "Guests never see a recovery phrase." Guest accept
  // (persistGuestPartnerSession) silently generates local sync secrets so
  // state.hasStoredSyncSecrets is true for a guest, which used to make the
  // local-step "Create a new recovery phrase" affordance in
  // SettingsSyncSetupSection render for a guest exactly like it does for an
  // owner -- reachable end-to-end through the same confirm + device-auth
  // gate, ending in a REAL freshly generated phrase in the reveal modal.
  describe("guest local-step recovery-phrase regenerate gap (docs/sync-trust-model.md Guest Partner Access)", () => {
    function createGuestSecretsWithMasterKey() {
      return {
        device: {
          deviceID: "guest-device-1",
          deviceLabel: "",
          createdAt: "2026-04-05T08:00:00.000Z",
        },
        masterKeyHex: "aa",
        wrappedKey: {
          algorithm: "xchacha20poly1305" as const,
          kdf: "bip39_seed_hkdf_sha256" as const,
          mnemonicWordCount: 12 as const,
          wrapNonceHex: "cc",
          wrappedMasterKeyHex: "dd",
          phraseFingerprintHex: "ee",
        },
        authSessionToken: null,
        managedAuthSessionToken: "guest-session-1",
        managedAuthSessionExpiresAt: null,
        managedRefreshToken: null,
        managedRefreshTokenExpiresAt: null,
      };
    }

    function createGuestRegenerateFetchMock(): typeof fetch {
      return jest.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/auth/session")) {
          return createJSONResponse({
            account_id: "guest-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-05-05T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: false,
              source: "guest_partner",
              updated_at: "2026-04-05T08:00:00.000Z",
              effective_at: "2026-04-05T08:00:00.000Z",
              explanation: "guest partner",
            },
          });
        }
        if (url.includes("/account/billing")) {
          return createJSONResponse({
            has_active_plan: false,
            premium_features: {
              advanced_fertility: false,
              advanced_insights: false,
              doctor_pdf: false,
              extended_reports: false,
              partner_access: false,
              reminders: false,
            },
          });
        }
        if (url.includes("/account/partner/access")) {
          return createJSONResponse({
            owned: { invites: [], grants: [] },
            shared_with_me: [],
          });
        }
        throw new Error(`Unexpected fetch in test: ${url}`);
      }) as typeof fetch;
    }

    async function renderGuestScreenForRegenerate() {
      const storage = createSettingsStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue({
          ...createDefaultSyncPreferencesRecord(),
          mode: "managed",
          deviceLabel: "Pixel 7",
          setupStatus: "connected",
          guestSessionExpiresAt: "2026-05-05T08:00:00.000Z",
        }),
      });
      const syncSecretStore = createSyncSecretStoreMock();
      await syncSecretStore.writeSyncSecrets(createGuestSecretsWithMasterKey());
      global.fetch = createGuestRegenerateFetchMock();

      await render(
        <BackupSyncScreen
          now={new Date(2026, 3, 5)}
          storage={storage}
          syncSecretStore={syncSecretStore}
        />,
      );
      await screen.findByTestId("settings-sync-section");
      return { storage, syncSecretStore };
    }

    it("hides the local-step regenerate affordance for a guest session, leaving the rest of that step intact", async () => {
      await renderGuestScreenForRegenerate();

      // The affordance that would mint and reveal a NEW, real recovery
      // phrase must be gone for a guest...
      expect(screen.queryByTestId("settings-sync-prepare-button")).toBeNull();
      // ...but this is a targeted hide, not a wholesale collapse of the
      // step: local secrets already exist (silently, from guest accept), so
      // step 1 still legitimately shows done, and the generic notice text
      // (which never mentions the button) still renders.
      expect(
        (await screen.findAllByTestId("settings-sync-step-done")).length,
      ).toBeGreaterThan(0);
      expect(
        screen.getByText(
          "This screen shows the recovery phrase only when you prepare or recreate local sync keys.",
        ),
      ).toBeTruthy();
      // No path to the reveal modal exists either.
      expect(screen.queryByTestId("settings-sync-recovery-phrase")).toBeNull();
    });

    it("lets a connected non-guest managed owner change the phrase through Ovumcy Cloud, revealed only after the 200 (owner path)", async () => {
      clearPendingManagedRecoveryRotation();
      const rotationCopy = selectManagedRecoveryRotationCopy("en");
      // Keeps the consent the dialog records, so the submit-time check reads it back.
      let ownerPreferences: Partial<SyncPreferencesRecord> =
        createConnectedManagedPreferences();
      const ownerStorage = createSettingsStorageMock({
        readSyncPreferencesRecord: jest.fn().mockImplementation(async () => ownerPreferences),
        writeSyncPreferencesRecord: jest.fn(async (record, options) => {
          ownerPreferences = {
            ...record,
            dataSharingConsent:
              options?.dataSharingConsent ?? ownerPreferences.dataSharingConsent,
          };
        }),
      });
      const prepared = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-03-19T08:15:00.000Z"),
      );
      const ownerSecretStore = createSyncSecretStoreMock();
      await ownerSecretStore.writeSyncSecrets({
        ...createConnectedManagedSecrets(),
        masterKeyHex: prepared.record.masterKeyHex,
        wrappedKey: prepared.record.wrappedKey,
      });
      const billingFetch = createManagedBillingFetchMock({
        billing: {
          has_active_plan: true,
          premium_features: {
            advanced_fertility: true,
            advanced_insights: true,
            doctor_pdf: true,
            extended_reports: true,
            partner_access: true,
            reminders: true,
          },
        },
      });
      const rotationBodies: unknown[] = [];
      global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("/account/recovery-key")) {
          rotationBodies.push(JSON.parse(String(init?.body)));
          return createJSONResponse({ status: "recovery_key_replaced" });
        }
        return billingFetch(input, init);
      }) as typeof fetch;
      putFirstStepsInFrontOfFetch("owner password 12345");
      mockOpenConfirmation.mockResolvedValue(true);
      mockRequestSensitiveActionChallenge.mockResolvedValue({ ok: true });

      await render(
        <BackupSyncScreen
          now={new Date(2026, 2, 20)}
          storage={ownerStorage}
          syncSecretStore={ownerSecretStore}
        />,
      );
      await screen.findByTestId("settings-sync-section");

      await fireEvent.press(screen.getByTestId("settings-sync-prepare-button"));

      await waitFor(() =>
        expect(mockOpenConfirmation).toHaveBeenCalledWith(
          rotationCopy.confirmPrompt,
          rotationCopy.confirmAccept,
          getSettingsCopy("en").common.cancelAction,
        ),
      );
      await waitFor(() =>
        expect(mockRequestSensitiveActionChallenge).toHaveBeenCalledWith(
          rotationCopy.deviceAuthPrompt,
        ),
      );
      await screen.findByTestId("data-sharing-consent-dialog");
      expect(screen.queryByTestId("sync-recovery-rotation-stepup-password")).toBeNull();
      expect(rotationBodies).toHaveLength(0);
      await agreeToDataSharingConsent();
      const password = await screen.findByTestId("sync-recovery-rotation-stepup-password");
      const localStep = screen.getByTestId("settings-sync-local-step");
      expect(
        within(localStep).getByTestId("sync-recovery-rotation-stepup-password"),
      ).toBeTruthy();
      expect(
        within(localStep).getByTestId("settings-sync-prepare-button"),
      ).toBeTruthy();
      expect(screen.queryByTestId("settings-sync-recovery-phrase")).toBeNull();
      expect(rotationBodies).toHaveLength(0);
      const candidate = screen.getByTestId("sync-recovery-rotation-stepup-candidate-phrase")
        .props.children as string;

      await fireEvent.changeText(password, "owner password 12345");
      await fireEvent.press(screen.getByTestId("sync-recovery-rotation-stepup-confirm"));
      expect(rotationBodies).toHaveLength(0);
      await fireEvent.press(screen.getByTestId("sync-recovery-rotation-stepup-candidate-ack"));
      await fireEvent.press(screen.getByTestId("sync-recovery-rotation-stepup-confirm"));

      await waitFor(() =>
        expect(screen.getByTestId("settings-sync-recovery-phrase").props.children)
          .toEqual(expect.any(String)),
      );
      const phrase = screen.getByTestId("settings-sync-recovery-phrase")
        .props.children as string;
      expect(phrase.split(" ")).toHaveLength(12);
      expect(phrase).toBe(candidate);
      expect(rotationBodies).toEqual([
        {
          recovery_key_package: expect.any(Object),
          expected_phrase_fingerprint_hex: expect.any(String),
        },
      ]);
      const stored = await ownerSecretStore.readSyncSecrets();
      expect(unwrapMasterKeyWithRecoveryPhrase(phrase, stored!.wrappedKey)).toBe(
        prepared.record.masterKeyHex,
      );
    });
  });
});

function createConnectedManagedPreferences() {
  return {
    mode: "managed" as const,
    endpointInput: "",
    normalizedEndpoint: "https://sync.ovumcy.cloud",
    deviceLabel: "Pixel 7",
    setupStatus: "connected" as const,
    preparedAt: "2026-03-19T08:15:00.000Z",
    lastRemoteGeneration: 12,
    lastSyncedAt: "2026-03-19T09:00:00.000Z",
  };
}

function createConnectedManagedSecrets() {
  return {
    device: {
      deviceID: "device-1",
      deviceLabel: "Pixel 7",
      createdAt: "2026-03-19T08:15:00.000Z",
    },
    masterKeyHex: "aa",
    wrappedKey: {
      algorithm: "xchacha20poly1305" as const,
      kdf: "bip39_seed_hkdf_sha256" as const,
      mnemonicWordCount: 12 as const,
      wrapNonceHex: "cc",
      wrappedMasterKeyHex: "dd",
      phraseFingerprintHex: "ee",
    },
    authSessionToken: null,
    managedAuthSessionToken: "managed-session-1",
    managedAuthSessionExpiresAt: null,
    managedRefreshToken: null,
    managedRefreshTokenExpiresAt: null,
  };
}

function createManagedBillingFetchMock(options: {
  billing: Record<string, unknown>;
}): typeof fetch {
  return jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/auth/session")) {
      return createJSONResponse({
        account_id: "managed-account-1",
        login: "a3f9-0c12-77be-4d01",
        session_expires_at: "2026-03-21T08:00:00.000Z",
        sync_entitlement: {
          sync_allowed: true,
          source: "billing_subscription",
          updated_at: "2026-03-20T08:05:00.000Z",
          effective_at: "2026-03-20T08:05:00.000Z",
          explanation: "plan active",
        },
      });
    }
    if (url.includes("/account/billing")) {
      return createJSONResponse(options.billing);
    }
    if (url.includes("/account/partner/access")) {
      return createJSONResponse({
        owned: { invites: [], grants: [] },
        shared_with_me: [],
      });
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  }) as unknown as typeof fetch;
}

// createManagedDeletionFetchMock extends the createManagedBillingFetchMock
// fixture with the DELETE /account endpoint the "Delete account" flow calls
// once both confirms are accepted, so account-deletion tests can exercise
// the real ManagedCloudAPIClient instead of injecting a factory mock.
async function confirmDeletionWithPassword(password: string) {
  await fireEvent.changeText(
    await screen.findByTestId("sync-delete-account-stepup-password"),
    password,
  );
  expect(screen.queryByTestId("sync-delete-account-stepup-code")).toBeNull();
  putFirstStepsInFrontOfFetch(password);
  await fireEvent.press(screen.getByTestId("sync-delete-account-stepup-confirm"));
}

function createManagedDeletionFetchMock(options: {
  billing: Record<string, unknown>;
}): typeof fetch {
  return jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (method === "DELETE" && url.endsWith("/account")) {
      return createJSONResponse({ status: "account_deleted" });
    }
    if (url.includes("/auth/session")) {
      return createJSONResponse({
        account_id: "managed-account-1",
        login: "a3f9-0c12-77be-4d01",
        session_expires_at: "2026-03-21T08:00:00.000Z",
        sync_entitlement: {
          sync_allowed: true,
          source: "billing_subscription",
          updated_at: "2026-03-20T08:05:00.000Z",
          effective_at: "2026-03-20T08:05:00.000Z",
          explanation: "plan active",
        },
      });
    }
    if (url.includes("/account/billing")) {
      return createJSONResponse(options.billing);
    }
    if (url.includes("/account/partner/access")) {
      return createJSONResponse({
        owned: { invites: [], grants: [] },
        shared_with_me: [],
      });
    }
    throw new Error(`Unexpected fetch in test: ${method} ${url}`);
  }) as unknown as typeof fetch;
}
