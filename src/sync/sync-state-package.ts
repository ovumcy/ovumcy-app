import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { toByteArray } from "base64-js";

import type { StoredDeviceKeys } from "../security/device-keys";
import { sealRecoveryPackage } from "../security/protocol-v2-key-delivery";
import {
  signPackageReplacement,
  verifyEpochDeliverySignature,
} from "../security/protocol-v2-signature";
import {
  MAX_DELIVERY_BODY_BYTES,
  readSignedObject,
} from "../security/protocol-v2-signed-object";
import type { PackageTrace, StoredEpochKey } from "../security/registry-trust-record";
import { savePackageTrace } from "./device-registry-state";
import type { SyncStateErrorCode, SyncStateFailure } from "./sync-api-client";
import type { ReadyState } from "./sync-state-read";
import {
  requestSync,
  requireSaved,
  stopAtFailure,
  type SyncStateContext,
  SyncStateStopError,
} from "./sync-state-request";

/**
 * The recovery package of a key change that another device made
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, "Replacing the
 * recovery package alone"). Only the phrase opens it, so nothing here can tell whether
 * it holds the right key. Each listed device seals its own once for each epoch; a wrong
 * one from a device in foreign hands then does not last.
 *
 * A request names the package it replaces. What was stored about it before it was sent
 * and the package that the server shows afterwards settle a lost answer.
 */

type StoredPackage = {
  body: Uint8Array;
  hash: string;
  /** This device signed it, and checked the key before it did. */
  isOwn: boolean;
};
/** A state whose key was found to be the one that the newest entry commits to. */
type SealingState = ReadyState & { epochKey: StoredEpochKey };

const NOTHING_OWED: PackageTrace = { step: "settled", replaced: null };

/**
 * Sends this device's package if it still owes one, and finds out whether the server
 * shows the replaced one again. For that it sends nothing: the person decides. A backup
 * or a restore never fails here; what did not work is tried by the next read. Only a run
 * that has to end anyway, because the account changed or was left, ends here too.
 */
export async function settleRecoveryPackage(
  context: SyncStateContext,
  state: ReadyState,
): Promise<ReadyState> {
  if (!canSealPackage(state) || state.trust.packageTrace === null) {
    return state;
  }
  try {
    const stored = await readStoredPackage(context, state.device);
    const settled = await settleTrace(context, state, stored);
    const { packageTrace } = settled.trust;
    return isOwed(packageTrace)
      ? (await sendPackage(context, settled, stored)).state
      : { ...settled, hasReturnedPackage: packageTrace?.replaced === stored.hash };
  } catch (error) {
    if (error instanceof SyncStateStopError && error.stop.status === "stopped") {
      throw error;
    }
    return { ...state, hasReturnedPackage: null };
  }
}

/** One package, because the person asked for it. Nothing is sent when it is there already. */
export async function sendOwnPackage(
  context: SyncStateContext,
  state: SealingState,
): Promise<{ ok: true } | SyncStateFailure> {
  const stored = await readStoredPackage(context, state.device);
  const settled = await settleTrace(context, state, stored);
  return stored.isOwn
    ? { ok: true }
    : ((await sendPackage(context, settled, stored)).failure ?? { ok: true });
}

export function canSealPackage(state: ReadyState): state is SealingState {
  return state.isListed && state.epochKey !== null;
}

function isOwed(trace: PackageTrace | null): boolean {
  return trace?.step === "due" || trace?.step === "sent";
}

async function readStoredPackage(
  context: SyncStateContext,
  { keys }: StoredDeviceKeys,
): Promise<StoredPackage> {
  const answer = await requestSync(context, (token) => context.api.getRecoveryPackage(token));
  if (!answer.ok) {
    throw stopAtFailure(answer);
  }
  const parts = readSignedObject(answer.recoveryPackage, MAX_DELIVERY_BODY_BYTES);
  if (parts === null) {
    throw stopAtFailure({ ok: false, errorCode: "invalid_response" });
  }
  const { body, sig } = parts;
  return {
    body,
    hash: bytesToHex(sha256(body)),
    isOwn: verifyEpochDeliverySignature(keys.signingPublicKey, body, sig),
  };
}

