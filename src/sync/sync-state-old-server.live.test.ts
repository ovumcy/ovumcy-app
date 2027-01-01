import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { getSyncStateRunCopy } from "../i18n/sync-state-run-copy";
import { type Account, createAccount, createAppDevice, dayOf } from "../test/app-device";
import { createSyncAPIClient } from "./sync-api-client";

/**
 * The app against a server from before the sign-in that keeps the password on the device,
 * named by OVUMCY_SYNC_LIVE_BASE_URL. Nobody can register or sign in there any more, and a
 * device that is signed in already goes on with its backups. Protocol v2 is refused. It
 * registers accounts, so it runs against this machine only.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));

const liveBaseURL = (process.env.OVUMCY_SYNC_LIVE_BASE_URL ?? "").replace(/\/+$/, "");
const isLocal = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(liveBaseURL);
const describeIfLive = isLocal ? describe : describe.skip;

jest.setTimeout(60_000);

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const nodeFetch = jest.requireActual("node-fetch") as FetchLike;

const DAY = dayOf("2026-03-01", "on the phone");
const REFUSED = { ok: false, errorCode: "sync_server_update_required" };
const DONE = expect.objectContaining({ ok: true });
/** Whatever changes the account's backup, its keys or its list. */
const WRITES = ["putBlob", "putBackup", "writeState", "putRecoveryKey", "rekey"];

/** What an earlier app did, and what its answer means to this one. */
async function registerWithPassword({ login, password }: Account) {
  const answer = await nodeFetch(`${liveBaseURL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login, password }),
  });
  expect(answer.status).toBe(201);
  const { account_id, session_token, session_expires_at } = await answer.json();
  return {
    ok: true,
    auth: {
      accountID: account_id,
      login,
      sessionToken: session_token,
      sessionExpiresAt: session_expires_at,
    },
  } as const;
}

describeIfLive("a server from before the new sign-in", () => {
  const client = createSyncAPIClient(liveBaseURL);

  /** A phone that an earlier app has signed in. */
  async function createSignedInPhone({ hasProtocolV2 = false } = {}) {
    const bodies: string[] = [];
    const phone = createAppDevice(liveBaseURL, "Phone", {
      isEarlierBuild: !hasProtocolV2,
      fetch: (url, init) => {
        bodies.push(String(init?.body ?? ""));
        return nodeFetch(url, init);
      },
    });
    const account = createAccount();
    let session = "";
    phone.putBetween("register", async () => {
      const registered = await registerWithPassword(account);
      session = registered.auth.sessionToken;
      return registered;
    });
    phone.putBetween("putRecoveryKey", async () => {
      const { wrappedKey } = (await phone.secretStore.readSyncSecrets())!;
      const answer = await nodeFetch(`${liveBaseURL}/sync/recovery-key`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}` },
        body: JSON.stringify({
          algorithm: wrappedKey.algorithm,
          kdf: wrappedKey.kdf,
          mnemonic_word_count: wrappedKey.mnemonicWordCount,
          wrap_nonce_hex: wrappedKey.wrapNonceHex,
          wrapped_master_key_hex: wrappedKey.wrappedMasterKeyHex,
          phrase_fingerprint_hex: wrappedKey.phraseFingerprintHex,
          current_password: account.password,
        }),
      });
      expect(answer.status).toBe(200);
      return { ok: true, recoveryKey: wrappedKey };
    });
    await phone.register(account);
    phone.putBetween("putRecoveryKey", null);
    phone.requests.length = 0;
    await phone.writeDay(DAY);
    return { account, bodies, phone };
  }

  it("is asked for an update by a registration, a sign-in and a recovery", async () => {
    const account = createAccount();
    const { auth } = await registerWithPassword(account);
    const stored = await client.putBlob(auth.sessionToken, {
      schemaVersion: 5,
      generation: 1,
      checksumSHA256: "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
      ciphertextBase64: "AQID",
    });
    expect(stored).toMatchObject({ ok: true });

    for (const isEarlierBuild of [true, false]) {
      const bodies: string[] = [];
      const phone = createAppDevice(liveBaseURL, "Phone", {
        isEarlierBuild,
        fetch: (url, init) => {
          bodies.push(String(init?.body ?? ""));
          return nodeFetch(url, init);
        },
      });
      await phone.prepare();
      await phone.writeDay(DAY);
      const fresh = createAccount();
      await expect(phone.signIn(fresh, "register")).rejects.toThrow("server_update_required");
      await expect(phone.signIn(account)).rejects.toThrow("server_update_required");
      const phrase =
        "legal winner thank year wave sausage worth useful legal winner thank yellow";
      expect(await phone.recover(account, phrase)).toMatchObject({
        ok: false,
        errorCode: "server_update_required",
      });
      // The password went nowhere, and nothing of the phone or the account changed.
      expect(bodies.filter((body) => body !== "")).not.toEqual([]);
      for (const { password } of [account, fresh]) {
        expect(bodies.join("\n")).not.toContain(password);
      }
      expect(phone.requests.filter(({ method }) => WRITES.includes(method))).toEqual([]);
      expect(await phone.readDays()).toEqual([DAY]);
    }
    expect(await client.getBlob(auth.sessionToken)).toMatchObject({
      ok: true,
      blob: { generation: 1, ciphertextBase64: "AQID" },
    });
  });

  it("still takes and gives the backups of a device that is signed in", async () => {
    const { account, bodies, phone } = await createSignedInPhone();
    expect(await phone.upload()).toEqual(DONE);
    expect(await phone.restore()).toEqual(DONE);
    for (const act of [() => phone.makeRecoveryCode(), () => phone.deleteAccount()]) {
      expect(await act()).toMatchObject({ ok: false, errorCode: "server_update_required" });
    }
    expect(bodies.join("\n")).not.toContain(account.password);
    expect(await phone.readDays()).toEqual([DAY]);
    expect(await phone.readCapabilities()).toEqual(DONE);
  });

  it("is asked for an update by protocol v2, and gets no backup and no key", async () => {
    expect(await client.getCapabilities("")).not.toMatchObject({
      capabilities: { protocolVersions: expect.arrayContaining([2]) },
    });
    const { phone } = await createSignedInPhone({ hasProtocolV2: true });
    for (const run of [phone.upload, phone.restore, phone.readList, phone.changePhrase]) {
      expect(await run()).toEqual(REFUSED);
    }
    expect(await phone.restart()).toMatchObject(REFUSED);
    expect(phone.requests.filter(({ method }) => WRITES.includes(method))).toEqual([]);
    const session = await phone.readSession();
    expect(await client.getBlob(session)).toEqual({ ok: false, errorCode: "blob_not_found" });
    expect(await client.getRecoveryKey(session)).toMatchObject({ ok: false });
    expect(await phone.readDays()).toEqual([DAY]);
  });
});

it.each(SUPPORTED_INTERFACE_LANGUAGES)("has words for that in %s", (language) => {
  const { errors } = getSyncStateRunCopy(language);
  expect(errors.sync_server_update_required.trim()).not.toBe("");
  expect(errors.sync_server_update_required).not.toBe(errors.sync_not_available_yet);
});
