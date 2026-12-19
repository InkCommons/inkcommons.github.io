// Handwritten formulas from LaTeX, shared by the Formulas page
// (cursive/formulas/) and the Formula demo's "Rewrite in cursive". The
// inkcommons-cursive formula layout (engine/formula.wasm, its formula_web
// bridge at the pinned revision of build/rebuild.sh) reads the LaTeX of
// MathLive or of the maths recogniser and writes it by hand, following the
// site's maths conventions: a round x and ≤ with a horizontal bar in the
// teaching order, one form per symbol, plain capitals as tall as digits,
// the lower integral bound low and room around relations.
//
// Nothing leaves the browser: the engine is a local file, and the ink and
// its exports are built in the page.

/** The ten hands in engine order, with their keys in i18n/cursive.js. */
export const HANDS = [
  "connected", "everyday", "anglaise", "ronde", "manuscript",
  "ecole", "anglaise-1900", "traditionnelle", "ecriture-a", "ecriture-b",
];
/** Engine units per CSS px at size 1 (the synthetic ink of the maths checks). */
export const UNIT = 40;
// The engine's lowercase height, in its units.
const X_HEIGHT = 0.42;
const ERRORS = { [-1]: "invalid", [-2]: "syntax", [-3]: "unsupported", [-4]: "large", [-5]: "empty" };

let loading = null;

/**
 * Load the formula engine once. `{ module: true }` reads it from
 * engine/formula-wasm.mjs, the same bytes as a module, for pages that allow
 * no fetch (the capture page's connect-src 'none').
 */
export function loadFormulaEngine({ module = false } = {}) {
  loading ??= (async () => {
    let bytes;
    if (module) {
      const { default: base64 } = await import("./engine/formula-wasm.mjs");
      bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    } else {
      const url = new URL("./engine/formula.wasm", import.meta.url);
      const response = await fetch(url);
      if (!response.ok) throw new Error(`formula engine: HTTP ${response.status}`);
      bytes = await response.arrayBuffer();
    }
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return instance.exports;
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

/**
 * The command or character of `latex` at `at` (UTF-16 units), to name it in
 * an error: `\vec`, `\begin{pmatrix}`, `\char"0391`, `;`.
 */
export function tokenAt(latex, at) {
  const rest = String(latex).slice(at);
  const match = rest.match(/^\\begin\s*\{[^}]*\}/) ?? rest.match(/^\\char\s*"?[0-9A-Fa-f]+/) ??
    rest.match(/^\\(?:[A-Za-z]+|.)/) ?? rest.match(/^./u);
  return match?.[0] ?? "";
}

/**
 * Write `latex` by hand. Returns { error, at, token } when the engine cannot
 * read it (`token` names what it stopped at, see tokenAt; an empty slot of
 * the formula editor gives the error "placeholder"), else { canonical, labels, strokes } in engine units (y down, baseline
 * at 0): each stroke is { symbol, points: [{ x, y, t, pressure }] }, symbols
 * numbered in reading order. Options: seed, hand (index in HANDS), variants
 * (stroke-order variants from the seed instead of the teaching order) and
 * ornate (ornate school capitals). The same input gives the same ink.
 */
export function writeFormula(engine, latex, { seed = 7, hand = 0, variants = false, ornate = false } = {}) {
  const bytes = new TextEncoder().encode(String(latex));
  if (bytes.length > engine.input_size()) return { error: "large", at: 0, token: "" };
  new Uint8Array(engine.memory.buffer, engine.input(), bytes.length).set(bytes);
  const flags = (variants ? 1 : 0) | (ornate ? 2 : 0);
  const count = engine.layout(bytes.length, BigInt.asUintN(64, BigInt(Math.trunc(seed) || 0)), hand, flags);
  if (count < 0) {
    // Report the error's position in characters, not UTF-8 bytes.
    const at = new TextDecoder().decode(bytes.slice(0, engine.error_at())).length;
    const token = tokenAt(latex, at);
    const error = token === "\\placeholder" ? "placeholder" : ERRORS[count] ?? "invalid";
    return { error, at, token };
  }
  const values = new Float64Array(engine.memory.buffer, engine.points(), count * 6).slice();
  const [canonical, ...labels] = new TextDecoder()
    .decode(new Uint8Array(engine.memory.buffer, engine.text(), engine.text_len())).split("\n");
  const strokes = [];
  for (let i = 0; i < count; i++) {
    const [x, y, pressure, t, symbol, down] = values.subarray(i * 6, i * 6 + 6);
    if (!down || !strokes.length) strokes.push({ symbol, points: [] });
    strokes.at(-1).points.push({ x, y, t, pressure });
  }
  return { canonical, labels, strokes };
}

/**
 * Place engine ink on a pad, in CSS px: `size` px per engine unit (UNIT by
 * default), with a margin. Returns the strokes and the frame that pad.js
 * fits to the pad ({ width, height, baseline }).
 */
export function placeInk(strokes, { size = UNIT, margin = 0.6 * UNIT } = {}) {
  const scaled = strokes.map(({ symbol, points }) => ({
    symbol, points: points.map(p => ({ ...p, x: p.x * size, y: p.y * size })),
  }));
  // The engine's baseline is y = 0.
  return frameInk(scaled, 0, margin);
}

/**
 * Shift ink (CSS px) to a margin from the top left and give the frame pad.js
 * fits to the pad, with room above and below the pad's baseline (at 70 % of
 * its height) for the ink above and below `baseline`.
 */
export function frameInk(strokes, baseline, margin = 24) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { points } of strokes) {
    for (const { x, y } of points) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  const round = v => Math.round(v * 100) / 100;
  const dx = margin - x0, dy = margin - y0;
  const placed = strokes.map(({ points, ...stroke }) => ({
    ...stroke,
    points: points.map(({ x, y, t, pressure }) => ({
      x: round(x + dx), y: round(y + dy), t: Math.round(t), pressure: round(pressure ?? 0.5),
    })),
  }));
  const top = round(baseline + dy);
  const below = y1 + dy + margin - top;
  const height = round(Math.max(y1 - y0 + 2 * margin, top / 0.7, below / 0.3));
  return { strokes: placed, frame: { width: round(x1 - x0 + 2 * margin), height, baseline: top } };
}

/** The lowercase height of placed ink, in CSS px. */
export const xHeight = size => X_HEIGHT * size;

/** A standalone SVG of placed ink: one path per stroke, round caps. */
export function formulaSvg({ strokes, frame }, { title = "", colour = "#1d1d1b", width = 2.2 } = {}) {
  const escape = text => String(text).replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
  const paths = strokes.map(({ symbol, points }) => {
    const d = points.map(({ x, y }, i) => `${i ? "L" : "M"}${x} ${y}`).join("");
    // A dot (decimal point) is a zero-length path: round caps draw it.
    return `<path data-symbol="${symbol}" d="${d}${points.length === 1 ? "h0" : ""}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${frame.width} ${frame.height}" width="${frame.width}" height="${frame.height}">` +
    (title ? `<title>${escape(title)}</title>` : "") +
    `<g fill="none" stroke="${escape(colour)}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>\n`;
}
