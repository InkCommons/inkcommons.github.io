// "How it works": the walkthrough of the intake inbox. Everything here is
// demonstration data made for this page: the ink is written in the browser
// by the site's own formula engine (cursive/formulas/), the sample IDs,
// readings and decisions are invented, and nothing is sent anywhere. The
// page's Content-Security-Policy only allows its own origin.
import { loadFormulaEngine, writeFormula, HANDS, UNIT } from "../cursive/formulas/formula-ink.js";
import { mathml } from "../recognition/math-display.mjs";

const { t } = window.InkCommonsI18n;
const MATHML = "http://www.w3.org/1998/Math/MathML";
const SVG = "http://www.w3.org/2000/svg";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

// The two demonstration ZIPs. Only the first one passes the checks.
const ZIPS = [
  { name: "demo-capture-a.zip", capture: "demo-capture-a", files: 6, uses: ["evaluation", "training"], licence: "CC BY 4.0" },
  { name: "demo-capture-b.zip", capture: "demo-capture-b", files: 3, uses: [], licence: null },
];

// The samples of the first ZIP. Readings are written in advance for the demo.
const SAMPLES = [
  { id: "demo-w-0001", kind: "word", lines: ["lune"], reading: "lune", seed: 11 },
  { id: "demo-w-0002", kind: "word", lines: ["plume"], reading: "plome", seed: 12 },
  {
    id: "demo-f-0001", kind: "formula", latex: "x^{2}+1=0", reading: "x^{2}+l=0", seed: 13, locked: true,
    tokens: "x ^ { 2 } + 1 = 0", readingTokens: "x ^ { 2 } + l = 0",
    mathml: "<math xmlns=\"" + MATHML + "\"><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mn>1</mn><mo>=</mo><mn>0</mn></math>",
    readingMathml: "<math xmlns=\"" + MATHML + "\"><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mi>l</mi><mo>=</mo><mn>0</mn></math>",
  },
  { id: "demo-l-0001", kind: "lines", lines: ["ciel", "vent"], reading: "ciel\nvert", seed: 14 },
];

const ROUTES = ["eval", "train", "exclude"];
const DEFAULT_ROUTES = { "demo-w-0001": "eval", "demo-w-0002": "train", "demo-f-0001": "eval", "demo-l-0001": "eval" };

const state = {
  step: 0,
  uploaded: null, // UTC time of the demo upload
  sha: {}, // SHA-256 of each demo ZIP's made-up content
  ink: new Map(), // sample id → { strokes, box, lineBoxes }
  routes: { ...DEFAULT_ROUTES },
  registry: [], // { at, capture, sample, route, split }
  engineError: false,
};

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key in node && typeof value !== "string") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
};

/** UTC, ISO 8601 to the second, with Z: 2026-12-19T14:02:11Z. */
const utc = date => date.toISOString().replace(/\.\d{3}Z$/, "Z");

/** Character edit distance (Levenshtein), over Unicode scalar values or tokens. */
function distance(a, b) {
  const x = [...a], y = [...b];
  let row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[y.length];
}

const percent = value => new Intl.NumberFormat(document.documentElement.lang, { style: "percent", maximumFractionDigits: 1 }).format(value);

async function sha256(text) {
  if (!crypto.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// Demo ink: each line written by the formula engine in the École hand, the
// lines stacked 1.6 engine units apart. Points keep their time and pressure.
function makeInk(engine, sample) {
  const hand = Math.max(0, HANDS.indexOf("ecole"));
  const sources = sample.kind === "formula" ? [sample.latex] : sample.lines;
  const strokes = [];
  const lineBoxes = [];
  let offset = 0;
  sources.forEach((source, line) => {
    const written = writeFormula(engine, source, { seed: sample.seed + line, hand });
    if (written.error) throw new Error("demo ink: " + written.error);
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const stroke of written.strokes) {
      const points = stroke.points.map(p => ({ x: p.x * UNIT, y: (p.y + line * 1.6) * UNIT, t: p.t + offset }));
      for (const { x, y } of points) {
        box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
        box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
      }
      strokes.push({ points, line });
    }
    lineBoxes.push(box);
    offset = strokes.at(-1).points.at(-1).t + 400;
  });
  const box = lineBoxes.reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
  }));
  return { strokes, box, lineBoxes, duration: offset - 400 };
}

