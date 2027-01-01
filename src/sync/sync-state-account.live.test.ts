import { type Account, type AppDevice, createAccount, createAppDevice, dayOf } from "../test/app-device";
import { FULL_DIARY, readFullDiary, writeFullDiary } from "../test/full-diary";
import { type OwnServer, startOwnSyncServer } from "../test/own-live-server";

/**
 * The account on a server of one's own under protocol v2: its sign-in with a second
 * factor, a password reset that waits, and its deletion. The test starts a real
 * ovumcy-sync-community itself, from the program that OVUMCY_SYNC_LIVE_SERVER_BIN names,
 * because it counts the rows of the database and uses up the limit for wrong codes.
 */

jest.mock("expo/fetch", () => ({ fetch: jest.requireActual("node-fetch") }));

const binary = process.env.OVUMCY_SYNC_LIVE_SERVER_BIN ?? "";
const describeIfLive = binary ? describe : describe.skip;

jest.setTimeout(180_000);

const A = dayOf("2026-03-01", "first day, on the phone");
const B = dayOf("2026-03-02", "second day, on the tablet");
const D = dayOf("2026-03-04", "fourth day, on the phone");

/** Unlike `toMatchObject` it shows the error code of a refusal. */
const DONE = expect.objectContaining({ ok: true });
/** The server takes five wrong codes in this time. */
const CODE_WINDOW_SECONDS = 15 * 60;

