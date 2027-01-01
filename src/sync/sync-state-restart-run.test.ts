import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import * as keyDelivery from "../security/protocol-v2-key-delivery";
import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import * as registryRules from "../security/protocol-v2-registry";
import { hasRecoveryKeys } from "../security/protocol-v2-registry-trust";
import { createRecoveryPhrase } from "../security/sync-crypto";
import { keysOf, read } from "../test/epoch-change-fixture";
import { PHRASE_FINGERPRINT } from "../test/registry-fixture";
import {
  NOW,
  openWith,
  own,
  other,
  OTHER_PHRASE,
  type PhraseSetup,
  saveAs,
  setUpPhrase,
} from "../test/state-run-fixture";
import {
  createPhone,
  createSyncStateServer,
  earlierBlob,
  LOST,
  lostAnswer,
  lostRequest,
  registryOf,
  sealedBlob,
  type SyncStateServer,
} from "../test/sync-state-server";
import { loadDeviceRegistry } from "./device-registry-state";
import { updatePhraseNote } from "./phrase-note";
import type { SyncStateWrite } from "./sync-api-client";
import type { SyncBlobRecord, ToldPhrase } from "./sync-contract";
import { keepObstacle, readObstacle } from "./sync-state-obstacle";
import { confirmRecoveryPhrase } from "./sync-state-phrase";
import { keepPhraseNews } from "./sync-state-phrase-news";
import {
  keepStatePhraseNews,
  readKnownPhraseNews,
  runStateDevices,
} from "./sync-state-remove-run";
import * as engine from "./sync-state-restart";
import { readRestart, type Restart, sendRestart, shownOf } from "./sync-state-restart";
import { runStateRestart, type RestartQuestion } from "./sync-state-restart-run";
import { runStateUpload } from "./sync-state-run";
import { createFirstState } from "./sync-state-write";

type Kind = "self_hosted" | "managed";
const EMPTY = { entries: [], deliveries: [], recoveryPackage: null, blob: null };
const WAY_COUNT_LIMIT = 6;

afterEach(() => jest.restoreAllMocks());

async function setUpRestart(kind: Kind = "self_hosted") {
  const setup = await setUpPhrase(kind);
  // The phone has seen the list with both devices.
  await read(setup.phone);
  const askBeforeRestart = jest.fn(async (_: RestartQuestion) => {
    expect(askBeforeRestart.mock.calls.length).toBeLessThan(WAY_COUNT_LIMIT);
    return true;
  });
  const restart = () =>
    runStateRestart({
      ...setup.input,
      now: NOW,
      askBeforeRestart,
      phraseQuestions: {
        showNewPhrase: setup.showNewPhrase,
        askForCredentials: setup.askForCredentials,
      },
    });
  const confirmGivingUpPhraseChange = jest.fn(async () => true);
  const upload = () =>
    runStateUpload({
      ...setup.input,
      now: NOW,
      uploadOverBackupGuard: {
        confirmUploadOverExistingBackup: async () => true,
        confirmGivingUpPhraseChange,
      },
    });
  const question = () => askBeforeRestart.mock.lastCall![0];
  const writes = () => setup.server.sent("writeState") as { operation: string }[];
  /** The state that the phone and the tablet share. */
  const whole = setup.server.state;
  return {
    ...setup,
    askBeforeRestart,
    confirmGivingUpPhraseChange,
    restart,
    upload,
    question,
    writes,
    whole,
  };
}

type RestartSetup = Awaited<ReturnType<typeof setUpRestart>>;

/** The state of another account, or of a list somebody else began. */
async function foreignState(text = "foreign") {
  const server = createSyncStateServer();
  const stranger = createPhone(server, "stranger");
  await createFirstState(stranger.context, {
    label: "Stranger",
    recovery: OTHER_PHRASE,
    phraseFingerprint: PHRASE_FINGERPRINT,
    snapshot: utf8ToBytes(text),
    maxBlobBytes: 1 << 20,
  });
  return server.state;
}

/** The server went back to the time before the tablet had joined. */
function shorten({ server }: Pick<RestartSetup, "server">) {
  server.state = { ...server.state, entries: server.state.entries.slice(0, 1) };
}

/** What the phone knows without a server. */
async function loadStored({ input: { keyStore, storage } }: Pick<RestartSetup, "input">) {
  const own = await loadDeviceRegistry({ keyStore, storage });
  if (!("anchor" in own)) {
    throw new Error(own.status);
  }
  return own.anchor;
}

/** The phone is not in the list any more, so that only a start-over is left. */
async function takeOut(setup: RestartSetup) {
  setup.server.state = await foreignState();
  await setup.phone.context.stores.storage.writeDeviceRegistryEntries([], () => true);
}

const newestBody = (server: SyncStateServer) => registryOf(server.state.entries)!.newest.body;
const count = ({ mock }: jest.Mock) => mock.calls.length;

describe.each<Kind>(["self_hosted", "managed"])("a lost state of a %s account", (kind) => {
  it("gets nothing from a run that was left while it read the server", async () => {
    const setup = await setUpRestart(kind);
    setup.server.state = EMPTY;
    const written = setup.writes().length;
    setup.server.intercept("getRegistry", async (send) => {
      setup.screen.isOpen = false;
      return send();
    });
    expect(await setup.restart()).toMatchObject({ ok: false });
    expect(setup.writes()).toHaveLength(written);
    expect(setup.server.state).toEqual(EMPTY);
  });

  const isManaged = kind === "managed";
  it(`is put back whole ${isManaged ? "after one yes" : "and unasked"} when the server holds nothing`, async () => {
    const setup = await setUpRestart(kind);
    const before = setup.server.state.entries;
    setup.server.state = EMPTY;

    expect(await setup.restart()).toMatchObject({
      ok: true,
      status: "put_back",
      needsPhraseChange: false,
      hasOtherBackup: false,
      newPhrase: null,
    });
    expect(setup.server.state.entries).toEqual(before);
    expect(count(setup.askBeforeRestart)).toBe(isManaged ? 1 : 0);
    expect(setup.showNewPhrase).not.toHaveBeenCalled();
    expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
  });

  it("gets only the missing entries when the server holds a first part", async () => {
    const setup = await setUpRestart(kind);
    const before = setup.server.state.entries;
    shorten(setup);
    const from = setup.writes().length;

    expect(await setup.restart()).toMatchObject({ ok: true, status: "put_back" });
    expect(setup.server.state.entries).toEqual(before);
    expect(setup.writes().slice(from)).toMatchObject([
      { operation: "append", entries: [before[1]] },
    ]);
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
  });

  it("takes the place of another list only after a yes to exactly that", async () => {
    const setup = await setUpRestart(kind);
    const before = setup.server.state.entries;
    setup.server.state = await foreignState();

    expect(await setup.restart()).toMatchObject({ ok: true, status: "whole_list" });
    expect(setup.question()).toMatchObject({
      way: "whole_list",
      isAgain: false,
      list: "other",
      devices: [{ isThisDevice: false }],
      devicesAfter: 2,
      backup: { updatedAt: "2026-01-01T00:00:00Z", isEarlierVersion: false },
      hasRecords: true,
      lacksKnownBackup: false,
      finishesEarlier: false,
    });
    expect(setup.server.state.entries).toEqual(before);
    expect(setup.showNewPhrase).not.toHaveBeenCalled();
    expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
  });

  it("starts over with a new phrase where this phone holds no list", async () => {
    const setup = await setUpRestart(kind);
    await takeOut(setup);

    expect(await setup.restart()).toMatchObject({
      ok: true,
      status: "start_over",
      newPhrase: "in_force",
      needsPhraseChange: false,
      hasOtherBackup: false,
    });
    expect(setup.question()).toMatchObject({ way: "start_over", list: "other", devicesAfter: 1 });
    expect(setup.server.state.entries).toHaveLength(1);
    expect(hasRecoveryKeys(newestBody(setup.server), deriveRecoveryKeys(setup.shown[0]!))).toBe(
      true,
    );
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
    expect(await openWith(setup, own.recoveryPhrase)).not.toContain("2026-03-01");
    expect(await setup.upload()).toMatchObject({ ok: true });
  });

  it("leaves the state alone after a no, a phrase not kept and no password", async () => {
    const setup = await setUpRestart(kind);
    await takeOut(setup);
    const { state } = setup.server;
    const declined = { ok: false, errorCode: "restart_declined" };

    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject(declined);
    expect(setup.shown).toHaveLength(0);
    setup.showNewPhrase.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ...declined, newPhrase: "not_in_force" });
    setup.askForCredentials.mockResolvedValueOnce(null);
    expect(await setup.restart()).toMatchObject(declined);
    expect(setup.server.state).toBe(state);
    expect(setup.writes()).toHaveLength(2);
  });

  it("asks again for a wrong password, with the same phrase", async () => {
    const setup = await setUpRestart(kind);
    await takeOut(setup);
    setup.askForCredentials.mockResolvedValueOnce({ currentPassword: createRecoveryPhrase() });

    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(setup.askForCredentials.mock.calls.map(([{ problem }]) => problem)).toEqual([
      null,
      expect.any(String),
    ]);
    expect(setup.shown).toHaveLength(1);
    expect(count(setup.askBeforeRestart)).toBe(1);
  });

  it.each([
    ["request", lostRequest],
    ["answer", lostAnswer],
  ])("sends a start-over with a lost %s again as the same one", async (_name, lose) => {
    const setup = await setUpRestart(kind);
    await takeOut(setup);
    setup.server.intercept("writeState", lose);

    expect(await setup.restart()).toMatchObject({ ok: true, newPhrase: "in_force" });
    expect(setup.shown).toHaveLength(1);
    expect(setup.server.state.entries).toHaveLength(1);
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });
});

