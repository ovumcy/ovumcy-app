import type { PostpartumRecord } from "../models/postpartum";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import {
  SCREENING_INSTRUMENT_SPECS,
  createScreeningResponse,
  type ScreeningResponse,
} from "../models/screening";
import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import {
  buildScreeningHistorySummaryViewData,
  buildScreeningHistoryViewData,
  buildScreeningOfferViewData,
  buildScreeningQuestionnaireViewData,
  deleteAllScreeningData,
  buildScreeningResultViewData,
  resolveScreeningBand,
  scoreScreening,
} from "./screening-service";

function activePostpartum(): PostpartumRecord {
  return {
    id: "postpartum_1",
    status: "active",
    startedAt: "2026-05-01",
    modeOfDelivery: "vaginal",
    endedAt: null,
    endReason: null,
  };
}

function response(date: string, answers: number[]): ScreeningResponse {
  return createScreeningResponse({ date, answers });
}

const PHQ9 = SCREENING_INSTRUMENT_SPECS.phq9;
const ZEROS = new Array<number>(PHQ9.itemCount).fill(0);

// PHQ-9 answers that sum to `total` with item 9 = 0 (so the band is isolated
// from the self-harm flag). Spreads the total across items 1-8 in chunks of <=3.
function answersSumming(total: number): number[] {
  const answers = new Array<number>(PHQ9.itemCount).fill(0);
  let remaining = total;
  for (let index = 0; index < PHQ9.selfHarmItemIndex && remaining > 0; index += 1) {
    const value = Math.min(3, remaining);
    answers[index] = value;
    remaining -= value;
  }
  if (remaining > 0) {
    throw new Error("answersSumming: total too large to place with item 9 = 0");
  }
  return answers;
}

describe("scoreScreening + resolveScreeningBand", () => {
  it.each([
    [0, "minimal"],
    [4, "minimal"],
    [5, "mild"],
    [9, "mild"],
    [10, "moderate"],
    [14, "moderate"],
    [15, "moderatelySevere"],
    [19, "moderatelySevere"],
    [20, "severe"],
    [27, "severe"],
  ])("bands a score of %i as %s", (score, band) => {
    expect(resolveScreeningBand(score)).toBe(band);
  });

  it("sums answers and bands via scoreScreening", () => {
    expect(scoreScreening(answersSumming(9))).toEqual({
      score: 9,
      selfHarmFlag: false,
      band: "mild",
    });
    expect(scoreScreening(answersSumming(10)).band).toBe("moderate");
    expect(scoreScreening(answersSumming(20)).band).toBe("severe");
  });

  it("raises the self-harm flag at total 3 with item 9 = 1 while the band stays minimal", () => {
    const result = scoreScreening([1, 1, 0, 0, 0, 0, 0, 0, 1]);
    expect(result.score).toBe(3);
    expect(result.selfHarmFlag).toBe(true);
    expect(result.band).toBe("minimal");
  });
});

describe("buildScreeningOfferViewData", () => {
  const today = "2026-07-01";

  it("is not visible when there is no active postpartum record", () => {
    const offer = buildScreeningOfferViewData(null, [], today, "en");
    expect(offer.visible).toBe(false);
    expect(offer.ctaLabel.length).toBeGreaterThan(0);
  });

  it("is not visible when the postpartum record is ended", () => {
    const ended: PostpartumRecord = {
      ...activePostpartum(),
      status: "ended",
      endedAt: "2026-06-01",
      endReason: "manual",
    };
    expect(buildScreeningOfferViewData(ended, [], today, "en").visible).toBe(
      false,
    );
  });

  it("is visible in active postpartum when no screening exists yet", () => {
    expect(
      buildScreeningOfferViewData(activePostpartum(), [], today, "en").visible,
    ).toBe(true);
  });

  it("is not visible when the most recent screening is less than 14 days old", () => {
    const responses = [response("2026-06-20", ZEROS)]; // 11 days before today
    expect(
      buildScreeningOfferViewData(activePostpartum(), responses, today, "en")
        .visible,
    ).toBe(false);
  });

  it("is visible again when the most recent screening is at least 14 days old", () => {
    const responses = [
      response("2026-06-01", ZEROS),
      response("2026-06-17", ZEROS), // exactly 14 days before today
    ];
    expect(
      buildScreeningOfferViewData(activePostpartum(), responses, today, "en")
        .visible,
    ).toBe(true);
  });

  it("ignores a check-in dated after today when computing the cadence", () => {
    const due = [response("2026-06-01", ZEROS), response("2026-09-01", ZEROS)];
    expect(
      buildScreeningOfferViewData(activePostpartum(), due, today, "en").visible,
    ).toBe(true);
    expect(
      buildScreeningOfferViewData(
        activePostpartum(),
        [response("2026-08-01", ZEROS)],
        today,
        "en",
      ).visible,
    ).toBe(true);

    const notDue = [response("2026-06-25", ZEROS), response("2026-09-01", ZEROS)];
    expect(
      buildScreeningOfferViewData(activePostpartum(), notDue, today, "en")
        .visible,
    ).toBe(false);
  });
});

