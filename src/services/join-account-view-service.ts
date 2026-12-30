import type { JoinAccountCopy } from "../i18n/join-account-copy";
import type { JoinQuestion, ListedDevice } from "../sync/sync-state-join-run";
import { withDeviceName } from "./backup-sync-view-service";

/** What the screen shows of the question whether this device joins an account. */

type ReadCode = JoinQuestion["readCode"];

export type JoinCodeFieldView = {
  text: string;
  /** Empty for a field with nothing typed. */
  message: string;
  tone: "none" | "kept" | "refused";
};

export type JoinDeviceView = {
  deviceID: string;
  title: string;
  name: string;
  stays: boolean;
  status: string;
};

export type JoinChoiceView = {
  /** Always with an empty one at the end while a device is left to keep. */
  fields: JoinCodeFieldView[];
  devices: JoinDeviceView[];
  keepCodes: string[];
  /** A typed code that keeps no device would leave that device out without a word. */
  hasRefusedCode: boolean;
  /** An earlier attempt still waits and leaves out other devices than this choice. */
  differsFromWaiting: boolean;
  canContinue: boolean;
};

/** Reading a code goes through the list each time, and the screen asks on every render. */
export function cacheCodeReader(readCode: ReadCode): ReadCode {
  const read = new Map<string, ReturnType<ReadCode>>();
  return (text) => {
    const known = read.get(text);
    if (known) {
      return known;
    }
    const result = readCode(text);
    read.set(text, result);
    return result;
  };
}

export function buildJoinChoiceView(
  question: Pick<JoinQuestion, "devices" | "waitingLeavesOut" | "readCode">,
  typedCodes: readonly string[],
  copy: JoinAccountCopy,
): JoinChoiceView {
  const { devices, waitingLeavesOut, readCode } = question;
  const keepCodes: string[] = [];
  const keptIDs = new Set<string>();
  let hasRefusedCode = false;

  const fields = typedCodes.map((text): JoinCodeFieldView => {
    // A cleared field stays where it is: it can have the keyboard.
    if (text.trim().length === 0) {
      return { text, message: "", tone: "none" };
    }
    const result = readCode(text);
    if (!result.ok) {
      hasRefusedCode = true;
      return { text, message: copy.problems[result.reason], tone: "refused" };
    }
    const number = devices.findIndex(({ deviceID }) => deviceID === result.deviceID) + 1;
    const isRepeated = keptIDs.has(result.deviceID);
    if (!isRepeated) {
      keptIDs.add(result.deviceID);
      keepCodes.push(text);
    }
    return {
      text,
      message: withNumber(isRepeated ? copy.codeRepeated : copy.codeKeeps, number),
      tone: "kept",
    };
  });
  const hasSpare = fields.some(({ tone }) => tone === "none");
  if (!hasSpare && !hasRefusedCode && keptIDs.size < devices.length) {
    fields.push({ text: "", message: "", tone: "none" });
  }

  const leftOut = devices.filter(({ deviceID }) => !keptIDs.has(deviceID));
  const differsFromWaiting =
    waitingLeavesOut !== null &&
    (waitingLeavesOut.length !== leftOut.length ||
      waitingLeavesOut.some(({ deviceID }) => keptIDs.has(deviceID)));

  return {
    fields,
    devices: devices.map((device) => {
      const stays = keptIDs.has(device.deviceID);
      return {
        deviceID: device.deviceID,
        ...describeListedDevice(device, devices, copy),
        stays,
        status: stays ? copy.deviceStays : copy.deviceLeftOut,
      };
    }),
    keepCodes,
    hasRefusedCode,
    differsFromWaiting,
    canContinue: !hasRefusedCode && !differsFromWaiting,
  };
}

/** The last words before the entry goes out: what is lost, and who is left out. */
export function buildJoinConfirmation(
  { devices, diary }: Pick<JoinQuestion, "devices" | "diary">,
  choice: Pick<JoinChoiceView, "devices">,
  copy: JoinAccountCopy,
): { message: string; accept: string } {
  const { confirm } = copy;
  const leftOut = choice.devices.filter(({ stays }) => !stays);
  const parts = [
    ...(diary === "replaced" ? [confirm.replaced] : []),
    ...(leftOut.length > 0
      ? [
          [
            confirm.leavesOut,
            ...listDeviceLines(
              devices.filter(({ deviceID }) => leftOut.some((left) => left.deviceID === deviceID)),
              devices,
              copy,
            ),
          ].join("\n"),
        ]
      : []),
    confirm.question,
  ];
  return {
    message: parts.join("\n\n"),
    accept: diary === "replaced" ? confirm.acceptReplaced : confirm.accept,
  };
}

/** One line for each device: its number in the list the person was shown, and its name. */
export function listDeviceLines(
  shown: readonly ListedDevice[],
  devices: readonly ListedDevice[],
  copy: JoinAccountCopy,
): string[] {
  return shown.map((device) => {
    const { title, name } = describeListedDevice(device, devices, copy);
    return `${title}. ${name}`;
  });
}

/** The names alone, where no numbered list is on the screen. */
export function listDeviceNames(
  shown: readonly ListedDevice[],
  copy: JoinAccountCopy,
): string[] {
  return shown.map(({ name }) => describeName(name, copy));
}

export function describeListedDevice(
  device: ListedDevice,
  devices: readonly ListedDevice[],
  copy: JoinAccountCopy,
): { title: string; name: string } {
  const number = devices.findIndex(({ deviceID }) => deviceID === device.deviceID) + 1;
  return { title: withNumber(copy.device, number), name: describeName(device.name, copy) };
}

function describeName(name: string | null, copy: JoinAccountCopy): string {
  return name === null ? copy.deviceWithoutName : withDeviceName(copy.deviceName, name);
}

function withNumber(template: string, number: number): string {
  return template.replace("%d", String(number));
}
