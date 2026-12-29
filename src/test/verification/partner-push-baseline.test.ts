import { createEmptyDayLogRecord, type DayLogRecord } from "../../models/day-log";
import type { PartnerShareAccessLevel } from "../../models/partner-share";
import { refreshManagedPartnerSharedProjectionsOnAppActive } from "../../services/managed-partner-share-refresh-service";
import { syncManagedPartnerSharedProjections } from "../../services/managed-partner-share-sync-service";
import {
  createPartnerPushWorld,
  projectionUploads,
  type PartnerPushWorld,
} from "../partner-push-world";

// What the partner summaries a phone uploads tell the managed cloud by their
// size and their number, measured from the app's own code down to the fetch
// boundary. Evidence EV-0015 holds the numbers from before the metadata stage
// (M) of the security program; the assertions pin what is still left of them,
// so sending less has to change them on purpose.

const NOW = new Date("2026-12-19T08:00:00.000Z");
const DAY_COUNTS = [0, 1, 7, 30, 90, 365, 1000];

// The last `count` days up to NOW, one bleeding episode every 28 days.
function dayLogs(count: number, notesLength = 0): DayLogRecord[] {
  return Array.from({ length: count }, (_, index) => ({
    ...createEmptyDayLogRecord(
      new Date(NOW.getTime() - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10),
    ),
    isPeriod: index % 28 < 5,
    cycleStart: index % 28 === 0,
    mood: 3,
    notes: "n".repeat(notesLength),
  }));
}

async function worldWith(levels: PartnerShareAccessLevel[], logs: readonly DayLogRecord[]) {
  const world = await createPartnerPushWorld(levels);
  for (const log of logs) {
    await world.storage.writeDayLogRecord(log);
  }
  return world;
}

// ProtectedTabsLayout runs this once on start and once on every return to the
// foreground.
const open = (world: PartnerPushWorld) =>
  world.requestsDuring(() =>
    refreshManagedPartnerSharedProjectionsOnAppActive(
      world.storage,
      world.syncSecretStore,
      world.partnerShareSecretStore,
      NOW,
    ),
  );

// Today and Calendar run this after every stored save of a day.
const save = (world: PartnerPushWorld, log: DayLogRecord) =>
  world.requestsDuring(async () => {
    await world.storage.writeDayLogRecord(log);
    await syncManagedPartnerSharedProjections(
      world.storage,
      world.syncSecretStore,
      world.partnerShareSecretStore,
      NOW,
    );
  });

async function measureSize(level: PartnerShareAccessLevel, days: number, notesLength = 0) {
  const world = await worldWith([level], dayLogs(days, notesLength));
  const [upload] = projectionUploads(await open(world));
  world.close();
  return {
    days,
    storedBytes: world.projections.get("grant-1")!.ciphertext_size,
    requestBodyBytes: upload!.body.byteLength,
  };
}

type Size = Awaited<ReturnType<typeof measureSize>>;

describe("partner push baseline", () => {
  const sizes: Record<PartnerShareAccessLevel, Size[]> = { summary: [], full: [] };
  let withNotes: Size;

  beforeAll(async () => {
    for (const level of ["summary", "full"] as const) {
      for (const days of DAY_COUNTS) {
        sizes[level].push(await measureSize(level, days));
      }
    }
    withNotes = await measureSize("full", 30, 100);
  }, 120_000);

  it("a full summary grows with every logged day and with note length", () => {
    const stored = sizes.full.map((size) => size.storedBytes);
    expect([...stored].sort((left, right) => left - right)).toEqual(stored);
    expect(new Set(stored).size).toBe(stored.length);
    // The envelope carries the ciphertext as hex: two stored bytes per plaintext byte.
    const thirty = sizes.full.find((size) => size.days === 30)!;
    expect(withNotes.storedBytes - thirty.storedBytes).toBe(30 * 100 * 2);
  });

  it("a reduced summary stays small but its size still differs between diaries", () => {
    const stored = sizes.summary.map((size) => size.storedBytes);
    expect(Math.max(...stored)).toBeLessThan(2048);
    expect(new Set(stored).size).toBeGreaterThan(1);
  });

  // Before, each of these openings and saves made four requests.
  it("three openings upload each grant once, and a saved day uploads nothing", async () => {
    const logs = dayLogs(30);
    const world = await worldWith(["summary", "full"], logs);
    const first = await open(world);
    expect(first.map((exchange) => `${exchange.method} ${exchange.path}`)).toEqual([
      "GET /account/billing",
      "GET /account/partner/access",
      "PUT /account/partner/grants/grant-1/projection",
      "PUT /account/partner/grants/grant-2/projection",
    ]);
    expect(await open(world)).toEqual([]);
    expect(await save(world, { ...logs.at(-1)!, mood: 5 })).toEqual([]);
    expect(await open(world)).toEqual([]);
    world.close();
  });
});
