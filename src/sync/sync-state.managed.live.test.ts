import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import { type AppDevice, createAccount, createAppDevice, dayOf } from "../test/app-device";
import { FULL_DIARY, readFullDiary, writeFullDiary } from "../test/full-diary";
import {
  createRunKey,
  findFreeAddress,
  type OwnServer,
  startOwnAccountService,
  startOwnSyncServer,
} from "../test/own-live-server";
import { createPhone, LOST } from "../test/sync-state-server";
import { createCanaryScanner, makeCanaryToken } from "../test/verification/canary";
import { createSecretCollector, scanExchanges } from "../test/verification/device-secrets";
import { createTrafficHarness, type TrafficHarness } from "../test/verification/traffic-harness";
import { createManagedCloudAPIClient, type ManagedCloudAPIClient } from "./managed-cloud-api-client";
import { createSyncAPIClient, type SyncStateWrite } from "./sync-api-client";
import { decodeSyncSnapshot } from "./sync-snapshot-service";
import { openAccount } from "./sync-state-join";

/**
 * Protocol v2 on a cloud account: the app on several devices, a real account service and
 * a real sync server. The test starts both by itself, from the programs that
 * OVUMCY_MANAGED_LIVE_SERVER_BIN and OVUMCY_SYNC_LIVE_SERVER_BIN name, with keys made for
 * the run. After every step the diaries are compared record by record.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));
// The phone's module for it is not there under jest.
jest.mock("../security/platform-scrypt", () => jest.requireActual("../test/node-scrypt"));

const syncBinary = process.env.OVUMCY_SYNC_LIVE_SERVER_BIN ?? "";
const managedBinary = process.env.OVUMCY_MANAGED_LIVE_SERVER_BIN ?? "";
const describeIfLive = syncBinary && managedBinary ? describe : describe.skip;

// The account service gives an account ten sync sessions a minute, and a test waits for more.
jest.setTimeout(300_000);

const A = dayOf("2026-03-01", "first day, on the phone");
const B = dayOf("2026-03-02", "second day, on the tablet");
const C = dayOf("2026-03-03", "third day, on the laptop");
const D = dayOf("2026-03-04", "fourth day, on the phone");

/** Unlike `toMatchObject` it shows the error code of a refusal. */
const DONE = expect.objectContaining({ ok: true });
const DAY_MS = 24 * 60 * 60 * 1000;

type Answer = { ok: boolean; errorCode?: string };

