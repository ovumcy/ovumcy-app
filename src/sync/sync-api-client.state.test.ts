import { answerFirstSteps, PASSWORD } from "../test/opaque-server";
import {
  createSyncAPIClient,
  mapServerErrorKey,
  mapStateErrorKey,
  MAX_REGISTRY_PAGE_BYTES,
  type SyncStateWrite,
} from "./sync-api-client";

jest.mock("expo-crypto", () => ({
  getRandomBytes: (length: number) =>
    jest.requireActual<typeof import("@noble/hashes/utils.js")>("@noble/hashes/utils.js").randomBytes(length),
}));
jest.mock("../security/platform-scrypt", () => ({
  scryptBytes: (input: Uint8Array) =>
    jest
      .requireActual<typeof import("../test/opaque-server")>("../test/opaque-server")
      .stretchForTest(input),
}));

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function clientFor(response: Response) {
  const fetchImpl = jest.fn().mockResolvedValue(response);
  const request = () => {
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    return { url, method: init.method, body: init.body && JSON.parse(init.body as string) };
  };
  const client = createSyncAPIClient("https://sync.example", answerFirstSteps(fetchImpl));
  return { client, request };
}

type Client = ReturnType<typeof createSyncAPIClient>;

const entry = { body: "AA==", sig: "00" };
const blob = {
  schemaVersion: 6,
  generation: 3,
  checksumSHA256: "ab",
  ciphertextBase64: "AAAA",
};
const rawBlob = {
  schema_version: 6,
  generation: 3,
  checksum_sha256: "ab",
  ciphertext_base64: "AAAA",
};
const write: SyncStateWrite = {
  operation: "append",
  entries: [entry],
  deliveries: [entry],
  recoveryPackage: entry,
  blob,
  expectedEntry: "cd",
  replaced: { generation: 2, checksumSHA256: "ef" },
};
const head = { seq: 1, entry_hash: "cd" };

describe("the registry read", () => {
  it("asks for the entries from a position on", async () => {
    const { client, request } = clientFor(jsonResponse({ newest: head, entries: [entry] }));
    await expect(client.getRegistry("session", { fromSeq: 64 })).resolves.toEqual({
      ok: true,
      newest: { seq: 1, entryHash: "cd" },
      entries: [entry],
    });
    expect(request()).toMatchObject({
      url: "https://sync.example/sync/registry?from_seq=64",
      method: "GET",
    });
  });

  it("reads an account without a list", async () => {
    const { client } = clientFor(jsonResponse({ newest: null, entries: [] }));
    await expect(client.getRegistry("session", { fromSeq: 0 })).resolves.toEqual({
      ok: true,
      newest: null,
      entries: [],
    });
  });

  it.each([
    ["no newest entry", { entries: [] }],
    ["a position that is no integer", { newest: { seq: 1.5, entry_hash: "cd" }, entries: [] }],
    ["a negative position", { newest: { seq: -1, entry_hash: "cd" }, entries: [] }],
    ["no hash", { newest: { seq: 1 }, entries: [] }],
    ["no entries", { newest: head }],
    ["a list in place of the page", []],
  ])("does not take a page with %s for an empty account", async (_, page) => {
    const { client } = clientFor(jsonResponse(page));
    await expect(client.getRegistry("session", { fromSeq: 0 })).resolves.toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
  });

  it("stops at a page above the bound", async () => {
    const oversized = new Response(JSON.stringify({ newest: null, entries: [] }), {
      headers: { "Content-Length": String(MAX_REGISTRY_PAGE_BYTES + 1) },
    });
    const { client } = clientFor(oversized);
    await expect(client.getRegistry("session", { fromSeq: 0 })).resolves.toMatchObject({
      ok: false,
    });
  });
});

