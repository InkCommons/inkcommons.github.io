// The prompt again in French school cursive, under the printed text, for
// letters whose cases look alike in print (s z c o v w x u). Off by default;
// the choice stays in this browser (localStorage) and nothing about it is
// recorded with the ink. The cursive player's engine (cursive/engine.wasm,
// École hand, plain capitals) loads only when the copy is first shown, from
// cursive/engine-wasm.mjs: the same bytes as a module, for pages that allow
// no fetch. The ink is drawn once, without animation.

const KEY = "inkcommons-cursive-prompt";
// The engine's École hand, and its plain capitals (OrnateCapitals "never").
const HAND = 5;
const PLAIN_CAPITALS = 3;
const SEED = 7;
// CSS px per engine unit: a lowercase height of about 15 px.
const SIZE = 36;
// The engine shapes at most 128 characters and 512 bytes per call.
const CHUNK = 120;

let loading = null;
function loadEngine() {
  loading ??= (async () => {
    // @ts-expect-error The version query names the engine pin of cursive/build/rebuild.sh.
    const { default: base64 } = await import("../cursive/engine-wasm.mjs?v=8206b31");
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const engine = /** @type {any} */ (instance.exports);
    const preset = [...new Float64Array(engine.memory.buffer, engine.preset(HAND), 6), 0.84];
    return { engine, preset };
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

function stored() {
  try { return localStorage.getItem(KEY) === "on"; } catch { return false; }
}
function store(on) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* Kept for this page. */ }
}

// Split a row at spaces into pieces the engine accepts.
function chunks(row, length = CHUNK) {
  const pieces = [];
  let rest = row.trim();
  while (rest.length > length || new TextEncoder().encode(rest).length > 4 * length) {
    const space = rest.lastIndexOf(" ", length);
    const cut = space > 0 ? space : length;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

// The strokes of one row in engine units (y down, baseline 0), or null when
// the engine cannot write a character of it.
function strokes({ engine, preset }, text) {
  const bytes = new TextEncoder().encode(text);
  new Uint8Array(engine.memory.buffer, engine.input(), bytes.length).set(bytes);
  const count = engine.layout(bytes.length, HAND, ...preset, 0, 0, SEED, PLAIN_CAPITALS, 0);
  if (!count) return null;
  const path = new Float64Array(engine.memory.buffer, engine.points(), count * 6);
  const lines = [];
  for (let j = 0; j < path.length; j += 6) {
    if (!path[j + 4] || !lines.length) lines.push([]);
    lines.at(-1).push([path[j], path[j + 1]]);
  }
  return lines;
}

const SVG = "http://www.w3.org/2000/svg";
function rowSvg(lines) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const line of lines) {
    for (const [x, y] of line) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  // Room for capitals and descenders even when the row has none, so rows
  // and prompts keep one baseline and one size.
  y0 = Math.min(y0, -1.2);
  y1 = Math.max(y1, 0.75);
  const margin = 0.15;
  const round = v => Math.round(v * 1000) / 1000;
  const svg = document.createElementNS(SVG, "svg");
  const width = x1 - x0 + 2 * margin, height = y1 - y0 + 2 * margin;
  svg.setAttribute("viewBox", [x0 - margin, y0 - margin, width, height].map(round).join(" "));
  svg.setAttribute("width", String(Math.round(width * SIZE)));
  svg.setAttribute("height", String(Math.round(height * SIZE)));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", lines.map(line =>
    "M" + line.map(([x, y]) => `${round(x)} ${round(y)}`).join("L") + (line.length === 1 ? "h0.001" : "")).join(""));
  svg.append(path);
  return svg;
}

/** The rows of a text on several lines, indented rows marked. */
export function promptRows(text) {
  return text.free ? [{ text: text.truth }] : text.lines.map((row, i) => ({ text: row, indent: text.indent.includes(i) }));
}

/**
 * The toggle `button` (aria-pressed) shows the current prompt in cursive in
 * `box`. Returns show(rows, { lang, wrap }): rows is the prompt's lines (an
 * empty list or null hides the toggle, as for formulas); wrap cuts long rows
 * at spaces, for a text whose line breaks are left to the writer.
 */
export function createCursivePrompt(button, box, { set }) {
  let on = stored();
  let current = null;
  let drawn = 0;
  button.setAttribute("aria-pressed", String(on));

  async function render() {
    const turn = ++drawn;
    box.replaceChildren();
    box.hidden = !on || !current;
    if (box.hidden) return;
    box.dataset.state = "loading";
    let loaded = null;
    try { loaded = await loadEngine(); } catch { /* Shown below. */ }
    if (turn !== drawn) return;
    const rows = [];
    let failed = !loaded;
    for (const row of loaded ? current.rows : []) {
      const line = document.createElement("div");
      line.className = "cursive-line";
      if (row.indent) line.classList.add("indent");
      for (const piece of chunks(row.text, current.wrap ? 48 : CHUNK)) {
        const ink = strokes(loaded, piece);
        if (!ink) { failed = true; break; }
        line.append(rowSvg(ink));
      }
      if (failed) break;
      rows.push(line);
    }
    if (failed) {
      const note = document.createElement("p");
      note.className = "cursive-note";
      set(note, "prompt.cursive.unavailable");
      box.replaceChildren(note);
      box.dataset.state = "unavailable";
      return;
    }
    box.replaceChildren(...rows);
    box.dataset.state = "ready";
  }

  button.addEventListener("click", () => {
    on = !on;
    button.setAttribute("aria-pressed", String(on));
    store(on);
    render();
  });

  return function show(rows, { lang = "", wrap = false } = {}) {
    const texts = (rows ?? []).map(row => typeof row === "string" ? { text: row } : row).filter(row => row.text.trim());
    current = texts.length ? { rows: texts, wrap } : null;
    button.hidden = !current;
    box.lang = lang;
    render();
  };
}
