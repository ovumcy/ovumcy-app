import { toByteArray } from "base64-js";

import {
  openBackupEnvelope,
  parseBackupEnvelope,
} from "../security/protocol-v2-backup-envelope";
import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import * as registry from "../security/protocol-v2-registry";
import { renameDevice } from "../security/protocol-v2-registry-builder";
import { createRecoveryPhrase, createSyncSecretsRecord } from "../security/sync-crypto";
import { read } from "../test/epoch-change-fixture";
import { built } from "../test/registry-fixture";
import {
  damage,
  epochOf,
  FIRST_PHRASE,
  isListed,
  letLaptopIn,
  NOW,
  other,
  OTHER_PHRASE,
  own,
  openWith,
  type PhraseSetup,
  saveAs,
  setPhraseOnTablet,
  setUpPhrase,
  textOf,
  writes,
} from "../test/state-run-fixture";
import {
  createPhone,
  joinWithPhrase,
  LOST,
  lostAnswer,
  lostRequest,
  registryOf,
  writeEntry,
} from "../test/sync-state-server";
import { loadDeviceRegistry } from "./device-registry-state";
import type { ToldPhrase } from "./sync-contract";
import { sendOwnPackage } from "./sync-state-package";
import * as questions from "./sync-state-removal-question";
import * as engine from "./sync-state-remove";
import {
  keepStatePhraseNews,
  readKnownPhraseNews,
  runStateDevices,
  runStatePhraseChange,
  runStateRemoval,
} from "./sync-state-remove-run";
import { runStateRestore, runStateUpload } from "./sync-state-run";

const newestHash = ({ server }: PhraseSetup) => registryOf(server.state.entries)!.newest.hash;
const devicesOf = ({ input }: PhraseSetup) => runStateDevices(input);
const nameOf = (deviceID: string) => ({ deviceID, name: expect.any(String) });

const upload = (
  { input }: PhraseSetup,
  confirmGivingUpPhraseChange?: jest.Mock<Promise<boolean>, [unknown]>,
) =>
  runStateUpload({
    ...input,
    now: NOW,
    uploadOverBackupGuard: {
      confirmUploadOverExistingBackup: async () => true,
      ...(confirmGivingUpPhraseChange && { confirmGivingUpPhraseChange }),
    },
  });

/** The change is stored here, and the server has got neither of its two requests. */
async function leaveWaiting(setup: PhraseSetup, run: () => Promise<unknown> = setup.change) {
  setup.server.intercept("writeState", lostRequest);
  setup.server.intercept("writeState", lostRequest);
  const result = await run();
  setup.askForCredentials.mockClear();
  return result;
}

afterEach(() => jest.restoreAllMocks());

