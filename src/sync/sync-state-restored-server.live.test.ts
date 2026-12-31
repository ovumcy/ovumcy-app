import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { get } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import { type Account, type AppDevice, createAccount, createAppDevice, dayOf } from "../test/app-device";
import { createPhone } from "../test/sync-state-server";
import { createSyncAPIClient } from "./sync-api-client";
import { decodeSyncSnapshot } from "./sync-snapshot-service";
import { openAccount } from "./sync-state-join";

/**
 * A real ovumcy-sync-community whose operator put an older copy of its database back,
 * under protocol v2. To the devices it is the same as a server that shows its older
 * state on purpose. The test starts the server itself, from the program that
 * OVUMCY_SYNC_LIVE_SERVER_BIN names, because the database changes only while it stands still.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));

const binary = process.env.OVUMCY_SYNC_LIVE_SERVER_BIN ?? "";
const describeIfLive = binary ? describe : describe.skip;

jest.setTimeout(180_000);

const A = dayOf("2026-03-01", "first day, on the phone");
const B = dayOf("2026-03-02", "second day, on the tablet");
const C = dayOf("2026-03-03", "third day, on the laptop");
const D = dayOf("2026-03-04", "fourth day, on the phone");

const START_TRIES = 100;

type OwnSyncServer = {
  baseURL: string;
  /** Keeps the database as it is now, under this name. */
  copyDatabase: (name: string) => Promise<void>;
  /** The database is again as in that copy; without a name there is a new one. */
  putDatabaseBack: (name: string | null) => Promise<void>;
  stop: () => Promise<void>;
};