describeIfLive("an account on a server of one's own under protocol v2", () => {
  let server: OwnServer;

  beforeAll(async () => {
    server = await startOwnSyncServer(binary);
  });
  afterAll(() => server?.stop());

  async function join(account: Account, phrase: string, label: string, kept: AppDevice[]) {
    const device = createAppDevice(server.baseURL, label);
    for (const one of kept) {
      device.typed.keepCodes.push(await one.readCode());
    }
    expect(await device.recover(account, phrase)).toEqual(DONE);
    return device;
  }

  /** An account that the phone began with one day. */
  async function setUp() {
    const account = createAccount();
    const phone = createAppDevice(server.baseURL, "Phone");
    const phrase = await phone.register(account);
    await phone.writeDay(A);
    expect(await phone.upload()).toEqual(DONE);
    return { account, phone, phrase };
  }

  it("carries every kind of record to another device", async () => {
    const account = createAccount();
    const phone = createAppDevice(server.baseURL, "Phone");
    const phrase = await phone.register(account);
    await writeFullDiary(phone.storage, "a note");
    expect(await phone.upload()).toEqual(DONE);

    const tablet = await join(account, phrase, "Tablet", [phone]);
    expect(await readFullDiary(tablet.storage)).toMatchObject(FULL_DIARY);
    expect(await readFullDiary(tablet.storage)).toEqual(await readFullDiary(phone.storage));

    await tablet.writeDay(B);
    expect(await tablet.upload()).toEqual(DONE);
    expect(await phone.restore()).toEqual(expect.objectContaining({ ok: true, entriesLeftOut: 0 }));
    expect(await readFullDiary(phone.storage)).toEqual(await readFullDiary(tablet.storage));
    expect(await readFullDiary(phone.storage)).toMatchObject({
      ...FULL_DIARY,
      days: [{ date: "2026-03-02" }, ...FULL_DIARY.days],
    });
  });

  it("gives no session for the password alone once it wants a code", async () => {
    const { account, phone, phrase } = await setUp();
    const authenticator = await phone.turnOnTwoFactor();
    const tablet = createAppDevice(server.baseURL, "Tablet");
    tablet.typed.keepCodes.push(await phone.readCode());

    tablet.person.readCode = authenticator.readWrongCode;
    await expect(tablet.recover(account, phrase)).rejects.toThrow("totp_invalid_code");
    expect((await tablet.secretStore.readSyncSecrets())?.authSessionToken ?? null).toBeNull();
    expect(await tablet.readDays()).toEqual([]);

    tablet.person.readCode = authenticator.readCode;
    expect(await tablet.recover(account, phrase)).toEqual(DONE);
    expect(await tablet.readSession()).toEqual(expect.any(String));
    expect(await tablet.readDays()).toEqual([A]);
    await phone.signIn(account);
    expect(await phone.restore()).toEqual(DONE);
  });

  it("holds a password reset without a code, and takes its cancel", async () => {
    const { account, phone } = await setUp();
    const { recoveryCode } = await phone.turnOnTwoFactor();
    expect(await phone.readTwoFactor()).toMatchObject({ twoFactorEnabled: true });
    expect((await phone.readTwoFactor())?.pendingPasswordReset).toBeUndefined();

    const { password } = createAccount();
    const reset = await phone.resetPassword(recoveryCode!, password);
    expect(reset).toEqual(expect.objectContaining({ ok: true, signedOut: false }));
    if (!reset.ok || !reset.pending) {
      throw new Error("the reset does not wait");
    }
    const effectiveAt = Date.parse(reset.pending.effectiveAt ?? "");
    expect(effectiveAt).toBeGreaterThan(Date.now());
    const waiting = await phone.readTwoFactor();
    expect(Date.parse(waiting?.pendingPasswordReset?.effectiveAt ?? "")).toBe(effectiveAt);
    // Until then nothing has changed.
    await phone.writeDay(D);
    expect(await phone.upload()).toEqual(DONE);

    const cancelled = await phone.cancelPasswordReset();
    expect(cancelled).toMatchObject({ ok: true, recoveryCode: expect.any(String), signedOut: true });
    expect([recoveryCode, reset.recoveryCode]).not.toContain(cancelled.ok && cancelled.recoveryCode);

    // Only the old password signs in, and list, backup and diary are as before.
    await expect(phone.signIn({ ...account, password })).rejects.toThrow("invalid_credentials");
    await phone.signIn(account);
    expect((await phone.readTwoFactor())?.pendingPasswordReset).toBeUndefined();
    expect(await phone.restore()).toEqual(DONE);
    expect(await phone.readDays()).toEqual([A, D]);
  });

  it("looks at no more than five wrong codes, and changes nothing", async () => {
    const { account, phone, phrase } = await setUp();
    const tablet = await join(account, phrase, "Tablet", [phone]);
    const authenticator = await phone.turnOnTwoFactor();
    const problems: (string | null)[] = [];
    phone.person.askForCredentials = async ({ problem }) => {
      problems.push(problem);
      // The sixth one would be right.
      const readCode = problems.length > 5 ? authenticator.readCode : authenticator.readWrongCode;
      return { currentPassword: account.password, code: await readCode() };
    };

    const refused = await phone.changePhrase();
    expect(refused).toMatchObject({ ok: false, errorCode: "rate_limited" });
    expect(problems).toEqual([null, ...Array(5).fill("totp_invalid_code")]);
    const { retryAfterSeconds } = refused as { retryAfterSeconds?: number };
    expect(retryAfterSeconds).toBeGreaterThan(0);
    expect(retryAfterSeconds).toBeLessThanOrEqual(CODE_WINDOW_SECONDS);

    const list = await phone.readList();
    expect(list).toMatchObject({ ok: true, isCurrentList: true });
    expect((list as Extract<typeof list, { ok: true }>).devices.map(({ deviceID }) => deviceID)).toEqual(
      [await phone.readID(), await tablet.readID()],
    );
    await phone.writeDay(D);
    expect(await phone.upload()).toEqual(DONE);
    expect(await phone.readDays()).toEqual([A, D]);
  });

  it("is gone from the database after its deletion, and no other one is touched", async () => {
    const other = await setUp();
    const before = server.countRows();

    const { account, phone, phrase } = await setUp();
    const tablet = await join(account, phrase, "Tablet", [phone]);
    await phone.turnOnTwoFactor();
    expect(await phone.changePhrase()).toEqual(DONE);
    expect(await phone.upload()).toEqual(DONE);
    const grown = server.countRows();
    for (const table of ["accounts", "devices", "sessions", "encrypted_blobs", "device_registry_entries"]) {
      expect([table, grown[table]! > before[table]!]).toEqual([table, true]);
    }

    expect(await phone.deleteAccount()).toEqual({ ok: true });
    // The ids of used proofs belong to no account; the server drops them by their age.
    const withoutProofs = ({ opaque_used_tickets: _, ...rows }: Record<string, number>) => rows;
    expect(withoutProofs(server.countRows())).toEqual(withoutProofs(before));
    expect(await phone.readDays()).toEqual([]);
    expect(await phone.secretStore.readSyncSecrets()).toBeNull();
    expect(await phone.deviceKeyStore.readDeviceKeySeeds()).toMatchObject({ status: "absent" });

    // The other device keeps its diary, and reaches nothing any more.
    expect(await tablet.restore()).toEqual({ ok: false, errorCode: "unauthorized" });
    expect(await tablet.readDays()).toEqual([A]);
    await expect(tablet.signIn(account)).rejects.toThrow("invalid_credentials");

    await other.phone.writeDay(D);
    expect(await other.phone.upload()).toEqual(DONE);
    const laptop = await join(other.account, other.phrase, "Laptop", [other.phone]);
    expect(await laptop.readDays()).toEqual([A, D]);
  });
});