describe.each(["self_hosted", "managed"] as const)("a new phrase on a %s account", (kind) => {
  it("opens everything from then on, and the earlier one nothing", async () => {
    const setup = await setUpPhrase(kind);
    const { phone, tablet, server, shown, change } = setup;
    await saveAs(tablet, "newer than the diary here");
    const { epochKey: earlierKey } = await read(phone);
    const before = writes(setup).length;
    const result = await change();
    expect(result).toEqual({
      ok: true,
      status: "phrase_changed",
      removed: [],
      sessions: "ended",
      openSessions: [],
      hasOpenPhrase: false,
      usedOwnDiary: false,
      hasOtherBackup: true,
      newPhrase: "in_force",
      phraseNews: {
        status: "new_in_force",
        isLastShown: true,
        canStillArrive: false,
        told: { known: newestHash(setup), attempt: newestHash(setup) },
      },
    });
    const sent = writes(setup).slice(before);
    expect(sent).toHaveLength(1);
    // Before another phone reads: that one could put a package of its own there.
    expect(server.state.recoveryPackage).toEqual(sent[0]!.recoveryPackage);
    expect(server.sent("replaceRecoveryPackage")).toEqual([]);
    expect(epochOf(setup)).toBe(2);
    expect(shown).toHaveLength(1);

    expect(await openWith(setup, shown[0]!)).toBe("newer than the diary here");
    expect(await openWith(setup, own.recoveryPhrase)).toBe("phrase_refused");
    const parsed = parseBackupEnvelope(toByteArray(server.state.blob!.ciphertextBase64));
    const { envelope } = parsed as Extract<typeof parsed, { ok: true }>;
    expect(openBackupEnvelope(envelope as never, earlierKey!.key)).toEqual({
      ok: false,
      reason: "not_opened",
    });
    expect(await textOf(tablet)).toBe("newer than the diary here");
    // Nobody was let in, and there was nothing to tell.
    expect(setup.askBeforePhraseChange).not.toHaveBeenCalled();
    await saveAs(tablet, "later");
    expect(await openWith(setup, shown[0]!)).toBe("later");
    expect(await openWith(setup, own.recoveryPhrase)).toBe("phrase_refused");
  });

  it("goes out only after it was shown, confirmed and allowed", async () => {
    const setup = await setUpPhrase(kind);
    const { change, showNewPhrase, askForCredentials, shown } = setup;
    const before = writes(setup).length;
    const nothingSent = () => expect(writes(setup)).toHaveLength(before);
    const declined = { ok: false, errorCode: "phrase_change_declined", newPhrase: "not_in_force" };
    showNewPhrase.mockImplementationOnce(async (recoveryPhrase) => {
      nothingSent();
      shown.push(recoveryPhrase);
      return "yes" as never;
    });
    expect(await change()).toEqual({ ...declined, phraseNews: null });
    expect(askForCredentials).not.toHaveBeenCalled();
    askForCredentials.mockImplementationOnce(async (question) => {
      expect(question).toEqual({
        needsNewPhrase: false,
        removes: [],
        leavesUnfinished: false,
        problem: null,
      });
      nothingSent();
      return null;
    });
    expect(await change()).toEqual({ ...declined, phraseNews: null });
    nothingSent();
    expect(shown[0]).not.toBe(shown[1]);
    expect(await openWith(setup, own.recoveryPhrase)).toBe("first");
    expect(await openWith(setup, shown[1]!)).toBe("phrase_refused");
  });

  it("asks again after a wrong password, and shows no second phrase", async () => {
    const setup = await setUpPhrase(kind);
    const { change, askForCredentials, credentials, shown } = setup;
    askForCredentials.mockResolvedValueOnce({
      ...credentials,
      currentPassword: createRecoveryPhrase(),
    });
    expect(await change()).toMatchObject({ status: "phrase_changed", newPhrase: "in_force" });
    // An own server has refused an entry that is stored here; the cloud was never sent one.
    const isStored = kind === "self_hosted";
    expect(askForCredentials.mock.calls).toMatchObject([
      [{ problem: null, leavesUnfinished: false }],
      [{ problem: "invalid_current_password", leavesUnfinished: isStored }],
    ]);
    expect(shown).toHaveLength(1);
    expect(await openWith(setup, shown[0]!)).toBe("first");
  });

  it("tells truly what a cancel after a wrong password leaves", async () => {
    const setup = await setUpPhrase(kind);
    const { change, askForCredentials, credentials } = setup;
    askForCredentials
      .mockResolvedValueOnce({ ...credentials, currentPassword: createRecoveryPhrase() })
      .mockResolvedValueOnce(null);
    const result = await change();
    const { leavesUnfinished } = askForCredentials.mock.calls.at(-1)![0];
    expect(result).toMatchObject({
      ok: false,
      errorCode: "phrase_change_declined",
      newPhrase: leavesUnfinished ? "unknown" : "not_in_force",
      phraseNews: leavesUnfinished ? { status: "undecided" } : null,
    });
  });

  it("closes the point about the device that had set the earlier one, in the same entry", async () => {
    const setup = await setUpPhrase(kind);
    const { tablet, removeWithPhrase, shown } = setup;
    const laptop = await letLaptopIn(setup);
    const before = writes(setup).length;
    expect(await removeWithPhrase()).toMatchObject({
      ok: true,
      status: "removed",
      removed: [nameOf(tablet.context.deviceID), nameOf(laptop.context.deviceID)],
      sessions: "ended",
      hasOpenPhrase: false,
      newPhrase: "in_force",
    });
    expect(writes(setup)).toHaveLength(before + 1);
    expect([isListed(setup, tablet), isListed(setup, laptop)]).toEqual([false, false]);
    expect(await openWith(setup, shown[0]!)).toBe("from the tablet");
    expect(await openWith(setup, other.recoveryPhrase)).toBe("phrase_refused");
  });

  it("shows the account service the new entry", async () => {
    const setup = await setUpPhrase(kind);
    await setup.change();
    expect(setup.connect).toHaveBeenCalledTimes(kind === "managed" ? 2 : 1);
  });
});

