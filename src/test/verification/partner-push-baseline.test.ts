import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { createEmptyDayLogRecord, type DayLogRecord } from "../../models/day-log";
import type { PartnerShareAccessLevel } from "../../models/partner-share";
import { refreshManagedPartnerSharedProjectionsOnAppActive } from "../../services/managed-partner-share-refresh-service";
import { syncManagedPartnerSharedProjections } from "../../services/managed-partner-share-sync-service";
import {
  createPartnerPushWorld,
  projectionUploads,
  type PartnerPushWorld,
} from "../partner-push-world";

// BEFORE measurement for the metadata stage (M) of the security program: what
// the partner summaries a phone uploads tell the managed cloud by their size and
// their number. The app's own code runs down to the fetch boundary. The
// assertions pin today's leak, so sending less has to change them on purpose.
// OVUMCY_WRITE_METADATA_BASELINE=1 writes the numbers to the evidence file.

const REPORT_PATH = join(
  __dirname,
  "../../../docs/security/evidence/runs/EV-0015-partner-push-before.json",
);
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

describe("partner push baseline (BEFORE the M stage)", () => {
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

  it("every opening uploads every grant again, unchanged or not", async () => {
    const world = await worldWith(["summary", "full"], dayLogs(30));
    for (let opening = 0; opening < 3; opening += 1) {
      const exchanges = await open(world);
      expect(exchanges.map((exchange) => `${exchange.method} ${exchange.path}`)).toEqual([
        "GET /account/billing",
        "GET /account/partner/access",
        "PUT /account/partner/grants/grant-1/projection",
        "PUT /account/partner/grants/grant-2/projection",
      ]);
    }
    world.close();
  });

  it("every saved day uploads every grant, also when the save changed nothing", async () => {
    const logs = dayLogs(30);
    const world = await worldWith(["summary", "full"], logs);
    const last = logs.at(-1)!;
    expect(projectionUploads(await save(world, { ...last, mood: 5 }))).toHaveLength(2);
    expect(projectionUploads(await save(world, { ...last, mood: 5 }))).toHaveLength(2);
    world.close();
  });

  if (process.env.OVUMCY_WRITE_METADATA_BASELINE === "1") {
    it("writes the BEFORE numbers", () => {
      const perDay =
        (sizes.full.at(-1)!.storedBytes - sizes.full[0]!.storedBytes) / DAY_COUNTS.at(-1)!;
      writeFileSync(
        REPORT_PATH,
        `${JSON.stringify(
          {
            measurement: "partner summary uploads: size by access level, number by trigger",
            synthetic: true,
            sizeByAccessLevel: sizes,
            fullBytesPerMinimalDayLog: perDay,
            fullThirtyDaysWith100CharNotes: withNotes,
            storedBytesMeans:
              "ciphertext_size: the UTF-8 JSON envelope the cloud stores (hex ciphertext); requestBodyBytes is the whole PUT body",
            requestsPerTrigger: {
              appStartOrReturnToForeground: {
                billing: 1,
                partnerListing: 1,
                uploadsPerLiveGrant: 1,
              },
              savedDay: { billing: 1, partnerListing: 1, uploadsPerLiveGrant: 1 },
              whenNothingChanged: "the same: every trigger uploads",
            },
            triggersReadInCodeNotDriven:
              "Today and Calendar (each stored autosave, day deletion, manual cycle start), Settings (cycle, tracking, import), pregnancy screens, Backup & sync on load",
            padding: "none",
            notMeasured: {
              requestTimingOnADevice: "NOT TESTED: needs the emulator capture",
              batteryAndCpu: "BLOCKED: no Android device or emulator on the verification host",
            },
          },
          null,
          2,
        )}\n`,
      );
    });
  }
});
