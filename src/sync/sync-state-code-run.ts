import { type OwnDeviceCode, readKnownDeviceCode, readOwnDeviceCode } from "./sync-state-code";
import { refusalOf, StateRunError, type StateRunFailure } from "./sync-state-refusal";
import { oneAtATime, openRun, type StateRunInput, withOwnKeys } from "./sync-state-run";

/** The run behind the screen that shows the code of this device. */

export type DeviceCodeResult =
  /** `isCurrentList` as in `OwnDeviceCode`. */
  | { ok: true; code: string; isCurrentList: boolean }
  | {
      ok: false;
      errorCode:
        /** The account has no list yet, or this device is not in it, or no longer. */
        | "device_not_listed"
        /** A change of the list by this device still waits. */
        | "device_change_waiting";
    }
  | StateRunFailure;

/** The server gave no answer, which says nothing about this device. */
const UNANSWERED: readonly string[] = ["network_failed", "server_busy", "rate_limited"];

export function runOwnDeviceCode(input: StateRunInput): Promise<DeviceCodeResult> {
  return oneAtATime(async (): Promise<DeviceCodeResult> => {
    const own = await openRun(input, "code", () => true).then(
      (run) => withOwnKeys(run, () => readOwnDeviceCode(run.context)),
      (error: unknown) => readWithoutServer(input, error),
    );
    switch (own.status) {
      case "shown":
        return { ok: true, code: own.code, isCurrentList: own.isCurrentList };
      case "change_waiting":
        return { ok: false, errorCode: "device_change_waiting" };
      case "not_listed":
      case "not_member":
        return { ok: false, errorCode: "device_not_listed" };
      case "no_list":
        if (own.leftBehind === null) {
          return { ok: false, errorCode: "device_not_listed" };
        }
        throw refusalOf(own);
      default:
        throw refusalOf(own);
    }
  });
}

/** Offline no run opens at all, and the entry that this device trusts is enough. */
async function readWithoutServer(
  { keyStore, storage, secretStore, isScreenOpen }: StateRunInput,
  error: unknown,
): Promise<OwnDeviceCode> {
  if (!(error instanceof StateRunError) || !UNANSWERED.includes(error.failure.errorCode)) {
    throw error;
  }
  const secrets = await secretStore.readSyncSecrets();
  const known =
    secrets && isScreenOpen()
      ? await readKnownDeviceCode({ keyStore, storage }, secrets.device.deviceID)
      : null;
  if (known === null) {
    throw error;
  }
  return known;
}
