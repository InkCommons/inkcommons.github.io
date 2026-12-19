// Handwritten formulas: a MathLive field, the inkcommons-cursive formula
// layout as an animated pen trace, SVG and InkML downloads and a link to the
// Formula demo. The field and the engine are the shared components of the
// demo's "Rewrite in cursive" (mathfield.js, formula-ink.js).
import { HANDS, UNIT, loadFormulaEngine, writeFormula, placeInk, formulaSvg } from "./formula-ink.js";
import { createMathField } from "./mathfield.js";
import { inkmlDocument } from "../../recognition/demo/collection.mjs";

const { t, set } = window.InkCommonsI18n;
const $ = selector => document.querySelector(selector);
const canvas = $("#ink");
const status = $("#status");
const hand = $("#hand");
const seed = $("#seed");
const size = $("#size");
const variants = $("#variants");
const live = $("#live");
const buttons = ["#write", "#replay", "#svg", "#inkml"].map($);
const [write, replay, svg, inkml] = buttons;

// Examples in the conventions of the site's maths: the field shows them as
// MathLive LaTeX, the engine reads them as the recogniser's vocabulary.
export const EXAMPLES = [
  "x^2+1",
  "\\frac{a}{b}+\\frac{c}{d}=\\frac{ad+bc}{bd}",
  "\\sqrt{x^2+1}>x",
  "|2x+1|\\le5",
  "\\int_0^1x\\,\\mathrm{d}x=\\frac{1}{2}",
  "\\sum_{i=1}^{n}i=\\frac{n(n+1)}{2}",
  "U=RI",
];

let engine = null;
let field = null;
let result = null;
let frameId = 0;

for (const [index, name] of HANDS.entries()) {
  const option = document.createElement("option");
  option.value = String(index);
  set(option, `formulas.hand.${name}`);
  hand.append(option);
}

// A link or a reload keeps the formula and settings: ?latex=&hand=&seed=&size=&variants=1.
const params = new URLSearchParams(location.search);
const linked = params.get("latex");
const handName = params.get("hand");
if (HANDS.includes(handName)) hand.value = String(HANDS.indexOf(handName));
if (/^\d{1,6}$/.test(params.get("seed") ?? "")) seed.value = params.get("seed");
if (/^\d{2}$/.test(params.get("size") ?? "")) size.value = params.get("size");
variants.checked = params.get("variants") === "1";

const examples = document.querySelector(".examples");
for (const latex of EXAMPLES) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "example";
  button.dataset.latex = latex;
  button.textContent = latex;
  button.addEventListener("click", () => {
    if (!field) return;
    field.value = latex;
    render();
  });
  examples.append(button);
}

function settings() {
  return { seed: Number(seed.value) || 0, hand: Number(hand.value), variants: variants.checked };
}

function address(latex) {
  const query = new URLSearchParams();
  if (latex) query.set("latex", latex);
  query.set("hand", HANDS[Number(hand.value)]);
  query.set("seed", String(settings().seed));
  query.set("size", size.value);
  if (variants.checked) query.set("variants", "1");
  history.replaceState(history.state, "", `${location.pathname}?${query}`);
  // The demo writes the same formula with the same hand, seed and variants.
  const demo = new URLSearchParams({ type: "formula", latex, hand: HANDS[Number(hand.value)], seed: String(settings().seed) });
  if (variants.checked) demo.set("variants", "1");
  $("#open-demo").href = `../../recognition/demo/?${demo}`;
}

function render(animate = true) {
  if (!engine || !field) return;
  const latex = field.value;
  $("#latex").textContent = latex;
  address(latex);
  const written = writeFormula(engine, latex, settings());
  if (written.error) {
    result = null;
    draw(null);
    for (const button of [replay, svg, inkml]) button.disabled = true;
    set(status, () => t(`formulas.error.${written.error}`, { at: written.at + 1 }));
    status.classList.add("error");
    return;
  }
  status.classList.remove("error");
  result = { ...written, ...placeInk(written.strokes, { size: Number(size.value) }), latex };
  set(status, () => t("formulas.written", { count: result.labels.length }));
  canvas.dataset.symbols = String(result.labels.length);
  for (const button of [replay, svg, inkml]) button.disabled = false;
  if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) play();
  else draw(Infinity);
}

