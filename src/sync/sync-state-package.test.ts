import { openRecoveryPackage } from "../security/protocol-v2-key-delivery";
import { renameDevice } from "../security/protocol-v2-registry-builder";
import type { SignedObject } from "../security/protocol-v2-signed-object";
import {
  keysOf,
  phraseOf,
  read,
  save,
  setUpTwoDevices,
  startEpoch,
} from "../test/epoch-change-fixture";
import { built } from "../test/registry-fixture";
import {
  createPhone,
  joinWithPhrase,
  LOST,
  lostAnswer,
  lostRequest,
  packageHash,
  type Phone,
  registryOf,
  sealWrongKey,
  type SyncStateServer,
  writeEntry,
} from "../test/sync-state-server";
import * as registryState from "./device-registry-state";
import type { SyncPackageReplacement, SyncStateErrorCode } from "./sync-api-client";
import { openAccount } from "./sync-state-join";
import { canSealPackage, sendOwnPackage } from "./sync-state-package";
import { openServerBackup, readPresentState } from "./sync-state-read";

const NEW_PHRASE = phraseOf("second");

const stored = (server: SyncStateServer) => server.state.recoveryPackage!;
const put = (server: SyncStateServer, recoveryPackage: SignedObject) => {
  server.state = { ...server.state, recoveryPackage };
};
const sent = (server: SyncStateServer) =>
  server.sent("replaceRecoveryPackage") as SyncPackageReplacement[];
const opensWithPhrase = (server: SyncStateServer) =>
  openRecoveryPackage(stored(server), registryOf(server.state.entries)!, NEW_PHRASE).ok;
const traceOf = async (phone: Phone) => (await read(phone)).trust.packageTrace;
const ask = async (phone: Phone) => {
  const state = await read(phone);
  return canSealPackage(state) ? sendOwnPackage(phone.context, state) : null;
};
const answers = (errorCode: SyncStateErrorCode) => async () => ({
  ok: false as const,
  errorCode,
});

afterEach(() => jest.restoreAllMocks());

/** The tablet has started a new epoch, with a recovery package that holds a wrong key. */
async function setUp() {
  const devices = await setUpTwoDevices();
  const { server, signer, epochKey } = devices;
  const entry = await startEpoch(server, signer, epochKey, "second");
  const wrong = sealWrongKey(stored(server), NEW_PHRASE, signer);
  put(server, wrong);
  return { ...devices, entry, wrong };
}

