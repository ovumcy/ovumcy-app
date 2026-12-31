import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { getSyncStateRunCopy } from "../i18n/sync-state-run-copy";
import { createAccount, createAppDevice, dayOf } from "../test/app-device";
import { createSyncAPIClient } from "./sync-api-client";

/**
 * Protocol v2 against the oldest server that this app supports today, which does not know
 * it: OVUMCY_SYNC_LIVE_BASE_URL names one. The app has to ask for an update of the server
 * and to leave everything there as it is. It registers accounts, so it runs against this
 * machine only.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));

const liveBaseURL = (process.env.OVUMCY_SYNC_LIVE_BASE_URL ?? "").replace(/\/+$/, "");
const isLocal = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(liveBaseURL);
const describeIfLive = isLocal ? describe : describe.skip;

jest.setTimeout(60_000);

const DAY = dayOf("2026-03-01", "on the phone");
const REFUSED = { ok: false, errorCode: "sync_server_update_required" };
/** Whatever changes the account's backup, its keys or its list. */
const WRITES = ["putBlob", "putBackup", "writeState", "putRecoveryKey", "rekey"];

describeIfLive("a server without protocol v2", () => {
  const client = createSyncAPIClient(liveBaseURL);

  it("is asked for an update, and gets no backup and no key", async () => {
    expect(await client.getCapabilities("")).not.toMatchObject({
      capabilities: { protocolVersions: expect.arrayContaining([2]) },
    });
    const phone = createAppDevice(liveBaseURL, "Phone");
    await phone.register(createAccount());
    await phone.writeDay(DAY);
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

  it("keeps the backup of an earlier app when a phrase is entered on a new device", async () => {
    const account = createAccount();
    const registered = await client.register(account);
    const session = (registered as Extract<typeof registered, { ok: true }>).auth.sessionToken;
    const stored = await client.putBlob(session, {
      schemaVersion: 5,
      generation: 1,
      checksumSHA256: "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
      ciphertextBase64: "AQID",
    });
    expect(stored).toMatchObject({ ok: true });
    const phone = createAppDevice(liveBaseURL, "Phone");
    await phone.writeDay(DAY);
    const phrase = "legal winner thank year wave sausage worth useful legal winner thank yellow";
    expect(await phone.recover(account, phrase)).toEqual(REFUSED);
    expect(phone.asked.joins).toEqual([]);
    expect(phone.requests.filter(({ method }) => WRITES.includes(method))).toEqual([]);
    expect(await client.getBlob(session)).toMatchObject({
      ok: true,
      blob: { generation: 1, ciphertextBase64: "AQID" },
    });
    expect(await phone.readDays()).toEqual([DAY]);
  });
});

it.each(SUPPORTED_INTERFACE_LANGUAGES)("has words for that in %s", (language) => {
  const { errors } = getSyncStateRunCopy(language);
  expect(errors.sync_server_update_required.trim()).not.toBe("");
  expect(errors.sync_server_update_required).not.toBe(errors.sync_not_available_yet);
});