describe("the sealed epoch keys", () => {
  it("asks for the delivery of one device", async () => {
    const { client, request } = clientFor(jsonResponse(entry));
    await expect(client.getEpochDelivery("session", { deviceID: "ab12" })).resolves.toEqual({
      ok: true,
      delivery: entry,
    });
    expect(request()).toMatchObject({
      url: "https://sync.example/sync/registry/delivery?device_id=ab12",
      method: "GET",
    });
  });

  it("asks for the package of the recovery phrase", async () => {
    const { client, request } = clientFor(
      jsonResponse({ recovery_key_id: "ef", package: entry }),
    );
    await expect(client.getRecoveryPackage("session")).resolves.toEqual({
      ok: true,
      recoveryPackage: entry,
    });
    expect(request()).toMatchObject({
      url: "https://sync.example/sync/recovery-package",
      method: "GET",
    });
  });

  it.each([[{ recovery_key_id: "ef" }], [{ package: null }], [null]])(
    "takes no answer without a package: %j",
    async (answer) => {
      const { client } = clientFor(jsonResponse(answer));
      await expect(client.getRecoveryPackage("session")).resolves.toEqual({
        ok: false,
        errorCode: "invalid_response",
      });
    },
  );

  it.each([
    ["delivery_not_found", (c: Client) => c.getEpochDelivery("session", { deviceID: "ab12" })],
    ["recovery_package_not_found", (c: Client) => c.getRecoveryPackage("session")],
  ])("says %s apart from every other failure", async (error, ask) => {
    const { client } = clientFor(jsonResponse({ error }, 404));
    await expect(ask(client)).resolves.toEqual({ ok: false, errorCode: error });
  });
});

describe("the state write", () => {
  it("names what it replaces", async () => {
    const { client, request } = clientFor(jsonResponse({ newest: head, generation: 3 }));
    await expect(client.writeState("session", write)).resolves.toEqual({
      ok: true,
      newest: { seq: 1, entryHash: "cd" },
      generation: 3,
    });
    expect(request()).toEqual({
      url: "https://sync.example/sync/state",
      method: "POST",
      body: {
        operation: "append",
        entries: [entry],
        deliveries: [entry],
        recovery_package: entry,
        blob: rawBlob,
        expected_registry_hash: "cd",
        expected_generation: 2,
        expected_checksum_sha256: "ef",
      },
    });
  });

  it.each([
    [
      "nothing for a password alone",
      { currentPassword: PASSWORD, code: " " },
      {},
    ],
    [
      "the code beside a password",
      { currentPassword: PASSWORD, code: " 123456 " },
      { code: "123456" },
    ],
    ["the permission of the cloud", { permission: "one use" }, { permission: "one use" }],
  ])("carries %s in the body beside a new phrase", async (_, authorization, fields) => {
    const plain = clientFor(jsonResponse({ newest: head, generation: 3 }));
    await plain.client.writeState("session", write);
    const { client, request } = clientFor(jsonResponse({ newest: head, generation: 3 }));
    await client.writeState("session", { ...write, authorization });
    expect(request().body).toEqual({ ...plain.request().body, ...fields });
  });

  it("says that it expects nothing there", async () => {
    const { client, request } = clientFor(jsonResponse({ newest: head, generation: 3 }));
    await client.writeState("session", { ...write, expectedEntry: null, replaced: null });
    expect(request().body).toMatchObject({
      blob: rawBlob,
      expected_registry_hash: null,
      expected_generation: 0,
      expected_checksum_sha256: null,
    });
  });

  it("names no backup when it brings none", async () => {
    const { client, request } = clientFor(jsonResponse({ newest: head, generation: 2 }));
    await client.writeState("session", { ...write, blob: null, recoveryPackage: null });
    expect(request().body).toEqual({
      operation: "append",
      entries: [entry],
      deliveries: [entry],
      recovery_package: null,
      blob: null,
      expected_registry_hash: "cd",
      expected_generation: 2,
    });
  });

  it.each([{}, { newest: null, generation: 1 }, { newest: head }])(
    "does not take %j for a confirmation",
    async (answer) => {
      const { client } = clientFor(jsonResponse(answer));
      await expect(client.writeState("session", write)).resolves.toEqual({
        ok: false,
        errorCode: "invalid_response",
      });
    },
  );
});

