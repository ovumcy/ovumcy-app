import React from "react";
import { toByteArray } from "base64-js";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import {
  createSyncSecretsRecord,
  decryptSyncSnapshotPayload,
  unwrapMasterKeyWithRecoveryPhrase,
} from "../../security/sync-crypto";
import { buildSettingsViewData } from "../../services/settings-view-service";
import type { SyncPreferencesWriteOptions } from "../../storage/local/storage-contract";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
  type WrappedSyncKeyMetadata,
} from "../../sync/sync-contract";
import { writeNewSelfHostedSession } from "../../sync/managed-session-refresh-service";
import { readSyncWipeEpoch } from "../../sync/sync-wipe-epoch";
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
  usePreventRemove: jest.fn(),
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

jest.setTimeout(60000);

const NOW = new Date("2026-12-26T10:00:00.000Z");
// Lets a late answer run to its end, whatever it does with it.
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
const LATER = "2027-01-26T10:00:00.000Z";
const HOME = "https://192.168.1.20:8080";
const account = buildSettingsViewData(NOW, "en").account;
const originalFetch = global.fetch;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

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

type Stored = { package: Record<string, unknown> | null; blob: Record<string, unknown> | null };

// Both servers in one: an own server at HOME, and the cloud (account host and
// sync host). Each keeps the key package and the backup it was sent.
function installServers(
  slow: (path: string, call: number) => boolean,
  options: { twoFactor?: true } = {},
) {
  const kept: Record<"home" | "cloud", Stored> = {
    home: { package: null, blob: null },
    cloud: { package: null, blob: null },
  };
  const held: Array<{ path: string; release: () => void }> = [];
  const seen: string[] = [];
  const counts = new Map<string, number>();

  const entitlement = {
    sync_allowed: true,
    source: "manual",
    updated_at: NOW.toISOString(),
    effective_at: NOW.toISOString(),
    explanation: "",
  };
  const answer = (url: string, method: string, body: Record<string, any>): Response => {
    const side = url.startsWith(HOME) ? "home" : "cloud";
    const path = new URL(url).pathname;
    const store = kept[side];
    const putBlob = (blob: Record<string, any>) => {
      store.blob = {
        ...blob,
        ciphertext_size: toByteArray(blob.ciphertext_base64).length,
        updated_at: NOW.toISOString(),
      };
      return store.blob;
    };
    const putPackage = (next: Record<string, any>) => {
      store.package = { ...next, updated_at: NOW.toISOString() };
      return store.package;
    };
    switch (`${method} ${path}`) {
      case "POST /auth/totp/challenge":
        return json({
          account_id: `${side}-account`,
          session_token: `made-up-${side}`,
          session_expires_at: LATER,
        });
      case "POST /auth/login":
        if (options.twoFactor) {
          return json({
            account_id: `${side}-account`,
            session_token: "",
            session_expires_at: "",
            totp_challenge: { challenge_id: "challenge-1", challenge_expires_at: LATER },
          });
        }
        return json({
          account_id: `${side}-account`,
          login: side === "cloud" ? "0123456789abcdef" : "home-user",
          session_token: `made-up-${side}`,
          session_expires_at: LATER,
          ...(side === "cloud"
            ? {
                refresh_token: "made-up-refresh",
                refresh_token_expires_at: LATER,
                sync_entitlement: entitlement,
              }
            : {}),
        });
      case "GET /auth/session":
        return json({
          account_id: `${side}-account`,
          login: "0123456789abcdef",
          session_expires_at: LATER,
          sync_entitlement: entitlement,
        });
      case "POST /auth/sync-session":
        return json({
          account_id: "cloud-account",
          session_token: "made-up-cloud-sync",
          session_expires_at: LATER,
          recovery_phrase_fingerprint_hex: store.package?.phrase_fingerprint_hex ?? null,
        });
      case "GET /account/billing":
        return json({ has_active_plan: true, premium_features: {} });
      case "GET /account/partner/access":
        return json({ owned: { invites: [], grants: [] }, shared_with_me: [] });
      case "GET /sync/capabilities":
        return json({
          mode: side === "home" ? "self_hosted" : "managed",
          sync_enabled: true,
          recovery_supported: true,
          push_supported: false,
          portal_supported: false,
          advanced_cloud_insights: false,
          max_devices: 5,
          max_blob_bytes: 16 << 20,
          atomic_rekey: true,
          blob_create_if_absent: true,
        });
      case "POST /sync/devices":
        return json({
          device_id: body.device_id,
          device_label: "Pixel 7",
          created_at: NOW.toISOString(),
          last_seen_at: NOW.toISOString(),
        });
      case "GET /sync/devices":
        return json({ devices: [] });
      case "GET /sync/recovery-key":
        return store.package
          ? json(store.package)
          : json({ error: "recovery_package_not_found" }, 404);
      case "PUT /sync/recovery-key":
        return json(putPackage(body));
      case "GET /sync/blob":
        return store.blob ? json(store.blob) : json({ error: "blob_not_found" }, 404);
      case "PUT /sync/blob":
        return json(putBlob(body));
      case "PUT /sync/rekey":
        return json({ recovery_key: putPackage(body.recovery_key), blob: putBlob(body.blob) });
      default:
        return json({ error: "not_found" }, 404);
    }
  };

  const servers = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const path = new URL(url).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    seen.push(`${method} ${path}`);
    const call = (counts.get(path) ?? 0) + 1;
    counts.set(path, call);
    if (slow(path, call)) {
      await new Promise<void>((release) => held.push({ path, release }));
    }
    return answer(url, method, body);
  };
  global.fetch = jest.fn(
    answerFirstSteps(servers, createOpaqueServer("made-up password")),
  ) as unknown as typeof fetch;

  return {
    kept,
    seen,
    isHeld: (path: string) => held.some((entry) => entry.path === path),
    release: async () => {
      await act(async () => {
        held.splice(0).forEach((entry) => entry.release());
      });
    },
  };
}

