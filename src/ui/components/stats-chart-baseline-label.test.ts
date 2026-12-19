import { placeBaselineLabel, segmentCrossesBox } from "./stats-chart-baseline-label";

const plot = { left: 40, top: 20, right: 340, bottom: 170 };

function crosses(
  placement: { right: number; baseline: number },
  textWidth: number,
  segment: { x1: number; y1: number; x2: number; y2: number },
) {
  return segmentCrossesBox(
    segment,
    {
      left: placement.right - textWidth,
      top: placement.baseline - 12,
      right: placement.right,
      bottom: placement.baseline,
    },
    1.3,
  );
}

describe("placeBaselineLabel", () => {
  it("keeps the default spot, right end above the line, when nothing runs through it", () => {
    const placement = placeBaselineLabel({
      baselineY: 100,
      lineWidth: 2.6,
      obstacles: [],
      obstacleRadius: 5,
      plot,
      segments: [{ x1: 40, y1: 160, x2: 340, y2: 160 }],
      textWidth: 80,
    });

    expect(placement).toEqual({ right: 332, baseline: 94 });
  });

  it("slides along the average line until the data line no longer crosses the caption", () => {
    // A narrow plot whose line crosses the average near both ends.
    const narrow = { left: 40, top: 20, right: 220, bottom: 170 };
    const segments = [
      { x1: 40, y1: 80, x2: 100, y2: 120 },
      { x1: 100, y1: 120, x2: 160, y2: 100 },
      { x1: 160, y1: 100, x2: 220, y2: 85 },
    ];
    const textWidth = 70;
    const placement = placeBaselineLabel({
      baselineY: 100,
      lineWidth: 2.6,
      obstacles: [],
      obstacleRadius: 5,
      plot: narrow,
      segments,
      textWidth,
    });

    for (const segment of segments) {
      expect(crosses(placement, textWidth, segment)).toBe(false);
    }
    expect(placement.right - textWidth).toBeGreaterThanOrEqual(narrow.left);
  });

  it("moves off a point that sits on the default spot", () => {
    const placement = placeBaselineLabel({
      baselineY: 100,
      lineWidth: 2.6,
      obstacles: [{ x: 300, y: 90 }],
      obstacleRadius: 5,
      plot,
      segments: [],
      textWidth: 80,
    });

    expect(placement).toEqual({ right: 128, baseline: 94 });
  });

  it("settles on the least-crossed spot when none is clear", () => {
    const placement = placeBaselineLabel({
      baselineY: 100,
      lineWidth: 2.6,
      obstacles: [],
      obstacleRadius: 5,
      plot: { left: 40, top: 20, right: 120, bottom: 170 },
      segments: [{ x1: 40, y1: 20, x2: 40, y2: 170 }, { x1: 30, y1: 100, x2: 130, y2: 100 }],
      textWidth: 90,
    });

    expect(placement.right).toBe(138);
  });
});

describe("segmentCrossesBox", () => {
  const box = { left: 10, top: 10, right: 20, bottom: 20 };

  it("misses a stretch entirely to one side", () => {
    expect(segmentCrossesBox({ x1: 30, y1: 0, x2: 40, y2: 30 }, box, 0)).toBe(false);
  });

  it("finds a vertical stretch through the box", () => {
    expect(segmentCrossesBox({ x1: 15, y1: 0, x2: 15, y2: 30 }, box, 0)).toBe(true);
  });

  it("misses a sloped stretch passing above the box", () => {
    expect(segmentCrossesBox({ x1: 0, y1: 0, x2: 30, y2: 5 }, box, 0)).toBe(false);
  });
});
