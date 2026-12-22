// Handwritten formulas: a MathLive field, the inkcommons-cursive formula
// layout as an animated pen trace, SVG and InkML downloads and a link to the
// Formula demo. The field and the engine are the shared components of the
// demo's "Rewrite in cursive" (mathfield.js, formula-ink.js).
import { HANDS, UNIT, loadFormulaEngine, writeFormula, placeInk, formulaSvg, xHeight } from "./formula-ink.js";
import { createMathField } from "./mathfield.js";
import { formulaAddress, linkedFormula } from "./address.mjs";
import { unsupportedHtml } from "./coverage.js?v=4";
import { inkmlDocument } from "../../recognition/demo/collection.mjs";
import { createPaperControl, sheetPaper } from "../../recognition/paper.js";

const { t, set } = window.InkCommonsI18n;
const $ = selector => document.querySelector(selector);
const canvas = $("#ink");
const status = $("#status");
const inkMessage = $("#ink-message");
const hand = $("#hand");
const seed = $("#seed");
const size = $("#size");
const variants = $("#variants");
const live = $("#live");
const weight = $("#weight");
const capitals = $("#capitals");
const animate = $("#animate");
const nib = $("#nib");
const speed = $("#speed");
// The pen settings of the cursive player (cursive/index.html) that apply to
// a formula, with its link keys (cursive/link.js). The paper is the pads'
// Paper control (recognition/paper.js) in its formula mode, the one the
// Formula demo uses: the same papers, catalogue, ?paper= and saved choice.
const SPEEDS = { "0.25": ".25", "0.5": ".5", "1": "1", "2": "2" };
const flag = value => value === "1" || value === "true" ? true : value === "0" || value === "false" ? false : null;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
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
// A recognition result stays in the fragment, including on the return trip.
// Existing query links for public examples keep their original format.
const { latex: linked, fragment } = linkedFormula(location);
const handName = params.get("hand");
if (HANDS.includes(handName)) hand.value = String(HANDS.indexOf(handName));
if (/^\d{1,6}$/.test(params.get("seed") ?? "")) seed.value = params.get("seed");
if (/^\d{2}$/.test(params.get("size") ?? "")) size.value = params.get("size");
variants.checked = params.get("variants") === "1";
if (/^\d(\.\d)?$/.test(params.get("weight") ?? "") && +params.get("weight") >= 0.5 && +params.get("weight") <= 3) weight.value = params.get("weight");
if (params.get("capitals") === "always") capitals.value = "always";
if (SPEEDS[params.get("speed")]) speed.value = SPEEDS[params.get("speed")];
if (flag(params.get("nib")) !== null) nib.checked = flag(params.get("nib"));
// Static by default under reduced motion; the link's choice wins.
animate.checked = flag(params.get("animate")) ?? !reducedMotion.matches;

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
  return { seed: Number(seed.value) || 0, hand: Number(hand.value), variants: variants.checked, ornate: capitals.value === "always" };
}

function address(latex) {
  const query = new URLSearchParams();
  if (!fragment && latex) query.set("latex", latex);
  query.set("hand", HANDS[Number(hand.value)]);
  query.set("seed", String(settings().seed));
  query.set("size", size.value);
  if (variants.checked) query.set("variants", "1");
  // The player's link keys, only when they leave the default.
  if (weight.value !== "1") query.set("weight", weight.value);
  if (capitals.value === "always") query.set("capitals", "always");
  if (paperControl.kind !== "baseline") query.set("paper", paperControl.kind);
  if (speed.value !== "1") query.set("speed", Object.keys(SPEEDS).find(key => SPEEDS[key] === speed.value));
  if (!nib.checked) query.set("nib", "0");
  if (animate.checked === reducedMotion.matches) query.set("animate", animate.checked ? "1" : "0");
  history.replaceState(history.state, "", formulaAddress(location.pathname, query, latex, fragment));
  // The demo writes the same formula with the same hand, seed and variants.
  const demo = new URLSearchParams({ type: "formula", latex, hand: HANDS[Number(hand.value)], seed: String(settings().seed) });
  if (variants.checked) demo.set("variants", "1");
  // And on the same paper, which rules the ink there too.
  if (paperControl.kind !== "baseline") demo.set("paper", paperControl.kind);
  $("#open-demo").href = formulaAddress("../../recognition/demo/", demo, latex, fragment);
}

