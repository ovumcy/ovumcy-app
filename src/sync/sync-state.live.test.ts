import { bytesToHex, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";

import { renameDevice } from "../security/protocol-v2-registry-builder";
import { sealEpochDeliveries } from "../security/protocol-v2-key-delivery";
import type { ProtocolV2Keys } from "../security/protocol-v2-keys";
import { acceptedPassword } from "../test/accepted-password";
import { built, keysNamed, phrase, PHRASE_FINGERPRINT } from "../test/registry-fixture";
import { createPhone, LOST } from "../test/sync-state-server";
import { savePendingEntry } from "./device-registry-state";
import { createSyncAPIClient, type SyncAPIClient } from "./sync-api-client";
import { readOwnDeviceCode } from "./sync-state-code";
import {
  joinAccount,
  type JoinContext,
  keepAsDiary,
  openAccount,
  trustAccount,
} from "./sync-state-join";
import {
  openServerBackup,
  readPresentState,
  type ReadyState,
  type SyncStateContext,
} from "./sync-state-read";
import { readRestart, sendRestart, shownOf } from "./sync-state-restart";
import { createFirstState, saveNextBackup } from "./sync-state-write";

/**
 * Protocol v2 against a running ovumcy-sync-community that knows it, named by
 * OVUMCY_SYNC_LIVE_BASE_URL. Not part of `test:live:sync`: that suite also runs
 * against the oldest supported server, which has no protocol v2. It registers
 * accounts with a known password, so it runs against this machine only.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));
jest.mock("../security/platform-scrypt", () => jest.requireActual("../test/node-scrypt"));

const liveBaseURL = process.env.OVUMCY_SYNC_LIVE_BASE_URL ?? "";
const isLocal = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(liveBaseURL);
const describeIfLive = isLocal ? describe : describe.skip;
const MAX_BLOB_BYTES = 16 << 20;
const PASSWORD = `Aa1!${bytesToHex(randomBytes(12))}`;

jest.setTimeout(60_000);

async function register(client: SyncAPIClient): Promise<string> {
  const result = await client.register({
    login: `v2-${bytesToHex(randomBytes(8))}@example.test`,
    password: acceptedPassword(PASSWORD),
  });
  if (!result.ok) {
    throw new Error(result.errorCode);
  }
  return result.auth.sessionToken;
}

describeIfLive("protocol v2 on a real server", () => {
  const client = createSyncAPIClient(liveBaseURL);

  async function setUp(changes: Partial<SyncStateContext["api"]> = {}) {
    const session = await register(client);
    const api = { ...client, ...changes };
    const phone = createPhone({ api }, "phone", { callSync: (call) => call(session) });
    const create = (text = "first") =>
      createFirstState(phone.context, {
        label: "Phone",
        recovery: phrase,
        phraseFingerprint: PHRASE_FINGERPRINT,
        snapshot: utf8ToBytes(text),
        maxBlobBytes: MAX_BLOB_BYTES,
      });
    const save = (text: string) =>
      saveNextBackup(phone.context, {
        readSnapshot: async () => utf8ToBytes(text),
        maxBlobBytes: MAX_BLOB_BYTES,
      });
    return { session, phone, create, save };
  }

  it("takes the first state, a change of the list and the next backups", async () => {
    const { session, phone, create, save } = await setUp();
    expect(await create()).toMatchObject({ status: "created" });
    expect(await create()).toMatchObject({ status: "exists" });

    const { registry, trust, device, backup } = (await readPresentState(
      phone.context,
    )) as ReadyState;
    const renamed = built(
      renameDevice({
        registry,
        signer: device,
        deviceID: device.deviceID,
        label: "Renamed",
        epochKey: trust.epochKey!,
      }),
    );
    const { stores, wipeEpoch } = phone.context;
    await savePendingEntry(stores, { device, wipeEpoch }, renamed, {
      expectedEntry: registry.newest.hash,
      expectedGeneration: 1,
      expectedChecksum: undefined,
    });
    expect(
      await client.writeState(session, {
        operation: "append",
        entries: [renamed.entry],
        deliveries: sealEpochDeliveries({
          registry: renamed.registry,
          sender: device,
          epochKey: renamed.epochKey,
        }),
        recoveryPackage: null,
        blob: null,
        expectedEntry: registry.newest.hash,
        replaced: (backup as { stored: { generation: number; checksumSHA256: string } }).stored,
      }),
    ).toMatchObject({ ok: true, generation: 1 });

    expect(await save("second")).toMatchObject({ status: "saved" });
    expect(await save("third")).toMatchObject({ status: "saved" });
    const state = (await readPresentState(phone.context)) as ReadyState;
    expect(state).toMatchObject({
      status: "ready",
      registry: { newest: { body: { seq: 1 } } },
      trust: { pending: null, backup: { counter: 3 } },
      backup: { status: "newest", isDiary: true },
    });
    expect(openServerBackup(state)).toEqual(utf8ToBytes("third"));
  });

  it("finds its writes after lost answers", async () => {
    let lose = true;
    const loseFirst = async <R>(send: Promise<R>) => {
      const answer = await send;
      const isLost = lose;
      lose = false;
      return isLost ? (LOST as { ok: false; errorCode: "network_failed" }) : answer;
    };
    const writeState = jest.fn((...input: Parameters<SyncAPIClient["writeState"]>) =>
      loseFirst(client.writeState(...input)),
    );
    const putBackup = jest.fn((...input: Parameters<SyncAPIClient["putBackup"]>) =>
      loseFirst(client.putBackup(...input)),
    );
    const { create, save } = await setUp({ writeState, putBackup });

    expect(await create()).toMatchObject({ status: "created" });
    lose = true;
    expect(await save("second")).toMatchObject({ status: "saved" });
    expect(writeState).toHaveBeenCalledTimes(1);
    expect(putBackup).toHaveBeenCalledTimes(1);
  });

  it("answers a repeated first state as a conflict that the own list explains", async () => {
    const answers: unknown[] = [];
    const twice = async (...input: Parameters<SyncAPIClient["writeState"]>) => {
      answers.push(await client.writeState(...input));
      const repeated = await client.writeState(...input);
      answers.push(repeated);
      return repeated;
    };
    const { create } = await setUp({ writeState: twice });
    expect(await create()).toMatchObject({ status: "created" });
    expect(answers).toMatchObject([
      { ok: true },
      { ok: false, errorCode: "registry_conflict" },
    ]);
  });

  it("shows a phone without a place in the list that it is no member", async () => {
    const { session, create } = await setUp();
    await create();
    const other = createPhone({ api: client }, "other", { callSync: (call) => call(session) });
    expect(await readPresentState(other.context)).toEqual({ status: "not_member" });
  });

  it("lets a phone in with the phrase, alone and in the place of the others", async () => {
    const { session, phone, create, save } = await setUp();
    await create();
    await save("second");
    const join = async (name: string, kept: SyncStateContext) => {
      // Taken before the list is opened here, as from a phone in the other hand.
      const shown = await readOwnDeviceCode(kept);
      const { code } = shown as Extract<typeof shown, { status: "shown" }>;
      const { context } = createPhone({ api: client }, name, { callSync: (call) => call(session) });
      const joining = context as JoinContext;
      const opening = await openAccount(joining, phrase);
      expect(opening).toMatchObject({ status: "opened", account: { isDiary: false } });
      const { account } = opening as Extract<typeof opening, { status: "opened" }>;
      expect(account.backup?.snapshot).toEqual(utf8ToBytes("second"));
      const trusted = await trustAccount(joining, account);
      await keepAsDiary(joining, trusted as Extract<typeof trusted, { trust: unknown }>, account);
      const joined = await joinAccount(joining, {
        account,
        label: name,
        keepCodes: [code],
        readSnapshot: async () => utf8ToBytes("own"),
        maxBlobBytes: MAX_BLOB_BYTES,
      });
      expect(joined).toMatchObject({
        status: "joined",
        state: { isListed: true, backup: { status: "newest", isDiary: true } },
      });
      return joining;
    };

    const tablet = await join("tablet", phone.context);
    expect(await client.getEpochDelivery(session, { deviceID: phone.context.deviceID })).toEqual({
      ok: true,
      delivery: expect.anything(),
    });
    await join("laptop", tablet);
    // The one that stays takes the key of the new epoch from its own delivery, and seals
    // it for the phrase once.
    const replace = jest.spyOn(client, "replaceRecoveryPackage");
    const laptops = await client.getRecoveryPackage(session);
    for (let round = 0; round < 2; round += 1) {
      expect(await readPresentState(tablet)).toMatchObject({
        status: "ready",
        isListed: true,
        epochKey: { epoch: 2 },
        keyRefusal: null,
        hasReturnedPackage: false,
        trust: { packageTrace: { step: "settled", replaced: expect.any(String) } },
        backup: { status: "newest" },
      });
    }
    expect(replace).toHaveBeenCalledTimes(1);
    const [[, request]] = replace.mock.calls as [Parameters<typeof client.replaceRecoveryPackage>];
    const tablets = { ok: true, recoveryPackage: request.recoveryPackage };
    expect(tablets).not.toEqual(laptops);
    expect(await client.getRecoveryPackage(session)).toEqual(tablets);
    const desktop = createPhone({ api: client }, "desktop", { callSync: (call) => call(session) });
    expect(await openAccount(desktop.context as JoinContext, phrase)).toMatchObject({
      status: "opened",
    });
    // The same request again, and one that another device signed.
    expect(await client.replaceRecoveryPackage(session, request)).toEqual({
      ok: false,
      errorCode: "recovery_package_conflict",
    });
    expect(
      await client.replaceRecoveryPackage(session, { ...request, sig: "00".repeat(64) }),
    ).toEqual({ ok: false, errorCode: "invalid_recovery_package" });
    expect(await client.getRecoveryPackage(session)).toEqual(tablets);
    replace.mockRestore();
    expect(await readPresentState(phone.context)).toMatchObject({
      status: "ready",
      isListed: false,
    });
    const { deviceID } = phone.context;
    expect(await client.getEpochDelivery(session, { deviceID })).toEqual({
      ok: false,
      errorCode: "delivery_not_found",
    });
  });

  describe("a start-over", () => {
    const newPhrase = keysNamed("phrase of the start-over");

    /** The phone lost its list with its database, and the server holds another one. */
    async function setUpForeign(changes: Partial<SyncStateContext["api"]> = {}) {
      const { session, phone, create } = await setUp(changes);
      await create();
      const second = createPhone({ api: { ...client, ...changes } }, "second", {
        callSync: (call) => call(session),
      });
      const send = async () => {
        const read = await readRestart(second.context, { isManaged: false });
        const { restart } = read as Extract<typeof read, { status: "restart" }>;
        expect(restart).toMatchObject({ way: "start_over", held: null });
        return sendRestart(second.context, restart, {
          agreed: shownOf(restart),
          label: "Second",
          recovery: newPhrase,
          authorization: { currentPassword: PASSWORD },
          readSnapshot: async () => utf8ToBytes("of the second phone"),
          maxBlobBytes: MAX_BLOB_BYTES,
        });
      };
      /** What a phone that knows only this phrase gets. */
      const openWith = async (name: string, recovery: ProtocolV2Keys) => {
        const finder = createPhone({ api: client }, name, { callSync: (call) => call(session) });
        const opened = await openAccount(finder.context as JoinContext, recovery);
        return opened.status === "opened" ? opened.account.backup?.snapshot : opened.status;
      };
      return { session, phone, second, send, openWith };
    }

    it("replaces everything in one write", async () => {
      const { phone, send, openWith } = await setUpForeign();
      expect(await send()).toMatchObject({
        status: "sent",
        state: { isListed: true, registry: { newest: { body: { seq: 0 } } } },
      });
      expect(await openWith("finder", newPhrase)).toEqual(utf8ToBytes("of the second phone"));
      expect((await readPresentState(phone.context)).status).not.toBe("ready");
    });

    it("leaves the old backup to the old phrase when it is refused or never arrives", async () => {
      const writeState = jest.fn(client.writeState);
      const { send, openWith } = await setUpForeign({ writeState });
      writeState.mockImplementationOnce(async () => LOST as never);
      expect(await send()).toMatchObject({ status: "unconfirmed" });
      writeState.mockImplementationOnce((token, input) =>
        client.writeState(token, { ...input, authorization: { currentPassword: "not this one" } }),
      );
      expect(await send()).toMatchObject({
        status: "failed",
        errorCode: "invalid_current_password",
      });
      writeState.mockImplementationOnce((token, input) =>
        client.writeState(token, { ...input, expectedEntry: "ab".repeat(32) }),
      );
      expect(await send()).toMatchObject({ status: "unconfirmed" });
      expect(await openWith("finder", phrase)).toEqual(utf8ToBytes("first"));

      expect(await send()).toMatchObject({ status: "sent" });
      expect(await openWith("later finder", newPhrase)).toEqual(
        utf8ToBytes("of the second phone"),
      );
    });

    it("is found when only its answer was lost", async () => {
      const writeState = jest.fn(client.writeState);
      const { send } = await setUpForeign({ writeState });
      writeState.mockImplementationOnce(async (...input) => {
        await client.writeState(...input);
        return LOST as never;
      });
      expect(await send()).toMatchObject({ status: "sent" });
    });

    it("gives the whole list to a server that holds a backup of protocol 1", async () => {
      const before = await setUp();
      await before.create();
      const session = await register(client);
      await client.putBlob(session, {
        schemaVersion: 5,
        generation: 1,
        checksumSHA256: "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
        ciphertextBase64: "AQID",
        expectedGeneration: 0,
      });
      const context: typeof before.phone.context = {
        ...before.phone.context,
        callSync: (call) => call(session),
      };
      const read = await readRestart(context, { isManaged: false });
      const { restart } = read as Extract<typeof read, { status: "restart" }>;
      expect(restart).toMatchObject({ way: "whole_list", server: { isEarlierVersion: true } });
      const input = {
        label: "",
        recovery: null,
        authorization: { currentPassword: PASSWORD },
        readSnapshot: async () => utf8ToBytes("own"),
        maxBlobBytes: MAX_BLOB_BYTES,
      };
      expect(await sendRestart(context, restart, { ...input, agreed: null })).toEqual({
        status: "ask_first",
      });
      expect(
        await sendRestart(context, restart, { ...input, agreed: shownOf(restart) }),
      ).toMatchObject({ status: "sent" });
    });
  });

  it("keeps a protocol 1 backup from being replaced", async () => {
    // Hidden from the first read, so that the server itself has to refuse the write.
    const getBlob = jest.fn(client.getBlob);
    getBlob.mockResolvedValueOnce({ ok: false, errorCode: "blob_not_found" });
    const answers: unknown[] = [];
    const writeState = async (...input: Parameters<SyncAPIClient["writeState"]>) => {
      const answer = await client.writeState(...input);
      answers.push(answer);
      return answer;
    };
    const { session, create } = await setUp({ getBlob, writeState });
    const stored = await client.putBlob(session, {
      schemaVersion: 5,
      generation: 1,
      checksumSHA256: "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
      ciphertextBase64: "AQID",
      expectedGeneration: 0,
    });
    expect(stored).toMatchObject({ ok: true });
    expect(await create()).toMatchObject({
      status: "occupied",
      state: { isEarlierVersion: true },
    });
    expect(answers).toEqual([{ ok: false, errorCode: "start_over_required" }]);
  });
});