describe("what is there now", () => {
  it("keeps a phone that can go on away from a start-over", async () => {
    const setup = await setUpRestart();
    const { state } = setup.server;
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_not_needed" });
    expect(setup.server.state).toBe(state);
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
  });

  it.each<[string, (setup: RestartSetup) => Promise<void> | void]>([
    [
      "another list",
      async ({ server }) => {
        server.state = { ...(await foreignState("third")), blob: server.state.blob };
      },
    ],
    [
      "a newer backup",
      ({ server }) => {
        const blob = server.state.blob!;
        server.state = { ...server.state, blob: { ...blob, generation: blob.generation + 1 } };
      },
    ],
    [
      "another backup with the same number",
      ({ server }) => {
        const blob = { ...server.state.blob!, checksumSHA256: "ab".repeat(32) };
        server.state = { ...server.state, blob };
      },
    ],
    [
      "a backup of an earlier version",
      ({ server }) => {
        server.state = { ...EMPTY, blob: earlierBlob };
      },
    ],
    [
      "a case for another way",
      async ({ phone }) => {
        await phone.context.stores.storage.writeDeviceRegistryEntries([], () => true);
      },
    ],
  ])("voids the answer when it becomes %s", async (_name, change) => {
    const setup = await setUpRestart();
    setup.server.state = await foreignState();
    setup.askBeforeRestart.mockImplementationOnce(async () => {
      await change(setup);
      return true;
    });
    setup.askBeforeRestart.mockResolvedValueOnce(false);

    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.askBeforeRestart.mock.calls.map(([{ isAgain }]) => isAgain)).toEqual([
      false,
      true,
    ]);
    expect(setup.writes()).toHaveLength(2);
  });

  it("puts the list back when nothing is there any more after the answer", async () => {
    const setup = await setUpRestart();
    const { entries } = setup.server.state;
    setup.server.state = await foreignState();
    setup.askBeforeRestart.mockImplementationOnce(async () => {
      setup.server.state = EMPTY;
      return true;
    });
    expect(await setup.restart()).toMatchObject({ ok: true, status: "put_back" });
    expect(setup.server.state.entries).toEqual(entries);
    expect(count(setup.askBeforeRestart)).toBe(1);
  });

  it("starts over from a whole list that has no place left, once all of it is confirmed", async () => {
    const setup = await setUpRestart();
    const { entries } = setup.server.state;
    const sent = setup.writes().length;
    jest.replaceProperty(
      registryRules,
      "MAX_REGISTRY_ENTRIES",
      entries.length as never,
    );
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false });
    expect(setup.writes()).toHaveLength(sent);
    expect(setup.server.state.entries).toBe(entries);

    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(setup.question()).toMatchObject({ way: "start_over", list: "own" });
    expect(setup.showNewPhrase).toHaveBeenCalledTimes(1);
    expect(setup.askForCredentials).toHaveBeenCalled();
    expect(setup.writes().slice(sent)).toMatchObject([{ operation: "start_over" }]);
    expect(setup.server.state.entries).toHaveLength(1);
  });

  it("starts over when the scope takes no further backup", async () => {
    const setup = await setUpRestart();
    const { stores, deviceID, wipeEpoch } = setup.phone.context;
    await stores.keyStore.updateRegistryTrust(
      deviceID,
      (trust) => ({
        ...trust,
        backup: { ...trust.backup!, counter: Number.MAX_SAFE_INTEGER },
        diaryHead: trust.backup!.head,
      }),
      wipeEpoch,
    );
    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(setup.question()).toMatchObject({
      list: "own",
      lacksKnownBackup: false,
      otherDeviceMayHelp: false,
    });
  });

  it("asks again when it changes while the password is typed", async () => {
    const setup = await setUpRestart();
    await takeOut(setup);
    setup.askForCredentials.mockImplementationOnce(async () => {
      setup.server.state = await foreignState("third");
      return { ...setup.credentials };
    });

    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(setup.askBeforeRestart.mock.calls.map(([{ isAgain }]) => isAgain)).toEqual([
      false,
      true,
    ]);
    expect(setup.shown).toHaveLength(1);
  });

  it("asks before it puts back a diary that lacks a known backup", async () => {
    const setup = await setUpRestart();
    await saveAs(setup.tablet, "newer, from the tablet");
    await read(setup.phone);
    setup.server.state = EMPTY;
    setup.askBeforeRestart.mockResolvedValueOnce(false);

    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({ way: "put_back", list: "none", lacksKnownBackup: true });
    expect(setup.server.state).toBe(EMPTY);
  });

  it("asks before it puts a list back over an empty cloud, and a no sends nothing", async () => {
    const setup = await setUpRestart("managed");
    setup.server.state = EMPTY;
    const sent = setup.writes().length;
    setup.askBeforeRestart.mockResolvedValueOnce(false);

    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({
      way: "put_back",
      isAgain: false,
      list: "none",
      devicesAfter: 2,
      backup: null,
      lacksKnownBackup: false,
      mayBeOutdated: true,
    });
    expect(setup.writes()).toHaveLength(sent);
    expect(setup.server.state).toBe(EMPTY);
  });

  it("does not take a yes to another question for one over an empty cloud", async () => {
    const setup = await setUpRestart("managed");
    const { entries } = setup.server.state;
    setup.server.state = await foreignState();
    setup.askBeforeRestart.mockImplementationOnce(async () => {
      setup.server.state = EMPTY;
      return true;
    });
    expect(await setup.restart()).toMatchObject({ ok: true, status: "put_back" });
    expect(setup.server.state.entries).toEqual(entries);
    expect(
      setup.askBeforeRestart.mock.calls.map(([{ way, isAgain, mayBeOutdated }]) => [
        way,
        isAgain,
        mayBeOutdated,
      ]),
    ).toEqual([
      ["whole_list", false, false],
      ["put_back", true, true],
    ]);
  });

  it("asks once over an empty cloud when the request itself is lost", async () => {
    const setup = await setUpRestart("managed");
    const { entries } = setup.server.state;
    setup.server.state = EMPTY;
    setup.server.intercept("writeState", lostRequest);
    expect(await setup.restart()).toMatchObject({ ok: true, status: "put_back" });
    expect(setup.server.state.entries).toEqual(entries);
    expect(count(setup.askBeforeRestart)).toBe(1);
  });

  it("gives up on a server that wants a start-over beside a part of the list", async () => {
    const setup = await setUpRestart();
    shorten(setup);
    const sent = setup.writes().length;
    setup.client.writeState = async (_, input) => {
      setup.server.requests.push({ method: "writeState", input });
      return { ok: false, errorCode: "start_over_required" };
    };
    expect(await setup.restart()).toMatchObject({ ok: false });
    expect(setup.writes()).toHaveLength(sent + 2);
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
  });

  it("asks nothing when the list has come back while it was being read", async () => {
    const setup = await setUpRestart();
    shorten(setup);
    setup.server.intercept("getRegistry", async (send) => {
      const answer = await send();
      setup.server.state = setup.whole;
      return answer;
    });
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "sync_state_changed" });
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
    expect(setup.server.state).toBe(setup.whole);
  });

  it("starts over when a signed backup beside a shortened list has the last number", async () => {
    const setup = await setUpRestart();
    shorten(setup);
    const { entries } = setup.server.state;
    const blob = sealedBlob({
      registry: registryOf(entries)!,
      author: await keysOf(setup.phone),
      epochKey: setup.epochKey,
      counter: Number.MAX_SAFE_INTEGER,
      snapshot: utf8ToBytes("last"),
      prevHead: new Uint8Array(32).fill(1),
    });
    setup.server.state = { ...setup.server.state, blob };
    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
  });

  it("keeps the list when only an own server says that an entry is missing", async () => {
    const setup = await setUpRestart();
    setup.server.nameEntry("cd".repeat(32));
    expect(await setup.upload()).toMatchObject({ ok: false });
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_not_needed" });
    setup.server.state = EMPTY;
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "device_list_shortened" });
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
  });

  it("says when another device can hold the rest of the list", async () => {
    const setup = await setUpRestart();
    shorten(setup);
    await setup.phone.context.stores.storage.writeDeviceRegistryEntries([], () => true);
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({ way: "start_over", otherDeviceMayHelp: true });
  });

  it("names a list that is no valid one", async () => {
    const setup = await setUpRestart();
    const { entries } = setup.server.state;
    setup.server.state = {
      ...setup.server.state,
      entries: [{ ...entries[0]!, sig: "00".repeat(64) }],
    };
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({ list: "unreadable", devices: [] });
  });
});

