import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDeviceKeyStore } from "../security/device-key-store";
import { createRecoveryPhrase } from "../security/sync-crypto";
import { createSyncSecretStore } from "../security/sync-secret-store";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import type { SyncAPIClient } from "../sync/sync-api-client";
import type { StateJoinOptions, UploadOverBackupGuard } from "../sync/sync-client-service";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import type { AskToJoin, JoinQuestion } from "../sync/sync-state-join-run";
import type { ChangeCredentials, CredentialQuestion } from "../sync/sync-state-phrase-run";
import type { RemovalAnswer, RemovalQuestion } from "../sync/sync-state-removal-question";
import type { RestartQuestion } from "../sync/sync-state-restart-run";
import { createInMemorySecureStoreBackend } from "./secure-store-inventory";

/**
 * The app on one device under protocol v2, as its screens call it: with storage of its
 * own, and with its own copy of every module, so that two devices share no memory and
 * `kill` leaves of the app what its storage holds. The server is whatever `baseURL`
 * names. The person says yes to everything, unless a test answers otherwise.
 */

export const NOW = new Date("2026-03-20T08:10:00.000Z");

type Method = keyof SyncAPIClient;
/** Stands between the device and the server for one kind of request. */
type Between = (send: () => Promise<unknown>) => Promise<unknown>;
/** The requests that change something at the server. */
const CHANGES: readonly Method[] = [
  "writeState",
  "putBackup",
  "replaceRecoveryPackage",
  "attachDevice",
  "removeDevice",
];
type Modules = {
  service: typeof import("../sync/sync-client-service");
  setup: typeof import("../sync/sync-setup-service");
  phrase: typeof import("../sync/sync-state-phrase");
  client: typeof import("../sync/sync-api-client");
};

function loadApp(deviceKeyStore: object): Modules {
  let modules: Modules | undefined;
  jest.isolateModules(() => {
    jest.doMock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));
    jest.doMock("../sync/protocol-v2-switch", () => ({ PROTOCOL_V2_ENABLED: true }));
    jest.doMock("../sync/app-wipe-scope-secret-stores", () => ({ deviceKeyStore }));
    // Loaded here and not at the first call, which comes when the modules are shared again.
    jest.doMock("../sync/sync-state-load", () => {
      const run = jest.requireActual("../sync/sync-state-run");
      const join = jest.requireActual("../sync/sync-state-join-run");
      const phrase = jest.requireActual("../sync/sync-state-phrase");
      const code = jest.requireActual("../sync/sync-state-code-run");
      const remove = jest.requireActual("../sync/sync-state-remove-run");
      const first = jest.requireActual("../sync/sync-state-first-phrase");
      const restart = jest.requireActual("../sync/sync-state-restart-run");
      return {
        loadStateRun: async () => run,
        loadStateJoinRun: async () => join,
        loadStatePhrase: async () => phrase,
        loadStateCodeRun: async () => code,
        loadStateRemoveRun: async () => remove,
        loadStateFirstPhrase: async () => first,
        loadStateRestartRun: async () => restart,
      };
    });
    modules = {
      service: jest.requireActual("../sync/sync-client-service"),
      setup: jest.requireActual("../sync/sync-setup-service"),
      phrase: jest.requireActual("../sync/sync-state-phrase"),
      client: jest.requireActual("../sync/sync-api-client"),
    };
  });
  return modules!;
}

export type Account = { login: string; password: string };

/** One day, with a value in several fields, as a person would enter it. */
export function dayOf(date: DayLogRecord["date"], notes: string): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), isPeriod: true, flow: "medium", mood: 3, notes };
}