async function findFreePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as { port: number };
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** A server on this machine, whose database is copied and put back while it stands still. */
async function startOwnSyncServer(): Promise<OwnSyncServer> {
  const folder = mkdtempSync(join(tmpdir(), "ovumcy-sync-"));
  const present = join(folder, "present");
  const address = `127.0.0.1:${await findFreePort()}`;
  const baseURL = `http://${address}`;
  const env = {
    ...process.env,
    BIND_ADDR: address,
    DB_PATH: join(present, "sync.sqlite"),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    // One run of the tests asks for more than one person does in the time of the limits.
    AUTH_RATE_LIMIT_COUNT: "1000",
    SYNC_RATE_LIMIT_COUNT: "1000",
  };
  let server: ChildProcess | null = null;

  const start = async () => {
    mkdirSync(present, { recursive: true });
    const migrated = spawnSync(binary, ["migrate"], { env, stdio: "ignore" });
    if (migrated.status !== 0) {
      throw new Error("the sync server could not make its database");
    }
    const next = spawn(binary, ["serve"], { env, stdio: "ignore" });
    server = next;
    for (let tries = 0; tries < START_TRIES; tries += 1) {
      if (next.exitCode !== null) {
        break;
      }
      if (await isHealthy(baseURL)) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("the sync server did not start");
  };
  const halt = async () => {
    const running = server;
    server = null;
    if (running && running.exitCode === null) {
      const ended = new Promise((resolve) => running.once("exit", resolve));
      running.kill();
      await ended;
    }
  };
  const stop = async () => {
    await halt();
    rmSync(folder, { recursive: true, force: true });
  };

  try {
    await start();
  } catch (error) {
    await stop();
    throw error;
  }
  return {
    baseURL,
    copyDatabase: async (name) => {
      await halt();
      cpSync(present, join(folder, `copy-${name}`), { recursive: true });
      await start();
    },
    putDatabaseBack: async (name) => {
      await halt();
      rmSync(present, { recursive: true, force: true });
      if (name !== null) {
        cpSync(join(folder, `copy-${name}`), present, { recursive: true });
      }
      await start();
    },
    stop,
  };
}

function isHealthy(baseURL: string): Promise<boolean> {
  return new Promise((resolve) => {
    get(`${baseURL}/healthz`, (answer) => {
      answer.resume();
      resolve(answer.statusCode === 200);
    }).on("error", () => resolve(false));
  });
}

describeIfLive("a server that got an older copy of its database back", () => {
  let server: OwnSyncServer;
  let finders = 0;

  beforeAll(async () => {
    server = await startOwnSyncServer();
  });
  afterAll(() => server?.stop());

  /** What somebody gets who has only a sign-in and this phrase: the diary, or why not. */
  async function openWith(account: Account, phrase: string) {
    const client = createSyncAPIClient(server.baseURL);
    const signedIn = await client.login(account);
    if (!signedIn.ok || !("auth" in signedIn)) {
      throw new Error("no sign-in");
    }
    finders += 1;
    const { context } = createPhone({ api: client }, `finder ${finders}`, {
      callSync: (call) => call(signedIn.auth.sessionToken),
    });
    const opened = await openAccount(context, deriveRecoveryKeys(phrase));
    if (opened.status === "opened") {
      return decodeSyncSnapshot(opened.account.backup!.snapshot).dayLogs;
    }
    return "reason" in opened ? opened.reason : opened.status;
  }

  async function setUp(...labels: string[]) {
    const account = createAccount();
    const phone = createAppDevice(server.baseURL, "Phone");
    const phrase = await phone.register(account);
    await phone.writeDay(A);
    expect(await phone.upload()).toMatchObject({ ok: true });
    const others: AppDevice[] = [];
    for (const label of labels) {
      const device = createAppDevice(server.baseURL, label);
      for (const one of [phone, ...others]) {
        device.typed.keepCodes.push(await one.readCode());
      }
      expect(await device.recover(account, phrase)).toMatchObject({ ok: true });
      others.push(device);
    }
    return { account, phone, phrase, others };
  }

  const listed = async (device: AppDevice) => {
    const list = await device.readList();
    return list.ok ? list.devices.map(({ deviceID }) => deviceID) : list.errorCode;
  };

  it("cannot pass an older backup off as the newest one", async () => {
    const { account, phone, phrase } = await setUp();
    await server.copyDatabase("one day");
    await phone.writeDay(D);
    expect(await phone.upload()).toMatchObject({ ok: true });
    await server.putDatabaseBack("one day");

    expect(await phone.restore()).toEqual({ ok: false, errorCode: "backup_refused" });
    expect(await phone.readDays()).toEqual([A, D]);

    // It is replaced only after a yes, and then the server has both days again.
    phone.person.overBackup = async (reason) => {
      phone.asked.uploads.push(reason);
      return phone.asked.uploads.length > 1;
    };
    expect(await phone.upload()).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
    expect(await openWith(account, phrase)).toEqual([A]);
    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(await openWith(account, phrase)).toEqual([A, D]);
    expect(await phone.restore()).toMatchObject({ ok: true });
    expect(await phone.readDays()).toEqual([A, D]);
  });

  it("gets a removal and a new phrase back from the device that made them", async () => {
    const { account, phone, phrase, others } = await setUp("Tablet", "Laptop");
    const [tablet, laptop] = others as [AppDevice, AppDevice];
    await server.copyDatabase("three devices");
    const [phoneID, tabletID, laptopID] = await Promise.all(
      [phone, tablet, laptop].map((one) => one.readID()),
    );
    expect(await phone.remove(tabletID!)).toMatchObject({ ok: true, status: "removed" });
    expect(await phone.changePhrase()).toMatchObject({ ok: true, newPhrase: "in_force" });
    await phone.readNewsAndConfirm();
    await phone.writeDay(D);
    expect(await phone.upload()).toMatchObject({ ok: true });
    const next = phone.shown.at(-1)!;
    await server.putDatabaseBack("three devices");

    // The older state is whole and genuine. A device that has seen nothing newer cannot
    // notice it, and neither can the removed one: they go on with each other.
    await tablet.writeDay(B);
    expect(await tablet.upload()).toMatchObject({ ok: true });
    expect(await laptop.restore()).toMatchObject({ ok: true });
    expect(await laptop.readDays()).toEqual([A, B]);
    expect(await openWith(account, next)).toBe("phrase_unknown");

    // The phone knows better, and changes nothing by looking.
    expect(await phone.restore()).toEqual({ ok: false, errorCode: "device_list_shortened" });
    expect(await listed(phone)).toBe("device_list_shortened");
    expect(await phone.readDays()).toEqual([A, D]);
    phone.person.askBeforeRestart = async (question) => {
      phone.asked.restarts.push(question);
      return phone.asked.restarts.length > 1;
    };
    expect(await phone.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(phone.asked.restarts).toMatchObject([{ way: "put_back", list: "own" }]);
    expect(await openWith(account, phrase)).toEqual([A, B]);

    // After the yes the removal and the phrase hold again.
    expect(await phone.restart()).toMatchObject({ ok: true, status: "put_back" });
    expect(await listed(phone)).toEqual([phoneID, laptopID]);
    expect(await openWith(account, next)).toEqual([A, D]);
    expect(await openWith(account, phrase)).toBe("phrase_replaced");
    await tablet.signIn(account);
    expect(await tablet.restore()).toEqual({ ok: false, errorCode: "device_removed" });
    expect(await tablet.readDays()).toEqual([A, B]);

    // The laptop follows by itself. Its own day is not lost without a question.
    await laptop.writeDay(C);
    laptop.person.overBackup = async (reason) => {
      laptop.asked.uploads.push(reason);
      return false;
    };
    expect(await laptop.upload()).toEqual({
      ok: false,
      errorCode: "upload_over_backup_declined",
    });
    expect(await laptop.readDays()).toEqual([A, B, C]);
    expect(await laptop.restore()).toMatchObject({ ok: true });
    expect(await laptop.readDays()).toEqual([A, D]);
  });

  it("shows a new device by its codes that a list is older than the devices know", async () => {
    const { account, phone, phrase, others } = await setUp("Tablet");
    const [tablet] = others as [AppDevice];
    await server.copyDatabase("before the removal");
    const [phoneID, tabletID] = [await phone.readID(), await tablet.readID()];
    expect(await phone.remove(tabletID)).toMatchObject({ ok: true });
    const code = await phone.readCode();
    await server.putDatabaseBack("before the removal");

    // The phrase opens the older list. The person sees the removed device in it, and the
    // code of the phone, which names the newer list, fits no device here.
    const laptop = createAppDevice(server.baseURL, "Laptop");
    laptop.person.askToJoin = async (question) => {
      laptop.asked.joins.push(question);
      return laptop.asked.joins.length > 1 ? null : { keepCodes: [code] };
    };
    expect(await laptop.recover(account, phrase)).toEqual({
      ok: false,
      errorCode: "join_declined",
    });
    const [first, second] = laptop.asked.joins;
    expect(first!.devices.map(({ deviceID }) => deviceID)).toEqual([phoneID, tabletID]);
    expect(first!.readCode(code)).toEqual({ ok: false, reason: "not_in_list" });
    expect(second).toMatchObject({ problem: "not_in_list" });
    expect(laptop.requests.map(({ method }) => method)).not.toContain("writeState");
    expect(await laptop.readDays()).toEqual([]);
  });

  it("gets list, phrase and diary back when it has lost everything", async () => {
    const { account, phone, phrase } = await setUp();
    await phone.writeDay(D);
    await server.putDatabaseBack(null);

    expect(await phone.upload()).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(await phone.readDays()).toEqual([A, D]);

    // The same name and password make a new account there, and nothing is taken for a
    // first backup: the phone knows that there was a list.
    await phone.signIn(account, "register");
    expect(await phone.upload()).toEqual({ ok: false, errorCode: "device_list_shortened" });
    expect(await openWith(account, phrase)).toBe("no_list");
    expect(await phone.restart()).toMatchObject({ ok: true, status: "put_back" });
    expect(await listed(phone)).toEqual([await phone.readID()]);
    expect(await openWith(account, phrase)).toEqual([A, D]);
    expect(await phone.readDays()).toEqual([A, D]);
  });
});