const pathOf = points => points.length === 1
  ? `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}h0.1`
  : "M" + points.map(p => p.x.toFixed(1) + " " + p.y.toFixed(1)).join("L");

const promptText = sample => sample.kind === "formula" ? sample.latex : sample.lines.join(" / ");

/** An SVG of a sample's ink, with optional line boxes. */
function inkSvg(sample, { boxes = false } = {}) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "ink-view");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", t("methods.ink.label", { prompt: promptText(sample) }));
  const ink = state.ink.get(sample.id);
  if (!ink) return svg;
  const pad = 14;
  const { x0, y0, x1, y1 } = ink.box;
  svg.setAttribute("viewBox", `${(x0 - pad).toFixed(1)} ${(y0 - pad).toFixed(1)} ${(x1 - x0 + 2 * pad).toFixed(1)} ${(y1 - y0 + 2 * pad).toFixed(1)}`);
  if (boxes && ink.lineBoxes.length > 1) {
    ink.lineBoxes.forEach((b, i) => {
      const rect = document.createElementNS(SVG, "rect");
      rect.setAttribute("class", "line-box");
      rect.setAttribute("x", (b.x0 - 6).toFixed(1));
      rect.setAttribute("y", (b.y0 - 6).toFixed(1));
      rect.setAttribute("width", (b.x1 - b.x0 + 12).toFixed(1));
      rect.setAttribute("height", (b.y1 - b.y0 + 12).toFixed(1));
      rect.dataset.line = String(i + 1);
      svg.append(rect);
    });
  }
  for (const stroke of ink.strokes) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("class", "stroke");
    path.setAttribute("d", pathOf(stroke.points));
    svg.append(path);
  }
  return svg;
}

// Replay: draw each stroke up to the elapsed time, at the recorded pace.
const replays = new WeakMap();
function replay(svg, sample, button) {
  const ink = state.ink.get(sample.id);
  if (!ink || reducedMotion.matches) return;
  cancelAnimationFrame(replays.get(svg));
  const paths = [...svg.querySelectorAll("path.stroke")];
  const start = performance.now();
  button.setAttribute("aria-pressed", "true");
  svg.dataset.state = "playing";
  const frame = now => {
    const elapsed = now - start;
    ink.strokes.forEach((stroke, i) => {
      const shown = stroke.points.filter(p => p.t <= elapsed);
      paths[i].setAttribute("d", shown.length ? pathOf(shown) : "");
    });
    if (elapsed < ink.duration) replays.set(svg, requestAnimationFrame(frame));
    else {
      svg.dataset.state = "done";
      button.setAttribute("aria-pressed", "false");
    }
  };
  replays.set(svg, requestAnimationFrame(frame));
}

// Step 1: the upload.
function renderFiles() {
  const list = $("files");
  list.replaceChildren();
  if (!state.uploaded) return;
  for (const zip of ZIPS) {
    list.append(el("li", {},
      el("code", {}, zip.name), " ",
      el("span", {}, t("methods.s1.received", { files: zip.files })), " ",
      el("time", { datetime: state.uploaded, title: new Date(state.uploaded).toLocaleString(document.documentElement.lang) }, state.uploaded)));
  }
  $("upload").disabled = true;
}

async function upload() {
  if (state.uploaded) return;
  state.uploaded = utc(new Date());
  for (const zip of ZIPS) state.sha[zip.name] = await sha256(JSON.stringify({ demo: zip, samples: zip.uses.length ? SAMPLES.map(s => s.id) : [] }));
  renderFiles();
  renderChecks();
}

// Step 2: the checks.
function checksOf(zip) {
  const consent = zip.uses.length > 0;
  return [
    ["format", true, t("methods.s2.format")],
    ["checksums", true, t("methods.s2.checksums", { sha: state.sha[zip.name] ? state.sha[zip.name].slice(0, 12) + "…" : "—" })],
    ["manifest", true, t("methods.s2.manifest")],
    ["consent", consent, consent ? t("methods.s2.consent.ok", { uses: zip.uses.map(u => t("methods.use." + u)).join(", ") }) : t("methods.s2.consent.no")],
    ["licence", Boolean(zip.licence), zip.licence ? t("methods.s2.licence.ok", { licence: zip.licence }) : t("methods.s2.licence.no")],
  ];
}

