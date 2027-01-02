import { isDeleteOutcomeUnknown } from "./account-deletion-service";
import { type Account, createAccount, createAppDevice, dayOf } from "../test/app-device";
import { type OwnServer, startOwnSyncServer } from "../test/own-live-server";
import { createCanaryScanner } from "../test/verification/canary";
import { scanExchanges } from "../test/verification/device-secrets";
import { createTrafficHarness, type Interceptor } from "../test/verification/traffic-harness";

/**
 * The sign-in and every action that a password confirms, between the app as it ships and a
 * real ovumcy-sync-community: also where the server is restarted in the middle, answers
 * with a page, or its answer is lost. The test starts the server itself, from the program
 * that OVUMCY_SYNC_LIVE_SERVER_BIN names.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));

const binary = process.env.OVUMCY_SYNC_LIVE_SERVER_BIN ?? "";
const describeIfLive = binary ? describe : describe.skip;

jest.setTimeout(180_000);

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const nodeFetch = jest.requireActual("node-fetch") as FetchLike;

/** Unlike `toMatchObject` it shows the error code of a refusal. */
const DONE = expect.objectContaining({ ok: true });
const DAY = dayOf("2026-03-01", "on the phone");
const START = "/auth/opaque/start";

describeIfLive("a password that stays on the device", () => {
  let server: OwnServer;

  beforeAll(async () => {
    server = await startOwnSyncServer(binary);
  });
  afterAll(() => server?.stop());

  /** The app as it ships, without protocol v2, behind an operator who can read along. */
  function createDevice(label = "Phone", baseURL = server.baseURL) {
    const operator = createTrafficHarness({ upstream: nodeFetch, allowedOrigins: [baseURL] });
    const device = createAppDevice(baseURL, label, {
      fetch: operator.fetch,
      isEarlierBuild: true,
    });
    return {
      ...device,
      operator,
      /** The requests since `from`, without what only reads. */
      sent: (from = 0) =>
        operator.exchanges
          .slice(from)
          .filter(({ method }) => method !== "GET")
          .map(({ method, path }) => `${method} ${path}`),
    };
  }
  type Device = ReturnType<typeof createDevice>;

  async function setUp(account = createAccount()) {
    const phone = createDevice();
    await phone.register(account);
    await phone.writeDay(DAY);
    expect(await phone.upload()).toEqual(DONE);
    return { account, phone };
  }

  /** What an earlier app did: the password itself goes to the server. */
  async function registerWithPassword({ login, password }: Account) {
    const answer = await nodeFetch(`${server.baseURL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, password }),
    });
    expect(answer.status).toBe(201);
    return (await answer.json()) as { recovery_code: string };
  }

  const on =
    (method: string, path: string, then: Interceptor): Interceptor =>
    (request, forward) =>
      request.method === method && request.path === path
        ? then(request, forward)
        : Promise.resolve(null);
  const lose: Interceptor = async (_, forward) => {
    await forward();
    throw new TypeError("the connection is gone");
  };
  const answerPage =
    (status: number): Interceptor =>
    async () =>
      new Response("<html>Please sign in to this network</html>", {
        status,
        headers: { "Content-Type": "text/html" },
      });

  function expectNoPassword(device: Device, ...passwords: string[]) {
    const scanner = createCanaryScanner(
      passwords.map((value) => ({ label: "password", value })),
    );
    expect(scanExchanges(scanner, device.operator.exchanges)).toEqual([]);
    for (const { name, bytes } of server.readWritten()) {
      expect(scanner.scan(name, bytes)).toEqual([]);
    }
  }

  it("registers, signs in again, and knows a wrong password by itself", async () => {
    const { account, phone } = await setUp();
    expect(phone.sent().slice(0, 3)).toEqual([
      "POST /auth/opaque/register",
      "POST /auth/register",
      "POST /sync/devices",
    ]);
    await phone.disconnect();
    await phone.signIn(account);
    expect(await phone.restore()).toEqual(DONE);

    const from = phone.operator.exchanges.length;
    const wrong = `${account.password}!`;
    await expect(phone.signIn({ ...account, password: wrong })).rejects.toThrow(
      "invalid_credentials",
    );
    expect(phone.sent(from)).toEqual([`POST ${START}`]);
    // A name that nobody has reads the same.
    const nobody = { ...createAccount(), password: wrong };
    await expect(phone.signIn(nobody)).rejects.toThrow("invalid_credentials");
    expect(phone.sent(from)).toEqual([`POST ${START}`, `POST ${START}`]);
    expect(await phone.readDays()).toEqual([DAY]);
    expectNoPassword(phone, account.password, wrong);
  });

  it("confirms every action, with and without a second factor", async () => {
    const { account, phone } = await setUp();
    const tablet = createDevice("Tablet");
    await tablet.prepare();
    await tablet.signIn(account);
    // The keys of the tablet take the place of the phone's.
    expect(await tablet.upload({ withPassword: true })).toEqual(DONE);

    // A new recovery code ends every session, the one that asked for it too.
    const signedOut = expect.objectContaining({ ok: true, signedOut: true });
    expect(await phone.makeRecoveryCode()).toEqual(signedOut);
    expect(await phone.readDays()).toEqual([DAY]);
    await phone.signIn(account);
    const { readCode } = await phone.turnOnTwoFactor();
    tablet.person.readCode = readCode;
    await tablet.signIn(account);
    expect(await phone.makeRecoveryCode()).toEqual(signedOut);
    expect(await tablet.restore()).toMatchObject({ ok: false });
    await phone.signIn(account);
    expect(await phone.endAccess(await tablet.readID())).toEqual(DONE);
    expect(await phone.turnOffTwoFactor()).toEqual(DONE);
    // That ended every session of the account.
    await phone.signIn(account);
    expect(await phone.endAccess(await tablet.readID())).toMatchObject({
      errorCode: "device_not_found",
    });

    // The server cannot look for the name in a password that it does not see.
    expect(await phone.changePassword(`I am ${account.login} here`)).toMatchObject({
      errorCode: "password_has_sign_in_name",
    });
    const { password } = createAccount();
    expect(await phone.changePassword(password)).toEqual(DONE);
    await expect(tablet.signIn(account)).rejects.toThrow("invalid_credentials");
    await phone.signIn({ ...account, password });
    expect(await phone.deleteAccount()).toEqual(DONE);
    await expect(tablet.signIn({ ...account, password })).rejects.toThrow("invalid_credentials");
    expectNoPassword(phone, account.password, password);
    expectNoPassword(tablet, account.password, password);
  });

  it("sends no action when its password is wrong", async () => {
    const { phone } = await setUp();
    const from = phone.operator.exchanges.length;
    phone.person.wrongPassword = "not the password of it";
    const { password } = createAccount();
    for (const act of [
      () => phone.makeRecoveryCode(),
      () => phone.changePassword(password),
      () => phone.endAccess("device-2"),
      () => phone.deleteAccount(),
    ]) {
      expect(await act()).toMatchObject({ ok: false, errorCode: "invalid_current_password" });
    }
    expect(phone.sent(from)).toEqual(Array(4).fill(`POST ${START}`));
    phone.person.wrongPassword = null;
    expect(await phone.restore()).toEqual(DONE);
  });

  it("gives an account of an earlier app its record by one reset", async () => {
    const account = createAccount();
    const { recovery_code: recoveryCode } = await registerWithPassword(account);
    const phone = createDevice();
    await phone.prepare();
    // Without a session the server says no more, so that it names nobody's account.
    await expect(phone.signIn(account)).rejects.toThrow("invalid_credentials");

    const { password } = createAccount();
    expect(await phone.resetPassword(recoveryCode, password, account.login)).toEqual(DONE);
    await expect(phone.signIn(account)).rejects.toThrow("invalid_credentials");
    await phone.signIn({ ...account, password });
    expectNoPassword(phone, account.password, password);
  });

  describe("when the server restarts between the two steps", () => {
    /** The server forgets what it had begun before the first request to `path`. */
    function restartBefore(device: Device, method: string, path: string) {
      const seen = { times: 0 };
      device.operator.setInterceptor(
        on(method, path, async () => {
          seen.times += 1;
          if (seen.times === 1) await server.copyDatabase(`restart-${Date.now()}`);
          return null;
        }),
      );
      return seen;
    }

    it("begins a sign-in and a new recovery code again by itself", async () => {
      const { account, phone } = await setUp();
      const signIn = restartBefore(phone, "POST", "/auth/login");
      await phone.signIn(account);
      expect(signIn.times).toBe(2);
      const makeCode = restartBefore(phone, "POST", "/auth/recovery-code/regenerate");
      expect(await phone.makeRecoveryCode()).toEqual(DONE);
      expect(makeCode.times).toBe(2);
    });

    it("leaves a deletion and a password change to the person", async () => {
      const { account, phone } = await setUp();
      const deletion = restartBefore(phone, "DELETE", "/account");
      expect(await phone.deleteAccount()).toMatchObject({ errorCode: "proof_expired" });
      expect(deletion.times).toBe(1);
      const change = restartBefore(phone, "POST", "/auth/change-password");
      const { password } = createAccount();
      expect(await phone.changePassword(password)).toMatchObject({ errorCode: "proof_expired" });
      expect(change.times).toBe(1);

      // The account, its password and the diary are as before, and a second try works.
      await phone.signIn(account);
      expect(await phone.readDays()).toEqual([DAY]);
      expect(await phone.restore()).toEqual(DONE);
      expect(await phone.deleteAccount()).toEqual(DONE);
    });
  });

  describe("when something else answers", () => {
    it.each([
      [200, "server_update_required"],
      [404, "server_update_required"],
      // A proxy whose server is down: no reason to update anything.
      [502, "generic"],
    ])("sends no action after a page with %i", async (status, errorCode) => {
      const { account, phone } = await setUp();
      const from = phone.operator.exchanges.length;
      phone.operator.setInterceptor(on("POST", START, answerPage(status)));
      await expect(phone.signIn(account)).rejects.toThrow(errorCode);
      for (const act of [() => phone.makeRecoveryCode(), () => phone.deleteAccount()]) {
        expect(await act()).toMatchObject({ errorCode });
      }
      expect(phone.sent(from)).toEqual(Array(3).fill(`POST ${START}`));
      phone.operator.setInterceptor(null);
      expect(await phone.restore()).toEqual(DONE);
      expect(await phone.readDays()).toEqual([DAY]);
    });

    it("keeps a deletion open when a page comes after it was sent", async () => {
      const { phone } = await setUp();
      phone.operator.setInterceptor(on("DELETE", "/account", answerPage(200)));
      const result = await phone.deleteAccount();
      expect(result).toMatchObject({ ok: false });
      expect(isDeleteOutcomeUnknown(result)).toBe(true);
      expect(await phone.readDays()).toEqual([DAY]);
    });
  });

  describe("when the answer is lost", () => {
    it("says that an account may exist, and signs in to it", async () => {
      const account = createAccount();
      const phone = createDevice();
      await phone.prepare();
      phone.operator.setInterceptor(on("POST", "/auth/register", lose));
      await expect(phone.signIn(account, "register")).rejects.toThrow("registration_unconfirmed");
      phone.operator.setInterceptor(null);
      await phone.signIn(account);
      expect(await phone.upload({ withPassword: true })).toEqual(DONE);
    });

    it("claims nothing about a deletion or a password change that went out", async () => {
      const first = await setUp();
      const { password } = createAccount();
      first.phone.operator.setInterceptor(on("POST", "/auth/change-password", lose));
      const change = await first.phone.changePassword(password);
      expect(change).toEqual({ ok: false, errorCode: "network_failed" });
      await first.phone.signIn({ ...first.account, password });

      const { account, phone } = await setUp();
      phone.operator.setInterceptor(on("DELETE", "/account", lose));
      const deletion = await phone.deleteAccount();
      expect(isDeleteOutcomeUnknown(deletion)).toBe(true);
      expect(await phone.readDays()).toEqual([DAY]);
      await expect(phone.signIn(account)).rejects.toThrow("invalid_credentials");
    });

    it("says for the first step that nothing was sent", async () => {
      const { account, phone } = await setUp();
      phone.operator.setInterceptor(on("POST", START, lose));
      expect(await phone.changePassword(createAccount().password)).toEqual({
        ok: false,
        errorCode: "network_failed",
        notSent: true,
      });
      expect(isDeleteOutcomeUnknown(await phone.deleteAccount())).toBe(false);
      phone.operator.setInterceptor(null);
      await phone.signIn(account);
    });
  });

  it("needs the address of the app in the server's list, where there is one", async () => {
    const other = await startOwnSyncServer(binary, { ALLOWED_HOSTS: "sync.example.com" });
    try {
      const phone = createDevice("Phone", other.baseURL);
      await phone.prepare();
      await expect(phone.signIn(createAccount(), "register")).rejects.toThrow(
        "server_name_not_allowed",
      );
    } finally {
      await other.stop();
    }
  });
});
