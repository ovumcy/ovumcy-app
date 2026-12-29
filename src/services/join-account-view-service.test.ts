import { getJoinAccountCopy } from "../i18n/join-account-copy";
import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import type { JoinQuestion } from "../sync/sync-state-join-run";
import {
  buildJoinChoiceView,
  buildJoinConfirmation,
  cacheCodeReader,
  listDeviceLines,
  listDeviceNames,
} from "./join-account-view-service";

const copy = getJoinAccountCopy("en");
const OLD = { deviceID: "id-old", name: "Old phone" };
const TABLET = { deviceID: "id-tablet", name: null };
const devices = [OLD, TABLET];

/** "old" and "tablet" are the codes of the two devices. */
const readCode: JoinQuestion["readCode"] = (text) => {
  const typed = text.trim().toLowerCase();
  const device = devices.find(({ deviceID }) => deviceID === `id-${typed}`);
  if (device) {
    return { ok: true, deviceID: device.deviceID };
  }
  return { ok: false, reason: typed === "stranger" ? "not_in_list" : "mistyped" };
};

const choose = (
  typedCodes: string[],
  waitingLeavesOut: JoinQuestion["waitingLeavesOut"] = null,
) => buildJoinChoiceView({ devices, waitingLeavesOut, readCode }, typedCodes, copy);
const staysOf = (choice: ReturnType<typeof choose>) => choice.devices.map(({ stays }) => stays);

describe("the choice while codes are typed", () => {
  it("leaves every device out until a code keeps it, and says so", () => {
    const choice = choose([]);
    expect(choice.fields).toEqual([{ text: "", message: "", tone: "none" }]);
    expect(choice.devices).toEqual([
      {
        deviceID: "id-old",
        title: "Device 1",
        name: "Name: \u2068Old phone\u2069",
        stays: false,
        status: copy.deviceLeftOut,
      },
      {
        deviceID: "id-tablet",
        title: "Device 2",
        name: copy.deviceWithoutName,
        stays: false,
        status: copy.deviceLeftOut,
      },
    ]);
    expect(choice).toMatchObject({ keepCodes: [], canContinue: true });
  });

  it("names the device of a code at once, and offers a field for the next one", () => {
    const choice = choose(["tablet"]);
    expect(choice.fields).toEqual([
      { text: "tablet", message: "This is the code of device 2. It stays.", tone: "kept" },
      { text: "", message: "", tone: "none" },
    ]);
    expect(staysOf(choice)).toEqual([false, true]);
    expect(choice.keepCodes).toEqual(["tablet"]);
  });

  it("offers no further field when every device is kept", () => {
    const choice = choose(["tablet", "old"]);
    expect(choice.fields).toHaveLength(2);
    expect(staysOf(choice)).toEqual([true, true]);
    expect(choice.keepCodes).toEqual(["tablet", "old"]);
  });

  it.each([
    ["half", copy.problems.mistyped],
    ["stranger", copy.problems.not_in_list],
  ])("does not go on past the code %s, which would leave a device out", (typed, message) => {
    const choice = choose(["old", typed]);
    expect(choice.fields).toEqual([
      expect.objectContaining({ tone: "kept" }),
      { text: typed, message, tone: "refused" },
    ]);
    expect(choice).toMatchObject({ hasRefusedCode: true, canContinue: false });
  });

  it("counts a repeated code once", () => {
    const choice = choose(["old", "OLD"]);
    expect(choice.fields[1]).toMatchObject({
      message: "The code of device 1 is already entered.",
      tone: "kept",
    });
    expect(choice.keepCodes).toEqual(["old"]);
    expect(choice.canContinue).toBe(true);
  });

  it("keeps a cleared field in its place, and adds none beside it", () => {
    const choice = choose(["  ", "old"]);
    expect(choice.fields.map(({ text }) => text)).toEqual(["  ", "old"]);
    expect(choice).toMatchObject({ keepCodes: ["old"], canContinue: true });
  });

  it("goes on with nothing but the choice of an attempt that still waits", () => {
    expect(choose([], [TABLET])).toMatchObject({ differsFromWaiting: true, canContinue: false });
    expect(choose(["tablet"], [TABLET]).canContinue).toBe(false);
    expect(choose(["tablet", "old"], [TABLET]).canContinue).toBe(false);
    expect(choose(["old"], [TABLET]).canContinue).toBe(true);
    expect(choose(["old", "tablet"], []).canContinue).toBe(true);
    expect(choose(["old"], []).canContinue).toBe(false);
  });
});

it("reads each code from the list once", () => {
  const read = jest.fn(readCode);
  const cached = cacheCodeReader(read);
  expect(cached("old")).toEqual(readCode("old"));
  expect(cached("old")).toEqual(readCode("old"));
  expect(cached("half")).toEqual(readCode("half"));
  expect(read).toHaveBeenCalledTimes(2);
});

describe("the last confirm", () => {
  it.each(SUPPORTED_INTERFACE_LANGUAGES)(
    "says first that the diary is lost, then who is left out, in %s",
    (language) => {
      const texts = getJoinAccountCopy(language);
      const choice = buildJoinChoiceView(
        { devices, waitingLeavesOut: null, readCode },
        ["old"],
        texts,
      );
      const { message, accept } = buildJoinConfirmation(
        { devices, diary: "replaced" },
        choice,
        texts,
      );
      expect(message.split("\n\n")).toEqual([
        texts.confirm.replaced,
        [texts.confirm.leavesOut, ...listDeviceLines([TABLET], devices, texts)].join("\n"),
        texts.confirm.question,
      ]);
      expect(message).not.toContain("Old phone");
      expect(message).not.toMatch(/%[sd]/);
      expect(accept).toBe(texts.confirm.acceptReplaced);
    },
  );

  it.each(["kept", "uploaded"] as const)("says nothing of a loss when the diary is %s", (diary) => {
    const { message, accept } = buildJoinConfirmation(
      { devices, diary },
      choose(["old", "tablet"]),
      copy,
    );
    expect(message).toBe(copy.confirm.question);
    expect(accept).toBe(copy.confirm.accept);
  });
});

it("shows a name as it is, whatever is written in it", () => {
  const odd = { deviceID: "id-odd", name: "$& %d %s" };
  expect(listDeviceNames([odd, TABLET], copy)).toEqual([
    "Name: \u2068$& %d %s\u2069",
    copy.deviceWithoutName,
  ]);
  expect(listDeviceLines([odd], [OLD, odd], copy)).toEqual(["Device 2. Name: \u2068$& %d %s\u2069"]);
});