describe("what a phrase change needs", () => {
  it("asks again for a code that was wrong or used", async () => {
    const setup = await setUpPhrase();
    const { server, change, askForCredentials, credentials } = setup;
    askForCredentials.mockResolvedValueOnce({ ...credentials, code: "654321" });
    server.intercept("writeState", async (send) => {
      expect(await send()).toEqual({ ok: false, errorCode: "totp_invalid_code" });
      return { ok: false, errorCode: "totp_invalid_code" };
    });
    server.intercept("writeState", async () => ({ ok: false, errorCode: "totp_replayed" }));
    expect(await change()).toMatchObject({ newPhrase: "in_force" });
    expect(askForCredentials.mock.calls.map(([{ problem }]) => problem)).toEqual([
      null,
      "totp_invalid_code",
      "totp_replayed",
    ]);
  });

  it("asks again when the permission of the cloud is too old, and gets a new one", async () => {
    const setup = await setUpPhrase("managed");
    const { server, change, askForCredentials, permissions, shown } = setup;
    server.intercept("writeState", async (send) => {
      permissions.length = 0;
      return send();
    });
    expect(await change()).toMatchObject({ newPhrase: "in_force" });
    expect(askForCredentials.mock.calls.map(([{ problem }]) => problem)).toEqual([
      null,
      "permission_expired",
    ]);
    expect(shown).toHaveLength(1);
  });

  it("sends the cloud's permission and never the password", async () => {
    const setup = await setUpPhrase("managed");
    await setup.change();
    expect(writes(setup).at(-1)!.authorization).toEqual({ permission: expect.any(String) });
    expect(JSON.stringify(setup.server.requests)).not.toContain(
      setup.credentials.currentPassword,
    );
  });

  it("ends with a refusal that no other password changes", async () => {
    const setup = await setUpPhrase();
    const refusal = { ok: false, errorCode: "rate_limited", retryAfterSeconds: 30 } as const;
    setup.input.authorizePhraseChange.mockResolvedValueOnce(refusal);
    expect(await setup.change()).toEqual({
      ...refusal,
      newPhrase: "not_in_force",
      phraseNews: null,
    });
    expect(setup.askForCredentials).toHaveBeenCalledTimes(1);
  });

  it.each(["showNewPhrase", "askForCredentials"] as const)(
    "sends nothing when the screen is left at %s",
    async (step) => {
      const setup = await setUpPhrase();
      const before = writes(setup).length;
      const question = setup[step] as jest.Mock<Promise<unknown>, [unknown]>;
      const answer = question.getMockImplementation()!;
      question.mockImplementationOnce(async (input) => {
        const given = await answer(input);
        setup.screen.isOpen = false;
        return given;
      });
      expect(await setup.change()).toMatchObject({ ok: false, newPhrase: "not_in_force" });
      expect(writes(setup)).toHaveLength(before);
      expect(setup.input.authorizePhraseChange).not.toHaveBeenCalled();
    },
  );

  it("keeps nothing of the phrase or the password, and sends no phrase", async () => {
    const setup = await setUpPhrase();
    const { keyStore, storage } = setup.phone.context.stores;
    const kept: unknown[] = [];
    const log = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      jest.spyOn(console, level).mockImplementation(() => undefined),
    );
    for (const store of [keyStore, storage, setup.input.secretStore] as Record<string, unknown>[]) {
      for (const [name, method] of Object.entries(store)) {
        if (typeof method === "function" && !name.startsWith("read")) {
          jest.spyOn(store as never, name as never).mockImplementation(((...input: unknown[]) => {
            kept.push(input);
            return (method as (...all: unknown[]) => unknown).apply(store, input);
          }) as never);
        }
      }
    }
    await leaveWaiting(setup);
    await setup.change();
    expect(kept.length).toBeGreaterThan(3);
    const written = JSON.stringify(kept);
    expect(written).not.toContain(setup.shown[0]);
    expect(written).not.toContain(setup.credentials.currentPassword);
    expect(JSON.stringify(setup.server.requests)).not.toContain(setup.shown[0]);
    expect(log.flatMap(({ mock }) => mock.calls)).toEqual([]);
  });

  it("asks about a backup that does not open before a phrase is shown", async () => {
    const setup = await setUpPhrase();
    damage(setup);
    expect(await setup.change()).toEqual({ ok: false, errorCode: "phrase_change_declined" });
    expect(setup.shown).toEqual([]);
    setup.askAboutCopy.mockResolvedValue(true);
    expect(await setup.change()).toMatchObject({ newPhrase: "in_force", usedOwnDiary: true });
    expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
  });

  it("shows no phrase for which the list has no place", async () => {
    const setup = await setUpPhrase();
    jest.replaceProperty(registry, "MAX_REGISTRY_ENTRIES", 2 as never);
    expect(await setup.change()).toEqual({ ok: false, errorCode: "device_list_full" });
    expect(setup.shown).toEqual([]);
  });

  it("does not call the list full on the word of the server alone", async () => {
    const setup = await setUpPhrase();
    setup.server.intercept("writeState", async () => ({ ok: false, errorCode: "registry_full" }));
    expect(await setup.change()).toMatchObject({ ok: false, errorCode: "generic" });
  });

  it("offers the change with a removal only where it can be asked for", async () => {
    const setup = await setUpPhrase();
    await setPhraseOnTablet(setup);
    const { input, tablet, askAboutCopy } = setup;
    const askAboutRemoval = jest
      .fn()
      .mockResolvedValueOnce({ stays: {}, phrase: "change_now" })
      .mockResolvedValueOnce(null);
    const { deviceID } = tablet.context;
    await runStateRemoval({ ...input, deviceID, now: NOW, askAboutRemoval, askAboutCopy });
    expect(askAboutRemoval.mock.calls).toMatchObject([
      [{ canChangeNow: false, problem: null }],
      [{ canChangeNow: false, problem: "phrase_unanswered" }],
    ]);
    expect(setup.shown).toEqual([]);
  });
});

