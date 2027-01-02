import { isDeleteOutcomeUnknown } from "./account-deletion-service";
import { type Account, createAccount, createAppDevice, dayOf } from "../test/app-device";
import {
  createRunKey,
  findFreeAddress,
  type OwnServer,
  startOwnAccountService,
  startOwnSyncServer,
} from "../test/own-live-server";
import { createCanaryScanner } from "../test/verification/canary";
import { scanExchanges } from "../test/verification/device-secrets";
import { createTrafficHarness, type Interceptor } from "../test/verification/traffic-harness";

/**
 * The sign-in and every action that a password confirms in Ovumcy Cloud, between the app
 * as it ships and a real account service with a real sync server behind it. The test starts
 * both itself, from the programs that OVUMCY_MANAGED_LIVE_SERVER_BIN and
 * OVUMCY_SYNC_LIVE_SERVER_BIN name. The same for an own server: `password-proof.live.test.ts`.
 * The permission of protocol v2 is in `sync-state.managed.live.test.ts`.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));

const syncBinary = process.env.OVUMCY_SYNC_LIVE_SERVER_BIN ?? "";
const managedBinary = process.env.OVUMCY_MANAGED_LIVE_SERVER_BIN ?? "";
const describeIfLive = syncBinary && managedBinary ? describe : describe.skip;

jest.setTimeout(180_000);

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const nodeFetch = jest.requireActual("node-fetch") as FetchLike;

/** Unlike `toMatchObject` it shows the error code of a refusal. */
const DONE = expect.objectContaining({ ok: true });
const DAY = dayOf("2026-03-01", "on the phone");
const START = "/auth/opaque/start";
const newPassword = () => createAccount().password;

