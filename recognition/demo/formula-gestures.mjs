// Formula editing gestures in the demo's Edit mode (ADR 0036 of InkCommons
// Recognition), phase 1: a scratch-out deletes symbols. A gesture resolves
// against the best reading's `symbols[].ink` (maths result v1): ink ranges
// `{ stroke, start, end }`, half-open, into the strokes that were read.
// Nothing here calls the recogniser. Pure functions, in the pad's ink
// coordinates (CSS px when the first stroke began), so Node checks them
// (recognition/build/formula-gestures.test.cjs).

// Every threshold of the editing gestures, in one place. They are guesses
// to tune on real use (ADR 0036, Consequences). Lengths are in units of h,
// the median symbol height of the best reading, or FALLBACK_HEIGHT CSS px
// without one.
export const EDIT_GESTURES = Object.freeze({
  /** h without a reading, in CSS px on screen. */
  FALLBACK_HEIGHT: 40,
  scratch: Object.freeze({
    /** Reversals along the dominant axis (the longer side of the box). */
    REVERSALS: 3,
    /** Only runs longer than this, in h, count. */
    MIN_RUN: 0.15,
    /** The path is at least this many times the dominant side. */
    PATH_RATIO: 2.5,
    /** A symbol whose ink box is at least this much covered by the gesture's box is deleted… */
    COVER: 0.5,
    /** …or one whose ink the gesture's path crosses at least this many times. */
    CROSSINGS: 2,
  }),
  /** Most segment pairs tested for crossings in one gesture, so a long scribble stays cheap. */
  BUDGET: 4_000_000,
});

/** The bounding box of `points`, or null when there are none. */
export function box(points) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { x, y } of points) {
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  return left <= right ? { left, top, right, bottom } : null;
}

// The points of one ink range, clamped to its stroke.
function slice(strokes, { stroke, start, end }) {
  const points = strokes[stroke]?.points ?? [];
  return points.slice(Math.max(0, start), Math.min(points.length, end));
}

/** The ink box of a symbol: the box of all its ranges' points. */
export function symbolBox(symbol, strokes) {
  return box(symbol.ink.flatMap(range => slice(strokes, range)));
}

/**
 * h: the median ink-box height of the symbols, or null when there is none
 * or the median is 0 (only bars and dots).
 */
export function medianHeight(symbols, strokes) {
  const heights = (symbols ?? []).map(symbol => symbolBox(symbol, strokes))
    .filter(Boolean).map(b => b.bottom - b.top).sort((a, b) => a - b);
  if (!heights.length) return null;
  const middle = heights.length >> 1;
  const h = heights.length % 2 ? heights[middle] : (heights[middle - 1] + heights[middle]) / 2;
  return h > 0 ? h : null;
}

/**
 * The runs of `values` (positions along one axis): alternating monotone
 * runs, each longer than `minRun`. Movement back by `minRun` or less is
 * jitter and does not end a run.
 */
export function runs(values, minRun) {
  const lengths = [];
  let direction = 0, low = values[0], high = values[0], anchor = 0, extreme = 0;
  for (const u of values) {
    if (!direction) {
      low = Math.min(low, u);
      high = Math.max(high, u);
      if (u - low > minRun) [direction, anchor, extreme] = [1, low, u];
      else if (high - u > minRun) [direction, anchor, extreme] = [-1, high, u];
    } else if ((u - extreme) * direction > 0) extreme = u;
    else if ((extreme - u) * direction > minRun) {
      lengths.push(Math.abs(extreme - anchor));
      [direction, anchor, extreme] = [-direction, extreme, u];
    }
  }
  if (direction) lengths.push(Math.abs(extreme - anchor));
  return lengths;
}

function pathLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return length;
}

/**
 * Is this stroke a scratch-out, with lengths in units of `h`? Along its
 * dominant axis it reverses at least REVERSALS times between runs longer
 * than MIN_RUN · h, and its path is at least PATH_RATIO times that side.
 */
export function isScratchOut(points, h) {
  const { REVERSALS, MIN_RUN, PATH_RATIO } = EDIT_GESTURES.scratch;
  const b = points.length >= REVERSALS + 1 && h > 0 ? box(points) : null;
  if (!b) return false;
  const horizontal = b.right - b.left >= b.bottom - b.top;
  const side = horizontal ? b.right - b.left : b.bottom - b.top;
  if (!(side > 0)) return false;
  const along = points.map(p => (horizontal ? p.x : p.y));
  return runs(along, MIN_RUN * h).length - 1 >= REVERSALS && pathLength(points) >= PATH_RATIO * side;
}

/**
 * How much of box `b` box `g` covers, from 0 to 1. A side of zero length
 * (a bar, a dot) counts as covered when it lies within the other box.
 */
