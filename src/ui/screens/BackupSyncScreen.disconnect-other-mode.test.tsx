import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";

import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import { createSyncSecretsRecord } from "../../security/sync-crypto";
import { buildSettingsViewData } from "../../services/settings-view-service";
import type { SyncPreferencesWriteOptions } from "../../storage/local/storage-contract";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "../../sync/sync-contract";
import { createSettingsStorageMock } from "../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { answerFirstSteps, createOpaqueServer } from "../../test/opaque-server";
import { openConfirmation } from "../confirm/open-confirmation";
import { BackupSyncScreen } from "./BackupSyncScreen";

const mockUseEffect = React.useEffect;
const mockRouter = {
  back: jest.fn(),
  dismissTo: jest.fn(),
  push: jest.fn(),
  replace: jest.fn(),
};
let mockPreventRemove = false;

jest.mock("../../security/platform-scrypt", () => ({
  scryptBytes: jest.requireActual("../../test/opaque-server").stretchForTest,
}));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockUseEffect(effect, [effect]);
  },
  useLocalSearchParams: () => ({}),
  useRouter: () => mockRouter,
}));

jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ dispatch: jest.fn() }),
  usePreventRemove: (preventRemove: boolean) => {
    mockPreventRemove = preventRemove;
  },
}));

jest.mock("../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
  openLeaveConfirmation: jest.fn(),
}));

jest.mock("../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
}));

jest.mock("./backup-sync/useBackupSyncPendingReset", () => ({
  useBackupSyncPendingReset: jest.fn(() => null),
}));

// The first render of the whole screen is slow on a loaded runner.
jest.setTimeout(30000);

