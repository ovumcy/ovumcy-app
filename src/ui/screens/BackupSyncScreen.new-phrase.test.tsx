import React from "react";
import { toByteArray } from "base64-js";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { getCurrentPhraseCopy, getRestorePhraseCopy } from "../../i18n/current-phrase-copy";
import { getExistingBackupCopy } from "../../i18n/existing-backup-copy";
import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import {
  createRecoveryPhrase,
  createSyncSecretsRecord,
  decryptSyncSnapshotPayload,
  unwrapMasterKeyWithRecoveryPhrase,
  wrapMasterKeyWithRecoveryPhrase,
} from "../../security/sync-crypto";
import { DATA_SHARING_CONSENT_REVISION } from "../../services/data-sharing-consent-service";
import { buildSettingsViewData } from "../../services/settings-view-service";
import type { SyncPreferencesWriteOptions } from "../../storage/local/storage-contract";
import { runSyncUpload } from "../../sync/sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
  type WrappedSyncKeyMetadata,
} from "../../sync/sync-contract";
import { bindSessionToken } from "../../sync/sync-session-token";
import { createSettingsStorageMock } from "../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { answerFirstSteps, createOpaqueServer } from "../../test/opaque-server";
import { openConfirmation } from "../confirm/open-confirmation";
import { BackupSyncScreen } from "./BackupSyncScreen";

const mockUseEffect = React.useEffect;
const mockRouter = { back: jest.fn(), dismissTo: jest.fn(), push: jest.fn(), replace: jest.fn() };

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

// The recovery phrase of a signed-in phone's account was changed elsewhere: the
// phone's next backup is refused, and the field under that message gives it the
// account's current key.

const START = new Date("2026-12-26T10:00:00.000Z");
const LATER = "2027-01-26T10:00:00.000Z";
const HOME = "https://192.168.1.20:8080";
const CLOUD_SYNC = "https://sync.ovumcy.cloud";
const ACCOUNT = "account-a";
const { account } = buildSettingsViewData(START, "en");
const copy = getCurrentPhraseCopy("en");
const originalFetch = global.fetch;

type Mode = "managed" | "self_hosted";
type Raw = Record<string, any>;

const refusalOf = (mode: Mode) =>
  mode === "managed"
    ? account.errors.recoveryKeyChangedElsewhere
    : account.errors.recoveryKeyReplacedOnServer;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function rawPackage(wrappedKey: WrappedSyncKeyMetadata): Raw {
  return {
    algorithm: wrappedKey.algorithm,
    kdf: wrappedKey.kdf,
    mnemonic_word_count: 12,
    wrap_nonce_hex: wrappedKey.wrapNonceHex,
    wrapped_master_key_hex: wrappedKey.wrappedMasterKeyHex,
    phrase_fingerprint_hex: wrappedKey.phraseFingerprintHex,
    updated_at: START.toISOString(),
  };
}

