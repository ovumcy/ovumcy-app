import {
  buildPartnerSharedProjectionPayload,
  buildPartnerSharedReadState,
} from "./partner-shared-projection-service";
import { buildCycleHistorySummary, buildCurrentCycleProjection } from "./cycle-history-service";
import { createDefaultProfileRecord } from "../models/profile";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultSymptomRecords } from "../models/symptom";
import * as predictionExplanationService from "./prediction-explanation-service";

describe("partner-shared-projection-service", () => {
  it("ships no per-day record, symptom record or date-valued profile field for summary access", () => {
    const profile = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-04-05",
      hideNotes: true,
      hideSexChip: true,
      trackBBT: false,
      trackCervicalMucus: false,
    };
    const record = {
      ...createEmptyDayLogRecord("2026-04-05"),
      isPeriod: true,
      cycleStart: true,
      flow: "medium" as const,
      mood: 4,
      sexActivity: "unprotected" as const,
      bbt: 36.7,
      cervicalMucus: "eggwhite" as const,
      lhTest: "peak" as const,
      pregnancyTest: "none" as const,
      symptomIDs: ["cramps"],
      notes: "private note",
    };

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "summary",
      dayLogs: [record],
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: createDefaultSymptomRecords(),
    });

    expect(projection.dayLogs).toEqual([]);
    expect(projection.symptomRecords).toEqual([]);
    expect(projection.profile).not.toHaveProperty("lastPeriodStart");
    expect(projection.summarySnapshot).toBeDefined();
    const serialized = JSON.stringify(projection);
    expect(serialized).not.toContain("private note");
    expect(serialized).not.toContain("lastPeriodStart");
    expect(serialized).not.toContain("usageGoal");
  });

  it("computes the summary snapshot on the owner device from the owner's cycle history", () => {
    const records = [
      { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
    ];
    const profile = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-01-29",
      cycleLength: 28,
    };
    const now = new Date("2026-02-10T09:00:00.000Z");

    const payload = buildPartnerSharedProjectionPayload({
      accessLevel: "summary",
      dayLogs: records,
      generatedAt: now.toISOString(),
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: [],
    });

    expect(payload.summarySnapshot).toEqual({
      asOfDate: "2026-02-10",
      cycleStatus: expect.objectContaining({
        currentCycleDay: 13,
        nextPeriodDate: "2026-02-26",
        state: "regular",
      }),
      metrics: expect.objectContaining({
        lastCycleLength: 28,
        averageCycleLength: 28,
        totalLoggedDays: 3,
      }),
    });
  });

  it("omits the summary snapshot at full access", () => {
    const payload = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [{ ...createEmptyDayLogRecord("2026-04-01"), isPeriod: true, cycleStart: true }],
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile: { ...createDefaultProfileRecord(), lastPeriodStart: "2026-04-01" },
      symptomRecords: [],
    });

    expect(payload).not.toHaveProperty("summarySnapshot");
    expect(payload.profile.lastPeriodStart).toBe("2026-04-01");
  });

  it("never ships usageGoal at either access level", () => {
    for (const accessLevel of ["summary", "full"] as const) {
      const payload = buildPartnerSharedProjectionPayload({
        accessLevel,
        dayLogs: [],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile: { ...createDefaultProfileRecord(), usageGoal: "avoid_pregnancy" },
        symptomRecords: [],
      });

      expect(payload.profile).not.toHaveProperty("usageGoal");
      expect(JSON.stringify(payload)).not.toContain("avoid_pregnancy");
    }
  });

  it("sends symptom records to a full-level partner with only id, label and default flag", () => {
    const payload = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [
        {
          ...createEmptyDayLogRecord("2026-04-02"),
          isPeriod: true,
          symptomIDs: ["cramps", "custom-private"],
        },
      ],
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile: createDefaultProfileRecord(),
      symptomRecords: [
        ...createDefaultSymptomRecords(),
        {
          id: "custom-private",
          slug: "custom-private-slug",
          label: "Custom label",
          icon: "icon-private",
          color: "#123456",
          isArchived: true,
          sortOrder: 99,
          isDefault: false,
        },
      ],
    });

    expect(payload.symptomRecords).toEqual([
      { id: "cramps", isDefault: true, label: "Cramps" },
      { id: "custom-private", isDefault: false, label: "Custom label" },
    ]);
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("custom-private-slug");
    expect(serialized).not.toContain("icon-private");
    expect(serialized).not.toContain("#123456");
  });

  it("recomputes cycle status from profile and day logs for a summary payload without a snapshot", () => {
    const now = new Date("2026-02-10T09:00:00.000Z");
    const legacyPayload = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [
        { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
      ],
      generatedAt: now.toISOString(),
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile: {
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-01-29",
        cycleLength: 28,
      },
      symptomRecords: [],
    });

    const readState = buildPartnerSharedReadState(
      { ...legacyPayload, accessLevel: "summary" },
      now,
      "en",
    );

    expect(readState.cycleStatus.currentCycleDay).toBe(13);
    expect(readState.cycleStatus.nextPeriodDate).toBe("2026-02-26");
    expect(readState.summaryMetrics.totalLoggedDays).toBe(3);
  });

  describe("summary snapshot read path", () => {
    const records = [
      { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
    ];
    const generatedAt = new Date("2026-02-10T09:00:00.000Z");

    function buildSummaryPayload(
      overrides: Partial<{ irregularCycle: boolean }> = {},
      earlierRecords: typeof records = [],
    ) {
      return buildPartnerSharedProjectionPayload({
        accessLevel: "summary",
        dayLogs: [...earlierRecords, ...records],
        generatedAt: generatedAt.toISOString(),
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile: {
          ...createDefaultProfileRecord(),
          lastPeriodStart: "2026-01-29",
          cycleLength: 28,
          ...overrides,
        },
        symptomRecords: [],
      });
    }

    it("renders the owner-computed values without any day log on the partner side", () => {
      const readState = buildPartnerSharedReadState(buildSummaryPayload(), generatedAt, "en");

      expect(readState.cycleStatus.currentCycleDay).toBe(13);
      expect(readState.cycleStatus.nextPeriodDate).toBe("2026-02-26");
      expect(readState.cycleStatus.state).toBe("regular");
      expect(readState.summaryMetrics).toEqual({
        lastCycleLength: 28,
        averageCycleLength: 28,
        averagePeriodLength: expect.any(Number),
        totalLoggedDays: 3,
        topSymptoms: [],
      });
      expect(readState.recentRows).toEqual([]);
    });

    it("carries the owner's approximate-prediction explanation to the partner", () => {
      // A third completed cycle: with fewer, the irregular owner's projection
      // names no date at all and the partner reads the facts-only shape (next test).
      const readState = buildPartnerSharedReadState(
        buildSummaryPayload({ irregularCycle: true }, [
          { ...createEmptyDayLogRecord("2025-11-06"), isPeriod: true, cycleStart: true },
        ]),
        generatedAt,
        "en",
      );

      expect(readState.cycleStatus.state).toBe("approximate");
      expect(readState.cycleStatus.predictionExplanation).not.toBe("");
    });

    it("drops the next period for an irregular cycle with fewer than three completed cycles", () => {
      const readState = buildPartnerSharedReadState(
        buildSummaryPayload({ irregularCycle: true }),
        generatedAt,
        "en",
      );

      expect(readState.cycleStatus.state).toBe("facts_only");
      expect(readState.cycleStatus.nextPeriodDate).toBeNull();
      expect(readState.cycleStatus.currentCycleDay).toBeNull();
    });

    it("advances the cycle day by the whole days elapsed since the owner's date", () => {
      const readState = buildPartnerSharedReadState(
        buildSummaryPayload(),
        new Date("2026-02-13T09:00:00.000Z"),
        "en",
      );

      expect(readState.cycleStatus.currentCycleDay).toBe(16);
    });

    it("shows the cycle day as generated when the partner clock is behind the owner's date", () => {
      const readState = buildPartnerSharedReadState(
        buildSummaryPayload(),
        new Date("2026-02-08T09:00:00.000Z"),
        "en",
      );

      expect(readState.cycleStatus.currentCycleDay).toBe(13);
    });

    it("withholds the cycle day once the predicted window has passed, keeping the shipped dates", () => {
      const readState = buildPartnerSharedReadState(
        buildSummaryPayload(),
        new Date("2026-02-28T09:00:00.000Z"),
        "en",
      );

      expect(readState.cycleStatus.currentCycleDay).toBeNull();
      expect(readState.cycleStatus.nextPeriodDate).toBe("2026-02-26");
    });

    function withSnapshot(
      cycleStatus: Partial<
        NonNullable<
          ReturnType<typeof buildSummaryPayload>["summarySnapshot"]
        >["cycleStatus"]
      >,
    ) {
      const payload = buildSummaryPayload();
      const snapshot = payload.summarySnapshot;
      if (!snapshot) {
        throw new Error("expected a snapshot");
      }
      return {
        ...payload,
        summarySnapshot: {
          ...snapshot,
          cycleStatus: { ...snapshot.cycleStatus, ...cycleStatus },
        },
      };
    }

    it("keeps counting an overdue cycle day from its anchor", () => {
      const readState = buildPartnerSharedReadState(
        withSnapshot({
          currentCycleDay: 31,
          nextPeriodDate: null,
          nextPeriodWindowEndDate: null,
          nextPeriodWindowStartDate: null,
          state: "stale",
        }),
        new Date("2026-02-12T09:00:00.000Z"),
        "en",
      );

      expect(readState.cycleStatus.currentCycleDay).toBe(33);
    });

    it("keeps counting a facts-only cycle day from its anchor", () => {
      const readState = buildPartnerSharedReadState(
        withSnapshot({
          currentCycleDay: 10,
          nextPeriodDate: null,
          nextPeriodWindowEndDate: null,
          nextPeriodWindowStartDate: null,
          predictionHint: "facts_only",
          state: "facts_only",
        }),
        new Date("2026-02-12T09:00:00.000Z"),
        "en",
      );

      expect(readState.cycleStatus.currentCycleDay).toBe(12);
    });

    it("withholds an advanced cycle day when the snapshot carries no predicted date", () => {
      const noDates = {
        nextPeriodDate: null,
        nextPeriodWindowEndDate: null,
        nextPeriodWindowStartDate: null,
      };

      expect(
        buildPartnerSharedReadState(withSnapshot(noDates), generatedAt, "en").cycleStatus
          .currentCycleDay,
      ).toBe(13);
      expect(
        buildPartnerSharedReadState(
          withSnapshot(noDates),
          new Date("2026-02-11T09:00:00.000Z"),
          "en",
        ).cycleStatus.currentCycleDay,
      ).toBeNull();
    });

    it("maps an owner-side pregnancy-paused explanation to the neutral facts-only hint", () => {
      const spy = jest
        .spyOn(predictionExplanationService, "resolvePredictionExplanationKind")
        .mockReturnValue("pregnancy_paused");
      try {
        const payload = buildSummaryPayload();

        expect(payload.summarySnapshot?.cycleStatus.predictionHint).toBe("facts_only");
        expect(JSON.stringify(payload)).not.toContain("pregnancy_paused");
      } finally {
        spy.mockRestore();
      }
    });

    it("ignores a snapshot with no cycle status", () => {
      const payload = buildSummaryPayload();
      const stripped = {
        ...payload,
        summarySnapshot: { asOfDate: "2026-02-10" },
      } as unknown as typeof payload;

      expect(buildPartnerSharedReadState(stripped, generatedAt, "en").cycleStatus.state).toBe(
        "unknown",
      );
    });

    it("ignores a malformed snapshot and recomputes instead of rendering it", () => {
      const payload = buildSummaryPayload();
      const malformed = {
        ...payload,
        summarySnapshot: {
          ...payload.summarySnapshot,
          cycleStatus: { currentCycleDay: "13" },
        },
      } as unknown as typeof payload;

      const readState = buildPartnerSharedReadState(malformed, generatedAt, "en");

      expect(readState.cycleStatus.state).toBe("unknown");
      expect(readState.cycleStatus.currentCycleDay).toBeNull();
    });
  });

  it("keeps full history but respects owner privacy toggles", () => {
    const profile = {
      ...createDefaultProfileRecord(),
      hideNotes: true,
      hideSexChip: true,
      trackBBT: false,
      trackCervicalMucus: false,
      trackLHTest: true,
    };
    const record = {
      ...createEmptyDayLogRecord("2026-04-05"),
      isPeriod: true,
      flow: "medium" as const,
      mood: 4,
      sexActivity: "unprotected" as const,
      bbt: 36.7,
      cervicalMucus: "eggwhite" as const,
      lhTest: "peak" as const,
      pregnancyTest: "none" as const,
      symptomIDs: ["cramps"],
      notes: "private note",
    };

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [record],
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: createDefaultSymptomRecords(),
    });

    expect(projection.dayLogs[0]).toEqual(
      expect.objectContaining({
        mood: 4,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "peak",
        pregnancyTest: "none",
        notes: "",
      }),
    );
    expect(projection.symptomRecords).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "cramps" })]),
    );
  });

  it("shares the LH result only while the owner shows the LH field, never the setting itself", () => {
    const record = {
      ...createEmptyDayLogRecord("2026-04-05"),
      isPeriod: true,
      lhTest: "peak" as const,
    };
    const build = (trackLHTest: boolean) =>
      buildPartnerSharedProjectionPayload({
        accessLevel: "full",
        dayLogs: [record],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile: { ...createDefaultProfileRecord(), trackLHTest },
        symptomRecords: createDefaultSymptomRecords(),
      });

    const hidden = build(false);
    const shown = build(true);

    expect(hidden.dayLogs[0]?.lhTest).toBe("none");
    expect(shown.dayLogs[0]?.lhTest).toBe("peak");
    expect(Object.keys(shown.profile)).not.toContain("trackLHTest");
    expect(Object.keys(hidden.profile)).not.toContain("trackLHTest");
    expect(JSON.stringify(shown)).not.toContain("trackLHTest");

    // The partner renders the value it was sent; its rebuilt profile never
    // carries the owner's setting.
    const readState = buildPartnerSharedReadState(
      shown,
      new Date("2026-04-06T08:00:00.000Z"),
    );
    expect(readState.recentRows[0]?.lhTest).not.toBe("");
  });

  it("builds shared read metrics from the redacted projection", () => {
    const profile = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-04-01",
    };
    const records = [
      {
        ...createEmptyDayLogRecord("2026-04-01"),
        isPeriod: true,
        cycleStart: true,
        flow: "heavy" as const,
      },
      {
        ...createEmptyDayLogRecord("2026-04-02"),
        isPeriod: true,
        flow: "medium" as const,
        symptomIDs: ["cramps"],
      },
      {
        ...createEmptyDayLogRecord("2026-03-04"),
        isPeriod: true,
        cycleStart: true,
      },
    ];

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: records,
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: createDefaultSymptomRecords(),
    });

    const readState = buildPartnerSharedReadState(
      projection,
      new Date("2026-04-05T10:00:00.000Z"),
      "en",
    );

    expect(readState.summaryMetrics.totalLoggedDays).toBe(3);
    expect(readState.summaryMetrics.topSymptoms).toContain("Cramps");
    expect(readState.cycleStatus.state).toBe("regular");
    // With only 1 completed cycle the prediction span is no longer surfaced as a
    // range (medical-correctness rewrite of resolvePredictionSpanDays).
    expect(readState.cycleStatus.nextPeriodWindowStartDate).toBeNull();
    expect(readState.recentRows[0]?.date).toBe("2026-04-02");
  });

  it("full projection strips pregnancyTest even when record has a non-none value (regression)", () => {
    const profile = createDefaultProfileRecord();
    const record = {
      ...createEmptyDayLogRecord("2026-04-05"),
      isPeriod: true,
      pregnancyTest: "positive" as const,
    };

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [record],
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: [],
    });

    expect(projection.dayLogs[0]?.pregnancyTest).toBe("none");
  });

  it("summary projection carries no flow value (data minimisation)", () => {
    const profile = createDefaultProfileRecord();
    const record = {
      ...createEmptyDayLogRecord("2026-04-05"),
      isPeriod: true,
      flow: "heavy" as const,
    };

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "summary",
      dayLogs: [record],
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: [],
    });

    expect(projection.dayLogs).toEqual([]);
    expect(JSON.stringify(projection)).not.toContain("heavy");
  });

  it("sets isStale when snapshot is older than 14 days", () => {
    const profile = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-01-01",
    };

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [{ ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true }],
      generatedAt: "2026-01-01T00:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: [],
    });

    // 30 days after generatedAt — clearly stale
    const readState = buildPartnerSharedReadState(
      projection,
      new Date("2026-01-31T00:00:00.000Z"),
      "en",
    );

    expect(readState.isStale).toBe(true);
  });

  it("does not set isStale when snapshot is fresh (within 14 days)", () => {
    const profile = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-04-01",
    };

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [{ ...createEmptyDayLogRecord("2026-04-01"), isPeriod: true, cycleStart: true }],
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: [],
    });

    // Only 5 days after generatedAt — fresh
    const readState = buildPartnerSharedReadState(
      projection,
      new Date("2026-04-10T08:00:00.000Z"),
      "en",
    );

    expect(readState.isStale).toBe(false);
  });

  it("localizes builtin symptom labels in shared summaries and history", () => {
    const profile = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-04-01",
    };
    const records = [
      {
        ...createEmptyDayLogRecord("2026-04-02"),
        isPeriod: true,
        flow: "spotting" as const,
        symptomIDs: ["cramps", "headache"],
      },
    ];

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: records,
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile,
      symptomRecords: createDefaultSymptomRecords(),
    });

    const readState = buildPartnerSharedReadState(
      projection,
      new Date("2026-04-05T10:00:00.000Z"),
      "ru",
    );

    expect(readState.summaryMetrics.topSymptoms).toEqual(["Спазмы", "Головная боль"]);
    expect(readState.recentRows[0]?.symptomSummary).toBe("Спазмы, Головная боль");
  });

  // Regression pins for the pregnancy module: owner-only pregnancy
  // data must NEVER reach a partner projection at any access level. The
  // pregnancy/kick/contraction collections never enter the projection input,
  // so those tokens are structural regression pins. The day-log weightKg /
  // bpSystolic / bpDiastolic fields (additive optional) WOULD have leaked
  // via the old `...record` spread — these tests pin the explicit field-pick.
  //
  // Serialized belt-and-braces: we check specific pregnancy-DOMAIN tokens
  // ("pregnancies"/"eddBasis"/"schedulePreset"/"modeOfDelivery") rather than a
  // raw "pregnan" substring, because the legitimate, already-redacted
  // pregnancyTest day-log field contains that substring by design.
  const pregnancyLeakNeedles = [
    "weightKg",
    "bpSystolic",
    "bpDiastolic",
    "kick",
    "contraction",
    "pregnancies",
    "eddBasis",
    "schedulePreset",
    "modeOfDelivery",
    // The pregnancy span both pins pass: its own dates never reach a partner.
    "2025-06-01",
    "2026-03-01",
  ];

  it.each(["summary", "full"] as const)(
    "never leaks pregnancy-mode day fields into the %s projection",
    (accessLevel) => {
      const profile = createDefaultProfileRecord();
      const record = {
        ...createEmptyDayLogRecord("2026-04-05"),
        isPeriod: true,
        cycleStart: true,
        weightKg: 68.4,
        bpSystolic: 118,
        bpDiastolic: 76,
      };

      const projection = buildPartnerSharedProjectionPayload({
        accessLevel,
        dayLogs: [record],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile,
        symptomRecords: createDefaultSymptomRecords(),
      }, { pregnancySpans: [{ start: "2025-06-01", end: "2026-03-01" }] });

      // Structural: the redacted day-log carries none of the owner-only fields.
      // A summary payload ships no day log at all.
      const shared = projection.dayLogs[0];
      expect(shared === undefined).toBe(accessLevel === "summary");
      if (shared) {
        expect(shared).not.toHaveProperty("weightKg");
        expect(shared).not.toHaveProperty("bpSystolic");
        expect(shared).not.toHaveProperty("bpDiastolic");
      }

      // Structural: no pregnancy-domain collection ever enters the projection.
      expect(projection).not.toHaveProperty("pregnancies");
      expect(projection).not.toHaveProperty("kickSessions");
      expect(projection).not.toHaveProperty("contractionSessions");

      // Belt-and-braces: nothing pregnancy-domain survives serialization.
      const serialized = JSON.stringify(projection);
      for (const needle of pregnancyLeakNeedles) {
        expect(serialized).not.toContain(needle);
      }
    },
  );

  it("ships every reviewed cycle factor, alcohol included, and drops an unlisted key to a full partner", () => {
    const record = {
      ...createEmptyDayLogRecord("2026-04-05"),
      cycleFactorKeys: [
        "stress",
        "illness",
        "travel",
        "sleep_disruption",
        "medication_change",
        "alcohol",
        "future_factor",
      ] as DayLogRecord["cycleFactorKeys"],
    };

    const projection = buildPartnerSharedProjectionPayload({
      accessLevel: "full",
      dayLogs: [record],
      generatedAt: "2026-04-05T08:00:00.000Z",
      generation: 1,
      grantID: "grant-1",
      ownerAccountID: "owner-1",
      profile: createDefaultProfileRecord(),
      symptomRecords: createDefaultSymptomRecords(),
    });

    expect(projection.dayLogs[0]?.cycleFactorKeys).toEqual([
      "stress",
      "illness",
      "travel",
      "sleep_disruption",
      "medication_change",
      "alcohol",
    ]);
  });

  it("ships no cycle factor to a full partner while the owner hides cycle factors", () => {
    const record = {
      ...createEmptyDayLogRecord("2026-04-05"),
      isPeriod: true,
      cycleFactorKeys: ["stress", "alcohol"] as DayLogRecord["cycleFactorKeys"],
    };
    const factorsOnly = {
      ...createEmptyDayLogRecord("2026-04-06"),
      cycleFactorKeys: ["travel"] as DayLogRecord["cycleFactorKeys"],
    };
    const build = (hideCycleFactors: boolean) =>
      buildPartnerSharedProjectionPayload({
        accessLevel: "full",
        dayLogs: [record, factorsOnly],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile: { ...createDefaultProfileRecord(), hideCycleFactors },
        symptomRecords: createDefaultSymptomRecords(),
      });

    const hidden = build(true);
    const shown = build(false);

    // A day whose only entry is a hidden factor is not shared as an empty row.
    expect(hidden.dayLogs.map((day) => day.date)).toEqual(["2026-04-05"]);
    expect(hidden.dayLogs[0]?.cycleFactorKeys).toEqual([]);
    expect(JSON.stringify(hidden)).not.toContain("stress");
    expect(JSON.stringify(hidden)).not.toContain("travel");
    expect(JSON.stringify(hidden)).not.toContain("alcohol");
    expect(JSON.stringify(hidden)).not.toContain("hideCycleFactors");
    expect(shown.dayLogs[0]?.cycleFactorKeys).toEqual(["stress", "alcohol"]);
    expect(shown.dayLogs[1]?.cycleFactorKeys).toEqual(["travel"]);
  });

  // The owner's BBT exclusion is owner-only (web WEB-578 unit 7): the partner
  // sees the reading, never which ones the owner left out of the shift check.
  it.each(["summary", "full"] as const)(
    "never ships the owner's BBT exclusion in the %s projection",
    (accessLevel) => {
      const profile = { ...createDefaultProfileRecord(), trackBBT: true };
      const projection = buildPartnerSharedProjectionPayload({
        accessLevel,
        dayLogs: [
          {
            ...createEmptyDayLogRecord("2026-04-05"),
            isPeriod: true,
            cycleStart: true,
            bbt: 36.7,
            bbtExcluded: true,
          },
        ],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile,
        symptomRecords: createDefaultSymptomRecords(),
      });

      const shared = projection.dayLogs[0];
      expect(shared === undefined).toBe(accessLevel === "summary");
      if (shared) {
        expect(shared.bbt).toBe(36.7);
        expect(shared).not.toHaveProperty("bbtExcluded");
      }
      expect(JSON.stringify(projection)).not.toContain("bbtExcluded");
    },
  );

  // How a reading was taken is owner-only too (web WEB-578 unit 9), and so is
  // the setting that records it: neither a day field nor the profile flag
  // reaches either access level.
  it.each(["summary", "full"] as const)(
    "never ships the BBT measurement details or their setting in the %s projection",
    (accessLevel) => {
      const profile = { ...createDefaultProfileRecord(), trackBBT: true, trackBBTDetails: true };
      const projection = buildPartnerSharedProjectionPayload({
        accessLevel,
        dayLogs: [
          {
            ...createEmptyDayLogRecord("2026-04-05"),
            isPeriod: true,
            cycleStart: true,
            bbt: 36.7,
            bbtTime: "06:45",
            bbtSite: "rectal",
            newThermometer: true,
          },
        ],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile,
        symptomRecords: createDefaultSymptomRecords(),
      });

      const shared = projection.dayLogs[0];
      expect(shared === undefined).toBe(accessLevel === "summary");
      if (shared) {
        expect(shared.bbt).toBe(36.7);
      }
      const serialized = JSON.stringify(projection);
      for (const key of ["bbtTime", "bbtSite", "newThermometer", "trackBBTDetails", "06:45", "rectal"]) {
        expect(serialized).not.toContain(key);
      }
    },
  );

  it.each(["summary", "full"] as const)(
    "never leaks cycle-day reminder rules or their labels into the %s projection",
    (accessLevel) => {
      const projection = buildPartnerSharedProjectionPayload({
        accessLevel,
        dayLogs: [
          { ...createEmptyDayLogRecord("2026-04-01"), isPeriod: true, cycleStart: true },
        ],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile: {
          ...createDefaultProfileRecord(),
          lastPeriodStart: "2026-04-01",
          cycleDayReminders: [
            {
              id: "cdr_secret",
              cycleDay: 14,
              remindAtHour: 9,
              label: "Private label text",
              showLabel: true,
            },
          ],
        },
        symptomRecords: createDefaultSymptomRecords(),
      });

      expect(projection.profile).not.toHaveProperty("cycleDayReminders");
      const serialized = JSON.stringify(projection);
      expect(serialized).not.toContain("cycleDayReminders");
      expect(serialized).not.toContain("Private label text");
      expect(serialized).not.toContain("cdr_secret");
    },
  );

  // The owner's personal crisis-support contact is owner-only private safety
  // data and must NEVER reach a partner projection at any access level. The
  // profile pick is explicit (both the runtime literal and the
  // PartnerSharedProfileRecord Pick already exclude these fields), so these are
  // structural + serialized regression pins guarding that exclusion.
  it.each(["summary", "full"] as const)(
    "never leaks the crisis-support contact into the %s projection",
    (accessLevel) => {
      const profile = {
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-04-01",
        crisisContactName: "Secret Crisis Contact",
        crisisContactPhone: "07700900555",
      };

      const projection = buildPartnerSharedProjectionPayload({
        accessLevel,
        dayLogs: [
          { ...createEmptyDayLogRecord("2026-04-01"), isPeriod: true, cycleStart: true },
        ],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile,
        symptomRecords: createDefaultSymptomRecords(),
      });

      // Structural: the shared profile carries neither crisis field.
      expect(projection.profile).not.toHaveProperty("crisisContactName");
      expect(projection.profile).not.toHaveProperty("crisisContactPhone");

      // Serialized: neither the field-name token nor the values survive at any
      // level (belt-and-braces against a future spread regression).
      const serialized = JSON.stringify(projection);
      expect(serialized).not.toContain("crisisContact");
      expect(serialized).not.toContain("Secret Crisis Contact");
      expect(serialized).not.toContain("07700900555");
    },
  );

  // Postpartum recovery data and EPDS mood-screening answers are the most
  // sensitive owner-only classes in the product. Neither entity is part of the
  // projection INPUT SURFACE at all — buildPartnerSharedProjectionPayload takes
  // only accessLevel / dayLogs / profile / symptomRecords + grant metadata — so
  // nothing postpartum- or screening-shaped can reach a partner projection.
  // These are structural + serialized regression pins guarding that the surface
  // never grows to admit them (the explicit-pick discipline), for BOTH
  // access levels. "epds"/"phq9" are the screening instrument values; "answers" +
  // "selfHarmFlag" are the screening answer vector + derived flag; "lochia" is a
  // postpartum bleeding field that must never be added to a shared projection.
  const postpartumScreeningLeakNeedles = [
    "postpartum",
    "screening",
    "lochia",
    "answers",
    "selfHarmFlag",
    "epds",
    "phq9",
    "2025-06-01",
    "2026-03-01",
  ];

  it.each(["summary", "full"] as const)(
    "never leaks postpartum or screening data into the %s projection",
    (accessLevel) => {
      const profile = {
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-04-01",
      };
      const record = {
        ...createEmptyDayLogRecord("2026-04-05"),
        isPeriod: true,
        cycleStart: true,
        symptomIDs: ["cramps"],
        notes: "recovery note",
      };

      const projection = buildPartnerSharedProjectionPayload({
        accessLevel,
        dayLogs: [record],
        generatedAt: "2026-04-05T08:00:00.000Z",
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile,
        symptomRecords: createDefaultSymptomRecords(),
      }, { pregnancySpans: [{ start: "2025-06-01", end: "2026-03-01" }] });

      // Structural: no postpartum/screening collection ever enters the projection.
      expect(projection).not.toHaveProperty("postpartumRecords");
      expect(projection).not.toHaveProperty("screeningResponses");

      // Belt-and-braces: nothing postpartum/screening-domain survives
      // serialization at either access level.
      const serialized = JSON.stringify(projection);
      for (const needle of postpartumScreeningLeakNeedles) {
        expect(serialized).not.toContain(needle);
      }
    },
  );

  // Closes the last two violators of the amended security-constitution
  // Medical-safety bullet ("While a pregnancy record is ACTIVE, prediction
  // surfaces stay suppressed regardless of that pause") for the partner
  // surface. Partners must never be able to infer pregnancy state, and
  // redactDayLogForPartner already forces the shared pregnancyTest to "none"
  // (both access levels) -- so buildPartnerSharedReadState's own later
  // projection recomputation, run from ONLY the payload (no owner-storage
  // access on the reading device), can never detect a day-log pause by
  // itself. Audit finding (see the "verify" test below): today this does NOT
  // leak pregnancyPausedHint's "positive pregnancy test" wording -- but it
  // DOES leak live, forward-rolled currentCycleDay/nextPeriodDate numbers
  // computed straight through the owner's actual paused/pregnant state.
  describe("prediction suppression for active pregnancy / pregnancy-paused owners", () => {
    // Three completed 28-day cycle-start markers shared by every fixture
    // below; kept separate from the pregnancy-specific tail so each state
    // only differs in what happens after 2026-01-29.
    const completedCycleRecords = [
      { ...createEmptyDayLogRecord("2025-12-04"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
    ];
    const baseProfile = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-01-29",
      cycleLength: 28,
    };

    it("keeps the owner's pregnancy-paused wording out of a partner projection even when predictions are not suppressed", () => {
      // Regression pin: resolvePregnancyPause's only
      // signal (day-log pregnancyTest) is always "none" in the shared
      // payload, so buildPartnerSharedReadState's OWN projection can never
      // set isPregnancyPaused -- dashboardCopy.pregnancyPausedHint
      // ("...paused after a positive pregnancy test...") can never surface
      // through this path, independent of the suppressPredictions option.
      const now = new Date("2026-03-05T09:00:00.000Z");
      const records = [
        ...completedCycleRecords,
        { ...createEmptyDayLogRecord("2026-02-20"), pregnancyTest: "positive" as const },
      ];

      const payload = buildPartnerSharedProjectionPayload({
        accessLevel: "full",
        dayLogs: records,
        generatedAt: now.toISOString(),
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile: baseProfile,
        symptomRecords: [],
      });
      expect(payload.dayLogs.every((record) => record.pregnancyTest === "none")).toBe(true);

      const readState = buildPartnerSharedReadState(payload, now, "en");
      expect(readState.cycleStatus.predictionExplanation).not.toContain("pregnancy test");
      expect(readState.cycleStatus.predictionExplanation).not.toContain("paused");
    });

    it.each(["summary", "full"] as const)(
      "suppresses partner predictions for an active pregnancy record even after the day-log pause lifts (%s access)",
      (accessLevel) => {
        const now = new Date("2026-03-10T09:00:00.000Z");
        const records = [
          ...completedCycleRecords,
          { ...createEmptyDayLogRecord("2026-02-20"), pregnancyTest: "positive" as const },
          // A period logged AFTER the positive test lifts the owner's OWN
          // day-log pause -- the exact hole the amended constitution closes:
          // suppression must hold anyway because activePregnancy is active.
          { ...createEmptyDayLogRecord("2026-02-25"), isPeriod: true, cycleStart: true },
        ];

        // Sanity check (not vacuous): the owner's REAL projection pause IS
        // lifted in this fixture, so the pin below only holds because of the
        // threaded activePregnancy flag, mirroring the stats/calendar
        // convention (the pregnancy pause is pinned at the projection,
        // calendar and banner layers).
        const ownerHistory = buildCycleHistorySummary(baseProfile, records, now);
        const ownerProjection = buildCurrentCycleProjection(baseProfile, ownerHistory, records, now);
        expect(ownerProjection.isPregnancyPaused).toBe(false);

        const payload = buildPartnerSharedProjectionPayload(
          {
            accessLevel,
            dayLogs: records,
            generatedAt: now.toISOString(),
            generation: 1,
            grantID: "grant-1",
            ownerAccountID: "owner-1",
            profile: baseProfile,
            symptomRecords: [],
          },
          // Caller-computed, mirrors loadStatsScreenState: activePregnancy !== null.
          { suppressPredictions: true },
        );

        expect(payload.profile.unpredictableCycle).toBe(true);
        const serialized = JSON.stringify(payload);
        expect(serialized).not.toContain("paused");
        expect(serialized).not.toContain("pregnancy test");

        const readState = buildPartnerSharedReadState(payload, now, "en");
        expect(readState.cycleStatus.state).toBe("facts_only");
        expect(readState.cycleStatus.nextPeriodDate).toBeNull();
        expect(readState.cycleStatus.nextPeriodWindowStartDate).toBeNull();
        expect(readState.cycleStatus.nextPeriodWindowEndDate).toBeNull();
        expect(readState.cycleStatus.predictionExplanation).not.toContain("pregnancy");
        expect(readState.cycleStatus.predictionExplanation).not.toContain("paused");
        const readSerialized = JSON.stringify(readState);
        expect(readSerialized).not.toContain("paused");
        expect(readSerialized).not.toContain("pregnancy test");
      },
    );

    it.each(["summary", "full"] as const)(
      "suppresses partner predictions while postpartum awaits a cycle start after the birth, and lifts once one follows it (%s access)",
      (accessLevel) => {
        const now = new Date("2026-02-10T09:00:00.000Z");
        const build = (postpartumBirthDate: string) =>
          buildPartnerSharedProjectionPayload(
            {
              accessLevel,
              dayLogs: completedCycleRecords,
              generatedAt: now.toISOString(),
              generation: 1,
              grantID: "grant-1",
              ownerAccountID: "owner-1",
              profile: baseProfile,
              symptomRecords: [],
            },
            { suppressPredictions: false, postpartumBirthDate },
          );

        // The running cycle opens on the birth date itself: no start after it.
        const awaiting = build("2026-01-29");
        expect(awaiting.profile.unpredictableCycle).toBe(true);
        const awaitingState = buildPartnerSharedReadState(awaiting, now, "en");
        expect(awaitingState.cycleStatus.state).toBe("facts_only");
        expect(awaitingState.cycleStatus.nextPeriodDate).toBeNull();
        expect(awaitingState.cycleStatus.nextPeriodWindowStartDate).toBeNull();
        expect(awaitingState.cycleStatus.nextPeriodWindowEndDate).toBeNull();

        const lifted = build("2026-01-20");
        expect(lifted.profile.unpredictableCycle).toBe(false);
        const liftedState = buildPartnerSharedReadState(lifted, now, "en");
        expect(liftedState.cycleStatus.nextPeriodDate).toBe("2026-02-26");
      },
    );

    it.each(["summary", "full"] as const)(
      "suppresses partner predictions for a day-log pause with no active pregnancy record (%s access)",
      (accessLevel) => {
        const now = new Date("2026-03-05T09:00:00.000Z");
        const records = [
          ...completedCycleRecords,
          { ...createEmptyDayLogRecord("2026-02-20"), pregnancyTest: "positive" as const },
        ];

        // Sanity check (not vacuous): the owner's REAL projection IS paused
        // in this fixture -- no period was logged after the positive test --
        // and no active PregnancyRecord exists, so suppression here can only
        // come from the builder's own internal pause recomputation, not the
        // threaded activePregnancy flag.
        const ownerHistory = buildCycleHistorySummary(baseProfile, records, now);
        const ownerProjection = buildCurrentCycleProjection(baseProfile, ownerHistory, records, now);
        expect(ownerProjection.isPregnancyPaused).toBe(true);

        const payload = buildPartnerSharedProjectionPayload(
          {
            accessLevel,
            dayLogs: records,
            generatedAt: now.toISOString(),
            generation: 1,
            grantID: "grant-1",
            ownerAccountID: "owner-1",
            profile: baseProfile,
            symptomRecords: [],
          },
          { suppressPredictions: false }, // no active PregnancyRecord
        );

        expect(payload.profile.unpredictableCycle).toBe(true);
        const serialized = JSON.stringify(payload);
        expect(serialized).not.toContain("paused");
        expect(serialized).not.toContain("pregnancy test");

        const readState = buildPartnerSharedReadState(payload, now, "en");
        expect(readState.cycleStatus.state).toBe("facts_only");
        expect(readState.cycleStatus.nextPeriodDate).toBeNull();
        expect(readState.cycleStatus.predictionExplanation).not.toContain("pregnancy");
        expect(readState.cycleStatus.predictionExplanation).not.toContain("paused");
        const readSerialized = JSON.stringify(readState);
        expect(readSerialized).not.toContain("paused");
        expect(readSerialized).not.toContain("pregnancy test");
      },
    );

    it.each([
      {
        name: "an active pregnancy record after the day-log pause lifts",
        options: { suppressPredictions: true },
        extraRecords: [
          { ...createEmptyDayLogRecord("2026-02-20"), pregnancyTest: "positive" as const },
          { ...createEmptyDayLogRecord("2026-02-25"), isPeriod: true, cycleStart: true },
        ],
      },
      {
        name: "the owner's own pregnancy pause with no pregnancy record",
        options: { suppressPredictions: false },
        extraRecords: [
          { ...createEmptyDayLogRecord("2026-02-20"), pregnancyTest: "positive" as const },
        ],
      },
    ])(
      "ships no prediction value in the summary snapshot for $name",
      ({ options, extraRecords }) => {
        const now = new Date("2026-03-05T09:00:00.000Z");

        const payload = buildPartnerSharedProjectionPayload(
          {
            accessLevel: "summary",
            dayLogs: [...completedCycleRecords, ...extraRecords],
            generatedAt: now.toISOString(),
            generation: 1,
            grantID: "grant-1",
            ownerAccountID: "owner-1",
            profile: baseProfile,
            symptomRecords: [],
          },
          options,
        );

        expect(payload.dayLogs).toEqual([]);
        expect(payload.summarySnapshot?.cycleStatus).toEqual({
          currentCycleDay: null,
          nextPeriodDate: null,
          nextPeriodWindowEndDate: null,
          nextPeriodWindowStartDate: null,
          predictionHint: "facts_only",
          state: "facts_only",
        });
        const serialized = JSON.stringify(payload);
        expect(serialized).not.toContain("paused");
        expect(serialized).not.toContain("pregnan");

        // Days later the partner still derives nothing from the snapshot.
        const readState = buildPartnerSharedReadState(
          payload,
          new Date("2026-03-08T09:00:00.000Z"),
          "en",
        );
        expect(readState.cycleStatus.currentCycleDay).toBeNull();
        expect(readState.cycleStatus.nextPeriodWindowStartDate).toBeNull();
        expect(readState.cycleStatus.predictionExplanation).not.toContain("pregnancy");
        expect(readState.summaryMetrics.totalLoggedDays).toBeGreaterThan(0);
      },
    );

    it.each(["summary", "full"] as const)(
      "keeps normal partner predictions for a plain cycle with no pregnancy signal at all (%s access, regression guard)",
      (accessLevel) => {
        const now = new Date("2026-02-10T09:00:00.000Z");

        const payload = buildPartnerSharedProjectionPayload(
          {
            accessLevel,
            dayLogs: completedCycleRecords,
            generatedAt: now.toISOString(),
            generation: 1,
            grantID: "grant-1",
            ownerAccountID: "owner-1",
            profile: baseProfile,
            symptomRecords: [],
          },
          { suppressPredictions: false },
        );

        // Unaffected: the owner's real unpredictableCycle setting (false)
        // passes through untouched, and normal predictions still compute.
        expect(payload.profile.unpredictableCycle).toBe(false);

        const readState = buildPartnerSharedReadState(payload, now, "en");
        expect(readState.cycleStatus.state).not.toBe("facts_only");
        expect(readState.cycleStatus.state).not.toBe("unknown");
        expect(readState.cycleStatus.nextPeriodDate).toBe("2026-02-26");
        expect(readState.cycleStatus.currentCycleDay).toBe(13);
      },
    );
  });
});