describe("a backup of an earlier version", () => {
  it("is replaced after a yes by a phone with records of its own", async () => {
    const setup = await setUpRestart();
    setup.server.state = { ...EMPTY, blob: earlierBlob };
    expect(await setup.restart()).toMatchObject({ ok: true, status: "whole_list" });
    expect(setup.question()).toMatchObject({
      list: "none",
      backup: { isEarlierVersion: true },
      mayBeOutdated: false,
    });
  });

  it("leaves a cloud without a list, and the question says that this one can be older", async () => {
    const setup = await setUpRestart("managed");
    setup.server.state = { ...EMPTY, blob: earlierBlob };
    expect(await setup.restart()).toMatchObject({ ok: true, status: "whole_list" });
    expect(setup.question()).toMatchObject({
      way: "whole_list",
      list: "none",
      backup: { isEarlierVersion: true },
      mayBeOutdated: true,
    });
  });

  it("stays when the phone has no records, and nothing is asked", async () => {
    const setup = await setUpRestart();
    await setup.input.storage.deleteDayLogRecord("2026-03-01");
    setup.server.state = { ...EMPTY, blob: earlierBlob };
    const { state } = setup.server;
    expect(await setup.restart()).toMatchObject({
      ok: false,
      errorCode: "earlier_backup_only_copy",
    });
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
    expect(setup.server.state).toBe(state);
  });

  it("is known by its recovery package alone once a write was refused for that", async () => {
    const setup = await setUpRestart();
    setup.server.state = EMPTY;
    setup.server.keepEarlierPackage();
    expect(await setup.restart()).toMatchObject({ ok: true, status: "whole_list" });
    expect(setup.question()).toMatchObject({ hasEarlierPackage: true, backup: null });
    expect(count(setup.askBeforeRestart)).toBe(1);
  });
});

describe("the entry that the account service remembers", () => {
  it("comes back with the list that holds it, without a password", async () => {
    const setup = await setUpRestart("managed");
    const named = newestBody(setup.server);
    const { hash } = registryOf(setup.server.state.entries)!.newest;
    shorten(setup);
    setup.server.nameEntry(hash);
    expect(await setup.restart()).toMatchObject({ ok: true, status: "put_back" });
    expect(newestBody(setup.server)).toEqual(named);
    expect(setup.askForCredentials).not.toHaveBeenCalled();
  });

  it("leads to a start-over where this phone does not have it", async () => {
    const setup = await setUpRestart("managed");
    setup.server.nameEntry("cd".repeat(32));
    expect(await setup.upload()).toMatchObject({ ok: false });
    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(setup.question()).toMatchObject({
      list: "own",
      devicesAfter: 1,
      otherDeviceMayHelp: true,
    });
    expect(setup.permissions).toEqual([]);
  });

  it("brings a list back whose phrase changed after that entry, with the permission for that", async () => {
    const setup = await setUpRestart("managed");
    const { hash } = registryOf(setup.server.state.entries)!.newest;
    expect(await setup.change()).toMatchObject({ ok: true });
    const { entries } = setup.server.state;
    setup.server.state = await foreignState();
    setup.server.nameEntry(hash);
    const asked = count(setup.askForCredentials);
    expect(await setup.restart()).toMatchObject({ ok: true, status: "whole_list" });
    expect(setup.server.state.entries).toEqual(entries);
    expect(count(setup.askForCredentials)).toBe(asked + 2);
  });
});