describe("buildScreeningQuestionnaireViewData", () => {
  it.each(SUPPORTED_INTERFACE_LANGUAGES)(
    "%s exposes nine PHQ-9 questions on the 0-3 scale with the attribution",
    (language) => {
      const viewData = buildScreeningQuestionnaireViewData(language);

      expect(viewData.questions).toHaveLength(PHQ9.itemCount);
      for (const [index, question] of viewData.questions.entries()) {
        expect(question.index).toBe(index);
        expect(question.question.trim().length).toBeGreaterThan(0);
        expect(question.options.map((option) => option.value)).toEqual([0, 1, 2, 3]);
      }
      expect(viewData.intro.attribution).toContain("PHQ-9");
      expect(viewData.intro.attribution).toContain("Pfizer");
      expect(viewData.intro.instruction).toContain("2");
      expect(JSON.stringify(viewData)).not.toMatch(/EPDS|Edinburgh|Cox/i);
    },
  );

  it("uses the official English wording, incl. the self-harm item 9", () => {
    const viewData = buildScreeningQuestionnaireViewData("en");
    expect(viewData.intro.instruction).toBe(
      "Over the last 2 weeks, how often have you been bothered by any of the following problems?",
    );
    expect(viewData.questions[0]?.options.map((option) => option.label)).toEqual([
      "Not at all",
      "Several days",
      "More than half the days",
      "Nearly every day",
    ]);
    expect(viewData.questions[PHQ9.selfHarmItemIndex]?.question).toBe(
      "Thoughts that you would be better off dead or of hurting yourself in some way",
    );
  });

  it("gives every question its own option objects", () => {
    const viewData = buildScreeningQuestionnaireViewData("en");
    expect(viewData.questions[0]?.options[0]).not.toBe(
      viewData.questions[1]?.options[0],
    );
  });

  it("states the not-a-diagnosis, may-be-inaccurate, see-a-doctor disclaimer", () => {
    const { disclaimer } = buildScreeningQuestionnaireViewData("en");
    expect(disclaimer).toContain("depression questionnaire");
    expect(disclaimer).toContain("not a diagnosis");
    expect(disclaimer).toContain("inaccurate");
    expect(disclaimer).toContain("doctor");
  });

  it("choosing the max-score option on every item totals 27 and flags self-harm", () => {
    const viewData = buildScreeningQuestionnaireViewData("en");
    const worstAnswers = viewData.questions.map(
      (question) =>
        Math.max(...question.options.map((option) => option.value)),
    );
    expect(scoreScreening(worstAnswers)).toEqual({
      score: 27,
      selfHarmFlag: true,
      band: "severe",
    });
  });
});

describe("buildScreeningResultViewData", () => {
  it("renders neutral band copy without a crisis block when the flag is clear", () => {
    const viewData = buildScreeningResultViewData(
      scoreScreening(answersSumming(4)),
      "en",
    );
    expect(viewData.band).toBe("minimal");
    expect(viewData.scoreCaption).toBe("Total 4 of 27");
    expect(viewData.crisisSupport).toBeNull();
    expect(viewData.bandBody.length).toBeGreaterThan(0);
  });

  it("renders the crisis-support block whenever the self-harm flag is raised, overriding the band", () => {
    const viewData = buildScreeningResultViewData(
      scoreScreening([1, 1, 0, 0, 0, 0, 0, 0, 1]),
      "en",
    );
    expect(viewData.band).toBe("minimal");
    expect(viewData.crisisSupport).not.toBeNull();
    // Fixed guidance always present; no personal contact was passed.
    expect(viewData.crisisSupport?.guidance).toContain("immediate support");
    expect(viewData.crisisSupport?.contactDisplayLine).toBeNull();
  });

  it("threads a personal crisis contact into the block when the flag is raised", () => {
    const viewData = buildScreeningResultViewData(
      scoreScreening([0, 0, 0, 0, 0, 0, 0, 0, 1]),
      "en",
      { name: "Mum", phone: "07700 900000" },
    );
    expect(viewData.crisisSupport?.contactDisplayLine).toBe(
      "Your support contact: Mum — 07700 900000",
    );
    // A contact never surfaces when the flag is clear (no crisis block at all).
    const clear = buildScreeningResultViewData(
      scoreScreening(answersSumming(2)),
      "en",
      { name: "Mum", phone: "07700 900000" },
    );
    expect(clear.crisisSupport).toBeNull();
  });

  it.each(SUPPORTED_INTERFACE_LANGUAGES)(
    "%s has distinct calm copy for each of the five bands",
    (language) => {
      const bodies = [0, 5, 10, 15, 20].map(
        (total) =>
          buildScreeningResultViewData(scoreScreening(answersSumming(total)), language)
            .bandBody,
      );
      expect(new Set(bodies).size).toBe(5);
      for (const body of bodies) {
        expect(body).not.toContain("!");
      }
    },
  );

  it.each(SUPPORTED_INTERFACE_LANGUAGES)(
    "%s raises the crisis block for a non-zero item 9",
    (language) => {
      const viewData = buildScreeningResultViewData(
        scoreScreening([0, 0, 0, 0, 0, 0, 0, 0, 2]),
        language,
      );
      expect(viewData.crisisSupport).not.toBeNull();
    },
  );
});

