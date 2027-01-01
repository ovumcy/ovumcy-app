import { findTellingName } from "../security/protocol-v2-device-names";
import { findListedDevice } from "../security/protocol-v2-registry";
import type { SyncRunErrorCode } from "./sync-client-service";
import { isSyncProofErrorCode } from "./sync-proof-error";
import { SyncRestoreSupersededError } from "./sync-snapshot-service";
import {
  type PresentState,
  type ReadyState,
  type SyncStateStop,
  SyncStateStopError,
} from "./sync-state-read";
import type { CreateFirstStateResult, SaveBackupResult } from "./sync-state-write";

/** What the sync screen says about a run of protocol v2 that did not succeed. */

export type StateRunFailure = {
  ok: false;
  errorCode: SyncRunErrorCode;
  retryAfterSeconds?: number;
  /** With a code that ends in `_named`: what the list calls that device. `_numbered`: its place there. */
  deviceName?: string;
};

/** Ends a run from any depth with what the screen shows. */
export class StateRunError extends Error {
  constructor(readonly failure: StateRunFailure) {
    super("sync_state_run");
  }
}

export function refuse(errorCode: SyncRunErrorCode): StateRunError {
  return new StateRunError({ ok: false, errorCode });
}

/** Rethrows what no run of protocol v2 raises on purpose. */
export function failureOf(error: unknown): StateRunFailure {
  if (error instanceof StateRunError) {
    return error.failure;
  }
  if (error instanceof SyncStateStopError) {
    return refusalOf(error.stop).failure;
  }
  if (error instanceof SyncRestoreSupersededError) {
    return refuse("sync_not_prepared").failure;
  }
  // A failed allocation, as in `runSyncState`.
  if (error instanceof RangeError) {
    return refuse("out_of_memory").failure;
  }
  throw error;
}

export type Refused = Exclude<
  PresentState | SaveBackupResult | CreateFirstStateResult | SyncStateStop,
  { status: "saved" | "created" }
>;

/** Results whose status alone says it. */
const PLAIN_REFUSALS = {
  stopped: "sync_not_prepared",
  not_member: "device_not_joined",
  list_shortened: "device_list_shortened",
  phrase_needed: "recovery_phrase_needed",
  other_phrase_stored: "other_recovery_phrase_valid",
  other_phrase_waiting: "other_recovery_phrase_valid",
  change_waiting: "sync_state_changed",
  backup_too_large: "backup_too_large",
  other_device_keys: "generic",
  ask_first: "generic",
  exists: "generic",
  seal_failed: "generic",
  counter_used_up: "generic",
} as const satisfies Partial<Record<Refused["status"], SyncRunErrorCode>>;

export function refusalOf(result: Refused): StateRunError {
  switch (result.status) {
    case "failed": {
      const { status: _, errorCode, ...retry } = result;
      return new StateRunError({ ok: false, errorCode: runCodeOf(errorCode), ...retry });
    }
    case "unconfirmed":
      return refuse(runCodeOf(result.errorCode));
    case "no_keys":
      return refuse(
        result.reason === "unsupported" ? "sync_data_from_newer_app" : "device_state_unavailable",
      );
    case "not_stored":
      return refuse(
        result.reason === "unsettled" || result.reason === "outdated"
          ? "sync_state_changed"
          : "device_state_unavailable",
      );
    case "list_refused":
      return refuse(
        result.reason === "unsupported" ? "sync_data_from_newer_app" : "device_list_refused",
      );
    case "no_list":
      return refuse(
        result.isEarlierVersion ? "backup_from_earlier_version" : "device_list_shortened",
      );
    case "occupied":
      return refusalOf(result.state);
    case "backup_refused":
      return refusalOfBackup(result.state);
    case "not_listed":
      return refusalOfUnlisted(result.state);
    case "key_missing":
      return refusalOfKey(result.state);
    case "ready":
      return result.isListed ? refusalOfBackup(result) : refusalOfUnlisted(result);
    default:
      return refuse(PLAIN_REFUSALS[result.status]);
  }
}

/**
 * For a run about the list itself. The server holds nothing, and this device knows of
 * nothing that was there: no first backup has made a list yet.
 */
export function refusalOfList(state: Refused): StateRunError {
  return state.status === "no_list" && state.leftBehind === null
    ? refuse("first_backup_needed")
    : refusalOf(state);
}

/** A device follows the list before it joins, and nothing has removed it then. */
function refusalOfUnlisted({ registry, device }: ReadyState): StateRunError {
  const wasListed = registry.entries.some(({ body }) => findListedDevice(body, device.deviceID));
  return refuse(wasListed ? "device_removed" : "device_not_joined");
}

/** Only the device that signed the delivery is at fault, and it is named where it can be. */
export function refusalOfKey({ registry, trust, keyRefusal }: ReadyState): StateRunError {
  if (keyRefusal === null || !("senderID" in keyRefusal)) {
    return refuse("device_key_missing");
  }
  const deviceName = findTellingName(registry, trust.epochKey, keyRefusal.senderID);
  return deviceName === null
    ? refuse("device_key_wrong")
    : new StateRunError({ ok: false, errorCode: "device_key_wrong_named", deviceName });
}

export function refusalOfBackup(state: ReadyState): StateRunError {
  const { backup } = state;
  switch (backup.status) {
    case "earlier_version":
      return refuse("backup_from_earlier_version");
    case "key_missing":
      return refusalOfKey(state);
    case "refused":
      return refuse(backup.reason === "unsupported" ? "backup_from_newer_app" : "backup_refused");
    default:
      return refuse("backup_refused");
  }
}

type EngineErrorCode = Extract<SyncStateStop, { status: "failed" }>["errorCode"];

const RUN_CODES: { readonly [code in EngineErrorCode]?: SyncRunErrorCode } = {
  unauthorized: "unauthorized",
  rate_limited: "rate_limited",
  server_busy: "server_busy",
  network_failed: "network_failed",
  out_of_memory: "out_of_memory",
  sync_disabled: "sync_not_allowed",
  changed_meanwhile: "sync_state_changed",
  registry_conflict: "sync_state_changed",
  blob_registry_mismatch: "sync_state_changed",
  stale_generation: "sync_state_changed",
  recovery_package_conflict: "sync_state_changed",
  start_over_required: "backup_from_earlier_version",
  named_entry_missing: "device_list_shortened",
  managed_account_step_up: "sync_not_available_yet",
  state_permission_required: "sync_not_available_yet",
  registry_entry_unsupported: "sync_server_update_required",
  payload_too_large: "backup_too_large",
  local_read_failed: "device_state_unavailable",
};

function runCodeOf(errorCode: EngineErrorCode): SyncRunErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  return RUN_CODES[errorCode] ?? "generic";
}