// Draw the ink up to `until` ms on its own timeline, with the pen tip.
function draw(until) {
  cancelAnimationFrame(until === Infinity || until === null ? frameId : 0);
  const ctx = canvas.getContext("2d");
  const frame = result?.frame ?? { width: 600, height: 200 };
  const ratio = devicePixelRatio || 1;
  canvas.style.width = `${frame.width}px`;
  canvas.style.height = `${frame.height}px`;
  canvas.width = Math.round(frame.width * ratio);
  canvas.height = Math.round(frame.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, frame.width, frame.height);
  canvas.dataset.drawn = "0";
  if (!result || until === null) return;
  const style = getComputedStyle(canvas);
  ctx.strokeStyle = style.color;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1.6, Number(size.value) / 20);
  let tip = null, drawn = 0;
  for (const { points } of result.strokes) {
    if (points[0].t > until) break;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const point of points) {
      if (point.t > until) break;
      ctx.lineTo(point.x, point.y);
      tip = point;
      drawn++;
    }
    if (points.length === 1) ctx.lineTo(points[0].x + 0.01, points[0].y);
    ctx.stroke();
  }
  canvas.dataset.drawn = String(drawn);
  if (tip && until !== Infinity) {
    ctx.fillStyle = style.getPropertyValue("--red");
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 4, 0, 2 * Math.PI);
    ctx.fill();
  }
}

function play() {
  cancelAnimationFrame(frameId);
  if (!result) return;
  const end = result.strokes.at(-1).points.at(-1).t;
  let origin = null;
  canvas.dataset.playing = "true";
  const tick = now => {
    origin ??= now;
    const at = now - origin;
    draw(at);
    if (at >= end) {
      draw(Infinity);
      delete canvas.dataset.playing;
      return;
    }
    frameId = requestAnimationFrame(tick);
  };
  frameId = requestAnimationFrame(tick);
}

function download(name, type, text) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
}
const fileName = () => `inkcommons-formula-${HANDS[Number(hand.value)]}-${settings().seed}`;
svg.addEventListener("click", () => {
  if (!result) return;
  download(`${fileName()}.svg`, "image/svg+xml", formulaSvg(result, { title: result.canonical }));
});
inkml.addEventListener("click", () => {
  if (!result) return;
  // The capture profile of the site, with the canonical LaTeX as its truth.
  download(`${fileName()}.inkml`, "application/inkml+xml", inkmlDocument(result.strokes, escapeXml(result.canonical), "und"));
});
write.addEventListener("click", () => render());
replay.addEventListener("click", play);
for (const control of [hand, seed, variants]) control.addEventListener("change", () => render());
size.addEventListener("input", () => {
  set($("#size-value"), () => t("formulas.sizeValue", { px: size.value }));
  render(false);
});
set($("#size-value"), () => t("formulas.sizeValue", { px: size.value }));
window.addEventListener("inkcommons-theme", () => draw(Infinity));

function escapeXml(text) {
  return text.replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
}

(async () => {
  try {
    [engine, field] = await Promise.all([
      loadFormulaEngine(),
      createMathField($("#field"), {
        value: linked ?? EXAMPLES[0],
        label: t("formulas.formula"),
        onInput() {
          $("#latex").textContent = field.value;
          if (live.checked) {
            clearTimeout(render.timer);
            render.timer = setTimeout(render, 250);
          }
        },
      }),
    ]);
  } catch {
    set(status, "formulas.unavailable");
    status.classList.add("error");
    return;
  }
  write.disabled = false;
  document.documentElement.dataset.formulasReady = "true";
  render();
})();