describe("the recovery package of another device's change", () => {
  it("is replaced once, so that the phrase opens the account again", async () => {
    const { server, phone, tablet, entry, wrong } = await setUp();
    expect(
      await openAccount(createPhone(server, "laptop").context, NEW_PHRASE),
    ).toMatchObject({
      status: "key_refused",
      reason: "wrong_key",
      senderID: tablet.context.deviceID,
    });

    const state = await read(phone);
    expect(state).toMatchObject({
      epochKey: entry.epochKey,
      hasReturnedPackage: false,
      trust: { packageTrace: { step: "settled", replaced: packageHash(wrong) } },
    });
    expect(sent(server)).toMatchObject([
      {
        replaces: packageHash(wrong),
        expectedEntry: entry.registry.newest.hash,
        expectedGeneration: 2,
      },
    ]);
    expect(sent(server)[0]!.recoveryPackage).toEqual(stored(server));
    expect(opensWithPhrase(server)).toBe(true);
    await joinWithPhrase(createPhone(server, "laptop"), server, NEW_PHRASE);

    await read(phone);
    expect(await save(phone, "own")).toMatchObject({ status: "ask_first" });
    expect(sent(server)).toHaveLength(1);
  });

  it("is replaced for an account without a backup too", async () => {
    const { server, phone } = await setUp();
    server.state = { ...server.state, blob: null };
    await read(phone);
    expect(sent(server)).toMatchObject([{ expectedGeneration: 0 }]);
    expect(opensWithPhrase(server)).toBe(true);
  });

  it("is replaced once more in the next epoch, and not after an entry in the same one", async () => {
    const { server, phone, signer, entry } = await setUp();
    await read(phone);
    const { recoveryPackage } = server.state;
    const renamed = built(
      renameDevice({
        registry: entry.registry,
        signer,
        deviceID: signer.deviceID,
        label: "Renamed",
        epochKey: entry.epochKey,
      }),
    );
    await writeEntry(server, renamed, signer);
    put(server, recoveryPackage!);
    expect(await traceOf(phone)).toMatchObject({ step: "settled" });
    expect(sent(server)).toHaveLength(1);

    await startEpoch(server, signer, entry.epochKey, "third");
    await read(phone);
    expect(sent(server)).toHaveLength(2);
  });

  it("is left alone by the device that made the change, and by one that joined with the phrase", async () => {
    const { server, phone, tablet } = await setUpTwoDevices();
    await read(tablet);
    expect(await save(phone, "next")).toMatchObject({
      status: "saved",
      state: { trust: { packageTrace: null } },
    });
    expect(await save(tablet, "own")).toMatchObject({
      status: "ask_first",
      state: { trust: { packageTrace: null } },
    });
    expect(server.sent("getRecoveryPackage")).toEqual([]);
    expect(sent(server)).toEqual([]);
  });

  it("is left alone without a key that fits the list", async () => {
    const { server, phone, signer, entry } = await setUp();
    const { keys } = await keysOf(phone);
    server.state = {
      ...server.state,
      deliveries: server.state.deliveries.map((one) => sealWrongKey(one, keys, signer)),
    };
    const state = await read(phone);
    expect(state).toMatchObject({ epochKey: null, trust: { packageTrace: null } });
    expect(canSealPackage(state)).toBe(false);
    // Nor by a device that holds it and is in no list: the server takes none from it.
    const { epochKey } = entry;
    expect(canSealPackage({ ...state, epochKey })).toBe(true);
    expect(canSealPackage({ ...state, epochKey, isListed: false })).toBe(false);
    expect(sent(server)).toEqual([]);
  });

  it("is never sealed with a key that the list does not commit to", async () => {
    const { server, phone, wrong } = await setUp();
    server.intercept("replaceRecoveryPackage", lostRequest);
    const state = await read(phone);
    const epochKey = { ...state.epochKey!, key: new Uint8Array(32).fill(7) };
    const { length } = sent(server);
    await expect(sendOwnPackage(phone.context, { ...state, epochKey })).rejects.toThrow();
    expect(sent(server)).toHaveLength(length);
    expect(stored(server)).toBe(wrong);
  });
});

describe("a replacement that is interrupted", () => {
  it("is known by the package that is there after a lost answer", async () => {
    const { server, phone, wrong } = await setUp();
    server.intercept("replaceRecoveryPackage", lostAnswer);
    expect(await read(phone)).toMatchObject({
      hasReturnedPackage: false,
      trust: { packageTrace: { step: "settled", replaced: packageHash(wrong) } },
    });
    await read(phone);
    expect(sent(server)).toHaveLength(1);
    expect(opensWithPhrase(server)).toBe(true);
  });

  it("is known by the next read when that one fails too", async () => {
    const { server, phone, wrong } = await setUp();
    server.intercept("getRecoveryPackage", (send) => send());
    server.intercept("getRecoveryPackage", lostRequest);
    server.intercept("replaceRecoveryPackage", lostAnswer);
    expect(openServerBackup(await read(phone))).not.toBeNull();
    expect(await traceOf(phone)).toEqual({ step: "settled", replaced: packageHash(wrong) });
    expect(sent(server)).toHaveLength(1);
  });

  it("goes out again only while the old package is still there", async () => {
    const { server, phone, wrong } = await setUp();
    server.intercept("replaceRecoveryPackage", lostRequest);
    expect((await read(phone)).trust.packageTrace).toEqual({
      step: "sent",
      replaced: packageHash(wrong),
    });
    expect(stored(server)).toBe(wrong);
    await read(phone);
    expect(sent(server)).toHaveLength(2);
    expect(sent(server)[1]!.replaces).toBe(packageHash(wrong));
    expect(opensWithPhrase(server)).toBe(true);
  });

  it("has one effect when a request that was thought lost arrives late", async () => {
    const { server, phone, wrong } = await setUp();
    let arrive: () => Promise<unknown> = async () => {};
    server.intercept("replaceRecoveryPackage", async (send) => {
      arrive = send;
      return LOST;
    });
    await read(phone);
    server.intercept("replaceRecoveryPackage", async (send) => {
      await arrive();
      return send();
    });
    await read(phone);
    const own = stored(server);
    expect(own).toEqual(sent(server)[0]!.recoveryPackage);
    expect(await traceOf(phone)).toEqual({ step: "settled", replaced: packageHash(wrong) });
    expect(stored(server)).toBe(own);
    expect(sent(server)).toHaveLength(2);
  });

  it("does not answer a device that replaced the package in the meantime", async () => {
    const { server, phone, signer, wrong } = await setUp();
    const others = sealWrongKey(wrong, NEW_PHRASE, signer);
    server.intercept("replaceRecoveryPackage", async (send) => {
      await send();
      put(server, others);
      return LOST;
    });
    expect((await read(phone)).trust.packageTrace).toEqual({
      step: "settled",
      replaced: packageHash(wrong),
    });
    await read(phone);
    expect(sent(server)).toHaveLength(1);
    expect(stored(server)).toBe(others);
  });

  it("sends nothing before it is stored that it was sent", async () => {
    const { server, phone, wrong } = await setUp();
    const save = jest
      .spyOn(registryState, "savePackageTrace")
      .mockResolvedValueOnce({ status: "write_failed" } as never);
    const state = await read(phone);
    expect(openServerBackup(state)).not.toBeNull();
    expect(state.trust.packageTrace).toEqual({ step: "due", replaced: null });
    expect(save.mock.calls[0]![3]).toEqual({ step: "sent", replaced: packageHash(wrong) });
    expect(sent(server)).toEqual([]);
    await read(phone);
    expect(sent(server)).toHaveLength(1);
  });

  it("ends with the run that was left", async () => {
    const { server, phone } = await setUp();
    let isCurrent = true;
    const context = { ...phone.context, isCurrent: () => isCurrent };
    server.intercept("getRecoveryPackage", async (send) => {
      isCurrent = false;
      return send();
    });
    expect(await readPresentState(context)).toEqual({ status: "stopped" });
    expect(sent(server)).toEqual([]);
  });
});