async function waitOutLimit<R extends Answer>(send: () => Promise<R>): Promise<R> {
  for (;;) {
    const answer = await send();
    if (answer.errorCode !== "rate_limited") {
      return answer;
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}

describeIfLive("a cloud account under protocol v2", () => {
  let sync: OwnServer;
  let cloud: OwnServer;
  let adminURL = "";
  const adminToken = createRunKey();
  let finders = 0;
  const finderSessions = new Map<AppDevice, string>();

  beforeAll(async () => {
    const bridgeToken = createRunKey();
    sync = await startOwnSyncServer(syncBinary, { MANAGED_BRIDGE_TOKEN: bridgeToken });
    const adminAddress = await findFreeAddress();
    adminURL = `http://${adminAddress}`;
    cloud = await startOwnAccountService(managedBinary, {
      ADMIN_BIND_ADDR: adminAddress,
      ADMIN_TOKEN: adminToken,
      ENTITLEMENT_SIGNING_KEY: createRunKey(),
      SYNC_BASE_URL: sync.baseURL,
      SYNC_BRIDGE_TOKEN: bridgeToken,
      // Each device of the test names an address of its own, as a proxy would.
      TRUSTED_PROXY_CIDRS: "127.0.0.1/32",
    });
  });
  afterAll(async () => {
    await cloud?.stop();
    await sync?.stop();
  });

  function createDevice(label: string, isEarlierBuild = false, fetch?: TrafficHarness["fetch"]) {
    const device = createAppDevice(sync.baseURL, label, {
      cloudURL: cloud.baseURL,
      isEarlierBuild,
      ...(fetch && { fetch }),
    });
    device.putBetween("createSyncSession", (send) => waitOutLimit(send as () => Promise<Answer>));
    return device;
  }

  /** A session of the sync server, as the account service gives it to this device. */
  async function mintSession(device: AppDevice): Promise<string> {
    const { managedAuthSessionToken } = (await device.secretStore.readSyncSecrets())!;
    const minted = await waitOutLimit(() =>
      createManagedCloudAPIClient(cloud.baseURL).createSyncSession(managedAuthSessionToken!),
    );
    if (!minted.ok) {
      throw new Error(minted.errorCode);
    }
    return minted.auth.sessionToken;
  }

  /** What somebody gets who has only a sign-in and this phrase: the diary, or why not. */
  async function openWith(device: AppDevice, phrase: string) {
    const callSync = async <R>(call: (session: string) => Promise<R>): Promise<R> => {
      const held = finderSessions.get(device);
      const answer = held === undefined ? null : await call(held);
      if (answer !== null && (answer as Answer).errorCode !== "unauthorized") {
        return answer;
      }
      const session = await mintSession(device);
      finderSessions.set(device, session);
      return call(session);
    };
    finders += 1;
    const { context } = createPhone(
      { api: createSyncAPIClient(sync.baseURL) },
      `finder ${finders}`,
      { callSync },
    );
    const opened = await openAccount(context, deriveRecoveryKeys(phrase));
    if (opened.status === "opened") {
      return decodeSyncSnapshot(opened.account.backup!.snapshot).dayLogs;
    }
    return "reason" in opened ? opened.reason : opened.status;
  }

  /** The account service makes up the login. */
  async function register(device: AppDevice) {
    const phrase = await device.prepare();
    const account = await device.signIn({ ...createAccount(), login: "" }, "register");
    return { account, phrase };
  }

  /** An account that the phone began with one day, and the devices that joined it. */
  async function setUp(...labels: string[]) {
    const phone = createDevice("Phone");
    const { account, phrase } = await register(phone);
    await phone.confirmPhrase();
    await phone.writeDay(A);
    expect(await phone.upload()).toEqual(DONE);
    const others: AppDevice[] = [];
    for (const label of labels) {
      const device = createDevice(label);
      for (const one of [phone, ...others]) {
        device.typed.keepCodes.push(await one.readCode());
      }
      expect(await device.recover(account, phrase)).toEqual(DONE);
      others.push(device);
    }
    return { account, phone, phrase, others };
  }

  /** A device whose person has the password and a day of their own, and no phrase. */
  async function signInWithoutPhrase(account: Parameters<AppDevice["signIn"]>[0], label: string) {
    const device = createDevice(label);
    await device.prepare();
    await device.signIn(account);
    await device.confirmPhrase();
    await device.writeDay(C);
    return device;
  }

  async function listed(device: AppDevice): Promise<string[]> {
    const list = await device.readList();
    expect(list).toEqual(expect.objectContaining({ ok: true, isCurrentList: true }));
    return (list as Extract<typeof list, { ok: true }>).devices.map(({ deviceID }) => deviceID);
  }
  const idsOf = (...devices: AppDevice[]) => Promise.all(devices.map((one) => one.readID()));

  /** What the operator of the account service reads of an account, or sets with `body`. */
  async function askAdmin(device: AppDevice, path: string, body?: object): Promise<unknown> {
    const url = `${adminURL}/admin/accounts/${await device.readAccountID()}${path}`;
    const answer = await jest.requireActual("node-fetch")(url, {
      method: body ? "PUT" : "GET",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
        "X-Admin-Actor": "live-test",
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    expect(answer.status).toBe(200);
    return answer.json();
  }

  /** The way a real end of the plan goes: the account service derives the rest from it. */
  async function setPlan(device: AppDevice, status: "active" | "expired") {
    const ends = Date.now() + (status === "active" ? 30 : -1) * DAY_MS;
    await askAdmin(device, "/billing/subscription", {
      billing_interval: "month",
      source: "manual_admin",
      status,
      currency: "EUR",
      amount_minor: 499,
      current_period_starts_at: new Date(ends - 30 * DAY_MS).toISOString(),
      current_period_ends_at: new Date(ends).toISOString(),
      reason: "Live test of the device list.",
    });
  }

  describe("that is new", () => {
    it("begins with a backup, and takes one device by its code and one by the phrase alone", async () => {
      const { account, phone, phrase, others } = await setUp("Tablet");
      const [tablet] = others as [AppDevice];
      expect(await tablet.readDays()).toEqual([A]);
      expect(await listed(phone)).toEqual(await idsOf(phone, tablet));
      await tablet.writeDay(B);
      expect(await tablet.upload()).toEqual(DONE);
      expect(await phone.restore()).toEqual(expect.objectContaining({ ok: true, entriesLeftOut: 0 }));
      expect(await phone.readDays()).toEqual([A, B]);
      expect(await openWith(phone, phrase)).toEqual([A, B]);

      // No code was typed: nobody has vouched for the others, so they go.
      const laptop = createDevice("Laptop");
      expect(await laptop.recover(account, phrase)).toEqual(DONE);
      expect(await laptop.readDays()).toEqual([A, B]);
      expect(await listed(laptop)).toEqual(await idsOf(laptop));
      expect(await phone.readDays()).toEqual([A, B]);
      expect(await openWith(laptop, phrase)).toEqual([A, B]);
    });

    it("gets another phrase where the app ended while the first one was on the screen", async () => {
      const phone = createDevice("Phone");
      const { phrase } = await register(phone);
      await phone.writeDay(A);
      phone.kill();
      expect(await phone.upload()).toEqual({ ok: false, errorCode: "recovery_phrase_needed" });
      expect(await phone.makeFirstPhrase()).toEqual({ ok: true });
      const next = phone.shown.at(-1)!;
      expect(next).not.toBe(phrase);
      expect(await phone.upload()).toEqual(DONE);
      expect(await openWith(phone, next)).toEqual([A]);
      expect(await openWith(phone, phrase)).toBe("phrase_unknown");
    });

    it.each(["before", "after"] as const)(
      "keeps its phrase and its diary where the app ended %s the first backup went out",
      async (moment) => {
        const phone = createDevice("Phone");
        const { phrase } = await register(phone);
        await phone.confirmPhrase();
        await phone.writeDay(A);
        expect(await phone.killDuring(phone.upload, "writeState", moment)).toBe(true);
        expect(await phone.readDays()).toEqual([A]);
        expect(await phone.upload()).toEqual(DONE);
        expect(await openWith(phone, phrase)).toEqual([A]);
        expect(await listed(phone)).toEqual(await idsOf(phone));
      },
    );
  });

  it("carries every kind of record to another device", async () => {
    const phone = createDevice("Phone");
    const { account, phrase } = await register(phone);
    await phone.confirmPhrase();
    await writeFullDiary(phone.storage, "a note");
    expect(await phone.upload()).toEqual(DONE);

    const tablet = createDevice("Tablet");
    tablet.typed.keepCodes.push(await phone.readCode());
    expect(await tablet.recover(account, phrase)).toEqual(DONE);
    expect(await readFullDiary(tablet.storage)).toMatchObject(FULL_DIARY);
    expect(await readFullDiary(tablet.storage)).toEqual(await readFullDiary(phone.storage));

    await tablet.writeDay(B);
    expect(await tablet.upload()).toEqual(DONE);
    expect(await phone.restore()).toEqual(expect.objectContaining({ ok: true, entriesLeftOut: 0 }));
    expect(await readFullDiary(phone.storage)).toEqual(await readFullDiary(tablet.storage));
    expect(await readFullDiary(phone.storage)).toMatchObject({
      ...FULL_DIARY,
      days: [{ date: "2026-03-02" }, ...FULL_DIARY.days],
    });
  });

  it("is gone from both servers after its deletion, and no other one is touched", async () => {
    const other = await setUp();
    const before = { sync: sync.countRows(), cloud: cloud.countRows() };

    const { account, phone, others } = await setUp("Tablet");
    const [tablet] = others as [AppDevice];
    await phone.turnOnTwoFactor();
    expect(await phone.changePhrase()).toEqual(DONE);
    expect(await phone.upload()).toEqual(DONE);
    expect(sync.countRows().device_registry_entries).toBeGreaterThan(
      before.sync.device_registry_entries!,
    );
    expect(cloud.countRows().accounts).toBe(before.cloud.accounts! + 1);

    expect(await phone.deleteAccount()).toEqual({ ok: true });
    expect(cloud.countRows()).toEqual({
      ...before.cloud,
      // Random numbers of used proofs, which name no account and are swept once they expire.
      opaque_used_tickets: expect.any(Number),
    });
    // The sync server notes that the sessions of this id have ended, and nothing else.
    expect(sync.countRows()).toEqual({
      ...before.sync,
      managed_revoke_tombstones: before.sync.managed_revoke_tombstones! + 1,
    });
    expect(await phone.readDays()).toEqual([]);
    expect(await phone.secretStore.readSyncSecrets()).toBeNull();
    expect(await phone.deviceKeyStore.readDeviceKeySeeds()).toMatchObject({ status: "absent" });

    // The other device keeps its diary, and reaches nothing any more.
    expect(await tablet.restore()).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(await tablet.readDays()).toEqual([A]);
    await expect(tablet.signIn(account)).rejects.toThrow("invalid_credentials");

    await other.phone.writeDay(D);
    expect(await other.phone.upload()).toEqual(DONE);
    expect(await openWith(other.phone, other.phrase)).toEqual([A, D]);
  });

  it("leaves no record, device name, phrase or key where an operator can read it", async () => {
    const consoleOutput: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        consoleOutput.push(args.map(String).join(" "));
      }),
    );
    const note = makeCanaryToken("NOTE");
    const name = makeCanaryToken("NAME");
    const day = { ...dayOf("2026-03-05", note), bbt: 36.79, weightKg: 63.43 };
    const harness = createTrafficHarness({
      upstream: jest.requireActual("node-fetch"),
      allowedOrigins: [sync.baseURL, cloud.baseURL],
    });
    const secrets = createSecretCollector();

    const phone = createDevice(`Phone ${name}`, false, harness.fetch);
    const { account, phrase } = await register(phone);
    await phone.confirmPhrase();
    await phone.writeDay(day);
    expect(await phone.upload()).toEqual(DONE);
    const tablet = createDevice(`Tablet ${name}`, false, harness.fetch);
    tablet.typed.keepCodes.push(await phone.readCode());
    expect(await tablet.recover(account, phrase)).toEqual(DONE);
    // The records and the name were in what the app sent: another device reads them.
    expect(await tablet.readDays()).toEqual([day]);
    expect(JSON.stringify(await tablet.readList())).toContain(`Phone ${name}`);
    await secrets.keep([phone, tablet]);
    await phone.turnOnTwoFactor();
    expect(await phone.changePhrase()).toEqual(DONE);
    await secrets.keep([phone]);
    expect(await phone.remove(await tablet.readID())).toEqual(DONE);
    expect(await phone.upload()).toEqual(DONE);
    await secrets.keep([phone]);
    for (const spy of spies) {
      spy.mockRestore();
    }

    const hidden = [
      { label: "note", value: note },
      { label: "device name", value: name },
      ...secrets.read(),
    ];
    const numbers = [
      { label: "temperature", value: String(day.bbt) },
      { label: "weight", value: String(day.weightKg) },
    ];
    hidden.push({ label: "password", value: account.password });
    const written = [sync, cloud].flatMap((server) => server.readWritten());
    expect(written.filter(({ name: file }) => file === "server.sqlite")).toHaveLength(2);
    // What is sent on purpose is found.
    const login = createCanaryScanner([{ label: "login", value: account.login }]);
    expect(scanExchanges(login, harness.exchanges)).not.toEqual([]);

    const scanner = createCanaryScanner([...hidden, ...numbers]);
    // The lines of a log hold other short numbers.
    const logs = createCanaryScanner(hidden);
    expect([
      ...scanExchanges(scanner, harness.exchanges),
      ...scanner.scan("console", consoleOutput.join("\n")),
      ...written.flatMap(({ name: file, bytes }) =>
        (file === "log" ? logs : scanner).scan(file, bytes),
      ),
    ]).toEqual([]);
    expect(harness.refusedOrigins).toEqual([]);
  });

  describe("with two-factor sign-in", () => {
    /** As `setUp`, and from then on the account wants a code. */
    async function setUpWithCodes(...labels: string[]) {
      const setup = await setUp(...labels);
      const authenticator = await setup.phone.turnOnTwoFactor();
      for (const device of setup.others) {
        // Two-factor ends every other session of the account.
        expect(await device.restore()).toEqual({ ok: false, errorCode: "unauthorized" });
        device.person.readCode = authenticator.readCode;
        await device.signIn(setup.account);
        expect(await device.restore()).toEqual(DONE);
      }
      return { ...setup, authenticator };
    }

    /** The person types these codes one after another, and then none. */
    function typeCodes(device: AppDevice, password: string, codes: (() => Promise<string>)[]) {
      const problems: (string | null)[] = [];
      device.person.askForCredentials = async ({ problem }) => {
        problems.push(problem);
        const readCode = codes[problems.length - 1];
        return readCode ? { currentPassword: password, code: await readCode() } : null;
      };
      return problems;
    }

    const countOf = (device: AppDevice, method: string) =>
      device.requests.filter((request) => request.method === method).length;

    it("takes a device in only with the code", async () => {
      const { account, phone, phrase, authenticator } = await setUpWithCodes();
      const tablet = createDevice("Tablet");
      tablet.typed.keepCodes.push(await phone.readCode());
      tablet.person.readCode = authenticator.readWrongCode;
      await expect(tablet.recover(account, phrase)).rejects.toThrow("totp_invalid_code");
      expect(await tablet.readDays()).toEqual([]);
      expect(await listed(phone)).toEqual(await idsOf(phone));

      tablet.person.readCode = authenticator.readCode;
      expect(await tablet.recover(account, phrase)).toEqual(DONE);
      expect(await tablet.readDays()).toEqual([A]);
      expect(await listed(phone)).toEqual(await idsOf(phone, tablet));
    });

    it.each([
      ["removes a device together with a new phrase", "removal"],
      ["changes the phrase", "phrase"],
    ])("%s once, after a wrong code and a used one", async (_name, kind) => {
      const { account, phone, phrase, others, authenticator } = await setUpWithCodes("Tablet");
      const [tablet] = others as [AppDevice];
      const used = await authenticator.readCode();
      phone.person.readCode = async () => used;
      await phone.signIn(account);
      await phone.writeDay(D);
      const problems = typeCodes(phone, account.password, [
        authenticator.readWrongCode,
        async () => used,
        authenticator.readCode,
      ]);
      phone.person.askAboutRemoval = async () => ({ stays: {}, phrase: "change_now" });
      const tabletID = await tablet.readID();
      const change = kind === "removal" ? () => phone.remove(tabletID) : phone.changePhrase;
      const written = countOf(phone, "writeState");

      expect(await change()).toEqual(DONE);
      expect(problems).toEqual([null, "totp_invalid_code", "totp_replayed"]);
      expect(countOf(phone, "writeState")).toBe(written + 1);
      const next = phone.shown.at(-1)!;
      expect(phone.shown).toHaveLength(2);
      // The change encrypts the stored backup again; the day since then goes with the next one.
      expect(await openWith(phone, next)).toEqual([A]);
      expect(await openWith(phone, phrase)).toBe("phrase_replaced");
      expect(await phone.readDays()).toEqual([A, D]);
      expect(await phone.upload()).toEqual(DONE);
      expect(await openWith(phone, next)).toEqual([A, D]);
      expect(await tablet.readDays()).toEqual([A]);
      if (kind === "removal") {
        expect(await listed(phone)).toEqual(await idsOf(phone));
        expect(await tablet.restore()).toEqual({ ok: false, errorCode: "device_removed" });
      } else {
        expect(await listed(phone)).toEqual(await idsOf(phone, tablet));
        expect(await tablet.restore()).toEqual(DONE);
        expect(await tablet.readDays()).toEqual([A, D]);
      }
    });

    it("changes nothing where the person stops after a wrong code", async () => {
      const { account, phone, phrase, authenticator } = await setUpWithCodes();
      const written = countOf(phone, "writeState");
      const problems = typeCodes(phone, account.password, [authenticator.readWrongCode]);
      expect(await phone.changePhrase()).toMatchObject({ ok: false });
      expect(problems).toEqual([null, "totp_invalid_code"]);
      expect(countOf(phone, "writeState")).toBe(written);
      expect(await openWith(phone, phone.shown.at(-1)!)).toBe("phrase_unknown");
      expect(await openWith(phone, phrase)).toEqual([A]);
      await phone.writeDay(D);
      expect(await phone.upload()).toEqual(DONE);
      expect(await openWith(phone, phrase)).toEqual([A, D]);
    });

    it("makes one change of a request whose answer was lost, for one code", async () => {
      const { account, phone, phrase, authenticator } = await setUpWithCodes();
      const problems = typeCodes(phone, account.password, [authenticator.readCode]);
      const written = countOf(phone, "writeState");
      phone.putBetween("writeState", async (send) => {
        expect(await send()).toEqual(DONE);
        return LOST;
      });
      expect(await phone.changePhrase()).toEqual(DONE);
      expect(countOf(phone, "writeState")).toBe(written + 1);
      expect(problems).toEqual([null]);
      expect(await openWith(phone, phone.shown.at(-1)!)).toEqual([A]);
      expect(await openWith(phone, phrase)).toBe("phrase_replaced");
    });
  });

  describe("whose app ends", () => {
    it.each(["before", "after"] as const)(
      "%s a removal with a new phrase goes out, finishes both",
      async (moment) => {
        // The phone began the account, so whoever has it may know the phrase as well.
        const { phone, phrase, others } = await setUp("Tablet");
        const [tablet] = others as [AppDevice];
        const phoneID = await phone.readID();
        tablet.person.askAboutRemoval = async () => ({ stays: {}, phrase: "change_now" });
        const remove = () => tablet.remove(phoneID);
        expect(await tablet.killDuring(remove, "writeState", moment)).toBe(true);
        expect(tablet.requests.map(({ method }) => method)).toContain("issueStatePermission");
        const shown = tablet.shown.at(-1)!;
        const [opens, other] = moment === "after" ? [shown, phrase] : [phrase, shown];
        expect(await openWith(tablet, opens)).toEqual([A]);
        expect(await openWith(tablet, other)).toBe(
          moment === "after" ? "phrase_replaced" : "phrase_unknown",
        );

        expect(await remove()).toEqual(DONE);
        expect(await listed(tablet)).toEqual(await idsOf(tablet));
        expect(await openWith(tablet, tablet.shown.at(-1)!)).toEqual([A]);
        expect(await openWith(tablet, phrase)).toBe("phrase_replaced");
        expect(await phone.restore()).toMatchObject({ ok: false });
        expect(await phone.readDays()).toEqual([A]);
      },
    );

    it.each(["before", "after"] as const)(
      "%s a phrase change goes out, has one phrase that opens the backup and names it",
      async (moment) => {
        const { phone, phrase, others } = await setUp("Tablet");
        const [tablet] = others as [AppDevice];
        expect(await phone.killDuring(phone.changePhrase, "writeState", moment)).toBe(true);
        expect(phone.requests.map(({ method }) => method)).toContain("issueStatePermission");
        const shown = phone.shown.at(-1)!;
        if (moment === "after") {
          expect(await openWith(phone, shown)).toEqual([A]);
          expect(await openWith(phone, phrase)).toBe("phrase_replaced");
          expect((await phone.readPhraseNews())?.status).not.toBe("not_changed");
        } else {
          expect(await openWith(phone, phrase)).toEqual([A]);
          expect((await phone.readPhraseNews())?.status).not.toBe("new_in_force");
        }

        expect(await phone.changePhrase()).toEqual(DONE);
        const last = phone.shown.at(-1)!;
        expect(await openWith(phone, last)).toEqual([A]);
        expect(await phone.readNewsAndConfirm()).toMatchObject({ status: "new_in_force" });
        expect(await tablet.restore()).toEqual(DONE);
        expect(await tablet.readDays()).toEqual([A]);
      },
    );
  });

  it("lets a device in no list start over, with a permission for one time", async () => {
    const { account, phone, phrase } = await setUp();
    const laptop = await signInWithoutPhrase(account, "Laptop");
    expect(await laptop.upload()).toEqual({ ok: false, errorCode: "device_not_joined" });
    expect(await openWith(phone, phrase)).toEqual([A]);

    expect(await laptop.restart()).toEqual(
      expect.objectContaining({ ok: true, status: "start_over", needsPhraseChange: false }),
    );
    expect(laptop.asked.restarts.at(-1)).toMatchObject({ way: "start_over", list: "other" });
    const next = laptop.shown.at(-1)!;
    expect(await openWith(laptop, next)).toEqual([C]);
    expect(await openWith(laptop, phrase)).toBe("phrase_unknown");
    const used = laptop.requests.filter(({ method }) => method === "writeState").at(-1)!
      .input as SyncStateWrite;
    expect(used).toMatchObject({
      operation: "start_over",
      authorization: { permission: expect.any(String) },
    });

    // The phone kept its diary and its list, and puts both back with a permission of its own.
    await phone.signIn(account);
    expect(await phone.upload()).toMatchObject({ ok: false });
    expect(await phone.restart()).toEqual(expect.objectContaining({ ok: true, status: "whole_list" }));
    expect(await openWith(phone, phrase)).toEqual([A]);

    // The same start-over over that one is right in everything but its used permission.
    const session = await mintSession(phone);
    const api = createSyncAPIClient(sync.baseURL);
    const registry = await api.getRegistry(session, { fromSeq: 0 });
    const stored = await api.getBlob(session);
    if (!registry.ok || !stored.ok) {
      throw new Error("no state");
    }
    const { generation, checksumSHA256 } = stored.blob;
    const again: SyncStateWrite = {
      ...used,
      expectedEntry: registry.newest!.entryHash,
      replaced: { generation, checksumSHA256 },
    };
    expect(await api.writeState(session, again)).toEqual({
      ok: false,
      errorCode: "state_permission_required",
    });
    expect(await openWith(phone, phrase)).toEqual([A]);

    // With a permission that was not used yet the very same one is taken.
    const asked = laptop.requests.filter(({ method }) => method === "issueStatePermission").at(-1)!;
    const { managedAuthSessionToken } = (await phone.secretStore.readSyncSecrets())!;
    const given = await createManagedCloudAPIClient(cloud.baseURL).issueStatePermission(
      managedAuthSessionToken!,
      asked.input as Parameters<ManagedCloudAPIClient["issueStatePermission"]>[1],
    );
    expect(given).toMatchObject({ ok: true });
    const { permission } = given as Extract<typeof given, { ok: true }>;
    expect(
      await api.writeState(session, { ...again, authorization: { permission } }),
    ).toMatchObject({ ok: true });
    expect(await openWith(phone, next)).toEqual([C]);
  });

  describe("whose sync server is older than the account service knows", () => {
    it("is refused, and gets its list back from the device that has it", async () => {
      const { phone, phrase, others } = await setUp("Tablet");
      const [tablet] = others as [AppDevice];
      await sync.copyDatabase("before the change");
      expect(await phone.changePhrase()).toEqual(DONE);
      const next = phone.shown.at(-1)!;
      await phone.readNewsAndConfirm();
      await sync.putDatabaseBack("before the change");

      // The tablet has not seen the change, so the list looks right to it.
      await tablet.writeDay(B);
      expect(await tablet.upload()).toEqual({ ok: false, errorCode: "device_list_shortened" });
      expect(await openWith(phone, phrase)).toEqual([A]);
      tablet.person.askBeforeRestart = async (question) => {
        tablet.asked.restarts.push(question);
        return false;
      };
      expect(await tablet.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
      expect(tablet.asked.restarts).toEqual([
        expect.objectContaining({ way: "start_over", otherDeviceMayHelp: true }),
      ]);

      expect(await phone.upload()).toEqual({ ok: false, errorCode: "device_list_shortened" });
      expect(await phone.restart()).toEqual(expect.objectContaining({ ok: true, status: "put_back" }));
      expect(await openWith(phone, next)).toEqual([A]);
      expect(await openWith(phone, phrase)).toBe("phrase_replaced");
      expect(await tablet.upload()).toEqual(DONE);
      expect(await openWith(phone, next)).toEqual([A, B]);
    });

    it("is refused without a device that has the list, and begins again after a yes", async () => {
      const { account } = await setUp();
      // As after a plan that ended long ago: the sync server has nothing of the account left.
      await sync.putDatabaseBack(null);
      const next = await signInWithoutPhrase(account, "New phone");
      expect(await next.upload()).toEqual({ ok: false, errorCode: "device_list_shortened" });
      expect(await next.restart()).toEqual(
        expect.objectContaining({
          ok: true,
          status: "start_over",
          isFirstBackup: true,
          needsPhraseChange: false,
        }),
      );
      expect(next.asked.restarts).toEqual([
        expect.objectContaining({
          way: "start_over",
          list: "none",
          isFirstBackup: true,
          otherDeviceMayHelp: true,
        }),
      ]);
      expect(await openWith(next, next.shown.at(-1)!)).toEqual([C]);
      await next.writeDay(D);
      expect(await next.upload()).toEqual(DONE);
      expect(await openWith(next, next.shown.at(-1)!)).toEqual([C, D]);
    });

    it("is not replaced by a start-over from before without a new yes, and comes back whole", async () => {
      const { account, phone, phrase, others } = await setUp("Tablet");
      const [tablet] = others as [AppDevice];
      expect(await phone.remove(await tablet.readID())).toEqual(DONE);
      await tablet.signIn(account);
      await tablet.writeDay(B);
      expect(await tablet.killDuring(tablet.restart, "writeState", "before")).toBe(true);
      expect(tablet.asked.restarts).toHaveLength(1);

      await sync.putDatabaseBack(null);
      tablet.person.askBeforeRestart = async (question) => {
        tablet.asked.restarts.push(question);
        return false;
      };
      expect(await tablet.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
      expect(tablet.asked.restarts.slice(1)).toEqual([
        expect.objectContaining({
          way: "start_over",
          list: "none",
          finishesEarlier: true,
          otherDeviceMayHelp: true,
        }),
      ]);

      // The device that has the list loses nothing by the wait, and is asked first too.
      phone.person.askBeforeRestart = async (question) => phone.asked.restarts.push(question) > 1;
      expect(await phone.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
      expect(await openWith(phone, phrase)).toBe("no_list");
      expect(await phone.restart()).toEqual(expect.objectContaining({ ok: true, status: "put_back" }));
      const asked = { way: "put_back", list: "none", mayBeOutdated: true };
      expect(phone.asked.restarts).toMatchObject([asked, asked]);
      expect(await openWith(phone, phrase)).toEqual([A]);
      expect(await listed(phone)).toEqual(await idsOf(phone));
    });

    it("loses no diary where a first backup without an answer goes out again, and nobody knows of a list", async () => {
      const phone = createDevice("Phone");
      const { account, phrase } = await register(phone);
      await phone.confirmPhrase();
      await phone.writeDay(A);
      await cloud.copyDatabase("before the list");
      expect(await phone.killDuring(phone.upload, "writeState", "after")).toBe(true);
      // No code was typed, so the phone is taken out of the list.
      const tablet = createDevice("Tablet");
      expect(await tablet.recover(account, phrase)).toEqual(DONE);
      await tablet.writeDay(B);
      expect(await tablet.upload()).toEqual(DONE);

      await sync.putDatabaseBack(null);
      await cloud.putDatabaseBack("before the list");
      expect(await phone.upload()).toEqual(DONE);
      expect(phone.asked.restarts).toEqual([]);
      expect(await openWith(phone, phrase)).toEqual([A]);

      // The tablet has the newer list and the longer diary, and brings both back.
      await tablet.signIn(account);
      expect(await tablet.upload()).toEqual({ ok: false, errorCode: "device_list_shortened" });
      expect(await tablet.readDays()).toEqual([A, B]);
      expect(await tablet.restart()).toEqual(
        expect.objectContaining({ ok: true, status: "put_back" }),
      );
      expect(await openWith(tablet, phrase)).toEqual([A, B]);
      expect(await listed(tablet)).toEqual(await idsOf(tablet));
      expect(await phone.restore()).toEqual({ ok: false, errorCode: "device_removed" });
      expect(await phone.readDays()).toEqual([A]);
    });

    it("gets no start-over from before as the first backup of a device without a list", async () => {
      const { account, phone, phrase } = await setUp();
      const next = await signInWithoutPhrase(account, "New phone");
      await next.writeDay(B);
      expect(await next.killDuring(next.restart, "writeState", "before")).toBe(true);
      expect(next.asked.restarts).toHaveLength(1);

      await sync.putDatabaseBack(null);
      const sent = next.requests.length;
      expect(await next.upload()).toEqual({ ok: false, errorCode: "device_list_shortened" });
      expect(next.asked.uploads).toEqual([]);
      expect(next.requests.slice(sent).map(({ method }) => method)).not.toContain("writeState");

      next.person.askBeforeRestart = async (question) => {
        next.asked.restarts.push(question);
        return false;
      };
      expect(await next.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
      expect(next.asked.restarts.slice(1)).toEqual([
        expect.objectContaining({ list: "none", finishesEarlier: true, otherDeviceMayHelp: true }),
      ]);
      expect(await phone.restart()).toEqual(expect.objectContaining({ ok: true, status: "put_back" }));
      expect(await openWith(phone, phrase)).toEqual([A]);
    });
  });

  describe("whose plan ends and comes back", () => {
    it("begins with a trial, and says each time whether it may sync", async () => {
      const phone = createDevice("Phone");
      await register(phone);
      await phone.confirmPhrase();
      const expectPlan = async (isAllowed: boolean, source: string) => {
        expect(await phone.readCapabilities()).toMatchObject({
          ok: true,
          capabilities: { mode: "managed", syncEnabled: isAllowed },
        });
        const plan = await askAdmin(phone, "");
        expect(plan).toMatchObject({ sync_entitlement: { sync_allowed: isAllowed, source } });
        return plan;
      };
      expect(await expectPlan(true, "billing_subscription")).toMatchObject({
        active_subscription: { source: "trial", status: "trialing" },
      });
      await phone.writeDay(A);
      expect(await phone.upload()).toEqual(DONE);

      await setPlan(phone, "expired");
      await expectPlan(false, "billing_subscription_inactive");
      expect(await phone.upload()).toEqual({ ok: false, errorCode: "sync_not_allowed" });

      await setPlan(phone, "active");
      await expectPlan(true, "billing_subscription");
      expect(await phone.upload()).toEqual(DONE);
    });

    it("keeps the diary, the list and the backup as they were", async () => {
      const { phone, phrase, others } = await setUp("Tablet");
      const [tablet] = others as [AppDevice];
      await setPlan(phone, "expired");
      await phone.writeDay(D);
      expect(await phone.upload()).toEqual({ ok: false, errorCode: "sync_not_allowed" });
      expect(await tablet.restore()).toEqual({ ok: false, errorCode: "sync_not_allowed" });
      expect(await phone.readDays()).toEqual([A, D]);

      await setPlan(phone, "active");
      expect(await openWith(phone, phrase)).toEqual([A]);
      expect(await phone.upload()).toEqual(DONE);
      expect(await tablet.restore()).toEqual(DONE);
      expect(await tablet.readDays()).toEqual([A, D]);
      expect(await listed(tablet)).toEqual(await idsOf(phone, tablet));
    });

    it("finishes a phrase change that the end of the plan stopped", async () => {
      const { phone, phrase } = await setUp();
      phone.putBetween("writeState", async () => {
        await setPlan(phone, "expired");
        return LOST;
      });
      expect(await phone.changePhrase()).toMatchObject({ ok: false, newPhrase: "unknown" });
      phone.putBetween("writeState", null);
      expect(await phone.changePhrase()).toMatchObject({
        ok: false,
        errorCode: "sync_not_allowed",
      });
      phone.kill();
      expect(await phone.readPhraseNews()).toMatchObject({ status: "undecided" });

      await setPlan(phone, "active");
      expect(await openWith(phone, phrase)).toEqual([A]);
      expect(await phone.changePhrase()).toEqual(DONE);
      expect(phone.shown).toHaveLength(2);
      expect(await openWith(phone, phone.shown.at(-1)!)).toEqual([A]);
      expect(await openWith(phone, phrase)).toBe("phrase_replaced");
    });
  });

  describe("with a backup of an earlier build", () => {
    it("takes a start-over from before only after a new yes, also where nobody names a list", async () => {
      const phone = createDevice("Phone", true);
      const { phrase } = await register(phone);
      await phone.writeDay(A);
      expect(await phone.upload()).toEqual(DONE);
      phone.kill();
      await phone.confirmPhrase();
      expect(await phone.killDuring(phone.restart, "writeState", "before")).toBe(true);
      expect(phone.asked.restarts).toHaveLength(1);

      await sync.putDatabaseBack(null);
      const sent = phone.requests.length;
      expect(await phone.upload()).toEqual({ ok: false, errorCode: "device_list_shortened" });
      expect(phone.requests.slice(sent).map(({ method }) => method)).not.toContain("writeState");
      expect(await phone.restart()).toEqual(
        expect.objectContaining({ ok: true, status: "start_over" }),
      );
      expect(phone.asked.restarts.slice(1)).toEqual([
        expect.objectContaining({ list: "none", backup: null, finishesEarlier: true }),
      ]);
      expect(phone.shown.at(-1)).not.toBe(phrase);
      expect(await openWith(phone, phone.shown.at(-1)!)).toEqual([A]);
    });
  });

  describe("of an earlier build that has a phrase and no backup", () => {
    /** The phrase went out, and the app ended before the first backup did. */
    async function beginEarlier() {
      const phone = createDevice("Phone", true);
      const { account, phrase } = await register(phone);
      await phone.writeDay(A);
      expect(await phone.killDuring(phone.upload, "putBlob", "before")).toBe(true);
      return { account, phone, phrase };
    }
    const PHRASE_NEEDED = { ok: false, errorCode: "recovery_phrase_needed" };

    /** The yes is for the package of that build, which the first backup replaces. */
    async function expectFirstBackup(device: AppDevice, phrase: string, days: unknown[]) {
      const { askForCredentials } = device.person;
      device.person.askForCredentials = async (question) => {
        const given = await askForCredentials(question);
        return given && { ...given, recoveryPhrase: phrase };
      };
      await device.confirmPhrase(phrase);
      expect(await device.upload()).toEqual({ ok: false, errorCode: "backup_from_earlier_version" });
      expect(await device.restart()).toEqual(
        expect.objectContaining({
          ok: true,
          status: "start_over",
          isFirstBackup: true,
          needsPhraseChange: false,
        }),
      );
      expect(await openWith(device, phrase)).toEqual(days);
    }

    it("keeps to that phrase", async () => {
      const { phone, phrase } = await beginEarlier();
      expect(await phone.restore()).toMatchObject({ ok: false });
      expect(await phone.upload()).toEqual(PHRASE_NEEDED);
      expect(await phone.makeFirstPhrase()).toEqual(PHRASE_NEEDED);
      expect(await phone.readDays()).toEqual([A]);
      await expectFirstBackup(phone, phrase, [A]);
    });

    it("goes on from a device that signs in with that phrase", async () => {
      const { account, phrase } = await beginEarlier();
      const tablet = createDevice("Tablet");
      await tablet.writeDay(C);
      expect(await tablet.recover(account, phrase)).toMatchObject({ ok: true });
      expect(await tablet.readDays()).toEqual([C]);
      await expectFirstBackup(tablet, phrase, [C]);
    });

    it("goes on from a device that is signed in and gets that phrase", async () => {
      const { account, phrase } = await beginEarlier();
      const tablet = await signInWithoutPhrase(account, "Tablet");
      expect(await tablet.upload()).toEqual({
        ok: false,
        errorCode: "managed_recovery_key_overwrite",
      });
      expect(await tablet.adopt(tablet.shown.at(-1)!)).toMatchObject({ ok: false });
      expect(await tablet.adopt(phrase)).toMatchObject({ ok: true });
      expect(await tablet.readDays()).toEqual([C]);
      await expectFirstBackup(tablet, phrase, [C]);
    });

    it("leaves the diary for another account where nobody has that phrase", async () => {
      const { account, phone } = await beginEarlier();
      expect(await phone.makeFirstPhrase()).toEqual(PHRASE_NEEDED);

      // The way out that the app names then.
      expect(await phone.disconnect()).toMatchObject({ ok: true });
      const next = await phone.signIn({ ...createAccount(), login: "" }, "register");
      expect(next.login).not.toBe(account.login);
      expect(await phone.readDays()).toEqual([A]);
      expect(await phone.makeFirstPhrase()).toEqual({ ok: true });
      expect(await phone.upload()).toEqual(DONE);
      expect(await openWith(phone, phone.shown.at(-1)!)).toEqual([A]);
    });
  });
});
