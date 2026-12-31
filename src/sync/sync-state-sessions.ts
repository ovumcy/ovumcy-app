import { findListedDevice, type VerifiedRegistry } from "../security/protocol-v2-registry";
import { findLeftDevices } from "../security/protocol-v2-registry-origins";
import { readPhraseNote, updatePhraseNote } from "./phrase-note";
import { requireCurrent } from "./sync-state-read";
import type { Run } from "./sync-state-run";
import { wireDeviceLabel } from "./sync-wire-device-label";

/**
 * The server's sessions of devices that have left the signed list. The list keeps such a
 * device out of every later backup; this takes its access to the account.
 */

export type EndedSessions =
  /** None is left that was bound to such a device. One bound to no device can be. */
  | "ended"
  /** The server asks for the password and a code first (`removeSyncDevice`). */
  | "needs_credentials"
  /** No answer: offer it again. */
  | "unknown";

export type LeftSessions = {
  sessions: EndedSessions;
  /** With `needs_credentials`: the devices to end with them, one after the other. */
  openSessions: readonly string[];
};

/**
 * Ends the sessions of every device that was in the list and is not any more, whoever
 * took it out and whenever: by a removal, or when another device joined without it. A
 * run that met such an entry only after it had landed would else never end them. It
 * never fails the run.
 *
 * A list that took the place of another one names none of its devices. `endsUnlisted` is
 * for the run that did that: every device outside the list is meant then. It holds by
 * itself for a start-over of this device until the person has been told of its phrase,
 * and for a list it put in the place of another one until the sessions have ended.
 */
export async function endLeftSessions(
  run: Pick<Run, "context" | "client">,
  registry: VerifiedRegistry,
  { endsUnlisted = false } = {},
): Promise<LeftSessions> {
  const { stores, wipeEpoch } = run.context;
  const { attempt, replacing } = await readPhraseNote(stores);
  const hasReplaced = registry.entries.some(({ hash }) => hash === replacing);
  const meansAll = endsUnlisted || hasReplaced || attempt === registry.entries[0]!.hash;
  const result = await endSessions(run, registry, meansAll);
  if (hasReplaced && result.sessions === "ended") {
    // Whoever signs in from now on can be about to join. A failure ends them once more.
    await updatePhraseNote(stores, wipeEpoch, (note) => ({ ...note, replacing: undefined }));
  }
  return result;
}

async function endSessions(
  { context, client }: Pick<Run, "context" | "client">,
  registry: VerifiedRegistry,
  meansAll: boolean,
): Promise<LeftSessions> {
  const plain = (sessions: EndedSessions): LeftSessions => ({ sessions, openSessions: [] });
  try {
    const left = new Set(findLeftDevices(registry));
    // Only a member may judge by the list who else is none.
    if (
      (!meansAll && left.size === 0) ||
      !findListedDevice(registry.newest.body, context.deviceID)
    ) {
      return plain("ended");
    }
    const call = async <R>(send: (token: string) => Promise<R>) => {
      await requireCurrent(context);
      return context.callSync(send);
    };
    const attached = await call((token) => client.listDevices(token));
    if (!attached.ok) {
      return plain("unknown");
    }
    const bound = attached.devices
      .map(({ deviceID }) => deviceID)
      .filter((deviceID) =>
        meansAll ? !findListedDevice(registry.newest.body, deviceID) : left.has(deviceID),
      );
    if (bound.length === 0) {
      return plain("ended");
    }

    // This phone can have been one of them before it joined again on the same session,
    // which stays bound to the earlier id. The server takes an attach only for the id
    // that a session is bound to, so its answer tells. The own id goes first: a session
    // that is bound to none takes it, and not that of a device that has left.
    const attach = (deviceID: string) =>
      call((token) => client.attachDevice(token, { deviceID, deviceLabel: wireDeviceLabel("") }));
    const own = await attach(context.deviceID);
    if (!own.ok && own.errorCode !== "session_device_bound") {
      return plain("unknown");
    }
    // All of them before the first is ended: those that are left go to the person, who
    // must not be led to end the session of this phone.
    const others: string[] = [];
    for (const deviceID of bound) {
      const probe = own.ok ? null : await attach(deviceID);
      if (probe && !probe.ok && probe.errorCode !== "session_device_bound") {
        return plain("unknown");
      }
      if (!probe?.ok) {
        others.push(deviceID);
      }
    }
    const notEnded: string[] = [];
    for (const [index, deviceID] of others.entries()) {
      const answer = await call((token) => client.removeDevice(token, { deviceID }));
      if (!answer.ok && answer.errorCode === "invalid_current_password") {
        return {
          sessions: "needs_credentials",
          openSessions: [...notEnded, ...others.slice(index)],
        };
      }
      if (!answer.ok && answer.errorCode !== "device_not_found") {
        notEnded.push(deviceID);
      }
    }
    return plain(notEnded.length === 0 ? "ended" : "unknown");
  } catch {
    return plain("unknown");
  }
}
