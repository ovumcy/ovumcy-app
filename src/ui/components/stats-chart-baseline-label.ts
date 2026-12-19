// Placement of the average line's caption (web chart-lite drawBaseline): the
// first spot that no stretch of the data line and no point runs through wins.

export type ChartSegment = { x1: number; y1: number; x2: number; y2: number };
export type ChartObstacle = { x: number; y: number };
export type BaselineLabelPlot = { left: number; top: number; right: number; bottom: number };

export type BaselineLabelPlacement = { right: number; baseline: number };

const INSET = 8;
const ABOVE_OFFSET = 6;
const BELOW_OFFSET = 14;
const TEXT_HEIGHT = 12;
const SLIDE_STEP = 8;

export function segmentCrossesBox(
  segment: ChartSegment,
  box: { left: number; top: number; right: number; bottom: number },
  pad: number,
): boolean {
  const { x1, y1, x2, y2 } = segment;
  const spanLeft = Math.max(Math.min(x1, x2), box.left - pad);
  const spanRight = Math.min(Math.max(x1, x2), box.right + pad);
  if (spanLeft > spanRight) {
    return false;
  }
  let yLeft: number;
  let yRight: number;
  if (x1 === x2) {
    yLeft = Math.min(y1, y2);
    yRight = Math.max(y1, y2);
  } else {
    const yAt = (x: number) => y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
    yLeft = yAt(spanLeft);
    yRight = yAt(spanRight);
  }
  return Math.max(yLeft, yRight) >= box.top - pad && Math.min(yLeft, yRight) <= box.bottom + pad;
}

// `baseline` is the text's bottom edge; `right` its right edge (anchor "end").
export function placeBaselineLabel({
  baselineY,
  lineWidth,
  obstacles,
  obstacleRadius,
  plot,
  segments,
  textWidth,
}: {
  baselineY: number;
  lineWidth: number;
  obstacles: readonly ChartObstacle[];
  obstacleRadius: number;
  plot: BaselineLabelPlot;
  segments: readonly ChartSegment[];
  textWidth: number;
}): BaselineLabelPlacement {
  const clampY = (value: number) =>
    Math.min(plot.bottom - INSET / 2, Math.max(plot.top + INSET, value));
  const above = clampY(baselineY - ABOVE_OFFSET);
  const below = clampY(baselineY + BELOW_OFFSET);
  const rightEdge = plot.right - INSET;
  const leftEdge = plot.left + INSET + textWidth;
  const candidates: BaselineLabelPlacement[] = [
    { right: rightEdge, baseline: above },
    { right: leftEdge, baseline: above },
    { right: rightEdge, baseline: below },
    { right: leftEdge, baseline: below },
  ];
  for (let right = rightEdge - SLIDE_STEP; right - textWidth >= plot.left; right -= SLIDE_STEP) {
    candidates.push({ right, baseline: above }, { right, baseline: below });
  }

  let best = candidates[0] as BaselineLabelPlacement;
  let bestScore = Infinity;
  for (const raw of candidates) {
    const candidate = { ...raw, right: Math.max(raw.right, plot.left + textWidth) };
    const box = {
      left: candidate.right - textWidth,
      top: candidate.baseline - TEXT_HEIGHT,
      right: candidate.right,
      bottom: candidate.baseline,
    };
    let score = 0;
    for (const segment of segments) {
      if (segmentCrossesBox(segment, box, lineWidth / 2)) {
        score += 1;
      }
    }
    for (const point of obstacles) {
      if (
        point.x >= box.left - obstacleRadius &&
        point.x <= box.right + obstacleRadius &&
        point.y >= box.top - obstacleRadius &&
        point.y <= box.bottom + obstacleRadius
      ) {
        score += 1;
      }
    }
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
      if (score === 0) {
        break;
      }
    }
  }
  return best;
}