describe("buildScreeningHistoryViewData", () => {
  it("lists rows newest-first with date, instrument and score only (no answers)", () => {
    const responses = [
      response("2026-06-01", answersSumming(5)),
      response("2026-07-01", answersSumming(12)),
    ];
    const viewData = buildScreeningHistoryViewData(responses, "en");

    expect(viewData.hasEntries).toBe(true);
    expect(viewData.rows.map((row) => row.date)).toEqual([
      "2026-07-01",
      "2026-06-01",
    ]);
    expect(viewData.rows[0]?.score).toBe(12);
    expect(viewData.rows[0]?.label).toBe("July 1, 2026 — PHQ-9, score 12 of 27");
    // The serialized row view-data must not leak the per-item answers.
    expect(JSON.stringify(viewData.rows)).not.toContain("answers");
  });

  it("keeps a stored EPDS response readable on its own 0-30 scale", () => {
    const epds = createScreeningResponse({
      instrument: "epds",
      date: "2026-05-01",
      answers: [3, 3, 3, 3, 3, 0, 0, 0, 0, 0],
    });
    const viewData = buildScreeningHistoryViewData(
      [epds, response("2026-07-01", answersSumming(7))],
      "en",
    );
    expect(viewData.rows.map((row) => row.label)).toEqual([
      "July 1, 2026 — PHQ-9, score 7 of 27",
      "May 1, 2026 — EPDS, score 15 of 30",
    ]);
    expect(viewData.rows[1]?.instrument).toBe("epds");
  });

  it("reports an empty state when there are no responses", () => {
    const viewData = buildScreeningHistoryViewData([], "en");
    expect(viewData.hasEntries).toBe(false);
    expect(viewData.rows).toEqual([]);
    expect(viewData.empty.length).toBeGreaterThan(0);
  });
});

describe("buildScreeningHistorySummaryViewData", () => {
  it("is null when no response exists", () => {
    expect(buildScreeningHistorySummaryViewData([], "en", "2026-07-10")).toBeNull();
  });

  it("summarizes the most recent response as a last-check-in row", () => {
    const responses = [
      response("2026-06-01", answersSumming(5)),
      response("2026-07-01", answersSumming(12)),
    ];
    const summary = buildScreeningHistorySummaryViewData(responses, "en", "2026-07-10");
    expect(summary?.label).toBe("Last check-in: July 1, 2026, PHQ-9 score 12 of 27");
    expect(
      buildScreeningHistorySummaryViewData(responses, "de", "2026-07-10")?.label,
    ).toContain("1. Juli 2026");
  });

  it("names the last check-in on or before today, not a future-dated one", () => {
    const responses = [
      response("2026-07-01", answersSumming(12)),
      response("2026-08-01", answersSumming(3)),
    ];
    expect(buildScreeningHistorySummaryViewData(responses, "en", "2026-07-10")?.label).toBe(
      "Last check-in: July 1, 2026, PHQ-9 score 12 of 27",
    );
  });

  it("still shows the row when every check-in is future-dated", () => {
    const responses = [response("2026-08-01", answersSumming(3))];
    expect(buildScreeningHistorySummaryViewData(responses, "en", "2026-07-10")?.label).toBe(
      "Last check-in: August 1, 2026, PHQ-9 score 3 of 27",
    );
  });
});

describe("defensive branches", () => {
  it("scores an empty answers array as zero with no self-harm flag", () => {
    expect(scoreScreening([])).toEqual({
      score: 0,
      selfHarmFlag: false,
      band: "minimal",
    });
  });

  it("does not offer a screening when today is malformed (fail closed)", () => {
    const viewData = buildScreeningOfferViewData(
      activePostpartum(),
      [],
      "not-a-date",
      "en",
    );
    expect(viewData.visible).toBe(false);
  });

  it("ignores responses with unparseable dates when resolving the latest one", () => {
    // The corrupt-dated response would be the "latest" if trusted; skipping it
    // makes the 20-days-old response authoritative, so the repeat is due.
    const viewData = buildScreeningOfferViewData(
      activePostpartum(),
      [
        response("2026-06-11", ZEROS),
        // Built literally: the create/sanitize helpers reject a bad date, so
        // only a corrupted stored row can carry one.
        { ...response("2026-06-01", ZEROS), date: "junk" },
        response("2026-06-01", ZEROS),
      ],
      "2026-07-01",
      "en",
    );
    expect(viewData.visible).toBe(true);
  });

  it("reports deleteAllScreeningData outcomes for both success and failure", async () => {
    const okStorage = createLocalAppStorageMock();
    await expect(deleteAllScreeningData(okStorage)).resolves.toEqual({
      ok: true,
    });
    expect(okStorage.deleteAllScreeningData).toHaveBeenCalled();

    const brokenStorage = createLocalAppStorageMock({
      deleteAllScreeningData: jest.fn().mockRejectedValue(new Error("busy")),
    });
    await expect(deleteAllScreeningData(brokenStorage)).resolves.toEqual({
      ok: false,
      errorCode: "generic",
    });
  });
});