/**
 * Once the package that a request was to replace is gone, this device has had its turn.
 * With another one there than its own, either its request came too late or another device
 * replaced its package; sending again could then answer that device for ever.
 */
async function settleTrace(
  context: SyncStateContext,
  state: SealingState,
  { hash }: StoredPackage,
): Promise<SealingState> {
  const { packageTrace: trace } = state.trust;
  if (trace?.step !== "sent" && trace?.step !== "asked") {
    return state;
  }
  if (trace.replaced !== hash) {
    return keepTrace(context, state, { ...trace, step: "settled" });
  }
  // One yes of the person is one sending: only an owed package goes out again.
  return trace.step === "asked" ? keepTrace(context, state, NOTHING_OWED) : state;
}

async function sendPackage(
  context: SyncStateContext,
  state: SealingState,
  stored: StoredPackage,
): Promise<{ state: SealingState; failure: SyncStateFailure | null }> {
  const { device, registry, epochKey, backup } = state;
  const { body: entry, hash: entryHash } = registry.newest;
  // Throws for a key that the entry does not commit to: nobody else could see that.
  const recoveryPackage = sealRecoveryPackage({ registry, sender: device, epochKey });
  const sig = signPackageReplacement(device.keys.signingSeed, {
    scopeId: hexToBytes(entry.scope_id),
    entryHash: hexToBytes(entryHash),
    storedBody: stored.body,
    newBody: toByteArray(recoveryPackage.body),
  });
  const expectedGeneration = backup.status === "none" ? 0 : backup.stored.generation;

  const before = state.trust.packageTrace ?? NOTHING_OWED;
  // What is stored about a package that came back already names it.
  const hasReturned = before.step === "settled" && before.replaced === stored.hash;
  const waiting = hasReturned
    ? state
    : await keepTrace(context, state, {
        step: isOwed(before) ? "sent" : "asked",
        replaced: stored.hash,
      });
  const answer = await requestSync(context, (token) =>
    context.api.replaceRecoveryPackage(token, {
      recoveryPackage,
      replaces: stored.hash,
      sig: bytesToHex(sig),
      expectedEntry: entryHash,
      expectedGeneration,
    }),
  );
  if (answer.ok) {
    const trace: PackageTrace = { step: "settled", replaced: stored.hash };
    return { state: await keepTrace(context, waiting, trace), failure: null };
  }
  if (!mayBeReplaced(answer.errorCode)) {
    // This request changed nothing. An earlier one without an answer still can have.
    const isOver = isOwed(before) && NOT_TO_REPEAT.includes(answer.errorCode);
    const trace = isOver ? NOTHING_OWED : before;
    return { state: await keepTrace(context, waiting, trace), failure: answer };
  }
  const shown = await readStoredPackage(context, device);
  const settled = await settleTrace(context, waiting, shown);
  return { state: settled, failure: shown.isOwn ? null : answer };
}

/** The server judged the request itself: the same one would be refused again. */
const NOT_TO_REPEAT: readonly SyncStateErrorCode[] = [
  "invalid_recovery_package",
  "invalid_state_write",
];

/** No answer, or one that does not say what is stored now. */
function mayBeReplaced(errorCode: SyncStateErrorCode): boolean {
  return ["network_failed", "invalid_response", "server_busy", "generic"].includes(errorCode);
}

async function keepTrace(
  { stores, wipeEpoch }: SyncStateContext,
  state: SealingState,
  packageTrace: PackageTrace,
): Promise<SealingState> {
  const { device, registry } = state;
  const writer = { device, wipeEpoch };
  return {
    ...state,
    trust: requireSaved(await savePackageTrace(stores, writer, registry, packageTrace)),
  };
}
