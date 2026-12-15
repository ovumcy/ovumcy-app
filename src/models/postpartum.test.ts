import {
  CORE_RECOVERY_WEEKS_MAX,
  EARLY_WEEKS_MAX,
  createPostpartumRecord,
  hasActivePostpartum,
  MAX_FEEDING_STATUS_ENTRIES,
  resolveCurrentFeedingStatus,
  sanitizeFeedingStatus,
  sanitizePostpartumRecord,
  type PostpartumRecord,
} from "./postpartum";

describe("createPostpartumRecord", () => {
  it("creates an active record with the birth date and null end fields", () => {
    const record = createPostpartumRecord({
      startedAt: "2026-06-01",
      modeOfDelivery: "cesarean",
    });

    expect(record.status).toBe("active");
    expect(record.startedAt).toBe("2026-06-01");
    expect(record.modeOfDelivery).toBe("cesarean");
    expect(record.endedAt).toBeNull();
    expect(record.endReason).toBeNull();
    expect(record.id.startsWith("postpartum_")).toBe(true);
  });

  it("defaults modeOfDelivery to null when omitted", () => {
    const record = createPostpartumRecord({ startedAt: "2026-06-01" });
    expect(record.modeOfDelivery).toBeNull();
  });

  it("gives each record a distinct id", () => {
    const a = createPostpartumRecord({ startedAt: "2026-06-01" });
    const b = createPostpartumRecord({ startedAt: "2026-06-01" });
    expect(a.id).not.toBe(b.id);
  });
});

describe("hasActivePostpartum", () => {
  it("is true only when a record has status active", () => {
    const active = createPostpartumRecord({ startedAt: "2026-06-01" });
    const ended: PostpartumRecord = {
      ...active,
      id: "postpartum_ended",
      status: "ended",
      endedAt: "2026-06-20",
      endReason: "manual",
    };

    expect(hasActivePostpartum([])).toBe(false);
    expect(hasActivePostpartum([ended])).toBe(false);
    expect(hasActivePostpartum([ended, active])).toBe(true);
  });
});

describe("recovery-phase constants", () => {
  it("anchor the early/core boundaries at 2 and 6 weeks", () => {
    expect(EARLY_WEEKS_MAX).toBe(2);
    expect(CORE_RECOVERY_WEEKS_MAX).toBe(6);
  });
});

describe("sanitizePostpartumRecord", () => {
  function validRecord(): PostpartumRecord {
    return {
      id: "postpartum_1",
      status: "active",
      startedAt: "2026-06-01",
      modeOfDelivery: "vaginal",
      endedAt: null,
      endReason: null,
    };
  }

  it("round-trips a fully valid record unchanged", () => {
    const record = validRecord();
    expect(sanitizePostpartumRecord(record)).toEqual(record);
  });

  it("round-trips a valid ended record with an end reason", () => {
    const record: PostpartumRecord = {
      ...validRecord(),
      status: "ended",
      endedAt: "2026-07-15",
      endReason: "cycle_returned",
    };
    expect(sanitizePostpartumRecord(record)).toEqual(record);
  });

  it.each([null, undefined, 42, "x", []])(
    "rejects a non-object payload (%p)",
    (value) => {
      expect(sanitizePostpartumRecord(value)).toBeNull();
    },
  );

  it("rejects a record with a blank id", () => {
    expect(sanitizePostpartumRecord({ ...validRecord(), id: "   " })).toBeNull();
  });

  it("rejects a record with an unknown status", () => {
    expect(
      sanitizePostpartumRecord({ ...validRecord(), status: "paused" }),
    ).toBeNull();
  });

  it("rejects a record whose startedAt is not a valid calendar date", () => {
    expect(
      sanitizePostpartumRecord({ ...validRecord(), startedAt: "2026-02-30" }),
    ).toBeNull();
    expect(
      sanitizePostpartumRecord({ ...validRecord(), startedAt: "not-a-date" }),
    ).toBeNull();
  });

  it("falls back to null for an invalid modeOfDelivery / endedAt / endReason", () => {
    const sanitized = sanitizePostpartumRecord({
      ...validRecord(),
      modeOfDelivery: "twins",
      endedAt: "2026-13-40",
      endReason: "loss",
    });
    expect(sanitized).not.toBeNull();
    expect(sanitized?.modeOfDelivery).toBeNull();
    expect(sanitized?.endedAt).toBeNull();
    expect(sanitized?.endReason).toBeNull();
  });

  it("trims a padded id", () => {
    const sanitized = sanitizePostpartumRecord({
      ...validRecord(),
      id: "  postpartum_pad  ",
    });
    expect(sanitized?.id).toBe("postpartum_pad");
  });
});