describe("the devices that a gone one let in", () => {
  /** The tablet is gone, and the laptop that came with its phrase has stayed. */
  async function leaveLaptop() {
    const setup = await setUpPhrase();
    const laptop = await letLaptopIn(setup);
    const { deviceID } = laptop.context;
    setup.askAboutRemoval.mockResolvedValueOnce({
      stays: { [deviceID]: true },
      phrase: "change_later",
    });
    expect(await setup.remove()).toMatchObject({ ok: true, hasOpenPhrase: true });
    return { setup, laptop, deviceID };
  }

  it("are judged once more where the change is sent, whatever its caller forgot", async () => {
    const { setup, deviceID } = await leaveLaptop();
    const before = writes(setup).length;
    const recovery = deriveRecoveryKeys(createRecoveryPhrase());
    const send = async (stays: Record<string, boolean>) => {
      const opened = await engine.openRemoval(setup.phone.context);
      const { opened: found } = opened as Extract<typeof opened, { status: "opened" }>;
      return engine.sendPhraseChange(setup.phone.context, found, {
        agreed: null,
        readSnapshot: async () => new Uint8Array(1),
        maxBlobBytes: 1 << 20,
        stays,
        phraseStep: { recovery, authorization: setup.credentials },
      });
    };
    expect(await send({})).toEqual({
      status: "answer_refused",
      problem: "devices_unanswered",
    });
    const { length } = setup.server.state.entries;
    const limit = jest.replaceProperty(registry, "MAX_REGISTRY_ENTRIES", length as never);
    expect(await send({ [deviceID]: false })).toEqual({
      status: "not_built",
      reason: "chain_full",
    });
    limit.restore();
    damage(setup);
    expect(await send({ [deviceID]: false })).toEqual({ status: "ask_about_copy" });
    expect(writes(setup)).toHaveLength(before);
  });

  it("are asked about first, and leave with the change", async () => {
    const { setup, laptop, deviceID } = await leaveLaptop();
    const { askBeforePhraseChange, change, shown } = setup;
    askBeforePhraseChange.mockImplementationOnce(async (question) => {
      expect(question).toMatchObject({ letIn: [{ deviceID }], needsRemoval: false, problem: null });
      expect(shown).toEqual([]);
      return { stays: {} };
    });
    const before = writes(setup).length;
    expect(await change()).toMatchObject({
      status: "phrase_changed",
      removed: [nameOf(deviceID)],
      hasOpenPhrase: false,
    });
    expect(askBeforePhraseChange.mock.calls[1]).toMatchObject([{ problem: "devices_unanswered" }]);
    expect(writes(setup)).toHaveLength(before + 1);
    expect(isListed(setup, laptop)).toBe(false);
    expect(await openWith(setup, other.recoveryPhrase)).toBe("phrase_refused");
  });

  it("are asked about again when the list changed while the question was open", async () => {
    const { setup, laptop } = await leaveLaptop();
    const { server, askBeforePhraseChange } = setup;
    askBeforePhraseChange.mockImplementationOnce(async ({ letIn }) => {
      const { device: signer, registry: list, epochKey } = await read(laptop);
      const { deviceID } = signer;
      const renaming = { signer, deviceID, label: "Another name", epochKey: epochKey! };
      const entry = built(renameDevice({ registry: list, ...renaming }));
      await writeEntry(server, entry, signer);
      return { stays: Object.fromEntries(letIn.map((one) => [one.deviceID, false])) };
    });
    expect(await setup.change()).toMatchObject({ newPhrase: "in_force" });
    expect(askBeforePhraseChange.mock.calls.map(([{ problem }]) => problem)).toEqual([
      null,
      "list_changed",
    ]);
  });

  it("stay where the person says so, and a no changes nothing", async () => {
    const { setup, laptop, deviceID } = await leaveLaptop();
    const before = writes(setup).length;
    setup.askBeforePhraseChange.mockResolvedValueOnce(null);
    expect(await setup.change()).toMatchObject({ errorCode: "phrase_change_declined" });
    expect(writes(setup)).toHaveLength(before);
    setup.askBeforePhraseChange.mockResolvedValueOnce({ stays: { [deviceID]: true } });
    expect(await setup.change()).toMatchObject({ removed: [], newPhrase: "in_force" });
    expect(isListed(setup, laptop)).toBe(true);
    expect(await textOf(laptop)).toBe(await textOf(setup.phone));
  });

  it("are the only way to a new phrase when the list is nearly full", async () => {
    const { setup, deviceID } = await leaveLaptop();
    const build = questions.buildPhraseChangeQuestion;
    jest
      .spyOn(questions, "buildPhraseChangeQuestion")
      .mockImplementation((...input) => ({ ...build(...input), needsRemoval: true }));
    setup.askBeforePhraseChange.mockResolvedValueOnce({ stays: { [deviceID]: false } });
    expect(await setup.change()).toMatchObject({ newPhrase: "in_force" });
    const known = newestHash(setup);
    // Until the person has seen it, the change that was made is the answer.
    expect(await setup.change()).toMatchObject({ status: "phrase_changed", newPhrase: null });
    expect(await keepStatePhraseNews(setup.input, { known, attempt: known })).toBe(true);
    expect(await setup.change()).toEqual({ ok: false, errorCode: "phrase_needs_removal" });
    expect(setup.shown).toHaveLength(1);
  });
});

