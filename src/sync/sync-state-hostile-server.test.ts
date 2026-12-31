import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import { createAccountServer } from "../test/account-server";
import { type AppDevice, createAccount, dayOf } from "../test/app-device";
import { createPhone, registryOf } from "../test/sync-state-server";
import { decodeSyncSnapshot } from "./sync-snapshot-service";
import { openAccount } from "./sync-state-join";

/**
 * The whole app on several devices against a server that lies. What it must refuse, and
 * what it cannot notice, is in `docs/sync-trust-model.md`, "Signed Device List".
 */

jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));
jest.setTimeout(60_000);

const A = dayOf("2026-03-01", "first day, on the phone");
const B = dayOf("2026-03-02", "second day, on the tablet");
const C = dayOf("2026-03-03", "third day, on the laptop");
const D = dayOf("2026-03-04", "fourth day, on the phone");
const PASSWORD = createAccount();

async function setUp(...labels: string[]) {
  const { server, createDevice } = createAccountServer();
  const phone = createDevice("Phone");
  const phrase = await phone.register(PASSWORD);
  await phone.writeDay(A);
  expect(await phone.upload()).toMatchObject({ ok: true });
  const others: AppDevice[] = [];
  for (const label of labels) {
    const device = createDevice(label);
    for (const one of [phone, ...others]) {
      device.typed.keepCodes.push(await one.readCode());
    }
    expect(await device.recover(PASSWORD, phrase)).toMatchObject({ ok: true });
    others.push(device);
  }
  let finders = 0;
  /** What somebody gets from this server who has only this phrase. */
  const openWith = async (recoveryPhrase: string) => {
    finders += 1;
    const { context } = createPhone(server, `finder ${finders}`);
    const opened = await openAccount(context, deriveRecoveryKeys(recoveryPhrase));
    return opened.status === "opened"
      ? decodeSyncSnapshot(opened.account.backup!.snapshot).dayLogs
      : opened.status;
  };
  return { server, createDevice, phone, phrase, others, openWith };
}

const listed = async (device: AppDevice) => {
  const list = await device.readList();
  return list.ok ? list.devices.map(({ deviceID }) => deviceID) : list.errorCode;
};
const CHANGES = [
  "writeState",
  "putBackup",
  "replaceRecoveryPackage",
  "putBlob",
  "putRecoveryKey",
  "rekey",
];
const changesOf = ({ requests }: AppDevice) =>
  requests.filter(({ method }) => CHANGES.includes(method)).length;

