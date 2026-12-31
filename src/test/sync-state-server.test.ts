import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { toByteArray } from "base64-js";

import {
  sealEpochDeliveries,
  sealRecoveryPackage,
} from "../security/protocol-v2-key-delivery";
import { buildRecoveryKeyId } from "../security/protocol-v2-keys";
import { changePhrase, renameDevice } from "../security/protocol-v2-registry-builder";
import { signPackageReplacement } from "../security/protocol-v2-signature";
import type { SignedObject } from "../security/protocol-v2-signed-object";
import type {
  SyncBackupUpload,
  SyncPackageReplacement,
  SyncStateWrite,
} from "../sync/sync-api-client";
import { readPresentState, type ReadyState } from "../sync/sync-state-read";
import { createFirstState } from "../sync/sync-state-write";
import {
  built,
  deviceNamed,
  otherPhrase,
  phrase,
  PHRASE_FINGERPRINT,
  twoDevices,
} from "./registry-fixture";
import {
  createPhone,
  createSyncStateServer,
  earlierBlob,
  joinWithPhrase,
  packageHash,
  sealedBlob,
} from "./sync-state-server";

/** The refusals of the real server that the tests of the sync state lean on. */

async function setUp() {
  const server = createSyncStateServer();
  const phone = createPhone(server, "phone");
  await createFirstState(phone.context, {
    label: "Phone",
    recovery: phrase,
    phraseFingerprint: PHRASE_FINGERPRINT,
    snapshot: utf8ToBytes("first"),
    maxBlobBytes: 1 << 20,
  });
  const [write] = server.sent("writeState") as [SyncStateWrite];
  const { registry, device, epochKey, trust } = (await readPresentState(
    phone.context,
  )) as ReadyState;
  const seal = (changes: Partial<Parameters<typeof sealedBlob>[0]> = {}) =>
    sealedBlob({
      registry,
      author: device,
      epochKey: epochKey!,
      counter: 2,
      snapshot: utf8ToBytes("second"),
      prevHead: trust.backup!.head,
      ...changes,
    });
  return { server, write, device, registry, epochKey: epochKey!, seal };
}

