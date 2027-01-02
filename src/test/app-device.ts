import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDeviceKeyStore } from "../security/device-key-store";
import { createRecoveryPhrase } from "../security/sync-crypto";
import { createSyncSecretStore } from "../security/sync-secret-store";
import { createWipeMarkStore } from "../security/wipe-mark-store";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import type { ManagedCloudAPIClient } from "../sync/managed-cloud-api-client";
import type { SyncAPIClient } from "../sync/sync-api-client";
import type { StateJoinOptions, UploadOverBackupGuard } from "../sync/sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "../sync/sync-contract";
import type { SyncSecretsStart } from "../sync/sync-secrets-start";
import type { AskToJoin, JoinQuestion } from "../sync/sync-state-join-run";
import type { ChangeCredentials, CredentialQuestion } from "../sync/sync-state-phrase-run";
import type { RemovalAnswer, RemovalQuestion } from "../sync/sync-state-removal-question";
import type { RestartQuestion } from "../sync/sync-state-restart-run";
import { acceptedPassword } from "./accepted-password";
import { createAuthenticator } from "./authenticator";
import { createInMemorySecureStoreBackend } from "./secure-store-inventory";

/**
 * The app on one device under protocol v2, as its screens call it: with storage of its
 * own, and with its own copy of every module, so that two devices share no memory and
 * `kill` leaves of the app what its storage holds. The server is whatever `baseURL`
 * names, and with `cloudURL` the account belongs to the account service there. The person
 * says yes to everything, unless a test answers otherwise.
 */

export const NOW = new Date("2026-03-20T08:10:00.000Z");

type Method = keyof SyncAPIClient | keyof ManagedCloudAPIClient;
/** Stands between the device and the server for one kind of request. */
type Between = (send: () => Promise<unknown>) => Promise<unknown>;
/** The requests that change something at a server. */
const CHANGES: readonly Method[] = [
  "writeState",
  "putBackup",
  "replaceRecoveryPackage",
  "attachDevice",
  "removeDevice",
  "issueStatePermission",
];
type Modules = {
  service: typeof import("../sync/sync-client-service");
  setup: typeof import("../sync/sync-setup-service");
  phrase: typeof import("../sync/sync-state-phrase");
  client: typeof import("../sync/sync-api-client");
  cloud: typeof import("../sync/managed-cloud-api-client");
  fetch: typeof import("../sync/redirect-refusing-fetch");
  twoFactor: typeof import("../sync/sync-totp-service");
  deletion: typeof import("../sync/account-deletion-service");
  recovery: typeof import("../sync/sync-account-recovery-service");
  session: typeof import("../sync/sync-account-session-service");
  rotation: typeof import("../sync/managed-recovery-rotation-service");
};
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

function loadApp(deviceKeyStore: object, fetch: FetchLike | undefined, hasProtocolV2 = true): Modules {
  let modules: Modules | undefined;
  jest.isolateModules(() => {
    // Not expo/fetch itself: where a test loaded that one before, jest keeps to its mock.
    const network = "../sync/redirect-refusing-fetch";
    const send = fetch ?? (jest.requireActual("node-fetch") as FetchLike);
    jest.doMock(network, () => ({ ...jest.requireActual(network), redirectRefusingFetch: send }));
    if (jest.requireMock(network).redirectRefusingFetch !== send) {
      throw new Error("this device would use the network of another one");
    }
    jest.doMock("../security/platform-scrypt", () => jest.requireActual("./node-scrypt"));
    jest.doMock("../sync/protocol-v2-switch", () => ({ PROTOCOL_V2_ENABLED: hasProtocolV2 }));
    // No test signs in with a plan token, so there is none to clear.
    const entitlementTokenStore = { clearEntitlementToken: async () => undefined };
    jest.doMock("../sync/app-wipe-scope-secret-stores", () => ({
      deviceKeyStore,
      entitlementTokenStore,
    }));
    // Loaded here and not at the first call, which comes when the modules are shared again.
    const loaded = (module: object) => async () => module;
    jest.doMock("../sync/sync-state-load", () => ({
      loadStateRun: loaded(jest.requireActual("../sync/sync-state-run")),
      loadStateJoinRun: loaded(jest.requireActual("../sync/sync-state-join-run")),
      loadStatePhrase: loaded(jest.requireActual("../sync/sync-state-phrase")),
      loadStateCodeRun: loaded(jest.requireActual("../sync/sync-state-code-run")),
      loadStateRemoveRun: loaded(jest.requireActual("../sync/sync-state-remove-run")),
      loadStateFirstPhrase: loaded(jest.requireActual("../sync/sync-state-first-phrase")),
      loadStateRestartRun: loaded(jest.requireActual("../sync/sync-state-restart-run")),
    }));
    modules = {
      service: jest.requireActual("../sync/sync-client-service"),
      setup: jest.requireActual("../sync/sync-setup-service"),
      phrase: jest.requireActual("../sync/sync-state-phrase"),
      client: jest.requireActual("../sync/sync-api-client"),
      cloud: jest.requireActual("../sync/managed-cloud-api-client"),
      fetch: jest.requireMock(network),
      twoFactor: jest.requireActual("../sync/sync-totp-service"),
      deletion: jest.requireActual("../sync/account-deletion-service"),
      recovery: jest.requireActual("../sync/sync-account-recovery-service"),
      session: jest.requireActual("../sync/sync-account-session-service"),
      rotation: jest.requireActual("../sync/managed-recovery-rotation-service"),
    };
  });
  return modules!;
}

