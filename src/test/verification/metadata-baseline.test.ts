import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { fromByteArray } from "base64-js";

import { createEmptyDayLogRecord, type DayLogRecord } from "../../models/day-log";
import { createPregnancyRecord } from "../../models/pregnancy";
import { createDefaultProfileRecord } from "../../models/profile";
import { createRandomSecretHex } from "../../security/payload-crypto";
import { buildSyncPayloadAad, encryptSyncPayload } from "../../security/sync-crypto";
import {
  encodeSyncSnapshot,
  SYNC_SNAPSHOT_SCHEMA_VERSION,
  type SyncSnapshotV4,
} from "../../sync/sync-snapshot-service";
import { createDefaultBootstrapState } from "../../storage/local/storage-contract";

// BEFORE measurement for the metadata stage (M) of the security program: what
// the size of the blob a sync server stores tells it about the account. The
// blob goes through the same encode → AEAD → envelope → base64 steps as an
// upload (sync-client-service uploadSnapshot). The assertions pin today's
// leak, so the M stage's padding has to change them on purpose.
// OVUMCY_WRITE_METADATA_BASELINE=1 writes the numbers to the evidence file.

const REPORT_PATH = join(
  __dirname,
  "../../../docs/security/evidence/runs/EV-0009-metadata-before.json",
);
const GENERATION = 1_766_102_400_000;

function dayLogs(count: number, notesLength = 0): DayLogRecord[] {
  const start = Date.UTC(2025, 0, 1);
  return Array.from({ length: count }, (_, index) => ({
    ...createEmptyDayLogRecord(new Date(start + index * 86_400_000).toISOString().slice(0, 10)),
    isPeriod: index % 28 < 5,
    notes: "n".repeat(notesLength),
  }));
}

function snapshot(overrides: Partial<SyncSnapshotV4>): SyncSnapshotV4 {
  return {
    schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
    createdAt: "2026-12-19T00:00:00.000Z",
    bootstrapState: createDefaultBootstrapState(),
    profile: createDefaultProfileRecord(),
    symptomRecords: [],
    dayLogs: [],
    pregnancies: [],
    kickSessions: [],
    contractionSessions: [],
    postpartumRecords: [],
    screeningResponses: [],
    ...overrides,
  };
}

function storedBlobSize(value: SyncSnapshotV4): { storedBytes: number; base64Chars: number } {
  const envelope = encryptSyncPayload(
    createRandomSecretHex(),
    encodeSyncSnapshot(value),
    buildSyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION, GENERATION),
  );
  const bytes = new TextEncoder().encode(JSON.stringify(envelope));
  return { storedBytes: bytes.byteLength, base64Chars: fromByteArray(bytes).length };
}

const pregnancy = {
  ...createPregnancyRecord({
    edd: "2027-06-01",
    eddBasis: "lmp",
    startedAt: "2026-09-01",
    lmpDate: "2026-08-25",
  }),
  id: "metadata-pregnancy",
};

const DAY_COUNTS = [0, 1, 7, 30, 90, 365, 1000];

describe("metadata baseline: stored blob size (BEFORE the M stage)", () => {
  const byDays = DAY_COUNTS.map((days) => ({ days, ...storedBlobSize(snapshot({ dayLogs: dayLogs(days) })) }));
  const thirty = storedBlobSize(snapshot({ dayLogs: dayLogs(30) }));
  const thirtyWithPregnancy = storedBlobSize(
    snapshot({ dayLogs: dayLogs(30), pregnancies: [pregnancy] }),
  );
  const thirtyWithNotes = storedBlobSize(snapshot({ dayLogs: dayLogs(30, 100) }));

  it("is deterministic in size: no random padding", () => {
    expect(storedBlobSize(snapshot({ dayLogs: dayLogs(30) }))).toEqual(thirty);
  });

  it("grows with every logged day, so the server can count them", () => {
    for (let index = 1; index < byDays.length; index += 1) {
      expect(byDays[index]!.storedBytes).toBeGreaterThan(byDays[index - 1]!.storedBytes);
    }
  });

  it("changes when the pregnancy module holds a record", () => {
    expect(thirtyWithPregnancy.storedBytes).toBeGreaterThan(thirty.storedBytes);
  });

  it("changes with note length", () => {
    // The envelope carries the ciphertext as hex: two stored bytes per plaintext byte.
    expect(thirtyWithNotes.storedBytes - thirty.storedBytes).toBe(30 * 100 * 2);
  });

  if (process.env.OVUMCY_WRITE_METADATA_BASELINE === "1") {
    it("writes the BEFORE numbers", () => {
      const perDay = (byDays.at(-1)!.storedBytes - byDays[0]!.storedBytes) / DAY_COUNTS.at(-1)!;
      writeFileSync(
        REPORT_PATH,
        `${JSON.stringify(
          {
            measurement: "stored sync blob size by account content",
            snapshotSchemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
            synthetic: true,
            byDayLogCount: byDays,
            bytesPerMinimalDayLog: perDay,
            thirtyDays: thirty,
            thirtyDaysWithPregnancyRecord: thirtyWithPregnancy,
            thirtyDaysWith100CharNotes: thirtyWithNotes,
            storedBytesMeans: "UTF-8 JSON envelope the server stores (hex ciphertext); base64Chars is its size in the upload body",
            padding: "none",
            generationField: "wall-clock milliseconds at upload, stored in the clear beside the blob",
            notMeasured: {
              requestTimingAndCadence: "NOT TESTED: needs the emulator capture",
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