function renderChecks() {
  const root = $("checks");
  root.replaceChildren();
  if (!state.uploaded) {
    root.append(el("p", { class: "status" }, t("methods.s2.waiting")));
    return;
  }
  for (const zip of ZIPS) {
    const checks = checksOf(zip);
    const passed = checks.every(([, ok]) => ok);
    root.append(el("div", { class: "zip-card", "data-zip": zip.name, "data-result": passed ? "filed" : "set-aside" },
      el("h4", {}, el("code", {}, zip.name)),
      el("ul", { class: "checks" }, ...checks.map(([name, ok, label]) => el("li", { "data-check": name, "data-ok": String(ok) },
        el("span", { class: "mark", "aria-hidden": "true" }, ok ? "✓" : "✗"),
        el("span", { class: "visually-hidden" }, ok ? t("methods.s2.pass") : t("methods.s2.fail")), " ", label))),
      el("p", { class: "verdict" }, passed ? t("methods.s2.filed", { samples: SAMPLES.length }) : t("methods.s2.aside"))));
  }
}

// Step 3: the viewer.
function renderViewer() {
  const root = $("viewer");
  root.replaceChildren();
  if (state.engineError) {
    root.append(el("p", { class: "status" }, t("methods.ink.error")));
    return;
  }
  for (const sample of SAMPLES) {
    const svg = inkSvg(sample);
    const ink = state.ink.get(sample.id);
    const button = el("button", { type: "button", class: "replay", "aria-pressed": "false" }, t("methods.s3.replay"));
    button.disabled = reducedMotion.matches || !ink;
    button.addEventListener("click", () => replay(svg, sample, button));
    root.append(el("figure", { class: "sample", "data-sample": sample.id },
      svg,
      el("figcaption", {},
        el("code", {}, sample.id), el("br"),
        t("methods.s3.prompt"), " ", promptView(sample), el("br"),
        ink ? t("methods.s3.meta", { strokes: ink.strokes.length, seconds: new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 }).format(ink.duration / 1000) }) : ""),
      button));
  }
  if (reducedMotion.matches) root.append(el("p", { class: "status" }, t("methods.s3.reduced")));
}

function promptView(sample) {
  if (sample.kind === "formula") return mathml(sample.mathml, { latex: sample.tokens, lang: document.documentElement.lang }) ?? el("code", {}, sample.latex);
  return el("span", { class: "prompt" }, sample.lines.join(" / "));
}

// Step 4: the analysis.
function scoreOf(sample) {
  if (sample.kind === "formula") {
    const ref = sample.tokens.split(" "), hyp = sample.readingTokens.split(" ");
    const errors = distance(ref, hyp);
    return { errors, rate: errors / ref.length, unit: "tokens", length: ref.length };
  }
  const ref = sample.lines.join("\n");
  const errors = distance(ref, sample.reading);
  return { errors, rate: errors / [...ref].length, unit: "chars", length: [...ref].length };
}

function renderAnalysis() {
  const root = $("analysis");
  root.replaceChildren();
  if (state.engineError) {
    root.append(el("p", { class: "status" }, t("methods.ink.error")));
    return;
  }
  const boxes = $("boxes").checked;
  for (const sample of SAMPLES) {
    const score = scoreOf(sample);
    const reading = sample.kind === "formula"
      ? mathml(sample.readingMathml, { latex: sample.readingTokens, lang: document.documentElement.lang }) ?? el("code", {}, sample.reading)
      : el("span", { class: "prompt" }, sample.reading.split("\n").join(" / "));
    const ink = state.ink.get(sample.id);
    root.append(el("figure", { class: "sample", "data-sample": sample.id, "data-errors": String(score.errors) },
      inkSvg(sample, { boxes }),
      el("figcaption", {},
        el("code", {}, sample.id), el("br"),
        t("methods.s4.reading"), " ", reading, el("br"),
        el("span", { class: "score" }, score.errors === 0 ? t("methods.s4.exact") :
          t("methods.s4.errors." + score.unit, { errors: score.errors, length: score.length, rate: percent(score.rate) })),
        sample.kind === "lines" && ink ? el("span", { class: "lines" }, el("br"), t("methods.s4.lines", { count: ink.lineBoxes.length })) : null)));
  }
}

// Step 5: routing.
const splitOf = (sample, route) => route !== "eval" ? "" : sample.locked ? "test" : "eval-private";

