import * as fc from "fast-check";

import type { DayLogRecord } from "../models/day-log";
import { createAccountServer } from "../test/account-server";
import { type AppDevice, createAccount, dayOf } from "../test/app-device";

/**
 * Three devices of one account, one of them removed on the way, in any order of actions,
 * while the server shows any earlier state or parts of several. Whatever it shows, a
 * device keeps to what it has verified, and its diary changes only by a restore.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));

/** A longer search: OVUMCY_HOSTILE_WALKS=200. One walk takes about four seconds. */
const WALKS = Number(process.env.OVUMCY_HOSTILE_WALKS ?? 5);
jest.setTimeout(60_000 + WALKS * 15_000);

type Step = {
  device: number;
  action: "write" | "upload" | "restore" | "list" | "remove" | "phrase" | "restart";
  /** Which earlier state each part comes from; null for the state as it is. */
  shows: [number, number, number, number] | null;
  saysYes: boolean;
};

/** How many states back: the near ones differ in one thing, and are the hard ones. */
const part = fc.oneof({ weight: 3, arbitrary: fc.nat(3) }, { weight: 1, arbitrary: fc.nat(1000) });
const step: fc.Arbitrary<Step> = fc.record({
  device: fc.nat(2),
  // Most steps move backups alone: under a changed list an earlier one is refused anyway.
  action: fc.oneof(
    { weight: 3, arbitrary: fc.constant("write" as const) },
    { weight: 6, arbitrary: fc.constant("upload" as const) },
    { weight: 6, arbitrary: fc.constant("restore" as const) },
    { weight: 4, arbitrary: fc.constantFrom("list", "remove", "phrase", "restart") },
  ),
  shows: fc.oneof(
    { weight: 3, arbitrary: fc.constant(null) },
    // One whole earlier state, or a mix.
    { weight: 2, arbitrary: part.map((at): Step["shows"] => [at, at, at, at]) },
    { weight: 1, arbitrary: fc.tuple(part, part, part, part) },
  ),
  saysYes: fc.boolean(),
});

async function walk(steps: Step[]) {
  const { server, createDevice } = createAccountServer();
  const account = createAccount();
  const phone = createDevice("Phone");
  const phrase = await phone.register(account);
  await phone.writeDay(dayOf("2026-01-01", "first"));
  expect(await phone.upload()).toMatchObject({ ok: true });
  const devices = [phone];
  for (const label of ["Tablet", "Laptop"]) {
    const device = createDevice(label);
    for (const one of devices) {
      device.typed.keepCodes.push(await one.readCode());
    }
    expect(await device.recover(account, phrase)).toMatchObject({ ok: true });
    devices.push(device);
  }

  const history = [server.state];
  const newest = () => server.state.entries.at(-1)!.body;
  const known = await Promise.all(
    devices.map(async (device) => ({
      diary: await device.readDays(),
      /** The newest entry of the list that it accepted. */
      entry: newest(),
      generation: server.state.blob!.generation,
    })),
  );
  /** Which entry took which device out. */
  const removals: { entry: string; deviceID: string }[] = [];
  /** Every uploaded diary, by its bytes at the server, with the list its author knew. */
  const uploads = new Map<string, { diary: DayLogRecord[]; entries: string[] }>();
  const bodies = () => server.state.entries.map(({ body }) => body);
  uploads.set(server.state.blob!.ciphertextBase64, {
    diary: await phone.readDays(),
    entries: bodies(),
  });

  for (const [index, { device: at, action, shows, saysYes }] of steps.entries()) {
    const device = devices[at] as AppDevice;
    const own = known[at]!;
    const deviceID = await device.readID();
    if (shows) {
      const [entries, deliveries, recoveryPackage, blob] = shows.map(
        (one) => history[history.length - 1 - (one % history.length)]!,
      ) as [typeof server.state, typeof server.state, typeof server.state, typeof server.state];
      server.state = {
        entries: entries.entries,
        deliveries: deliveries.deliveries,
        recoveryPackage: recoveryPackage.recoveryPackage,
        blob: blob.blob,
      };
    }
    device.person.overBackup = async () => saysYes;
    device.person.askBeforeRestart = async () => saysYes;
    let givesOwnDiary = false;
    device.person.askAboutCopy = async () => {
      givesOwnDiary = saysYes;
      return saysYes;
    };

    const shown = server.state;
    if (action === "write") {
      const date = new Date(Date.UTC(2026, 0, 2 + index)).toISOString().slice(0, 10);
      const day = dayOf(date as DayLogRecord["date"], `day ${index}`);
      await device.writeDay(day);
      own.diary = [...own.diary, day].sort((a, b) => a.date.localeCompare(b.date));
      expect(await device.readDays()).toEqual(own.diary);
      continue;
    }
    const target = await devices[(at + 1) % devices.length]!.readID();
    const result = await {
      upload: device.upload,
      restore: device.restore,
      list: device.readList,
      remove: () => device.remove(target),
      phrase: device.changePhrase,
      restart: device.restart,
    }[action]();
    if (action === "phrase" || action === "restart") {
      await device.readNewsAndConfirm();
    }

    const diary = await device.readDays();
    if (action === "restore" && result.ok) {
      const { blob } = shown;
      const upload = uploads.get(blob!.ciphertextBase64);
      expect(diary).toEqual(upload!.diary);
      expect(blob!.generation).toBeGreaterThanOrEqual(own.generation);
      // Nobody who knew that this device had left has made it.
      const left = removals.filter((one) => one.deviceID === deviceID);
      expect(left.filter(({ entry }) => upload!.entries.includes(entry))).toEqual([]);
      own.diary = diary;
    }
    // Neither a refusal nor any other action touches a record.
    expect(diary).toEqual(own.diary);

    if (server.state !== shown) {
      history.push(server.state);
      const { blob } = server.state;
      if (blob && blob !== shown.blob) {
        // A new key encrypts the backup of the server again, with the diary in it, unless
        // that one is of no use and the person gave the diary of this device for it.
        const before = shown.blob && uploads.get(shown.blob.ciphertextBase64);
        const isResealed =
          (action === "remove" || action === "phrase") && !givesOwnDiary && before;
        uploads.set(blob.ciphertextBase64, {
          diary: isResealed ? before.diary : diary,
          entries: bodies(),
        });
      }
    }
    if (!result.ok) {
      continue;
    }
    const isOtherList = action === "restart" && "status" in result && result.status === "start_over";
    if (!isOtherList && !("isEarlier" in result && result.isEarlier)) {
      expect(bodies()).toContain(own.entry);
    }
    own.entry = newest();
    // A look at the list verifies no backup, and only a start-over counts from the beginning.
    if (action !== "list") {
      const generation = server.state.blob?.generation ?? 0;
      own.generation = isOtherList ? generation : Math.max(own.generation, generation);
    }
    if (action === "remove") {
      removals.push({ entry: own.entry, deviceID: target });
    }
  }
}

it("no server state, whole or mixed, takes a device behind what it knows", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(step, { minLength: 8, maxLength: 14 }), walk),
    { numRuns: WALKS, endOnFailure: true },
  );
});
