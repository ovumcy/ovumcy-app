import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import { type Account, type AppDevice, createAccount, createAppDevice, dayOf } from "../test/app-device";
import { createPhone, LOST } from "../test/sync-state-server";
import { createSyncAPIClient } from "./sync-api-client";
import { decodeSyncSnapshot } from "./sync-snapshot-service";
import { openAccount } from "./sync-state-join";

/**
 * The life of one account with several devices under protocol v2, against a running
 * ovumcy-sync-community that OVUMCY_SYNC_LIVE_BASE_URL names. Each device is the app as
 * its screens call it, with storage and memory of its own (`src/test/app-device.ts`).
 * After every step the diaries are compared record by record. It registers accounts, so
 * it runs against this machine only.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));
jest.mock("../security/platform-scrypt", () => jest.requireActual("../test/node-scrypt"));

const liveBaseURL = (process.env.OVUMCY_SYNC_LIVE_BASE_URL ?? "").replace(/\/+$/, "");
const isLocal = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(liveBaseURL);
const describeIfLive = isLocal ? describe : describe.skip;

jest.setTimeout(180_000);

const A = dayOf("2026-03-01", "first day, on the phone");
const B = dayOf("2026-03-02", "second day, on the tablet");
const C = dayOf("2026-03-03", "third day, on the laptop");
const D = dayOf("2026-03-04", "fourth day, on the phone");

/** One for each account: the server ends the oldest sessions of an account that has many. */
const finderSessions = new Map<string, string>();
let finders = 0;

/** What somebody gets who has only a sign-in and this phrase: the diary, or why not. */
async function openWith(account: Account, phrase: string) {
  const client = createSyncAPIClient(liveBaseURL);
  if (!finderSessions.has(account.login)) {
    const signedIn = await client.login(account);
    if (!signedIn.ok || !("auth" in signedIn)) {
      throw new Error("no sign-in");
    }
    finderSessions.set(account.login, signedIn.auth.sessionToken);
  }
  finders += 1;
  const { context } = createPhone({ api: client }, `finder ${finders}`, {
    callSync: (call) => call(finderSessions.get(account.login)!),
  });
  const opened = await openAccount(context, deriveRecoveryKeys(phrase));
  if (opened.status === "opened") {
    return decodeSyncSnapshot(opened.account.backup!.snapshot).dayLogs;
  }
  return "reason" in opened ? opened.reason : opened.status;
}

/** An account that the phone began with one day, and the devices that joined it. */
async function setUp(...labels: string[]) {
  const account = createAccount();
  const phone = createAppDevice(liveBaseURL, "Phone");
  const phrase = await phone.register(account);
  await phone.writeDay(A);
  expect(await phone.upload()).toMatchObject({ ok: true });
  const others: AppDevice[] = [];
  for (const label of labels) {
    others.push(await letIn(account, phrase, label, [phone, ...others]));
  }
  return { account, phone, phrase, others };
}

async function letIn(account: Account, phrase: string, label: string, kept: AppDevice[]) {
  const device = createAppDevice(liveBaseURL, label);
  for (const one of kept) {
    device.typed.keepCodes.push(await one.readCode());
  }
  expect(await device.recover(account, phrase)).toMatchObject({ ok: true });
  return device;
}

async function listed(device: AppDevice): Promise<string[]> {
  const list = await device.readList();
  expect(list).toMatchObject({ ok: true, isCurrentList: true });
  return (list as Extract<typeof list, { ok: true }>).devices.map(({ deviceID }) => deviceID);
}

const idsOf = (...devices: AppDevice[]) => Promise.all(devices.map((one) => one.readID()));

/**
 * Holds the first write of each device back until all of them are made, so that they are
 * built over the same state, and then hands them to the server one after the other: sent
 * together, one of them can be answered as busy and never judged.
 */
