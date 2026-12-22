// Adapted from Inputs' macOS InkEditingGestures. Thresholds are in CSS
// pixels, including after a guide change or a rotation. Limit work on imports.
import { touches } from "./ink-tools.js?v=gestures2";

export function bounds(strokes) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { points } of strokes) for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

// A short scratch must be narrow. Wider scribbles need more reversals.
// Ignore jitter smaller than a quarter of the span and try four axes.
function zigzag(points, scale) {
  function sweep(c, s) {
    let low = Infinity, high = -Infinity, top = Infinity, bottom = -Infinity;
    for (const {x, y} of points) {
      const along = c * x + s * y, across = c * y - s * x;
      low = Math.min(low, along);
      high = Math.max(high, along);
      top = Math.min(top, across);
      bottom = Math.max(bottom, across);
    }
    const span = high - low, breadth = bottom - top;
    if (span * scale < 16 || span * scale > 600 || breadth > 1.35 * span) return false;
    const threshold = Math.max(5 / scale, span * .23);
    let extreme = c * points[0].x + s * points[0].y;
    let start = extreme, direction = 0, turns = 0, distance = 0;
    for (const {x, y} of points) {
      const u = c * x + s * y;
      if ((u - extreme) * direction > 0) extreme = u;
      else if (Math.abs(u - extreme) >= threshold) {
        if (direction) {
          turns++;
          distance += Math.abs(extreme - start);
          start = extreme;
        }
        direction = Math.sign(u - extreme);
        extreme = u;
      }
    }
    distance += Math.abs(extreme - start);
    return (turns >= 2 && distance >= span * 2.4 && breadth <= span * .45) ||
      (turns >= 4 && distance >= span * 3.35);
  }
  const d = Math.SQRT1_2;
  return sweep(1, 0) || sweep(0, 1) || sweep(d, d) || sweep(d, -d);
}

function inside({x, y}, polygon) {
  let enclosed = false;
  let a = polygon.at(-1);
  for (const b of polygon) {
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) enclosed = !enclosed;
    a = b;
  }
  return enclosed;
}

// One line only. A clear vertical cut must leave intact strokes on both
// sides. A narrow caret opens room, a broad bridge closes a gap.
function spacingEdit(ink, p, scale, width, box) {
  const x = (box.left + box.right) / 2;
  const w = (box.right - box.left) * scale, h = (box.bottom - box.top) * scale;
  if (h < 9 || h > 180 || w > 180) return null;
  const first = p[0], last = p.at(-1);
  const length = p.reduce((n, q, i) => i ? n + Math.hypot(q.x - p[i-1].x, q.y - p[i-1].y) * scale : n, 0);
  let kind;
  if (h >= 16 && w <= h * .22 && (last.y - first.y) * scale >= h * .9 && length <= h * 1.3) {
    kind = "space";
  } else {
    if (w < 9 || Math.abs(last.x - first.x) * scale < w * .78 ||
        (box.bottom - Math.min(first.y, last.y)) * scale > h * .45 || length > (w + 2*h) * 1.2) return null;
    const crown = p.filter(q => (q.y - box.top) * scale <= .25 * h);
    const span = Math.abs(crown.at(-1).x - crown[0].x) * scale;
    const apex = (crown.at(-1).x + crown[0].x) / 2;
    if (h >= 16 && span >= .45*w && w >= 1.5*h) kind = "bridge";
    else if (span <= .44*w && Math.abs(apex - x) * scale <= .28*w && w <= 2.6*h) kind = "insert";
    else return null;
  }
  const items = new Set();
  let left = -Infinity, right = Infinity, edge = -Infinity;
  for (const stroke of ink) {
    const b = bounds([stroke]);
    if (b.bottom < box.top - Math.max(24, h) / scale || b.top > box.bottom + Math.max(24, h) / scale) return null;
    if (b.right <= x - 3 / scale) left = Math.max(left, b.right);
    else if (b.left >= x + 3 / scale) {
      items.add(stroke);
      right = Math.min(right, b.left);
      edge = Math.max(edge, b.right);
    } else return null;
  }
  const gap = (right - left) * scale;
  // The cut itself must be clear. Let the two feet overhang a little.
  const tolerance = kind === "insert" ? Math.min(12, .3*w) / scale : 0;
  if (gap > 200 || box.left < left - tolerance || box.right > right + tolerance) return null;
  const amount = kind === "bridge" ? 8 - gap : kind === "insert" ? Math.max(40, w) : 24;
  if (Math.abs(amount) < 6 || (kind === "bridge" && w < .5 * gap) || edge * scale + amount > width - 2) return null;
  return { shift: { items, dx: amount / scale, kind } };
}

// The last stroke is tentative. A gesture that touches nothing stays ink.
export function classify(strokes, scale, gestures, width = Infinity) {
  const { scratch, lasso, insert, bridge, space } = gestures;
  const spacing = insert || bridge || space;
  if (strokes.length < 2 || strokes.length > 513 || !(scratch || lasso || spacing)) return null;
  const last = strokes.at(-1), p = last.points;
  if (p.length < 2 || p.length > 4096) return null;
  const ink = strokes.slice(0, -1);
  if (ink.reduce((n, s) => n + s.points.length, 0) > 20000) return null;
  const {left, top, right, bottom} = bounds([last]);
  const w = (right - left) * scale, h = (bottom - top) * scale;
  if (!Number.isFinite(w + h)) return null;
  if (spacing) {
    const edit = spacingEdit(ink, p, scale, width, {left, top, right, bottom});
    if (edit && gestures[edit.shift.kind]) return edit;
  }
  if (p.length < 4) return null;
  if (scratch && zigzag(p, scale)) {
    const radius = 6 / scale;
    // Do not let a long erasure trigger an unbounded pairwise scan.
    let budget = 3000000;
    const kept = [];
    for (const stroke of ink) {
      const box = bounds([stroke]);
      if (box.left > right + radius || box.right < left - radius ||
          box.top > bottom + radius || box.bottom < top - radius) {
        kept.push(stroke);
        continue;
      }
      let hit = false;
      for (let i = 1; i < p.length; i++) {
        budget -= stroke.points.length;
        if (budget < 0) return null;
        if (touches(stroke.points, p[i - 1], p[i], radius)) { hit = true; break; }
      }
      if (!hit) kept.push(stroke);
    }
    return kept.length === ink.length ? null : { kept };
  }
  if (!lasso || p.length < 12 || w < 40 || h < 26 || w > 1000 || h > 1000 || w > h * 8 || h > w * 8) return null;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) * scale;
  if (distance(p[0], p.at(-1)) > Math.max(10, Math.hypot(w, h) * .12)) return null;
  const length = p.reduce((n, point, i) => i ? n + distance(p[i - 1], point) : n, 0);
  if (length < 1.4 * (w + h) || length > 5 * (w + h)) return null;
  const polygon = p.length <= 128 ? p : Array.from({length: 128}, (_, i) => p[Math.floor(i * (p.length - 1) / 127)]);
  const selected = ink.filter(s => s.points.length && s.points.every(point =>
    point.x > left && point.x < right && point.y > top && point.y < bottom && inside(point, polygon)));
  return selected.length ? { selected } : null;
}