describe("record id generation without crypto.randomUUID", () => {
  it("falls back to a time+counter id when the platform lacks randomUUID", () => {
    const cryptoObject = globalThis.crypto as { randomUUID?: () => string };
    Object.defineProperty(cryptoObject, "randomUUID", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      const record = createPostpartumRecord({ startedAt: "2026-06-01" });
      expect(record.id).toMatch(/^postpartum_[0-9a-z]+_[0-9a-z]+$/);
    } finally {
      delete (cryptoObject as Record<string, unknown>).randomUUID;
    }
  });
});

describe("sanitize non-string field guards", () => {
  const validRecord: PostpartumRecord = {
    id: "postpartum_1",
    status: "active",
    startedAt: "2026-06-01",
    modeOfDelivery: null,
    endedAt: null,
    endReason: null,
  };

  it("rejects a record whose id or startedAt is not a string", () => {
    expect(sanitizePostpartumRecord({ ...validRecord, id: 42 })).toBeNull();
    expect(
      sanitizePostpartumRecord({ ...validRecord, startedAt: 42 }),
    ).toBeNull();
  });
});

describe("feeding status sanitize", () => {
  const base = {
    id: "postpartum_feed",
    status: "active",
    startedAt: "2026-06-01",
    modeOfDelivery: null,
    endedAt: null,
    endReason: null,
  };

  it("keeps a valid change list and the key stays absent when none was noted", () => {
    const record = sanitizePostpartumRecord({
      ...base,
      feedingStatus: [
        { since: "2026-06-01", status: "exclusive" },
        { since: "2026-08-10", status: "partial" },
      ],
    });
    expect(record?.feedingStatus).toEqual([
      { since: "2026-06-01", status: "exclusive" },
      { since: "2026-08-10", status: "partial" },
    ]);
    expect(resolveCurrentFeedingStatus(record as PostpartumRecord)).toBe(
      "partial",
    );

    const bare = sanitizePostpartumRecord(base);
    expect(bare).not.toHaveProperty("feedingStatus");
    expect(resolveCurrentFeedingStatus(bare as PostpartumRecord)).toBeNull();
  });

  it("drops invalid entries, entries before the birth and unknown entry keys", () => {
    const record = sanitizePostpartumRecord({
      ...base,
      feedingStatus: [
        { since: "2026-05-31", status: "exclusive" },
        { since: "2026-02-30", status: "partial" },
        { since: "2026-06-05", status: "mixed" },
        { since: 20260604, status: "partial" },
        null,
        "exclusive",
        { since: "2026-06-03", status: "none", note: "x" },
      ],
    });
    expect(record?.feedingStatus).toEqual([
      { since: "2026-06-03", status: "none" },
    ]);
  });

  it("omits the field when the value is not an array or every entry is invalid", () => {
    expect(
      sanitizePostpartumRecord({ ...base, feedingStatus: "exclusive" }),
    ).not.toHaveProperty("feedingStatus");
    expect(
      sanitizePostpartumRecord({
        ...base,
        feedingStatus: [{ since: "2026-01-01", status: "exclusive" }],
      }),
    ).not.toHaveProperty("feedingStatus");
  });

  it("sorts, keeps one entry per day (the later wins) and collapses repeats", () => {
    expect(
      sanitizeFeedingStatus(
        [
          { since: "2026-07-01", status: "partial" },
          { since: "2026-06-01", status: "exclusive" },
          { since: "2026-06-10", status: "exclusive" },
          { since: "2026-07-01", status: "none" },
        ],
        "2026-06-01",
      ),
    ).toEqual([
      { since: "2026-06-01", status: "exclusive" },
      { since: "2026-07-01", status: "none" },
    ]);
  });

  it("caps the list to the most recent entries", () => {
    const entries = Array.from(
      { length: MAX_FEEDING_STATUS_ENTRIES + 5 },
      (_, index) => {
        const date = new Date(2026, 5, 1 + index);
        const since = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        return { since, status: index % 2 === 0 ? "exclusive" : "partial" };
      },
    );
    const result = sanitizeFeedingStatus(entries, "2026-06-01");
    expect(result).toHaveLength(MAX_FEEDING_STATUS_ENTRIES);
    expect(result[result.length - 1]).toEqual(entries[entries.length - 1]);
    expect(result[0]).toEqual(entries[5]);
  });
});