describe("pregnancy-excluded cycles in the partner projection (APP-96)", () => {
  // 28-day cycles up to the LMP, a pregnancy ended by a birth on 2026-11-15,
  // then the first period after it on 2026-12-02.
  const generatedAt = new Date(2026, 11, 8, 12).toISOString();
  const readAt = new Date(2026, 11, 8, 14);
  const profile = {
    ...createDefaultProfileRecord(),
    lastPeriodStart: "2026-12-02",
  };
  const dayLogs: DayLogRecord[] = [
    "2025-11-23",
    "2025-12-21",
    "2026-01-18",
    "2026-02-15",
    "2026-12-02",
  ].map((date) => ({
    ...createEmptyDayLogRecord(date),
    isPeriod: true,
    cycleStart: true,
  }));
  const endedPregnancy = { start: "2026-01-20", end: "2026-11-15" };
  const birthDay = { start: "2026-11-15", end: "2026-11-15" };

  function build(
    accessLevel: "full" | "summary",
    pregnancySpans: { start: string; end: string }[],
    logs: DayLogRecord[] = dayLogs,
    ownerProfile = profile,
  ) {
    return buildPartnerSharedProjectionPayload(
      {
        accessLevel,
        dayLogs: logs,
        generatedAt,
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile: ownerProfile,
        symptomRecords: [],
      },
      { pregnancySpans },
    );
  }

  it("ships a full partner only the start of each excluded cycle, never a pregnancy date", () => {
    const payload = build("full", [endedPregnancy, birthDay]);

    expect(payload.excludedCycleStarts).toStrictEqual([
      "2026-01-18",
      "2026-02-15",
    ]);
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain(endedPregnancy.start);
    expect(serialized).not.toContain(endedPregnancy.end);
  });

  it("drops the excluded cycles from the full partner's recomputed history", () => {
    const withoutSpans = buildPartnerSharedReadState(
      build("full", []),
      readAt,
      "en",
    );
    const withSpans = buildPartnerSharedReadState(
      build("full", [endedPregnancy, birthDay]),
      readAt,
      "en",
    );

    expect(withoutSpans.summaryMetrics.averageCycleLength).toBeGreaterThan(28);
    expect(withSpans.summaryMetrics.averageCycleLength).toBe(28);
    expect(withSpans.summaryMetrics.lastCycleLength).toBe(28);
  });

  it("ships nothing for an ended pregnancy that excludes no completed cycle yet", () => {
    const beforeFirstPeriod = dayLogs.filter(
      (record) => record.date !== "2026-12-02",
    );

    expect(
      build(
        "full",
        [{ start: "2026-02-15", end: "2026-11-15" }, birthDay],
        beforeFirstPeriod,
        {
          ...profile,
          lastPeriodStart: "2026-02-15",
        },
      ),
    ).not.toHaveProperty("excludedCycleStarts");
  });

  it("excludes the pregnancy cycle in a push made on the first period after it", () => {
    const payload = buildPartnerSharedProjectionPayload(
      {
        accessLevel: "full",
        dayLogs,
        generatedAt: new Date(2026, 11, 2, 9).toISOString(),
        generation: 1,
        grantID: "grant-1",
        ownerAccountID: "owner-1",
        profile,
        symptomRecords: [],
      },
      { pregnancySpans: [endedPregnancy, birthDay] },
    );

    const readNextDay = buildPartnerSharedReadState(payload, new Date(2026, 11, 3, 9), "en");

    expect(payload.excludedCycleStarts).toStrictEqual(["2026-01-18", "2026-02-15"]);
    expect(readNextDay.summaryMetrics.averageCycleLength).toBe(28);
  });

  it("excludes nothing by a span that reaches the owner's today", () => {
    const running = { start: "2026-01-20", end: "2026-12-08" };

    expect(build("full", [running])).not.toHaveProperty("excludedCycleStarts");
  });

  it("changes no partner figure when a pregnancy ends before any later period", () => {
    // An LMP a day before the logged start reaches into the previous cycle.
    const lmpBeforeStart = { start: "2026-02-14", end: "2026-12-07" };
    const beforeFirstPeriod = dayLogs.filter((record) => record.date !== "2026-12-02");
    const storedStart = { ...profile, lastPeriodStart: "2026-02-15" };

    const running = build("full", [{ ...lmpBeforeStart, end: "2026-12-08" }], beforeFirstPeriod, storedStart);
    const ended = build("full", [lmpBeforeStart], beforeFirstPeriod, storedStart);
    const summaryRunning = build("summary", [{ ...lmpBeforeStart, end: "2026-12-08" }], beforeFirstPeriod, storedStart);
    const summaryNone = build("summary", [], beforeFirstPeriod, storedStart);

    expect(running).not.toHaveProperty("excludedCycleStarts");
    expect(ended).not.toHaveProperty("excludedCycleStarts");
    expect(summaryRunning.summarySnapshot?.metrics).toStrictEqual(summaryNone.summarySnapshot?.metrics);
  });

  it("ships no excluded start at summary access and drops the cycles from the snapshot", () => {
    const payload = build("summary", [endedPregnancy, birthDay]);

    expect(payload).not.toHaveProperty("excludedCycleStarts");
    expect(payload.summarySnapshot?.metrics.averageCycleLength).toBe(28);
    expect(
      build("summary", []).summarySnapshot?.metrics.averageCycleLength,
    ).toBeGreaterThan(28);
  });

  it("reads only well-formed excluded starts from a full payload", () => {
    const payload = {
      ...build("full", []),
      excludedCycleStarts: [null, 42, "18.01.2026", "2026-01-18", "2026-02-15"],
    } as unknown as Parameters<typeof buildPartnerSharedReadState>[0];

    const readState = buildPartnerSharedReadState(payload, readAt, "en");

    expect(readState.summaryMetrics.averageCycleLength).toBe(28);
  });
});
