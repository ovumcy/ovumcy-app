import {
  type BuiltEntry,
  changePhrase,
  removeDevices,
  renameDevice,
} from "../security/protocol-v2-registry-builder";
import { NO_REGISTRY_TRUST } from "../security/registry-trust-record";
import {
  built,
  keysNamed,
  otherPhrase,
  phone,
  phrase,
  tablet,
  twoDevices,
} from "../test/registry-fixture";
import { lostRequest } from "../test/sync-state-server";
import {
  damage,
  NOW,
  type PhraseSetup,
  setPhraseOnTablet,
  setUpPhrase,
} from "../test/state-run-fixture";
import { clearDeviceRegistry } from "./device-registry-clear";
import { readPhraseNote, updatePhraseNote } from "./phrase-note";
import type { PhraseNote } from "./sync-contract";
import { findPhraseNews } from "./sync-state-phrase-news";
import { keepStatePhraseNews, runStateDevices } from "./sync-state-remove-run";
import { runStateUpload } from "./sync-state-run";
import { advanceSyncWipeEpoch, readSyncWipeEpoch } from "./sync-wipe-epoch";

const { first, second } = twoDevices();
const hashOf = ({ registry }: BuiltEntry) => registry.newest.hash;
const change = (
  { registry, epochKey }: BuiltEntry,
  signer: typeof phone,
  newPhrase: typeof phrase,
) => built(changePhrase({ registry, signer, epochKey, newPhrase }));
const remove = ({ registry, epochKey }: BuiltEntry, signer: typeof phone, deviceID: string) =>
  built(removeDevices({ registry, signer, deviceIDs: [deviceID], epochKey }));

/** What the phone is told for this list. */
const newsFor = (
  { registry, epochKey }: BuiltEntry,
  note: Partial<PhraseNote>,
  waiting: BuiltEntry | null = null,
  pendingHash: string | null = null,
) =>
  findPhraseNews(
    {
      registry,
      device: phone,
      trust: {
        ...NO_REGISTRY_TRUST,
        epochKey,
        pending: pendingHash === null ? null : ({ hash: pendingHash } as never),
      },
    },
    { ...nothing, ...note },
    waiting,
  );
const nothing: PhraseNote = { known: null, attempt: null, follows: null };
const nameOf = ({ deviceID }: typeof phone) => ({ deviceID, name: expect.any(String) });

afterEach(() => jest.restoreAllMocks());

describe("a list that this device began", () => {
  const known = "cd".repeat(32);
  const attempt = "ab".repeat(32);

  it("is told of where the person last knew the phrase of another list", () => {
    const news = { status: "new_in_force", told: { known: hashOf(first), attempt: null } };
    expect(newsFor(second, { known })).toMatchObject({
      ...news,
      isLastShown: true,
      isStartOver: true,
    });
    // Something was shown after the start-over that landed: that opens nothing.
    expect(newsFor(second, { known, attempt })).toMatchObject({
      status: "new_in_force",
      isLastShown: false,
      isStartOver: true,
    });
  });

  it("is no news where nothing says what the person knew, nor on another device", () => {
    expect(newsFor(second, {})).toBeNull();
    const { registry, epochKey } = second;
    const trust = { ...NO_REGISTRY_TRUST, epochKey };
    const note = { ...nothing, known };
    expect(findPhraseNews({ registry, device: tablet, trust }, note, null)).toBeNull();
  });
});