const NOW = new Date("2026-12-26T10:00:00.000Z");
const LATER = "2027-01-26T10:00:00.000Z";
const HOME_SERVER = "https://192.168.1.20:8080";
const OTHER_SERVER = "https://192.168.1.30:8080";
const account = buildSettingsViewData(NOW, "en").account;
const originalFetch = global.fetch;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function homeCapabilities() {
  return json({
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

// The database half of the storage: what one screen writes the next one reads.
function statefulStorage(initial: Partial<SyncPreferencesRecord>) {
  let stored: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    deviceLabel: "Pixel 7",
    preparedAt: "2026-12-20T10:00:00.000Z",
    ...initial,
  };
  const storage = createSettingsStorageMock({
    readSyncPreferencesRecord: jest.fn(async () => ({ ...stored })),
    writeSyncPreferencesRecord: jest.fn(
      async (next: SyncPreferencesRecord, options?: SyncPreferencesWriteOptions) => {
        const consent = options?.dataSharingConsent ?? stored.dataSharingConsent;
        stored = { ...next, ...(consent ? { dataSharingConsent: consent } : {}) };
      },
    ),
  });
  return { storage, readStored: () => stored };
}

function secretsWith(session: Partial<SyncSecretsRecord>): SyncSecretsRecord {
  return { ...createSyncSecretsRecord("Pixel 7", NOW).record, ...session };
}

type Call = { method: string; url: string };

function installFetch(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const servers = async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { method: init?.method ?? "GET", url: String(input) };
    calls.push(call);
    return answer(call);
  };
  global.fetch = jest.fn(
    answerFirstSteps(servers, createOpaqueServer("made-up password")),
  ) as unknown as typeof fetch;
  return calls;
}

const signOuts = (calls: Call[]) =>
  calls.filter((call) => call.method === "DELETE" && call.url.endsWith("/auth/session"));

// Lets a late answer run to its end, whatever it does with it.
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

async function press(testID: string) {
  await fireEvent.press(await screen.findByTestId(testID));
}

async function signIn(login: string) {
  await fireEvent.changeText(await screen.findByTestId("settings-sync-login-input"), login);
  await fireEvent.changeText(
    screen.getByTestId("settings-sync-password-input"),
    "made-up password",
  );
  await press("settings-sync-login-button");
  await press("data-sharing-consent-agree");
}

beforeEach(() => {
  jest.mocked(openConfirmation).mockReset().mockResolvedValue(true);
  jest.mocked(requestSensitiveActionChallenge).mockReset().mockResolvedValue({ ok: true });
});

afterEach(() => {
  global.fetch = originalFetch;
});

describe("disconnect after the connection changed mode", () => {
  const chooseOtherServer = async () => {
    await fireEvent.changeText(
      await screen.findByTestId("settings-sync-endpoint-input"),
      OTHER_SERVER,
    );
  };

  it.each([
    ["Ovumcy Cloud", () => press("settings-sync-mode-managed"), {}],
    ["another own server", chooseOtherServer, {}],
    [
      "another own server beside a held cloud session",
      chooseOtherServer,
      { managedAuthSessionToken: "made-up-cloud" },
    ],
  ])("offers no disconnect once the keys were recreated for %s", async (_name, choose, held) => {
    const { storage } = statefulStorage({
      mode: "self_hosted",
      endpointInput: HOME_SERVER,
      normalizedEndpoint: HOME_SERVER,
      setupStatus: "connected",
    });
    const syncSecretStore = createSyncSecretStoreMock(
      secretsWith({
        authSessionToken: "made-up-home",
        authSessionBaseURL: HOME_SERVER,
        ...held,
      }),
    );
    const calls = installFetch((call) =>
      call.url.endsWith("/sync/capabilities") ? homeCapabilities() : json({}),
    );

    await render(
      <BackupSyncScreen now={NOW} storage={storage} syncSecretStore={syncSecretStore} />,
    );
    await screen.findByTestId("settings-sync-disconnect-button");
    await choose();
    await press("settings-sync-prepare-button");
    await press("settings-sync-recovery-modal-confirm-button");

    // The home session went with the old keys, so the screen shows none.
    await waitFor(() =>
      expect(screen.queryByTestId("settings-sync-disconnect-button")).toBeNull(),
    );
    expect(screen.getByTestId("settings-sync-login-button")).toBeTruthy();
    expect(screen.queryByText(account.status.disconnected)).toBeNull();
    expect((await syncSecretStore.readSyncSecrets())?.authSessionToken).toBeNull();
    expect(signOuts(calls)).toHaveLength(0);
  });

  it("offers the sign-in form, and neither Disconnect nor Delete account, when only the cloud's session is held", async () => {
    const { storage } = statefulStorage({
      mode: "self_hosted",
      endpointInput: HOME_SERVER,
      normalizedEndpoint: HOME_SERVER,
      setupStatus: "local_ready",
    });
    const syncSecretStore = createSyncSecretStoreMock(
      secretsWith({ managedAuthSessionToken: "made-up-cloud" }),
    );
    const calls = installFetch(() => json({}));

    await render(
      <BackupSyncScreen now={NOW} storage={storage} syncSecretStore={syncSecretStore} />,
    );

    expect(await screen.findByTestId("settings-sync-login-button")).toBeTruthy();
    expect(screen.queryByTestId("settings-sync-disconnect-button")).toBeNull();
    expect(screen.queryByTestId("settings-sync-delete-account-button")).toBeNull();
    expect(calls).toHaveLength(0);
    expect((await syncSecretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
      "made-up-cloud",
    );
  });

  it("still offers and sends the sign-out after the keys were recreated for the same server", async () => {
    const { storage } = statefulStorage({
      mode: "self_hosted",
      endpointInput: HOME_SERVER,
      normalizedEndpoint: HOME_SERVER,
      setupStatus: "connected",
    });
    const syncSecretStore = createSyncSecretStoreMock(
      secretsWith({ authSessionToken: "made-up-home", authSessionBaseURL: HOME_SERVER }),
    );
    const calls = installFetch((call) =>
      call.url.endsWith("/sync/capabilities") ? homeCapabilities() : json({}),
    );

    await render(
      <BackupSyncScreen now={NOW} storage={storage} syncSecretStore={syncSecretStore} />,
    );
    await press("settings-sync-prepare-button");
    await press("settings-sync-recovery-modal-confirm-button");
    await press("settings-sync-disconnect-button");

    await screen.findByText(account.status.disconnected);
    expect(signOuts(calls).map((call) => call.url)).toEqual([
      `${HOME_SERVER}/auth/session`,
    ]);
    expect((await syncSecretStore.readSyncSecrets())?.authSessionToken).toBeNull();
  });

  // The banner takes only a success ("Done") away by itself.
  it.each([
    ["confirmed", 200, account.status.disconnected, "Done"],
    ["unconfirmed", 500, account.status.disconnectedRemoteUnconfirmed, "Info"],
  ] as const)("shows a %s sign-out as %s: %s, %s", async (_name, status, message, badge) => {
    const { storage } = statefulStorage({
      mode: "self_hosted",
      endpointInput: HOME_SERVER,
      normalizedEndpoint: HOME_SERVER,
      setupStatus: "connected",
    });
    const syncSecretStore = createSyncSecretStoreMock(
      secretsWith({ authSessionToken: "made-up-home", authSessionBaseURL: HOME_SERVER }),
    );
    installFetch((call) =>
      call.url.endsWith("/sync/capabilities")
        ? homeCapabilities()
        : json({}, call.method === "DELETE" ? status : 200),
    );

    await render(
      <BackupSyncScreen now={NOW} storage={storage} syncSecretStore={syncSecretStore} />,
    );
    await press("settings-sync-disconnect-button");

    await screen.findByText(message);
    expect(
      within(screen.getByTestId("settings-sync-status-banner")).getByText(badge),
    ).toBeTruthy();
  });

  it.each([false, true])("refuses a cloud sign-in that finished after an own server was connected (sync in the plan: %s)", async (syncAllowed) => {
    const { storage, readStored } = statefulStorage({
      mode: "managed",
      setupStatus: "local_ready",
    });
    const syncSecretStore = createSyncSecretStoreMock(secretsWith({}));
    let answerCloudSignIn: (response: Response) => void = () => {};
    const calls = installFetch((call) => {
      const home = call.url.startsWith(HOME_SERVER);
      if (call.url.endsWith("/auth/login")) {
        return home
          ? json({
              account_id: "home-account",
              session_token: "made-up-home",
              session_expires_at: LATER,
            })
          : new Promise<Response>((resolve) => {
              answerCloudSignIn = resolve;
            });
      }
      if (home && call.url.endsWith("/sync/capabilities")) {
        return homeCapabilities();
      }
      if (home && call.url.endsWith("/sync/devices")) {
        return json({
          device_id: "device-1",
          device_label: "Pixel 7",
          created_at: NOW.toISOString(),
          last_seen_at: NOW.toISOString(),
        });
      }
      return json({});
    });

    // The cloud sign-in is sent, and its answer is slow.
    const first = await render(
      <BackupSyncScreen now={NOW} storage={storage} syncSecretStore={syncSecretStore} />,
    );
    await signIn("0123-4567-89ab-cdef");
    await waitFor(() =>
      expect(calls.some((call) => call.url.endsWith("/auth/login"))).toBe(true),
    );
    // Nothing keeps the person on the screen meanwhile.
    expect(mockPreventRemove).toBe(false);
    await first.unmount();

    // The reopened screen signs in to the person's own server instead.
    const second = await render(
      <BackupSyncScreen now={NOW} storage={storage} syncSecretStore={syncSecretStore} />,
    );
    await press("settings-sync-mode-self_hosted");
    await fireEvent.changeText(
      await screen.findByTestId("settings-sync-endpoint-input"),
      HOME_SERVER,
    );
    await press("settings-sync-prepare-button");
    await press("settings-sync-recovery-modal-confirm-button");
    await signIn("home-user");
    await screen.findByTestId("settings-sync-disconnect-button");
    expect(readStored()).toMatchObject({ mode: "self_hosted", setupStatus: "connected" });

    // The late answer arrives. A sign-in stores no sync token, whatever the plan.
    await act(async () => {
      answerCloudSignIn(
        json({
          account_id: "cloud-account",
          login: "0123456789abcdef",
          session_token: "made-up-cloud",
          session_expires_at: LATER,
          refresh_token: "made-up-refresh",
          refresh_token_expires_at: LATER,
          sync_entitlement: {
            sync_allowed: syncAllowed,
            source: "none",
            updated_at: NOW.toISOString(),
            effective_at: NOW.toISOString(),
            explanation: "",
          },
        }),
      );
    });
    await settle();

    // The connection made meanwhile stands, and its Disconnect ends it.
    expect(readStored()).toMatchObject({ mode: "self_hosted", setupStatus: "connected" });
    expect(await syncSecretStore.readSyncSecrets()).toMatchObject({
      authSessionToken: "made-up-home",
      managedAuthSessionToken: null,
      managedRefreshToken: null,
    });
    await press("settings-sync-disconnect-button");
    await screen.findByText(account.status.disconnected);
    expect(signOuts(calls).map((call) => call.url)).toEqual([`${HOME_SERVER}/auth/session`]);
    expect(readStored()).toMatchObject({ mode: "self_hosted", setupStatus: "local_ready" });
    await second.unmount();
  });
});