function rawPackage({ wrappedKey }: SyncSecretsRecord): Record<string, unknown> {
  return {
    algorithm: wrappedKey.algorithm,
    kdf: wrappedKey.kdf,
    mnemonic_word_count: 12,
    wrap_nonce_hex: wrappedKey.wrapNonceHex,
    wrapped_master_key_hex: wrappedKey.wrappedMasterKeyHex,
    phrase_fingerprint_hex: wrappedKey.phraseFingerprintHex,
    updated_at: NOW.toISOString(),
  };
}

// What a new phone does with the phrase: open the key package, then the backup.
function openBackup(phrase: string, stored: Stored): "opens" | "does not open" {
  const raw = stored.package as Record<string, string>;
  const blob = stored.blob as Record<string, any>;
  if (!raw || !blob) {
    throw new Error("The server holds no backup");
  }
  let masterKeyHex: string;
  try {
    masterKeyHex = unwrapMasterKeyWithRecoveryPhrase(phrase, {
      algorithm: raw.algorithm,
      kdf: raw.kdf,
      mnemonicWordCount: 12,
      wrapNonceHex: raw.wrap_nonce_hex,
      wrappedMasterKeyHex: raw.wrapped_master_key_hex,
      phraseFingerprintHex: raw.phrase_fingerprint_hex,
    } as WrappedSyncKeyMetadata);
  } catch {
    return "does not open";
  }
  const envelope = JSON.parse(
    new TextDecoder().decode(toByteArray(blob.ciphertext_base64)),
  );
  decryptSyncSnapshotPayload(
    masterKeyHex,
    envelope,
    blob.schema_version,
    blob.generation,
    "any-device",
  );
  return "opens";
}

async function press(testID: string) {
  await fireEvent.press(await screen.findByTestId(testID));
}

async function fillAndPress(login: string, button: string) {
  await fireEvent.changeText(await screen.findByTestId("settings-sync-login-input"), login);
  await fireEvent.changeText(
    screen.getByTestId("settings-sync-password-input"),
    "made-up password",
  );
  await press(button);
}

async function agreeIfAsked() {
  const agree = screen.queryByTestId("data-sharing-consent-agree");
  if (agree) {
    await fireEvent.press(agree);
  }
}

const shownPhrase = async () =>
  String((await screen.findByTestId("settings-sync-recovery-phrase")).props.children);

type Phone = {
  storage: ReturnType<typeof statefulStorage>["storage"];
  readStored: () => SyncPreferencesRecord;
  syncSecretStore: ReturnType<typeof createSyncSecretStoreMock>;
  oldPhrase: string;
  key: () => Promise<string | undefined>;
};