describe("what is told about the phrase", () => {
  const byTablet = change(second, tablet, otherPhrase);
  const byPhone = change(byTablet, phone, keysNamed("third phrase"));

  it("is nothing for the phrase that the person knows", () => {
    expect(newsFor(second, nothing)).toBeNull();
    expect(newsFor(byTablet, { known: hashOf(byTablet), attempt: null })).toBeNull();
    expect(newsFor(second, { known: hashOf(first), attempt: null })).toBeNull();
  });

  it("names every device that changed it since then", () => {
    const again = change(byTablet, tablet, keysNamed("third phrase"));
    expect(newsFor(again, nothing)).toEqual({
      status: "changed_elsewhere",
      changedBy: [nameOf(tablet), nameOf(tablet)],
      voidsOwnChange: false,
      canStillArrive: false,
      told: { known: hashOf(again), attempt: null },
    });
    expect(newsFor(again, { known: hashOf(byTablet), attempt: null })).toMatchObject({
      changedBy: [nameOf(tablet)],
    });
  });

  it("goes back only to the last change that this device made", () => {
    expect(newsFor(byPhone, nothing)).toEqual({
      status: "new_in_force",
      isLastShown: true,
      canStillArrive: false,
      told: { known: hashOf(byPhone), attempt: null },
    });
    const after = change(byPhone, tablet, keysNamed("fourth phrase"));
    expect(newsFor(after, nothing)).toMatchObject({ changedBy: [nameOf(tablet)] });
  });

  it("leaves out the name of a device that is gone", () => {
    expect(newsFor(remove(byTablet, phone, tablet.deviceID), nothing)).toMatchObject({
      status: "changed_elsewhere",
      changedBy: [null],
    });
  });

  it("is open while a change can still arrive, also without its entry or its note", () => {
    const undecided = { status: "undecided" };
    const attempt = hashOf(byTablet);
    expect(newsFor(second, { known: null, attempt }, null, attempt)).toEqual(undecided);
    expect(newsFor(second, nothing, byTablet, attempt)).toEqual(undecided);
    const other = remove(second, phone, tablet.deviceID);
    expect(newsFor(second, nothing, other, hashOf(other))).toBeNull();
  });

  it("says that a change begun here came to nothing", () => {
    const attempt = "ab".repeat(32);
    expect(newsFor(second, { known: null, attempt })).toEqual({
      status: "not_changed",
      canStillArrive: false,
      told: { known: hashOf(first), attempt },
    });
    expect(newsFor(byTablet, { known: hashOf(byTablet), attempt })).toMatchObject({
      status: "not_changed",
    });
    expect(newsFor(byTablet, { known: null, attempt })).toMatchObject({
      status: "changed_elsewhere",
      voidsOwnChange: true,
    });
  });

  it("rules it out only once another entry has its place", () => {
    const attempt = "ab".repeat(32);
    const begun = { attempt, follows: hashOf(byTablet) };
    const free = { canStillArrive: true };
    expect(newsFor(byTablet, { ...begun, known: hashOf(byTablet) })).toMatchObject(free);
    expect(newsFor(byTablet, begun)).toMatchObject({ status: "changed_elsewhere", ...free });
    const after = remove(byTablet, phone, tablet.deviceID);
    expect(newsFor(after, { ...begun, known: hashOf(byTablet) })).toMatchObject({
      status: "not_changed",
      canStillArrive: false,
    });
  });

  it("does not take another change of the list for one of the phrase", () => {
    const { registry, epochKey } = second;
    const { deviceID } = tablet;
    const renaming = { registry, signer: tablet, deviceID, label: "Renamed", epochKey };
    expect(newsFor(built(renameDevice(renaming)), nothing)).toBeNull();
  });
});

