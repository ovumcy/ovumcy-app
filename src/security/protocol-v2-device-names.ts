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

/**
 * A name for a sentence on the screen. The device wrote it itself, so nothing in it
 * may break the line or turn the direction of the text around it. Null when nothing
 * is left.
 */
export function shownDeviceName(name: string | null): string | null {
  const shown = [...(name ?? "")]
    .filter((character) => !breaksText(character.codePointAt(0)!))
    .join("")
    .trim();
  return shown === "" ? null : shown;
}

function breaksText(code: number): boolean {
  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x061c ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x2028 && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}
