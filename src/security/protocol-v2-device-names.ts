import { openDeviceLabel } from "./protocol-v2-device-label";
import { findListedDevice, isKeyOfEntry, type VerifiedRegistry } from "./protocol-v2-registry";
import type { StoredEpochKey } from "./registry-trust-record";

/**
 * The names that `nameKey` opens, from the newest entry of its epoch. An id keeps
 * its keys along a chain, so it names the same device there. Null for a device
 * that was not listed then, or whose name does not open.
 */
export function readDeviceNames(
  { entries, newest }: VerifiedRegistry,
  nameKey: StoredEpochKey | null,
): (deviceID: string) => string | null {
  const { scope_id: scopeID } = newest.body;
  const named = nameKey && [...entries].reverse().find(({ body }) => isKeyOfEntry(nameKey, body));
  return (deviceID) => {
    const source = named && findListedDevice(named.body, deviceID);
    return source
      ? openDeviceLabel(source.label_ct, { epochKey: nameKey.key, scopeID, deviceID })
      : null;
  };
}

export type ListedDevice = {
  deviceID: string;
  /** What a listed device wrote there, and so no proof of who it is. Null without one. */
  name: string | null;
};

/** These devices, with the names that this key opens. */
export function listDevices(
  { registry, epochKey }: { registry: VerifiedRegistry; epochKey: StoredEpochKey | null },
  deviceIDs: readonly string[],
): ListedDevice[] {
  const nameOf = readDeviceNames(registry, epochKey);
  return deviceIDs.map((deviceID) => ({ deviceID, name: shownDeviceName(nameOf(deviceID)) }));
}

/**
 * The name of a listed device for a sentence that says something about it. Any device
 * of the list may write any name in it, so a name that two of them share points at
 * neither: null then, and when nothing of the name can be shown.
 */
export function findTellingName(
  registry: VerifiedRegistry,
  nameKey: StoredEpochKey | null,
  deviceID: string,
): string | null {
  const nameOf = readDeviceNames(registry, nameKey);
  const name = shownDeviceName(nameOf(deviceID));
  const isShared = registry.newest.body.devices.some(
    ({ device_id: other }) => other !== deviceID && shownDeviceName(nameOf(other)) === name,
  );
  return isShared ? null : name;
}

/**
 * Without what is invisible, breaks the line, turns the text around or ends a quote. A
 * run of spaces becomes one: a long one wraps, and what follows looks like a new line.
 */
export function shownDeviceName(name: string | null): string | null {
  const shown = [...(name ?? "")]
    .filter((character) => !isHidden(character.codePointAt(0)!) && !QUOTES.includes(character))
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
  return shown === "" ? null : shown;
}

/** Double quotation marks, and the signs that look like one. */
const QUOTES =
  '"“”„«»\u201f\u2033\u2036\u02ba\u02dd\u02ee\u05f4\u226a\u226b\u275d\u275e\u2760\u300a\u300b\u301d\u301e\u301f\u3003\uff02';

/** Controls, marks of direction, and what Unicode shows as nothing. First and last code point. */
const HIDDEN: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0xad, 0xad],
  [0x034f, 0x034f],
  [0x061c, 0x061c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0x2800, 0x2800],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
  [0xfff0, 0xfffb],
  [0xe0000, 0xe0fff],
];

function isHidden(code: number): boolean {
  return HIDDEN.some(([first, last]) => code >= first && code <= last);
}