describe("a replacement that the server refuses", () => {
  it.each([
    ["invalid_json", true],
    ["recovery_package_conflict", true],
    ["registry_conflict", true],
    ["stale_generation", true],
    ["named_entry_missing", true],
    ["managed_account_step_up", true],
    ["rate_limited", true],
    ["unauthorized", true],
    ["invalid_recovery_package", false],
    ["invalid_state_write", false],
  ] as const)("%s keeps no backup from opening or going out", async (errorCode, isTriedAgain) => {
    const { server, phone, wrong } = await setUp();
    server.intercept("replaceRecoveryPackage", answers(errorCode));
    const state = await read(phone);
    expect(state).toMatchObject({
      hasReturnedPackage: false,
      trust: {
        packageTrace: { step: isTriedAgain ? "due" : "settled", replaced: null },
      },
    });
    expect(openServerBackup(state)).not.toBeNull();
    expect(stored(server)).toBe(wrong);
    // An answer about the request itself: nothing has to be read again.
    expect(server.sent("getRecoveryPackage")).toHaveLength(1);

    await read(phone);
    expect(sent(server)).toHaveLength(isTriedAgain ? 2 : 1);
  });

  it.each<[string, SyncStateErrorCode]>([
    ["an error of the server", "generic"],
    ["a server that is busy", "server_busy"],
    ["an answer that cannot be read", "invalid_response"],
  ])("reads the package again after %s", async (_name, errorCode) => {
    const { server, phone } = await setUp();
    server.intercept("replaceRecoveryPackage", async (send) => {
      await send();
      return { ok: false, errorCode };
    });
    expect((await read(phone)).trust.packageTrace).toMatchObject({ step: "settled" });
    expect(server.sent("getRecoveryPackage")).toHaveLength(2);
    await read(phone);
    expect(sent(server)).toHaveLength(1);
  });

  it.each([
    ["is not there", "recovery_package_not_found", answers("recovery_package_not_found")],
    [
      "cannot be read",
      "invalid_response",
      async () => ({ ok: true, recoveryPackage: { body: "?", sig: "" } }),
    ],
  ])("sends nothing for a package that %s, and lets the backup open", async (_, errorCode, answer) => {
    const { server, phone } = await setUp();
    server.intercept("getRecoveryPackage", answer);
    expect(openServerBackup(await read(phone))).not.toBeNull();
    // The person who asks for one is told.
    server.intercept("getRecoveryPackage", answer);
    server.intercept("getRecoveryPackage", answer);
    await expect(ask(phone)).rejects.toMatchObject({ stop: { status: "failed", errorCode } });
    expect(sent(server)).toEqual([]);
  });

  it("does not forget an earlier request because a later one was refused", async () => {
    const { server, phone, wrong } = await setUp();
    server.intercept("replaceRecoveryPackage", lostRequest);
    await read(phone);
    server.intercept("replaceRecoveryPackage", answers("rate_limited"));
    expect((await read(phone)).trust.packageTrace).toEqual({
      step: "sent",
      replaced: packageHash(wrong),
    });
  });
});

