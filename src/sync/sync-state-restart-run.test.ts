import { utf8ToBytes } from "@noble/hashes/utils.js";

import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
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
import { runStateRestart, type RestartQuestion } from "./sync-state-restart-run";
import { runStateUpload } from "./sync-state-run";
import { createFirstState } from "./sync-state-write";

type Kind = "self_hosted" | "managed";
const EMPTY = { entries: [], deliveries: [], recoveryPackage: null, blob: null };
const WAY_COUNT_LIMIT = 6;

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

/** The phone is not in the list any more, so that only a start-over is left. */
async function takeOut(setup: RestartSetup) {
  setup.server.state = await foreignState();
  await setup.phone.context.stores.storage.writeDeviceRegistryEntries([], () => true);
}

const newestBody = (server: SyncStateServer) => registryOf(server.state.entries)!.newest.body;
const count = ({ mock }: jest.Mock) => mock.calls.length;

describe.each<Kind>(["self_hosted", "managed"])("a lost state of a %s account", (kind) => {
  it("is put back whole and unasked when the server holds nothing", async () => {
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
    expect(setup.askBeforeRestart).not.toHaveBeenCalled();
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
    expect(setup.question()).toMatchObject({ list: "none", backup: { isEarlierVersion: true } });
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
  const beginOnForeignList = async () => {
    const setup = await setUpRestart();
    await takeOut(setup);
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
    expect(await setup.restart()).toMatchObject({
      ok: false,
      errorCode: "network_failed",
      newPhrase: "unknown",
    });
    setup.client.getRegistry = getRegistry;
    return { setup, old };
  }

  it("leaves the old backup, which the old phrase still opens", async () => {
    const { setup, old } = await interrupt(lostRequest);
    expect(setup.server.state).toBe(old);
    expect(await openWith(setup, other.recoveryPhrase)).toBe("foreign");
    expect(await openWith(setup, setup.shown[0]!)).not.toContain("2026-03-01");
  });

  it("does not keep the phone from a list that it is in again", async () => {
    const { setup } = await interrupt(lostRequest);
    // The server came back with the state from before all this.
    setup.server.state = setup.whole;
    expect(await setup.restart()).toMatchObject({ ok: false, errorCode: "restart_not_needed" });
    expect(await setup.upload()).toMatchObject({ ok: true });
    expect(await setup.remove()).toMatchObject({ ok: true });
  });

  it("goes before a change of the list that it can still replace, until it is given up", async () => {
    const { setup } = await interrupt(lostRequest, beginOnOwnList);
    setup.server.nameEntry(null);
    const sent = setup.writes().length;
    const waits = { ok: false, errorCode: "phrase_change_waiting" };
    expect(await setup.removeWithPhrase()).toMatchObject(waits);
    expect(await setup.change()).toMatchObject(waits);
    expect(setup.writes()).toHaveLength(sent);

    setup.confirmGivingUpPhraseChange.mockResolvedValueOnce(false);
    expect(await setup.upload()).toMatchObject({ ok: false });
    expect(await setup.upload()).toMatchObject({ ok: true });
    expect(setup.confirmGivingUpPhraseChange).toHaveBeenCalledTimes(2);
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