describe("a start-over that was interrupted", () => {
  const beginOnForeignList = async (kind: Kind = "self_hosted") => {
    const setup = await setUpRestart(kind);
    await takeOut(setup);
    return setup;
  };
  const beginOnForeignCloudList = () => beginOnForeignList("managed");
  const beginWithoutList = async () => {
    const setup = await setUpRestart("managed");
    await loseKeys(setup);
    setup.server.state = await foreignState();
    return setup;
  };
  /** The server refuses every ordinary write to the list that the phone is in. */
  const beginOnOwnList = async () => {
    const setup = await setUpRestart("managed");
    setup.server.nameEntry("cd".repeat(32));
    expect(await setup.upload()).toMatchObject({ ok: false });
    return setup;
  };

  /** The phone is offline from the write on, until the run has ended. */
  async function interrupt(lose: typeof lostRequest, begin = beginOnForeignList) {
    const setup = await begin();
    const old = setup.server.state;
    const { getRegistry } = setup.client;
    setup.server.intercept("writeState", async (send) => {
      const answer = await lose(send);
      setup.client.getRegistry = async () => LOST;
      return answer;
    });
    const ended = await setup.restart();
    expect(ended).toMatchObject({
      ok: false,
      errorCode: "network_failed",
      newPhrase: "unknown",
    });
    setup.client.getRegistry = getRegistry;
    return { setup, old, ended };
  }

  it("leaves the old backup, which the old phrase still opens", async () => {
    const { setup, old } = await interrupt(lostRequest);
    expect(setup.server.state).toBe(old);
    expect(await openWith(setup, other.recoveryPhrase)).toBe("foreign");
    expect(await openWith(setup, setup.shown[0]!)).not.toContain("2026-03-01");
  });

  it.each([
    ["request", lostRequest],
    ["answer", lostAnswer],
  ])("is no reason to throw the phrase away on a phone without a list: lost %s", async (_name, lose) => {
    const { setup, ended } = await interrupt(lose);
    const { keyStore, storage, secretStore } = setup.input;
    expect((await loadStored(setup)).registry).toBeNull();
    expect(ended).toMatchObject({ newPhrase: "unknown", phraseNews: { status: "undecided" } });
    const known = () => readKnownPhraseNews({ keyStore, storage, secretStore });
    expect(await known()).toEqual({ status: "undecided", isStartOver: true });
    await setup.restart();
    expect(await known()).toMatchObject({
      status: "new_in_force",
      isLastShown: true,
      isStartOver: true,
    });
  });

  it("is told of when a first backup goes on with it", async () => {
    const { setup } = await interrupt(lostRequest, async () => {
      const begun = await setUpRestart();
      await loseKeys(begun);
      begun.server.state = await foreignState();
      return begun;
    });
    setup.server.state = EMPTY;
    const { hash } = (await loadStored(setup)).trust.pending!;
    const created = await createFirstState(setup.phone.context, {
      label: "Phone",
      recovery: null,
      phraseFingerprint: PHRASE_FINGERPRINT,
      agreedEntry: hash,
      mayFinishStartOver: true,
      snapshot: utf8ToBytes("diary"),
      maxBlobBytes: 1 << 20,
    });
    expect(created).toMatchObject({ status: "created" });
    expect(await runStateDevices(setup.input)).toMatchObject({
      phraseNews: { status: "new_in_force", isLastShown: true },
    });
  });

  it("is told of also when it arrives after the person heard that it did not", async () => {
    let write: () => Promise<unknown> = async () => undefined;
    const { setup } = await interrupt(async (send) => {
      write = send;
      return LOST;
    });
    const foreign = setup.server.state;
    setup.server.state = setup.whole;
    const { keyStore, storage } = setup.input;
    const newsOf = async () => {
      const devices = await runStateDevices(setup.input);
      return (devices as Extract<typeof devices, { ok: true }>).phraseNews;
    };
    const news = await newsOf();
    expect(news).toMatchObject({ status: "not_changed", canStillArrive: true });
    const { told } = news as unknown as { told: ToldPhrase };
    expect(await keepStatePhraseNews({ keyStore, storage }, told)).toBe(true);
    expect(await newsOf()).toBeNull();

    setup.server.state = foreign;
    await write();
    expect(await newsOf()).toMatchObject({ status: "new_in_force", isLastShown: true });
  });

  it("leaves the change of its phrase to be made", async () => {
    const setup = await beginOnForeignList();
    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    const before = newestBody(setup.server).recovery_kem_pk;
    expect(await setup.change()).toMatchObject({
      ok: true,
      status: "phrase_changed",
      newPhrase: "in_force",
    });
    expect(newestBody(setup.server).recovery_kem_pk).not.toBe(before);
  });

  it("does not keep the phone from a list that it is in again", async () => {
    const { setup } = await interrupt(lostRequest);
    // The server came back with the state from before all this.
    setup.server.state = setup.whole;
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_not_needed" });
    expect(await runStateDevices(setup.input)).toMatchObject({
      phraseNews: { status: "not_changed", canStillArrive: true },
    });
    expect(await setup.upload()).toMatchObject({ ok: true });
    expect(await setup.remove()).toMatchObject({ ok: true });
  });

  it("goes before a change of the list that it can still replace, until it is given up", async () => {
    const { setup } = await interrupt(lostRequest, beginOnOwnList);
    setup.server.nameEntry(null);
    const sent = setup.writes().length;
    const waits = { ok: false, errorCode: "start_over_waiting" };
    expect(await setup.removeWithPhrase()).toMatchObject(waits);
    expect(await setup.change()).toMatchObject(waits);
    expect(setup.writes()).toHaveLength(sent);

    setup.confirmGivingUpPhraseChange.mockResolvedValueOnce(false);
    expect(await setup.upload()).toMatchObject(waits);
    expect(await setup.upload()).toMatchObject({ ok: true });
    const asked = [{ removes: [], isStartOver: true }];
    expect(setup.confirmGivingUpPhraseChange.mock.calls).toEqual([asked, asked]);
    expect(await setup.removeWithPhrase()).toMatchObject({ ok: true });
  });

  it("is finished by the next run with the phrase that was shown", async () => {
    const { setup } = await interrupt(lostRequest);
    expect(await setup.restart()).toMatchObject({
      ok: true,
      status: "start_over",
      needsPhraseChange: false,
    });
    expect(setup.question()).toMatchObject({ finishesEarlier: true });
    expect(setup.shown).toHaveLength(1);
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });

  it("refuses another phrase, and says to change one that nobody has any more", async () => {
    const { setup } = await interrupt(lostRequest);
    const { credentials } = setup;
    setup.askForCredentials.mockImplementationOnce(async () => ({
      ...credentials,
      recoveryPhrase: own.recoveryPhrase,
    }));
    setup.askForCredentials.mockImplementationOnce(async ({ problem }) => {
      expect(problem).toBe("phrase_wrong");
      return { ...credentials };
    });
    const asked = count(setup.askForCredentials);
    expect(await setup.restart()).toMatchObject({ ok: true, needsPhraseChange: true });
    expect(count(setup.askForCredentials)).toBe(asked + 2);
  });

  it("refuses words that are no phrase", async () => {
    const { setup } = await interrupt(lostRequest);
    setup.askForCredentials.mockImplementationOnce(async () => ({
      ...setup.credentials,
      recoveryPhrase: "words that are no phrase",
    }));
    const asked = count(setup.askForCredentials);
    expect(await setup.restart()).toMatchObject({ ok: true, needsPhraseChange: false });
    const waits = { needsNewPhrase: true, leavesUnfinished: true };
    expect(setup.askForCredentials.mock.calls[0]).toEqual([
      expect.objectContaining({ needsNewPhrase: false, leavesUnfinished: false }),
    ]);
    expect(setup.askForCredentials.mock.calls.slice(asked)).toEqual([
      [expect.objectContaining({ ...waits, problem: null })],
      [expect.objectContaining({ ...waits, problem: "phrase_wrong" })],
    ]);
  });

  it.each([
    ["request", lostRequest],
    ["answer", lostAnswer],
  ])("leaves the phrase undecided without a server when its %s was lost", async (_name, lose) => {
    const { setup, ended } = await interrupt(lose, async () => {
      const begun = await beginOnOwnList();
      // It replaces another entry than the newest one of the list that the phone still holds.
      shorten(begun);
      return begun;
    });
    expect(ended).toMatchObject({ phraseNews: { status: "undecided" } });
    const { keyStore, storage, secretStore } = setup.input;
    const { trust, registry } = await loadStored(setup);
    expect(trust.pending).toMatchObject({ seq: 0 });
    expect(trust.pending!.expectedEntry).not.toBe(registry!.newest.hash);
    const undecided = { status: "undecided", isStartOver: true };
    expect(await readKnownPhraseNews({ keyStore, storage, secretStore })).toEqual(undecided);
    setup.client.getRegistry = async () => LOST;
    expect(await runStateDevices(setup.input)).toMatchObject({
      isCurrentList: false,
      phraseNews: undecided,
    });
    expect(await setup.change()).toMatchObject({ ok: false, phraseNews: undecided });
  });

  it("goes out again unasked to an own server that holds nothing any more", async () => {
    const { setup } = await interrupt(lostRequest);
    setup.server.state = EMPTY;
    const asked = count(setup.askBeforeRestart);
    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(count(setup.askBeforeRestart)).toBe(asked);
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });

  it.each([
    ["taken out of its list", beginOnForeignCloudList, "cd".repeat(32)],
    ["taken out of its list, where the cloud names nothing", beginOnForeignCloudList, null],
    ["with a list of its own", beginOnOwnList, "cd".repeat(32)],
    ["that never had a list", beginWithoutList, "cd".repeat(32)],
    ["that never had a list, where the cloud names nothing", beginWithoutList, null],
  ])("is asked about again once the cloud holds nothing: a phone %s", async (_name, begin, named) => {
    const { setup } = await interrupt(lostRequest, begin);
    setup.server.state = EMPTY;
    setup.server.nameEntry(named);
    const written = setup.writes().length;
    setup.askForCredentials.mockClear();
    setup.askBeforeRestart.mockClear();
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.askBeforeRestart.mock.calls).toEqual([
      [
        expect.objectContaining({
          way: "start_over",
          isAgain: false,
          list: "none",
          backup: null,
          otherDeviceMayHelp: true,
          finishesEarlier: true,
        }),
      ],
    ]);
    expect(setup.askForCredentials).not.toHaveBeenCalled();
    expect(setup.writes()).toHaveLength(written);
    expect(setup.server.state).toBe(EMPTY);

    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(count(setup.askBeforeRestart)).toBe(2);
    expect(setup.shown).toHaveLength(1);
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });

  it.each([
    ["with another phrase confirmed", false],
    ["with its own phrase confirmed", true],
  ])("does not go up as a first backup once the cloud holds nothing, %s", async (_name, isOwn) => {
    const { setup } = await interrupt(lostRequest, beginWithoutList);
    setup.server.state = EMPTY;
    await confirmRecoveryPhrase(
      setup.input.secretStore,
      isOwn ? setup.shown[0]! : own.recoveryPhrase,
    );
    const written = setup.writes().length;
    expect(await setup.upload()).toMatchObject({
      ok: false,
      errorCode: "device_list_shortened",
    });
    expect(setup.writes()).toHaveLength(written);
    expect(setup.server.state).toBe(EMPTY);

    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(setup.question()).toMatchObject({ finishesEarlier: true, otherDeviceMayHelp: true });
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });

  it("goes up as a first backup to an own server that holds nothing any more", async () => {
    const { setup } = await interrupt(lostRequest, async () => {
      const begun = await setUpRestart();
      await loseKeys(begun);
      begun.server.state = await foreignState();
      return begun;
    });
    setup.server.state = EMPTY;
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "nothing_to_replace" });
    expect(await setup.upload()).toMatchObject({ ok: true });
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });

  it("does not go out unasked where the cloud loses everything between two reads", async () => {
    const { setup } = await interrupt(lostRequest, beginWithoutList);
    const written = setup.writes().length;
    setup.server.intercept("getRegistry", (send) => send());
    setup.server.intercept("getRegistry", (send) => {
      setup.server.state = EMPTY;
      return send();
    });
    setup.askForCredentials.mockClear();
    setup.askBeforeRestart.mockResolvedValue(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({
      finishesEarlier: true,
      list: "none",
      backup: null,
      otherDeviceMayHelp: true,
    });
    expect(setup.askForCredentials).not.toHaveBeenCalled();
    expect(setup.writes()).toHaveLength(written);
  });

  it("asks again when the server loses everything after the yes, and names other devices", async () => {
    const { setup } = await interrupt(lostRequest);
    const written = setup.writes().length;
    setup.askBeforeRestart.mockClear();
    setup.askBeforeRestart.mockImplementationOnce(async () => {
      setup.server.state = EMPTY;
      return true;
    });
    setup.askBeforeRestart.mockImplementationOnce(async () => false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(count(setup.askBeforeRestart)).toBe(2);
    expect(setup.question()).toMatchObject({
      way: "start_over",
      isAgain: true,
      list: "none",
      backup: null,
      otherDeviceMayHelp: true,
    });
    expect(setup.writes()).toHaveLength(written);

    // A yes to exactly that sends it.
    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
  });

  it("is found as done when only the answer was lost", async () => {
    const { setup } = await interrupt(lostAnswer);
    expect(await setup.restart()).toMatchObject({
      ok: false,
      errorCode: "restart_not_needed",
      phraseNews: { status: "new_in_force" },
    });
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });
});