function phone(
  preferences: Partial<SyncPreferencesRecord>,
  // Null: a phone that holds no keys yet.
  session: Partial<SyncSecretsRecord> | null = {},
): Phone {
  const { storage, readStored } = statefulStorage(preferences);
  const { record, recoveryPhrase } = createSyncSecretsRecord("Pixel 7", NOW);
  const syncSecretStore = createSyncSecretStoreMock(
    session === null ? null : { ...record, ...session },
  );
  return {
    storage,
    readStored,
    syncSecretStore,
    oldPhrase: recoveryPhrase,
    key: async () => (await syncSecretStore.readSyncSecrets())?.masterKeyHex,
  };
}

const open = (device: Phone) =>
  render(
    <BackupSyncScreen
      now={NOW}
      storage={device.storage}
      syncSecretStore={device.syncSecretStore}
    />,
  );

const homeSetup: Partial<SyncPreferencesRecord> = {
  mode: "self_hosted",
  endpointInput: HOME,
  normalizedEndpoint: HOME,
  setupStatus: "local_ready",
};
const cloudSetup: Partial<SyncPreferencesRecord> = {
  mode: "managed",
  setupStatus: "local_ready",
};

beforeEach(() => {
  jest.mocked(openConfirmation).mockReset().mockResolvedValue(true);
  jest.mocked(requestSensitiveActionChallenge).mockReset().mockResolvedValue({ ok: true });
});

afterEach(() => {
  global.fetch = originalFetch;
});