describe("a phrase change that was interrupted", () => {
  /** The phrase shown first is set by the same entry, and no other one is shown. */
  async function finishes(setup: PhraseSetup, before: number) {
    const [first] = writes(setup).slice(before);
    setup.screen.isOpen = true;
    expect(await setup.change()).toMatchObject({
      ok: true,
      status: "phrase_changed",
      newPhrase: null,
      phraseNews: { status: "new_in_force" },
    });
    expect(setup.shown).toHaveLength(1);
    const bodies = writes(setup)
      .slice(before)
      .map(({ entries }) => entries[0]!.body);
    expect(new Set(bodies)).toEqual(new Set([first!.entries[0]!.body]));
    expect(epochOf(setup)).toBe(2);
    expect(await openWith(setup, setup.shown[0]!)).toBe("first");
    expect(await openWith(setup, own.recoveryPhrase)).toBe("phrase_refused");
    expect(await loadDeviceRegistry(setup.input)).toMatchObject({
      pendingEntry: null,
      anchor: { trust: { pending: null } },
    });
  }

  it("before it is noted sends nothing, and the earlier phrase stays", async () => {
    const setup = await setUpPhrase();
    const before = writes(setup).length;
    const { storage } = setup.phone.context.stores;
    jest.spyOn(storage, "writePhraseNote").mockRejectedValue(new Error("disk full"));
    const savePending = jest.spyOn(storage, "writePendingRegistryEntry");
    expect(await setup.change()).toMatchObject({ ok: false, newPhrase: "not_in_force" });
    expect(savePending).not.toHaveBeenCalled();
    expect(writes(setup)).toHaveLength(before);
    expect(await openWith(setup, own.recoveryPhrase)).toBe("first");
  });

  it("says that it cannot tell while the list on the phone cannot be read", async () => {
    const setup = await setUpPhrase();
    const { storage } = setup.phone.context.stores;
    setup.askForCredentials.mockImplementationOnce(async () => {
      jest.spyOn(storage, "readDeviceRegistryEntries").mockRejectedValue(new Error("disk"));
      return setup.credentials;
    });
    expect(await setup.change()).toMatchObject({
      ok: false,
      newPhrase: "unknown",
      phraseNews: null,
    });
  });

  it("before the entry is stored says that the earlier phrase stays, also later", async () => {
    const setup = await setUpPhrase();
    const before = writes(setup).length;
    jest
      .spyOn(setup.phone.context.stores.storage, "writePendingRegistryEntry")
      .mockRejectedValueOnce(new Error("disk full"));
    const notChanged = { phraseNews: { status: "not_changed" } };
    expect(await setup.change()).toMatchObject({
      ok: false,
      newPhrase: "not_in_force",
      ...notChanged,
    });
    expect(await devicesOf(setup)).toMatchObject(notChanged);
    expect(writes(setup)).toHaveLength(before);
    expect(await openWith(setup, own.recoveryPhrase)).toBe("first");
    expect(await openWith(setup, setup.shown[0]!)).toBe("phrase_refused");
  });

  it("while both requests are lost keeps both phrases, and is finished with the new one", async () => {
    const setup = await setUpPhrase();
    const before = writes(setup).length;
    const undecided = { phraseNews: { status: "undecided" } };
    expect(await leaveWaiting(setup)).toEqual({
      ok: false,
      errorCode: "network_failed",
      newPhrase: "unknown",
      ...undecided,
    });
    expect(await devicesOf(setup)).toMatchObject({ ...undecided, waitingRemoval: [] });
    expect(await openWith(setup, own.recoveryPhrase)).toBe("first");

    setup.askForCredentials
      .mockResolvedValueOnce(setup.credentials)
      .mockResolvedValueOnce({ ...setup.credentials, recoveryPhrase: "no words" })
      .mockResolvedValueOnce({ ...setup.credentials, recoveryPhrase: own.recoveryPhrase });
    await finishes(setup, before);
    expect(setup.askForCredentials.mock.calls).toEqual(
      [null, "phrase_wrong", "phrase_wrong", "phrase_wrong"].map((problem) => [
        { needsNewPhrase: true, removes: [], leavesUnfinished: true, problem },
      ]),
    );
    expect(setup.askBeforePhraseChange).not.toHaveBeenCalled();
  });

  it("before the request sends the stored entry", async () => {
    const setup = await setUpPhrase();
    const before = writes(setup).length;
    setup.server.intercept("writeState", async () => {
      setup.screen.isOpen = false;
      return LOST;
    });
    expect(await setup.change()).toMatchObject({ ok: false, newPhrase: "unknown" });
    await finishes(setup, before);
  });

  it("while the answer is lost finds the entry in the list", async () => {
    const setup = await setUpPhrase();
    const before = writes(setup).length;
    setup.server.intercept("writeState", lostAnswer);
    expect(await setup.change()).toMatchObject({ ok: true, newPhrase: "in_force" });
    expect(writes(setup)).toHaveLength(before + 1);
  });

  it("before a removal does not end the run while that removal waits", async () => {
    const setup = await setUpPhrase();
    expect(await setup.change()).toMatchObject({ newPhrase: "in_force" });
    await leaveWaiting(setup, setup.remove);
    expect(isListed(setup, setup.tablet)).toBe(true);
    // The person has not been told of the first change, which would end this run.
    expect(await setup.change()).toMatchObject({
      status: "phrase_changed",
      removed: [nameOf(setup.tablet.context.deviceID)],
      newPhrase: null,
    });
    expect(isListed(setup, setup.tablet)).toBe(false);
  });

  it("while the request is lost sends it again without another question", async () => {
    const setup = await setUpPhrase("managed");
    setup.server.intercept("writeState", lostRequest);
    expect(await setup.change()).toMatchObject({ ok: true, newPhrase: "in_force" });
    expect(setup.askForCredentials).toHaveBeenCalledTimes(1);
  });

  it("after the server stored it says so at the next start, and sets no third phrase", async () => {
    const setup = await setUpPhrase();
    const before = writes(setup).length;
    setup.server.intercept("writeState", async (send) => {
      await send();
      setup.screen.isOpen = false;
      return LOST;
    });
    expect(await setup.change()).toMatchObject({ ok: false, newPhrase: "unknown" });
    setup.askForCredentials.mockClear();
    setup.screen.isOpen = true;
    expect(await devicesOf(setup)).toMatchObject({ phraseNews: { status: "new_in_force" } });
    await finishes(setup, before);
    expect(setup.askForCredentials).not.toHaveBeenCalled();
    expect(writes(setup)).toHaveLength(before + 1);
  });

  it("is known at the next opening from this device alone, until its end was told", async () => {
    const setup = await setUpPhrase();
    // No client is passed, so that no server can be asked.
    const { keyStore, storage, secretStore } = setup.input;
    const known = () => readKnownPhraseNews({ keyStore, storage, secretStore });
    expect(await known()).toBeNull();
    await leaveWaiting(setup);
    expect(await known()).toEqual({ status: "undecided" });

    // New sync keys whose storing left the earlier device keys behind: another account.
    const { record } = createSyncSecretsRecord("Phone", NOW);
    const newKeys = { ...secretStore, readSyncSecrets: async () => record };
    expect(await readKnownPhraseNews({ keyStore, storage, secretStore: newKeys })).toBeNull();

    const recoveryPhrase = setup.shown[0]!;
    setup.askForCredentials.mockResolvedValueOnce({ ...setup.credentials, recoveryPhrase });
    expect(await setup.change()).toMatchObject({ phraseNews: { status: "new_in_force" } });
    const news = await known();
    expect(news).toMatchObject({ status: "new_in_force" });
    const { told } = news as unknown as { told: ToldPhrase };
    expect(await keepStatePhraseNews({ keyStore, storage }, told)).toBe(true);
    expect(await known()).toBeNull();
  });

  it("stays undecided without an answer from the server and without its note", async () => {
    const setup = await setUpPhrase();
    const { phraseNews } = await setup.change();
    const { told } = phraseNews as unknown as { told: ToldPhrase };
    expect(await keepStatePhraseNews(setup.input, told)).toBe(true);
    expect(await leaveWaiting(setup)).toMatchObject({ ok: false, newPhrase: "unknown" });
    jest.spyOn(setup.input.storage, "readPhraseNote").mockResolvedValue(null);
    setup.server.intercept("getRegistry", lostRequest);
    expect(await runStateDevices(setup.input)).toMatchObject({
      isCurrentList: false,
      phraseNews: { status: "undecided" },
    });
  });

  it("goes out first when a removal is asked for, with its own phrase", async () => {
    const setup = await setUpPhrase();
    await leaveWaiting(setup);
    const { input, tablet, askAboutRemoval, askAboutCopy } = setup;
    const { deviceID } = tablet.context;
    const removal = { ...input, deviceID, now: NOW, askAboutRemoval, askAboutCopy };
    expect(await runStateRemoval(removal)).toEqual({
      ok: false,
      errorCode: "phrase_change_waiting",
      newPhrase: null,
      phraseNews: { status: "undecided" },
    });
    expect(await setup.removeWithPhrase()).toMatchObject({ ok: true, status: "removed" });
    expect(isListed(setup, tablet)).toBe(false);
    // The phrase of the first change, and then the one that went with the removal.
    expect(setup.shown).toHaveLength(2);
    expect(epochOf(setup)).toBe(3);
    expect(await openWith(setup, setup.shown[1]!)).toBe("first");
    expect(await openWith(setup, setup.shown[0]!)).toBe("phrase_refused");
  });

  it("asks for a third phrase after it arrived with a lost answer", async () => {
    const setup = await setUpPhrase();
    const { askForCredentials, credentials } = setup;
    await leaveWaiting(setup);
    askForCredentials.mockResolvedValueOnce({ ...credentials, recoveryPhrase: "not it" });
    setup.server.intercept("writeState", lostAnswer);
    expect(await setup.removeWithPhrase()).toMatchObject({
      ok: true,
      status: "removed",
      newPhrase: "in_force",
    });
    expect(setup.shown).toHaveLength(2);
    expect(
      askForCredentials.mock.calls.map(([{ needsNewPhrase, problem }]) => [needsNewPhrase, problem]),
    ).toEqual([
      [true, null],
      [true, "phrase_wrong"],
      [false, null],
    ]);
    expect(await openWith(setup, setup.shown[1]!)).toBe("first");
    expect(await openWith(setup, setup.shown[0]!)).toBe("phrase_refused");
  });

  it("leaves nothing for the next change when it lost its place while it was typed", async () => {
    const setup = await setUpPhrase();
    const { askForCredentials, credentials, shown } = setup;
    await leaveWaiting(setup);
    askForCredentials.mockImplementationOnce(async () => {
      await saveAs(setup.tablet, "stored in between");
      return { ...credentials, recoveryPhrase: shown[0]! };
    });
    expect(await setup.removeWithPhrase()).toMatchObject({
      status: "removed",
      newPhrase: "in_force",
    });
    expect(shown).toHaveLength(2);
    expect(askForCredentials.mock.calls.map(([question]) => question)).toEqual([
      { needsNewPhrase: true, removes: [], leavesUnfinished: true, problem: null },
      { needsNewPhrase: false, removes: [], leavesUnfinished: false, problem: null },
    ]);
    expect(await openWith(setup, shown[1]!)).toBe("stored in between");
    expect(await openWith(setup, shown[0]!)).toBe("phrase_refused");
  });

  it("names the devices that it still takes out", async () => {
    const setup = await setUpPhrase();
    await setPhraseOnTablet(setup);
    await leaveWaiting(setup, setup.removeWithPhrase);
    const { deviceID } = setup.tablet.context;
    expect(await devicesOf(setup)).toMatchObject({
      phraseNews: { status: "undecided" },
      waitingRemoval: [{ deviceID }],
    });
    expect(await setup.removeWithPhrase()).toMatchObject({ ok: true, status: "removed" });
    expect(setup.askForCredentials.mock.calls).toMatchObject([
      [{ needsNewPhrase: true, removes: [{ deviceID }], leavesUnfinished: true, problem: null }],
    ]);
    expect(setup.shown).toHaveLength(1);
  });

  describe("and is given up", () => {
    it("by the next backup, only after a yes", async () => {
      const setup = await setUpPhrase();
      const before = writes(setup).length;
      await leaveWaiting(setup);
      const waiting = { ok: false, errorCode: "phrase_change_waiting" };
      const { blob } = setup.server.state;
      expect(await upload(setup)).toEqual(waiting);
      const confirm = jest.fn<Promise<boolean>, [unknown]>().mockResolvedValueOnce("yes" as never);
      expect(await upload(setup, confirm)).toEqual(waiting);
      expect(setup.server.state.blob).toBe(blob);

      confirm.mockResolvedValueOnce(true);
      expect(await upload(setup, confirm)).toMatchObject({
        ok: true,
        phraseNews: { status: "not_changed" },
      });
      const asked = [{ removes: [], isStartOver: false }];
      expect(confirm.mock.calls).toEqual([asked, asked]);
      expect(epochOf(setup)).toBe(1);
      expect(await loadDeviceRegistry(setup.input)).toMatchObject({
        anchor: { trust: { pending: null } },
      });
      // The request can still be on its way: it has lost its place.
      const [late] = writes(setup).slice(before);
      expect(await setup.server.api.writeState("session", late!)).toMatchObject({ ok: false });
      expect(await openWith(setup, own.recoveryPhrase)).toContain("2026-03-01");
      expect(await openWith(setup, setup.shown[0]!)).toBe("phrase_refused");
    });

    it("and told again when a server that lies puts it into the list after all", async () => {
      const setup = await setUpPhrase();
      await leaveWaiting(setup);
      const [entry] = writes(setup).at(-1)!.entries;
      const confirm = jest.fn<Promise<boolean>, [unknown]>().mockResolvedValue(true);
      const given = await upload(setup, confirm);
      expect(given).toMatchObject({
        phraseNews: { status: "not_changed", canStillArrive: true },
      });
      const { phraseNews } = given as { phraseNews: { told: ToldPhrase } };
      expect(await keepStatePhraseNews(setup.input, phraseNews.told)).toBe(true);
      expect(await devicesOf(setup)).toMatchObject({ phraseNews: null });

      setup.server.state.entries.push(entry!);
      expect(await devicesOf(setup)).toMatchObject({
        phraseNews: { status: "new_in_force", isLastShown: true, canStillArrive: false },
      });
    });

    it("after a wrong password too: a refusal is only the word of the server", async () => {
      const setup = await setUpPhrase();
      setup.askForCredentials
        .mockResolvedValueOnce({ ...setup.credentials, currentPassword: "wrong" })
        .mockResolvedValueOnce(null);
      expect(await setup.change()).toEqual({
        ok: false,
        errorCode: "phrase_change_declined",
        newPhrase: "unknown",
        phraseNews: { status: "undecided" },
      });
      const confirm = jest.fn<Promise<boolean>, [unknown]>().mockResolvedValue(true);
      expect(await upload(setup, confirm)).toMatchObject({
        phraseNews: { status: "not_changed" },
      });
    });

    it("leaves the phrase of the change before it in force, and says so", async () => {
      const setup = await setUpPhrase();
      await setup.change();
      const { input, tablet, askAboutCopy, shown } = setup;
      const { deviceID } = tablet.context;
      const askAboutRemoval = jest.fn(async (_: unknown) => null);
      await runStateRemoval({ ...input, deviceID, now: NOW, askAboutRemoval, askAboutCopy });
      expect(askAboutRemoval.mock.calls).toMatchObject([
        [{ news: { status: "new_in_force", isLastShown: true } }],
      ]);

      await leaveWaiting(setup, setup.removeWithPhrase);
      const confirm = jest.fn<Promise<boolean>, [unknown]>().mockResolvedValue(true);
      expect(await upload(setup, confirm)).toMatchObject({
        phraseNews: { status: "new_in_force", isLastShown: false },
      });
      expect(await openWith(setup, shown[0]!)).toContain("2026-03-01");
      expect(await openWith(setup, shown[1]!)).toBe("phrase_refused");
    });

    it("names the devices that stay with it", async () => {
      const setup = await setUpPhrase();
      await setPhraseOnTablet(setup);
      await leaveWaiting(setup, setup.removeWithPhrase);
      const confirm = jest.fn<Promise<boolean>, [unknown]>().mockResolvedValue(true);
      expect(await upload(setup, confirm)).toMatchObject({ ok: true });
      const { deviceID } = setup.tablet.context;
      expect(confirm.mock.calls).toEqual([
        [{ removes: [expect.objectContaining({ deviceID })], isStartOver: false }],
      ]);
      expect(isListed(setup, setup.tablet)).toBe(true);
    });

    it("and still counts when it had arrived just before the backup", async () => {
      const setup = await setUpPhrase();
      await leaveWaiting(setup);
      const late = writes(setup).at(-1)!;
      const confirm = jest.fn<Promise<boolean>, [unknown]>(async () => {
        expect(await setup.server.api.writeState("session", late)).toMatchObject({ ok: true });
        return true;
      });
      expect(await upload(setup, confirm)).toMatchObject({
        ok: true,
        phraseNews: { status: "new_in_force" },
      });
      expect(await openWith(setup, setup.shown[0]!)).toContain("2026-03-01");
      expect(await openWith(setup, own.recoveryPhrase)).toBe("phrase_refused");
    });
  });

  it("is told by a restore too", async () => {
    const setup = await setUpPhrase();
    expect(await upload(setup)).toMatchObject({ ok: true, phraseNews: null });
    await leaveWaiting(setup);
    const restore = {
      ...setup.input,
      now: NOW,
      reminderScheduler: undefined,
      restoreOlderBackupGuard: undefined,
    };
    const undecided = { ok: true, phraseNews: { status: "undecided" } };
    expect(await runStateRestore(restore as never)).toMatchObject(undecided);
    // The waiting entry says it too, when the note is lost.
    jest.spyOn(setup.phone.context.stores.storage, "readPhraseNote").mockResolvedValue(null);
    expect(await runStateRestore(restore as never)).toMatchObject(undecided);
  });
});