it.each<[string, () => Promise<object> | object, boolean]>([
  ["takes the place of another list", foreignState, false],
  ["is put back", () => EMPTY, true],
])("treats a device that the list never named by what it did: %s", async (_name, state, stays) => {
  const setup = await setUpRestart();
  setup.server.state = (await state()) as typeof setup.server.state;
  const stranger = "ef".repeat(16);
  setup.attached.add(stranger);
  expect(await setup.restart()).toMatchObject({ ok: true });
  expect(setup.attached.has(stranger)).toBe(stays);
  expect(setup.attached.has(setup.tablet.context.deviceID)).toBe(true);
});

describe("the sessions beside a list that took the place of another one", () => {
  const stranger = "ef".repeat(16);

  async function replaceForeign() {
    const setup = await setUpRestart();
    setup.server.state = await foreignState();
    setup.attached.add(stranger);
    return setup;
  }

  it("end with the next backup when the app was stopped after the write", async () => {
    const setup = await replaceForeign();
    setup.server.intercept("writeState", async (send) => {
      await send();
      setup.screen.isOpen = false;
      return LOST;
    });
    expect(await setup.restart()).toMatchObject({ ok: false });
    expect(setup.server.state.entries).toEqual(setup.whole.entries);
    expect(setup.attached.has(stranger)).toBe(true);
    const { stores, wipeEpoch } = setup.phone.context;
    const told = { known: "cd".repeat(32), attempt: null };
    expect(await keepPhraseNews(stores, wipeEpoch, told)).toBe(true);

    setup.screen.isOpen = true;
    expect(await setup.upload()).toMatchObject({ ok: true, leftSessions: { sessions: "ended" } });
    expect([...setup.attached].sort()).toEqual(
      [setup.phone, setup.tablet].map(({ context }) => context.deviceID).sort(),
    );
    // Whoever signs in from now on may be about to join.
    setup.attached.add(stranger);
    expect(await setup.upload()).toMatchObject({ ok: true });
    expect(setup.attached.has(stranger)).toBe(true);
  });

  it("end with the next backup when the server did not answer", async () => {
    const setup = await replaceForeign();
    setup.client.removeDevice.mockResolvedValueOnce(LOST);
    expect(await setup.restart()).toMatchObject({ ok: true, sessions: "unknown" });
    expect(setup.attached.has(stranger)).toBe(true);
    expect(await setup.upload()).toMatchObject({ ok: true, leftSessions: { sessions: "ended" } });
    expect(setup.attached.has(stranger)).toBe(false);
  });

  it("are the reason to send nothing while no note of them can be stored", async () => {
    const setup = await replaceForeign();
    const { state } = setup.server;
    jest.spyOn(setup.input.storage, "writePhraseNote").mockRejectedValue(new Error("disk full"));
    expect(await setup.restart()).toMatchObject({
      ok: false,
      errorCode: "device_state_unavailable",
    });
    expect(setup.server.state).toBe(state);
  });
});

describe("after a start-over", () => {
  it("no other device keeps a session, and the account service gets a new one", async () => {
    const setup = await setUpRestart("managed");
    await takeOut(setup);
    const before = count(setup.connect);
    expect(await setup.restart()).toMatchObject({ ok: true, sessions: "ended" });
    expect([...setup.attached]).toEqual([setup.phone.context.deviceID]);
    expect(count(setup.connect)).toBeGreaterThan(before + 1);
  });

  it("the keys of the phone stay, and the tablet is no member", async () => {
    const setup = await setUpRestart();
    const keys = await keysOf(setup.phone);
    await takeOut(setup);
    await setup.restart();
    expect(await keysOf(setup.phone)).toEqual(keys);
    expect(newestBody(setup.server).devices.map(({ device_id: id }) => id)).toEqual([
      setup.phone.context.deviceID,
    ]);
    expect((await read(setup.tablet)).status).not.toBe("ready");
  });
});

/** As after the secure storage was emptied: no keys, and no list in the database. */
async function loseKeys({ input }: Pick<RestartSetup, "input">) {
  await input.keyStore.clearDeviceKeys();
  await input.storage.writeDeviceRegistryEntries([], () => true);
}

const digestOf = (bytes: Uint8Array) => bytesToHex(sha256(bytes));