// One account. `old`: a server that knows neither `expected_generation` nor
// PUT /sync/rekey and takes any newer generation, as early releases did.
function installServer(options: { old?: true } = {}) {
  const kept: { package: Raw | null; blob: Raw | null } = { package: null, blob: null };
  let next: { route: string; act: "hold" | "break" | "refuse" | { error: string } } | null = null;
  let letGo: (() => void) | null = null;
  // The cloud keeps the current phrase's fingerprint when the sync host erases.
  let erasedFingerprint: string | null = null;
  const seen: string[] = [];
  const entitlement = {
    sync_allowed: true,
    source: "manual",
    updated_at: START.toISOString(),
    effective_at: START.toISOString(),
    explanation: "",
  };

  const refusesBlob = (blob: Raw): Response | null => {
    const { expected_generation: expected } = blob;
    if (options.old && expected !== undefined) {
      return json({ error: "invalid_json" }, 400);
    }
    const stored = kept.blob?.generation ?? 0;
    return (expected !== undefined && expected !== stored) || blob.generation <= stored
      ? json({ error: "stale_generation" }, 409)
      : null;
  };
  const putBlob = (blob: Raw) => {
    kept.blob = {
      ...blob,
      ciphertext_size: toByteArray(blob.ciphertext_base64).length,
      updated_at: new Date().toISOString(),
    };
    return kept.blob;
  };

  const answer = (home: boolean, route: string, body: Raw): Response => {
    switch (route) {
      case "POST /auth/login":
        return json({
          account_id: ACCOUNT,
          login: home ? "home-user" : "0123456789abcdef",
          session_token: "made-up-new-session",
          session_expires_at: LATER,
          ...(home
            ? {}
            : {
                refresh_token: "made-up-new-refresh",
                refresh_token_expires_at: LATER,
                sync_entitlement: entitlement,
              }),
        });
      case "POST /sync/devices":
        return json({
          device_id: body.device_id,
          device_label: "Pixel 7",
          created_at: START.toISOString(),
          last_seen_at: START.toISOString(),
        });
      case "GET /auth/session":
        return json({
          account_id: ACCOUNT,
          login: "0123456789abcdef",
          session_expires_at: LATER,
          sync_entitlement: entitlement,
        });
      case "POST /auth/sync-session":
        return json({
          account_id: ACCOUNT,
          session_token: "made-up-cloud-sync",
          session_expires_at: LATER,
          recovery_phrase_fingerprint_hex: kept.package?.phrase_fingerprint_hex ?? erasedFingerprint,
        });
      case "PUT /account/recovery-key":
        if (kept.package?.phrase_fingerprint_hex !== body.expected_phrase_fingerprint_hex) {
          return json({ error: "recovery_key_conflict" }, 409);
        }
        kept.package = { ...body.recovery_key_package, updated_at: START.toISOString() };
        return json({ status: "recovery_key_replaced" });
      case "GET /account/billing":
        return json({ has_active_plan: true, premium_features: {} });
      case "GET /account/partner/access":
        return json({ owned: { invites: [], grants: [] }, shared_with_me: [] });
      case "GET /sync/capabilities":
        return json({
          mode: home ? "self_hosted" : "managed",
          sync_enabled: true,
          recovery_supported: true,
          push_supported: false,
          portal_supported: false,
          advanced_cloud_insights: false,
          max_devices: 5,
          max_blob_bytes: 16 << 20,
          ...(options.old ? {} : { atomic_rekey: home, blob_create_if_absent: true }),
        });
      case "GET /sync/recovery-key":
        return kept.package
          ? json(kept.package)
          : json({ error: "recovery_package_not_found" }, 404);
      case "PUT /sync/recovery-key":
        kept.package = { ...body, updated_at: START.toISOString() };
        return json(kept.package);
      case "GET /sync/blob":
        return kept.blob ? json(kept.blob) : json({ error: "blob_not_found" }, 404);
      case "PUT /sync/blob":
        return refusesBlob(body) ?? json(putBlob(body));
      case "PUT /sync/rekey": {
        const refused = refusesBlob({
          ...body.blob,
          expected_generation: body.expected_generation,
        });
        if (refused) {
          return refused;
        }
        kept.package = { ...body.recovery_key, updated_at: START.toISOString() };
        return json({ recovery_key: kept.package, blob: putBlob(body.blob) });
      }
      default:
        return json({ error: "not_found" }, 404);
    }
  };

  const servers = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const route = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
    seen.push(route);
    const planned = next?.route === route ? next.act : null;
    if (planned) {
      next = null;
    }
    if (planned === "break") {
      throw new TypeError("Network request failed");
    }
    if (planned === "refuse") {
      return json({ error: "internal" }, 500);
    }
    if (typeof planned === "object" && planned !== null) {
      return json(planned, 409);
    }
    const response = answer(
      url.startsWith(HOME),
      route,
      init?.body ? JSON.parse(String(init.body)) : {},
    );
    if (planned === "hold") {
      await new Promise<void>((release) => {
        letGo = release;
      });
    }
    return response;
  };
  global.fetch = jest.fn(
    answerFirstSteps(servers, createOpaqueServer("made-up password")),
  ) as unknown as typeof fetch;

  return {
    kept,
    seen,
    onNext: (route: string, act: "hold" | "break" | "refuse" | { error: string }) => {
      next = { route, act };
    },
    isHeld: () => letGo !== null,
    erase: () => {
      erasedFingerprint = kept.package!.phrase_fingerprint_hex;
      kept.package = null;
      kept.blob = null;
    },
    release: async () => {
      await act(async () => {
        letGo?.();
        letGo = null;
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
    },
  };
}
type Server = ReturnType<typeof installServer>;

function phone(
  mode: Mode,
  options: { shares?: SyncSecretsRecord; preferences?: Partial<SyncPreferencesRecord> } = {},
) {
  const consent = {
    revision: DATA_SHARING_CONSENT_REVISION,
    givenAt: START.toISOString(),
  };
  let stored: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "managed" ? "" : HOME,
    normalizedEndpoint: mode === "managed" ? CLOUD_SYNC : HOME,
    deviceLabel: "Pixel 7",
    preparedAt: "2026-12-20T10:00:00.000Z",
    setupStatus: "connected",
    accountId: ACCOUNT,
    dataSharingConsent: { managed_sync: consent, self_hosted_sync: consent },
    ...options.preferences,
  };
  const storage = createSettingsStorageMock({
    readSyncPreferencesRecord: jest.fn(async () => ({ ...stored })),
    writeSyncPreferencesRecord: jest.fn(
      async (next: SyncPreferencesRecord, change: SyncPreferencesWriteOptions = {}) => {
        const { dataSharingConsent, pendingBlobWrites, probeBeforeUpload } = stored;
        stored = {
          ...next,
          ...(dataSharingConsent ? { dataSharingConsent } : {}),
          ...(pendingBlobWrites ? { pendingBlobWrites } : {}),
          ...(probeBeforeUpload ? { probeBeforeUpload } : {}),
          ...change,
        };
      },
    ),
  });
  const { record, recoveryPhrase } = createSyncSecretsRecord("Pixel 7", START);
  const secretStore = createSyncSecretStoreMock({
    ...record,
    ...(options.shares
      ? { masterKeyHex: options.shares.masterKeyHex, wrappedKey: options.shares.wrappedKey }
      : {}),
    ...(mode === "managed"
      ? {
          managedAuthSessionToken: "made-up-session",
          managedAuthSessionExpiresAt: LATER,
          managedRefreshToken: "made-up-refresh",
          managedRefreshTokenExpiresAt: LATER,
          managedSessionTag: "made-up-tag",
        }
      : bindSessionToken("made-up-home-session", HOME)),
  });
  return {
    storage,
    secretStore,
    phrase: recoveryPhrase,
    readStored: () => stored,
    held: async () => (await secretStore.readSyncSecrets())!,
  };
}
type Phone = ReturnType<typeof phone>;

