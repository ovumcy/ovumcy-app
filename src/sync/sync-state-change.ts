import type { StoredDeviceKeys } from "../security/device-keys";
import { backupEnvelopeLength } from "../security/protocol-v2-backup-envelope";
import {
  openEpochDelivery,
  openRecoveryPackage,
  sealEpochDeliveries,
  sealEpochDelivery,
  sealRecoveryPackage,
} from "../security/protocol-v2-key-delivery";
import type { ProtocolV2Keys } from "../security/protocol-v2-keys";
import { findListedDevice, type VerifiedRegistry } from "../security/protocol-v2-registry";
import type { BuiltEntry } from "../security/protocol-v2-registry-builder";
import type { RegistryTrust, StoredBackupState } from "../security/registry-trust-record";
import { exceedsBlobUploadLimit } from "./bounded-response-body";
import {
  isSameHead,
  saveGivenUpBackup,
  savePendingEntry,
  saveUpload,
} from "./device-registry-state";
import { updatePhraseNote } from "./phrase-note";
import type { SyncStateAuthorization, SyncStoredBackup } from "./sync-api-client";
import { changesPhrase } from "./sync-state-phrase-news";
import {
  type PresentState,
  readLocally,
  readServerBlob,
  type ReadyState,
  requestSync,
  requireSaved,
  settlePendingEntry,
  stopAtFailure,
  type SyncStateContext,
  SyncStateStopError,
} from "./sync-state-read";
import {
  mayBeStored,
  opensTo,
  placeAfter,
  sealUpload,
  sent,
  type UnsureWrite,
} from "./sync-state-write";

/**
 * Sends one change of a list that is there already, with everything it brings
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, "State
 * write"). An entry that starts an epoch comes with a key for every listed device
 * and for the phrase, and with the server's backup under the new key. One that
 * only adds this device comes with the key for it alone.
 */

/** The backup the server holds, opened. */
export type OpenedBackup = { state: StoredBackupState; snapshot: Uint8Array };

/**
 * The person agreed to put the diary of this device in the place of a backup that
 * cannot be used, or that the server has lost (`replaced` is null then).
 */
export type OwnDiary = {
  replaced: SyncStoredBackup | null;
  place: ReturnType<typeof placeAfter>;
  /** The person was told that a backup given up earlier is not kept any longer. */
  dropsKept: boolean;
};

export type StateChange = {
  device: StoredDeviceKeys;
  /** What this device keeps of the list, once that one is stored as `before`. */
  trust: RegistryTrust;
  /** `trust.pending` of a load from before `before` was read: see `savePendingEntry`. */
  waitingAtRead: RegistryTrust["pending"];
  /** The list as the server shows it, without the change. */
  before: VerifiedRegistry;
  built: BuiltEntry;
  /** Null when the server holds none. */
  backup: OpenedBackup | OwnDiary | null;
  /** While they are at hand: the package for the phrase is then opened as a check. */
  recovery: ProtocolV2Keys | null;
  /** For an entry that sets another phrase; the server takes none without it. */
  authorization?: SyncStateAuthorization;
  /** The local diary, for a server without a backup and for `OwnDiary` alone. */
  readSnapshot: () => Promise<Uint8Array>;
  maxBlobBytes: number;
};

export type StateChangeResult =
  /** The list contains the entry. */
  | { status: "changed"; state: ReadyState }
  /** It does not, as far as the server shows: read the state again. */
  | (Extract<UnsureWrite, { status: "unconfirmed" }> & { state: PresentState })
  /** Another backup is there than the one the person gave up. Nothing was sent. */
  | { status: "backup_changed" }
  | { status: "seal_failed" }
  | { status: "backup_too_large" }
  /** The scope takes no further backup: only a start-over goes on. */
  | { status: "no_further_backup" };