describe("a phone without keys", () => {
  it("begins no list while the note of an earlier one cannot be taken away", async () => {
    const setup = await setUpRestart();
    const { stores, wipeEpoch } = setup.phone.context;
    const note = { known: "cd".repeat(32), attempt: null, follows: null };
    expect(await updatePhraseNote(stores, wipeEpoch, () => note)).toBe(true);
    await loseKeys(setup);
    setup.server.state = EMPTY;
    await confirmRecoveryPhrase(setup.input.secretStore, own.recoveryPhrase);
    const sent = setup.writes().length;
    const write = jest.spyOn(setup.input.storage, "writePhraseNote");
    write.mockRejectedValue(new Error("disk full"));
    expect(await setup.upload()).toMatchObject({ ok: false });
    expect(setup.writes()).toHaveLength(sent);
    write.mockRestore();
    expect(await setup.upload()).toMatchObject({ ok: true, phraseNews: null });
  });

  it("keeps a start-over undecided until its first list has taken the place of it", async () => {
    const setup = await setUpRestart();
    await loseKeys(setup);
    setup.server.state = await foreignState();
    const { getRegistry } = setup.client;
    setup.server.intercept("writeState", async () => {
      setup.client.getRegistry = async () => LOST;
      return LOST;
    });
    expect(await setup.restart()).toMatchObject({ ok: false, newPhrase: "unknown" });
    setup.client.getRegistry = getRegistry;
    setup.server.state = EMPTY;
    const { keyStore, storage, secretStore } = setup.input;
    await storage.writePendingRegistryEntry(null, () => true);
    await confirmRecoveryPhrase(secretStore, own.recoveryPhrase);

    const write = jest.spyOn(storage, "writePendingRegistryEntry");
    write.mockRejectedValue(new Error("disk full"));
    expect(await setup.upload()).toMatchObject({ ok: false });
    write.mockRestore();
    expect(await readKnownPhraseNews({ keyStore, storage, secretStore })).toEqual({
      status: "undecided",
      isStartOver: true,
    });
    expect(await setup.upload()).toMatchObject({
      ok: true,
      phraseNews: { status: "not_changed", canStillArrive: false },
    });
    expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
  });

  it.each([null, "ab".repeat(32)])(
    "takes its first list for no start-over that arrived, with an earlier attempt %s",
    async (attempt) => {
      const setup = await setUpRestart();
      const { stores, wipeEpoch } = setup.phone.context;
      const note = { known: "cd".repeat(32), attempt, follows: null };
      expect(await updatePhraseNote(stores, wipeEpoch, () => note)).toBe(true);
      await loseKeys(setup);
      setup.server.state = EMPTY;
      expect(await setup.restart()).toMatchObject({ errorCode: "nothing_to_replace" });
      const { secretStore } = setup.input;
      expect(await confirmRecoveryPhrase(secretStore, own.recoveryPhrase)).toBe("confirmed");
      expect(await setup.upload()).toMatchObject({ ok: true, phraseNews: null });
      expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
    },
  );

  it("is told that nothing is there to replace", async () => {
    const setup = await setUpRestart();
    await loseKeys(setup);
    setup.server.state = EMPTY;
    expect(await setup.restart()).toEqual({
      ok: false,
      errorCode: "nothing_to_replace",
      newPhrase: null,
      phraseNews: null,
    });
    expect(setup.server.state).toBe(EMPTY);
  });

  it.each<[string, () => Promise<RestartSetup["whole"]> | RestartSetup["whole"], object]>([
    [
      "a list without a backup",
      async () => ({ ...(await foreignState()), blob: null }),
      { list: "other", backup: null },
    ],
    [
      "a backup of an earlier version",
      () => ({ ...EMPTY, blob: earlierBlob }),
      { list: "none", backup: { isEarlierVersion: true } },
    ],
  ])("starts over in the place of %s", async (_name, stateOf, shown) => {
    const setup = await setUpRestart();
    await loseKeys(setup);
    setup.server.state = await stateOf();
    expect(await setup.restart()).toMatchObject({ ok: true, status: "start_over" });
    expect(setup.question()).toMatchObject({ ...shown, lacksKnownBackup: false });
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });

  it("without its sync secrets neither asks nor sends anything", async () => {
    const setup = await setUpRestart();
    setup.server.state = await foreignState();
    await setup.input.secretStore.clearSyncSecrets();
    const keys = await setup.input.keyStore.readDeviceKeySeeds();
    const { state } = setup.server;
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "sync_not_prepared" });
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
    expect(setup.server.state).toBe(state);
    expect(await setup.input.keyStore.readDeviceKeySeeds()).toEqual(keys);
  });

  it("cannot tell which phrase is valid when it lost them after one was shown", async () => {
    const setup = await setUpRestart();
    await takeOut(setup);
    setup.askForCredentials.mockImplementationOnce(async () => {
      await loseKeys(setup);
      return null;
    });
    expect(await setup.restart()).toMatchObject({
      ok: false,
      errorCode: "restart_declined",
      newPhrase: "unknown",
    });
  });

  it("starts over where its first backup was refused for an earlier recovery package", async () => {
    const setup = await setUpRestart();
    await loseKeys(setup);
    setup.server.state = EMPTY;
    setup.server.keepEarlierPackage();
    expect(await confirmRecoveryPhrase(setup.input.secretStore, own.recoveryPhrase)).toBe(
      "confirmed",
    );
    expect(await setup.upload()).toMatchObject({
      ok: false,
      errorCode: "backup_from_earlier_version",
    });
    enterOwnPhrase(setup);
    expect(await setup.restart()).toMatchObject(SENT_AFTER_ALL);
    expect(setup.question()).toMatchObject({
      list: "none",
      hasEarlierPackage: true,
      otherDeviceMayHelp: false,
      ...OF_FIRST_BACKUP,
    });
    expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
  });

  /** The phrase that the person confirmed for the first backup is the one that opens it. */
  const enterOwnPhrase = ({ askForCredentials, credentials }: RestartSetup) =>
    askForCredentials.mockImplementation(async (question) => {
      expect(question).toMatchObject({ needsNewPhrase: true, isFirstBackup: true });
      return { ...credentials, recoveryPhrase: own.recoveryPhrase };
    });
  const SENT_AFTER_ALL = {
    ok: true,
    status: "start_over",
    isFirstBackup: true,
    newPhrase: null,
    needsPhraseChange: false,
  };
  const OF_FIRST_BACKUP = { isFirstBackup: true, finishesEarlier: false };

  /** The server lost everything, and only the account service still knows of a list. */
  async function setUpForgotten(kind: Kind) {
    const setup = await setUpRestart(kind);
    await loseKeys(setup);
    setup.server.state = EMPTY;
    setup.server.nameEntry("cd".repeat(32));
    await confirmRecoveryPhrase(setup.input.secretStore, own.recoveryPhrase);
    expect(await setup.upload()).toMatchObject({
      ok: false,
      errorCode: "device_list_shortened",
    });
    return setup;
  }

  it("starts over where only the account service still knows of a list", async () => {
    const setup = await setUpForgotten("managed");
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.server.state).toBe(EMPTY);

    enterOwnPhrase(setup);
    expect(await setup.restart()).toMatchObject(SENT_AFTER_ALL);
    expect(setup.question()).toMatchObject({
      way: "start_over",
      list: "none",
      backup: null,
      hasEarlierPackage: false,
      otherDeviceMayHelp: true,
      ...OF_FIRST_BACKUP,
    });
    expect(setup.writes().at(-1)).toMatchObject({ operation: "start_over" });
    expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
    setup.server.nameEntry(null);
    expect(await setup.upload()).toMatchObject({ ok: true });
  });

  it("asks before an earlier start-over replaces a list that only the account service knows", async () => {
    const setup = await setUpRestart("managed");
    await loseKeys(setup);
    setup.server.state = await foreignState();
    setup.server.intercept("writeState", async () => LOST);
    setup.server.intercept("writeState", async () => LOST);
    expect(await setup.restart()).toMatchObject({ ok: false });
    const shown = setup.shown[0]!;

    setup.server.state = EMPTY;
    setup.server.nameEntry("cd".repeat(32));
    expect(await setup.upload()).toMatchObject({
      ok: false,
      errorCode: "device_list_shortened",
    });
    const written = setup.writes().length;
    setup.askBeforeRestart.mockClear();
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({
      finishesEarlier: true,
      isFirstBackup: false,
      otherDeviceMayHelp: true,
    });
    expect(setup.writes()).toHaveLength(written);

    expect(await setup.restart()).toMatchObject({ ok: true, isFirstBackup: false });
    expect(await openWith(setup, shown)).toContain("2026-03-01");
  });

  it("does not send a first backup on that was agreed to over a list, once the cloud is empty", async () => {
    const setup = await setUpForgotten("managed");
    enterOwnPhrase(setup);
    setup.server.state = await foreignState();
    const { getRegistry } = setup.client;
    setup.server.intercept("writeState", async () => {
      setup.client.getRegistry = async () => LOST;
      return LOST;
    });
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "network_failed" });
    expect(setup.question()).toMatchObject({ list: "other", isFirstBackup: true });
    setup.client.getRegistry = getRegistry;

    setup.server.state = EMPTY;
    setup.server.nameEntry(null);
    const written = setup.writes().length;
    expect(await setup.upload()).toMatchObject({
      ok: false,
      errorCode: "device_list_shortened",
    });
    expect(setup.writes()).toHaveLength(written);
    expect(await setup.restart()).toMatchObject({ ok: true, isFirstBackup: true });
    expect(setup.question()).toMatchObject({ list: "none", otherDeviceMayHelp: true });
  });

  it.each([
    ["nothing but a name", null],
    ["a list without a backup, and then over nothing", foreignState],
  ])("asks again about a first backup that started over %s", async (_name, readForeign) => {
    const setup = await setUpForgotten("managed");
    enterOwnPhrase(setup);
    const { getRegistry } = setup.client;
    const loseWrite = async () => {
      setup.server.intercept("writeState", async () => {
        setup.client.getRegistry = async () => LOST;
        return LOST;
      });
      expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "network_failed" });
      setup.client.getRegistry = getRegistry;
    };
    if (readForeign) {
      setup.server.state = { ...(await readForeign()), blob: null };
      await loseWrite();
      expect(setup.question()).toMatchObject({ list: "other", backup: null });
      setup.server.state = EMPTY;
    }
    await loseWrite();
    expect(setup.question()).toMatchObject({ list: "none", isFirstBackup: true });

    // As after a restart of the app, which remembers no refusal.
    setup.server.nameEntry(null);
    keepObstacle(setup.phone.context, null);
    const written = setup.writes().length;
    expect(await setup.upload()).toMatchObject({
      ok: false,
      errorCode: "device_list_shortened",
    });
    expect(setup.writes()).toHaveLength(written);
    expect(await setup.restart()).toMatchObject(SENT_AFTER_ALL);
    expect(setup.question()).toMatchObject({ list: "none", otherDeviceMayHelp: true });
    expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
  });

  it.each([
    ["cannot be read", () => Promise.reject(new Error("disk"))],
    ["names no entry any more", async () => ({ known: null, attempt: "damaged", follows: null })],
  ])("asks again about such a start-over when the note of it %s", async (_name, readNote) => {
    const setup = await setUpForgotten("managed");
    enterOwnPhrase(setup);
    const { getRegistry } = setup.client;
    setup.server.intercept("writeState", async () => {
      setup.client.getRegistry = async () => LOST;
      return LOST;
    });
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "network_failed" });
    setup.client.getRegistry = getRegistry;
    setup.server.nameEntry(null);
    keepObstacle(setup.phone.context, null);
    jest.spyOn(setup.input.storage, "readPhraseNote").mockImplementation(readNote);
    const written = setup.writes().length;
    expect(await setup.upload()).toMatchObject({
      ok: false,
      errorCode: "device_list_shortened",
    });
    setup.askBeforeRestart.mockClear();
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.writes()).toHaveLength(written);
  });

  it("keeps one phrase, and says so, when the answer to that start-over was lost", async () => {
    const setup = await setUpForgotten("managed");
    enterOwnPhrase(setup);
    const { getRegistry } = setup.client;
    setup.server.intercept("writeState", async () => {
      setup.client.getRegistry = async () => LOST;
      return LOST;
    });
    const undecided = { status: "undecided", isStartOver: true, isFirstBackup: true };
    expect(await setup.restart()).toMatchObject({ ok: false, phraseNews: undecided });
    const { keyStore, storage, secretStore } = setup.input;
    expect(await readKnownPhraseNews({ keyStore, storage, secretStore })).toEqual(undecided);

    setup.client.getRegistry = getRegistry;
    expect(await setup.restart()).toMatchObject(SENT_AFTER_ALL);
    expect(setup.shown).toEqual([]);
    expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
  });

  it("asks before a first backup starts over, also where the server changes its answers", async () => {
    const setup = await setUpRestart();
    await loseKeys(setup);
    setup.server.state = EMPTY;
    await confirmRecoveryPhrase(setup.input.secretStore, own.recoveryPhrase);
    setup.server.intercept("writeState", async () => LOST);
    setup.server.intercept("writeState", async () => LOST);
    expect(await setup.upload()).toMatchObject({ ok: false });

    setup.server.state = await foreignState();
    setup.server.intercept("getRegistry", async (send) => {
      const answer = await send();
      setup.server.state = EMPTY;
      return answer;
    });
    const written = setup.writes().length;
    setup.askBeforeRestart.mockResolvedValue(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({ isFirstBackup: true });
    expect(setup.writes()).toHaveLength(written);
  });

  it("does not start over because an own server names an entry", async () => {
    const setup = await setUpForgotten("self_hosted");
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "nothing_to_replace" });
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
  });
});

