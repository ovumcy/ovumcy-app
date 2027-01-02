import { randomBytes } from "node:crypto";

import type { SyncAPIClient } from "../sync/sync-api-client";
import { createAccountServer } from "./account-server";
import { type AppDevice, createAccount, createAppDevice, dayOf } from "./app-device";
import { encodeBase32 } from "./authenticator";
import { FULL_DIARY, readFullDiary, writeFullDiary } from "./full-diary";
import { answerFirstSteps, createCloudOpaqueServer } from "./opaque-server";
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

  it("brings every kind of record to another device", async () => {
    const { createDevice } = createAccountServer();
    const phone = createDevice("Phone");
    const phrase = await phone.register(ACCOUNT);
    await writeFullDiary(phone.storage, "a note");
    expect(await phone.upload()).toMatchObject({ ok: true });
    const tablet = createDevice("Tablet");
    expect(await tablet.recover(ACCOUNT, phrase)).toMatchObject({ ok: true });
    expect(await readFullDiary(tablet.storage)).toMatchObject(FULL_DIARY);
    expect(await readFullDiary(tablet.storage)).toEqual(await readFullDiary(phone.storage));
  });

  it("gives the code of the second factor wherever the account wants one", async () => {
    const { phone, createDevice } = await setUp();
    expect(phone.person.readCode).toBeNull();
    phone.putBetween("startTOTPEnrollment", async () => ({
      ok: true,
      // Made here: the secret scanner takes any written-out one for a real one.
      enrollment: { secretBase32: encodeBase32(randomBytes(20)), otpauthURL: "otpauth://totp/x" },
    }));
    phone.putBetween("verifyTOTPEnrollment", async () => ({ ok: true, recoveryCode: "code" }));
    expect(await phone.turnOnTwoFactor()).toMatchObject({ recoveryCode: "code" });
    const codes = phone.requests.map(({ input }) => (input as { code?: string } | null)?.code);
    expect(codes.at(-1)).toMatch(/^\d{6}$/);
    expect(phone.person.readCode).not.toBeNull();

    const laptop = createDevice("Laptop");
    laptop.person.readCode = async () => "123456";
    const challenge = { challengeID: "challenge", challengeExpiresAt: "2027-01-01T00:00:00.000Z" };
    laptop.putBetween("login", async () => ({
      ok: true,
      auth: { accountID: "account", sessionToken: "", sessionExpiresAt: "", totpChallenge: challenge },
    }));
    laptop.putBetween("completeTOTPChallenge", async () => ({
      ok: false,
      errorCode: "totp_invalid_code",
    }));
    await laptop.prepare();
    await expect(laptop.signIn(ACCOUNT)).rejects.toThrow("totp_invalid_code");
    const passed = {
      accountID: "account",
      sessionToken: "session of the laptop",
      sessionExpiresAt: "2027-01-01T00:00:00.000Z",
    };
    laptop.putBetween("completeTOTPChallenge", async () => ({ ok: true, auth: passed }));
    expect(await laptop.signIn(ACCOUNT)).toEqual(ACCOUNT);
    expect(await laptop.readSession()).toBe("session of the laptop");

    const tablet = createDevice("Tablet");
    tablet.person.readCode = async () => "123456";
    tablet.putBetween("login", async () => ({
      ok: true,
      auth: { accountID: "account", sessionToken: "", sessionExpiresAt: "", totpChallenge: challenge },
    }));
    tablet.putBetween("completeTOTPChallenge", async () => ({ ok: true, auth: passed }));
    expect(await tablet.recover(ACCOUNT, phone.shown[0]!)).toMatchObject({ ok: true });
    expect(await tablet.readDays()).toEqual([A]);
  });

  it("asks for a new password with the recovery code, and cancels one that waits", async () => {
    const { phone } = await setUp();
    const pending = { effectiveAt: "2027-01-04T00:00:00.000Z" };
    phone.putBetween("getSession", async () => ({
      ok: true,
      session: { twoFactorEnabled: true, pendingPasswordReset: pending },
    }));
    expect(await phone.readTwoFactor()).toMatchObject({
      twoFactorEnabled: true,
      pendingPasswordReset: pending,
    });

    phone.putBetween("forgotPassword", async () => ({ ok: false, errorCode: "invalid_credentials" }));
    expect(await phone.resetPassword("wrong", "the new one 1!A")).toMatchObject({ ok: false });
    expect(phone.requests.at(-1)).toMatchObject({ method: "forgotPassword" });
    phone.putBetween("forgotPassword", async () => ({
      ok: true,
      result: { resetToken: "token", resetTokenExpiresAt: "", totpRequiredForImmediateReset: true },
    }));
    phone.putBetween("resetPassword", async () => ({
      ok: true,
      result: { recoveryCode: "next code", pending },
    }));
    expect(await phone.resetPassword("code", "the new one 1!A")).toMatchObject({
      ok: true,
      recoveryCode: "next code",
      pending,
      signedOut: false,
    });

    phone.person.readCode = async () => "123456";
    const cancel = jest.fn(async () => ({ ok: true, recoveryCode: "last code" }));
    phone.putBetween("cancelPendingPasswordReset", cancel);
    expect(await phone.cancelPasswordReset()).toMatchObject({
      ok: true,
      recoveryCode: "last code",
      signedOut: true,
    });
    expect(phone.requests.find(({ method }) => method === "cancelPendingPasswordReset")).toMatchObject({
      input: { currentPassword: ACCOUNT.password, code: "123456" },
    });
  });

  it("proves its password for everything that changes the account", async () => {
    const { phone, others } = await setUp("Tablet");
    const [tablet] = others as [AppDevice];
    const refused = { ok: false, errorCode: "invalid_current_password" };
    const given = () => phone.requests.at(-1);
    phone.person.readCode = async () => "123456";
    const proof = { currentPassword: ACCOUNT.password, code: "123456" };

    phone.putBetween("regenerateRecoveryCode", async () => ({
      ok: true,
      result: { recoveryCode: "code 2" },
    }));
    const givenForCode = () =>
      phone.requests.filter(({ method }) => method === "regenerateRecoveryCode").at(-1);
    // This server keeps the session, so the phone stays signed in.
    expect(await phone.makeRecoveryCode()).toMatchObject({
      ok: true,
      recoveryCode: "code 2",
      signedOut: false,
    });
    expect(givenForCode()).toEqual({ method: "regenerateRecoveryCode", input: proof });

    const removed = await tablet.readID();
    expect(await phone.endAccess(removed)).toMatchObject({ ok: true });
    expect(phone.requests.filter(({ method }) => method === "removeDevice")).toEqual([
      { method: "removeDevice", input: { deviceID: removed } },
    ]);

    await phone.writeDay(C);
    expect(await phone.upload({ withPassword: true })).toMatchObject({ ok: true });

    phone.putBetween("disableTOTP", async () => refused);
    expect(await phone.turnOffTwoFactor()).toMatchObject(refused);
    expect(phone.person.readCode).not.toBeNull();
    phone.putBetween("disableTOTP", async () => ({ ok: true }));
    expect(await phone.turnOffTwoFactor()).toMatchObject({ ok: true });
    expect(given()).toEqual({ method: "disableTOTP", input: proof });
    expect(phone.person.readCode).toBeNull();

    const newPassword = createAccount().password;
    phone.putBetween("getSession", async () => ({
      ok: true,
      session: { login: ACCOUNT.login, twoFactorEnabled: false },
    }));
    phone.putBetween("changePassword", async () => refused);
    expect(await phone.changePassword(newPassword)).toMatchObject(refused);
    phone.putBetween("changePassword", async () => ({ ok: true, recoveryCode: "code 3" }));
    expect(await phone.changePassword(newPassword)).toMatchObject({ ok: true });
    // After the refusal it still gave the old one.
    expect(given()).toEqual({
      method: "changePassword",
      input: { currentPassword: ACCOUNT.password, newPassword },
    });
    await phone.makeRecoveryCode();
    expect(givenForCode()).toMatchObject({ input: { currentPassword: newPassword } });
  });

  it("is signed out by its new recovery code, and keeps its diary", async () => {
    const { phone } = await setUp();
    await phone.writeDay(C);
    const days = await phone.readDays();
    phone.putBetween("regenerateRecoveryCode", async () => ({
      ok: true,
      result: { recoveryCode: "code 2" },
    }));
    phone.putBetween("getSession", async () => ({ ok: false, errorCode: "unauthorized" }));
    expect(await phone.makeRecoveryCode()).toMatchObject({
      ok: true,
      recoveryCode: "code 2",
      signedOut: true,
    });
    expect(await phone.readSession()).toBeFalsy();
    expect(await phone.readDays()).toEqual(days);

    await phone.signIn(ACCOUNT);
    expect(await phone.upload({ withPassword: true })).toMatchObject({ ok: true });
  });

  it("stays signed in when it gets no new recovery code", async () => {
    const { phone } = await setUp();
    phone.putBetween("regenerateRecoveryCode", async () => ({
      ok: false,
      errorCode: "invalid_current_password",
    }));
    expect(await phone.makeRecoveryCode()).toMatchObject({
      ok: false,
      errorCode: "invalid_current_password",
    });
    expect(await phone.readSession()).toBeTruthy();
  });

  it("reads its capabilities, and has nothing left once its account is deleted", async () => {
    const { phone } = await setUp();
    expect(await phone.readCapabilities()).toMatchObject({
      ok: true,
      capabilities: { syncEnabled: true },
    });
    phone.person.readCode = async () => "123456";
    phone.putBetween("deleteAccount", async () => ({ ok: true }));
    expect(await phone.deleteAccount()).toEqual({ ok: true });
    expect(phone.requests.at(-1)).toMatchObject({
      method: "deleteAccount",
      input: { currentPassword: ACCOUNT.password, code: "123456" },
    });
    expect(await phone.readDays()).toEqual([]);
    expect(await phone.secretStore.readSyncSecrets()).toBeNull();
    expect(await phone.deviceKeyStore.readDeviceKeySeeds()).toMatchObject({ status: "absent" });
  });

  it.each([
    ["an own server", {}, "http://127.0.0.1:1/auth/opaque/start"],
    ["the cloud", { cloudURL: "http://127.0.0.1:2" }, "http://127.0.0.1:2/auth/opaque/start"],
  ])("has the network that it is given, for %s", async (_name, options, address) => {
    // As in a suite with a client of its own, which loads the network before any device.
    expect(jest.requireMock("expo/fetch")).toBeDefined();
    const asked: string[] = [];
    const create = (label: string) =>
      createAppDevice("http://127.0.0.1:1", label, {
        ...options,
        fetch: async (url) => {
          asked.push(`${label} ${url}`);
          throw new Error("no network");
        },
      });
    const devices = [create("Phone"), create("Tablet")];
    for (const device of devices) {
      await device.prepare();
      await expect(device.signIn({ ...ACCOUNT, login: "1234567890123456" })).rejects.toThrow();
    }
    expect(asked).toEqual([`Phone ${address}`, `Tablet ${address}`]);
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
      const cloudURL = "http://127.0.0.1:1";
      // The cloud gives its first answer, and is then lost.
      const fetch = answerFirstSteps(async () => {
        throw new Error("no network");
      }, createCloudOpaqueServer());
      const phone = createAppDevice(cloudURL, "Phone", { cloudURL, isEarlierBuild, fetch });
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

  describe("in the cloud, with protocol v2 switched off", () => {
    const until = "2099-01-01T00:00:00.000Z";
    const refused = async () => ({ ok: false, errorCode: "rate_limited" });
    const createCloudDevice = (label: string) =>
      createAppDevice("http://127.0.0.1:1", label, {
        cloudURL: "http://127.0.0.1:1",
        isEarlierBuild: true,
      });

    async function setUpPhone() {
      const phone = createCloudDevice("Phone");
      const phrase = await phone.prepare();
      phone.putBetween("register", async () => ({
        ok: true,
        auth: {
          accountID: "cloud-account",
          login: "ABCD-EFGH",
          sessionToken: "cloud-session",
          sessionExpiresAt: until,
          entitlement: { syncAllowed: true },
          recoveryCode: "code",
        },
      }));
      await phone.signIn(ACCOUNT, "register");
      return { phone, phrase };
    }

    it("shows another phrase only when the service has taken it", async () => {
      const { phone, phrase } = await setUpPhone();
      const before = phone.shown.length;
      phone.putBetween("replaceRecoveryKey", refused);
      expect(await phone.rotatePhrase()).toMatchObject({ ok: false });
      expect(phone.shown).toHaveLength(before);

      phone.putBetween("replaceRecoveryKey", async () => ({ ok: true }));
      const rotated = await phone.rotatePhrase();
      expect(rotated).toMatchObject({ ok: true });
      expect(phone.shown.slice(before)).toEqual([
        (rotated as { recoveryPhrase: string }).recoveryPhrase,
      ]);
      expect(phone.shown.at(-1)).not.toBe(phrase);
    });

    it("invites a guest, whose account then gets a password", async () => {
      const { phone } = await setUpPhone();
      phone.putBetween("issuePartnerInvite", refused);
      await expect(phone.invitePartner()).rejects.toThrow("rate_limited");
      phone.putBetween("issuePartnerInvite", async () => ({
        ok: true,
        result: { invite: {}, inviteURL: "ovumcy://backup-sync?invite_token=a%2Bb#k=secret" },
      }));
      const invite = await phone.invitePartner();
      expect(invite).toBe("a+b");

      const guest = createCloudDevice("Guest");
      guest.putBetween("acceptPartnerInviteAsGuest", refused);
      await expect(guest.joinAsGuest(invite)).rejects.toThrow("rate_limited");
      guest.putBetween("acceptPartnerInviteAsGuest", async () => ({
        ok: true,
        result: {
          accountID: "guest-account",
          sessionToken: "guest-session",
          sessionExpiresAt: until,
          grant: {},
          invite: {},
        },
      }));
      await guest.joinAsGuest(invite);

      guest.putBetween("upgradeGuestAccount", refused);
      expect(await guest.upgradeGuest("nine slow rivers")).toMatchObject({
        ok: false,
        errorCode: "rate_limited",
      });
      guest.putBetween("upgradeGuestAccount", async () => ({
        ok: true,
        result: { accountID: "guest-account", login: "IJKL-MNOP", recoveryCode: "code" },
      }));
      expect(await guest.upgradeGuest("nine slow rivers")).toMatchObject({
        ok: true,
        login: "IJKL-MNOP",
      });
      expect(await guest.readAccountID()).toBe("guest-account");

      // From here on the device proves the password that the guest has chosen.
      let proven: unknown;
      guest.putBetween("regenerateRecoveryCode", async () => {
        proven = guest.requests.at(-1)!.input;
        return { ok: true, result: { recoveryCode: "another code" } };
      });
      expect(await guest.makeRecoveryCode()).toMatchObject({ recoveryCode: "another code" });
      expect(proven).toMatchObject({ currentPassword: "nine slow rivers" });
    });
  });
});

it("a call that the double does not have fails by its name", () => {
  const { client } = createAccountServer();
  expect(() => client["noSuchCall" as keyof SyncAPIClient]).toThrow("the double has no noSuchCall");
});

it("a request without a proof goes past the double of the first steps as it is", async () => {
  const asked: string[] = [];
  const fetch = answerFirstSteps(async (url) => {
    asked.push(url);
    return new Response("healthy", { status: 202 });
  });
  const answer = await fetch("http://127.0.0.1:1/healthz");
  expect([answer.status, await answer.text()]).toEqual([202, "healthy"]);
  expect(asked).toEqual(["http://127.0.0.1:1/healthz"]);
});

it("no device begins with a network that the test has loaded for itself", () => {
  const network = "../sync/redirect-refusing-fetch";
  jest.doMock(network, () => ({ redirectRefusingFetch: jest.fn() }));
  jest.requireMock(network);
  try {
    expect(() => createAppDevice("http://127.0.0.1:1", "Phone", { fetch: jest.fn() })).toThrow(
      "this device would use the network of another one",
    );
  } finally {
    jest.resetModules();
  }
  expect(() => createAppDevice("http://127.0.0.1:1", "Phone", { fetch: jest.fn() })).not.toThrow();
});
