import {
  CURRENT_SCREENING_INSTRUMENT,
  SCREENING_INSTRUMENT_SPECS,
  SCREENING_REPEAT_MIN_DAYS,
  createScreeningResponse,
  sanitizeScreeningResponse,
  type ScreeningResponse,
} from "./screening";

function answers(...values: number[]): number[] {
  return values;
}

const PHQ9_ITEMS = SCREENING_INSTRUMENT_SPECS.phq9.itemCount;
const ALL_ZEROS = new Array<number>(PHQ9_ITEMS).fill(0);
const ALL_THREES = new Array<number>(PHQ9_ITEMS).fill(3);

describe("instrument specs", () => {
  it("offers PHQ-9 for new screenings", () => {
    expect(CURRENT_SCREENING_INSTRUMENT).toBe("phq9");
  });

  it("pins the PHQ-9 and EPDS shapes", () => {
    expect(SCREENING_INSTRUMENT_SPECS).toEqual({
      phq9: { itemCount: 9, maxScore: 27, selfHarmItemIndex: 8 },
      epds: { itemCount: 10, maxScore: 30, selfHarmItemIndex: 9 },
    });
  });
});

describe("createScreeningResponse", () => {
  it("defaults to PHQ-9 and sums the nine answers", () => {
    const record = createScreeningResponse({
      date: "2026-07-01",
      answers: answers(1, 2, 0, 3, 1, 0, 2, 1, 0),
    });

    expect(record.score).toBe(10);
    expect(record.instrument).toBe("phq9");
    expect(record.date).toBe("2026-07-01");
    expect(record.answers).toEqual([1, 2, 0, 3, 1, 0, 2, 1, 0]);
    expect(record.id.startsWith("screening_")).toBe(true);
  });

  it("scores all-zeros as 0 with no self-harm flag", () => {
    const record = createScreeningResponse({
      date: "2026-07-01",
      answers: ALL_ZEROS,
    });
    expect(record.score).toBe(0);
    expect(record.selfHarmFlag).toBe(false);
  });

  it("scores all-threes as the maximum 27 and raises the self-harm flag", () => {
    const record = createScreeningResponse({
      date: "2026-07-01",
      answers: ALL_THREES,
    });
    expect(record.score).toBe(27);
    expect(record.selfHarmFlag).toBe(true);
  });

  it("raises the self-harm flag on ANY non-zero item 9 even when the total is low", () => {
    const record = createScreeningResponse({
      date: "2026-07-01",
      answers: answers(0, 0, 0, 0, 0, 0, 0, 0, 1),
    });
    expect(record.score).toBe(1);
    expect(record.selfHarmFlag).toBe(true);
  });

  it("does NOT raise the self-harm flag for non-zero answers on other items", () => {
    const record = createScreeningResponse({
      date: "2026-07-01",
      answers: answers(3, 3, 3, 3, 3, 3, 3, 3, 0),
    });
    expect(record.score).toBe(24);
    expect(record.selfHarmFlag).toBe(false);
  });

  it("builds a pre-switch EPDS fixture when asked explicitly", () => {
    const record = createScreeningResponse({
      instrument: "epds",
      date: "2026-07-01",
      answers: answers(0, 0, 0, 0, 0, 0, 0, 0, 0, 2),
    });
    expect(record.instrument).toBe("epds");
    expect(record.score).toBe(2);
    expect(record.selfHarmFlag).toBe(true);
  });

  it("gives each response a distinct id", () => {
    const a = createScreeningResponse({ date: "2026-07-01", answers: ALL_ZEROS });
    const b = createScreeningResponse({ date: "2026-07-01", answers: ALL_ZEROS });
    expect(a.id).not.toBe(b.id);
  });

  it.each([
    ["too few answers", answers(0, 0, 0)],
    ["the ten-answer EPDS shape", new Array<number>(10).fill(0)],
    ["an out-of-range answer", answers(4, 0, 0, 0, 0, 0, 0, 0, 0)],
    ["a negative answer", answers(-1, 0, 0, 0, 0, 0, 0, 0, 0)],
    ["a non-integer answer", answers(1.5, 0, 0, 0, 0, 0, 0, 0, 0)],
  ])("throws when given %s", (_label, invalid) => {
    expect(() =>
      createScreeningResponse({ date: "2026-07-01", answers: invalid }),
    ).toThrow("answers must be 9 integers in 0-3");
  });

  it("throws on a malformed completion date", () => {
    expect(() =>
      createScreeningResponse({ date: "2026-13-40", answers: ALL_ZEROS }),
    ).toThrow();
  });
});

describe("SCREENING_REPEAT_MIN_DAYS", () => {
  it("is 14 days", () => {
    expect(SCREENING_REPEAT_MIN_DAYS).toBe(14);
  });
});

