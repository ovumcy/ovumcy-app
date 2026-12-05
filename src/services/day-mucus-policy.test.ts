import {
  DAY_CERVICAL_MUCUS_VALUES,
  DAY_MUCUS_APPEARANCE_VALUES,
  DAY_MUCUS_SENSATION_VALUES,
  createEmptyDayLogRecord,
  type DayLogRecord,
} from "../models/day-log";
import { createDefaultProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { buildNextDayLogRecordPatch } from "./day-log-editor-service";
import { sanitizeDayLogRecord } from "./day-log-policy";
import {
  dayHasPeakMucus,
  deriveDayCervicalMucus,
  isPeakDayMucus,
  legacyDayMucusPair,
  resolveDayMucusPair,
} from "./day-mucus-policy";
import { buildExportCSVRows } from "./export-service";
import { inferEggWhiteOvulationDate } from "./observed-ovulation-service";
import { buildPartnerSharedProjectionPayload } from "./partner-shared-projection-service";

function day(date: string, fields: Partial<DayLogRecord>): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), ...fields };
}

describe("cervical mucus pair (ovumcy-web WEB-586)", () => {
  it("reads peak mucus as the more fertile of the two observations", () => {
    for (const sensation of DAY_MUCUS_SENSATION_VALUES) {
      for (const appearance of DAY_MUCUS_APPEARANCE_VALUES) {
        expect(isPeakDayMucus(sensation, appearance)).toBe(
          sensation === "wet" || appearance === "stretchy",
        );
        expect(deriveDayCervicalMucus(sensation, appearance) === "eggwhite").toBe(
          isPeakDayMucus(sensation, appearance),
        );
      }
    }
    expect(deriveDayCervicalMucus("moist", "creamy")).toBe("creamy");
    expect(deriveDayCervicalMucus("dry", "creamy")).toBe("creamy");
    expect(deriveDayCervicalMucus("moist", "none")).toBe("moist");
    expect(deriveDayCervicalMucus("dry", "none")).toBe("dry");
    expect(deriveDayCervicalMucus("none", "none")).toBe("none");
  });

  it("maps every legacy value onto the pair and derives it back unchanged", () => {
    expect(legacyDayMucusPair("dry")).toEqual(["dry", "none"]);
    expect(legacyDayMucusPair("moist")).toEqual(["moist", "none"]);
    expect(legacyDayMucusPair("creamy")).toEqual(["none", "creamy"]);
    expect(legacyDayMucusPair("eggwhite")).toEqual(["none", "stretchy"]);
    expect(legacyDayMucusPair("none")).toEqual(["none", "none"]);
    for (const legacy of DAY_CERVICAL_MUCUS_VALUES) {
      expect(deriveDayCervicalMucus(...legacyDayMucusPair(legacy))).toBe(legacy);
      const stored = sanitizeDayLogRecord(day("2026-03-01", { cervicalMucus: legacy }));
      expect(stored).toEqual(day("2026-03-01", { cervicalMucus: legacy }));
      expect(resolveDayMucusPair(stored)).toEqual(legacyDayMucusPair(legacy));
    }
  });

  it("stores the pair only when cervicalMucus cannot carry it, with cervicalMucus derived", () => {
    expect(
      sanitizeDayLogRecord(
        day("2026-03-01", { mucusSensation: "wet", mucusAppearance: "none" }),
      ),
    ).toEqual(
      day("2026-03-01", {
        cervicalMucus: "eggwhite",
        mucusSensation: "wet",
        mucusAppearance: "none",
      }),
    );
    expect(
      sanitizeDayLogRecord(
        day("2026-03-01", {
          cervicalMucus: "eggwhite",
          mucusSensation: "none",
          mucusAppearance: "stretchy",
        }),
      ),
    ).toEqual(day("2026-03-01", { cervicalMucus: "eggwhite" }));
  });

  it("reads an unknown or padded half as its normalized value or absent", () => {
    const stored = sanitizeDayLogRecord(
      day("2026-03-01", {
        cervicalMucus: "dry",
        mucusSensation: " WET " as never,
        mucusAppearance: "glossy" as never,
      }),
    );
    expect(resolveDayMucusPair(stored)).toEqual(["wet", "none"]);
    expect(stored.cervicalMucus).toBe("eggwhite");

    const legacyOnly = sanitizeDayLogRecord(
      day("2026-03-01", { cervicalMucus: "creamy", mucusSensation: "bogus" as never }),
    );
    expect(resolveDayMucusPair(legacyOnly)).toEqual(["none", "creamy"]);

    const wrongTypes = sanitizeDayLogRecord(
      day("2026-03-01", {
        cervicalMucus: 7 as never,
        mucusSensation: 1 as never,
        mucusAppearance: null as never,
      }),
    );
    expect(wrongTypes).toEqual(day("2026-03-01", {}));
  });

  it("keeps the other half when an editor patch names one half", () => {
    const creamy = sanitizeDayLogRecord(day("2026-03-01", { cervicalMucus: "creamy" }));
    const withWet = buildNextDayLogRecordPatch(creamy, { mucusSensation: "wet" });
    expect(resolveDayMucusPair(withWet)).toEqual(["wet", "creamy"]);
    expect(withWet.cervicalMucus).toBe("eggwhite");

    const sensationCleared = buildNextDayLogRecordPatch(withWet, { mucusSensation: "none" });
    expect(resolveDayMucusPair(sensationCleared)).toEqual(["none", "creamy"]);
    expect(sensationCleared.cervicalMucus).toBe("creamy");

    const dry = sanitizeDayLogRecord(day("2026-03-01", { cervicalMucus: "dry" }));
    const cleared = buildNextDayLogRecordPatch(dry, { mucusSensation: "none" });
    expect(resolveDayMucusPair(cleared)).toEqual(["none", "none"]);
    expect(cleared.cervicalMucus).toBe("none");

    const withStretchy = buildNextDayLogRecordPatch(dry, { mucusAppearance: "stretchy" });
    expect(resolveDayMucusPair(withStretchy)).toEqual(["dry", "stretchy"]);
    expect(withStretchy.cervicalMucus).toBe("eggwhite");
  });

  it("feeds a wet-only day to the ovulation estimate as the peak", () => {
    const records = [
      sanitizeDayLogRecord(day("2026-03-12", { cervicalMucus: "creamy" })),
      sanitizeDayLogRecord(day("2026-03-14", { mucusSensation: "wet" })),
    ];
    expect(dayHasPeakMucus(records[1]!)).toBe(true);
    expect(inferEggWhiteOvulationDate(records, "2026-03-10", "2026-04-07")).toBe(
      "2026-03-15",
    );
  });

  it("round-trips the pair through storage", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeDayLogRecord(
      day("2026-03-14", { mucusSensation: "moist", mucusAppearance: "creamy" }),
    );
    const stored = await storage.readDayLogRecord("2026-03-14");
    expect(resolveDayMucusPair(stored)).toEqual(["moist", "creamy"]);
    expect(stored.cervicalMucus).toBe("creamy");
  });

  it("exports the pair as CSV columns, empty for none", () => {
    const [wet, legacy, empty] = buildExportCSVRows(
      [
        sanitizeDayLogRecord(day("2026-03-14", { mucusSensation: "wet" })),
        sanitizeDayLogRecord(day("2026-03-15", { cervicalMucus: "creamy" })),
        day("2026-03-16", { isPeriod: true, flow: "light" }),
      ],
      [],
    );
    expect([wet!.cervicalMucus, wet!.mucusSensation, wet!.mucusAppearance]).toEqual([
      "eggwhite",
      "wet",
      "",
    ]);
    expect([legacy!.mucusSensation, legacy!.mucusAppearance]).toEqual(["", "creamy"]);
    expect([empty!.mucusSensation, empty!.mucusAppearance]).toEqual(["", ""]);
  });

  it("never carries the pair into the partner projection", () => {
    const profile = { ...createDefaultProfileRecord(), trackCervicalMucus: true };
    const payload = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [
        sanitizeDayLogRecord(
          day("2026-03-14", { mucusSensation: "wet", mucusAppearance: "creamy" }),
        ),
      ],
      generatedAt: "2026-03-20T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: [],
    });
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("mucusSensation");
    expect(serialized).not.toContain("mucusAppearance");
    expect(payload.dayLogs[0]?.cervicalMucus).toBe("eggwhite");
  });
});