export type Account = { login: string; password: string };

const yes = async () => true;
/** Every device that one no longer listed let in may stay. */
const letAllStay = ({ letIn }: { letIn: readonly { deviceID: string }[] }) =>
  Object.fromEntries(letIn.map(({ deviceID }) => [deviceID, true]));

/** One day, with a value in several fields, as a person would enter it. */
export function dayOf(date: DayLogRecord["date"], notes: string): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), isPeriod: true, flow: "medium", mood: 3, notes };
}

let cloudDevices = 0;

export function createAppDevice(
  baseURL: string,
  label: string,
  {
    createClient,
    cloudURL,
    isEarlierBuild = false,
    fetch,
  }: {
    /** What this device has for a network, in the place of the real one. */
    fetch?: FetchLike;
    /** For a server that is a double: what stands in the place of the HTTP client. */
    createClient?: () => SyncAPIClient;
    /** The account service. It has to take this machine for its proxy. */
    cloudURL?: string;
    /** Begins with a build that has protocol v2 switched off, until it is killed. */
    isEarlierBuild?: boolean;
  } = {},
) {
  const storage = createVolatileWebAppStorage();
  const secretStore = createSyncSecretStore(createInMemorySecureStoreBackend());
  const deviceKeyStore = createDeviceKeyStore(createInMemorySecureStoreBackend());
  let app = loadApp(deviceKeyStore, fetch, !isEarlierBuild);

  const between = new Map<Method, Between>();
  /** Every request to the server, in order. */
  const requests: { method: Method; input: unknown }[] = [];
  /** Called for every request, before `between`. */
  let watch: ((send: () => Promise<unknown>, method: Method) => Promise<unknown>) | null = null;

  const watched = <C extends object>(client: C): C =>
    new Proxy(client, {
      get(target, name) {
        const method = name as Method;
        return (...input: unknown[]) => {
          requests.push({ method, input: input[1] });
          // Read no sooner, so that `putBetween` can stand in for what a double lacks.
          const send = () =>
            (target[name as keyof C] as (...input: unknown[]) => Promise<unknown>)(...input);
          const own = between.get(method);
          const pass = own ? () => own(send) : send;
          return watch ? watch(pass, method) : pass();
        };
      },
    });
  // For a cloud account the app names the hosted addresses, which no test may reach.
  const factory = (url: string): SyncAPIClient =>
    watched(createClient?.() ?? app.client.createSyncAPIClient(cloudURL ? baseURL : url));
  // An address of its own for each device, as at home: the service counts requests by it.
  cloudDevices += 1;
  const address = `10.0.${cloudDevices >> 8}.${cloudDevices & 255}`;
  // The app asks for this one only where the account belongs to the cloud.
  const createCloudClient = (): ManagedCloudAPIClient =>
    watched(
      app.cloud.createManagedCloudAPIClient(cloudURL!, (url, init) => {
        const headers = new Headers(init.headers);
        headers.set("X-Forwarded-For", address);
        return app.fetch.redirectRefusingFetch(url, { ...init, headers });
      }),
    );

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
    givesUpPhraseChange: yes,
    askAboutRemoval: async (question: RemovalQuestion): Promise<RemovalAnswer | null> => ({
      stays: letAllStay(question),
      phrase: question.phrase && "change_later",
    }),
    askAboutCopy: yes,
    askBeforeRestart: async (question: RestartQuestion) => {
      expect(asked.restarts.push(question)).toBeLessThan(10);
      return true;
    },
    askForCredentials: async (question: CredentialQuestion): Promise<ChangeCredentials | null> => {
      expect(asked.credentials.push(question)).toBeLessThan(100);
      return {
        ...(await giveStepUp()),
        ...(question.needsNewPhrase && { recoveryPhrase: shown.at(-1)! }),
      };
    },
    /** Reads the code of the second factor, where the account has one. */
    readCode: null as (() => Promise<string>) | null,
    /** What is typed to confirm an action, in place of the right password. */
    wrongPassword: null as string | null,
  };
  const giveStepUp = async () => ({
    currentPassword: person.wrongPassword ?? account!.password,
    ...(person.readCode && { code: await person.readCode() }),
  });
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

  const askAboutCopy = () => person.askAboutCopy();
  const keyReplacement = { confirmAccountKeyReplacement: yes };

  const stateRun = { deviceKeyStore };
  const readPreferences = () => storage.readSyncPreferencesRecord();
  const source = async () => ({
    storage,
    secretStore,
    preferences: await readPreferences(),
    stateRun,
    apiClientFactory: factory,
    managedClientFactory: createCloudClient,
  });
  const joinOptions = (): StateJoinOptions => ({
    ...stateRun,
    askToJoin: (question) => person.askToJoin(question),
  });
  const draft: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    deviceLabel: label,
    ...(cloudURL
      ? { mode: "managed" }
      : { mode: "self_hosted", endpointInput: baseURL, normalizedEndpoint: baseURL }),
  };
  /** The password was right, and the account wants the code as well. */
  const passChallenge = async ({ challengeID, start }: { challengeID: string; start: SyncSecretsStart }) => {
    const code = await person.readCode!();
    const passed = await app.twoFactor.completeTOTPChallenge(
      draft,
      { challengeID, code },
      factory,
      createCloudClient,
    );
    if (!passed.ok) {
      throw new Error(passed.errorCode);
    }
    return { ...passed.auth, start };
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
    readAccountID: async () => (await readPreferences()).accountId!,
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
      app = loadApp(deviceKeyStore, fetch);
    },
    /**
     * Runs `action` and kills the app at request number `at` before the server gets it, or
     * at change number `at` after the server has made it: a lost answer to a question is
     * the same stop as the one before the next request. `at` can also name a kind of
     * request, for the first one of it. False when the action ended first.
     */
    async killDuring(
      action: () => Promise<unknown>,
      at: number | Method,
      moment: "before" | "after",
    ): Promise<boolean> {
      let count = 0;
      const [place, kinds] =
        typeof at === "string" ? [1, [at]] : [at, moment === "after" ? CHANGES : null];
      const killed = new Promise<true>((resolve) => {
        watch = async (send, method) => {
          if (count < place && kinds?.includes(method) === false) {
            return send();
          }
          count += 1;
          if (count < place) {
            return send();
          }
          if (count === place && moment === "after") {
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
      expect(prepared).toEqual(expect.objectContaining({ ok: true }));
      const { recoveryPhrase } = prepared as Extract<typeof prepared, { ok: true }>;
      shown.push(recoveryPhrase);
      return recoveryPhrase;
    },
    /**
     * With the keys that this device holds. Returns what signs in to the account from now
     * on: the account service makes up the login of a new one.
     */
    async signIn(next: Account, how: "register" | "login" = "login"): Promise<Account> {
      const preferences = { ...(await readPreferences()), ...draft };
      const answer = await app.service.connectSyncAccount(
        storage,
        secretStore,
        preferences,
        next,
        how,
        NOW,
        factory,
        createCloudClient,
        keyReplacement,
      );
      const connected =
        "totpChallengeRequired" in answer
          ? await app.service.finalizeSyncSessionAfterTOTP(
              storage,
              secretStore,
              preferences,
              await passChallenge(answer),
              factory,
              createCloudClient,
              NOW,
              keyReplacement,
            )
          : answer;
      if (!connected.ok) {
        throw new Error(connected.errorCode);
      }
      const made = "accountLogin" in answer ? answer.accountLogin : undefined;
      const known: Account = made ? { ...next, login: made } : next;
      account = known;
      return known;
    },
    /** The keys and the diary stay here. */
    disconnect: async () =>
      app.service.disconnectSyncAccount(
        storage,
        secretStore,
        await readPreferences(),
        factory,
        createCloudClient,
        undefined,
        { clearPartnerShareSecrets: async () => undefined },
      ),
    confirmPhrase: async (phrase = shown.at(-1)!) =>
      expect(await app.phrase.confirmRecoveryPhrase(secretStore, phrase)).toBe("confirmed"),

    upload: async ({ withPassword = false } = {}) =>
      app.service.runSyncUpload(
        storage,
        secretStore,
        await readPreferences(),
        NOW,
        factory,
        createCloudClient,
        guard,
        withPassword ? await giveStepUp() : undefined,
        stateRun,
      ),
    restore: async () =>
      app.service.runSyncRestore(
        storage,
        secretStore,
        await readPreferences(),
        factory,
        createCloudClient,
        undefined,
        undefined,
        stateRun,
      ),
    /** Signs in on a device without keys, and joins with the phrase. */
    recover: async (next: Account, phrase: string) => {
      account = next;
      await storage.writeSyncPreferencesRecord(draft);
      const answer = await app.service.recoverSyncAccess(
        storage,
        secretStore,
        draft,
        next,
        phrase,
        NOW,
        factory,
        createCloudClient,
        keyReplacement,
        joinOptions(),
      );
      return "totpChallengeRequired" in answer
        ? app.service.finalizeSyncRecoveryAfterTOTP(
            storage,
            secretStore,
            draft,
            { ...(await passChallenge(answer)), recoveryPhrase: phrase },
            NOW,
            factory,
            createCloudClient,
            keyReplacement,
            joinOptions(),
          )
        : answer;
    },
    /** From now on the account wants a code, which the person reads. Returns their app. */
    async turnOnTwoFactor() {
      const preferences = await readPreferences();
      const { currentPassword } = await giveStepUp();
      const started = await app.twoFactor.startTOTPEnrollment(
        secretStore,
        preferences,
        { currentPassword },
        factory,
        createCloudClient,
      );
      expect(started).toEqual(expect.objectContaining({ ok: true }));
      const { enrollment } = started as Extract<typeof started, { ok: true }>;
      const authenticator = createAuthenticator(enrollment.secretBase32);
      const turnedOn = await app.twoFactor.verifyTOTPEnrollment(
        secretStore,
        preferences,
        { code: await authenticator.readCode() },
        factory,
        createCloudClient,
      );
      expect(turnedOn).toEqual(expect.objectContaining({ ok: true }));
      person.readCode = authenticator.readCode;
      return {
        ...authenticator,
        recoveryCode: (turnedOn as Extract<typeof turnedOn, { ok: true }>).recoveryCode,
      };
    },
    /** What the account says about its second factor, and about a reset that waits. */
    readTwoFactor: async () =>
      app.session.describeSyncAccountTwoFactor(
        secretStore,
        await readPreferences(),
        factory,
        createCloudClient,
      ),
    /** With the recovery code of the account, by someone who has no code of the second factor. */
    async resetPassword(recoveryCode: string, newPassword: string, login = account!.login) {
      const preferences = await readPreferences();
      const asked = await app.recovery.requestSyncPasswordReset(
        preferences,
        { login, recoveryCode },
        factory,
        createCloudClient,
      );
      return asked.ok
        ? app.recovery.resetSyncAccountPassword(
            storage,
            secretStore,
            preferences,
            { login, resetToken: asked.resetToken, newPassword },
            factory,
            createCloudClient,
          )
        : asked;
    },
    async changePassword(newPassword: string) {
      const changed = await app.recovery.changeSyncAccountPassword(
        secretStore,
        await readPreferences(),
        { ...(await giveStepUp()), newPassword },
        factory,
        createCloudClient,
      );
      if (changed.ok) account = { ...account!, password: newPassword };
      return changed;
    },
    /** With the question to an own server that the screen asks once it shows the code. */
    async makeRecoveryCode() {
      const made = await app.recovery.regenerateSyncAccountRecoveryCode(
        storage,
        secretStore,
        await readPreferences(),
        await giveStepUp(),
        factory,
        createCloudClient,
      );
      return made.ok ? { ...made, ...(await made.endRevokedSession?.()) } : made;
    },
    async turnOffTwoFactor() {
      const turnedOff = await app.twoFactor.disableTOTP(
        secretStore,
        await readPreferences(),
        { currentPassword: account!.password, code: await person.readCode!() },
        factory,
        createCloudClient,
      );
      if (turnedOff.ok) person.readCode = null;
      return turnedOff;
    },
    /** Ends the access of another device. */
    endAccess: async (deviceID: string) =>
      app.service.removeSyncDevice(
        storage,
        secretStore,
        await readPreferences(),
        deviceID,
        await giveStepUp(),
        factory,
        createCloudClient,
      ),
    cancelPasswordReset: async () =>
      app.recovery.cancelPendingPasswordReset(
        storage,
        secretStore,
        await readPreferences(),
        await giveStepUp(),
        factory,
        createCloudClient,
      ),
    /** In the cloud, without protocol v2: another phrase for the same key. */
    async rotatePhrase() {
      const phrase = await app.rotation.prepareManagedRecoveryRotationCandidate(secretStore);
      const rotated = await app.rotation.rotateManagedRecoveryPhrase(
        secretStore,
        await giveStepUp(),
        NOW,
        createCloudClient,
      );
      if (rotated.ok) shown.push(phrase!);
      return rotated;
    },
    /** An invite of this account, for `joinAsGuest` on another device. */
    async invitePartner(): Promise<string> {
      const { managedAuthSessionToken } = (await secretStore.readSyncSecrets())!;
      const issued = await createCloudClient().issuePartnerInvite(managedAuthSessionToken!, {
        accessLevel: "summary",
      });
      if (!issued.ok) {
        throw new Error(issued.errorCode);
      }
      return decodeURIComponent(/[?&]invite_token=([^&#]+)/.exec(issued.result.inviteURL)![1]!);
    },
    /** This device becomes a guest: an account without a password. */
    async joinAsGuest(inviteToken: string) {
      const accepted = await createCloudClient().acceptPartnerInviteAsGuest(inviteToken);
      if (!accepted.ok) {
        throw new Error(accepted.errorCode);
      }
      const kept = await app.service.persistGuestPartnerSession(
        storage,
        secretStore,
        draft,
        accepted.result,
        NOW,
      );
      expect(kept).toEqual(expect.objectContaining({ ok: true }));
    },
    /** The guest's account gets a password, and the service names it. */
    async upgradeGuest(password: string) {
      const upgraded = await app.service.upgradeGuestPartnerAccount(
        storage,
        secretStore,
        await readPreferences(),
        { password: acceptedPassword(password) },
        createCloudClient,
        NOW,
        keyReplacement,
      );
      if (upgraded.ok) account = { login: upgraded.login, password };
      return upgraded;
    },
    readCapabilities: async () =>
      app.service.loadConnectedSyncCapabilities(
        secretStore,
        await readPreferences(),
        factory,
        createCloudClient,
      ),
    /** Deletes the account, and with it everything on this device. */
    deleteAccount: async () =>
      app.deletion.deleteOvumcyAccount(
        storage,
        secretStore,
        {
          deviceKeyStore,
          certPinStore: { clearAll: async () => undefined },
          entitlementTokenStore: { clearEntitlementToken: async () => undefined },
          partnerShareSecretStore: { clearPartnerShareSecrets: async () => undefined },
          wipeMarkStore: createWipeMarkStore(createInMemorySecureStoreBackend()),
        },
        await readPreferences(),
        await giveStepUp(),
        factory,
        createCloudClient,
        { sync: async () => "unavailable" },
        { expectsServerSession: true },
      ),
    /** The phrase entered on a device that is signed in. */
    adopt: async (phrase: string) =>
      app.service.adoptCurrentRecoveryPhrase(
        storage,
        secretStore,
        await readPreferences(),
        phrase,
        () => true,
        keyReplacement,
        factory,
        createCloudClient,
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
        createCloudClient,
      );
      expect(result).toEqual(expect.objectContaining({ ok: true }));
      return (result as Extract<typeof result, { ok: true }>).code;
    },
    remove: async (deviceID: string) =>
      app.service.removeSignedDevice({
        ...(await source()),
        deviceID,
        now: NOW,
        askAboutRemoval: (question) => person.askAboutRemoval(question),
        askAboutCopy,
        phraseQuestions,
      }),
    changePhrase: async () =>
      app.service.changeSignedRecoveryPhrase({
        ...(await source()),
        now: NOW,
        askBeforePhraseChange: async (question) => ({ stays: letAllStay(question) }),
        askAboutCopy,
        phraseQuestions,
      }),
    makeFirstPhrase: async () =>
      app.service.makeFirstRecoveryPhrase({
        ...(await source()),
        showNewPhrase: phraseQuestions.showNewPhrase,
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
