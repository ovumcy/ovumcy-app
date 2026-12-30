import type { VerifiedRegistry } from "../security/protocol-v2-registry";
import {
  type BuiltEntry,
  changePhrase,
  joinRegistry,
  removeDevices,
} from "../security/protocol-v2-registry-builder";
import { findLetIn, readPhraseOrigin } from "../security/protocol-v2-registry-origins";
import { NO_REGISTRY_TRUST } from "../security/registry-trust-record";
import {
  built,
  deviceNamed,
  laptop,
  otherPhrase,
  phone,
  phrase,
  tablet,
  twoDevices,
} from "../test/registry-fixture";
import {
  buildPhraseChangeQuestion,
  buildRemovalQuestion,
  findOpenPhrase,
  judgePhraseChangeAnswer,
  judgeRemovalAnswer,
} from "./sync-state-removal-question";

const desktop = deviceNamed("desktop");
const thirdPhrase = deviceNamed("third phrase").keys;

const join = (
  { registry, epochKey }: BuiltEntry,
  device: typeof phone,
  recovery: typeof phrase,
) =>
  built(joinRegistry({ registry, device, label: "One", recovery, removeDeviceIDs: [], epochKey }));
const setPhrase = (
  { registry, epochKey }: BuiltEntry,
  signer: typeof phone,
  newPhrase: typeof phrase,
) => built(changePhrase({ registry, signer, epochKey, newPhrase }));
const remove = ({ registry, epochKey }: BuiltEntry, signer: typeof phone, deviceID: string) =>
  built(removeDevices({ registry, signer, deviceIDs: [deviceID], epochKey }));

const stateOf = ({ registry, epochKey }: BuiltEntry, ownPhraseEntry: string | null = null) => ({
  registry,
  device: phone,
  trust: { ...NO_REGISTRY_TRUST, epochKey, ownPhraseEntry },
});

const { second } = twoDevices();
/** The tablet set a phrase, the laptop came with it, set one too, and the desktop came with that. */
const family = join(
  setPhrase(join(setPhrase(second, tablet, otherPhrase), laptop, otherPhrase), laptop, thirdPhrase),
  desktop,
  thirdPhrase,
);

it("finds the devices that the removed one let in through another", () => {
  const { registry } = family;
  expect(findLetIn(registry, [tablet.deviceID])).toEqual([laptop.deviceID, desktop.deviceID]);
  expect(findLetIn(registry, [laptop.deviceID])).toEqual([desktop.deviceID]);
  expect(findLetIn(registry, [desktop.deviceID])).toEqual([]);
});

it("finds those of a device that is gone, whichever device is removed", () => {
  const { registry } = remove(family, phone, tablet.deviceID);
  expect(findLetIn(registry, [desktop.deviceID])).toEqual([laptop.deviceID]);
  expect(findLetIn(registry, [laptop.deviceID])).toEqual([desktop.deviceID]);
});

it("asks about the phrase of a device that may go too only when it goes", () => {
  const state = stateOf(family);
  const { deviceID } = tablet;
  expect(buildRemovalQuestion(state, deviceID, null)).toMatchObject({
    // The whole list in its own order, where the screen takes the numbers from.
    devices: state.registry.newest.body.devices.map(({ device_id: listed }) => ({
      deviceID: listed,
      isThisDevice: listed === phone.deviceID,
    })),
    letIn: [
      { deviceID: laptop.deviceID, letIn: { by: { deviceID }, how: "with_set_phrase" } },
      { deviceID: desktop.deviceID, letIn: { by: { deviceID: laptop.deviceID } } },
    ],
    phrase: { setBy: { deviceID: laptop.deviceID }, onlyWithoutDeviceID: laptop.deviceID },
  });
  const judge = (laptopStays: boolean) =>
    judgeRemovalAnswer(state, deviceID, {
      stays: { [laptop.deviceID]: laptopStays, [desktop.deviceID]: true },
      phrase: null,
    });
  expect(judge(true)).toMatchObject({ ok: true, deviceIDs: [deviceID] });
  expect(judge(false)).toEqual({ ok: false, problem: "phrase_unanswered" });
});

it("names the device whose signature let another one in", () => {
  const { registry, epochKey } = second;
  const [first, joined] = registry.entries;
  // Without the phrase no builder of this app lets a device in; the format has it.
  const signed = { ...joined!, body: { ...joined!.body, signer: phone.deviceID } };
  const state = stateOf({ ...second, epochKey, registry: { ...registry, entries: [first!, signed] } });
  expect(findLetIn(state.registry, [phone.deviceID])).toEqual([tablet.deviceID]);
  expect(buildRemovalQuestion(state, tablet.deviceID, null).device).toMatchObject({
    letIn: { by: { deviceID: phone.deviceID }, how: "added" },
  });
});

