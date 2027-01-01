import type { SyncAPIClient } from "../sync/sync-api-client";
import { createAccountServer } from "./account-server";
import { type AppDevice, createAccount, createAppDevice, dayOf } from "./app-device";
import { LOST } from "./sync-state-server";

jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));
jest.setTimeout(60_000);

const A = dayOf("2026-03-01", "first day, on the phone");
const B = dayOf("2026-03-02", "second day, on the tablet");
const C = dayOf("2026-03-03", "third day, on the phone");
const ACCOUNT = createAccount();

async function setUp(...labels: string[]) {
  const { server, createDevice } = createAccountServer();
  const phone = createDevice("Phone");
  const phrase = await phone.register(ACCOUNT);
  await phone.writeDay(A);
  expect(await phone.upload()).toMatchObject({ ok: true });
  const others: AppDevice[] = [];
  for (const label of labels) {
    const device = createDevice(label);
    for (const one of [phone, ...others]) {
      device.typed.keepCodes.push(await one.readCode());
    }
    expect(await device.recover(ACCOUNT, phrase)).toMatchObject({ ok: true });
    others.push(device);
  }
  return { server, createDevice, phone, others };
}

describe("a device of the tests", () => {
  it("keeps its storage and its sign-in when the app is killed", async () => {
    const { phone } = await setUp();
    const [id, session] = [await phone.readID(), await phone.readSession()];
    await phone.writeDay(C);
    phone.kill();
    expect([await phone.readID(), await phone.readSession()]).toEqual([id, session]);
    expect(await phone.readDays()).toEqual([A, C]);
    expect(await phone.upload()).toMatchObject({ ok: true });
  });

  it("is killed before the server gets a request, or after it has made a change", async () => {
    const { server, phone } = await setUp();
    await phone.writeDay(C);
    const stored = server.state.blob;
    expect(await phone.killDuring(phone.upload, 2, "before")).toBe(true);
    expect(server.state.blob).toBe(stored);
    expect(await phone.killDuring(phone.upload, 1, "after")).toBe(true);
    expect(server.state.blob!.generation).toBe(stored!.generation + 1);
    expect(await phone.killDuring(phone.upload, 100, "before")).toBe(false);
    expect(await phone.killDuring(phone.upload, 100, "after")).toBe(false);
    expect(await phone.readDays()).toEqual([A, C]);
  });

  it("answers yes to an upload over the backup of another one, and keeps the reason", async () => {
    const { phone, others } = await setUp("Tablet");
    const [tablet] = others as [AppDevice];
    await tablet.writeDay(B);
    expect(await tablet.upload()).toMatchObject({ ok: true });
    await phone.writeDay(C);
    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(phone.asked.uploads).toEqual(["other_phone"]);
  });

  it("leaves the phrase that a removed device had set for later", async () => {
    const { phone, others } = await setUp("Tablet");
    const [tablet] = others as [AppDevice];
    expect(await tablet.changePhrase()).toMatchObject({ ok: true, newPhrase: "in_force" });
    expect(await phone.restore()).toMatchObject({ ok: true });
    expect(await phone.remove(await tablet.readID())).toMatchObject({
      ok: true,
      status: "removed",
    });
    expect(phone.shown).toHaveLength(1);
    expect(await phone.changePhrase()).toMatchObject({ ok: true, newPhrase: "in_force" });
  });

  it("gives up a new phrase that never arrived, or sets one after the news about it", async () => {
    const { phone } = await setUp();
    for (const next of [phone.upload, phone.changePhrase]) {
      phone.putBetween("writeState", async () => LOST);
      expect(await phone.changePhrase()).toMatchObject({ ok: false, newPhrase: "unknown" });
      phone.putBetween("writeState", null);
      expect(await next()).toMatchObject({ ok: true });
    }
  });

  it("starts over with the phrase that it has shown for that", async () => {
    const { createDevice } = await setUp();
    const laptop = createDevice("Laptop");
    await laptop.prepare();
    await laptop.signIn(ACCOUNT);
    await laptop.writeDay(B);
    laptop.putBetween("writeState", async () => LOST);
    expect(await laptop.restart()).toMatchObject({ ok: false, newPhrase: "unknown" });
    laptop.putBetween("writeState", null);
    laptop.kill();
    expect(await laptop.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(laptop.shown).toHaveLength(2);
    expect(laptop.asked.credentials.some(({ needsNewPhrase }) => needsNewPhrase)).toBe(true);
  });

  it("asks the server that its address names when it gets no double", async () => {
    // Nothing listens at this port.
    const phone = createAppDevice("http://127.0.0.1:1", "Phone");
    await phone.prepare();
    await expect(phone.signIn(ACCOUNT)).rejects.toThrow("network_failed");
    expect(phone.requests.map(({ method }) => method)).toEqual(["login"]);
  });

  it("is killed at the first request of a kind, and at none when that one never comes", async () => {
    const { server, phone } = await setUp();
    await phone.writeDay(C);
    const stored = server.state.blob;
    expect(await phone.killDuring(phone.upload, "putBackup", "before")).toBe(true);
    expect(server.state.blob).toBe(stored);
    expect(await phone.killDuring(phone.upload, "putBackup", "after")).toBe(true);
    expect(server.state.blob!.generation).toBe(stored!.generation + 1);
    expect(await phone.killDuring(phone.restore, "putBackup", "before")).toBe(false);
  });

  it("keeps its diary and its keys when it is disconnected", async () => {
    const { phone } = await setUp();
    const id = await phone.readID();
    expect(await phone.disconnect()).toMatchObject({ ok: true });
    expect([await phone.readID(), await phone.readDays()]).toEqual([id, [A]]);
    expect(await phone.upload()).toMatchObject({ ok: false });
  });

  it("makes another phrase before the first backup", async () => {
    const { createDevice } = createAccountServer();
    const phone = createDevice("Phone");
    const phrase = await phone.prepare();
    const account = createAccount();
    expect(await phone.signIn(account, "register")).toEqual(account);
    expect(await phone.readAccountID()).toEqual(expect.any(String));
    expect(await phone.makeFirstPhrase()).toEqual({ ok: true });
    expect(phone.shown).toHaveLength(2);
    expect(phone.shown[1]).not.toBe(phrase);
  });

  it.each([false, true])(
    "has its account at the cloud when it gets the address of one, earlier build: %s",
    async (isEarlierBuild) => {
      // Nothing listens at this port.
      const cloudURL = "http://127.0.0.1:1";
      const phone = createAppDevice(cloudURL, "Phone", { cloudURL, isEarlierBuild });
      await phone.prepare();
      await expect(phone.signIn(ACCOUNT, "register")).rejects.toThrow(
        "managed_registration_unconfirmed",
      );

      const login = "ABCD-EFGH";
      phone.putBetween("register", async () => ({
        ok: true,
        auth: {
          accountID: "cloud-account",
          login,
          sessionToken: "cloud-session",
          sessionExpiresAt: "2026-04-20T08:10:00.000Z",
          entitlement: { syncAllowed: true },
          recoveryCode: "code",
        },
      }));
      expect(await phone.signIn(ACCOUNT, "register")).toEqual({ ...ACCOUNT, login });
      expect(await phone.readAccountID()).toBe("cloud-account");
      expect(phone.requests.map(({ method }) => method)).toEqual(["register", "register"]);

      // The account service answers, and the sync server is the next one that is asked.
      const known = { accountID: "cloud-account", sessionExpiresAt: "2026-04-20T08:10:00.000Z" };
      phone.putBetween("getSession", async () => ({
        ok: true,
        session: { ...known, login, entitlement: { syncAllowed: true }, twoFactorEnabled: false },
      }));
      phone.putBetween("createSyncSession", async () => ({
        ok: true,
        auth: { ...known, sessionToken: "sync-session" },
        recoveryPhraseFingerprintHex: null,
      }));
      expect(await phone.restore()).toMatchObject({ ok: false, errorCode: "network_failed" });
      const asked = phone.requests.slice(2).map(({ method }) => method);
      expect(asked.slice(0, 2)).toEqual(["getSession", "createSyncSession"]);
      expect(asked.length).toBeGreaterThan(2);
      expect(await phone.disconnect()).toMatchObject({ ok: true });
    },
  );
});

it("a call that the double does not have fails by its name", () => {
  const { client } = createAccountServer();
  expect(() => client["noSuchCall" as keyof SyncAPIClient]).toThrow("the double has no noSuchCall");
});