export function createAppDevice(
  baseURL: string,
  label: string,
  /** For a server that is a double: what stands in the place of the HTTP client. */
  createClient?: () => SyncAPIClient,
) {
  const storage = createVolatileWebAppStorage();
  const secretStore = createSyncSecretStore(createInMemorySecureStoreBackend());
  const deviceKeyStore = createDeviceKeyStore(createInMemorySecureStoreBackend());
  let app = loadApp(deviceKeyStore);

  const between = new Map<Method, Between>();
  /** Every request to the server, in order. */
  const requests: { method: Method; input: unknown }[] = [];
  /** Called for every request, before `between`. */
  let watch: ((send: () => Promise<unknown>, method: Method) => Promise<unknown>) | null = null;

  const factory = (url: string): SyncAPIClient => {
    const client = createClient?.() ?? app.client.createSyncAPIClient(url);
    return new Proxy(client, {
      get(target, name) {
        const method = name as Method;
        const call = target[method] as (...input: unknown[]) => Promise<unknown>;
        return (...input: unknown[]) => {
          requests.push({ method, input: input[1] });
          const send = () => call(...input);
          const own = between.get(method);
          const pass = own ? () => own(send) : send;
          return watch ? watch(pass, method) : pass();
        };
      },
    });
  };
  const noCloud = () => {
    throw new Error("no cloud in this test");
  };

  /** Every phrase that this device has shown, in order. */
  const shown: string[] = [];
  let account: Account | null = null;
  /** What the person was asked, in order. */
  const asked = {
    joins: [] as JoinQuestion[],
    uploads: [] as (string | undefined)[],
    restarts: [] as RestartQuestion[],
    credentials: [] as CredentialQuestion[],
  };
  /** The codes that the person types when this device joins. */
  const typed = { keepCodes: [] as string[] };
  /** The person at this device. A test replaces an answer to say no. */
  const person = {
    askToJoin: (async (question) => {
      // Else a question that never ends would hang the test.
      expect(asked.joins.push(question)).toBeLessThan(10);
      return typed;
    }) as AskToJoin,
    overBackup: async (reason: string | undefined) => {
      asked.uploads.push(reason);
      return true;
    },
    givesUpPhraseChange: async () => true,
    askAboutRemoval: async ({
      letIn,
      phrase,
    }: RemovalQuestion): Promise<RemovalAnswer | null> => ({
      stays: Object.fromEntries(letIn.map(({ deviceID }) => [deviceID, true])),
      phrase: phrase && "change_later",
    }),
    askAboutCopy: async () => true,
    askBeforeRestart: async (question: RestartQuestion) => {
      expect(asked.restarts.push(question)).toBeLessThan(10);
      return true;
    },
    askForCredentials: async (question: CredentialQuestion): Promise<ChangeCredentials | null> => {
      expect(asked.credentials.push(question)).toBeLessThan(100);
      return {
        currentPassword: account!.password,
        ...(question.needsNewPhrase && { recoveryPhrase: shown.at(-1)! }),
      };
    },
  };
  const phraseQuestions = {
    showNewPhrase: async (recoveryPhrase: string) => {
      shown.push(recoveryPhrase);
      return true;
    },
    askForCredentials: (question: CredentialQuestion) => person.askForCredentials(question),
  };
  const guard: UploadOverBackupGuard = {
    confirmUploadOverExistingBackup: (_, reason) => person.overBackup(reason),
    confirmGivingUpPhraseChange: () => person.givesUpPhraseChange(),
  };

  const stateRun = { deviceKeyStore };
  const readPreferences = () => storage.readSyncPreferencesRecord();
  const source = async () => ({
    storage,
    secretStore,
    preferences: await readPreferences(),
    stateRun,
    apiClientFactory: factory,
    managedClientFactory: noCloud,
  });
  const joinOptions = (): StateJoinOptions => ({
    ...stateRun,
    askToJoin: (question) => person.askToJoin(question),
  });
  const draft = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted" as const,
    endpointInput: baseURL,
    normalizedEndpoint: baseURL,
    deviceLabel: label,
  };

  const device = {
    storage,
    secretStore,
    deviceKeyStore,
    requests,
    shown,
    asked,
    typed,
    person,
    readID: async () => (await secretStore.readSyncSecrets())!.device.deviceID,
    readSession: async () => (await secretStore.readSyncSecrets())!.authSessionToken!,
    writeDay: (day: DayLogRecord) => storage.writeDayLogRecord(day),
    /** The whole diary, record by record. */
    readDays: () => storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31"),

    /** From now on every request of this kind goes through `next`; null ends that. */
    putBetween(method: Method, next: Between | null) {
      if (next) {
        between.set(method, next);
      } else {
        between.delete(method);
      }
    },
    /** The system ends the app: only the storage is left, and the app starts again. */
    kill() {
      watch = null;
      app = loadApp(deviceKeyStore);
    },
    /**
     * Runs `action` and kills the app at request number `at` before the server gets it, or
     * at change number `at` after the server has made it: a lost answer to a question is
     * the same stop as the one before the next request. False when the action ended first.
     */
    async killDuring(
      action: () => Promise<unknown>,
      at: number,
      moment: "before" | "after",
    ): Promise<boolean> {
      let count = 0;
      const killed = new Promise<true>((resolve) => {
        watch = async (send, method) => {
          if (moment === "after" && !CHANGES.includes(method)) {
            return send();
          }
          count += 1;
          if (count < at) {
            return send();
          }
          if (count === at && moment === "after") {
            await send();
          }
          resolve(true);
          // The app that asked is gone: nobody hears the answer.
          return new Promise(() => undefined);
        };
      });
      const isKilled = await Promise.race([killed, action().then(() => false)]);
      device.kill();
      return isKilled;
    },

    /** A new account from this device, whose person keeps the phrase. Returns that phrase. */
    async register(next: Account): Promise<string> {
      const recoveryPhrase = await device.prepare();
      await device.signIn(next, "register");
      await device.confirmPhrase();
      return recoveryPhrase;
    },
    /** Makes keys on this device, and shows their phrase. */
    async prepare(): Promise<string> {
      const prepared = await app.setup.prepareSyncSetup(
        storage,
        secretStore,
        draft,
        NOW,
        true,
        deviceKeyStore,
      );
      if (!prepared.ok) {
        throw new Error(prepared.errorCode);
      }
      shown.push(prepared.recoveryPhrase);
      return prepared.recoveryPhrase;
    },
    /** With the keys that this device holds. */
    async signIn(next: Account, how: "register" | "login" = "login") {
      const connected = await app.service.connectSyncAccount(
        storage,
        secretStore,
        await readPreferences().then((stored) => ({ ...stored, ...draft })),
        next,
        how,
        NOW,
        factory,
        noCloud,
        { confirmAccountKeyReplacement: async () => true },
      );
      expect(connected).toMatchObject({ ok: true });
      account = next;
    },
    confirmPhrase: async (phrase = shown.at(-1)!) =>
      expect(await app.phrase.confirmRecoveryPhrase(secretStore, phrase)).toBe("confirmed"),

    upload: async () =>
      app.service.runSyncUpload(
        storage,
        secretStore,
        await readPreferences(),
        NOW,
        factory,
        noCloud,
        guard,
        undefined,
        stateRun,
      ),
    restore: async () =>
      app.service.runSyncRestore(
        storage,
        secretStore,
        await readPreferences(),
        factory,
        noCloud,
        undefined,
        undefined,
        stateRun,
      ),
    /** Signs in on a device without keys, and joins with the phrase. */
    recover: async (next: Account, phrase: string) => {
      account = next;
      await storage.writeSyncPreferencesRecord(draft);
      return app.service.recoverSyncAccess(
        storage,
        secretStore,
        draft,
        next,
        phrase,
        NOW,
        factory,
        noCloud,
        { confirmAccountKeyReplacement: async () => true },
        joinOptions(),
      );
    },
    /** The phrase entered on a device that is signed in. */
    adopt: async (phrase: string) =>
      app.service.adoptCurrentRecoveryPhrase(
        storage,
        secretStore,
        await readPreferences(),
        phrase,
        () => true,
        { confirmAccountKeyReplacement: async () => true },
        factory,
        noCloud,
        joinOptions(),
      ),
    readList: async () => app.service.readSignedDevices(await source()),
    readCode: async () => {
      const result = await app.service.readSyncDeviceCode(
        storage,
        secretStore,
        await readPreferences(),
        stateRun,
        factory,
        noCloud,
      );
      if (!result.ok) {
        throw new Error(result.errorCode);
      }
      return result.code;
    },
    remove: async (deviceID: string) =>
      app.service.removeSignedDevice({
        ...(await source()),
        deviceID,
        now: NOW,
        askAboutRemoval: (question) => person.askAboutRemoval(question),
        askAboutCopy: () => person.askAboutCopy(),
        phraseQuestions,
      }),
    changePhrase: async () =>
      app.service.changeSignedRecoveryPhrase({
        ...(await source()),
        now: NOW,
        askBeforePhraseChange: async ({ letIn }) => ({
          stays: Object.fromEntries(letIn.map(({ deviceID }) => [deviceID, true])),
        }),
        askAboutCopy: () => person.askAboutCopy(),
        phraseQuestions,
      }),
    restart: async () =>
      app.service.restartSignedState({
        ...(await source()),
        now: NOW,
        askBeforeRestart: (question) => person.askBeforeRestart(question),
        phraseQuestions,
      }),
    readPhraseNews: async () =>
      app.service.readUntoldPhraseNews({ storage, secretStore, stateRun }),
    /** The person reads what the screen says about the phrase, so that it does not come again. */
    async readNewsAndConfirm() {
      const news = await device.readPhraseNews();
      if (news && "told" in news) {
        expect(await app.service.keepPhraseNewsTold({ storage, stateRun }, news.told)).toBe(true);
      }
      return news;
    },
  };
  return device;
}

export type AppDevice = ReturnType<typeof createAppDevice>;

/** A login and a password that nobody used before. */
export function createAccount(): Account {
  const words = () => createRecoveryPhrase().split(" ");
  return {
    login: `v2-${words().slice(0, 4).join("-")}@example.test`,
    password: `Aa1!${words().slice(0, 5).join("-")}`,
  };
}
