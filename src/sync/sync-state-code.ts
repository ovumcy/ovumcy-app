import type { StoredDeviceKeys } from "../security/device-keys";
import { createDeviceCode } from "../security/protocol-v2-device-code";
import { isListedWithKeys, type VerifiedRegistry } from "../security/protocol-v2-registry";
import type { RegistryTrust } from "../security/registry-trust-record";
import { type DeviceRegistryStores, loadDeviceRegistry } from "./device-registry-state";
import {
  type PresentState,
  readLocally,
  type ReadyState,
  runSyncState,
  settlePendingEntry,
  type SyncStateContext,
} from "./sync-state-read";

/**
 * The code that this device shows, so that it stays when another one joins with the
 * phrase (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5
 * "Device code").
 */

export type OwnDeviceCode =
  /**
   * `isCurrentList` is false when the server could not be read: the code then names
   * the list this device knew before, and a device that has left does not know it.
   */
  | { status: "shown"; code: string; isCurrentList: boolean }
  /** Another device has removed this one, or it has not joined yet. */
  | { status: "not_listed" }
  /** A change of the list by this device still waits: settle it first. */
  | { status: "change_waiting" }
  | Exclude<PresentState, ReadyState>;

/**
 * Reads the list and makes the code. Call it once each time the screen opens, not
 * on every redraw: each call draws a new salt, and the person would copy half of
 * one code and half of another.
 */
export function readOwnDeviceCode(context: SyncStateContext): Promise<OwnDeviceCode> {
  return runSyncState(async (): Promise<OwnDeviceCode> => {
    const state = await settlePendingEntry(context);
    if (state.status === "ready") {
      return codeOf(state.device, state.registry, state.trust, true);
    }
    if (state.status !== "failed") {
      return state;
    }
    return (await readKnownDeviceCode(context.stores, context.deviceID)) ?? state;
  });
}

/**
 * The code without the server, or null where this device knows no list. Offline the
 * entry it has is enough: the joining device compares it with the list.
 */
export async function readKnownDeviceCode(
  stores: DeviceRegistryStores,
  deviceID: string | undefined,
): Promise<OwnDeviceCode | null> {
  const own = await readLocally(loadDeviceRegistry(stores));
  return own.status === "ready" && own.anchor.registry !== null && own.device.deviceID === deviceID
    ? codeOf(own.device, own.anchor.registry, own.anchor.trust, false)
    : null;
}

function codeOf(
  { deviceID, keys }: StoredDeviceKeys,
  { newest }: VerifiedRegistry,
  { pending }: RegistryTrust,
  isCurrentList: boolean,
): OwnDeviceCode {
  if (!isListedWithKeys(newest.body, deviceID, keys)) {
    return { status: "not_listed" };
  }
  return pending === null
    ? { status: "shown", code: createDeviceCode(newest.hash, deviceID), isCurrentList }
    : { status: "change_waiting" };
}