describe("two devices that replace at once", () => {
  it("end with a package that the phrase opens, and stop", async () => {
    const { server, phone, tablet, signer, epochKey } = await setUpTwoDevices();
    const laptop = createPhone(server, "laptop");
    await joinWithPhrase(laptop, server);
    await read(phone);
    await read(tablet);
    await startEpoch(server, signer, epochKey, "second");
    put(server, sealWrongKey(stored(server), NEW_PHRASE, signer));

    // Both have read the wrong package before either request arrives.
    const both = { waiting: 0, go: () => {} };
    const ready = new Promise<void>((resolve) => {
      both.go = resolve;
    });
    for (let index = 0; index < 2; index += 1) {
      server.intercept("replaceRecoveryPackage", async (send) => {
        both.waiting += 1;
        if (both.waiting === 2) {
          both.go();
        }
        await ready;
        return send();
      });
    }
    await Promise.all([read(phone), read(laptop)]);
    expect(sent(server)).toHaveLength(2);
    expect(sent(server)[0]!.replaces).toBe(sent(server)[1]!.replaces);
    expect(opensWithPhrase(server)).toBe(true);

    // The one that came too late still has its turn, and neither answers the other.
    for (let round = 0; round < 3; round += 1) {
      await read(phone);
      await read(laptop);
    }
    expect(sent(server)).toHaveLength(3);
    expect(opensWithPhrase(server)).toBe(true);
    for (const device of [phone, laptop]) {
      expect(await read(device)).toMatchObject({
        hasReturnedPackage: false,
        trust: { packageTrace: { step: "settled" } },
      });
    }
  });
});

describe("an earlier package that is there again", () => {
  it("is told, and replaced only by a yes, once", async () => {
    const { server, phone, wrong } = await setUp();
    await read(phone);
    put(server, wrong);
    for (let round = 0; round < 2; round += 1) {
      expect(await read(phone)).toMatchObject({ hasReturnedPackage: true });
    }
    // The backup goes on beside it, and carries the news.
    const asked = await save(phone, "own");
    expect(asked).toMatchObject({ status: "ask_first", state: { hasReturnedPackage: true } });
    expect(sent(server)).toHaveLength(1);

    expect(await ask(phone)).toEqual({ ok: true });
    expect(sent(server)).toHaveLength(2);
    expect(opensWithPhrase(server)).toBe(true);
    expect(await read(phone)).toMatchObject({ hasReturnedPackage: false });

    put(server, wrong);
    expect(await read(phone)).toMatchObject({ hasReturnedPackage: true });
    expect(sent(server)).toHaveLength(2);
  });

  it.each([
    ["request", lostRequest],
    ["answer, with the earlier state put back", async (send: () => Promise<unknown>) => {
      await send();
      return "back";
    }],
  ])("is asked about again after a lost %s", async (_name, lose) => {
    const { server, phone, wrong } = await setUp();
    await read(phone);
    put(server, wrong);
    server.intercept("replaceRecoveryPackage", async (send) => {
      await lose(send);
      put(server, wrong);
      return LOST;
    });
    expect(await ask(phone)).toEqual(LOST);
    expect(await read(phone)).toMatchObject({ hasReturnedPackage: true });
    expect(sent(server)).toHaveLength(2);
  });

  it("is not the wanted one when the same device sealed it for an epoch that is over", async () => {
    const { server, phone, signer, entry } = await setUp();
    await read(phone);
    const ofEarlierEpoch = stored(server);
    await startEpoch(server, signer, entry.epochKey, "third");
    await read(phone);
    put(server, ofEarlierEpoch);
    expect(await ask(phone)).toEqual({ ok: true });
    expect(sent(server)).toHaveLength(3);
    expect(sent(server)[2]!.replaces).toBe(packageHash(ofEarlierEpoch));
    expect(stored(server)).toEqual(sent(server)[2]!.recoveryPackage);
  });

  it("is neither there nor gone while the package cannot be read", async () => {
    const { server, phone, wrong } = await setUp();
    await read(phone);
    put(server, wrong);
    server.intercept("getRecoveryPackage", answers("rate_limited"));
    const state = await read(phone);
    expect(state).toMatchObject({ hasReturnedPackage: null });
    expect(openServerBackup(state)).not.toBeNull();
    expect(await read(phone)).toMatchObject({ hasReturnedPackage: true });
  });

  it("is not told of another device's package", async () => {
    const { server, phone, signer, wrong } = await setUp();
    await read(phone);
    put(server, sealWrongKey(wrong, NEW_PHRASE, signer));
    expect(await read(phone)).toMatchObject({ hasReturnedPackage: false });
    expect(sent(server)).toHaveLength(1);
  });
});