function render(animated = true) {
  if (!engine || !field) return;
  const latex = field.value;
  $("#latex").textContent = latex;
  address(latex);
  const written = writeFormula(engine, latex, settings());
  if (written.error) {
    result = null;
    draw(null);
    paint();
    for (const button of [replay, svg, inkml]) button.disabled = true;
    set(status, () => t(`formulas.error.${written.error}`, { at: written.at + 1, token: written.token }));
    status.classList.add("error");
    // The empty sheet says why, where the eye is.
    const unsupported = written.error === "unsupported";
    set(inkMessage, unsupported ? () => unsupportedHtml(t, written.token) : "", "html");
    inkMessage.hidden = !unsupported;
    return;
  }
  set(inkMessage, "", "html");
  inkMessage.hidden = true;
  status.classList.remove("error");
  result = { ...written, ...placeInk(written.strokes, { size: Number(size.value) }), latex };
  set(status, () => t("formulas.written", { count: result.labels.length }));
  canvas.dataset.symbols = String(result.labels.length);
  for (const button of [replay, svg, inkml]) button.disabled = false;
  paint();
  if (animated && animate.checked) play();
  else draw(Infinity);
}

// Draw the ink up to `until` ms on its own timeline, with the pen tip.
function draw(until) {
  cancelAnimationFrame(until === Infinity || until === null ? frameId : 0);
  const ctx = canvas.getContext("2d");
  const frame = { ...(result?.frame ?? { width: 600, height: 200 }) };
  const dx = inset();
  frame.width += dx;
  const ratio = devicePixelRatio || 1;
  canvas.style.width = `${frame.width}px`;
  canvas.style.height = `${frame.height}px`;
  canvas.width = Math.round(frame.width * ratio);
  canvas.height = Math.round(frame.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, frame.width, frame.height);
  ctx.translate(dx, 0);
  canvas.dataset.drawn = "0";
  if (!result || until === null) return;
  const style = getComputedStyle(canvas);
  ctx.strokeStyle = style.color;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = strokeWidth();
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
  if (tip && until !== Infinity && nib.checked) {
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
    const at = (now - origin) * Number(speed.value);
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

const strokeWidth = () => Math.max(1.6, Number(size.value) / 20) * Number(weight.value);

// The paper behind the ink, ruled to it: the main row's baseline on a line
// of the paper and the paper's lowercase height the ink's (paper.js,
// alignment()). The ink moves right of a margin.
const page = $(".page");
const paperView = sheetPaper(page, canvas);
const paperControl = createPaperControl($("#capitals-control"), page, canvas, { mode: "formula", size: null });
const inset = () => result ? paperView.startFor() : 0;
function paint() {
  paperView.place(result ? { baseline: result.frame.baseline, xHeight: xHeight(Number(size.value)) } : null);
}
// After the control's own handlers: a paper or margin change moves the ink.
for (const id of ["#guide-paper", "#guide-margin"]) $(id).addEventListener("change", () => {
  draw(Infinity);
  paint();
  if (field) address(field.value);
});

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
  download(`${fileName()}.svg`, "image/svg+xml", formulaSvg(result, { title: result.canonical, width: 2.2 * Number(weight.value) }));
});
inkml.addEventListener("click", () => {
  if (!result) return;
  // The capture profile of the site, with the canonical LaTeX as its truth.
  download(`${fileName()}.inkml`, "application/inkml+xml", inkmlDocument(result.strokes, escapeXml(result.canonical), "und"));
});
write.addEventListener("click", () => render());
replay.addEventListener("click", play);
for (const control of [hand, seed, variants, capitals]) control.addEventListener("change", () => render());
for (const control of [speed, nib]) control.addEventListener("change", () => field && address(field.value));
animate.addEventListener("change", () => {
  if (field) address(field.value);
  // Turning the animation off shows the whole formula at once.
  if (!animate.checked && canvas.dataset.playing) {
    cancelAnimationFrame(frameId);
    delete canvas.dataset.playing;
    draw(Infinity);
  }
});
weight.addEventListener("input", () => {
  set($("#weight-value"), () => t("formulas.weightValue", { factor: Number(weight.value).toFixed(1) }));
  if (field) address(field.value);
  if (!canvas.dataset.playing) draw(Infinity);
});
set($("#weight-value"), () => t("formulas.weightValue", { factor: Number(weight.value).toFixed(1) }));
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