const open = (device: Phone) =>
  render(
    <BackupSyncScreen
      now={new Date()}
      storage={device.storage}
      syncSecretStore={device.secretStore}
    />,
  );

const backUpInBackground = async (device: Phone) => {
  jest.setSystemTime(Date.now() + 60_000);
  const result = await runSyncUpload(
    device.storage,
    device.secretStore,
    device.readStored(),
    new Date(),
    undefined,
    undefined,
    { confirmUploadOverExistingBackup: async () => true },
    { currentPassword: "made-up password" },
  );
  expect(result).toMatchObject({ ok: true });
};

async function press(testID: string) {
  await fireEvent.press(await screen.findByTestId(testID));
}

async function backUp() {
  jest.setSystemTime(Date.now() + 60_000);
  await press("settings-sync-upload-button");
}

async function enter(phrase: string) {
  await fireEvent.changeText(await screen.findByTestId("sync-current-phrase-input"), phrase);
  await press("sync-current-phrase-submit");
}

const isIdle = () =>
  waitFor(() => expect(screen.getByTestId("sync-current-phrase-submit")).toBeEnabled());

const questions = () =>
  jest.mocked(openConfirmation).mock.calls.map(([message]) => message);

// What a new phone does with the phrase: open the package, then the backup.
function opens(phrase: string, { kept }: Server): boolean {
  const raw = kept.package!;
  const blob = kept.blob!;
  try {
    decryptSyncSnapshotPayload(
      unwrapMasterKeyWithRecoveryPhrase(phrase, {
        algorithm: raw.algorithm,
        kdf: raw.kdf,
        mnemonicWordCount: 12,
        wrapNonceHex: raw.wrap_nonce_hex,
        wrappedMasterKeyHex: raw.wrapped_master_key_hex,
        phraseFingerprintHex: raw.phrase_fingerprint_hex,
      } as WrappedSyncKeyMetadata),
      JSON.parse(new TextDecoder().decode(toByteArray(blob.ciphertext_base64))),
      blob.schema_version,
      blob.generation,
      "any-device",
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * This phone has a backup in the account; then the account's key package is
 * replaced elsewhere. In the cloud a new phrase wraps the same key; on an own
 * server the other device made new keys, which always come with its backup.
 */
async function phraseChangedElsewhere(mode: Mode, options: { old?: true } = {}) {
  const server = installServer(options);
  const device = phone(mode);
  await backUpInBackground(device);
  let newPhrase: string;
  let other: Phone;
  if (mode === "managed") {
    const { masterKeyHex, wrappedKey } = await device.held();
    newPhrase = createRecoveryPhrase();
    const rewrapped = wrapMasterKeyWithRecoveryPhrase(newPhrase, masterKeyHex);
    server.kept.package = rawPackage(rewrapped);
    other = phone(mode, {
      shares: { masterKeyHex, wrappedKey: { ...wrappedKey, ...rewrapped } } as SyncSecretsRecord,
      preferences: { lastRemoteGeneration: device.readStored().lastRemoteGeneration },
    });
  } else {
    other = phone(mode);
    newPhrase = other.phrase;
    if (options.old) {
      server.kept.package = rawPackage((await other.held()).wrappedKey);
      other.readStored().lastRemoteGeneration = server.kept.blob!.generation;
    } else {
      await backUpInBackground(other);
    }
  }
  return { server, device, other, newPhrase };
}

beforeEach(() => {
  jest.useFakeTimers({
    now: START,
    doNotFake: [
      "hrtime",
      "nextTick",
      "performance",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
      "setImmediate",
      "clearImmediate",
      "setInterval",
      "clearInterval",
      "setTimeout",
      "clearTimeout",
    ],
  });
  jest.mocked(openConfirmation).mockReset().mockResolvedValue(true);
  jest.mocked(requestSensitiveActionChallenge).mockReset().mockResolvedValue({ ok: true });
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});

const MODES = ["managed", "self_hosted"] as const;

it("cloud: the new phrase under the refusal makes backups work again", async () => {
  const { server, device, newPhrase } = await phraseChangedElsewhere("managed");
  const before = await device.held();
  const backup = server.kept.blob;
  await open(device);
  expect(screen.queryByTestId("sync-current-phrase")).toBeNull();
  await backUp();
  await screen.findByText(refusalOf("managed"));
  const writesBefore = server.seen.filter((route) => !route.startsWith("GET ")).length;

  await enter(newPhrase);
  await screen.findByText(copy.acceptedStatus);
  expect(screen.queryByTestId("sync-current-phrase")).toBeNull();
  expect(questions()).toEqual([]);
  // The one write is the sync session every cloud call mints.
  expect(server.seen.filter((route) => !route.startsWith("GET ")).slice(writesBefore)).toEqual([
    "POST /auth/sync-session",
  ]);
  const after = await device.held();
  expect(after).toEqual({ ...before, wrappedKey: after.wrappedKey });
  expect(after.wrappedKey).not.toEqual(before.wrappedKey);

  await backUp();
  await screen.findByText(account.status.uploaded);
  expect(server.kept.blob).not.toBe(backup);
  expect(opens(newPhrase, server)).toBe(true);
  expect(device.storage.replaceAllLocalData).not.toHaveBeenCalled();
});

it.each(MODES)(
  "%s: a newer backup from the other phone is not replaced after the phrase is entered",
  async (mode) => {
    const { server, device, other, newPhrase } = await phraseChangedElsewhere(mode);
    await backUpInBackground(other);
    const newer = server.kept.blob;
    const floor = device.readStored().lastRemoteGeneration;
    await open(device);
    await backUp();
    await screen.findByText(refusalOf(mode));

    await enter(newPhrase);
    await screen.findByText(copy.acceptedStatus);
    expect(device.readStored().lastRemoteGeneration).toBe(floor);
    await backUp();
    await screen.findByText(account.errors.remoteBackupChanged);
    expect(server.kept.blob).toBe(newer);
    expect(opens(newPhrase, server)).toBe(true);
  },
);

it.each(MODES)(
  "%s: a server without the write precondition gets the question before a newer backup is replaced",
  async (mode) => {
    const { server, device, other, newPhrase } = await phraseChangedElsewhere(mode, { old: true });
    await backUpInBackground(other);
    const newer = server.kept.blob;
    await open(device);
    await backUp();
    await screen.findByText(refusalOf(mode));
    await enter(newPhrase);
    await screen.findByText(copy.acceptedStatus);

    jest.mocked(openConfirmation).mockResolvedValue(false);
    await backUp();
    await waitFor(() => expect(questions()).toContain(account.uploadOverBackupPrompt));
    await waitFor(() => expect(server.seen.at(-1)).toBe("GET /sync/capabilities"));
    expect(server.kept.blob).toBe(newer);
  },
);

it("a phone that never had the account's phrase still asks before its first backup replaces one", async () => {
  const server = installServer();
  const other = phone("managed");
  await backUpInBackground(other);
  const backup = server.kept.blob;
  const device = phone("managed");
  const { device: identity, managedAuthSessionToken } = await device.held();
  await open(device);
  await backUp();
  await screen.findByText(refusalOf("managed"));
  expect(server.kept.blob).toBe(backup);

  await enter(other.phrase);
  await screen.findByText(copy.acceptedStatus);
  expect(await device.held()).toMatchObject({
    device: identity,
    managedAuthSessionToken,
    masterKeyHex: (await other.held()).masterKeyHex,
  });
  expect(device.readStored().lastRemoteGeneration).toBeNull();

  jest.mocked(openConfirmation).mockClear().mockResolvedValue(false);
  await backUp();
  await waitFor(() => expect(questions()).toEqual([account.uploadOverBackupPrompt]));
  expect(server.kept.blob).toBe(backup);
});

it.each(MODES)(
  "%s: restoring a backup made with another phrase says so and changes nothing",
  async (mode) => {
    const server = installServer();
    await backUpInBackground(phone(mode));
    const device = phone(mode);
    const { masterKeyHex, wrappedKey } = await device.held();
    await open(device);
    await press("settings-sync-restore-button");

    await screen.findByText(getExistingBackupCopy("en").otherPhraseError);
    expect(screen.queryByText(account.errors.invalidPayload)).toBeNull();
    expect(await device.held()).toMatchObject({ masterKeyHex, wrappedKey });
    expect(device.storage.replaceAllLocalData).not.toHaveBeenCalled();
    expect(server.kept.blob).not.toBeNull();
  },
);

it("cloud: after a lapsed account was erased, the current phrase makes the first backup possible", async () => {
  const { server, device, newPhrase } = await phraseChangedElsewhere("managed");
  server.erase();
  await open(device);
  await backUp();
  await screen.findByText(refusalOf("managed"));
  expect(server.kept).toEqual({ package: null, blob: null });

  await enter(newPhrase);
  await screen.findByText(copy.acceptedStatus);
  await backUp();
  await screen.findByText(account.status.uploaded);
  expect(opens(newPhrase, server)).toBe(true);
});

it("an own server too old to replace the package takes the account's phrase", async () => {
  const server = installServer({ old: true });
  const other = phone("self_hosted");
  await backUpInBackground(other);
  const backup = server.kept.blob;
  const device = phone("self_hosted");
  await open(device);
  await backUp();
  await screen.findByText(account.errors.rekeyServerUnsupported);
  await enter(other.phrase);
  await screen.findByText(copy.acceptedStatus);

  jest.mocked(openConfirmation).mockClear();
  await backUp();
  await screen.findByText(account.status.uploaded);
  expect(questions()).toEqual([account.uploadOverBackupPrompt]);
  expect(server.kept.blob).not.toBe(backup);
  expect(opens(other.phrase, server)).toBe(true);
});

it("a phrase change here that lost to another one takes that phrase, and can then be made", async () => {
  const { server, device, newPhrase } = await phraseChangedElsewhere("managed");
  const change = async () => {
    await press("settings-sync-prepare-button");
    await press("sync-recovery-rotation-stepup-candidate-ack");
    await fireEvent.changeText(
      await screen.findByTestId("sync-recovery-rotation-stepup-password"),
      "made-up password",
    );
    await press("sync-recovery-rotation-stepup-confirm");
  };
  await open(device);
  await change();
  await screen.findByText(account.errors.recoveryKeyRotationConflict);
  await enter(newPhrase);
  await screen.findByText(copy.acceptedStatus);

  await change();
  await screen.findByTestId("settings-sync-recovery-modal");
  expect(opens(newPhrase, server)).toBe(false);
});

describe.each(MODES)("%s: what changes nothing", (mode) => {
  async function refused() {
    const world = await phraseChangedElsewhere(mode);
    const view = await open(world.device);
    await backUp();
    await screen.findByText(refusalOf(mode));
    const secrets = await world.device.held();
    const preferences = world.device.readStored();
    return {
      ...world,
      view,
      expectNothingChanged: async () => {
        expect(await world.device.held()).toEqual(secrets);
        expect(world.device.readStored()).toEqual(preferences);
      },
    };
  }

  it.each([
    ["twelve other words", () => createRecoveryPhrase()],
    ["the phone's old phrase", (device: Phone) => device.phrase],
    ["the phrase of another account's package", () => phone(mode).phrase],
    ["no recovery phrase at all", () => "not a phrase"],
  ])("%s", async (_name, typed) => {
    const { device, newPhrase, expectNothingChanged } = await refused();
    const phrase = typed(device);
    await enter(phrase);
    await screen.findByText(copy.errors.wrongPhrase);
    expect(screen.getByText(refusalOf(mode))).toBeTruthy();
    expect(screen.getByTestId("sync-current-phrase-input").props.value).toBe(phrase);
    await expectNothingChanged();

    await enter(newPhrase);
    await screen.findByText(copy.acceptedStatus);
  });

  const REQUESTS = [
    ...(mode === "managed" ? ["GET /auth/session", "POST /auth/sync-session"] : []),
    "GET /sync/recovery-key",
    "GET /sync/capabilities",
  ];

  it.each(REQUESTS.flatMap((route) => [[route, "break"] as const, [route, "refuse"] as const]))(
    "a failed %s (%s)",
    async (route, act) => {
      const { server, newPhrase, expectNothingChanged } = await refused();
      server.onNext(route, act);
      await enter(newPhrase);
      await screen.findByTestId("sync-current-phrase-error");
      expect(screen.getByText(refusalOf(mode))).toBeTruthy();
      await expectNothingChanged();
    },
  );

  it.each(REQUESTS)("the screen closed during %s", async (route) => {
    const { server, view, newPhrase, expectNothingChanged } = await refused();
    server.onNext(route, "hold");
    await enter(newPhrase);
    await waitFor(() => expect(server.isHeld()).toBe(true));
    await view.unmount();
    await server.release();
    await expectNothingChanged();
  });
});

describe.each([
  ["this account's", ACCOUNT],
  // Stored before keys were bound to accounts.
  ["no account's", null],
])("%s key, while the account has another one", (_name, accountId) => {
  async function refusedForAnotherKey() {
    const server = installServer();
    const other = phone("self_hosted");
    await backUpInBackground(other);
    const device = phone("self_hosted", {
      preferences: { accountId, lastRemoteGeneration: START.getTime() },
    });
    const secrets = await device.held();
    await open(device);
    await backUp();
    await screen.findByText(refusalOf("self_hosted"));
    jest.mocked(openConfirmation).mockClear();
    return { server, device, other, secrets };
  }

  it("is replaced after the confirm and the device check", async () => {
    const { device, other } = await refusedForAnotherKey();
    await enter(other.phrase);
    await screen.findByText(copy.acceptedStatus);
    expect(questions()).toEqual([copy.replaceKeyPrompt]);
    // Nothing enrolled, or web: the confirm alone is enough.
    expect(jest.mocked(requestSensitiveActionChallenge).mock.calls).toEqual([
      [
        copy.replaceKeyDeviceAuthPrompt,
        { allowWebBypass: true, proceedWithoutDeviceSecurity: true },
      ],
    ]);
    expect((await device.held()).masterKeyHex).toBe((await other.held()).masterKeyHex);
  });

  it("stays when the confirm is dismissed", async () => {
    const { device, other, secrets } = await refusedForAnotherKey();
    jest.mocked(openConfirmation).mockResolvedValue(false);
    await enter(other.phrase);
    await waitFor(() => expect(questions()).toEqual([copy.replaceKeyPrompt]));
    await isIdle();
    expect(requestSensitiveActionChallenge).not.toHaveBeenCalled();
    expect(await device.held()).toEqual(secrets);
    expect(screen.getByText(refusalOf("self_hosted"))).toBeTruthy();
  });

  it.each([
    ["cancelled", null],
    ["failed", account.errors.deviceAuthFailed],
    ["unavailable", account.errors.deviceAuthUnavailable],
  ] as const)("stays when the device check is %s", async (reason, message) => {
    const { device, other, secrets } = await refusedForAnotherKey();
    jest.mocked(requestSensitiveActionChallenge).mockResolvedValue({ ok: false, reason });
    await enter(other.phrase);
    await waitFor(() => expect(requestSensitiveActionChallenge).toHaveBeenCalledTimes(1));
    await isIdle();
    if (message) {
      expect(screen.getByTestId("sync-current-phrase-error")).toHaveTextContent(message);
    } else {
      expect(screen.queryByTestId("sync-current-phrase-error")).toBeNull();
    }
    expect(await device.held()).toEqual(secrets);
    expect(screen.getByText(refusalOf("self_hosted"))).toBeTruthy();

    jest.mocked(requestSensitiveActionChallenge).mockResolvedValue({ ok: true });
    await press("sync-current-phrase-submit");
    await screen.findByText(copy.acceptedStatus);
  });
});

it("asks for consent again once it was withdrawn, and sends nothing without it", async () => {
  const { server, device, newPhrase } = await phraseChangedElsewhere("managed");
  const before = await device.held();
  await open(device);
  await backUp();
  await screen.findByText(refusalOf("managed"));
  device.readStored().dataSharingConsent = {};
  const requests = server.seen.length;
  await enter(newPhrase);
  await press("data-sharing-consent-decline");
  await isIdle();
  expect(server.seen).toHaveLength(requests);
  expect(await device.held()).toEqual(before);
  expect(screen.getByText(refusalOf("managed"))).toBeTruthy();
});

it("the typed phrase and the field are gone once the screen is opened again", async () => {
  const { device } = await phraseChangedElsewhere("managed");
  const view = await open(device);
  await backUp();
  await fireEvent.changeText(await screen.findByTestId("sync-current-phrase-input"), "some words");
  await view.unmount();
  await open(device);
  await backUp();
  expect((await screen.findByTestId("sync-current-phrase-input")).props.value).toBe("");
});

describe.each(MODES)("%s: a phone that made its own phrase before it found the backup", (mode) => {
  const restoreCopy = getRestorePhraseCopy("en");
  const refusal = getExistingBackupCopy("en").otherPhraseError;

  async function refusedRestore() {
    const server = installServer();
    const old = phone(mode);
    await backUpInBackground(old);
    const backup = server.kept.blob;
    const device = phone(mode);
    const { masterKeyHex, wrappedKey } = await device.held();
    const view = await open(device);
    await press("settings-sync-restore-button");
    await screen.findByText(refusal);
    const secrets = await device.held();
    expect(secrets).toMatchObject({ masterKeyHex, wrappedKey });
    jest.mocked(openConfirmation).mockClear();
    jest.mocked(requestSensitiveActionChallenge).mockClear();
    return {
      server,
      old,
      device,
      view,
      secrets,
      expectNothingChanged: async () => {
        expect(await device.held()).toEqual(secrets);
        expect(device.storage.replaceAllLocalData).not.toHaveBeenCalled();
        expect(server.kept.blob).toBe(backup);
        expect(opens(old.phrase, server)).toBe(true);
      },
    };
  }

  it("takes the backup's phrase after the question and the device check, then restores", async () => {
    const { server, old, device, secrets } = await refusedRestore();
    const backup = server.kept.blob;
    await enter(old.phrase);
    await screen.findByText(restoreCopy.acceptedStatus);
    expect(questions()).toEqual([restoreCopy.replaceKeyPrompt]);
    expect(requestSensitiveActionChallenge).toHaveBeenCalledTimes(1);
    const { masterKeyHex } = await old.held();
    const held = await device.held();
    expect(held).toEqual({ ...secrets, masterKeyHex, wrappedKey: held.wrappedKey });
    expect(device.storage.replaceAllLocalData).not.toHaveBeenCalled();
    expect(screen.queryByTestId("sync-current-phrase")).toBeNull();

    await press("settings-sync-restore-button");
    await waitFor(() => expect(device.storage.replaceAllLocalData).toHaveBeenCalledTimes(1));
    expect(questions()).toEqual([restoreCopy.replaceKeyPrompt, account.restorePrompt]);
    expect(server.kept.blob).toBe(backup);
  });

  it("still restores when the app was closed right after the key was replaced", async () => {
    const { old, device, view } = await refusedRestore();
    await enter(old.phrase);
    await screen.findByText(restoreCopy.acceptedStatus);
    await view.unmount();
    expect(device.storage.replaceAllLocalData).not.toHaveBeenCalled();

    await open(device);
    await press("settings-sync-restore-button");
    await waitFor(() => expect(device.storage.replaceAllLocalData).toHaveBeenCalledTimes(1));
  });

  it("changes nothing for a wrong phrase", async () => {
    const { device, expectNothingChanged } = await refusedRestore();
    for (const phrase of [createRecoveryPhrase(), device.phrase, "not a phrase"]) {
      await enter(phrase);
      await screen.findByText(restoreCopy.errors.wrongPhrase);
      await expectNothingChanged();
    }
    expect(questions()).toEqual([]);
  });

  it("changes nothing when the question or the device check is cancelled", async () => {
    const { old, expectNothingChanged } = await refusedRestore();
    jest.mocked(openConfirmation).mockResolvedValueOnce(false);
    await enter(old.phrase);
    await waitFor(() => expect(questions()).toEqual([restoreCopy.replaceKeyPrompt]));
    await isIdle();
    expect(requestSensitiveActionChallenge).not.toHaveBeenCalled();
    await expectNothingChanged();

    jest
      .mocked(requestSensitiveActionChallenge)
      .mockResolvedValueOnce({ ok: false, reason: "cancelled" });
    await press("sync-current-phrase-submit");
    await waitFor(() => expect(requestSensitiveActionChallenge).toHaveBeenCalledTimes(1));
    await isIdle();
    await expectNothingChanged();
    expect(screen.getByText(refusal)).toBeTruthy();
  });

  it.each(["signed out", "signed in to another account"])(
    "drops an answer that arrives after the phone was %s",
    async (change) => {
      const { server, old, device, secrets } = await refusedRestore();
      server.onNext("GET /sync/recovery-key", "hold");
      await enter(old.phrase);
      await waitFor(() => expect(server.isHeld()).toBe(true));
      const next = change === "signed out" ? null : await phone(mode).held();
      await (next
        ? device.secretStore.writeSyncSecrets(next)
        : device.secretStore.clearSyncSecrets());
      await server.release();

      await screen.findByText(restoreCopy.errors.superseded);
      expect(await device.secretStore.readSyncSecrets()).toEqual(next);
      expect(next?.masterKeyHex).not.toBe(secrets.masterKeyHex);
      expect(device.storage.replaceAllLocalData).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["GET /sync/blob", "break"],
    ["GET /sync/blob", "refuse"],
    ["GET /sync/recovery-key", "break"],
    ["GET /sync/recovery-key", "refuse"],
  ] as const)("shows no field after a failed %s (%s)", async (route, act) => {
    const server = installServer();
    await backUpInBackground(phone(mode));
    const device = phone(mode);
    await open(device);
    server.onNext(route, act);
    await press("settings-sync-restore-button");
    await screen.findByTestId("settings-sync-actions-error-banner");
    expect(screen.queryByText(refusal)).toBeNull();
    expect(screen.queryByTestId("sync-current-phrase")).toBeNull();
  });

  it.each(["managed_recovery_key_overwrite", "recovery_key_conflict"])(
    "shows no field when the server answers a restore with %s",
    async (error) => {
      const server = installServer();
      await backUpInBackground(phone(mode));
      await open(phone(mode));
      server.onNext("GET /sync/blob", { error });
      await press("settings-sync-restore-button");
      await screen.findByTestId("settings-sync-actions-error-banner");
      expect(screen.queryByText(refusalOf(mode))).toBeNull();
      expect(screen.queryByTestId("sync-current-phrase")).toBeNull();
    },
  );

  it("shows no field for a damaged backup of its own", async () => {
    const server = installServer();
    const device = phone(mode);
    await backUpInBackground(device);
    server.kept.blob!.ciphertext_base64 = server.kept.blob!.ciphertext_base64.replace(/^..../, "AAAA");
    await open(device);
    await press("settings-sync-restore-button");
    await screen.findByText(account.errors.invalidPayload);
    expect(screen.queryByTestId("sync-current-phrase")).toBeNull();
  });
});

it("a backup stored with the new phrase meanwhile is neither replaced nor lost to the old one", async () => {
  const server = installServer();
  const old = phone("self_hosted");
  await backUpInBackground(old);
  const device = phone("self_hosted");
  await open(device);
  await press("settings-sync-restore-button");
  await screen.findByText(getExistingBackupCopy("en").otherPhraseError);
  await backUpInBackground(device);
  const own = server.kept.blob;
  const secrets = await device.held();

  await enter(old.phrase);
  await screen.findByText(getRestorePhraseCopy("en").errors.wrongPhrase);
  expect(await device.held()).toEqual(secrets);
  expect(server.kept.blob).toBe(own);
  expect(opens(device.phrase, server)).toBe(true);
});

// The account's package and its backup do not belong together: the phrase opens
// the package, but the key in it does not open the backup.
describe.each(MODES)("%s: a phrase whose key does not open the stored backup", (mode) => {
  const PLACES = ["upload", "restore"] as const;
  type Place = (typeof PLACES)[number];

  async function refusedAt(place: Place) {
    const server = installServer();
    await backUpInBackground(phone(mode));
    const writer = phone(mode);
    server.kept.package = rawPackage((await writer.held()).wrappedKey);
    const device = phone(mode, { preferences: { lastRemoteGeneration: START.getTime() } });
    await open(device);
    if (place === "upload") {
      await backUp();
      await screen.findByText(refusalOf(mode));
    } else {
      await press("settings-sync-restore-button");
      await screen.findByText(getExistingBackupCopy("en").otherPhraseError);
    }
    const secrets = await device.held();
    const preferences = device.readStored();
    const backup = server.kept.blob;
    jest.mocked(openConfirmation).mockClear();
    jest.mocked(requestSensitiveActionChallenge).mockClear();
    return {
      server,
      device,
      phrase: writer.phrase,
      accountKey: (await writer.held()).masterKeyHex,
      copy: place === "upload" ? copy : getRestorePhraseCopy("en"),
      expectNothingChanged: async () => {
        expect(questions()).toEqual([]);
        expect(requestSensitiveActionChallenge).not.toHaveBeenCalled();
        expect(await device.held()).toEqual(secrets);
        expect(device.readStored()).toEqual(preferences);
        expect(device.storage.replaceAllLocalData).not.toHaveBeenCalled();
        expect(server.kept.blob).toBe(backup);
      },
    };
  }

  it.each(PLACES)("keeps the phone's key and says why, below a refused %s", async (place) => {
    const { phrase, copy: shown, expectNothingChanged } = await refusedAt(place);
    await enter(phrase);
    await screen.findByText(`${shown.errors.backupNotOpened} ${shown.errors.useAnyway}`);
    expect(screen.getByTestId("sync-current-phrase-input").props.value).toBe(phrase);
    await expectNothingChanged();
  });

  it.each(PLACES)("calls a damaged backup damaged, below a refused %s", async (place) => {
    const { server, phrase, copy: shown, expectNothingChanged } = await refusedAt(place);
    const { ciphertext_base64: whole } = server.kept.blob!;
    server.kept.blob!.ciphertext_base64 = whole.replace(/^..../, "AAAA");
    await enter(phrase);
    await screen.findByText(`${shown.errors.backupUnreadable} ${shown.errors.useAnyway}`);
    await expectNothingChanged();
  });

  it.each(PLACES.flatMap((place) => [[place, "break"] as const, [place, "refuse"] as const]))(
    "does not blame the phrase for a failed download, below a refused %s (%s)",
    async (place, act) => {
      const { server, phrase, copy: shown, expectNothingChanged } = await refusedAt(place);
      server.onNext("GET /sync/blob", act);
      await enter(phrase);
      expect(await screen.findByTestId("sync-current-phrase-error")).toHaveTextContent(
        act === "break" ? account.errors.networkFailed : shown.errors.failed,
      );
      await expectNothingChanged();
    },
  );

  it("takes the phrase through Restore access once the phone was cleared", async () => {
    const { device, phrase, accountKey } = await refusedAt("restore");
    await enter(phrase);
    await screen.findByText(new RegExp(copy.errors.useAnyway.slice(0, 40)));
    await screen.unmount();
    await device.secretStore.clearSyncSecrets();
    Object.assign(device.readStored(), {
      setupStatus: "not_configured",
      preparedAt: null,
      accountId: null,
      lastRemoteGeneration: null,
    });

    await open(device);
    await press("settings-sync-account-pane-restore");
    await fireEvent.changeText(await screen.findByTestId("settings-sync-recovery-input"), phrase);
    await fireEvent.changeText(
      screen.getByTestId("settings-sync-login-input"),
      mode === "managed" ? "0123-4567-89ab-cdef" : "home-user",
    );
    await fireEvent.changeText(
      screen.getByTestId("settings-sync-password-input"),
      "made-up password",
    );
    await press("settings-sync-recover-button");
    await waitFor(async () =>
      expect((await device.secretStore.readSyncSecrets())?.masterKeyHex).toBe(accountKey),
    );
  });
});

it.each(MODES)("%s: a newer backup stored while the question is open keeps the phone's key", async (mode) => {
  const server = installServer();
  const other = phone(mode);
  await backUpInBackground(other);
  const device = phone(mode);
  await open(device);
  await press("settings-sync-restore-button");
  await screen.findByText(getExistingBackupCopy("en").otherPhraseError);
  const secrets = await device.held();
  jest.mocked(openConfirmation).mockImplementationOnce(async () => {
    await backUpInBackground(other);
    return true;
  });
  await enter(other.phrase);
  await screen.findByText(getRestorePhraseCopy("en").errors.backupChanged);
  expect(await device.held()).toEqual(secrets);
  const newer = server.kept.blob;

  await press("sync-current-phrase-submit");
  await screen.findByText(getRestorePhraseCopy("en").acceptedStatus);
  expect((await device.held()).masterKeyHex).toBe((await other.held()).masterKeyHex);
  expect(server.kept.blob).toBe(newer);
});