describe("two devices that change the phrase at once", () => {
  const LOSES = {
    ok: false,
    errorCode: "phrase_changed_elsewhere",
    newPhrase: "not_in_force",
    phraseNews: { status: "changed_elsewhere", voidsOwnChange: false },
  };

  it("end with the first one, while the other is still typing the password", async () => {
    const setup = await setUpPhrase();
    const { askForCredentials, credentials, tablet } = setup;
    askForCredentials.mockImplementationOnce(async () => {
      await setPhraseOnTablet(setup);
      return credentials;
    });
    const before = writes(setup).length;
    expect(await setup.change()).toMatchObject({
      ...LOSES,
      phraseNews: { ...LOSES.phraseNews, changedBy: [nameOf(tablet.context.deviceID)] },
    });
    expect(writes(setup)).toHaveLength(before + 1);
    expect(await openWith(setup, other.recoveryPhrase)).toBe("from the tablet");
    expect(await openWith(setup, setup.shown[0]!)).toBe("phrase_refused");
  });

  it("end with the first one, when both requests are on their way", async () => {
    const setup = await setUpPhrase();
    setup.server.intercept("writeState", async (send) => {
      await setPhraseOnTablet(setup);
      return send();
    });
    expect(await setup.change()).toMatchObject({
      ...LOSES,
      phraseNews: { ...LOSES.phraseNews, voidsOwnChange: true, canStillArrive: false },
    });
    expect(await openWith(setup, other.recoveryPhrase)).toBe("from the tablet");
    expect(await openWith(setup, setup.shown[0]!)).toBe("phrase_refused");
  });

  it("tell the one that comes later before it makes another phrase", async () => {
    const setup = await setUpPhrase();
    await setPhraseOnTablet(setup);
    setup.askBeforePhraseChange.mockResolvedValueOnce(null);
    expect(await setup.change()).toMatchObject({ errorCode: "phrase_change_declined" });
    expect(setup.askBeforePhraseChange.mock.calls).toMatchObject([
      [{ letIn: [], news: { status: "changed_elsewhere" } }],
    ]);
    const { input, askAboutCopy, showNewPhrase, askForCredentials } = setup;
    const phraseQuestions = { showNewPhrase, askForCredentials };
    const unasked = { askBeforePhraseChange: undefined, askAboutCopy, phraseQuestions };
    expect(await runStatePhraseChange({ ...input, now: NOW, ...unasked })).toMatchObject({
      errorCode: "phrase_change_declined",
    });
    expect(setup.shown).toEqual([]);
  });
});