describe("what no answer can replace", () => {
  const changeBlob = async (change: (blob: SyncBlobRecord) => Partial<SyncBlobRecord>) => {
    const state = await foreignState();
    return { ...state, blob: { ...state.blob!, ...change(state.blob!) } };
  };

  it.each<[string, (blob: SyncBlobRecord) => Partial<SyncBlobRecord>, string]>([
    ["of a later version", () => ({ schemaVersion: 7 }), "backup_from_newer_app"],
    [
      "in a format of a later version",
      ({ ciphertextBase64 }) => {
        const bytes = toByteArray(ciphertextBase64);
        bytes[0]! += 1;
        return { ciphertextBase64: fromByteArray(bytes), checksumSHA256: digestOf(bytes) };
      },
      "backup_from_newer_app",
    ],
    ["without a number", () => ({ generation: 0 }), "generic"],
  ])("is a backup %s: nothing is asked or sent", async (_name, change, errorCode) => {
    const setup = await setUpRestart();
    const state = await changeBlob(change);
    setup.server.state = state;
    const sent = setup.writes().length;
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode });
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
    expect(setup.writes()).toHaveLength(sent);
    expect(setup.server.state).toBe(state);
  });
});

describe("the way on", () => {
  it("is a start-over where an unsigned number would use up the numbers of the list", async () => {
    const setup = await setUpRestart();
    shorten(setup);
    const { blob } = setup.server.state;
    setup.server.state = { ...setup.server.state, blob: { ...blob!, generation: 2 ** 40 } };
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({ way: "start_over", otherDeviceMayHelp: true });
  });

  it("is the whole list over an entry that is no data of this app", async () => {
    const setup = await setUpRestart();
    const entry = { body: fromByteArray(utf8ToBytes("words")), sig: "00".repeat(64) };
    setup.server.state = { ...setup.server.state, entries: [entry] };
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({ way: "whole_list", list: "unreadable" });
  });

  it("is an ordinary backup for a list that never had one", async () => {
    const setup = await setUpRestart();
    const { stores, deviceID, wipeEpoch } = setup.phone.context;
    setup.server.state = { ...setup.server.state, blob: null };
    await stores.keyStore.updateRegistryTrust(
      deviceID,
      (trust) => ({ ...trust, backup: null, diaryHead: null }),
      wipeEpoch,
    );
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_not_needed" });
  });

  it("is a start-over for a device that the list it holds has taken out", async () => {
    const setup = await setUpRestart();
    expect(await setup.remove()).toMatchObject({ ok: true });
    expect(await read(setup.tablet)).toMatchObject({ status: "ready", isListed: false });
    setup.server.state = EMPTY;
    expect(await readRestart(setup.tablet.context, { isManaged: false })).toMatchObject({
      status: "restart",
      restart: { way: "start_over", held: null, mayComeBack: true },
    });
  });

  it("changes to a start-over when the account service misses an entry this phone lacks", async () => {
    const setup = await setUpRestart("managed");
    shorten(setup);
    setup.server.nameEntry("cd".repeat(32));
    setup.askBeforeRestart.mockResolvedValueOnce(false);
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_declined" });
    expect(setup.question()).toMatchObject({ way: "start_over", otherDeviceMayHelp: true });
  });

  it.each<[string, (setup: RestartSetup) => Promise<unknown>]>([
    ["its list", ({ input }) => input.storage.writeDeviceRegistryEntries([], () => true)],
    ["its keys", ({ input }) => input.keyStore.clearDeviceKeys()],
  ])("counts a missing entry for no list when the phone loses %s meanwhile", async (_name, lose) => {
    const setup = await setUpRestart("managed");
    setup.server.nameEntry("cd".repeat(32));
    // An ordinary backup goes to its own route.
    setup.server.intercept("putBackup", async (send) => {
      const answer = await send();
      await lose(setup);
      return answer;
    });
    expect(await setup.upload()).toMatchObject({ ok: false, errorCode: "device_list_shortened" });
    expect(readObstacle(setup.phone.context)).toEqual({
      code: "named_entry_missing",
      entryHash: null,
    });
  });
});