describe("the replacement of the recovery package alone", () => {
  const replacement = {
    recoveryPackage: entry,
    replaces: "ab",
    sig: "12",
    expectedEntry: "cd",
    expectedGeneration: 3,
  };

  it("sends the one form the server takes without an entry, and nothing beside it", async () => {
    const { client, request } = clientFor(jsonResponse({ newest: head, generation: 3 }));
    await expect(client.replaceRecoveryPackage("session", replacement)).resolves.toEqual({
      ok: true,
      newest: { seq: 1, entryHash: "cd" },
      generation: 3,
    });
    expect(request()).toEqual({
      url: "https://sync.example/sync/state",
      method: "POST",
      body: {
        operation: "append",
        entries: [],
        deliveries: [],
        recovery_package: entry,
        package_replacement: { replaces: "ab", sig: "12" },
        expected_registry_hash: "cd",
        expected_generation: 3,
      },
    });
  });

  it("goes with no other state write, where an older server would refuse the member", async () => {
    const { client, request } = clientFor(jsonResponse({ newest: head, generation: 3 }));
    await client.writeState("session", write);
    expect(request().body).not.toHaveProperty("package_replacement");
  });

  it.each([
    ["recovery_package_conflict", 409],
    ["registry_conflict", 409],
    ["stale_generation", 409],
    ["named_entry_missing", 409],
    ["invalid_recovery_package", 400],
    ["invalid_state_write", 400],
    ["invalid_json", 400],
    ["managed_account_step_up", 403],
  ])("tells %s apart", async (error, status) => {
    const { client } = clientFor(jsonResponse({ error }, status));
    await expect(client.replaceRecoveryPackage("session", replacement)).resolves.toEqual({
      ok: false,
      errorCode: error,
    });
  });

  it("does not take an empty answer for a confirmation", async () => {
    const { client } = clientFor(jsonResponse({}));
    await expect(client.replaceRecoveryPackage("session", replacement)).resolves.toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
  });
});

it.each([
  [{ generation: 2, checksumSHA256: "ef" }, 2, "ef"],
  [null, 0, null],
])("sends a backup that replaces %j", async (replaced, generation, checksum) => {
  const stored = { ...rawBlob, ciphertext_size: 3, updated_at: "2026-01-01T00:00:00Z" };
  const { client, request } = clientFor(jsonResponse(stored));
  await expect(client.putBackup("session", { blob, replaced })).resolves.toMatchObject({
    ok: true,
    blob,
  });
  expect(request()).toEqual({
    url: "https://sync.example/sync/blob",
    method: "PUT",
    body: {
      ...rawBlob,
      expected_generation: generation,
      expected_checksum_sha256: checksum,
    },
  });
});

describe("mapStateErrorKey", () => {
  it.each([
    ["delivery_not_found", 404],
    ["registry_conflict", 409],
    ["blob_registry_mismatch", 409],
    ["recovery_package_conflict", 409],
    ["start_over_required", 409],
    ["named_entry_missing", 409],
    ["registry_last_places", 409],
    ["registry_full", 409],
    ["managed_account_step_up", 403],
    ["state_permission_required", 403],
    ["registry_entry_unsupported", 400],
    ["invalid_state_write", 400],
    ["invalid_registry_entry", 400],
    ["invalid_delivery", 400],
    ["invalid_ciphertext", 400],
    ["registry_entry_too_large", 413],
    ["payload_too_large", 413],
  ])("keeps %s, and leaves protocol 1 answers as they were", (key, status) => {
    expect(mapStateErrorKey(key, status)).toBe(key);
    expect(mapServerErrorKey(key, status)).toBe("generic");
  });

  it.each([
    ["stale_generation", 409],
    ["invalid_blob", 400],
    ["invalid_recovery_package", 400],
    ["rate_limited", 429],
    ["a_key_added_later", 400],
    [undefined, 503],
  ])("reads %s as protocol 1 does", (key, status) => {
    expect(mapStateErrorKey(key, status)).toBe(mapServerErrorKey(key, status));
  });

  it("answers a refused write with its key", async () => {
    const { client } = clientFor(jsonResponse({ error: "registry_conflict" }, 409));
    await expect(client.writeState("session", write)).resolves.toEqual({
      ok: false,
      errorCode: "registry_conflict",
    });
  });
});
