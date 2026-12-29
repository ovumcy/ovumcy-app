import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { PartnerShareAccessLevel } from "../models/partner-share";
import { createPregnancyRecord } from "../models/pregnancy";
import { decryptPartnerSharedProjection } from "../security/partner-share-crypto";
import {
  createPartnerPushWorld,
  projectionUploads,
  type PartnerPushWorld,
  type ServerGrant,
} from "../test/partner-push-world";
import { jsonResponse, type CapturedExchange } from "../test/verification/traffic-harness";
import { resetManagedPartnerProjectionPushBackoff } from "./managed-partner-projection-backoff";
import type { PartnerPushTrigger } from "./managed-partner-push-policy";
import { refreshManagedPartnerSharedProjectionsOnAppActive } from "./managed-partner-share-refresh-service";
import { clearManagedPartnerGrantKey } from "./managed-partner-share-service";
import { syncManagedPartnerSharedProjections } from "./managed-partner-share-sync-service";

const HOUR = 60 * 60 * 1000;
const START = new Date("2026-12-19T08:00:00.000Z").getTime();

let clock = START;
let world: PartnerPushWorld;

const at = (elapsed: number) => {
  clock = START + elapsed;
};

const day = (date: string, extra: Partial<DayLogRecord> = {}): DayLogRecord => ({
  ...createEmptyDayLogRecord(date),
  mood: 3,
  ...extra,
});

const FIRST_DAY = day("2026-12-10", { isPeriod: true, cycleStart: true });
const SECOND_DAY = day("2026-12-11", { isPeriod: true, notes: "tired" });

const open = (store = world.partnerShareSecretStore) =>
  world.requestsDuring(() =>
    refreshManagedPartnerSharedProjectionsOnAppActive(
      world.storage,
      world.syncSecretStore,
      store,
      new Date(clock),
    ),
  );

const push = (trigger?: PartnerPushTrigger) =>
  world.requestsDuring(() =>
    syncManagedPartnerSharedProjections(
      world.storage,
      world.syncSecretStore,
      world.partnerShareSecretStore,
      new Date(clock),
      trigger,
    ),
  );

const save = async (log: DayLogRecord) => {
  await world.storage.writeDayLogRecord(log);
  return push();
};

const removeDay = async (date: string) => {
  await world.storage.deleteDayLogRecord(date);
  return push({ entryRemoved: true });
};

const partnerReads = (grant: ServerGrant = world.grants[0]!) => {
  const stored = world.projections.get(grant.id)!;
  return decryptPartnerSharedProjection(world.grantKeyHex(grant), {
    grantID: stored.grant_id,
    accessLevel: stored.access_level,
    schemaVersion: stored.schema_version as never,
    checksumSHA256: stored.checksum_sha256,
    ciphertextBase64: stored.ciphertext_base64,
  });
};
const partnerDates = () => partnerReads().dayLogs.map((log) => log.date);

const uploadCount = (exchanges: readonly CapturedExchange[]) =>
  projectionUploads(exchanges).length;

const noConnection = () => {
  throw new TypeError("Network request failed");
};
const connected = () => null;
const onProjection = (status: number, error: string) => (path: string) =>
  path.endsWith("/projection") ? jsonResponse(status, { error }) : null;

async function shareWith(...levels: PartnerShareAccessLevel[]) {
  world = await createPartnerPushWorld(levels);
  await world.storage.writeDayLogRecord(FIRST_DAY);
  await world.storage.writeDayLogRecord(SECOND_DAY);
}

