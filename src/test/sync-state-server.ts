import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import { createDeviceKeyStore } from "../security/device-key-store";
import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import {
  checkBackupEnvelope,
  parseBackupEnvelope,
  sealBackupEnvelope,
} from "../security/protocol-v2-backup-envelope";
import { sealEpochKey } from "../security/protocol-v2-epoch-seal";
import {
  openRecoveryPackage,
  sealEpochDeliveries,
  sealRecoveryPackage,
} from "../security/protocol-v2-key-delivery";
import { buildRecoveryKeyId, type ProtocolV2Keys } from "../security/protocol-v2-keys";
import {
  findListedDevice,
  type VerifiedRegistry,
  verifyRegistryChain,
} from "../security/protocol-v2-registry";
import { type BuiltEntry, joinRegistry } from "../security/protocol-v2-registry-builder";
import { acceptRegistryWithPhrase } from "../security/protocol-v2-registry-trust";
import {
  hashRegistryEntry,
  signEpochDelivery,
  verifyEd25519Strict,
  verifyEpochDeliverySignature,
} from "../security/protocol-v2-signature";
import {
  decodeEpochDeliveryBody,
  encodeEpochDeliveryBody,
} from "../security/protocol-v2-signed-json";
import { type SignedObject, writeSignedObject } from "../security/protocol-v2-signed-object";
import type { StoredEpochKey } from "../security/registry-trust-record";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { savePendingEntry } from "../sync/device-registry-state";
import type {
  SyncBackupUpload,
  SyncPackageReplacement,
  SyncStateErrorCode,
  SyncStateWrite,
  SyncStoredBackup,
} from "../sync/sync-api-client";
import type { SyncBlobRecord } from "../sync/sync-contract";
import { readPresentState, type SyncStateContext } from "../sync/sync-state-read";
import type { WriteContext } from "../sync/sync-state-write";
import { readSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import { built, phrase } from "./registry-fixture";
import { createInMemorySecureStoreBackend } from "./secure-store-inventory";

/**
 * One account of a sync server under protocol v2, in memory. It judges a write
 * in the order of the real one (ovumcy-sync-community, `WriteState`), and shows
 * whatever a test puts into `state`, as a hostile server would.
 */

type Method = keyof SyncStateContext["api"];
type ServerState = {
  entries: SignedObject[];
  deliveries: SignedObject[];
  recoveryPackage: SignedObject | null;
  blob: SyncBlobRecord | null;
};
/**
 * What a new phrase needs beside the entry, for the two kinds of accounts: the password
 * and a code that is used once, or a permission that is used once.
 */
export type StepUp =
  | { password: string; code?: string }
  | { permissions: { permission: string; recoveryKeyID: string; operation: string }[] };
/** Stands between the phone and the server for one request; `send` is the server. */
type Interceptor = (send: () => Promise<unknown>) => Promise<unknown>;

const refuse = (errorCode: SyncStateErrorCode) => ({ ok: false as const, errorCode });

export const LOST = refuse("network_failed");
export const lostRequest: Interceptor = async () => LOST;
export const lostAnswer: Interceptor = async (send) => {
  await send();
  return LOST;
};

export function createSyncStateServer({ pageSize = 512 } = {}) {
  let state: ServerState = {
    entries: [],
    deliveries: [],
    recoveryPackage: null,
    blob: null,
  };
  /** Null takes every phrase. */
  let stepUp: StepUp | null = null;
  /** The entry that the service of a cloud account remembers, and this server lacks. */
  let named: string | null = null;
  /** Protocol 1 stored a recovery package here. No read of protocol 2 shows it. */
  let hasEarlierPackage = false;
  const waiting: { method: Method; intercept: Interceptor }[] = [];
  const requests: { method: Method; input: unknown }[] = [];

  function handle<R>(method: Method, input: unknown, serve: () => R): Promise<R> {
    requests.push({ method, input });
    const index = waiting.findIndex((next) => next.method === method);
    const send = async () => serve();
    if (index < 0) {
      return send();
    }
    const [{ intercept }] = waiting.splice(index, 1) as [(typeof waiting)[number]];
    return intercept(send) as Promise<R>;
  }

  const api: SyncStateContext["api"] = {
    getRegistry: (_, { fromSeq }) =>
      handle("getRegistry", { fromSeq }, () => {
        const newest = headOf(state.entries);
        const entries = state.entries.slice(fromSeq, fromSeq + pageSize);
        return { ok: true as const, newest, entries };
      }),
    getBlob: () =>
      handle("getBlob", null, () =>
        state.blob
          ? { ok: true as const, blob: state.blob }
          : { ok: false as const, errorCode: "blob_not_found" as const },
      ),
    getEpochDelivery: (_, { deviceID }) =>
      handle("getEpochDelivery", { deviceID }, () => {
        const delivery = state.deliveries.find((one) => recipientOf(one) === deviceID);
        return delivery
          ? { ok: true as const, delivery }
          : { ok: false as const, errorCode: "delivery_not_found" as const };
      }),
    getRecoveryPackage: () =>
      handle("getRecoveryPackage", null, () =>
        state.recoveryPackage
          ? { ok: true as const, recoveryPackage: state.recoveryPackage }
          : { ok: false as const, errorCode: "recovery_package_not_found" as const },
      ),
    putBackup: (_, input) =>
      handle("putBackup", input, () => {
        const refusal = isNamed(input.replaced)
          ? judgeBlob(registryOf(state.entries), input.blob)
          : "invalid_blob";
        if (refusal) {
          return refuse(refusal);
        }
        if (named !== null) {
          return refuse("named_entry_missing");
        }
        if (!isStoredGeneration(input.replaced) || !isStoredChecksum(input.replaced)) {
          return refuse("stale_generation");
        }
        const blob = recordOf(input.blob);
        state = { ...state, blob };
        return { ok: true as const, blob };
      }),
    writeState: (_, input) => handle("writeState", input, () => write(input)),
    replaceRecoveryPackage: (_, input) =>
      handle("replaceRecoveryPackage", input, () => replacePackage(input)),
  };

  function isStoredGeneration(replaced: SyncStoredBackup | null): boolean {
    return (replaced?.generation ?? 0) === (state.blob?.generation ?? 0);
  }

  /** After a restore of the server two backups can have carried one generation. */
  function isStoredChecksum(replaced: SyncStoredBackup | null): boolean {
    return replaced?.checksumSHA256 === state.blob?.checksumSHA256;
  }

  /** The one write without an entry. */
  function replacePackage(input: SyncPackageReplacement) {
    const { recoveryPackage, replaces, sig, expectedEntry, expectedGeneration } = input;
    if (!isHash(replaces) || !isHash(expectedEntry) || expectedGeneration < 0) {
      return refuse("invalid_state_write");
    }
    const registry = registryOf(state.entries);
    if (registry?.newest.hash !== expectedEntry) {
      return refuse("registry_conflict");
    }
    if (expectedGeneration !== (state.blob?.generation ?? 0)) {
      return refuse("stale_generation");
    }
    const { body, hash } = registry.newest;
    const sender = findPackageSender(registry, recoveryPackage);
    // The sender signs the hash that the request names, stored or not.
    const message = concatBytes(
      utf8ToBytes("ovumcy/v2/package-replace-sig"),
      hexToBytes(body.scope_id),
      hexToBytes(hash),
      hexToBytes(replaces),
      sha256(toByteArray(recoveryPackage.body)),
    );
    if (
      sender === null ||
      !verifyEd25519Strict(hexToBytes(sender.sig_pk), message, hexToBytes(sig))
    ) {
      return refuse("invalid_recovery_package");
    }
    if (state.recoveryPackage === null || packageHash(state.recoveryPackage) !== replaces) {
      return refuse("recovery_package_conflict");
    }
    state = { ...state, recoveryPackage };
    return {
      ok: true as const,
      newest: { seq: body.seq, entryHash: hash },
      generation: expectedGeneration,
    };
  }

  /** Checked before the objects, so a wrong password says nothing about them. */
  function isPasswordRight({ authorization }: SyncStateWrite): boolean {
    const password =
      authorization && "currentPassword" in authorization && authorization.currentPassword;
    return stepUp === null || "permissions" in stepUp || password === stepUp.password;
  }

  /** Checked after everything else, so a refused request uses neither up. */
  function spendStepUp(
    { authorization }: SyncStateWrite,
    { newest }: VerifiedRegistry,
    operation: string,
  ): SyncStateErrorCode | null {
    if (stepUp === null) {
      return null;
    }
    if ("permissions" in stepUp) {
      const recoveryKeyID = buildRecoveryKeyId(toByteArray(newest.body.recovery_kem_pk));
      const given = authorization && "permission" in authorization && authorization.permission;
      const index = stepUp.permissions.findIndex(
        (one) =>
          one.permission === given &&
          one.recoveryKeyID === recoveryKeyID &&
          one.operation === operation,
      );
      if (index < 0) {
        return "state_permission_required";
      }
      stepUp.permissions.splice(index, 1);
      return null;
    }
    const { code } = stepUp;
    if (code === undefined) {
      return null;
    }
    if (!authorization || !("code" in authorization) || authorization.code !== code) {
      return "totp_invalid_code";
    }
    stepUp.code = String(Number(code) + 1);
    return null;
  }

  /** For which operation a cloud account needs a permission; null for none. */
  function permitOperation({ operation, entries }: SyncStateWrite, returnsNamed: boolean) {
    if (operation === "start_over" && !returnsNamed) {
      return "start_over";
    }
    const known = returnsNamed ? entries.findIndex(({ body }) => bodyHash(body) === named) : -1;
    return entries.slice(known + 1).some(({ cosig }) => cosig !== undefined)
      ? "phrase_change"
      : null;
  }

  function write(input: SyncStateWrite) {
    if (input.entries.length === 0 || (input.blob && !isNamed(input.replaced))) {
      return refuse("invalid_state_write");
    }
    const startsOver = input.operation === "start_over";
    const needsStepUp = startsOver || input.entries.some(({ cosig }) => cosig !== undefined);
    if (needsStepUp && !isPasswordRight(input)) {
      return refuse("invalid_current_password");
    }
    if ((headOf(state.entries)?.entryHash ?? null) !== input.expectedEntry) {
      return refuse("registry_conflict");
    }
    if (!startsOver && state.entries.length === 0 && (state.blob || hasEarlierPackage)) {
      return refuse("start_over_required");
    }
    if (!isStoredGeneration(input.replaced)) {
      return refuse("stale_generation");
    }
    const before = startsOver ? null : registryOf(state.entries);
    const entries = startsOver ? [...input.entries] : [...state.entries, ...input.entries];
    const checked = verifyRegistryChain(entries);
    if (!checked.ok) {
      return refuse("invalid_registry_entry");
    }
    const returnsNamed = input.entries.some(({ body }) => bodyHash(body) === named);
    if (!startsOver && named !== null && !returnsNamed) {
      return refuse("named_entry_missing");
    }
    const { epoch, devices, scope_id: scopeID } = checked.registry.newest.body;
    if (startsOver && registryOf(state.entries)?.newest.body.scope_id === scopeID) {
      return refuse("invalid_registry_entry");
    }
    const startsEpoch = epoch !== before?.newest.body.epoch;
    if (
      startsEpoch &&
      (!input.blob || !input.recoveryPackage || input.deliveries.length !== devices.length)
    ) {
      return refuse("invalid_state_write");
    }
    if (input.recoveryPackage && !findPackageSender(checked.registry, input.recoveryPackage)) {
      return refuse("invalid_recovery_package");
    }
    const refusal = input.blob && judgeBlob(checked.registry, input.blob);
    if (refusal) {
      return refuse(refusal);
    }
    if (input.blob && !isStoredChecksum(input.replaced)) {
      return refuse("stale_generation");
    }
    const operation =
      stepUp && "permissions" in stepUp
        ? permitOperation(input, returnsNamed)
        : needsStepUp
          ? input.operation
          : null;
    const stepUpRefusal = operation && spendStepUp(input, checked.registry, operation);
    if (stepUpRefusal) {
      return refuse(stepUpRefusal);
    }
    named = null;
    hasEarlierPackage = false;
    const replacedRecipients = input.deliveries.map(recipientOf);
    const kept = startsEpoch
      ? []
      : state.deliveries.filter((one) => !replacedRecipients.includes(recipientOf(one)));
    state = {
      entries,
      deliveries: [...kept, ...input.deliveries],
      recoveryPackage: input.recoveryPackage ?? state.recoveryPackage,
      blob: input.blob ? recordOf(input.blob) : state.blob,
    };
    const { newest } = checked.registry;
    return {
      ok: true as const,
      newest: { seq: newest.body.seq, entryHash: newest.hash },
      generation: state.blob?.generation ?? 0,
    };
  }

  return {
    api,
    requests,
    /** The bodies of the requests of one kind, in order. */
    sent: (method: Method) =>
      requests.filter((request) => request.method === method).map(({ input }) => input),
    /** The next request of this kind goes through `intercept`; several wait in turn. */
    intercept(method: Method, intercept: Interceptor) {
      waiting.push({ method, intercept });
    },
    /** From now on a phrase change needs this. Returns what it needed before. */
    requireStepUp(next: StepUp | null): StepUp | null {
      const before = stepUp;
      stepUp = next;
      return before;
    },
    /** As after a sign-in to the cloud: the service names an entry that is not here. */
    nameEntry(entryHash: string | null) {
      named = entryHash;
    },
    keepEarlierPackage() {
      hasEarlierPackage = true;
    },
    get state() {
      return state;
    },
    set state(next: ServerState) {
      state = next;
    },
  };
}

export type SyncStateServer = ReturnType<typeof createSyncStateServer>;

export function registryOf(entries: readonly SignedObject[]): VerifiedRegistry | null {
  if (entries.length === 0) {
    return null;
  }
  const checked = verifyRegistryChain(entries);
  return (checked as Extract<typeof checked, { ok: true }>).registry;
}

/** What names the newest entry, also of a list that is no valid one. */
function headOf(entries: readonly SignedObject[]) {
  const newest = entries.at(-1);
  return newest ? { seq: entries.length - 1, entryHash: bodyHash(newest.body) } : null;
}

function bodyHash(body: string): string {
  return bytesToHex(hashRegistryEntry(toByteArray(body)));
}

function recipientOf({ body }: SignedObject): unknown {
  return JSON.parse(new TextDecoder().decode(toByteArray(body))).recipient_id;
}

/** How a replacement names a stored recovery package. */
export function packageHash({ body }: SignedObject): string {
  return bytesToHex(sha256(toByteArray(body)));
}

function isHash(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

/** The listed device that sealed this package for the newest entry; null for any other object. */
function findPackageSender({ newest }: VerifiedRegistry, { body: text, sig }: SignedObject) {
  const bytes = toByteArray(text);
  const body = decodeEpochDeliveryBody(bytes);
  const sender = findListedDevice(newest.body, body.sender_id);
  return sender &&
    body.recipient_id === "recovery" &&
    body.registry_hash === newest.hash &&
    body.scope_id === newest.body.scope_id &&
    body.epoch === newest.body.epoch &&
    verifyEpochDeliverySignature(hexToBytes(sender.sig_pk), bytes, hexToBytes(sig))
    ? sender
    : null;
}

/** A sealed key as `sender` signs it, holding another key than the list commits to. */
export function sealWrongKey(
  honest: SignedObject,
  recipient: Pick<ProtocolV2Keys, "kemPublicKey">,
  sender: StoredDeviceKeys,
): SignedObject {
  const body = decodeEpochDeliveryBody(toByteArray(honest.body));
  const { recipient_id: recipientID } = body;
  const { enc, ct } = sealEpochKey(recipient.kemPublicKey, new Uint8Array(32).fill(7), {
    scopeId: hexToBytes(body.scope_id),
    epoch: body.epoch,
    registryHash: hexToBytes(body.registry_hash),
    recipient: recipientID === "recovery" ? recipientID : hexToBytes(recipientID),
  });
  const sealed = { enc: fromByteArray(enc), ct: fromByteArray(ct) };
  const bytes = encodeEpochDeliveryBody({ ...body, ...sealed, sender_id: sender.deviceID });
  return writeSignedObject(bytes, signEpochDelivery(sender.keys.signingSeed, bytes));
}

/** Whether a request with a backup says in a readable form which one it replaces. */
function isNamed(replaced: SyncStoredBackup | null): boolean {
  return (
    replaced === null ||
    (replaced.generation > 0 && /^[0-9a-f]{64}$/.test(replaced.checksumSHA256))
  );
}

function judgeBlob(
  registry: VerifiedRegistry | null,
  { schemaVersion, generation, ciphertextBase64 }: SyncBackupUpload,
): SyncStateErrorCode | null {
  const parsed = parseBackupEnvelope(toByteArray(ciphertextBase64));
  if (!registry || !parsed.ok || schemaVersion !== 6 || parsed.envelope.counter !== generation) {
    return "invalid_blob";
  }
  const { body } = registry.newest;
  const author = findListedDevice(body, bytesToHex(parsed.envelope.authorId));
  const checked = checkBackupEnvelope(parsed.envelope, {
    scopeId: hexToBytes(body.scope_id),
    registrySeq: body.seq,
    epoch: body.epoch,
    authorSigningKey: author ? hexToBytes(author.sig_pk) : null,
    newestBackup: null,
  });
  if (checked.ok) {
    return null;
  }
  return checked.reason === "bad_signature" ? "invalid_blob" : "blob_registry_mismatch";
}

function recordOf(blob: SyncBackupUpload): SyncBlobRecord {
  return {
    ...blob,
    ciphertextSize: toByteArray(blob.ciphertextBase64).length,
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

/** A backup as another build, or another device, makes it. */
export function sealedBlob(input: {
  registry: VerifiedRegistry;
  author: StoredDeviceKeys;
  epochKey: StoredEpochKey;
  counter: number;
  snapshot: Uint8Array;
  prevHead: Uint8Array;
}): SyncBlobRecord {
  const { registry, author, epochKey, counter, snapshot } = input;
  const { body } = registry.newest;
  const { envelope } = sealBackupEnvelope({
    header: {
      scopeId: hexToBytes(body.scope_id),
      epoch: epochKey.epoch,
      counter,
      registrySeq: body.seq,
      prevHead: input.prevHead,
      authorId: hexToBytes(author.deviceID),
    },
    snapshot,
    epochKey: epochKey.key,
    signingSeed: author.keys.signingSeed,
  });
  return recordOf({
    schemaVersion: 6,
    generation: counter,
    checksumSHA256: bytesToHex(sha256(envelope)),
    ciphertextBase64: fromByteArray(envelope),
  });
}

/** A protocol 1 backup, as far as this protocol looks at one. */
export const earlierBlob: SyncBlobRecord = recordOf({
  schemaVersion: 5,
  generation: 7,
  checksumSHA256: bytesToHex(sha256(new Uint8Array([1, 2, 3]))),
  ciphertextBase64: fromByteArray(new Uint8Array([1, 2, 3])),
});

/** All of it is in its storage: a further call is what a restarted app does. */
export type Phone = { context: WriteContext };

/** A phone with its own storage and no keys yet. */
export function createPhone(
  server: Pick<SyncStateServer, "api">,
  name: string,
  changes: Partial<WriteContext> = {},
): Phone {
  const context = {
    deviceID: bytesToHex(sha256(new TextEncoder().encode(name))).slice(0, 32),
    api: server.api,
    callSync: <R>(call: (sessionToken: string) => Promise<R>) => call("session"),
    stores: {
      keyStore: createDeviceKeyStore(createInMemorySecureStoreBackend()),
      storage: createVolatileWebAppStorage(),
    },
    wipeEpoch: readSyncWipeEpoch(),
    isCurrent: () => true,
    ...changes,
  };
  return { context };
}

/** Joins the list with the phrase, as unit tests of the state need it. */
export async function joinWithPhrase(
  { context }: Phone,
  server: SyncStateServer,
  recovery = phrase,
): Promise<BuiltEntry> {
  const { deviceID, stores, wipeEpoch } = context;
  const keys = (await ensureDeviceKeys(
    stores.keyStore,
    deviceID,
    wipeEpoch,
  )) as unknown as StoredDeviceKeys;
  const accepted = acceptRegistryWithPhrase(server.state.entries, recovery);
  const { registry } = accepted as Extract<typeof accepted, { ok: true }>;
  const opened = openRecoveryPackage(server.state.recoveryPackage, registry, recovery);
  const joined = built(
    joinRegistry({
      registry,
      device: keys,
      label: "Second",
      recovery,
      removeDeviceIDs: [],
      epochKey: (opened as Extract<typeof opened, { ok: true }>).epochKey,
    }),
  );
  const replaced = server.state.blob;
  const expectedEntry = registry.newest.hash;
  await savePendingEntry(stores, { device: keys, wipeEpoch }, joined, {
    expectedEntry,
    expectedGeneration: replaced?.generation ?? 0,
    expectedChecksum: undefined,
  });
  await writeEntry(server, joined, keys);
  await readPresentState(context);
  return joined;
}

/**
 * Puts an entry there, with the objects a phone sends beside it. An entry that
 * starts an epoch brings a backup; without `blob` it is one nobody reads.
 */
export async function writeEntry(
  server: SyncStateServer,
  { entry, registry, epochKey }: BuiltEntry,
  sender: StoredDeviceKeys,
  blob: SyncBackupUpload | null = null,
): Promise<void> {
  const source = { registry, sender, epochKey };
  const before = registryOf(server.state.entries)!.newest.body;
  const sealNext = ({ generation, ciphertextBase64 }: SyncBackupUpload) => {
    const { envelope } = parseBackupEnvelope(toByteArray(ciphertextBase64)) as {
      envelope: { head: Uint8Array };
    };
    return sealedBlob({
      registry,
      author: sender,
      epochKey,
      counter: generation + 1,
      snapshot: new Uint8Array(1),
      prevHead: envelope.head,
    });
  };
  const startsEpoch = registry.newest.body.epoch !== before.epoch;
  // Another device of the account: what it is asked for is right.
  const stepUp = server.requireStepUp(null);
  const result = await server.api.writeState("session", {
    operation: "append",
    entries: [entry],
    deliveries: sealEpochDeliveries(source),
    recoveryPackage: sealRecoveryPackage(source),
    blob: blob === null && startsEpoch ? sealNext(server.state.blob!) : blob,
    expectedEntry: registry.newest.body.prev,
    replaced: server.state.blob,
  });
  server.requireStepUp(stepUp);
  expect(result).toMatchObject({ ok: true });
}