describe("the server of the sync state tests", () => {
  it("takes a backup only for a list, and only of a device in it", async () => {
    const { server, device, seal } = await setUp();
    const put = (blob: SyncBackupUpload) =>
      server.api.putBackup("session", { blob, replaced: server.state.blob });

    const stranger = deviceNamed("stranger");
    const forged = { ...stranger, deviceID: device.deviceID };
    for (const [blob, errorCode] of [
      [seal({ author: stranger }), "blob_registry_mismatch"],
      [seal({ author: forged }), "invalid_blob"],
      [seal({ registry: twoDevices().first.registry }), "blob_registry_mismatch"],
      [{ ...seal(), generation: 3 }, "invalid_blob"],
      [{ ...seal(), schemaVersion: 5 }, "invalid_blob"],
      [earlierBlob, "invalid_blob"],
    ] as const) {
      expect(await put(blob)).toEqual({ ok: false, errorCode });
    }
    expect(
      await server.api.putBackup("session", { blob: seal(), replaced: null }),
    ).toEqual({ ok: false, errorCode: "stale_generation" });
    expect(await put(seal())).toMatchObject({ ok: true, blob: { generation: 2 } });

    const empty = createSyncStateServer();
    expect(
      await empty.api.putBackup("session", { blob: seal(), replaced: null }),
    ).toEqual({ ok: false, errorCode: "invalid_blob" });
  });

  it("judges a state write in the order of the real one", async () => {
    const { write, seal } = await setUp();
    const server = createSyncStateServer();
    const send = (changes: Partial<SyncStateWrite>) =>
      server.api.writeState("session", { ...write, ...changes });
    const refused = (errorCode: string) => ({ ok: false, errorCode });

    expect(await send({ expectedEntry: "ab" })).toEqual(refused("registry_conflict"));
    expect(await send({ replaced: seal() })).toEqual(refused("stale_generation"));
    expect(await send({ entries: [] })).toEqual(refused("invalid_state_write"));
    expect(await send({ blob: earlierBlob })).toEqual(refused("invalid_blob"));
    server.state = { ...server.state, blob: earlierBlob };
    expect(await send({})).toEqual(refused("start_over_required"));

    server.state = { ...server.state, blob: null };
    for (const missing of [{ blob: null }, { recoveryPackage: null }, { deliveries: [] }]) {
      expect(await send(missing)).toEqual(refused("invalid_state_write"));
    }
    // A delivery is the same object, made for a device.
    expect(await send({ recoveryPackage: write.deliveries[0]! })).toEqual(
      refused("invalid_recovery_package"),
    );
    expect(server.state.entries).toEqual([]);
    expect(await send({})).toMatchObject({ ok: true, generation: 1 });
  });

  it("wants the password before it looks at a new phrase, and the code after everything", async () => {
    const { server, registry, device, epochKey, seal } = await setUp();
    const entry = built(
      changePhrase({ registry, signer: device, epochKey, newPhrase: otherPhrase }),
    );
    const source = { registry: entry.registry, sender: device, epochKey: entry.epochKey };
    const change: SyncStateWrite = {
      operation: "append",
      entries: [entry.entry],
      deliveries: sealEpochDeliveries(source),
      recoveryPackage: sealRecoveryPackage(source),
      blob: seal({ registry: entry.registry, epochKey: entry.epochKey }),
      expectedEntry: registry.newest.hash,
      replaced: server.state.blob,
    };
    const send = (
      authorization: SyncStateWrite["authorization"],
      changes: Partial<SyncStateWrite> = {},
    ) =>
      server.api.writeState("session", {
        ...change,
        ...(authorization && { authorization }),
        ...changes,
      });
    const refused = (errorCode: string) => ({ ok: false, errorCode });
    const before = server.state;

    server.requireStepUp({ password: "right", code: "123456" });
    const conflict = { expectedEntry: "ab" };
    expect(await send(undefined)).toEqual(refused("invalid_current_password"));
    expect(await send({ currentPassword: "wrong" }, conflict)).toEqual(
      refused("invalid_current_password"),
    );
    expect(await send({ currentPassword: "right" }, conflict)).toEqual(
      refused("registry_conflict"),
    );
    expect(await send({ currentPassword: "right" })).toEqual(refused("totp_invalid_code"));
    expect(await send({ permission: "right" })).toEqual(refused("invalid_current_password"));

    const recoveryKeyID = buildRecoveryKeyId(otherPhrase.kemPublicKey);
    const permissions = [
      { permission: "for another phrase", recoveryKeyID: "ab", operation: "phrase_change" },
      { permission: "for this one", recoveryKeyID, operation: "phrase_change" },
    ];
    server.requireStepUp({ permissions });
    for (const given of [undefined, "unknown", "for another phrase"]) {
      expect(await send(given === undefined ? given : { permission: given })).toEqual(
        refused("state_permission_required"),
      );
    }
    expect(server.state).toBe(before);
    expect(await send({ permission: "for this one" })).toMatchObject({ ok: true });
    expect(permissions).toHaveLength(1);

    server.state = before;
    const account = { password: "right", code: "123456" };
    server.requireStepUp(account);
    const authorization = { currentPassword: "right", code: "123456" };
    expect(await send(authorization)).toMatchObject({ ok: true });
    server.state = before;
    expect(await send(authorization)).toEqual(refused("totp_invalid_code"));
    server.requireStepUp({ password: "right" });
    expect(await send({ currentPassword: "right" })).toMatchObject({ ok: true });
  });

  it("replaces the recovery package alone in the order of the real one", async () => {
    const { server, write, device, registry, epochKey } = await setUp();
    const { body: entry, hash } = registry.newest;
    const stored = server.state.recoveryPackage!;
    const seal = (sender = device) => sealRecoveryPackage({ registry, sender, epochKey });
    const signed = (
      recoveryPackage: SignedObject,
      { signer = device, over = stored, entryHash = hash } = {},
    ): SyncPackageReplacement => ({
      recoveryPackage,
      replaces: packageHash(over),
      sig: bytesToHex(
        signPackageReplacement(signer.keys.signingSeed, {
          scopeId: hexToBytes(entry.scope_id),
          entryHash: hexToBytes(entryHash),
          storedBody: toByteArray(over.body),
          newBody: toByteArray(recoveryPackage.body),
        }),
      ),
      expectedEntry: hash,
      expectedGeneration: 1,
    });
    const send = (input: SyncPackageReplacement) =>
      server.api.replaceRecoveryPackage("session", input);
    const good = signed(seal());
    const stranger = { ...deviceNamed("stranger"), deviceID: device.deviceID };

    for (const [input, errorCode] of [
      [{ ...good, replaces: good.replaces.toUpperCase() }, "invalid_state_write"],
      [{ ...good, expectedEntry: "ab" }, "invalid_state_write"],
      [{ ...good, expectedEntry: "ab".repeat(32), expectedGeneration: 7 }, "registry_conflict"],
      [{ ...signed(write.deliveries[0]!), expectedGeneration: 7 }, "stale_generation"],
      [signed(write.deliveries[0]!), "invalid_recovery_package"],
      [{ ...good, recoveryPackage: seal() }, "invalid_recovery_package"],
      [signed(seal(), { signer: stranger }), "invalid_recovery_package"],
      [signed(seal(), { entryHash: "ab".repeat(32) }), "invalid_recovery_package"],
      [signed(seal(), { over: seal() }), "recovery_package_conflict"],
    ] as const) {
      expect(await send(input)).toEqual({ ok: false, errorCode });
    }
    expect(server.state.recoveryPackage).toBe(stored);

    const { entries, blob, deliveries } = server.state;
    expect(await send(good)).toEqual({
      ok: true,
      newest: { seq: entry.seq, entryHash: hash },
      generation: 1,
    });
    expect(server.state).toEqual({
      entries,
      blob,
      deliveries,
      recoveryPackage: good.recoveryPackage,
    });
    // An earlier request names a package that is gone.
    expect(await send(good)).toEqual({ ok: false, errorCode: "recovery_package_conflict" });
  });

  it("hands out the epoch key sealed to one device, and the one sealed to the phrase", async () => {
    const { server, write, device } = await setUp();
    const { deviceID } = device;
    expect(await server.api.getEpochDelivery("session", { deviceID })).toEqual({
      ok: true,
      delivery: write.deliveries[0],
    });
    expect(await server.api.getRecoveryPackage("session")).toEqual({
      ok: true,
      recoveryPackage: write.recoveryPackage,
    });
    expect(
      await server.api.getEpochDelivery("session", { deviceID: "ab".repeat(16) }),
    ).toEqual({ ok: false, errorCode: "delivery_not_found" });
    expect(await createSyncStateServer().api.getRecoveryPackage("session")).toEqual({
      ok: false,
      errorCode: "recovery_package_not_found",
    });
  });

  it("replaces the backup that a write names by its checksum, and no other", async () => {
    const { server, write, seal } = await setUp();
    const stored = server.state.blob!;
    const { entries } = server.state;
    // The first entry again, in the place where a later one goes: judged after the form.
    const state = { ...write, expectedEntry: null, blob: seal() };
    const named = (checksumSHA256: string, generation = 1) => ({ generation, checksumSHA256 });

    for (const [replaced, put, append] of [
      [named("ab".repeat(32)), "stale_generation", "registry_conflict"],
      [named(stored.checksumSHA256.toUpperCase()), "invalid_blob", "invalid_state_write"],
      [named(""), "invalid_blob", "invalid_state_write"],
      [named(stored.checksumSHA256, 0), "invalid_blob", "invalid_state_write"],
    ] as const) {
      expect(await server.api.putBackup("session", { blob: seal(), replaced })).toEqual({
        ok: false,
        errorCode: put,
      });
      expect(await server.api.writeState("session", { ...state, replaced })).toEqual({
        ok: false,
        errorCode: append,
      });
    }
    expect(server.state).toMatchObject({ blob: stored, entries });
  });

  it("holds a state write to the checksum only when it brings a backup", async () => {
    const { server, write, device, registry, epochKey, seal } = await setUp();
    const renamed = built(
      renameDevice({
        registry,
        signer: device,
        deviceID: device.deviceID,
        label: "Renamed",
        epochKey,
      }),
    );
    const next: SyncStateWrite = {
      ...write,
      entries: [renamed.entry],
      deliveries: [],
      recoveryPackage: null,
      blob: seal({ registry: renamed.registry }),
      expectedEntry: registry.newest.hash,
      // As after a restore: the number that is stored, and another backup under it.
      replaced: { generation: 1, checksumSHA256: "ab".repeat(32) },
    };
    expect(await server.api.writeState("session", next)).toEqual({
      ok: false,
      errorCode: "stale_generation",
    });
    expect(await server.api.writeState("session", { ...next, blob: null })).toMatchObject({
      ok: true,
      generation: 1,
    });
  });

  it("lets a phone join a list without a backup", async () => {
    const { server } = await setUp();
    server.state = { ...server.state, blob: null };
    const tablet = createPhone(server, "tablet");
    await joinWithPhrase(tablet, server);
    expect(await readPresentState(tablet.context)).toMatchObject({
      status: "ready",
      isListed: true,
      trust: { backup: null },
      backup: { status: "none" },
    });
  });
});