export function coverage(b, g) {
  const along = (lo, hi, glo, ghi) => hi > lo
    ? Math.max(0, Math.min(hi, ghi) - Math.max(lo, glo)) / (hi - lo)
    : lo >= glo && lo <= ghi ? 1 : 0;
  return along(b.left, b.right, g.left, g.right) * along(b.top, b.bottom, g.top, g.bottom);
}

// Do segments ab and cd cross? Sides are half-open (a point on the line
// counts as one side), so a path through a sample point crosses once, not
// zero or two times.
function cross(a, b, c, d) {
  const above = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) > 0;
  return above(a, b, c) !== above(a, b, d) && above(c, d, a) !== above(c, d, b);
}

/**
 * The indices of the symbols a scratch-out deletes: each symbol whose ink
 * box is at least COVER covered by the gesture's box, or whose ink the
 * gesture's path crosses at least CROSSINGS times. Null when the work
 * would exceed BUDGET.
 */
export function scratchTargets(points, symbols, strokes) {
  const { COVER, CROSSINGS } = EDIT_GESTURES.scratch;
  const g = box(points);
  if (!g) return [];
  let budget = EDIT_GESTURES.BUDGET;
  const deleted = [];
  for (const [index, symbol] of symbols.entries()) {
    const b = symbolBox(symbol, strokes);
    if (!b || b.left > g.right || b.right < g.left || b.top > g.bottom || b.bottom < g.top) continue;
    if (coverage(b, g) >= COVER) {
      deleted.push(index);
      continue;
    }
    let crossings = 0;
    for (const range of symbol.ink) {
      const ink = slice(strokes, range);
      budget -= ink.length * points.length;
      if (budget < 0) return null;
      for (let i = 1; i < ink.length && crossings < CROSSINGS; i++) {
        for (let j = 1; j < points.length; j++) {
          if (cross(ink[i - 1], ink[i], points[j - 1], points[j]) && ++crossings >= CROSSINGS) break;
        }
      }
    }
    if (crossings >= CROSSINGS) deleted.push(index);
  }
  return deleted;
}

/**
 * The pad's strokes without the ink of the `deleted` symbols. A stroke no
 * deleted symbol touches is kept as is, the same object. A stroke shared
 * with a kept symbol (cursive joined ink) is cut: each remaining piece that
 * holds a kept symbol's point stays, as a new stroke with the same fields.
 * Pieces of ink no kept symbol explains (a joining tail) go with it.
 */
export function withoutSymbols(strokes, symbols, deleted) {
  const gone = new Set(deleted);
  const marks = new Map();
  const mark = (stroke, start, end, value) => {
    const points = strokes[stroke]?.points;
    if (!points) return;
    if (!marks.has(stroke)) marks.set(stroke, new Array(points.length).fill(0));
    const row = marks.get(stroke);
    for (let i = Math.max(0, start); i < Math.min(points.length, end); i++) row[i] = value;
  };
  // 1: a deleted symbol's point, 2: a kept symbol's, 0: no symbol's. A
  // valid result never assigns a point twice.
  for (const [index, symbol] of symbols.entries()) {
    for (const r of symbol.ink) mark(r.stroke, r.start, r.end, gone.has(index) ? 1 : 2);
  }
  return strokes.flatMap((stroke, s) => {
    const row = marks.get(s);
    if (!row || !row.includes(1)) return [stroke];
    const pieces = [];
    let piece = null;
    row.forEach((value, i) => {
      if (value === 1) piece = null;
      else {
        if (!piece) pieces.push(piece = { points: [], kept: false });
        piece.points.push(stroke.points[i]);
        piece.kept ||= value === 2;
      }
    });
    return pieces.filter(p => p.kept).map(p => ({ ...stroke, points: p.points }));
  });
}

/**
 * Resolve one finished stroke written in Edit mode. `ink` holds the pad's
 * strokes before it; `symbols` the best reading's symbols, whose ranges
 * index `ink`, or null when there is no reading of exactly that ink;
 * `scale` the pad's CSS px per ink unit. Returns null when the stroke is
 * no gesture (it stays ink), otherwise the scratch-out with the symbols it
 * deletes and the strokes that remain (an empty `deleted` deletes nothing).
 */
export function resolveEdit(points, { ink, symbols, scale = 1 }) {
  const h = medianHeight(symbols, ink) ?? EDIT_GESTURES.FALLBACK_HEIGHT / (scale > 0 ? scale : 1);
  if (!isScratchOut(points, h)) return null;
  const deleted = symbols?.length ? scratchTargets(points, symbols, ink) ?? [] : [];
  return { gesture: "scratch", h, deleted, strokes: deleted.length ? withoutSymbols(ink, symbols, deleted) : ink };
}
