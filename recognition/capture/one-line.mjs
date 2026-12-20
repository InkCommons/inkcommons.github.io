// Prompts meant to be written on ONE line (held-out lines, words, drawn
// prompts): will the line fit the pad, and was it written on one row?
//
// A line that does not fit is continued on a second row from the left
// margin, and a single-line reader then fails on it: in the maintainer's own
// held-out capture (x-height 20 px on Seyès 80), sentences of 34 to 40
// characters went to a second row about 4 x-heights lower, read with 50 to
// 65 % character errors; those of 33 characters or fewer fitted. Nothing
// here is recorded: the page only warns.

/**
 * Average advance of one handwritten character, spaces included, in
 * x-heights. Calibrated on that capture: 33 characters at x-height 20 fill
 * about the 560 px a Seyès pad leaves after its margin at 1152 px wide.
 */
export const ADVANCE = 0.85;

/** The estimated width of `text` written at `xHeight` px, in px. */
export function estimatedWidth(text, xHeight) {
  return [...String(text ?? "").trim()].length * ADVANCE * xHeight;
}

/**
 * Does `text` fit `usable` px at `xHeight`? Returns { fits, width, fitting }:
 * `fitting` is the largest x-height at which it would fit (px), or 0 for an
 * empty text.
 */
export function fit(text, xHeight, usable) {
  const width = estimatedWidth(text, xHeight);
  const per = estimatedWidth(text, 1);
  return { fits: width <= usable, width, fitting: per ? usable / per : 0 };
}

/**
 * The rows of ink: a stroke starts a new row when it begins well left of
 * the row so far (more than `back` x-heights before its right end) and sits
 * clearly lower (its middle more than `drop` x-heights under the row's). An
 * accent or a t-bar added after a word goes left but not down, so it stays
 * in its row. `strokes` are [{ points: [{ x, y }] }] in the ink's
 * coordinates, `xHeight` in the same units (guides.xHeight). Returns the
 * number of rows.
 */
export function countRows(strokes, xHeight, { back = 4, drop = 2 } = {}) {
  if (!strokes?.length || !(xHeight > 0)) return strokes?.length ? 1 : 0;
  let rows = 1, right = -Infinity, middles = [];
  const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  for (const { points } of strokes) {
    if (!points?.length) continue;
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const left = Math.min(...xs), middle = (Math.min(...ys) + Math.max(...ys)) / 2;
    if (middles.length && left < right - back * xHeight && middle > median(middles) + drop * xHeight) {
      rows++;
      right = -Infinity;
      middles = [];
    }
    right = Math.max(right, ...xs);
    middles.push(middle);
  }
  return rows;
}
