// Formula editing gestures in the demo's Edit mode (ADR 0036 of InkCommons
// Recognition): a scratch-out deletes symbols, a caret or a vertical bar
// opens an insertion point, writing over a symbol replaces it. A gesture
// resolves against the best reading's `symbols[].ink` (maths result v1):
// ink ranges `{ stroke, start, end }`, half-open, into the strokes that
// were read.
// Nothing here calls the recogniser. Pure functions, in the pad's ink
// coordinates (CSS px when the first stroke began), so Node checks them
// (recognition/build/formula-gestures.test.cjs).

// Every threshold of the editing gestures, in one place. They are guesses
// to tune on real use (ADR 0036, Consequences). Lengths are in units of h,
// the median symbol height of the best reading, or FALLBACK_HEIGHT CSS px
// without one. The ADR gives every number except ARM_STRAIGHTNESS, BAND and
// SETTLE.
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
  insert: Object.freeze({
    /** Caret: its apex turns by more than this, in degrees (180° less the angle between the arms). */
    APEX_TURN: 100,
    /** Caret: each arm, from the apex to an end, is longer than this, in h. */
    MIN_ARM: 0.25,
    /**
     * Caret: each arm is straight, its chord over its path above this, so the
     * apex is the stroke's one sharp turn. Not in the ADR: the bar's number.
     */
    ARM_STRAIGHTNESS: 0.9,
    /** Bar: its chord over its path is above this. */
    STRAIGHTNESS: 0.9,
    /** Bar: its chord is at most this many degrees from vertical. */
    MAX_TILT: 20,
    /** Bar: its box is taller than this, in h. */
    MIN_HEIGHT: 0.6,
    /** The insertion ends after the pen stays up this long, in ms. */
    PAUSE: 1500,
    /**
     * The baseline band: the height of the insertion point's neighbours,
     * widened by this, in h, above and below. A symbol to the right moves
     * when its box's middle is in the band. Not in the ADR.
     */
    BAND: 0.25,
  }),
  replace: Object.freeze({
    /** A stroke replaces a symbol when their boxes overlap by at least this share of the smaller box. */
    OVERLAP: 0.6,
    /**
     * The strokes that follow within this many ms (pen up to pen down) over
     * the same box join the replacement, as one Undo step (a two-stroke + or x).
     */
    FOLLOW: 1500,
    /**
     * A stroke begun less than this many ms after the ink of the symbol under
     * it ended continues that symbol (the second stroke of a new x): it is
     * ink. Not in the ADR: FOLLOW's number.
     */
    SETTLE: 1500,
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

const area = b => (b.right - b.left) * (b.bottom - b.top);

/**
 * How much boxes `a` and `b` overlap, as a share of the smaller one (by
 * area), from 0 to 1. With equal areas (two bars, say), the larger share.
 */
export function overlap(a, b) {
  const sa = area(a), sb = area(b);
  return sa < sb ? coverage(a, b) : sb < sa ? coverage(b, a) : Math.max(coverage(a, b), coverage(b, a));
}

/** The box around boxes `a` and `b`. */
export function union(a, b) {
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}

// The latest time stamp of a symbol's ink, or -Infinity without one.
function inkEnd(symbol, strokes) {
  let end = -Infinity;
  for (const range of symbol.ink) for (const { t } of slice(strokes, range)) if (t > end) end = t;
  return end;
}

/**
 * The symbol a stroke written over the reading replaces, by index, or null.
 * A symbol qualifies when its ink box and the stroke's box overlap by at
 * least OVERLAP of the smaller box. Of several, the stroke replaces the one
 * it overlaps most, then the one nearest its own size (the sum of the
 * differences in width and height): the x under a radical, not the radical.
 * Null, so the stroke is ink, when that symbol's ink ended less than SETTLE
 * ms before the stroke began (both timed on the same clock): the stroke
 * continues the symbol, as the second stroke of an x does.
 */
export function replaceTarget(points, symbols, strokes) {
  const { OVERLAP, SETTLE } = EDIT_GESTURES.replace;
  const g = box(points);
  if (!g) return null;
  let best = null;
  for (const [index, symbol] of symbols.entries()) {
    const b = symbolBox(symbol, strokes);
    const share = b ? overlap(b, g) : 0;
    if (share < OVERLAP) continue;
    const size = Math.abs(b.right - b.left - (g.right - g.left)) + Math.abs(b.bottom - b.top - (g.bottom - g.top));
    if (!best || share > best.share || (share === best.share && size < best.size)) best = { index, share, size };
  }
  if (!best) return null;
  const since = points[0].t - inkEnd(symbols[best.index], strokes);
  return since >= 0 && since < SETTLE ? null : best.index;
}

/**
 * Is this stroke over the box of an open replacement (the replaced symbol's
 * box with the strokes written over it so far), by OVERLAP of the smaller box?
 */
export function overReplaced(points, replaced) {
  const g = box(points);
  return !!g && overlap(g, replaced) >= EDIT_GESTURES.replace.OVERLAP;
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
 * Who owns each point, by stroke index, for the strokes some symbol touches:
 * 1 for a point of one of the `chosen` symbols, 2 for another symbol's, 0
 * for no symbol's. A valid result never assigns a point twice.
 */
function owners(strokes, symbols, chosen) {
  const picked = new Set(chosen);
  const marks = new Map();
  for (const [index, symbol] of symbols.entries()) {
    for (const { stroke, start, end } of symbol.ink) {
      const points = strokes[stroke]?.points;
      if (!points) continue;
      if (!marks.has(stroke)) marks.set(stroke, new Array(points.length).fill(0));
      const row = marks.get(stroke);
      for (let i = Math.max(0, start); i < Math.min(points.length, end); i++) row[i] = picked.has(index) ? 1 : 2;
    }
  }
  return marks;
}

/**
 * The pad's strokes without the ink of the `deleted` symbols. A stroke no
 * deleted symbol touches is kept as is, the same object. A stroke shared
 * with a kept symbol (cursive joined ink) is cut: each remaining piece that
 * holds a kept symbol's point stays, as a new stroke with the same fields.
 * Pieces of ink no kept symbol explains (a joining tail) go with it.
 */
export function withoutSymbols(strokes, symbols, deleted) {
  const marks = owners(strokes, symbols, deleted);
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

/** A path's straightness: its chord over its length, 0 for a dot. */
export function straightness(points) {
  const length = pathLength(points);
  return length > 0 ? Math.hypot(points.at(-1).x - points[0].x, points.at(-1).y - points[0].y) / length : 0;
}

/**
 * Is this stroke a caret, with lengths in units of `h`? Its apex (the
 * topmost point) lies above both ends and turns by more than APEX_TURN; the
 * two arms, apex to each end, are longer than MIN_ARM · h and straight
 * (ARM_STRAIGHTNESS). Returns the apex, or null.
 */
export function caretApex(points, h) {
  const { APEX_TURN, MIN_ARM, ARM_STRAIGHTNESS } = EDIT_GESTURES.insert;
  if (points.length < 3 || !(h > 0)) return null;
  let k = 0;
  for (let i = 1; i < points.length; i++) if (points[i].y < points[k].y) k = i;
  const apex = points[k], start = points[0], end = points.at(-1);
  if (!(apex.y < start.y && apex.y < end.y)) return null;
  const a = { x: start.x - apex.x, y: start.y - apex.y }, b = { x: end.x - apex.x, y: end.y - apex.y };
  const la = Math.hypot(a.x, a.y), lb = Math.hypot(b.x, b.y);
  if (!(la > MIN_ARM * h && lb > MIN_ARM * h)) return null;
  const between = Math.acos(Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y) / (la * lb)))) * 180 / Math.PI;
  if (!(180 - between > APEX_TURN)) return null;
  const straight = arm => straightness(arm) > ARM_STRAIGHTNESS;
  return straight(points.slice(0, k + 1)) && straight(points.slice(k)) ? apex : null;
}

/**
 * Is this stroke a vertical bar, with lengths in units of `h`? It is
 * straight (STRAIGHTNESS), its chord within MAX_TILT of vertical, its box
 * taller than MIN_HEIGHT · h. Returns the middle x of its box, or null.
 */
export function barX(points, h) {
  const { STRAIGHTNESS, MAX_TILT, MIN_HEIGHT } = EDIT_GESTURES.insert;
  const b = points.length >= 2 && h > 0 ? box(points) : null;
  if (!b || !(b.bottom - b.top > MIN_HEIGHT * h) || !(straightness(points) > STRAIGHTNESS)) return null;
  const dx = points.at(-1).x - points[0].x, dy = points.at(-1).y - points[0].y;
  return Math.atan2(Math.abs(dx), Math.abs(dy)) * 180 / Math.PI <= MAX_TILT ? (b.left + b.right) / 2 : null;
}

/**
 * The gesture this stroke's shape makes, tested in the ADR's order:
 * `{ gesture: "scratch" }`, `{ gesture: "caret", x }` (x of the apex),
 * `{ gesture: "bar", x }` (x of its middle), or null.
 */
export function gestureShape(points, h) {
  if (isScratchOut(points, h)) return { gesture: "scratch" };
  const apex = caretApex(points, h);
  if (apex) return { gesture: "caret", x: apex.x };
  const x = barX(points, h);
  return x === null ? null : { gesture: "bar", x };
}

/**
 * Where x falls between the symbols: `{ before, after }`, the indices of
 * the symbols on either side (null at an end), or null when x is in no gap.
 * A gap lies between the right edge of one symbol and the left edge of the
 * next in reading order (the order of `symbols`), or before or after every
 * symbol.
 */
export function insertionGap(x, symbols, strokes) {
  const boxes = symbols.map(symbol => symbolBox(symbol, strokes));
  const order = boxes.flatMap((b, i) => (b ? [i] : []));
  if (!order.length) return null;
  const first = order.reduce((m, i) => (boxes[i].left < boxes[m].left ? i : m));
  const last = order.reduce((m, i) => (boxes[i].right > boxes[m].right ? i : m));
  if (x < boxes[first].left) return { before: null, after: first };
  if (x > boxes[last].right) return { before: last, after: null };
  for (let k = 1; k < order.length; k++) {
    const i = order[k - 1], j = order[k];
    if (boxes[i].right < x && x < boxes[j].left) return { before: i, after: j };
  }
  return null;
}

/**
 * Open an insertion point at x in the reading (`symbols`, `relations`,
 * whose ranges index `strokes`), or null when x is in no gap. The band is
 * the vertical extent of the two neighbours, widened by BAND · h. The
 * symbols that make room are those right of x whose box's middle is in the
 * band, with every symbol hanging from them in the layout tree (scripts,
 * limits) that is also right of x. `zone` spans the two neighbours and the
 * gap: a caret or a bar written there during the insertion is ink.
 */
export function openInsertion(x, { symbols, relations = [], strokes, h }) {
  const gap = insertionGap(x, symbols, strokes);
  if (!gap) return null;
  const boxes = symbols.map(symbol => symbolBox(symbol, strokes));
  const near = [gap.before, gap.after].filter(i => i !== null).map(i => boxes[i]);
  const margin = EDIT_GESTURES.insert.BAND * h;
  const band = { top: Math.min(...near.map(b => b.top)) - margin, bottom: Math.max(...near.map(b => b.bottom)) + margin };
  const right = i => boxes[i] && boxes[i].left > x;
  const moved = new Set(boxes.flatMap((b, i) => {
    const middle = b && (b.top + b.bottom) / 2;
    return right(i) && middle >= band.top && middle <= band.bottom ? [i] : [];
  }));
  for (let grew = true; grew;) {
    grew = false;
    for (const { parent, child } of relations) {
      if (moved.has(parent) && !moved.has(child) && right(child)) {
        moved.add(child);
        grew = true;
      }
    }
  }
  return {
    x, h, band, ...gap, moved: [...moved].sort((a, b) => a - b), strokes, symbols,
    zone: { left: gap.before === null ? -Infinity : boxes[gap.before].left, right: gap.after === null ? Infinity : boxes[gap.after].right },
  };
}

/**
 * `strokes` with the ink of the `moved` symbols moved right by dx. A stroke
 * only moved symbols (and no symbol) own moves whole, as a copy; one shared
 * with a symbol that stays (joined ink) is cut where its owner changes, and
 * ink no symbol explains goes with the ink before it. Others are kept as
 * they are, the same objects.
 */
export function moveSymbols(strokes, symbols, moved, dx) {
  if (!dx || !moved.length) return strokes.slice();
  const marks = owners(strokes, symbols, moved);
  const move = p => ({ ...p, x: p.x + dx });
  return strokes.flatMap((stroke, s) => {
    const row = marks.get(s);
    if (!row || !row.includes(1)) return [stroke];
    if (!row.includes(2)) return [{ ...stroke, points: stroke.points.map(move) }];
    const pieces = [];
    let piece = null;
    row.forEach((value, i) => {
      const owner = value || piece?.owner || row.find(v => v);
      if (piece?.owner !== owner) pieces.push(piece = { owner, points: [] });
      piece.points.push(owner === 1 ? move(stroke.points[i]) : stroke.points[i]);
    });
    return pieces.map(p => ({ ...stroke, points: p.points }));
  });
}

/**
 * The pad's strokes while `inserted` (the strokes written since the
 * insertion opened) go in: the reading's strokes with the symbols that make
 * room moved right by `shift`, the width of the new ink from the insertion
 * point to its right edge, then the new strokes. The neighbour on the right
 * keeps its distance from the new ink, so the inserted symbols never
 * overlap it.
 */
export function insertionStrokes(insertion, inserted) {
  let right = -Infinity;
  for (const { points } of inserted) for (const { x } of points) if (x > right) right = x;
  const shift = Math.max(0, right - insertion.x);
  return { shift, strokes: [...moveSymbols(insertion.strokes, insertion.symbols, insertion.moved, shift), ...inserted] };
}

/** Is x in the insertion's zone, its right neighbour moved by `shift`? */
export function inZone(insertion, x, shift = 0) {
  return x >= insertion.zone.left && x <= insertion.zone.right + shift;
}

/**
 * Resolve one finished stroke written in Edit mode, in the ADR's order: a
 * scratch-out, a caret or a bar in a gap, then writing over a symbol.
 * `ink` holds the pad's strokes before it; `symbols` and `relations` the best reading's, whose
 * ranges index `ink`, or null when there is no reading of exactly that ink;
 * `scale` the pad's CSS px per ink unit; `fallback` h without a reading
 * (by default FALLBACK_HEIGHT CSS px). Returns null when the stroke is no
 * gesture (it stays ink). Otherwise the scratch-out with the symbols it
 * deletes and the strokes that remain (an empty `deleted` deletes nothing),
 * or the caret or bar with the insertion it opens (`insertion`, null while
 * the reading of the ink is not there). A caret or a bar on an empty pad
 * is ink. Any other stroke, or a caret or a bar in no gap, whose box
 * overlaps a symbol's (replaceTarget) replaces it: `target` is its index,
 * `box` its ink box and `strokes` the ink without it, to which the
 * stroke is added. Otherwise it is ink, also before the reading arrives.
 */
export function resolveEdit(points, { ink, symbols, relations = [], scale = 1, fallback = null }) {
  const h = medianHeight(symbols, ink) ?? fallback ?? EDIT_GESTURES.FALLBACK_HEIGHT / (scale > 0 ? scale : 1);
  const shape = gestureShape(points, h);
  if (shape?.gesture === "scratch") {
    const deleted = symbols?.length ? scratchTargets(points, symbols, ink) ?? [] : [];
    return { gesture: "scratch", h, deleted, strokes: deleted.length ? withoutSymbols(ink, symbols, deleted) : ink };
  }
  if (!ink.length) return null;
  if (shape) {
    if (!symbols) return { ...shape, h, insertion: null };
    const insertion = openInsertion(shape.x, { symbols, relations: relations ?? [], strokes: ink, h });
    if (insertion) return { ...shape, h, insertion };
  }
  const target = symbols?.length ? replaceTarget(points, symbols, ink) : null;
  if (target === null) return null;
  return { gesture: "replace", h, target, box: symbolBox(symbols[target], ink), strokes: withoutSymbols(ink, symbols, [target]) };
}
