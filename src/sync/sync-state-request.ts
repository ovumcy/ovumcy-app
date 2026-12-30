import type { RegistryTrust } from "../security/registry-trust-record";
import type { DeviceRegistryStores, DeviceRegistryWriteResult } from "./device-registry-state";
import type { SyncAPIClient, SyncStateErrorCode, SyncStateFailure } from "./sync-api-client";

/**
 * What every step of a run under protocol v2 shares: the account it works for, the way
 * it sends a request, and the ways it ends before there is an answer about the state.
 */

export type SyncStateContext = {
  /** This device in the account. Keys that were made for another id are not used. */
  deviceID: string;
  api: Pick<
    SyncAPIClient,
    | "getBlob"
    | "getEpochDelivery"
    | "getRecoveryPackage"
    | "getRegistry"
    | "putBackup"
    | "replaceRecoveryPackage"
    | "writeState"
  >;
  /**
   * Runs one request with the session of this account. A session the server has
   * ended is renewed here and the request sent once more; only a session that
   * cannot be renewed comes back as `unauthorized`.
   */
  callSync: <R>(
    call: (sessionToken: string) => Promise<R>,
  ) => Promise<R | { ok: false; errorCode: "unauthorized" }>;
  stores: DeviceRegistryStores;
  /** `readSyncWipeEpoch()` from before the first read of the run. */
  wipeEpoch: number;
  /**
   * Whether the run may go on: the sync secrets are those it began with, and
   * nobody has left it. Asked before every request and after every answer.
   */
  isCurrent: () => boolean | Promise<boolean>;
};

/** Where a run ended without an answer about the server's state. */
export type SyncStateStop =
  | {
      status: "failed";
      errorCode:
        | SyncStateErrorCode
        /** Not enough memory for this backup: try later. It says nothing about it. */
        | "out_of_memory"
        /** The list or the backup changed during every attempt: try later. */
        | "changed_meanwhile"
        /** The local database or secure storage could not be read. */
        | "local_read_failed";
      retryAfterSeconds?: number;
    }
  /** The account changed, local data was wiped, or the run was left. */
  | { status: "stopped" }
  /** The device keys cannot be used, as `readDeviceKeys` reports it. */
  | { status: "no_keys"; reason: "unreadable" | "damaged" | "unsupported" }
  /** Storage did not keep the state. Whatever the server took is found by the next read. */
  | {
      status: "not_stored";
      reason: Exclude<DeviceRegistryWriteResult["status"], "saved">;
    };

/** Ends a run from any depth; `runSyncState` turns it into the result. */
export class SyncStateStopError extends Error {
  constructor(readonly stop: SyncStateStop) {
    super("sync_state_stop");
  }
}

export async function runSyncState<R>(run: () => Promise<R>): Promise<R | SyncStateStop> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof SyncStateStopError) {
      return error.stop;
    }
    // A failed allocation, in the cipher or in base64.
    if (error instanceof RangeError) {
      return { status: "failed", errorCode: "out_of_memory" };
    }
    throw error;
  }
}

/** Sends one request, unless the run has ended meanwhile. */
export async function requestSync<R>(
  context: SyncStateContext,
  call: (sessionToken: string) => Promise<R>,
): Promise<R | { ok: false; errorCode: "unauthorized" }> {
  await requireCurrent(context);
  const result = await context.callSync(call);
  await requireCurrent(context);
  return result;
}

export async function requireCurrent({ isCurrent }: SyncStateContext): Promise<void> {
  if (!(await isCurrent())) {
    throw new SyncStateStopError({ status: "stopped" });
  }
}

export function stopAtFailure({
  errorCode,
  retryAfterSeconds,
}: SyncStateFailure): SyncStateStopError {
  return new SyncStateStopError({
    status: "failed",
    errorCode,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  });
}

/** What the state in storage is after the write. */
export function requireSaved(result: DeviceRegistryWriteResult): RegistryTrust {
  if (result.status !== "saved") {
    throw new SyncStateStopError(
      result.status === "wiped" || result.status === "other_device"
        ? { status: "stopped" }
        : { status: "not_stored", reason: result.status },
    );
  }
  return result.trust;
}

/** Rejecting is how the database says that it cannot be read. */
export async function readLocally<T>(read: Promise<T>): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof RangeError) {
      throw error;
    }
    throw new SyncStateStopError({ status: "failed", errorCode: "local_read_failed" });
  }
}
