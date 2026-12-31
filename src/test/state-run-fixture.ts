import { utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import { createEmptyDayLogRecord } from "../models/day-log";
import { parseBackupEnvelope } from "../security/protocol-v2-backup-envelope";
import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import { type BuiltEntry, changePhrase } from "../security/protocol-v2-registry-builder";
import type { StoredEpochKey } from "../security/registry-trust-record";
import { createRecoveryPhrase, createSyncSecretsRecord } from "../security/sync-crypto";
import { createSyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import type { SyncRecoveryKeyStepUp, SyncStateWrite } from "../sync/sync-api-client";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import { openAccount } from "../sync/sync-state-join";
import type { ChangeCredentials, CredentialQuestion } from "../sync/sync-state-phrase-run";
import { openServerBackup } from "../sync/sync-state-read";
import type { RemovalAnswer, RemovalQuestion } from "../sync/sync-state-removal-question";
import {
  type AskBeforePhraseChange,
  type CopyQuestion,
  runStatePhraseChange,
  runStateRemoval,
} from "../sync/sync-state-remove-run";
import type { StateRunInput } from "../sync/sync-state-run";
import { createFirstState, saveNextBackup } from "../sync/sync-state-write";
import { keysOf, read } from "./epoch-change-fixture";
import { built, PHRASE_FINGERPRINT } from "./registry-fixture";
import { createInMemorySecureStoreBackend } from "./secure-store-inventory";
import {
  createPhone,
  createSyncStateServer,
  joinWithPhrase,
  type Phone,
  registryOf,
  sealedBlob,
  type StepUp,
  writeEntry,
} from "./sync-state-server";

/** One account with two devices, and the runs of the first one over its whole storage. */

export const NOW = new Date("2026-03-20T08:10:00.000Z");
const MAX_BLOB_BYTES = 1 << 20;
export const own = createSyncSecretsRecord("Phone", NOW);
export const other = createSyncSecretsRecord("Tablet", NOW);
export const FIRST_PHRASE = deriveRecoveryKeys(own.recoveryPhrase);
export const OTHER_PHRASE = deriveRecoveryKeys(other.recoveryPhrase);

export const textOf = async (phone: Phone) =>
  new TextDecoder().decode(openServerBackup(await read(phone))!);

/** The phone began the account with the first phrase, and the tablet joined with it. */
export async function setUp() {
  const server = createSyncStateServer();
  const { deviceID } = own.record.device;
  const phone = createPhone(server, "phone", { deviceID });
  const { storage, keyStore } = phone.context.stores;
  await createFirstState(phone.context, {
    label: "Phone",
    recovery: FIRST_PHRASE,
    phraseFingerprint: PHRASE_FINGERPRINT,
    snapshot: utf8ToBytes("first"),
    maxBlobBytes: MAX_BLOB_BYTES,
  });
  const tablet = createPhone(server, "tablet");
  const { epochKey } = await joinWithPhrase(tablet, server, FIRST_PHRASE);

  const preferences = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted" as const,
    endpointInput: "https://sync.example.test",
    normalizedEndpoint: "https://sync.example.test",
  };
  const diary = storage as LocalAppStorage;
  await diary.writeSyncPreferencesRecord(preferences);
  await diary.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-03-01"), isPeriod: true });
  const secretStore = createSyncSecretStore(createInMemorySecureStoreBackend());
  await secretStore.writeSyncSecrets(own.record);

  const attached = new Set([deviceID, tablet.context.deviceID]);
  /** The one device id that the session of this phone is bound to. */
  const session = { boundTo: deviceID };
  const client = {
    ...server.api,
    getCapabilities: async () => ({
      ok: true,
      capabilities: { protocolVersions: [1, 2], maxBlobBytes: MAX_BLOB_BYTES },
    }),
    attachDevice: jest.fn(async (_: string, input: { deviceID: string }): Promise<unknown> => {
      if (session.boundTo !== input.deviceID) {
        return { ok: false, errorCode: "session_device_bound" };
      }
      attached.add(input.deviceID);
      return { ok: true };
    }),
    listDevices: jest.fn(async () => ({
      ok: true,
      devices: [...attached].map((id) => ({ deviceID: id })),
    })),
    removeDevice: jest.fn(async (_: string, input: { deviceID: string }): Promise<unknown> => {
      attached.delete(input.deviceID);
      return { ok: true };
    }),
  };
  const screen = { isOpen: true };
  const input: StateRunInput = {
    storage: storage as StateRunInput["storage"],
    secretStore,
    keyStore: keyStore as StateRunInput["keyStore"],
    preferences,
    connect: async () => ({
      ok: true,
      baseURL: "https://sync.example.test",
      sessionToken: "session",
      secrets: await secretStore.readSyncSecrets(),
    }),
    createClient: () => client as never,
    authorizePhraseChange: jest.fn(),
    isScreenOpen: () => {
      // Else a run that never ends would hang the test.
      expect(server.requests.length).toBeLessThan(300);
      return screen.isOpen;
    },
  };
  const askAboutRemoval = jest.fn(
    async (question: RemovalQuestion): Promise<RemovalAnswer | null> => ({
      stays: Object.fromEntries(question.letIn.map(({ deviceID: id }) => [id, false])),
      phrase: question.phrase && "change_later",
    }),
  );
  const askAboutCopy = jest.fn(async (_: CopyQuestion) => false);
  const remove = (id = tablet.context.deviceID) =>
    runStateRemoval({ ...input, deviceID: id, now: NOW, askAboutRemoval, askAboutCopy });
  return {
    server,
    phone,
    tablet,
    epochKey,
    client,
    attached,
    session,
    screen,
    input,
    remove,
    askAboutRemoval,
    askAboutCopy,
  };
}

export type Setup = Awaited<ReturnType<typeof setUp>>;

/** The person at a change of the phrase, for either kind of account. */
export async function setUpPhrase(kind: "self_hosted" | "managed" = "self_hosted") {
  const setup = await setUp();
  const { server, askAboutCopy } = setup;
  const isManaged = kind === "managed";
  const preferences = { ...setup.input.preferences, mode: kind };
  await setup.input.storage.writeSyncPreferencesRecord(preferences);
  const account = { password: createRecoveryPhrase(), code: "123456" };
  const credentials: Required<SyncRecoveryKeyStepUp> = {
    currentPassword: account.password,
    // The next one, once the server has used this one up.
    get code() {
      return account.code;
    },
  };
  const permissions: Extract<StepUp, { permissions: unknown }>["permissions"] = [];
  server.requireStepUp(isManaged ? { permissions } : account);
  const authorizePhraseChange = jest.fn(
    async ({
      operation,
      recoveryKeyID,
      stepUp,
    }: Parameters<StateRunInput["authorizePhraseChange"]>[0]): ReturnType<
      StateRunInput["authorizePhraseChange"]
    > => {
      if (!isManaged) {
        return { ok: true, authorization: stepUp };
      }
      if (stepUp.currentPassword !== credentials.currentPassword) {
        return { ok: false, errorCode: "invalid_current_password" };
      }
      const permission = createRecoveryPhrase();
      permissions.splice(0, permissions.length, {
        permission,
        recoveryKeyID,
        operation,
      });
      return { ok: true, authorization: { permission } };
    },
  );
  const connect = jest.fn(setup.input.connect);
  const input = { ...setup.input, preferences, authorizePhraseChange, connect };

  /** Every phrase that was shown here, in order. */
  const shown: string[] = [];
  const showNewPhrase = jest.fn(async (recoveryPhrase: string) => {
    shown.push(recoveryPhrase);
    return true;
  });
  const askForCredentials = jest.fn(
    async ({ needsNewPhrase }: CredentialQuestion): Promise<ChangeCredentials | null> => {
      // Else a refusal that never ends would hang the test.
      expect(askForCredentials.mock.calls.length).toBeLessThan(10);
      return { ...credentials, ...(needsNewPhrase && { recoveryPhrase: shown.at(-1)! }) };
    },
  );
  const askBeforePhraseChange = jest.fn(
    async ({ letIn }: Parameters<AskBeforePhraseChange>[0]): ReturnType<AskBeforePhraseChange> => ({
      stays: Object.fromEntries(letIn.map(({ deviceID }) => [deviceID, false])),
    }),
  );
  const phraseQuestions = { showNewPhrase, askForCredentials };
  const change = () =>
    runStatePhraseChange({
      ...input,
      now: NOW,
      askBeforePhraseChange,
      askAboutCopy,
      phraseQuestions,
    });
  /** With `change_now` for the phrase. */
  const removeWithPhrase = (deviceID = setup.tablet.context.deviceID) =>
    runStateRemoval({
      ...input,
      deviceID,
      now: NOW,
      askAboutRemoval: async ({ letIn }) => ({
        stays: Object.fromEntries(letIn.map((one) => [one.deviceID, false])),
        phrase: "change_now",
      }),
      askAboutCopy,
      phraseQuestions,
    });
  return {
    ...setup,
    ...phraseQuestions,
    input,
    connect,
    credentials,
    permissions,
    shown,
    askBeforePhraseChange,
    change,
    removeWithPhrase,
  };
}

export type PhraseSetup = Awaited<ReturnType<typeof setUpPhrase>>;

let finders = 0;

/** What a new phone that knows only this phrase gets from the server. */
export async function openWith({ server }: Pick<Setup, "server">, recoveryPhrase: string) {
  finders += 1;
  const { context } = createPhone(server, `finder ${finders}`);
  const result = await openAccount(context, deriveRecoveryKeys(recoveryPhrase));
  return result.status === "opened"
    ? new TextDecoder().decode(result.account.backup!.snapshot)
    : result.status;
}

export const writes = ({ server }: Pick<Setup, "server">) =>
  server.sent("writeState") as SyncStateWrite[];
export const isListed = ({ server }: Pick<Setup, "server">, { context }: Phone) =>
  registryOf(server.state.entries)!.newest.body.devices.some(
    ({ device_id: id }) => id === context.deviceID,
  );
export const epochOf = ({ server }: Pick<Setup, "server">) =>
  registryOf(server.state.entries)!.newest.body.epoch;

export async function saveAs({ context }: Phone, text: string): Promise<void> {
  const input = { readSnapshot: async () => utf8ToBytes(text), maxBlobBytes: MAX_BLOB_BYTES };
  const asked = await saveNextBackup(context, input);
  const { shown: agreed } = asked as Extract<typeof asked, { status: "ask_first" }>;
  expect(await saveNextBackup(context, { ...input, agreed })).toMatchObject({ status: "saved" });
}

/** The tablet sets another phrase, with a backup of its own under the new key. */
export async function setPhraseOnTablet({
  server,
  tablet,
  epochKey,
}: Pick<Setup, "server" | "tablet" | "epochKey">): Promise<BuiltEntry> {
  const signer = await keysOf(tablet);
  const registry = registryOf(server.state.entries)!;
  const entry = built(changePhrase({ registry, signer, epochKey, newPhrase: OTHER_PHRASE }));
  const { generation, ciphertextBase64 } = server.state.blob!;
  const { envelope } = parseBackupEnvelope(toByteArray(ciphertextBase64)) as {
    envelope: { head: Uint8Array };
  };
  const blob = sealedBlob({
    registry: entry.registry,
    author: signer,
    epochKey: entry.epochKey as StoredEpochKey,
    counter: generation + 1,
    snapshot: utf8ToBytes("from the tablet"),
    prevHead: envelope.head,
  });
  await writeEntry(server, entry, signer, blob);
  return entry;
}

/** Then a laptop joins with the phrase that the tablet set. */
export async function letLaptopIn(setup: Setup): Promise<Phone> {
  await setPhraseOnTablet(setup);
  const laptop = createPhone(setup.server, "laptop");
  await joinWithPhrase(laptop, setup.server, OTHER_PHRASE);
  setup.attached.add(laptop.context.deviceID);
  return laptop;
}

export const damage = ({ server }: Pick<Setup, "server">) => {
  const { blob } = server.state;
  const bytes = toByteArray(blob!.ciphertextBase64);
  bytes[bytes.length - 1]! ^= 1;
  server.state = {
    ...server.state,
    blob: { ...blob!, ciphertextBase64: fromByteArray(bytes) },
  };
};