describe("a write", () => {
  it("that shows only at the next look is found as done", async () => {
    const setup = await setUpRestart();
    shorten(setup);
    const before = setup.server.state;
    setup.server.intercept("writeState", async (send) => {
      await send();
      const landed = setup.server.state;
      setup.server.state = before;
      setup.server.intercept("getRegistry", async (sendRead) => {
        const answer = await sendRead();
        setup.server.state = landed;
        return answer;
      });
      return LOST;
    });
    const sent = setup.writes().length;
    expect(await setup.restart()).toMatchObject({ ok: true, status: "put_back" });
    expect(setup.writes()).toHaveLength(sent + 1);
  });

  it("whose backup another device has followed says that there is another one", async () => {
    const setup = await setUpRestart();
    shorten(setup);
    setup.server.intercept("writeState", async (send) => {
      const answer = await send();
      await saveAs(setup.tablet, "from the tablet");
      return answer;
    });
    const result = await setup.restart();
    expect(result).toMatchObject({ ok: true, status: "put_back", hasOtherBackup: true });
    const stored = await setup.input.storage.readSyncPreferencesRecord();
    expect(result).toMatchObject({ preferences: stored });
    expect(stored.lastSyncedAt).not.toBe(NOW.toISOString());
  });

  it.each<[string, object, number, string]>([
    ["claims to have taken it", { ok: true, blob: null }, 2, "generic"],
    ["is busy", { ok: false, errorCode: "server_busy" }, 1, "server_busy"],
  ])("is not done because the server %s", async (_name, answer, times, errorCode) => {
    const setup = await setUpRestart();
    setup.server.state = EMPTY;
    setup.server.intercept("writeState", async () => answer);
    setup.server.intercept("writeState", async () => answer);
    const sent = setup.writes().length;
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode });
    expect(setup.writes()).toHaveLength(sent + times);
    expect(setup.server.state).toBe(EMPTY);
  });

  it("does not go out when the note about its phrase cannot be stored", async () => {
    const setup = await setUpRestart();
    await takeOut(setup);
    const { state } = setup.server;
    jest.spyOn(setup.input.storage, "writePhraseNote").mockRejectedValue(new Error("disk full"));
    const sent = setup.writes().length;
    expect(await setup.restart()).toMatchObject({
      ok: false,
      errorCode: "device_state_unavailable",
      newPhrase: "not_in_force",
    });
    expect(setup.writes()).toHaveLength(sent);
    expect(setup.server.state).toBe(state);
  });

  it("does not go out when what was sealed does not open again", async () => {
    const setup = await setUpRestart();
    setup.server.state = EMPTY;
    const spy = jest.spyOn(keyDelivery, "sealEpochDeliveries").mockReturnValue([]);
    const sent = setup.writes().length;
    const result = await setup.restart();
    spy.mockRestore();
    expect(result).toMatchObject({ ok: false, errorCode: "generic" });
    expect(setup.writes()).toHaveLength(sent);
    expect(setup.server.state).toBe(EMPTY);
  });

  it("does not go out with a diary that the server does not take", async () => {
    const setup = await setUpRestart();
    setup.server.state = EMPTY;
    setup.client.getCapabilities = async () => ({
      ok: true,
      capabilities: { protocolVersions: [1, 2], maxBlobBytes: 10 },
    });
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "backup_too_large" });
    expect(setup.server.state).toBe(EMPTY);
  });

  it("ends when the account service cannot be reached for the permission", async () => {
    const setup = await setUpRestart("managed");
    await takeOut(setup);
    const { state } = setup.server;
    setup.input.authorizePhraseChange.mockResolvedValueOnce({
      ok: false,
      errorCode: "network_failed",
    });
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "network_failed" });
    expect(count(setup.askForCredentials)).toBe(1);
    expect(setup.server.state).toBe(state);
  });

  it("may not bring a list back into the scope that the server holds", async () => {
    const setup = await setUpRestart();
    setup.server.state = await foreignState();
    expect(await setup.restart()).toMatchObject({ ok: true, status: "whole_list" });
    const { state } = setup.server;
    const again = {
      ...(setup.writes().at(-1) as unknown as SyncStateWrite),
      expectedEntry: registryOf(state.entries)!.newest.hash,
      replaced: {
        generation: state.blob!.generation,
        checksumSHA256: state.blob!.checksumSHA256,
      },
    };
    expect(await setup.server.api.writeState("session", again)).toMatchObject({
      ok: false,
      errorCode: "invalid_registry_entry",
    });
    expect(setup.server.state).toBe(state);
  });
});

describe("one write by itself", () => {
  /** A list of somebody else, for which this phone has its whole list. */
  async function setUpSend() {
    const setup = await setUpRestart();
    setup.server.state = await foreignState();
    const { context } = setup.phone;
    const found = await readRestart(context, { isManaged: false });
    const { restart } = found as Extract<typeof found, { status: "restart" }>;
    const sent = setup.writes().length;
    const send = async (
      changes: { agreed?: null; restart?: Partial<Restart>; context?: object } = {},
    ) => {
      const result = await sendRestart(
        { ...context, ...changes.context },
        { ...restart, ...changes.restart },
        {
          agreed: changes.agreed === null ? null : shownOf(restart),
          label: "Phone",
          recovery: null,
          authorization: null,
          readSnapshot: async () => utf8ToBytes("diary"),
          maxBlobBytes: 1 << 20,
        },
      );
      expect(setup.writes()).toHaveLength(sent);
      return result;
    };
    return { restart, send, context };
  }

  it("does not go out without a yes", async () => {
    const { send } = await setUpSend();
    expect(await send({ agreed: null })).toEqual({ status: "ask_first" });
  });

  it("does not go out without the keys of this device", async () => {
    const { send, context } = await setUpSend();
    const { stores } = context;
    const readDeviceKeySeeds = async () => ({ status: "damaged" });
    const keyStore = { ...stores.keyStore, readDeviceKeySeeds };
    expect(await send({ context: { stores: { ...stores, keyStore } } })).toEqual({
      status: "no_keys",
      reason: "damaged",
    });
    expect(await send({ context: { deviceID: "12".repeat(16) } })).toEqual({
      status: "other_device_keys",
    });
  });

  it("does not go out when no number is left for its backup", async () => {
    const { send, restart } = await setUpSend();
    const { held } = restart;
    const backup = { ...held!.trust.backup!, counter: Number.MAX_SAFE_INTEGER };
    expect(
      await send({ restart: { held: { ...held!, trust: { ...held!.trust, backup } } } }),
    ).toEqual({ status: "no_further_backup" });
  });

  it.each([
    [{ status: "ask_first" }, "sync_state_changed"],
    [{ status: "no_further_backup" }, "generic"],
    [{ status: "other_device_keys" }, "generic"],
  ] as const)("ends the run with %j", async (answer, errorCode) => {
    const setup = await setUpRestart();
    setup.server.state = EMPTY;
    const spy = jest.spyOn(engine, "sendRestart").mockResolvedValueOnce(answer);
    const result = await setup.restart();
    spy.mockRestore();
    expect(result).toMatchObject({ ok: false, errorCode });
  });
});

it("sends nothing to a server without protocol 2", async () => {
  const setup = await setUpRestart();
  setup.server.state = EMPTY;
  const from = setup.server.requests.length;
  setup.client.getCapabilities = async () => ({
    ok: true,
    capabilities: { protocolVersions: [1], maxBlobBytes: 1 << 20 },
  });
  expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "sync_server_update_required" });
  expect(setup.server.requests).toHaveLength(from);
});

it("does nothing without someone to ask", async () => {
  const setup: PhraseSetup = await setUpPhrase();
  await read(setup.phone);
  setup.server.state = await foreignState();
  const { state } = setup.server;
  const result = await runStateRestart({
    ...setup.input,
    now: NOW,
    askBeforeRestart: undefined,
    phraseQuestions: {
      showNewPhrase: setup.showNewPhrase,
      askForCredentials: setup.askForCredentials,
    },
  });
  expect(result).toMatchObject({ ok: false, errorCode: "restart_declined" });
  expect(setup.server.state).toBe(state);
});