/** Runs inside `runSyncState`: a stop on the way rejects. */
export async function sendStateChange(
  context: SyncStateContext,
  change: StateChange,
): Promise<StateChangeResult> {
  const { device, trust, before, built, backup, recovery, maxBlobBytes } = change;
  const { registry, epochKey, entry } = built;
  const { body } = registry.newest;
  const startsEpoch = body.epoch > before.newest.body.epoch;
  const source = { registry, sender: device, epochKey };

  const addsThisDevice = !findListedDevice(before.newest.body, device.deviceID);
  const deliveries = startsEpoch
    ? sealEpochDeliveries(source)
    : addsThisDevice
      ? [sealEpochDelivery(source, device.deviceID)]
      : [];
  const recoveryPackage = startsEpoch ? sealRecoveryPackage(source) : null;
  if (
    (deliveries.length > 0 &&
      !deliveries.some((delivery) =>
        opensTo(openEpochDelivery(sent(delivery), registry, device), epochKey),
      )) ||
    (recoveryPackage !== null &&
      recovery !== null &&
      !opensTo(openRecoveryPackage(sent(recoveryPackage), registry, recovery), epochKey))
  ) {
    return { status: "seal_failed" };
  }

  const opened = backup !== null && "snapshot" in backup ? backup : null;
  const ownDiary = backup !== null && "place" in backup ? backup : null;
  const replaced = opened
    ? { generation: opened.state.counter, checksumSHA256: opened.state.checksum }
    : (ownDiary?.replaced ?? null);
  let upload: ReturnType<typeof sealUpload> = null;
  if (startsEpoch) {
    const snapshot = opened?.snapshot ?? (await readLocally(change.readSnapshot()));
    if (exceedsBlobUploadLimit(backupEnvelopeLength(snapshot.length), maxBlobBytes)) {
      return { status: "backup_too_large" };
    }
    const place = ownDiary ? ownDiary.place : placeAfter(opened?.state ?? trust.backup);
    if (place === null) {
      return { status: "no_further_backup" };
    }
    upload = sealUpload(device, registry, { ...place, epochKey, replaced }, snapshot);
    if (upload === null) {
      return { status: "seal_failed" };
    }
  }

  const { stores, wipeEpoch } = context;
  const writer = { device, wipeEpoch };
  if (ownDiary?.replaced) {
    // The last copy of what may be in it: nothing is sent before it is kept here.
    const blob = await readServerBlob(context);
    const { generation, checksumSHA256 } = ownDiary.replaced;
    if (blob?.generation !== generation || blob.checksumSHA256 !== checksumSHA256) {
      return { status: "backup_changed" };
    }
    const kept = await readLocally(
      saveGivenUpBackup(stores, writer, blob, Date.now(), ownDiary.dropsKept),
    );
    if (kept.status === "other_kept") {
      return { status: "backup_changed" };
    }
    requireSaved(kept);
  }
  const expected = {
    expectedEntry: before.newest.hash,
    expectedGeneration: replaced?.generation ?? 0,
    expectedChecksum: upload === null ? undefined : (replaced?.checksumSHA256 ?? null),
  };
  const order = { waitingAtRead: change.waitingAtRead };
  if (changesPhrase(built)) {
    // First: after a restart nothing else says that a phrase shown here may be in force.
    const begun = { attempt: registry.newest.hash, follows: before.newest.hash };
    if (!(await updatePhraseNote(stores, wipeEpoch, (note) => ({ ...note, ...begun })))) {
      throw new SyncStateStopError({ status: "not_stored", reason: "chain_not_stored" });
    }
  }
  requireSaved(await readLocally(savePendingEntry(stores, writer, built, expected, order)));
  // Under the new key it is still the backup of whoever made it. The diary here
  // counts as based on it only when it was based on the one before.
  if (upload && (opened === null || isSameHead(trust.diaryHead, opened.state.head))) {
    requireSaved(await saveUpload(stores, writer, upload.state));
  }

  const answer = await requestSync(context, (token) =>
    context.api.writeState(token, {
      operation: "append",
      entries: [entry],
      deliveries,
      recoveryPackage,
      blob: upload?.blob ?? null,
      expectedEntry: expected.expectedEntry,
      replaced,
      ...(change.authorization && { authorization: change.authorization }),
    }),
  );
  if (!answer.ok && !mayBeStored(answer.errorCode)) {
    throw stopAtFailure(answer);
  }
  const state = await settlePendingEntry(context);
  if (state.status === "ready" && state.registry.entries[body.seq]?.hash === registry.newest.hash) {
    return { status: "changed", state };
  }
  if (!answer.ok && answer.errorCode === "server_busy") {
    throw stopAtFailure(answer);
  }
  return {
    status: "unconfirmed",
    errorCode: answer.ok ? "invalid_response" : answer.errorCode,
    state,
  };
}
