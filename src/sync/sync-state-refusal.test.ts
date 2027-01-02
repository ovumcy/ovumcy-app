import { createRegistry } from "../security/protocol-v2-registry-builder";
import { built, laptop, phone, phrase, tablet, twoDevices } from "../test/registry-fixture";
import { SYNC_PROOF_ERROR_CODES } from "./sync-proof-error";
import { SyncRestoreSupersededError } from "./sync-snapshot-service";
import { type ReadyState, SyncStateStopError } from "./sync-state-read";
import { failureOf, type Refused, refusalOf, refuse } from "./sync-state-refusal";

const { registry, epochKey } = twoDevices().second;

const ready = (backup: unknown, isListed = true, changes: Partial<ReadyState> = {}) =>
  ({
    status: "ready",
    device: phone,
    registry,
    trust: { epochKey },
    keyRefusal: { reason: "missing" },
    isListed,
    backup,
    ...changes,
  }) as ReadyState;
const wrongKeyFrom = (senderID: string) =>
  ready({ status: "key_missing" }, true, {
    keyRefusal: { reason: "wrong_key", senderID, epochSignerID: "recovery" },
  });
const noList = (isEarlierVersion: boolean) => ({ status: "no_list", isEarlierVersion });

it.each([
  [{ status: "stopped" }, "sync_not_prepared"],
  [{ status: "no_keys", reason: "unsupported" }, "sync_data_from_newer_app"],
  [{ status: "no_keys", reason: "damaged" }, "device_state_unavailable"],
  [{ status: "not_stored", reason: "unsettled" }, "sync_state_changed"],
  [{ status: "not_stored", reason: "outdated" }, "sync_state_changed"],
  [{ status: "not_stored", reason: "write_failed" }, "device_state_unavailable"],
  [{ status: "not_member" }, "device_not_joined"],
  [{ status: "key_missing", state: ready({ status: "none" }) }, "device_key_missing"],
  [{ status: "not_listed", state: ready({ status: "none" }, false) }, "device_removed"],
  // It follows the list and has never been in it.
  [ready({ status: "none" }, false, { device: laptop }), "device_not_joined"],
  [{ status: "list_shortened" }, "device_list_shortened"],
  [{ status: "list_refused", reason: "unsupported" }, "sync_data_from_newer_app"],
  [{ status: "list_refused", reason: "foreign" }, "device_list_refused"],
  [noList(true), "backup_from_earlier_version"],
  [noList(false), "device_list_shortened"],
  [{ status: "occupied", state: noList(true) }, "backup_from_earlier_version"],
  [ready({ status: "none" }, false), "device_removed"],
  [ready({ status: "none" }), "backup_refused"],
  [ready({ status: "earlier_version" }), "backup_from_earlier_version"],
  [ready({ status: "key_missing" }), "device_key_missing"],
  // No name of this one opens here.
  [wrongKeyFrom(laptop.deviceID), "device_key_wrong"],
  [ready({ status: "refused", reason: "unsupported" }), "backup_from_newer_app"],
  [
    { status: "backup_refused", state: ready({ status: "refused", reason: "malformed" }) },
    "backup_refused",
  ],
  [{ status: "phrase_needed" }, "recovery_phrase_needed"],
  [{ status: "other_phrase_stored" }, "other_recovery_phrase_valid"],
  [{ status: "other_phrase_waiting" }, "other_recovery_phrase_valid"],
  [{ status: "change_waiting" }, "sync_state_changed"],
  [{ status: "backup_too_large" }, "backup_too_large"],
  [{ status: "counter_used_up" }, "generic"],
  [{ status: "unconfirmed", errorCode: "network_failed" }, "network_failed"],
  [{ status: "failed", errorCode: "managed_account_step_up" }, "sync_not_available_yet"],
  [{ status: "failed", errorCode: "invalid_response" }, "generic"],
])("says of %j: %s", (result, errorCode) => {
  expect(refusalOf(result as Refused).failure).toEqual({ ok: false, errorCode });
});

it("names the device that sent a wrong key", () => {
  expect(refusalOf(wrongKeyFrom(tablet.deviceID)).failure).toEqual({
    ok: false,
    errorCode: "device_key_wrong_named",
    deviceName: "Tablet",
  });
});

it("shows no name that would turn the text around", () => {
  const { registry: own, epochKey: key } = built(
    createRegistry({ device: phone, label: "\u202e\n", recovery: phrase }),
  );
  const state = { ...wrongKeyFrom(phone.deviceID), registry: own };
  const trust = { ...state.trust, epochKey: key };
  expect(refusalOf({ ...state, trust }).failure).toEqual(refuse("device_key_wrong").failure);
});

it("keeps the time to wait", () => {
  expect(
    refusalOf({ status: "failed", errorCode: "rate_limited", retryAfterSeconds: 30 }).failure,
  ).toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 30 });
});

it.each([
  [refuse("blob_not_found"), "blob_not_found"],
  [new SyncStateStopError({ status: "stopped" }), "sync_not_prepared"],
  [new SyncRestoreSupersededError(), "sync_not_prepared"],
  [new RangeError("Array buffer allocation failed"), "out_of_memory"],
])("ends a run at %s", (error, errorCode) => {
  expect(failureOf(error)).toEqual({ ok: false, errorCode });
});

it.each(SYNC_PROOF_ERROR_CODES)("hands on %s of the server", (errorCode) => {
  const { failure } = refusalOf({ status: "failed", errorCode });
  expect(failure).toMatchObject({ ok: false, errorCode });
});

it("passes on an error that no run raises on purpose", () => {
  const error = new Error("disk");
  expect(() => failureOf(error)).toThrow(error);
});