function meetAt(...devices: AppDevice[]) {
  let waiting = devices.length;
  let open = () => {};
  let turn: Promise<unknown> = new Promise<void>((resolve) => (open = resolve));
  for (const device of devices) {
    for (const method of ["writeState", "putBackup"] as const) {
      device.putBetween(method, (send) => {
        device.putBetween("writeState", null);
        device.putBetween("putBackup", null);
        turn = turn.then(send);
        waiting -= 1;
        if (waiting === 0) {
          open();
        }
        return turn;
      });
    }
  }
}

describeIfLive("the devices of one account on a real server", () => {
  it("keep the diary whole while devices come, go and change the phrase", async () => {
    const { account, phone, phrase } = await setUp();
    expect(await openWith(account, phrase)).toEqual([A]);

    // Joined with the phrase and the code of the phone: the diary comes along.
    const tablet = await letIn(account, phrase, "Tablet", [phone]);
    expect(await tablet.readDays()).toEqual([A]);
    expect(await listed(phone)).toEqual(await idsOf(phone, tablet));

    await tablet.writeDay(B);
    expect(await tablet.upload()).toMatchObject({ ok: true });
    expect(await phone.restore()).toMatchObject({ ok: true, entriesLeftOut: 0 });
    expect(await phone.readDays()).toEqual([A, B]);

    const laptop = await letIn(account, phrase, "Laptop", [phone, tablet]);
    await laptop.writeDay(C);
    expect(await laptop.upload()).toMatchObject({ ok: true });
    expect([phone, tablet, laptop].flatMap(({ asked }) => asked.uploads)).toEqual([]);

    // The phone has not seen the third day. It says so, and a no replaces nothing.
    await phone.writeDay(D);
    phone.person.overBackup = async (reason) => {
      phone.asked.uploads.push(reason);
      return false;
    };
    expect(await phone.upload()).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
    expect(phone.asked.uploads).toEqual(["other_phone"]);
    expect(await phone.readDays()).toEqual([A, B, D]);
    expect(await openWith(account, phrase)).toEqual([A, B, C]);
    expect(await phone.restore()).toMatchObject({ ok: true });
    await phone.writeDay(D);
    expect(await phone.upload()).toMatchObject({ ok: true });

    // The removal encrypts the backup again. The laptop is offline from here on.
    const tabletID = await tablet.readID();
    expect(await phone.remove(tabletID)).toMatchObject({
      ok: true,
      status: "removed",
      sessions: "ended",
      usedOwnDiary: false,
    });
    expect(await listed(phone)).toEqual(await idsOf(phone, laptop));
    expect(await openWith(account, phrase)).toEqual([A, B, C, D]);
    expect(await tablet.restore()).toEqual({ ok: false, errorCode: "unauthorized" });

    // With the password it is signed in again, and that opens nothing.
    await tablet.signIn(account);
    expect(await tablet.restore()).toEqual({ ok: false, errorCode: "device_removed" });
    expect(await tablet.upload()).toEqual({ ok: false, errorCode: "device_removed" });
    expect(await tablet.readDays()).toEqual([A, B]);

    // Two more keys while the laptop is away: one sync is enough for it.
    for (let change = 0; change < 2; change += 1) {
      expect(await phone.changePhrase()).toMatchObject({ ok: true, newPhrase: "in_force" });
      expect(await phone.readNewsAndConfirm()).toMatchObject({ status: "new_in_force" });
      expect(await phone.readPhraseNews()).toBeNull();
    }
    const [, second, third] = phone.shown;
    expect(await openWith(account, phrase)).toBe("phrase_replaced");
    expect(await openWith(account, second!)).toBe("phrase_replaced");
    expect(await openWith(account, third!)).toEqual([A, B, C, D]);
    expect(await laptop.restore()).toMatchObject({
      ok: true,
      phraseNews: { status: "changed_elsewhere" },
    });
    expect(await laptop.readDays()).toEqual([A, B, C, D]);
    // The laptop sealed the key for the phrase once more, and the phrase still opens it.
    expect(await openWith(account, third!)).toEqual([A, B, C, D]);

    // Every run of a listed device ends the sign-in of one that has left. The way back for
    // it is another sign-in with the phrase in force, and nothing else.
    expect(await tablet.restore()).toEqual({ ok: false, errorCode: "unauthorized" });
    tablet.typed.keepCodes = [await phone.readCode(), await laptop.readCode()];
    await tablet.signIn(account);
    expect(await tablet.adopt(phrase)).toEqual({ ok: false, errorCode: "phrase_replaced" });
    expect(await tablet.readDays()).toEqual([A, B]);
    expect(await tablet.adopt(third!)).toMatchObject({ ok: true });
    expect(await tablet.readDays()).toEqual([A, B, C, D]);
    expect(await tablet.readID()).not.toBe(tabletID);
    expect(await listed(laptop)).toEqual(await idsOf(phone, laptop, tablet));
  });

  it("leaves the place of an owner who was cut off to the phrase", async () => {
    const { account, phone, phrase, others } = await setUp("Tablet");
    const [tablet] = others as [AppDevice];
    expect(await tablet.remove(await phone.readID())).toMatchObject({ ok: true });
    expect(await phone.restore()).toEqual({ ok: false, errorCode: "unauthorized" });
    await phone.signIn(account);

    // No code of the tablet: it goes, and the phone has the diary and the account back.
    expect(await phone.adopt(phrase)).toMatchObject({ ok: true });
    expect(await phone.readDays()).toEqual([A]);
    expect(await listed(phone)).toEqual(await idsOf(phone));
    expect(await tablet.restore()).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(await openWith(account, phrase)).toEqual([A]);
  });

  it("let a device in where the server's own table of devices is full", async () => {
    const { account, phrase } = await setUp("two", "three", "four", "five", "six");
    const last = await letIn(account, phrase, "last", []);
    expect(await last.readDays()).toEqual([A]);
    expect(await listed(last)).toEqual(await idsOf(last));
  });

  describe("that change something at the same moment", () => {
    it("keep a backup that came during a removal, byte for byte its content", async () => {
      const { account, phone, phrase, others } = await setUp("Tablet", "Laptop");
      const [tablet, laptop] = others as [AppDevice, AppDevice];
      await tablet.writeDay(B);
      const laptopID = await laptop.readID();
      // The backup of the tablet arrives while the removal is on its way.
      phone.putBetween("writeState", async (send) => {
        phone.putBetween("writeState", null);
        expect(await tablet.upload()).toMatchObject({ ok: true });
        return send();
      });
      expect(await phone.remove(laptopID)).toMatchObject({
        ok: true,
        status: "removed",
        hasOtherBackup: true,
        usedOwnDiary: false,
      });
      expect(await openWith(account, phrase)).toEqual([A, B]);
      // Its own diary is not based on that backup, and the phone knows it.
      expect(await phone.readDays()).toEqual([A]);
      phone.person.overBackup = async () => false;
      expect(await phone.upload()).toEqual({
        ok: false,
        errorCode: "upload_over_backup_declined",
      });
      expect(await openWith(account, phrase)).toEqual([A, B]);
    });

    it("end with one list and one key after two removals", async () => {
      const { account, phone, phrase, others } = await setUp("Tablet", "Laptop");
      const [tablet, laptop] = others as [AppDevice, AppDevice];
      const laptopID = await laptop.readID();
      meetAt(phone, tablet);
      const results = await Promise.all([phone.remove(laptopID), tablet.remove(laptopID)]);
      expect(results.map((one) => one.ok && one.status).sort()).toEqual([
        "already_gone",
        "removed",
      ]);
      for (const device of [phone, tablet]) {
        expect(await listed(device)).toEqual(await idsOf(phone, tablet));
        expect(await device.restore()).toMatchObject({ ok: true });
        expect(await device.readDays()).toEqual([A]);
      }
      expect(await openWith(account, phrase)).toEqual([A]);
    });

    it("end with one phrase, and each device names the right one", async () => {
      const { account, phone, phrase, others } = await setUp("Tablet");
      const [tablet] = others as [AppDevice];
      meetAt(phone, tablet);
      const results = await Promise.all([phone.changePhrase(), tablet.changePhrase()]);
      const devices = [phone, tablet];
      const winner = results.findIndex((one) => "newPhrase" in one && one.newPhrase === "in_force");
      const loser = 1 - winner;
      expect(results[loser]).toMatchObject({ newPhrase: "not_in_force" });
      expect(await openWith(account, devices[winner]!.shown.at(-1)!)).toEqual([A]);
      expect(await openWith(account, devices[loser]!.shown.at(-1)!)).toBe("phrase_unknown");
      expect(await openWith(account, phrase)).toBe("phrase_replaced");
      for (const device of devices) {
        expect(await device.restore()).toMatchObject({ ok: true });
        expect(await device.readDays()).toEqual([A]);
      }
    });

    it("lose no record without a question after two backups", async () => {
      const { account, phone, phrase, others } = await setUp("Tablet");
      const [tablet] = others as [AppDevice];
      await phone.writeDay(D);
      await tablet.writeDay(B);
      for (const device of [phone, tablet]) {
        device.person.overBackup = async (reason) => {
          device.asked.uploads.push(reason);
          return false;
        };
      }
      meetAt(phone, tablet);
      const results = await Promise.all([phone.upload(), tablet.upload()]);
      const winner = results.findIndex(({ ok }) => ok);
      const devices = [phone, tablet];
      expect(results[1 - winner]).toEqual({
        ok: false,
        errorCode: "upload_over_backup_declined",
      });
      expect(devices[1 - winner]!.asked.uploads).toEqual(["other_phone"]);
      expect(await openWith(account, phrase)).toEqual(await devices[winner]!.readDays());
      expect(await phone.readDays()).toEqual([A, D]);
      expect(await tablet.readDays()).toEqual([A, B]);
    });
  });

  describe("whose app ends at any request", () => {
    /**
     * Kills the app at every request of `action` in turn, before and after the server has
     * had it, and lets `check` look at what is left. Returns how many places there were.
     */
    async function killEverywhere(
      device: AppDevice,
      action: () => Promise<unknown>,
      check: () => Promise<void>,
    ): Promise<number> {
      let places = 0;
      for (const moment of ["before", "after"] as const) {
        for (let at = 1; await device.killDuring(action, at, moment); at += 1) {
          places += 1;
          await check();
        }
        await check();
      }
      return places;
    }

    it("have one phrase that opens the backup, and name it, after a change of it", async () => {
      const { account, phone, phrase, others } = await setUp("Tablet");
      const [tablet] = others as [AppDevice];
      let inForce = phrase;
      const places = await killEverywhere(phone, phone.changePhrase, async () => {
        expect(await phone.readDays()).toEqual([A]);
        const shown = phone.shown.at(-1)!;
        const news = await phone.readPhraseNews();
        const opened = await openWith(account, shown);
        if (shown !== inForce && opened !== "phrase_unknown") {
          // It arrived. The app must not say that this phrase opens nothing.
          expect(opened).toEqual([A]);
          expect(await openWith(account, inForce)).toBe("phrase_replaced");
          expect(news?.status).not.toBe("not_changed");
          inForce = shown;
        } else {
          expect(await openWith(account, inForce)).toEqual([A]);
          expect(news?.status).not.toBe("new_in_force");
        }
        // The next start finishes it, or has nothing to finish.
        expect(await phone.changePhrase()).toMatchObject({ ok: true });
        const last = phone.shown.at(-1)!;
        expect(await openWith(account, last)).toEqual([A]);
        inForce = last;
        expect(await phone.readNewsAndConfirm()).toMatchObject({ status: "new_in_force" });
      });
      expect(places).toBeGreaterThan(10);
      expect(await tablet.restore()).toMatchObject({ ok: true });
      expect(await tablet.readDays()).toEqual([A]);
    });

    it("finish a removal, with one new key and the diary as it was", async () => {
      const { account, phone, phrase } = await setUp();
      let tablet = await letIn(account, phrase, "Tablet", [phone]);
      const places = await killEverywhere(
        phone,
        async () => phone.remove(await tablet.readID()),
        async () => {
          expect(await phone.remove(await tablet.readID())).toMatchObject({ ok: true });
          expect(await listed(phone)).toEqual(await idsOf(phone));
          expect(await tablet.restore()).toEqual({ ok: false, errorCode: "unauthorized" });
          expect(await openWith(account, phrase)).toEqual([A]);
          tablet = await letIn(account, phrase, "Tablet", [phone]);
          expect(await phone.upload()).toEqual(expect.objectContaining({ ok: true }));
        },
      );
      expect(places).toBeGreaterThan(10);
    });
  });

  it("start over without the phrase, and each other one joins with the new phrase", async () => {
    const { account, phone, phrase, others } = await setUp("Tablet");
    const [tablet] = others as [AppDevice];
    // Its person has the password and records of their own, and no phrase.
    const laptop = createAppDevice(liveBaseURL, "Laptop");
    await laptop.prepare();
    await laptop.signIn(account);
    await laptop.writeDay(C);
    expect(await laptop.upload()).toEqual({ ok: false, errorCode: "device_not_joined" });

    // A no, and a request that never arrives, leave everything to the old phrase.
    laptop.person.askBeforeRestart = async () => false;
    expect(await laptop.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    laptop.person.askBeforeRestart = async (question) => {
      laptop.asked.restarts.push(question);
      return true;
    };
    laptop.putBetween("writeState", async () => LOST);
    expect(await laptop.restart()).toMatchObject({ ok: false, newPhrase: "unknown" });
    laptop.putBetween("writeState", null);
    expect(await openWith(account, phrase)).toEqual([A]);

    // The next start of the app finishes it with the phrase that was shown for it.
    laptop.kill();
    expect(await laptop.readPhraseNews()).toMatchObject({ status: "undecided" });
    expect(await laptop.restart()).toMatchObject({
      ok: true,
      status: "start_over",
      needsPhraseChange: false,
      phraseNews: { status: "new_in_force", isStartOver: true },
      sessions: "ended",
    });
    expect(laptop.shown).toHaveLength(2);
    await laptop.readNewsAndConfirm();
    expect(laptop.asked.restarts.at(-1)).toMatchObject({
      way: "start_over",
      list: "other",
      otherDeviceMayHelp: false,
      finishesEarlier: true,
    });
    const next = laptop.shown.at(-1)!;
    expect(await laptop.readDays()).toEqual([C]);
    expect(await openWith(account, next)).toEqual([C]);
    expect(await openWith(account, phrase)).toBe("phrase_unknown");

    // The others are signed out, keep their diaries, and come in with the new phrase.
    for (const device of [phone, tablet]) {
      expect(await device.restore()).toEqual({ ok: false, errorCode: "unauthorized" });
      await device.signIn(account);
      expect(await device.restore()).toMatchObject({ ok: false, errorCode: "device_list_refused" });
      expect(await device.readDays()).toEqual([A]);
      device.typed.keepCodes = [await laptop.readCode()];
      if (device === tablet) {
        device.typed.keepCodes.push(await phone.readCode());
      }
      expect(await device.adopt(next)).toMatchObject({ ok: true });
      expect(await device.readDays()).toEqual([C]);
    }
    expect(await listed(laptop)).toEqual(await idsOf(laptop, phone, tablet));
  });
});
