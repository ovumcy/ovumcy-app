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
  buildRemovalQuestion,
  findOpenPhrase,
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

it("puts the phrase off only while a place is left to change it", () => {
  const { registry, epochKey } = setPhrase(second, tablet, otherPhrase);
  const judgeAt = (length: number) => {
    // Only the number of entries counts here.
    const more = Array(length - registry.entries.length).fill(registry.newest);
    const long = { ...registry, entries: [...registry.entries, ...more] } as VerifiedRegistry;
    const state = { ...stateOf({ registry, epochKey } as BuiltEntry), registry: long };
    const answer = { stays: {}, phrase: "change_later" as const };
    return judgeRemovalAnswer(state, tablet.deviceID, answer);
  };
  // The removal takes place 446, and the change 447: the last one before the kept places.
  expect(judgeAt(446)).toMatchObject({ ok: true });
  expect(judgeAt(447)).toEqual({ ok: false, problem: "no_place_to_change_later" });
});