function renderRouting() {
  const root = $("routing");
  root.replaceChildren();
  const list = el("ul", { class: "routes" });
  for (const sample of SAMPLES) {
    const id = "route-" + sample.id;
    const select = el("select", { id, autocomplete: "off" });
    for (const route of ROUTES) {
      const option = el("option", { value: route }, t("methods.route." + route));
      // Training needs the contributor's tick and never takes a test sample.
      if (sample.locked && route !== "eval") option.disabled = true;
      select.append(option);
    }
    select.value = state.routes[sample.id];
    select.disabled = Boolean(sample.locked);
    select.addEventListener("change", () => { state.routes[sample.id] = select.value; });
    list.append(el("li", { "data-sample": sample.id },
      el("label", { for: id }, el("code", {}, sample.id), " ", el("span", { class: "prompt" }, promptText(sample))),
      select,
      sample.locked ? el("p", { class: "lock-note" }, el("span", { "aria-hidden": "true" }, "🔒 "), t("methods.s5.locked")) : null));
  }
  root.append(list);
}

function record() {
  if (!state.uploaded) upload();
  const at = utc(new Date());
  for (const sample of SAMPLES) {
    const route = state.routes[sample.id];
    state.registry.push({ at, capture: ZIPS[0].capture, sample: sample.id, route, split: splitOf(sample, route) });
  }
  $("routed").textContent = t("methods.s5.recorded", { count: SAMPLES.length, at });
  renderRegistry();
}

// Step 6: the registry, append-only, newest last.
function renderRegistry() {
  const body = $("registry").tBodies[0];
  body.replaceChildren();
  if (!state.registry.length) {
    body.append(el("tr", {}, el("td", { colspan: "4" }, t("methods.s6.empty"))));
    return;
  }
  const latest = new Map();
  state.registry.forEach((entry, i) => latest.set(entry.sample, i));
  state.registry.forEach((entry, i) => {
    const current = latest.get(entry.sample) === i;
    body.append(el("tr", { "data-current": String(current) },
      el("td", { "data-label": t("methods.s6.at") }, el("time", { datetime: entry.at, title: new Date(entry.at).toLocaleString(document.documentElement.lang) }, entry.at)),
      el("td", { "data-label": t("methods.s6.sample") }, el("code", {}, entry.capture + "/" + entry.sample)),
      el("td", { "data-label": t("methods.s6.route") }, t("methods.route." + entry.route), current ? null : el("span", { class: "superseded" }, " · ", t("methods.s6.superseded"))),
      el("td", { "data-label": t("methods.s6.split") }, entry.split || "—")));
  });
}

// The stepper.
const panels = () => [...document.querySelectorAll("#walk .panel")];
const tabs = () => [...document.querySelectorAll("#walk .steps button")];

function show(step, { focus = true } = {}) {
  state.step = Math.max(0, Math.min(panels().length - 1, step));
  if (state.step > 0 && !state.uploaded) upload();
  panels().forEach((panel, i) => { panel.hidden = i !== state.step; });
  tabs().forEach((tab, i) => {
    if (i === state.step) tab.setAttribute("aria-current", "step");
    else tab.removeAttribute("aria-current");
  });
  $("prev").disabled = state.step === 0;
  $("next").disabled = state.step === panels().length - 1;
  $("position").textContent = t("methods.walk.position", { step: state.step + 1, total: panels().length });
  if (focus) panels()[state.step].querySelector("h3").focus();
}

function renderAll() {
  renderFiles();
  renderChecks();
  renderViewer();
  renderAnalysis();
  renderRouting();
  renderRegistry();
  show(state.step, { focus: false });
}

async function main() {
  $("walk").classList.add("ready");
  tabs().forEach((tab, i) => tab.addEventListener("click", () => show(i)));
  $("prev").addEventListener("click", () => show(state.step - 1));
  $("next").addEventListener("click", () => show(state.step + 1));
  $("upload").addEventListener("click", upload);
  $("record").addEventListener("click", record);
  $("boxes").addEventListener("change", renderAnalysis);
  window.addEventListener("inkcommons-language", renderAll);
  reducedMotion.addEventListener("change", renderViewer);
  renderAll();
  try {
    const engine = await loadFormulaEngine();
    for (const sample of SAMPLES) state.ink.set(sample.id, makeInk(engine, sample));
  } catch (error) {
    console.warn(error);
    state.engineError = true;
  }
  renderAll();
  $("walk").dataset.ink = state.engineError ? "error" : "ready";
}

main();