describe("one more package because the person asked", () => {
  it("takes the place of another device's", async () => {
    const { server, phone, signer, wrong } = await setUp();
    await read(phone);
    const others = sealWrongKey(wrong, NEW_PHRASE, signer);
    put(server, others);
    expect(await ask(phone)).toEqual({ ok: true });
    expect(opensWithPhrase(server)).toBe(true);
    expect(await traceOf(phone)).toEqual({ step: "settled", replaced: packageHash(others) });
  });

  it("is not needed while this device's is there", async () => {
    const { server, phone } = await setUp();
    await read(phone);
    expect(await ask(phone)).toEqual({ ok: true });
    expect(sent(server)).toHaveLength(1);
  });

  it("is sent by a device that never owed one", async () => {
    const { server, phone, tablet } = await setUpTwoDevices();
    // The tablet sealed the one that is there, when it joined.
    expect(await ask(tablet)).toEqual({ ok: true });
    expect(sent(server)).toEqual([]);

    const tablets = stored(server);
    expect(await ask(phone)).toEqual({ ok: true });
    expect(sent(server)).toHaveLength(1);
    expect(stored(server)).not.toBe(tablets);
    expect(await traceOf(phone)).toEqual({ step: "settled", replaced: packageHash(tablets) });
  });

  it("is not sent again by itself after a lost request", async () => {
    const { server, phone, signer, wrong } = await setUp();
    await read(phone);
    const others = sealWrongKey(wrong, NEW_PHRASE, signer);
    put(server, others);
    server.intercept("replaceRecoveryPackage", lostRequest);
    expect(await ask(phone)).toEqual(LOST);
    // Nor when the app was closed before the package was read again.
    server.intercept("getRecoveryPackage", (send) => send());
    server.intercept("getRecoveryPackage", (send) => send());
    server.intercept("getRecoveryPackage", lostRequest);
    server.intercept("replaceRecoveryPackage", lostRequest);
    await expect(ask(phone)).rejects.toMatchObject({ stop: { status: "failed" } });

    expect(await read(phone)).toMatchObject({
      hasReturnedPackage: false,
      trust: { packageTrace: { step: "settled", replaced: null } },
    });
    expect(sent(server)).toHaveLength(3);
    expect(stored(server)).toBe(others);
  });

  it("is known after a lost answer", async () => {
    const { server, phone, signer, wrong } = await setUp();
    await read(phone);
    const others = sealWrongKey(wrong, NEW_PHRASE, signer);
    put(server, others);
    server.intercept("replaceRecoveryPackage", lostAnswer);
    expect(await ask(phone)).toEqual({ ok: true });
    put(server, others);
    expect(await read(phone)).toMatchObject({ hasReturnedPackage: true });
  });

  it("says why it was refused, and remembers what it replaced before", async () => {
    const { server, phone, signer, wrong } = await setUp();
    await read(phone);
    put(server, sealWrongKey(wrong, NEW_PHRASE, signer));
    for (const errorCode of ["invalid_json", "invalid_recovery_package"] as const) {
      server.intercept("replaceRecoveryPackage", answers(errorCode));
      expect(await ask(phone)).toEqual({ ok: false, errorCode });
    }
    put(server, wrong);
    expect(await read(phone)).toMatchObject({ hasReturnedPackage: true });
  });
});

it("writes nothing to a log, whatever happens", async () => {
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    jest.spyOn(console, level).mockImplementation(() => {}),
  );
  const { server, phone, wrong } = await setUp();
  server.intercept("replaceRecoveryPackage", lostAnswer);
  await read(phone);
  put(server, wrong);
  server.intercept("replaceRecoveryPackage", answers("invalid_recovery_package"));
  await ask(phone);
  await ask(phone);
  for (const log of logs) {
    expect(log).not.toHaveBeenCalled();
  }
});