describe("when a partner summary leaves the phone", () => {
  beforeEach(() => {
    at(0);
    jest.spyOn(Date, "now").mockImplementation(() => clock);
  });

  afterEach(() => {
    world.close();
    resetManagedPartnerProjectionPushBackoff();
    jest.restoreAllMocks();
  });

  it("sends a new share at the first opening, then nothing while nothing changes", async () => {
    await shareWith("summary", "full");
    expect(uploadCount(await open())).toBe(2);

    for (const elapsed of [1, 7, 30, 71]) {
      at(elapsed * HOUR);
      expect(await open()).toEqual([]);
      expect(await push()).toEqual([]);
    }
  });

  it("holds a changed entry for the first opening after six hours", async () => {
    await shareWith("summary", "full");
    await open();

    at(HOUR);
    // A period day: the summary level shows it too.
    expect(await save(day("2026-12-19", { isPeriod: true }))).toEqual([]);
    expect(await open()).toEqual([]);
    at(6 * HOUR - 1);
    expect(await open()).toEqual([]);
    at(6 * HOUR);
    // A save is never what sends an ordinary change: it would show the server
    // the moment of the entry.
    expect(await save(day("2026-12-18"))).toEqual([]);
    expect(uploadCount(await open())).toBe(2);
    expect(partnerReads(world.grants[1]).dayLogs.map((log) => log.date)).toEqual([
      "2026-12-10",
      "2026-12-11",
      "2026-12-18",
      "2026-12-19",
    ]);
    expect(await open()).toEqual([]);
  });

  it.each([["summary"], ["full"]] as const)(
    "sends nothing for a change a %s partner cannot see",
    async (level) => {
      await shareWith(level);
      await open();

      at(7 * HOUR);
      await world.storage.writeDayLogRecord({ ...SECOND_DAY, weightKg: 61 });
      expect(await open()).toEqual([]);
    },
  );

  it("sends a deleted day at once", async () => {
    await shareWith("full");
    await open();

    at(60_000);
    expect(uploadCount(await removeDay(SECOND_DAY.date))).toBe(1);
    expect(partnerDates()).toEqual([FIRST_DAY.date]);
  });

  it("sends at once a day that no longer holds anything, whoever wrote it", async () => {
    await shareWith("full");
    await open();

    at(60_000);
    expect(uploadCount(await save(createEmptyDayLogRecord(SECOND_DAY.date)))).toBe(1);
    expect(partnerDates()).toEqual([FIRST_DAY.date]);
  });

  it("sends a deletion made offline at the next chance, also after a restart", async () => {
    await shareWith("full");
    await open();

    at(60_000);
    // Another day was added first, so the number of days does not give it away.
    await save(day("2026-12-19"));
    world.cloud.answer = noConnection;
    await removeDay(SECOND_DAY.date);
    expect(partnerDates()).toContain(SECOND_DAY.date);

    world.cloud.answer = connected;
    at(120_000);
    expect(uploadCount(await open(world.openPartnerShareSecretStore()))).toBe(1);
    expect(partnerDates()).toEqual([FIRST_DAY.date, "2026-12-19"]);
    at(180_000);
    expect(await push()).toEqual([]);
  });

  it("forgets an unsent deletion once the day is back as it was", async () => {
    await shareWith("full");
    await open();

    world.cloud.answer = noConnection;
    await removeDay(SECOND_DAY.date);
    world.cloud.answer = connected;
    expect(await save(SECOND_DAY)).toEqual([]);
    // Later changes wait again.
    expect(await save(day("2026-12-19"))).toEqual([]);
  });

  it("sends a deletion that comes while another push runs", async () => {
    await shareWith("full");
    await open();

    at(60_000);
    const uploads = projectionUploads(
      await world.requestsDuring(async () => {
        await world.storage.writeDayLogRecord(day("2026-12-19"));
        const run = (trigger: PartnerPushTrigger) =>
          syncManagedPartnerSharedProjections(
            world.storage,
            world.syncSecretStore,
            world.partnerShareSecretStore,
            new Date(clock),
            trigger,
          );
        const running = run({});
        await world.storage.deleteDayLogRecord(SECOND_DAY.date);
        await Promise.all([running, run({ entryRemoved: true }), run({ appOpened: true })]);
      }),
    );
    expect(uploads.length).toBeGreaterThan(0);
    expect(partnerDates()).toEqual([FIRST_DAY.date, "2026-12-19"]);
  });

  it("sends the start and the end of a pregnancy at once", async () => {
    await shareWith("summary");
    await open();

    at(60_000);
    const pregnancy = createPregnancyRecord({
      edd: "2027-09-16",
      eddBasis: "lmp",
      startedAt: "2026-12-19",
    });
    await world.storage.writePregnancyRecord(pregnancy);
    expect(uploadCount(await push())).toBe(1);
    expect(partnerReads().profile.unpredictableCycle).toBe(true);

    at(120_000);
    await world.storage.writePregnancyRecord({
      ...pregnancy,
      status: "ended",
      endedAt: "2026-12-19",
      endReason: "loss",
    });
    expect(uploadCount(await push())).toBe(1);
  });

  it("sends a renewed invite at once under the new key", async () => {
    await shareWith("full");
    await open();

    at(60_000);
    const renewed = { accessLevel: "full", sourceInviteID: "invite-9" } as const;
    await world.holdInvite(renewed);
    world.openInvites.push(renewed);
    // Not accepted yet: the opening only asks.
    expect((await open()).map((exchange) => exchange.path)).toEqual([
      "/account/billing",
      "/account/partner/access",
    ]);
    world.openInvites.pop();
    Object.assign(world.grants[0]!, renewed);
    expect(uploadCount(await open())).toBe(1);
    expect(partnerDates()).toEqual([FIRST_DAY.date, SECOND_DAY.date]);
  });

  it("makes no request once sharing has ended", async () => {
    await shareWith("full");
    await open();
    await clearManagedPartnerGrantKey(world.partnerShareSecretStore, "grant-1");

    at(100 * HOUR);
    expect(await removeDay(SECOND_DAY.date)).toEqual([]);
    expect(await open()).toEqual([]);
  });

  it("drops a share ended on another phone after one listing", async () => {
    await shareWith("full");
    await open();
    world.grants[0]!.revokedAt = "2026-12-19T09:00:00.000Z";

    at(100 * HOUR);
    expect(uploadCount(await open())).toBe(0);
    at(200 * HOUR);
    expect(await open()).toEqual([]);
  });

  it("refreshes an unchanged summary at an opening after three days", async () => {
    await shareWith("summary");
    await open();

    at(72 * HOUR - 1);
    expect(await open()).toEqual([]);
    at(72 * HOUR);
    expect(await push()).toEqual([]);
    expect(uploadCount(await open())).toBe(1);
    expect(partnerReads().generatedAt).toBe(new Date(clock).toISOString());
    expect(await open()).toEqual([]);
  });

  it.each([
    ["no connection", noConnection],
    ["a rate limit", onProjection(429, "rate_limited")],
    ["a server failure at the listing", (path: string) =>
      path === "/account/partner/access" ? jsonResponse(503, { error: "unavailable" }) : null],
    ["a server failure at billing", (path: string) =>
      path === "/account/billing" ? jsonResponse(503, { error: "unavailable" }) : null],
  ])("tries a push that failed on %s again at the next opening", async (_label, answer) => {
    await shareWith("full");
    await open();
    at(7 * HOUR);
    await save(day("2026-12-19"));
    world.cloud.answer = answer;
    await open();
    expect(partnerDates()).not.toContain("2026-12-19");

    world.cloud.answer = connected;
    // Past the longest back-off, well inside the interval.
    at(7 * HOUR + 16 * 60_000);
    expect(uploadCount(await open())).toBe(1);
    expect(partnerDates()).toContain("2026-12-19");
  });

  it.each([
    ["the summary", onProjection(400, "invalid_partner_projection")],
    ["the plan", (path: string) =>
      path === "/account/billing"
        ? jsonResponse(200, { has_active_plan: false, premium_features: {} })
        : null],
  ])("asks again only after the interval when the server refused %s", async (_label, answer) => {
    await shareWith("full");
    await open();
    at(7 * HOUR);
    await save(day("2026-12-19"));
    world.cloud.answer = answer;
    expect((await open()).length).toBeGreaterThan(0);

    world.cloud.answer = connected;
    at(8 * HOUR);
    expect(await open()).toEqual([]);
    at(13 * HOUR);
    expect(uploadCount(await open())).toBe(1);
    expect(partnerDates()).toContain("2026-12-19");
  });

  it("asks again only after the interval when the first summary was refused", async () => {
    await shareWith("full");
    world.cloud.answer = onProjection(400, "invalid_partner_projection");
    await open();

    world.cloud.answer = connected;
    at(HOUR);
    expect(await open()).toEqual([]);
    at(6 * HOUR);
    expect(uploadCount(await open())).toBe(1);
    expect(partnerDates()).toEqual([FIRST_DAY.date, SECOND_DAY.date]);
  });

  it("still sends a deletion while the last answer was a refusal", async () => {
    await shareWith("full");
    await open();
    at(7 * HOUR);
    await save(day("2026-12-19"));
    world.cloud.answer = onProjection(400, "invalid_partner_projection");
    await open();
    world.cloud.answer = connected;

    at(8 * HOUR);
    expect(uploadCount(await removeDay(SECOND_DAY.date))).toBe(1);
    expect(partnerDates()).toEqual([FIRST_DAY.date, "2026-12-19"]);
  });

  it("sends an offline deletion and a pregnancy at the next chance after a refusal", async () => {
    await shareWith("full");
    await open();
    at(7 * HOUR);
    await save(day("2026-12-19"));
    world.cloud.answer = onProjection(400, "invalid_partner_projection");
    await open();
    at(8 * HOUR);
    world.cloud.answer = noConnection;
    await removeDay(SECOND_DAY.date);
    world.cloud.answer = connected;
    expect(uploadCount(await open())).toBe(1);
    expect(partnerDates()).toEqual([FIRST_DAY.date, "2026-12-19"]);

    at(15 * HOUR);
    await save(day("2026-12-18"));
    world.cloud.answer = onProjection(400, "invalid_partner_projection");
    await open();
    world.cloud.answer = connected;
    at(16 * HOUR);
    await world.storage.writePregnancyRecord(
      createPregnancyRecord({ edd: "2027-09-16", eddBasis: "lmp", startedAt: "2026-12-19" }),
    );
    expect(uploadCount(await push())).toBe(1);
    expect(partnerReads().profile.unpredictableCycle).toBe(true);
  });

  it("asks once for a deletion that the server refuses", async () => {
    await shareWith("full");
    await open();
    world.cloud.answer = onProjection(400, "invalid_partner_projection");
    at(HOUR);
    expect(uploadCount(await removeDay(SECOND_DAY.date))).toBe(1);
    at(2 * HOUR);
    expect(await open()).toEqual([]);
    at(7 * HOUR);
    expect(uploadCount(await open())).toBe(1);
  });

  it("keeps sending when the clock went back", async () => {
    await shareWith("full");
    await open();

    at(-400 * 24 * HOUR);
    await save(day("2026-12-19"));
    expect(uploadCount(await open())).toBe(1);
    // And counts from the new time.
    at(-400 * 24 * HOUR + HOUR);
    expect(await open()).toEqual([]);
  });

  it("records a push under the key it was made with only", async () => {
    await shareWith("full");
    world.cloud.answer = (path) => {
      if (path.endsWith("/projection")) {
        void clearManagedPartnerGrantKey(world.partnerShareSecretStore, "grant-1");
      }
      return null;
    };
    await open();

    const secrets = await world.partnerShareSecretStore.readPartnerShareSecrets();
    expect(secrets.ownerPushStateByGrantID).toEqual({});
  });

  it("remembers under 200 characters for each share", async () => {
    await shareWith("full");
    await open();

    const { ownerPushStateByGrantID } =
      await world.partnerShareSecretStore.readPartnerShareSecrets();
    expect(JSON.stringify(ownerPushStateByGrantID).length).toBeLessThan(200);
  });
});