describe("sanitizeScreeningResponse", () => {
  function validPhq9(): ScreeningResponse {
    return {
      id: "screening_1",
      date: "2026-07-01",
      instrument: "phq9",
      answers: [1, 2, 0, 3, 1, 0, 2, 1, 0],
      score: 10,
      selfHarmFlag: false,
    };
  }

  function validEpds(): ScreeningResponse {
    return {
      id: "screening_old",
      date: "2026-05-01",
      instrument: "epds",
      answers: [1, 2, 0, 3, 1, 0, 2, 1, 0, 0],
      score: 10,
      selfHarmFlag: false,
    };
  }

  it("round-trips a valid PHQ-9 record unchanged", () => {
    const record = validPhq9();
    expect(sanitizeScreeningResponse(record)).toEqual(record);
  });

  it("keeps a stored EPDS record readable, unchanged", () => {
    const record = validEpds();
    expect(sanitizeScreeningResponse(record)).toEqual(record);
  });

  it("checks the answer count against the record's own instrument", () => {
    expect(
      sanitizeScreeningResponse({ ...validPhq9(), answers: validEpds().answers }),
    ).toBeNull();
    expect(
      sanitizeScreeningResponse({ ...validEpds(), answers: validPhq9().answers }),
    ).toBeNull();
  });

  it.each([null, undefined, 42, "x", []])(
    "rejects a non-object payload (%p)",
    (value) => {
      expect(sanitizeScreeningResponse(value)).toBeNull();
    },
  );

  it("rejects a record with a blank id", () => {
    expect(sanitizeScreeningResponse({ ...validPhq9(), id: "  " })).toBeNull();
  });

  it("trims a padded id", () => {
    const sanitized = sanitizeScreeningResponse({
      ...validPhq9(),
      id: "  screening_pad  ",
    });
    expect(sanitized?.id).toBe("screening_pad");
  });

  it.each(["gad7", "", undefined, 1])(
    "rejects an unknown instrument (%p)",
    (instrument) => {
      expect(
        sanitizeScreeningResponse({ ...validPhq9(), instrument }),
      ).toBeNull();
    },
  );

  it("rejects a malformed completion date", () => {
    expect(
      sanitizeScreeningResponse({ ...validPhq9(), date: "2026-02-30" }),
    ).toBeNull();
    expect(
      sanitizeScreeningResponse({ ...validPhq9(), date: "nope" }),
    ).toBeNull();
  });

  it.each([
    ["wrong length", [0, 0, 0]],
    ["out-of-range value", [4, 0, 0, 0, 0, 0, 0, 0, 0]],
    ["non-integer value", [1.5, 0, 0, 0, 0, 0, 0, 0, 0]],
    ["not an array", "000000000"],
  ])("rejects answers with %s", (_label, invalid) => {
    expect(
      sanitizeScreeningResponse({ ...validPhq9(), answers: invalid }),
    ).toBeNull();
  });

  it("recomputes and corrects a stored score that disagrees with the answers", () => {
    // History integrity beats stored-value trust: a drifted/tampered row that
    // claims score 0 must never surface as a reassuring zero.
    expect(sanitizeScreeningResponse({ ...validPhq9(), score: 0 })?.score).toBe(10);
    expect(sanitizeScreeningResponse({ ...validEpds(), score: 0 })?.score).toBe(10);
  });

  it("recomputes the self-harm flag from each instrument's own self-harm item", () => {
    const phq9 = sanitizeScreeningResponse({
      ...validPhq9(),
      answers: [0, 0, 0, 0, 0, 0, 0, 0, 2],
      selfHarmFlag: false,
    });
    expect(phq9?.selfHarmFlag).toBe(true);
    expect(phq9?.score).toBe(2);

    const epds = sanitizeScreeningResponse({
      ...validEpds(),
      answers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
      selfHarmFlag: false,
    });
    expect(epds?.selfHarmFlag).toBe(true);

    // An EPDS item 9 answer is not the EPDS self-harm item.
    const epdsItem9 = sanitizeScreeningResponse({
      ...validEpds(),
      answers: [0, 0, 0, 0, 0, 0, 0, 0, 3, 0],
      selfHarmFlag: true,
    });
    expect(epdsItem9?.selfHarmFlag).toBe(false);

    const inverse = sanitizeScreeningResponse({
      ...validPhq9(),
      answers: [3, 3, 0, 0, 0, 0, 0, 0, 0],
      selfHarmFlag: true,
    });
    expect(inverse?.selfHarmFlag).toBe(false);
  });
});

describe("createScreeningResponse guards", () => {
  it("throws on an unknown screening instrument", () => {
    expect(() =>
      createScreeningResponse({
        instrument: "gad7" as ScreeningResponse["instrument"],
        date: "2026-07-01",
        answers: ALL_ZEROS,
      }),
    ).toThrow("createScreeningResponse: unknown instrument");
  });

  it("falls back to a time+counter id when the platform lacks randomUUID", () => {
    const cryptoObject = globalThis.crypto as { randomUUID?: () => string };
    Object.defineProperty(cryptoObject, "randomUUID", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      const record = createScreeningResponse({
        date: "2026-07-01",
        answers: ALL_ZEROS,
      });
      expect(record.id).toMatch(/^screening_[0-9a-z]+_[0-9a-z]+$/);
    } finally {
      delete (cryptoObject as Record<string, unknown>).randomUUID;
    }
  });
});

describe("sanitize non-string field guards", () => {
  const validResponse: ScreeningResponse = {
    id: "screening_1",
    date: "2026-07-01",
    instrument: "phq9",
    answers: [1, 2, 0, 3, 1, 0, 2, 1, 0],
    score: 10,
    selfHarmFlag: false,
  };

  it("rejects a response whose id or date is not a string", () => {
    expect(sanitizeScreeningResponse({ ...validResponse, id: 42 })).toBeNull();
    expect(
      sanitizeScreeningResponse({ ...validResponse, date: 42 }),
    ).toBeNull();
  });
});