it("asks nothing where neither the device nor the phrase is concerned", () => {
  expect(buildRemovalQuestion(stateOf(second), tablet.deviceID, null)).toMatchObject({
    letIn: [],
    phrase: null,
  });
  const byThePhone = setPhrase(second, phone, otherPhrase);
  expect(buildRemovalQuestion(stateOf(byThePhone), tablet.deviceID, null).phrase).toBeNull();
});

it("closes the point for one phrase alone", () => {
  const gone = remove(setPhrase(second, tablet, otherPhrase), phone, tablet.deviceID);
  const { entryHash } = readPhraseOrigin(gone.registry);
  expect(findOpenPhrase(stateOf(gone))).toEqual({ entryHash });
  expect(findOpenPhrase(stateOf(gone, entryHash))).toBeNull();
  expect(findOpenPhrase(stateOf(gone, gone.registry.newest.hash))).toEqual({ entryHash });
});

/** Only the number of entries counts here. */
function lengthen(change: BuiltEntry, length: number) {
  const { registry } = change;
  const more = Array(length - registry.entries.length).fill(registry.newest);
  const long = { ...registry, entries: [...registry.entries, ...more] } as VerifiedRegistry;
  return { ...stateOf(change), registry: long };
}

it("takes a new phrase with the removal only where it can be shown", () => {
  const state = stateOf(setPhrase(second, tablet, otherPhrase));
  const answer = { stays: {}, phrase: "change_now" as const };
  const { deviceID } = tablet;
  expect(judgeRemovalAnswer(state, deviceID, answer)).toEqual({
    ok: false,
    problem: "phrase_unanswered",
  });
  const changed = { ok: true, deviceIDs: [deviceID], changesPhrase: true, ownPhraseEntry: null };
  expect(judgeRemovalAnswer(state, deviceID, answer, true)).toMatchObject(changed);
  // Also where nothing is asked about the phrase, and in the last places.
  expect(judgeRemovalAnswer(stateOf(second), deviceID, answer, true)).toMatchObject(changed);
  expect(
    judgeRemovalAnswer(lengthen(second, 500), deviceID, answer, true),
  ).toMatchObject(changed);
  expect(
    judgeRemovalAnswer(stateOf(second), deviceID, { stays: {}, phrase: null }, true),
  ).toMatchObject({ ok: true, changesPhrase: false });
});

it("asks before a new phrase about the devices that a gone one let in, but not about this one", () => {
  const gone = remove(family, phone, tablet.deviceID);
  const state = stateOf(gone);
  expect(buildPhraseChangeQuestion(stateOf(family), null)).toMatchObject({ letIn: [] });
  expect(buildPhraseChangeQuestion(state, "list_changed")).toMatchObject({
    letIn: [{ deviceID: laptop.deviceID }, { deviceID: desktop.deviceID }],
    needsRemoval: false,
    problem: "list_changed",
  });
  expect(buildPhraseChangeQuestion({ ...state, device: laptop }, null)).toMatchObject({
    letIn: [{ deviceID: desktop.deviceID }],
  });
  const judge = (stays: Record<string, boolean>) => judgePhraseChangeAnswer(state, stays);
  expect(judge({ [laptop.deviceID]: true })).toEqual({ ok: false, problem: "devices_unanswered" });
  expect(judge({ [laptop.deviceID]: true, [desktop.deviceID]: false })).toEqual({
    ok: true,
    deviceIDs: [desktop.deviceID],
  });
});

it("keeps the last places for a new phrase that takes a device out", () => {
  const gone = remove(family, phone, tablet.deviceID);
  const judgeAt = (length: number, stays: boolean) =>
    judgePhraseChangeAnswer(lengthen(gone, length), {
      [laptop.deviceID]: stays,
      [desktop.deviceID]: true,
    });
  expect(judgeAt(447, true)).toMatchObject({ ok: true });
  expect(judgeAt(448, true)).toEqual({ ok: false, problem: "nobody_leaves" });
  expect(judgeAt(448, false)).toMatchObject({ ok: true, deviceIDs: [laptop.deviceID] });
});

it("puts the phrase off only while a place is left to change it", () => {
  const judgeAt = (length: number) => {
    const state = lengthen(setPhrase(second, tablet, otherPhrase), length);
    const answer = { stays: {}, phrase: "change_later" as const };
    return judgeRemovalAnswer(state, tablet.deviceID, answer);
  };
  // The removal takes place 446, and the change 447: the last one before the kept places.
  expect(judgeAt(446)).toMatchObject({ ok: true });
  expect(judgeAt(447)).toEqual({ ok: false, problem: "no_place_to_change_later" });
});
