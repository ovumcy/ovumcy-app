import { findListedDevice, type VerifiedRegistry } from "./protocol-v2-registry";

/**
 * Who let a device into the list, and who set the phrase
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, "Removing a
 * device"). A stranger with a listed phone can have let in a device or set a phrase
 * of its own, and both outlast the removal of that phone.
 */

/**
 * A device id; `"recovery"` for a phrase that was changed with the phrase before it,
 * which counts as made by a device that is not listed; null for the phrase that the
 * list began with, which no device set in this sense.
 */
export type RegistryActor = string | null;

export type DeviceOrigin = {
  letInBy: RegistryActor;
  /** It came in with a phrase that `letInBy` had set, and not by its signature. */
  withPhrase: boolean;
};

/** The phrase in force. `entryHash` names the entry that set it. */
export function readPhraseOrigin(
  { entries }: Pick<VerifiedRegistry, "entries">,
  /** The phrase in force after this entry. */
  seq = entries.length - 1,
): { setBy: RegistryActor; entryHash: string } {
  for (let index = seq; index > 0; index -= 1) {
    const { body, hash } = entries[index]!;
    // Exactly the entries that change the phrase carry a co-signature.
    if (body.cosigner === "recovery") {
      return { setBy: body.signer, entryHash: hash };
    }
  }
  return { setBy: null, entryHash: entries[0]!.hash };
}

/** For every device that was ever in the list. */
export function readDeviceOrigins(registry: VerifiedRegistry): Map<string, DeviceOrigin> {
  const origins = new Map<string, DeviceOrigin>();
  for (const { body } of registry.entries) {
    for (const { device_id: deviceID } of body.devices) {
      if (!origins.has(deviceID)) {
        const withPhrase = body.signer === "recovery";
        const letInBy = withPhrase
          ? readPhraseOrigin(registry, body.seq - 1).setBy
          : body.signer;
        origins.set(deviceID, { letInBy, withPhrase });
      }
    }
  }
  return origins;
}

/**
 * Whether this actor is no longer listed. Null is nobody, and so not gone. A device
 * that left cannot come back under its id: the chain takes no id twice.
 */
export function isGone({ newest }: VerifiedRegistry, actor: RegistryActor): boolean {
  return actor !== null && !findListedDevice(newest.body, actor);
}

/** The devices that entries of `signerID` took out, from the place `first` on. */
export function findRemovedBy(
  { entries }: VerifiedRegistry,
  signerID: string,
  first = 1,
): string[] {
  return entries.slice(Math.max(first, 1)).flatMap(({ body }) =>
    body.signer === signerID
      ? entries[body.seq - 1]!.body.devices
          .map(({ device_id: deviceID }) => deviceID)
          .filter((deviceID) => !findListedDevice(body, deviceID))
      : [],
  );
}

/** The devices that were in the list and are not any more, whoever took them out. */
export function findLeftDevices({ entries, newest }: VerifiedRegistry): string[] {
  const ids = entries.flatMap(({ body }) => body.devices.map(({ device_id: deviceID }) => deviceID));
  return [...new Set(ids)].filter((deviceID) => !findListedDevice(newest.body, deviceID));
}

/**
 * The listed devices that one of `removed` let in, directly or through another, and
 * those that a device let in which is no longer listed. In the order of the list.
 */
export function findLetIn(registry: VerifiedRegistry, removed: readonly string[]): string[] {
  const origins = readDeviceOrigins(registry);
  const family = new Set(removed);
  const listed = registry.newest.body.devices.map(({ device_id: deviceID }) => deviceID);
  for (let grows = true; grows; ) {
    grows = false;
    for (const deviceID of listed) {
      const { letInBy } = origins.get(deviceID)!;
      if (
        !family.has(deviceID) &&
        letInBy !== null &&
        (family.has(letInBy) || isGone(registry, letInBy))
      ) {
        family.add(deviceID);
        grows = true;
      }
    }
  }
  return listed.filter((deviceID) => family.has(deviceID) && !removed.includes(deviceID));
}