describeIfLive("a password that stays on the device, in the cloud", () => {
  let sync: OwnServer;
  let cloud: OwnServer;
  let settings: Record<string, string>;

  beforeAll(async () => {
    const bridgeToken = createRunKey();
    sync = await startOwnSyncServer(syncBinary, { MANAGED_BRIDGE_TOKEN: bridgeToken });
    settings = {
      ADMIN_BIND_ADDR: await findFreeAddress(),
      ADMIN_TOKEN: createRunKey(),
      ENTITLEMENT_SIGNING_KEY: createRunKey(),
      SYNC_BASE_URL: sync.baseURL,
      SYNC_BRIDGE_TOKEN: bridgeToken,
      // Each device of the test names an address of its own, as a proxy would.
      TRUSTED_PROXY_CIDRS: "127.0.0.1/32",
    };
    cloud = await startOwnAccountService(managedBinary, settings);
  });
  afterAll(async () => {
    await cloud?.stop();
    await sync?.stop();
  });

  /** The app as it ships, without protocol v2, behind an operator who can read along. */
  function createDevice(label = "Phone", cloudURL = cloud.baseURL) {
    const operator = createTrafficHarness({
      upstream: nodeFetch,
      allowedOrigins: [sync.baseURL, cloudURL],
    });
    const device = createAppDevice(sync.baseURL, label, {
      cloudURL,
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

  /** The service makes up the Account ID. */
  const register = (device: Device): Promise<Account> =>
    device.signIn({ ...createAccount(), login: "" }, "register");

  async function setUp() {
    const phone = createDevice();
    await phone.prepare();
    const account = await register(phone);
    await phone.writeDay(DAY);
    return { account, phone };
  }

  /** A guest of somebody's account, who has no password yet. */
  async function setUpGuest() {
    const { phone } = await setUp();
    const guest = createDevice("Guest");
    await guest.joinAsGuest(await phone.invitePartner());
    return guest;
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
  /** Before the first request to `path` something happens; the later ones only count. */
  function before(device: Device, method: string, path: string, first: Interceptor) {
    const seen = { times: 0 };
    device.operator.setInterceptor(
      on(method, path, async (request, forward) => {
        seen.times += 1;
        return seen.times === 1 ? first(request, forward) : null;
      }),
    );
    return seen;
  }

  function expectNoPassword(device: Device, ...passwords: string[]) {
    const scanner = createCanaryScanner(
      passwords.map((value) => ({ label: "password", value })),
    );
    expect(scanExchanges(scanner, device.operator.exchanges)).toEqual([]);
    for (const { name, bytes } of [cloud, sync].flatMap((server) => server.readWritten())) {
      expect(scanner.scan(name, bytes)).toEqual([]);
    }
  }

  it("registers, signs in again, and knows a wrong password by itself", async () => {
    const { account, phone } = await setUp();
    expect(phone.sent().slice(0, 2)).toEqual(["POST /auth/opaque/register", "POST /auth/register"]);
    expect(account.login).toMatch(/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/);
    expect(await phone.upload()).toEqual(DONE);
    await phone.disconnect();
    await phone.signIn(account);
    expect(await phone.restore()).toEqual(DONE);

    const from = phone.operator.exchanges.length;
    const wrong = `${account.password}!`;
    await expect(phone.signIn({ ...account, password: wrong })).rejects.toThrow(
      "invalid_credentials",
    );
    // A name that nobody has reads the same.
    const nobody = { login: "0123-4567-89ab-cdef", password: wrong };
    await expect(phone.signIn(nobody)).rejects.toThrow("invalid_credentials");
    expect(phone.sent(from)).toEqual([`POST ${START}`, `POST ${START}`]);
    expect(await phone.readDays()).toEqual([DAY]);
    expectNoPassword(phone, account.password, wrong);
  });

  it("confirms every action, with and without a second factor", async () => {
    const { account, phone } = await setUp();
    expect(await phone.upload()).toEqual(DONE);
    const tablet = createDevice("Tablet");
    await tablet.prepare();

    expect(await phone.makeRecoveryCode()).toEqual(DONE);
    await phone.signIn(account);
    expect(await phone.rotatePhrase()).toEqual(DONE);
    const { readCode } = await phone.turnOnTwoFactor();
    await expect(tablet.signIn(account)).rejects.toThrow();
    tablet.person.readCode = readCode;
    await tablet.signIn(account);
    expect(await phone.rotatePhrase()).toEqual(DONE);
    expect(await phone.restore()).toEqual(DONE);
    expect(await phone.turnOffTwoFactor()).toEqual(DONE);
    await phone.signIn(account);

    // The service cannot look for the name in a password that it does not see.
    expect(await phone.changePassword(`I am ${account.login} here`)).toMatchObject({
      errorCode: "password_has_sign_in_name",
    });
    const password = newPassword();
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
    const acts = [
      () => phone.makeRecoveryCode(),
      () => phone.changePassword(newPassword()),
      () => phone.rotatePhrase(),
      () => phone.deleteAccount(),
    ];
    for (const act of acts) {
      expect(await act()).toMatchObject({ ok: false, errorCode: "invalid_current_password" });
    }
    expect(phone.sent(from)).toEqual(acts.map(() => `POST ${START}`));
    phone.person.wrongPassword = null;
    expect(await phone.upload()).toEqual(DONE);
  });

  it("resets the password, and takes back a reset that waits", async () => {
    const { account, phone } = await setUp();
    const made = (await phone.makeRecoveryCode()) as { recoveryCode: string };
    const password = newPassword();
    const reset = await phone.resetPassword(made.recoveryCode, password, account.login);
    expect(reset).toEqual(DONE);
    await expect(phone.signIn(account)).rejects.toThrow("invalid_credentials");
    await phone.signIn({ ...account, password });

    // With a second factor and without its code the reset waits, and the old password holds.
    const { recoveryCode } = await phone.turnOnTwoFactor();
    const held = createDevice("Somebody");
    await held.prepare();
    const other = newPassword();
    const code = recoveryCode ?? (reset as { recoveryCode: string }).recoveryCode;
    await held.resetPassword(code, other, account.login);
    expect(await phone.readTwoFactor()).toMatchObject({
      pendingPasswordReset: expect.objectContaining({}) as unknown,
    });
    phone.person.wrongPassword = other;
    expect(await phone.cancelPasswordReset()).toMatchObject({
      errorCode: "invalid_current_password",
    });
    phone.person.wrongPassword = null;
    expect(await phone.cancelPasswordReset()).toEqual(DONE);
    held.person.readCode = phone.person.readCode;
    await expect(held.signIn({ ...account, password: other })).rejects.toThrow(
      "invalid_credentials",
    );
    await held.signIn({ ...account, password });
    expectNoPassword(phone, account.password, password);
    expectNoPassword(held, password, other);
  });

  it("gives a guest a password, and nothing to prove before that", async () => {
    const guest = await setUpGuest();
    const password = newPassword();
    const upgraded = await guest.upgradeGuest(password);
    expect(upgraded).toEqual(DONE);
    const { login } = upgraded as { login: string };
    const tablet = createDevice("Tablet");
    await tablet.prepare();
    await tablet.signIn({ login, password });
    expect(await guest.upgradeGuest(password)).toMatchObject({ errorCode: "account_not_guest" });
    expectNoPassword(guest, password);
  });

  describe("when somebody takes the Account ID between the two steps", () => {
    /** Another account gets the name that this request asks for. */
    const takeName = (other: Account): Interceptor => async ({ body }) => {
      const { login } = JSON.parse(new TextDecoder().decode(body)) as { login: string };
      const raw = (name: string) => name.replaceAll("-", "");
      cloud.changeRow("UPDATE accounts SET login = ? WHERE login = ?", raw(login), raw(other.login));
      return null;
    };

    it("registers under another one", async () => {
      const other = await setUp();
      const phone = createDevice();
      await phone.prepare();
      const seen = before(phone, "POST", "/auth/register", takeName(other.account));
      const account = await register(phone);
      expect(seen.times).toBe(2);
      phone.operator.setInterceptor(null);
      await phone.signIn(account);
    });

    it("upgrades a guest under another one", async () => {
      const other = await setUp();
      const guest = await setUpGuest();
      const seen = before(guest, "POST", "/account/upgrade", takeName(other.account));
      const password = newPassword();
      const upgraded = await guest.upgradeGuest(password);
      expect(upgraded).toEqual(DONE);
      expect(seen.times).toBe(2);
      guest.operator.setInterceptor(null);
      await guest.signIn({ login: (upgraded as { login: string }).login, password });
    });
  });

  describe("when the session runs out between the two steps", () => {
    /** The service gets this request with a session that it does not know. */
    const endSession: Interceptor = async ({ method, url, headers, body }) => {
      const answer = await nodeFetch(url, {
        method,
        headers: { ...headers, authorization: "Bearer ended" },
        body: Buffer.from(body),
      });
      expect(answer.status).toBe(401);
      return answer;
    };

    it("makes a new recovery code with the next session", async () => {
      const { phone } = await setUp();
      const seen = before(phone, "POST", "/auth/recovery-code/regenerate", endSession);
      expect(await phone.makeRecoveryCode()).toEqual(DONE);
      expect(seen.times).toBe(2);
    });

    it("does not send a deletion, a password change or an upgrade again", async () => {
      const { account, phone } = await setUp();
      const deletion = before(phone, "DELETE", "/account", endSession);
      expect(isDeleteOutcomeUnknown(await phone.deleteAccount())).toBe(true);
      expect(deletion.times).toBe(1);
      const change = before(phone, "POST", "/auth/change-password", endSession);
      expect(await phone.changePassword(newPassword())).toEqual({
        ok: false,
        errorCode: "proof_used",
      });
      expect(change.times).toBe(1);
      phone.operator.setInterceptor(null);
      await phone.signIn(account);
      expect(await phone.readDays()).toEqual([DAY]);

      const guest = await setUpGuest();
      const upgrade = before(guest, "POST", "/account/upgrade", endSession);
      expect(await guest.upgradeGuest(newPassword())).toMatchObject({ errorCode: "proof_used" });
      expect(upgrade.times).toBe(1);
      expect(await guest.upgradeGuest(newPassword())).toEqual(DONE);
    });
  });

  describe("when the service restarts between the two steps", () => {
    const restart: Interceptor = async () => {
      await cloud.copyDatabase(`restart-${Date.now()}`);
      return null;
    };

    it("begins a sign-in and a new recovery code again by itself", async () => {
      const { account, phone } = await setUp();
      const signIn = before(phone, "POST", "/auth/login", restart);
      await phone.signIn(account);
      expect(signIn.times).toBe(2);
      const makeCode = before(phone, "POST", "/auth/recovery-code/regenerate", restart);
      expect(await phone.makeRecoveryCode()).toEqual(DONE);
      expect(makeCode.times).toBe(2);
    });

    it("leaves a registration and a deletion to the person", async () => {
      const { account, phone } = await setUp();
      const deletion = before(phone, "DELETE", "/account", restart);
      expect(await phone.deleteAccount()).toMatchObject({ errorCode: "proof_expired" });
      expect(deletion.times).toBe(1);
      phone.operator.setInterceptor(null);
      await phone.signIn(account);
      expect(await phone.readDays()).toEqual([DAY]);

      const tablet = createDevice("Tablet");
      await tablet.prepare();
      const registration = before(tablet, "POST", "/auth/register", restart);
      await expect(register(tablet)).rejects.toThrow("proof_expired");
      expect(registration.times).toBe(1);
      await register(tablet);
    });
  });

  describe("when something else answers", () => {
    it.each([
      // An old service has no such route.
      [404, "server_update_required"],
      [200, "server_update_required"],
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
      expect(await phone.upload()).toEqual(DONE);
      expect(await phone.readDays()).toEqual([DAY]);
    });

    it("keeps a deletion open when a page comes after it was sent", async () => {
      const { phone } = await setUp();
      phone.operator.setInterceptor(on("DELETE", "/account", answerPage(200)));
      expect(isDeleteOutcomeUnknown(await phone.deleteAccount())).toBe(true);
      expect(await phone.readDays()).toEqual([DAY]);
    });
  });

  describe("when the answer is lost", () => {
    it("says that an account may exist", async () => {
      const phone = createDevice();
      await phone.prepare();
      phone.operator.setInterceptor(on("POST", "/auth/register", lose));
      await expect(register(phone)).rejects.toThrow("managed_registration_unconfirmed");
      const from = phone.operator.exchanges.length;
      phone.operator.setInterceptor(on("POST", "/auth/opaque/register", lose));
      await expect(register(phone)).rejects.toThrow("network_failed");
      expect(phone.sent(from)).toEqual(["POST /auth/opaque/register"]);
    });

    it("claims nothing about a password change or a deletion that went out", async () => {
      const { account, phone } = await setUp();
      const password = newPassword();
      phone.operator.setInterceptor(on("POST", "/auth/change-password", lose));
      expect(await phone.changePassword(password)).toEqual({
        ok: false,
        errorCode: "network_failed",
      });
      phone.operator.setInterceptor(null);
      await phone.signIn({ ...account, password });
      phone.operator.setInterceptor(on("DELETE", "/account", lose));
      expect(isDeleteOutcomeUnknown(await phone.deleteAccount())).toBe(true);
      expect(await phone.readDays()).toEqual([DAY]);
      phone.operator.setInterceptor(null);
      await expect(phone.signIn({ ...account, password })).rejects.toThrow("invalid_credentials");
    });

    it("says for the first step that nothing was sent", async () => {
      const { account, phone } = await setUp();
      phone.operator.setInterceptor(on("POST", START, lose));
      expect(await phone.changePassword(newPassword())).toEqual({
        ok: false,
        errorCode: "network_failed",
        notSent: true,
      });
      expect(isDeleteOutcomeUnknown(await phone.deleteAccount())).toBe(false);
      phone.operator.setInterceptor(null);
      await phone.signIn(account);
    });
  });

  it("calls a service that does not list its own address a fault, not a lost connection", async () => {
    const other = await startOwnAccountService(managedBinary, {
      ...settings,
      ADMIN_BIND_ADDR: await findFreeAddress(),
      SERVER_NAMES: "managed.example.com",
    });
    try {
      const phone = createDevice("Phone", other.baseURL);
      await phone.prepare();
      await expect(phone.signIn({ login: "0123-4567-89ab-cdef", password: newPassword() }))
        .rejects.toThrow("generic");
    } finally {
      await other.stop();
    }
  });
});