it("keeps the phrase that was shown when the list changes before a removal goes out", async () => {
  const setup = await setUpPhrase("managed");
  const laptop = createPhone(setup.server, "laptop");
  setup.askForCredentials.mockImplementationOnce(async () => {
    await joinWithPhrase(laptop, setup.server, FIRST_PHRASE);
    return setup.credentials;
  });
  expect(await setup.removeWithPhrase()).toMatchObject({
    ok: true,
    status: "removed",
    newPhrase: "in_force",
  });
  expect(setup.shown).toHaveLength(1);
  expect(isListed(setup, laptop)).toBe(true);
});

it("keeps the package of a phone that still holds the old list away from the new one", async () => {
  const setup = await setUpPhrase();
  const { server, tablet, change, shown } = setup;
  const stale = (await read(tablet)) as Parameters<typeof sendOwnPackage>[1];
  await change();
  const { recoveryPackage } = server.state;
  expect(await sendOwnPackage(tablet.context, stale)).toEqual({
    ok: false,
    errorCode: "registry_conflict",
  });
  expect(server.state.recoveryPackage).toBe(recoveryPackage);
  expect(await openWith(setup, shown[0]!)).toBe("first");
});

it("never finishes a waiting phrase change without its phrase", async () => {
  const setup = await setUpPhrase();
  await leaveWaiting(setup);
  const opened = await engine.openRemoval(setup.phone.context);
  const { waiting } = (opened as Extract<typeof opened, { status: "opened" }>).opened;
  const { opened: found } = opened as Extract<typeof opened, { status: "opened" }>;
  const sending = {
    agreed: null,
    readSnapshot: async () => new Uint8Array(1),
    maxBlobBytes: 1 << 20,
  };
  const before = writes(setup).length;
  const finish = (phraseStep?: engine.PhraseStep) =>
    engine.finishWaitingChange(
      setup.phone.context,
      { ...found, waiting: waiting! },
      { ...sending, ...(phraseStep && { phraseStep }) },
    );
  const needed = { status: "phrase_step_needed" };
  expect(await finish()).toEqual(needed);
  const step = { recovery: FIRST_PHRASE, authorization: setup.credentials };
  expect(await finish(step)).toEqual(needed);
  const another = { ...sending, stays: {}, phraseStep: { ...step, recovery: OTHER_PHRASE } };
  expect(await engine.sendPhraseChange(setup.phone.context, found, another)).toEqual({
    status: "change_waiting",
  });
  expect(writes(setup)).toHaveLength(before);
});