describe("a sign-in that finishes after the keys were recreated", () => {
  it.each([
    ["own server", homeSetup, "home-user", "home" as const],
    ["cloud", cloudSetup, "0123-4567-89ab-cdef", "cloud" as const],
  ])("%s: the phrase shown last opens the next backup", async (_name, setup, login, side) => {
    const device = phone(setup);
    const server = installServers((path, call) => path === "/auth/login" && call === 1);

    const first = await open(device);
    await fillAndPress(login, "settings-sync-login-button");
    await press("data-sharing-consent-agree");
    await waitFor(() => expect(server.isHeld("/auth/login")).toBe(true));
    await first.unmount();

    const second = await open(device);
    await press("settings-sync-prepare-button");
    const newPhrase = await shownPhrase();
    const newKey = await device.key();
    await press("settings-sync-recovery-modal-confirm-button");
    await server.release();
    await settle();

    expect(await device.key()).toBe(newKey);
    expect(device.readStored().setupStatus).toBe("local_ready");
    // The open screen is true as it stands: new keys, not signed in.
    expect(screen.queryByTestId("settings-sync-account-error-banner")).toBeNull();

    await fillAndPress(login, "settings-sync-login-button");
    await agreeIfAsked();
    await press("settings-sync-upload-button");
    await waitFor(() => expect(server.kept[side].blob).not.toBeNull());
    expect(openBackup(newPhrase, server.kept[side])).toBe("opens");
    expect(openBackup(device.oldPhrase, server.kept[side])).toBe("does not open");
    await second.unmount();
  });

  it("own server with two-factor: the finish after the code is refused too", async () => {
    const device = phone(homeSetup);
    const server = installServers(
      (path, call) => path === "/sync/capabilities" && call === 1,
      { twoFactor: true },
    );

    const first = await open(device);
    await fillAndPress("home-user", "settings-sync-login-button");
    await press("data-sharing-consent-agree");
    await fireEvent.changeText(
      await screen.findByTestId("backup-sync-totp-challenge-code"),
      "123456",
    );
    await press("backup-sync-totp-challenge-submit");
    await waitFor(() => expect(server.isHeld("/sync/capabilities")).toBe(true));
    await first.unmount();

    const second = await open(device);
    await press("settings-sync-prepare-button");
    await shownPhrase();
    const newKey = await device.key();
    await server.release();
    await settle();
    expect(await device.key()).toBe(newKey);
    expect(device.readStored().setupStatus).toBe("local_ready");
    await second.unmount();
  });

  it("asks to sign in again when the keys change while the code is awaited", async () => {
    const device = phone(homeSetup);
    installServers(() => false, { twoFactor: true });

    const only = await open(device);
    await fillAndPress("home-user", "settings-sync-login-button");
    await press("data-sharing-consent-agree");
    await fireEvent.changeText(
      await screen.findByTestId("backup-sync-totp-challenge-code"),
      "123456",
    );
    await press("settings-sync-prepare-button");
    await shownPhrase();
    await press("settings-sync-recovery-modal-confirm-button");
    const newKey = await device.key();
    await press("backup-sync-totp-challenge-submit");

    await screen.findByText(account.errors.signInSuperseded);
    expect(screen.queryByTestId("backup-sync-totp-challenge-code")).toBeNull();
    expect(await screen.findByTestId("settings-sync-login-button")).toBeTruthy();
    expect(await device.key()).toBe(newKey);
    await only.unmount();
  });

  it("shows the account signed in meanwhile instead of an error", async () => {
    const device = phone(homeSetup);
    const server = installServers((path, call) => path === "/auth/login" && call === 1);

    const first = await open(device);
    await fillAndPress("home-user", "settings-sync-login-button");
    await press("data-sharing-consent-agree");
    await waitFor(() => expect(server.isHeld("/auth/login")).toBe(true));
    const held = (await device.syncSecretStore.readSyncSecrets())!;
    await writeNewSelfHostedSession(
      device.syncSecretStore,
      { ...held, authSessionToken: "made-up-other", authSessionBaseURL: HOME },
      readSyncWipeEpoch(),
    );
    await device.storage.writeSyncPreferencesRecord({
      ...device.readStored(),
      setupStatus: "connected",
    });
    await server.release();

    await screen.findByTestId("settings-sync-disconnect-button");
    expect(screen.queryByTestId("settings-sync-account-error-banner")).toBeNull();
    expect(await device.syncSecretStore.readSyncSecrets()).toMatchObject({
      authSessionToken: "made-up-other",
    });
    await first.unmount();
  });

  it("does not offer a new phrase while a sign-in runs", async () => {
    const device = phone(homeSetup, { recoveryPhraseUnrevealed: true });
    const oldKey = await device.key();
    const server = installServers((path, call) => path === "/auth/login" && call === 1);

    const only = await open(device);
    await fillAndPress("home-user", "settings-sync-login-button");
    await press("data-sharing-consent-agree");
    await waitFor(() => expect(server.isHeld("/auth/login")).toBe(true));
    await press("settings-sync-account-change-recovery-button");
    await settle();
    expect(await device.key()).toBe(oldKey);
    await server.release();
    await waitFor(() => expect(device.readStored().setupStatus).toBe("connected"));
    expect(await device.key()).toBe(oldKey);
    await only.unmount();
  });

  it.each([
    ["own server", homeSetup, "home-user", "home" as const],
    ["cloud", cloudSetup, "0123-4567-89ab-cdef", "cloud" as const],
  ])("%s: a late phrase recovery leaves the keys created meanwhile", async (_name, setup, login, side) => {
    const recovered = createSyncSecretsRecord("Old phone", NOW);
    const device = phone({ ...setup, setupStatus: "not_configured", preparedAt: null }, null);
    const server = installServers((path, call) => path === "/auth/login" && call === 1);
    server.kept[side].package = rawPackage(recovered.record);

    const first = await open(device);
    await press("settings-sync-account-pane-restore");
    await fireEvent.changeText(
      await screen.findByTestId("settings-sync-recovery-input"),
      recovered.recoveryPhrase,
    );
    await fillAndPress(login, "settings-sync-recover-button");
    await press("data-sharing-consent-agree");
    await waitFor(() => expect(server.isHeld("/auth/login")).toBe(true));
    await first.unmount();

    const second = await open(device);
    await press("settings-sync-prepare-button");
    await shownPhrase();
    const newKey = await device.key();
    await server.release();
    await settle();
    expect(await device.key()).toBe(newKey);
    expect(device.readStored().setupStatus).toBe("local_ready");
    await second.unmount();
  });

  it("own server: keys recreated during a backup leave the next backup working", async () => {
    const device = phone(
      { ...homeSetup, setupStatus: "connected", accountId: "home-account" },
      { authSessionToken: "made-up-home", authSessionBaseURL: HOME },
    );
    const server = installServers((path, call) => path === "/sync/rekey" && call === 1);

    const first = await open(device);
    await press("settings-sync-upload-button");
    await press("data-sharing-consent-agree");
    await waitFor(() => expect(server.isHeld("/sync/rekey")).toBe(true));
    await first.unmount();

    const second = await open(device);
    await press("settings-sync-prepare-button");
    const newPhrase = await shownPhrase();
    await press("settings-sync-recovery-modal-confirm-button");
    await server.release();
    await waitFor(() => expect(server.kept.home.blob).not.toBeNull());
    await settle();
    expect(device.readStored().lastRemoteGeneration).toBeNull();
    await second.unmount();

    const third = await open(device);
    jest.mocked(openConfirmation).mockClear();
    await press("settings-sync-upload-button");
    await waitFor(() => expect(device.readStored().lastRemoteGeneration).not.toBeNull());
    // The backup under the replaced key is not overwritten unasked.
    expect(jest.mocked(openConfirmation).mock.calls.map(([message]) => message)).toEqual([
      account.uploadOverBackupPrompt,
    ]);
    expect(openBackup(newPhrase, server.kept.home)).toBe("opens");
    await third.unmount();
  });

  it("an ordinary recreate and sign-in: the phrase shown last opens the backup", async () => {
    const device = phone(homeSetup);
    const server = installServers(() => false);

    const only = await open(device);
    await press("settings-sync-prepare-button");
    const newPhrase = await shownPhrase();
    await press("settings-sync-recovery-modal-confirm-button");
    await fillAndPress("home-user", "settings-sync-login-button");
    await press("data-sharing-consent-agree");
    await press("settings-sync-upload-button");
    await waitFor(() => expect(server.kept.home.blob).not.toBeNull());

    expect(openBackup(newPhrase, server.kept.home)).toBe("opens");
    expect(openBackup(device.oldPhrase, server.kept.home)).toBe("does not open");
    await only.unmount();
  });
});