describe("a change made on another device", () => {
  const devices = async ({ input }: PhraseSetup) => {
    const read = await runStateDevices(input);
    return (read as Extract<typeof read, { ok: true }>).phraseNews;
  };

  async function changeElsewhere() {
    const setup = await setUpPhrase();
    const { deviceID } = setup.tablet.context;
    const entry = await setPhraseOnTablet(setup);
    const told = { known: hashOf(entry), attempt: null };
    const news = {
      status: "changed_elsewhere" as const,
      changedBy: [{ deviceID, name: expect.any(String) }],
      voidsOwnChange: false,
      canStillArrive: false,
      told,
    };
    return { setup, news, told };
  }

  it("is told until the person has seen it, and once after that", async () => {
    const { setup, news, told } = await changeElsewhere();
    expect(await devices(setup)).toEqual(news);
    expect(await devices(setup)).toEqual(news);
    setup.server.intercept("getRegistry", lostRequest);
    expect(await runStateDevices(setup.input)).toMatchObject({
      isCurrentList: false,
      phraseNews: news,
    });
    expect(await keepStatePhraseNews(setup.input, told)).toBe(true);
    expect(await devices(setup)).toBeNull();
  });

  it("comes with an upload", async () => {
    const { setup, news } = await changeElsewhere();
    const uploadOverBackupGuard = { confirmUploadOverExistingBackup: async () => true };
    expect(
      await runStateUpload({ ...setup.input, now: NOW, uploadOverBackupGuard }),
    ).toMatchObject({ ok: true, phraseNews: news });
  });

  it("comes with a run that ends before anything is sent", async () => {
    const { setup, news } = await changeElsewhere();
    damage(setup);
    const removed = await setup.remove();
    expect(removed).toMatchObject({ ok: false, errorCode: "removal_declined", phraseNews: news });
  });

  it("is told once more when the note is lost or damaged", async () => {
    const { setup, news, told } = await changeElsewhere();
    const { storage } = setup.phone.context.stores;
    await devices(setup);
    await keepStatePhraseNews(setup.input, told);
    const read = jest.spyOn(storage, "readPhraseNote");
    for (const damaged of [null, {}, { known: 7, attempt: "x" }, { known: "AB".repeat(32) }]) {
      read.mockResolvedValueOnce(damaged as never);
      expect(await devices(setup)).toEqual(news);
    }
    read.mockRejectedValueOnce(new Error("disk"));
    expect(await devices(setup)).toEqual(news);
    expect(await devices(setup)).toBeNull();
  });

  it("is not kept as seen for another list, or when it cannot be stored", async () => {
    const { setup, news, told } = await changeElsewhere();
    await devices(setup);
    expect(await keepStatePhraseNews(setup.input, { known: "cd".repeat(32), attempt: null })).toBe(
      false,
    );
    const { storage } = setup.phone.context.stores;
    const write = jest.spyOn(storage, "writePhraseNote").mockRejectedValueOnce(new Error("full"));
    expect(await keepStatePhraseNews(setup.input, told)).toBe(false);
    expect(write).toHaveBeenCalledTimes(1);
    expect(await devices(setup)).toEqual(news);
  });

  it("does not hide a change that was begun here after it was shown", async () => {
    const { setup, told } = await changeElsewhere();
    await devices(setup);
    const { stores } = setup.phone.context;
    const begun = { attempt: "ab".repeat(32), follows: "cd".repeat(32) };
    await updatePhraseNote(stores, readSyncWipeEpoch(), (note) => ({ ...note, ...begun }));
    expect(await keepStatePhraseNews(setup.input, told)).toBe(true);
    expect(await readPhraseNote(stores)).toEqual({ known: told.known, ...begun });
    expect(await devices(setup)).toMatchObject({ status: "not_changed" });
  });
});

describe("the note beside the list", () => {
  const known = "12".repeat(32);

  async function keepNote() {
    const setup = await setUpPhrase();
    const { stores } = setup.phone.context;
    const note = { ...nothing, known };
    expect(await updatePhraseNote(stores, readSyncWipeEpoch(), () => note)).toBe(true);
    expect(await readPhraseNote(stores)).toEqual(note);
    return { setup, stores };
  }

  it("goes with the list", async () => {
    const { setup, stores } = await keepNote();
    await clearDeviceRegistry(setup.input.keyStore, setup.input.storage, "identity_gone");
    expect(await readPhraseNote(stores)).toEqual(nothing);
  });

  it("does not keep the list when it cannot be cleared itself", async () => {
    const { setup, stores } = await keepNote();
    jest.spyOn(stores.storage, "writePhraseNote").mockRejectedValue(new Error("disk"));
    const { keyStore, storage } = setup.input;
    expect(await clearDeviceRegistry(keyStore, storage, "identity_gone")).toBeNull();
    expect(await storage.readDeviceRegistryEntries()).toEqual([]);
  });

  it("is not written after a wipe", async () => {
    const { stores } = await keepNote();
    const before = readSyncWipeEpoch();
    advanceSyncWipeEpoch();
    expect(await updatePhraseNote(stores, before, () => nothing)).toBe(false);
    expect(await readPhraseNote(stores)).toEqual({ ...nothing, known });
  });
});
