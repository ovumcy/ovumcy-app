import { createEmptyDayLogRecord } from "../models/day-log";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { buildLocalExportArtifact, loadLocalExportState } from "./export-service";
import { MAX_IMPORT_FILE_BYTES } from "./import-limits";

describe("MAX_IMPORT_FILE_BYTES", () => {
  it("takes the app's own export of thirty years with a full-length note every day", async () => {
    const storage = createVolatileWebAppStorage();
    const days = 28;
    for (let day = 1; day <= days; day += 1) {
      await storage.writeDayLogRecord({
        ...createEmptyDayLogRecord(`2026-01-${String(day).padStart(2, "0")}` as "2026-01-01"),
        isPeriod: true,
        cycleFactorKeys: ["stress", "travel"],
        symptomIDs: ["cramps", "headache", "fatigue"],
        // Two bytes a character, the longest note a day keeps.
        notes: "я".repeat(2000),
      });
    }

    const now = new Date(2026, 0, 28);
    const { state } = await loadLocalExportState(storage, now);
    const result = await buildLocalExportArtifact(storage, state, "json", now);
    if (!result.ok) {
      throw new Error("the export was refused");
    }

    const bytesPerDay = new TextEncoder().encode(String(result.artifact.content)).length / days;
    expect(bytesPerDay * 365.25 * 30).toBeLessThan(MAX_IMPORT_FILE_BYTES);
  });
});