describe("a cloud screen whose device was connected to an own server since", () => {
  async function replacedCloudScreen() {
    const device = phone(
      { ...cloudSetup, setupStatus: "connected", accountId: "cloud-account" },
      { managedAuthSessionToken: "made-up-cloud", managedAuthSessionExpiresAt: LATER },
    );
    const server = installServers(() => false);
    const only = await open(device);
    await screen.findByTestId("settings-sync-upload-button");
    const held = (await device.syncSecretStore.readSyncSecrets())!;
    const both = { ...held, authSessionToken: "made-up-home", authSessionBaseURL: HOME };
    await device.syncSecretStore.writeSyncSecrets(both);
    await device.storage.writeSyncPreferencesRecord({
      ...device.readStored(),
      ...homeSetup,
      setupStatus: "connected",
      accountId: "home-account",
    });
    return { device, server, only, both };
  }

  it.each([
    ["backup", "settings-sync-upload-button"],
    ["restore", "settings-sync-restore-button"],
    ["disconnect", "settings-sync-disconnect-button"],
  ])("a %s keeps both sessions, sends nothing and shows the own server", async (_name, button) => {
    const { device, server, only, both } = await replacedCloudScreen();
    await press(button);
    await agreeIfAsked();
    await waitFor(() =>
      expect(screen.getByTestId("settings-sync-endpoint-input").props.value).toBe(HOME),
    );
    expect(await device.syncSecretStore.readSyncSecrets()).toEqual(both);
    expect(server.kept.home.blob).toBeNull();
    expect(server.kept.cloud.blob).toBeNull();
    expect(server.seen.filter((call) => call.startsWith("DELETE"))).toEqual([]);
    expect(screen.queryByTestId("settings-sync-actions-error-banner")).toBeNull();
    await only.unmount();
  });

  it("says so when the current connection cannot be shown", async () => {
    const { device, only, both } = await replacedCloudScreen();
    jest.mocked(device.storage.readProfileRecord).mockRejectedValue(new Error("unreadable"));
    await press("settings-sync-upload-button");
    await agreeIfAsked();
    await screen.findByText(account.errors.signInSuperseded);
    expect(await device.syncSecretStore.readSyncSecrets()).toEqual(both);
    await only.unmount();
  });
});

describe("a screen a late cloud sign-in outran", () => {
  it("refuses new keys for an own server and shows the session", async () => {
    const device = phone(cloudSetup);
    const server = installServers((path, call) => path === "/auth/login" && call === 1);
    const first = await open(device);
    await fillAndPress("0123-4567-89ab-cdef", "settings-sync-login-button");
    await press("data-sharing-consent-agree");
    await waitFor(() => expect(server.isHeld("/auth/login")).toBe(true));
    await first.unmount();

    const second = await open(device);
    await screen.findByTestId("settings-sync-login-button");
    await server.release();
    await waitFor(() => expect(device.readStored().setupStatus).toBe("connected"));
    const key = await device.key();

    await press("settings-sync-mode-self_hosted");
    await fireEvent.changeText(
      await screen.findByTestId("settings-sync-endpoint-input"),
      HOME,
    );
    await press("settings-sync-prepare-button");
    await screen.findByTestId("settings-sync-disconnect-button");
    expect(await device.key()).toBe(key);
    expect(device.readStored()).toMatchObject({ mode: "managed", setupStatus: "connected" });
    await second.unmount();
  });
});
