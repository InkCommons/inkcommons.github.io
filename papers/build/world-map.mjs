// Writes papers/world.svg, the hand-drawn world map behind the atlas's region
// dots, from Natural Earth's 1:110m land polygons (public domain).
//
//   node papers/build/world-map.mjs [ne_110m_land.geojson]
//   just world-map
//
// Without an argument it downloads the file at the pinned Natural Earth
// commit; either way it checks the SHA-256 first. Two runs write the same
// bytes: every random choice comes from a seeded generator.
//
// The coasts are drawn as a pen would draw them, as filled outlines rather
// than constant-width lines. Each coast is split into strokes of a few
// centimetres that overlap a little where one ends and the next begins;
// islands are not closed exactly. Along a stroke the pressure rises at the
// start, fades before the lift, varies slowly, and weighs more in the bends,
// where a hand slows down. The pressure stays in the range of the cursive
// font generator's "Light" pressure model (0.43–0.70, cursive/fonts/fonts.js),
// and the width is proportional to it. Land gets a light hatching, clipped to
// a coarser outline so it stops short of the coast as hand hatching does.
//
// The projection is papers/map.mjs, shared with the dots.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HEIGHT, WIDTH, project } from "../map.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "../world.svg");

export const SOURCE = {
  name: "Natural Earth 1:110m Physical Vectors, Land (ne_110m_land)",
  version: "5.1.2",
  commit: "f1890d9f152c896d250a77557a5751a93d494776",
  path: "geojson/ne_110m_land.geojson",
  sha256: "9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9",
  licence: "Public domain (Natural Earth terms of use)",
};
const URL_ = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${SOURCE.commit}/${SOURCE.path}`;

// The pen: width in SVG units at mid pressure, and the "Light" pressure model.
const PEN = { width: 1.5, pressure: [0.43, 0.70] };
const SEED = 20261219;

// ——— Small helpers ———

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(SEED);
const between = (a, b) => a + (b - a) * random();
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Douglas–Peucker on an open polyline. */
function simplify(points, tolerance) {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a], [bx, by] = points[b];
    const len = Math.hypot(bx - ax, by - ay) || 1e-9;
    let worst = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - points[i][1]) - (ax - points[i][0]) * (by - ay)) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tolerance) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

/** Douglas–Peucker on a closed ring (no repeated last point): split at the point farthest from the first. */
function simplifyRing(points, tolerance) {
  let far = 0;
  points.forEach((p, i) => { if (dist(p, points[0]) > dist(points[far], points[0])) far = i; });
  if (far === 0) return points.slice(0, 1);
  return [...simplify(points.slice(0, far + 1), tolerance).slice(0, -1), ...simplify([...points.slice(far), points[0]], tolerance).slice(0, -1)];
}

/** One round of Chaikin corner cutting on an open polyline (ends kept). */
function chaikin(points) {
  const out = [points[0]];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
  }
  out.push(points.at(-1));
  return out;
}

/** Points every `step` units along a polyline, with their arc length. */
function resample(points, step) {
  const out = [[...points[0], 0]];
  let s = 0, carry = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const len = dist(a, b);
    let t = step - carry;
    while (t < len) {
      out.push([a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len, s + t]);
      t += step;
    }
    carry = len - (t - step);
    s += len;
  }
  if (dist(out.at(-1), points.at(-1)) > step * 0.3) out.push([...points.at(-1), s]);
  return out;
}

// ——— The pen ———

/** A stroke along `points` as a filled outline with simulated pressure. */
function inkStroke(points) {
  const line = resample(chaikin(points), 3);
  const n = line.length;
  if (n < 2) return null;
  const length = line.at(-1)[2];
  // Slow variation of the hand: two sines with random wavelengths and phases.
  const waves = [0, 1].map(() => ({ k: (2 * Math.PI) / between(35, 110), phase: between(0, 2 * Math.PI), amp: between(0.12, 0.22) }));
  const wobble = { k: (2 * Math.PI) / between(25, 60), phase: between(0, 2 * Math.PI), amp: between(0.15, 0.4) };
  const attack = Math.min(between(3, 6), length * 0.3), lift = Math.min(between(8, 16), length * 0.45);
  const heavy = between(0.9, 1.1);
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const prev = line[Math.max(0, i - 2)], next = line[Math.min(n - 1, i + 2)];
    let tx = next[0] - prev[0], ty = next[1] - prev[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    // Bend over a few points: a hand slows down in the bends and the ink pools.
    const a = line[Math.max(0, i - 3)], b = line[i], c = line[Math.min(n - 1, i + 3)];
    const turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])));
    const s = line[i][2];
    let p = 0.5 + waves.reduce((sum, w) => sum + w.amp * Math.sin(w.k * s + w.phase), 0) + 0.45 * clamp(turn / 0.9, 0, 1);
    p = PEN.pressure[0] + (PEN.pressure[1] - PEN.pressure[0]) * clamp(p * heavy, 0, 1);
    // Pressure builds at the start and fades before the lift.
    const taper = (0.35 + 0.65 * smoothstep(s / attack)) * (0.18 + 0.82 * smoothstep((length - s) / lift));
    const half = (PEN.width * (p / 0.565) * taper) / 2;
    const off = wobble.amp * Math.sin(wobble.k * s + wobble.phase);
    const cx = b[0] - ty * off, cy = b[1] + tx * off;
    left.push([cx - ty * half, cy + tx * half]);
    right.push([cx + ty * half, cy - tx * half]);
  }
  const outline = [...simplify(left, 0.22), ...simplify(right.reverse(), 0.22)];
  return outline.length >= 4 ? outline : null;
}

// ——— Geography ———

/** Rings of the land polygons in map units, without Antarctica. */
function rings(geojson) {
  const out = [];
  for (const feature of geojson.features) {
    const g = feature.geometry;
    for (const polygon of g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]) {
      for (const ring of polygon) {
        if (Math.max(...ring.map(p => p[1])) < -60) continue;
        out.push(ring.map(([lon, lat]) => ({ lon, lat, xy: project(lon, lat) })));
      }
    }
  }
  return out;
}

/** Coast pieces of a ring: drop edges along the 180th meridian, where Natural Earth cuts the land in two. */
function coasts(ring) {
  const onCut = (a, b) => Math.abs(a.lon) > 179.99 && Math.abs(b.lon) > 179.99;
  const n = ring.length - 1; // GeoJSON rings repeat their first point.
  const cut = [];
  for (let i = 0; i < n; i++) if (onCut(ring[i], ring[i + 1])) cut.push(i);
  if (!cut.length) return { closed: true, points: ring.slice(0, n).map(p => p.xy) };
  // Start right after a cut edge and walk round, splitting at each cut.
  const pieces = [];
  let current = [];
  for (let k = 1; k <= n; k++) {
    const i = (cut[0] + k) % n;
    current.push(ring[i].xy);
    if (onCut(ring[i], ring[(i + 1) % (n + 1)] ?? ring[0])) { if (current.length > 1) pieces.push(current); current = []; }
  }
  if (current.length > 1) pieces.push(current);
  return { closed: false, pieces };
}

const fmt = v => {
  const r = Math.round(v * 10) / 10;
  return (Object.is(r, -0) ? 0 : r).toString().replace(/^(-?)0\./, "$1.");
};
/** A compact path of closed polygons with relative moves. */
function pathOf(polygons) {
  let d = "", x = 0, y = 0;
  for (const poly of polygons) {
    const q = poly.map(([px, py]) => [Math.round(px * 10) / 10, Math.round(py * 10) / 10]);
    d += `m${fmt(q[0][0] - x)} ${fmt(q[0][1] - y)}`;
    [x, y] = q[0];
    let run = "";
    for (const [px, py] of q.slice(1)) {
      const dx = fmt(px - x), dy = fmt(py - y);
      if (dx === "0" && dy === "0") continue;
      run += `${run && !dx.startsWith("-") ? " " : ""}${dx}${dy.startsWith("-") ? "" : " "}${dy}`;
      [x, y] = [px, py];
    }
    d += `l${run}z`;
    // After z the current point returns to the start of the subpath.
    [x, y] = q[0];
  }
  return d;
}

/** Split an open line into strokes of a few centimetres that overlap slightly. */
function strokesAlong(points) {
  const out = [];
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + dist(points[i - 1], points[i]));
  const total = lengths.at(-1);
  let from = 0;
  while (from < total - 1) {
    const to = Math.min(total, from + between(70, 170));
    const piece = sub(points, lengths, from, total - to < 25 ? total : to);
    if (piece.length > 1) out.push(piece);
    if (total - to < 25) break;
    from = to - between(0.5, 3.5); // The next stroke starts a little before the lift.
  }
  return out;
}
function sub(points, lengths, from, to) {
  const at = s => {
    let i = 0;
    while (i + 2 < lengths.length && lengths[i + 1] < s) i++;
    const t = (s - lengths[i]) / (lengths[i + 1] - lengths[i] || 1e-9);
    return [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t];
  };
  const out = [at(from)];
  for (let i = 0; i < points.length; i++) if (lengths[i] > from && lengths[i] < to) out.push(points[i]);
  out.push(at(to));
  return out;
}

/** A closed coast as strokes: a random start, and the last stroke ends a little short of or past the first. */
function strokesAround(points) {
  // The ring walked round twice, so that any start and a little more than one turn fit.
  const twice = [...points, ...points, points[0]];
  const lengths = [0];
  for (let i = 1; i < twice.length; i++) lengths.push(lengths[i - 1] + dist(twice[i - 1], twice[i]));
  const total = lengths.at(-1) / 2;
  const start = between(0, total * 0.9);
  // No perfect closing: a small gap or a small overlap.
  const end = start + total + (random() < 0.5 ? -between(0.8, 2.5) : between(1, 4));
  const open = sub(twice, lengths, start, end);
  return total < 150 ? [open] : strokesAlong(open);
}

export function draw(geojson) {
  const polygons = [], hatchClip = [];
  for (const ring of rings(geojson)) {
    const xy = ring.map(p => p.xy);
    const perimeter = xy.slice(1).reduce((sum, p, i) => sum + dist(xy[i], p), 0);
    if (perimeter < 5) continue;
    const coarse = simplifyRing(xy.slice(0, -1), 1.6);
    if (coarse.length >= 3) hatchClip.push(coarse);
    const coast = coasts(ring);
    const lines = coast.closed ? [simplifyRing(coast.points, 0.8)] : coast.pieces.map(p => simplify(p, 0.8));
    for (const line of lines) {
      if (line.length < 2) continue;
      for (const stroke of coast.closed ? (line.length >= 3 ? strokesAround(line) : []) : strokesAlong(line)) {
        const outline = inkStroke(stroke);
        if (outline) polygons.push(outline);
      }
    }
  }
  const header = `Hand-drawn world map for the InkCommons notebook atlas. Generated by papers/build/world-map.mjs from ${SOURCE.name}, version ${SOURCE.version} (nvkelso/natural-earth-vector@${SOURCE.commit}, SHA-256 ${SOURCE.sha256}). ${SOURCE.licence}. Natural Earth projection, see papers/map.mjs.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}">
<!-- ${header} -->
<defs><pattern id="h" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><path d="M0 2.5h5" stroke="#000" stroke-width=".55"/></pattern><clipPath id="l"><path d="${pathOf(hatchClip)}"/></clipPath></defs>
<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#h)" clip-path="url(#l)" opacity=".42"/>
<path d="${pathOf(polygons)}"/>
</svg>
`;
}

async function source(path) {
  const bytes = path ? readFileSync(path) : Buffer.from(await (await fetch(URL_)).arrayBuffer());
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== SOURCE.sha256) throw new Error(`ne_110m_land.geojson: SHA-256 ${sha}, expected ${SOURCE.sha256}`);
  return JSON.parse(bytes.toString("utf8"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const svg = draw(await source(process.argv[2]));
  writeFileSync(OUT, svg);
  console.log(`papers/world.svg: ${svg.length} bytes`);
}