describe("a server that hides a removal, together with the removed device", () => {
  /** An upload, a restore and a look at the list. */
  const REFUSED = [
    { ok: false, errorCode: "device_list_refused" },
    { ok: false, errorCode: "device_list_refused" },
    "device_list_refused",
  ];

  async function setUpFork() {
    const setup = await setUp("Tablet", "Laptop");
    const [tablet, laptop] = setup.others as [AppDevice, AppDevice];
    const { server, phone } = setup;
    const before = server.state;
    expect(await phone.remove(await tablet.readID())).toMatchObject({ ok: true });
    await phone.writeDay(D);
    expect(await phone.upload()).toMatchObject({ ok: true });
    return { ...setup, tablet, laptop, before, after: server.state };
  }

  it("gets nothing from the device that made it, whatever the removed one adds", async () => {
    const { server, phone, tablet, laptop, before, after } = await setUpFork();
    server.state = before;
    // Signed by the removed device, and valid by every rule of the older list.
    expect(await tablet.remove(await laptop.readID())).toMatchObject({ ok: true });
    await tablet.writeDay(B);
    expect(await tablet.upload()).toMatchObject({ ok: true });
    const fork = server.state;
    expect(registryOf(fork.entries)!.newest.body.seq).toBe(
      registryOf(after.entries)!.newest.body.seq,
    );

    const count = changesOf(phone);
    await phone.writeDay(C);
    const answers = [await phone.upload(), await phone.restore(), await listed(phone)];
    expect(answers).toEqual(REFUSED);
    expect(changesOf(phone)).toBe(count);
    expect(server.state).toBe(fork);
    expect(await phone.readDays()).toEqual([A, C, D]);
  });

  it("is followed by a device that has not seen it, which then refuses the other list", async () => {
    const { server, phone, phrase, tablet, laptop, before, after } = await setUpFork();
    server.state = before;
    await tablet.writeDay(B);
    expect(await tablet.changePhrase()).toMatchObject({ ok: true });
    expect(await tablet.upload()).toMatchObject({ ok: true });
    // This is the limit: nothing here says that a removal is missing, and what the laptop
    // uploads now opens on the removed device.
    expect(await laptop.restore()).toMatchObject({ ok: true });
    await laptop.writeDay(C);
    expect(await laptop.upload()).toMatchObject({ ok: true });
    expect(await tablet.restore()).toMatchObject({ ok: true });
    expect(await tablet.readDays()).toEqual([A, B, C]);
    expect(await listed(laptop)).toEqual([
      await phone.readID(),
      await tablet.readID(),
      await laptop.readID(),
    ]);

    // Once it is shown the list with the removal, it says so and keeps its diary.
    server.state = after;
    const count = changesOf(laptop);
    const answers = [await laptop.upload(), await laptop.restore(), await listed(laptop)];
    expect(answers).toEqual(REFUSED);
    expect(changesOf(laptop)).toBe(count);
    expect(await laptop.readDays()).toEqual([A, B, C]);

    // A start-over would cost the others their list, and the question says so.
    laptop.person.askBeforeRestart = async (question) => {
      laptop.asked.restarts.push(question);
      return false;
    };
    expect(await laptop.restart()).toMatchObject({ errorCode: "restart_declined" });
    expect(laptop.asked.restarts).toMatchObject([{ way: "start_over", otherDeviceMayHelp: true }]);
    expect(server.state).toBe(after);

    // The phrase leads back without that, once the person gives up the diary made there.
    const latest = laptop.asked.joins.length;
    laptop.typed.keepCodes = [await phone.readCode()];
    expect(await laptop.adopt(phrase)).toMatchObject({ ok: true });
    expect(laptop.asked.joins.slice(latest)).toMatchObject([
      { diary: "replaced", leavesOldPlace: true },
    ]);
    expect(await laptop.readDays()).toEqual([A, D]);
    expect(await listed(phone)).toEqual([await phone.readID(), await laptop.readID()]);
    expect(await tablet.restore()).toEqual(REFUSED[0]);
  });
});

describe("a server that hides everything", () => {
  const NOTHING = { entries: [], deliveries: [], recoveryPackage: null, blob: null };

  it("gets nothing under an earlier protocol from a listed device that enters its phrase", async () => {
    const { server, phone, phrase } = await setUp();
    server.state = NOTHING;
    const count = changesOf(phone);
    expect(await phone.adopt(phrase)).toEqual({
      ok: false,
      errorCode: "device_list_shortened",
    });
    expect(changesOf(phone)).toBe(count);
    expect(server.state).toBe(NOTHING);
    expect(phone.asked.joins).toEqual([]);
    expect(await phone.readDays()).toEqual([A]);
  });

  it("is taken for an account without a backup by a new device, which stores nothing", async () => {
    const { server, createDevice, phrase } = await setUp();
    server.state = NOTHING;
    const laptop = createDevice("Laptop");
    await laptop.writeDay(C);
    expect(await laptop.recover(PASSWORD, phrase)).toEqual({
      ok: false,
      errorCode: "recovery_package_not_found",
    });
    expect(changesOf(laptop)).toBe(0);
    expect(server.state).toBe(NOTHING);
    expect(await laptop.readDays()).toEqual([C]);
  });
});

describe("a server that says it stored a backup, and did not", () => {
  it("is believed for the time being, and is found out by the next sync", async () => {
    const { server, phone, openWith, phrase } = await setUp();
    await phone.writeDay(D);
    const before = server.state;
    phone.putBetween("putBackup", async (send) => {
      const answer = await send();
      server.state = before;
      return answer;
    });
    expect(await phone.upload()).toMatchObject({ ok: true });
    phone.putBetween("putBackup", null);

    expect(await openWith(phrase)).toEqual([A]);
    expect(await phone.restore()).toEqual({ ok: false, errorCode: "backup_refused" });
    expect(await phone.readDays()).toEqual([A, D]);
    phone.person.overBackup = async (reason) => {
      phone.asked.uploads.push(reason);
      return phone.asked.uploads.length > 1;
    };
    expect(await phone.upload()).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
    expect(await phone.upload()).toMatchObject({ ok: true });
    expect(await openWith(phrase)).toEqual([A, D]);
  });
});
