import { createFormulaPrompt } from "../formula-prompt.js";
import { createPad, padToolbar } from "../pad.js?v=gestures2";
import { createFormulaPad } from "../formula-pad.js";
import { createFullscreen } from "../demo/fullscreen.js";
import { writeCaptureZip } from "../demo/collection.mjs?v=5";
import { writingTimes } from "../writing-time.mjs";
import { createConsent, createSend } from "../consent.js";
import { createInputMethod } from "../input-method.js";
import { createWriterProfile } from "../writer-profile.js";
import { draw, drawRecord, newSeed, parseSeed, offered, categories, mixed } from "../draw.js";
import { sets, MULTILINE } from "./sets.js?v=3";
import { score, threshold, distance } from "./score.mjs";
import { createAdaptation } from "./adaptation.js?v=m811d";
import { MATHS, drawMaths, offeredMaths, scoreMaths, mathml, readable } from "./maths.mjs";
import { compactLatex, displayLatex } from "../math-display.mjs";
import { displayText } from "../locale-numbers.mjs";
import { writeMathZip, zipName } from "../capture/math-export.mjs?v=9";
import { inkmlButton, createReplayBar, scoreAgainst, scoreFormulaAgainst, errorKey } from "../inkml-open.js";
import { summarize as scoreLines } from "./lines-score.mjs";
import { fillIcons, setIcon, resultMark } from "../icons.js?v=inktools1";
import { createCursivePrompt, promptRows } from "../cursive-prompt.js";
import { createOneLine } from "../capture/one-line.mjs";
import { writeMultilineZip, promptsFor as linesFor, zipName as linesZipName } from "../capture/multiline-export.mjs?v=3";
import { createSession } from "./session.js?v=5";
import { writeSessionZip, sessionZipName } from "./session-export.mjs";
import { stepOf, stepPrompts, available as stepAvailable, mathsSetOf, pathDrawRecord, runSet, renderProgress, writtenSteps, STEPS } from "../path-steps.js?v=3";

// Evaluate recognition: write prompts drawn at random from the text prompt
// pools (../draw.js), let the demo model read each one with its reading
// type, then see the score, overall and per category. An optional step then
// adapts the model to the writer (./adaptation.js, formerly the Adapt page)
// and shows the readings before and after. Everything stays in this tab.
// Nothing is saved unless the writer downloads a ZIP, in the capture page's
// format, or chooses to keep a personal adapter. The "Math formulas" set
// (./maths.mjs) reads with the demo's Formula model instead, scores LaTeX
// tokens, has no adapt step and exports the maths capture format. The
// "Several lines" set (MULTILINE) shows the 8 dev texts of multiline-v1 in
// the run's language, on a pad with one writing line per text line, reads
// each with the worker's multi-line reader, scores it as `inkrec
// score-lines` does (./lines-score.mjs), has no adapt step and exports the
// multi-line capture format. Its test texts are never shown here.
// "Chain another set" keeps a finished run in "My session" (./session.js),
// saved in this browser until the writer removes it or clears the session.
// ?path=1 to ?path=7 writes one step of the contributor path
// (../path-steps.js): a reference list or a varied series, the step's ZIP, and "Next
// step" keeps the run in My session, then sets up the following step.
const get = id => document.getElementById(id);
const { t, set, number } = window.InkCommonsI18n;
// The buttons' line icons (../icons.js), next to their labels.
fillIcons();
const params = new URLSearchParams(location.search);
const local = params.has("local");
if (local) get("demo-link").search = "?local";
// ?adapt=1 (and the former /recognition/adapt/ page) opens the adapt step.
const adaptLinked = params.get("adapt") === "1";
get("adapt-intro").hidden = !adaptLinked;
const language = get("language");
const choice = get("set");
const size = get("size");
const licence = get("licence");
// My session (session.js), created below once the page's parts are ready.
let session = null;
// The finished run's score, its time and per-category breakdown.
let result, finishedAt, breakdown;
// The written samples of the finished run, for the adapt step.
const adaptation = createAdaptation({
  local,
  run: () => ({
    lang: running.lang,
    samples: samples().map((record, i) => ({ prompt: record.prompt, strokes: record.strokes,
      outputType: record.item.outputType, reading: result.rows[i].reading, language: record.item.language })),
  }),
  changed: exportState,
});
// The one-line notes (set below; the pad reports changes before that).
let oneLine = null;
const pad = createPad(get("pad"), changed);
// The prompt again in school cursive, on request (never recorded).
const formulaPrompt = createFormulaPrompt(document.querySelector(".formula-extras"));
const cursivePrompt = createCursivePrompt(get("cursive-toggle"), get("cursive-prompt"), { set });
// The Math formulas set writes on the demo's formula pad, taller, with its
// note under the toolbar.
const formulaPad = createFormulaPad(get("pad").closest(".sheet"), { after: get("pad-settings") });
// Full screen, for every set, with the demo's component (Fullscreen API or
// a fixed layout where it is missing): the prompt on top, the pad filling
// the space, the toolbar, "3 / 40" and "Your run", which can fold away.
// Leaving keeps the ink and the run; it can be entered again at any time.
const fullscreenButton = get("fullscreen");
const runToggle = get("run-toggle");
const runLabel = () => {
  const folded = get("session").classList.contains("run-folded");
  runToggle.setAttribute("aria-expanded", String(!folded));
  set(runToggle.querySelector(".label"), folded ? "evaluate.run.show" : "evaluate.run.hide");
  set(runToggle, folded ? "evaluate.run.show" : "evaluate.run.hide", "title");
  setIcon(runToggle, folded ? "run-show" : "run-hide");
};
const fullscreen = createFullscreen({
  target: get("session"),
  button: fullscreenButton,
  toolbar: get("pad-settings"),
  label: on => {
    const key = on ? "evaluate.fullscreen.exit" : "evaluate.fullscreen.enter";
    set(fullscreenButton.querySelector(".label"), key);
    set(fullscreenButton, key, "title");
    setIcon(fullscreenButton, on ? "fullscreen-exit" : "fullscreen-enter");
  },
  onChange(on) {
    runToggle.hidden = !on;
    get("session").classList.remove("run-folded");
    runLabel();
  },
});
// Prompts written on one line (words, sentences, the path's text steps;
// not formulas, not texts on several lines): a note when the prompt may
// not fit the pad, and one when the ink is on several rows. Nothing is
// recorded (../capture/one-line.mjs).
oneLine = createOneLine({ pad, canvas: get("pad"), fitNote: get("fit-note"), rowsNote: get("rows-note"),
  fullscreen, cleared: () => changed() });
runToggle.addEventListener("click", () => {
  get("session").classList.toggle("run-folded");
  runLabel();
});
const send = createSend(get("send"));
const consent = createConsent(get("consent"), exportState);
// How the writer writes: asked once at setup, summarised before the exports.
const input = createInputMethod(get("input-method"), () => {
  startState();
  exportState();
});
input.summary(get("input-summary"));
input.penHint(get("pen-mouse"));
// About the writer's handwriting (optional, ADR 0042): asked at setup,
// summarised before the exports, written in every ZIP and session.
const profile = createWriterProfile(get("writer-profile"));
profile.summary(get("writer-summary"));

// Deep links: ?lang=en|fr, ?set=<category>|mixed, ?size=10|20|40 and
// ?seed=<0…2³²−1> to draw the same prompts again. Invalid values are ignored.
const linked = { lang: params.get("lang"), set: params.get("set"), size: params.get("size"), seed: parseSeed(params.get("seed")) };
let chosen = false;
language.value = window.InkCommonsI18n.lang;
if (linked.lang === "en" || linked.lang === "fr") {
  language.value = linked.lang;
  chosen = true;
}
// set=math is accepted for the maths set too.
if (linked.set === "math") linked.set = MATHS;
if (sets[linked.set] && sets[linked.set].available !== false) choice.value = linked.set;
if (["10", "20", "40"].includes(linked.size)) size.value = linked.size;

// The contributor path step of ?path=N, when the site has its prompts.
let pathStep = stepOf(params.get("path"));
if (pathStep && !stepAvailable(pathStep.step)) pathStep = null;
// Preserve old path links. Series zero is a valid varied selection.
const pathMode = get("path-mode");
const longPath = () => pathMode.value === "long";
let series = pathStep ? parseSeed(params.get("series")) : null;
if (pathStep && params.get("length") === "long" && params.get("series") !== "fixed") {
  pathMode.value = "long";
  series ??= newSeed();
} else pathMode.value = series === null ? "fixed" : "varied";
function pathLink(step) {
  const link = new URLSearchParams({ lang: language.value });
  if (step) link.set("path", String(step));
  if (series !== null || !step) link.set("series", String(series ?? "fixed"));
  if (longPath()) link.set("length", "long");
  if (local) link.set("local", "");
  return (step ? "?" : "../path/?") + link;
}
// The step's banner: its title, the seven steps (those kept in My session
// marked as written) and the way back to the path.
function showPath() {
  const banner = get("path-banner");
  banner.hidden = !pathStep;
  pathMode.closest("label").hidden = !pathStep;
  get("path-refresh").hidden = series === null;
  // A step chooses its prompts: no set and no size to choose.
  choice.closest("label").hidden = size.closest("label").hidden = !!pathStep;
  if (!pathStep) return;
  set(get("hint"), "path.hint");
  get("path-back").href = pathLink(null);
  set(get("again"), series === null ? "path.again.fixed" : "path.again.varied");
  set(get("path-title"), () => t("path.banner.title", { step: pathStep.step, total: STEPS.length,
    title: t("path.step." + pathStep.key) }));
  renderProgress(get("path-progress"), { current: pathStep.step, written: writtenSteps(session?.current, series, language.value, longPath()),
    link: step => stepAvailable(step) ? pathLink(step) : null });
}

// One record per reached prompt: { prompt, item, strokes, reading, model,
// decoding } or { prompt, item, skipped }. item is the drawn pool prompt;
// model and decoding say how the worker read it.
let prompts = [];
let records = [];
let running = null;
let worker, ready = false, revision = 0, waiting = null;
const isMaths = () => running?.set === MATHS;
const isLines = () => running?.set === MULTILINE;
// The texts of the Several lines set: the dev prompts of `lang`, in list order.
const devLines = lang => linesFor(lang).filter(p => p.split === "dev");
// The worker loads one model: the maths module for the Math formulas set,
// the line model otherwise (`reader` in ../demo/worker.js).
const wanted = () => (pathStep ? pathStep.kind === "maths" : choice.value === MATHS) ? "formula" : "line";
let loaded = null;


function address() {
  if (pathStep) {
    history.replaceState(history.state, "", pathLink(pathStep.step) + location.hash);
    showPath();
    return;
  }
  const next = new URLSearchParams(location.search);
  next.set("lang", language.value);
  next.set("set", choice.value);
  // A set with a fixed count has no size to choose: no size in the link.
  if (fixedCount(choice.value, language.value) === null) next.set("size", size.value);
  else next.delete("size");
  // A changed choice draws new prompts.
  next.delete("seed");
  linked.seed = null;
  history.replaceState(history.state, "", location.pathname + "?" + next + location.hash);
}

const categoryName = category => t("evaluate.category." + category);
// Count, exact readings and CER (or token error rate) for a list of records.
const scoreOf = written => (isMaths() ? scoreMaths : score)(written.map(r => ({ truth: r.prompt, reading: r.reading })));
// The number of prompts of a set that always has the same ones (the dev
// texts of "Several lines"), or null when "How many" chooses it.
const fixedCount = (category, lang) => category === MULTILINE ? devLines(lang).length : null;

// "How many" shows the fixed count of such a set, disabled, with the reason
// as its description; the writer's choice comes back on another set.
let chosenSize = null;
function showSize(category, lang) {
  const count = fixedCount(category, lang);
  let fixed = size.querySelector("option[data-fixed]");
  if (count === null) {
    if (fixed) {
      fixed.remove();
      size.value = chosenSize;
    }
    size.disabled = false;
    size.removeAttribute("aria-disabled");
    size.removeAttribute("aria-describedby");
    get("size-fixed").hidden = true;
    return;
  }
  if (!fixed) {
    chosenSize = size.value;
    fixed = document.createElement("option");
    fixed.dataset.fixed = "";
    size.append(fixed);
  }
  fixed.value = fixed.textContent = String(count);
  size.value = fixed.value;
  size.disabled = true;
  size.setAttribute("aria-disabled", "true");
  size.setAttribute("aria-describedby", "size-fixed");
  const note = get("size-fixed");
  note.hidden = false;
  set(note, () => t("evaluate.size.fixed", { count }));
  // A deep link with a size keeps its seed but loses the size that doesn't apply.
  const link = new URLSearchParams(location.search);
  if (link.has("size")) {
    link.delete("size");
    history.replaceState(history.state, "", location.pathname + "?" + link + location.hash);
  }
}

function preview() {
  const category = choice.value, lang = language.value;
  if (pathStep) {
    const count = stepPrompts(pathStep.step, lang, series, longPath()).length;
    const key = series === null ? "path.preview" : longPath() ? "path.preview.long" : "path.preview.varied";
    set(get("preview"), () => t(key, { count }));
    get("maths-note").hidden = pathStep.kind !== "maths";
    get("lines-note").hidden = true;
    startState();
    return;
  }
  // Several lines: always the same dev texts, so "How many" shows their count.
  const lines = category === MULTILINE;
  showSize(category, lang);
  if (lines) set(get("preview"), () => t("evaluate.lines.preview", { count: devLines(lang).length }));
  else {
    const total = category === MATHS ? offeredMaths() :
      (category === mixed ? categories : [category]).reduce((n, c) => n + offered(c, lang).length, 0);
    set(get("preview"), () => t("evaluate.preview", { count: Number(size.value), total, category: categoryName(category) }));
  }
  // The maths model is a preview: say so before the run, and that it can't be adapted.
  get("maths-note").hidden = category !== MATHS;
  get("lines-note").hidden = !lines;
  startState();
}

// Start needs the model and the writer's answer to "How are you writing?".
function startState() {
  get("start").disabled = !ready || !!input.missing;
  set(get("start-hint"), ready ? input.missing : "");
}

// The demo's own worker, model and decoding. Reload it when the language changes.
function load() {
  ready = false;
  get("retry").hidden = true;
  set(get("model"), "evaluate.loading");
  preview();
  try {
    if (!worker) {
      worker = new Worker(new URL("../demo/worker.js?v=cases279", import.meta.url), { type: "module" });
      worker.onmessage = receive;
      worker.onerror = () => {
        worker.terminate();
        worker = null;
        unavailable();
      };
    }
    loaded = wanted();
    worker.postMessage({ local, language: language.value, reader: loaded });
  } catch {
    unavailable();
  }
}

function unavailable() {
  ready = false;
  set(get("model"), "evaluate.unavailable");
  get("retry").hidden = false;
  preview();
  if (waiting) {
    waiting = null;
    set(get("status"), "evaluate.error");
    changed();
  }
}

function receive({ data }) {
  if (data.ready === false) return unavailable();
  if (data.ready) {
    ready = true;
    set(get("model"), "evaluate.ready");
    preview();
    if (opened?.pending) readOpened();
    return;
  }
  if (opened && data.revision === opened.revision) return showOpened(data);
  if (!waiting || data.revision !== waiting.revision) return;
  const { prompt, item, strokes, guides, times, modelShown } = waiting;
  waiting = null;
  if (data.error) {
    set(get("status"), "evaluate.error");
    changed();
    return;
  }
  // A formula reading (maths result v1) keeps its top candidates: LaTeX, MathML and score.
  const formula = data.result.kind === "math";
  const candidates = formula ? data.result.candidates.slice(0, 5)
    .map(({ latex, mathml, score }) => ({ latex, mathml, score })) : undefined;
  // A multi-line reading: `text` joins the best reading of each line found
  // with "\n". Ink found as one line comes back as a plain line result.
  const multiline = item.category === MULTILINE;
  const reading = formula ? candidates[0]?.latex ?? "" :
    (multiline ? data.text : undefined) ?? data.result.candidates[0]?.text ?? "";
  const lines = !multiline ? undefined : data.lines ? data.lines.map(line => line.candidates[0]?.text ?? "") :
    reading ? [reading] : [];
  records.push({ prompt, item, strokes, guides, times, modelShown, reading, candidates, lines, model: data.model, decoding: data.decoding });
  // A test formula of a path step: its reading waits for the results, so
  // the ink is never rewritten after seeing it (no redo either).
  if (item.split === "test") {
    showLast(null);
    set(get("last"), "path.test.recorded");
  } else showLast(records.at(-1));
  next();
}

function changed() {
  // Every stroke so far, so a pen reaching the browser as a mouse is flagged at once.
  input.observe([...records.flatMap(r => r.strokes ?? []), ...pad.strokes]);
  const canEdit = pad.strokes.length > 0 && !pad.drawing && !waiting;
  get("undo").disabled = !pad.canUndo || !!waiting;
  document.getElementById("redo-ink").disabled = !pad.canRedo || !!waiting;
  // Clear also cancels a pending reading of this prompt.
  get("clear").disabled = !(pad.strokes.length > 0 && !pad.drawing);
  get("read").disabled = !canEdit || !ready;
  get("skip").disabled = pad.drawing || !!waiting;
  get("redo").disabled = !records.length || !!waiting || records.at(-1).item?.split === "test";
  get("finish").disabled = !!waiting;
  // Ink written during a reading would be cleared with the next prompt.
  get("pad").inert = !!waiting;
  oneLine?.check();
}

function showPrompt() {
  const index = records.length;
  if (index === prompts.length) return finish();
  set(get("position"), () => t("evaluate.position", { number: index + 1, total: prompts.length }));
  get("fs-progress").textContent = `${index + 1} / ${prompts.length}`;
  // A formula shows as MathML, with its LaTeX for assistive technology. A
  // text on several lines shows with its breaks above the pad.
  const shown = prompts[index].mathml && mathml(prompts[index].mathml, { lang: running.page, latex: prompts[index].latex, display: true });
  showLines(prompts[index].multiline);
  get("word").replaceChildren(prompts[index].multiline ? "" : shown || prompts[index].text);
  get("word").lang = prompts[index].language === "und" ? "und" : running.lang;
  formulaPrompt.show(prompts[index].latex, running.page);
  // Texts use the separate school cursive toggle.
  const text = prompts[index].multiline;
  cursivePrompt(isMaths() ? null : text ? promptRows(text) : [prompts[index].text], { lang: text ? text.language : get("word").lang, wrap: !!text?.free });
  oneLine.prompt(isMaths() || text ? "" : prompts[index].text);
  const skipped = records.filter(r => r.skipped).length;
  set(get("counts"), () => t("evaluate.counts", { read: records.length - skipped, skipped }));
  pad.reset();
  changed();
  get("task").focus();
}

// A text of the Several lines set with its breaks, indented rows indented,
// the free text as one paragraph; the pad grows to one writing line per
// text line and a spare one (five for the free text), as on the capture
// page. Without a text the pad is one line again.
function showLines(text) {
  const box = get("lines-prompt"), sheet = get("pad").closest(".sheet");
  box.hidden = !text;
  box.replaceChildren();
  get("lines-free").hidden = !text?.free;
  if (!text) {
    delete sheet.dataset.lines;
    sheet.style.removeProperty("--lines");
    return;
  }
  box.lang = text.language;
  for (const [i, row] of (text.free ? [text.truth] : text.lines).entries()) {
    const line = document.createElement("div");
    line.className = "prompt-line";
    if (text.indent.includes(i)) line.classList.add("indent");
    line.textContent = row;
    box.append(line);
  }
  box.classList.toggle("free", text.free);
  const count = text.free ? 5 : text.lines.length + 1;
  sheet.dataset.lines = String(count);
  sheet.style.setProperty("--lines", String(count));
}

function next() {
  set(get("status"), "");
  showPrompt();
}

function start() {
  if (input.missing) return;
  shareIn(false);
  inkmlReplay.close();
  get("inkml").hidden = true;
  // A linked seed draws the same prompts again; otherwise a new one.
  // `page`: the page language at start. Numbers and decimals show in it
  // (0,25 in French, 0.25 in English), and the truth is the prompt as shown.
  running = { lang: language.value, set: choice.value, size: Number(size.value), seed: linked.seed ?? newSeed(),
    page: window.InkCommonsI18n.lang === "fr" ? "fr" : "en" };
  linked.seed = null;
  if (pathStep) {
    // Freeze the selection for the entire run, including delayed exports.
    const maths = pathStep.kind === "maths";
    Object.assign(running, { path: pathStep.step, series, longPath: longPath(),
      set: maths ? MATHS : runSet(pathStep.step, series, longPath()),
      seed: series ?? 0, ...(maths ? { mathsSet: mathsSetOf(pathStep.step, series) } : {}) });
    prompts = stepPrompts(pathStep.step, running.lang, running.series, running.longPath).map(item => maths ?
      { ...item, latex: item.text, text: displayLatex(item.text, running.page) } :
      { ...item, text: displayText(item.text, running.page, item.language) });
    running.size = prompts.length;
  } else if (running.set === MULTILINE) {
    // The dev texts only, in list order, read as text. The truth is the
    // prompt's text with its line breaks.
    prompts = devLines(running.lang).map(p => ({ id: p.id, text: p.truth, multiline: p, category: MULTILINE,
      outputType: "text", language: running.lang }));
    running.size = prompts.length;
  } else {
    const drawn = running.set === MATHS ? drawMaths({ count: running.size, seed: running.seed }) :
      draw({ category: running.set, language: running.lang, count: running.size, seed: running.seed });
    prompts = drawn.map(item => item.outputType === "formula" ?
      { ...item, latex: item.text, text: displayLatex(item.text, running.page) } :
      { ...item, text: displayText(item.text, running.page, item.language) });
  }
  records = [];
  showLast(null);
  get("setup").hidden = true;
  get("results").hidden = true;
  session.show(false);
  // Formulas are written on the demo's formula pad (formula-pad.js).
  formulaPad.show(running.set === MATHS);
  toolbar.paper.mode = paperMode();
  get("session").hidden = false;
  next();
}

function read() {
  if (!pad.strokes.length || pad.drawing || waiting) return;
  // Keep a copy: the pad replaces its strokes on the next prompt.
  const strokes = pad.strokes.map(({ pointerType, points }) => ({ pointerType, points: points.slice() }));
  const item = prompts[records.length];
  // The guides under the ink, in its frame; on the formula pad too.
  // When it was written, UTC, for the export (first pen-down, last pen-up).
  waiting = { revision: ++revision, prompt: item.text, item, strokes, guides: pad.guides,
    times: writingTimes(strokes), ...(isMaths() ? { modelShown: formulaPrompt.shown } : {}) };
  set(get("status"), "evaluate.reading");
  changed();
  // Each prompt is read with its own type: text, number, alphanumeric, inline
  // maths or auto, or "formula" for the maths set (the demo's Formula model).
  // A text on several lines is split into lines, then each line is read.
  worker.postMessage({ revision, outputType: item.outputType, ...(item.multiline ? { multiline: true } : {}),
    strokes: strokes.map(s => s.points) });
}

function percent(value) {
  // French sets a thin no-break space before %, as in the page text.
  return number(value, { style: "percent", maximumFractionDigits: 1 }).replace("\u00a0%", "\u202f%");
}

// Count, exact readings and CER per category (topic for maths), in pool order.
function byCategory(written, scorer = scoreOf) {
  const breakdown = {};
  for (const category of [...new Set([...categories, ...written.map(r => r.item.category)])]) {
    const items = written.filter(r => r.item.category === category);
    if (!items.length) continue;
    const { count, exact, cer } = scorer(items);
    breakdown[category] = { count, exact, cer };
  }
  return breakdown;
}

function finish() {
  formulaPrompt.show(null);
  finishedAt = new Date().toISOString();
  const written = records.filter(r => !r.skipped);
  const maths = isMaths(), lines = isLines();
  // Several lines: the scores of `inkrec score-lines`, never below a bar.
  result = lines ? { ...scoreLines(written.map(r => ({ truth: r.prompt, free: r.item.multiline.free, reading: r.reading }))),
    count: written.length, low: false } : scoreOf(written);
  breakdown = lines ? {} : byCategory(written);
  fullscreen.exit();
  get("session").hidden = true;
  get("results").hidden = false;
  const skipped = records.length - written.length;
  get("table").hidden = lines || !records.length;
  get("lines-report").hidden = !lines || !records.length;
  get("lines-results").hidden = !lines;
  if (lines) reportLines(skipped);
  else reportPrompts(skipped);
  get("threshold").hidden = !result.count || maths || lines;
  get("maths-results").hidden = !maths;
  // Below the bar, the ways to help come first and open. Otherwise they stay folded.
  get("help").hidden = !result.count;
  // A path step is written to contribute: the export comes open.
  get("help").open = result.low || !!running.path;
  get("help").classList.toggle("low", result.low);
  set(get("help-lead"), result.low ? "evaluate.help.low" : "evaluate.help.good");
  set(get("export-error"), "");
  // The writer adapter (.icwa) only applies to the line model, one line at a
  // time: no adapt step for maths or for texts on several lines.
  get("adaptation").hidden = !result.count || maths || lines;
  get("adapt-maths").hidden = !maths;
  get("adapt-lines").hidden = !lines;
  get("adaptation").open = adaptLinked;
  if (!maths && !lines) adaptation.show();
  exportState();
  get("chain").disabled = !samples().length;
  // On the path, chaining keeps the step and goes on to the next one.
  const last = running.path === STEPS.length;
  get("keep-export").hidden = !last || !written.length;
  get("keep-more").hidden = series === null || !written.length;
  get("keep-more").disabled = false;
  get("again").classList.toggle("primary", get("keep-more").hidden);
  get("chain").classList.toggle("primary", !get("keep-more").hidden);
  if (running.path) set(get("export"), "path.export.single");
  // Elsewhere the markup keeps its own labels (their English is in the HTML).
  if (running.path) {
    set(get("chain").querySelector(".label"), last ? "path.chain.last" : "path.chain");
    set(get("chain-p"), last ? "path.chain.last.p" : "path.chain.p");
  }
  session.show(true, written.length ? sessionRun() : null);
  get("results-title").focus();
}

// The report of the Several lines set: lines found, exact line counts, the
// per-line CER and the CER with and without breaks, then each text with
// its lines expected and found and the reading with its breaks.
function reportLines(skipped) {
  set(get("summary"), !result.count ? "evaluate.none" : () => t("evaluate.lines.summary", {
    found: result.linesFound, expected: result.linesExpected, exact: result.countExact, counted: result.counted,
  }) + (skipped ? " " + t("evaluate.skipped", { skipped }) : ""));
  get("breakdown").replaceChildren();
  set(get("breakdown"), "");
  if (result.count) {
    const totals = document.createElement("ul");
    totals.className = "lines-totals";
    for (const [key, value] of [["evaluate.lines.cer.line", result.lineCer], ["evaluate.lines.cer.breaks", result.cerBreaks],
      ["evaluate.lines.cer.flat", result.cerNoBreaks]]) {
      const item = document.createElement("li");
      item.dataset.metric = key.split(".").pop();
      set(item, () => t(key, { cer: percent(value) }));
      totals.append(item);
    }
    get("breakdown").append(totals);
  }
  set(get("verdict"), "");
  get("verdict").classList.remove("low");
  set(get("seed"), "");
  const same = new URLSearchParams({ lang: running.lang, set: running.set });
  if (local) same.set("local", "");
  get("same").search = "?" + same;
  const body = get("lines-table").tBodies[0];
  body.replaceChildren();
  let row = 0;
  for (const [i, record] of records.entries()) {
    const tr = body.insertRow();
    const cells = Array.from({ length: 6 }, () => tr.insertCell());
    cells[0].textContent = number(i + 1);
    const text = record.item.multiline;
    const truth = document.createElement("bdi");
    truth.lang = running.lang;
    truth.className = "lines-text";
    truth.textContent = record.prompt;
    cells[1].append(truth);
    cells[2].className = cells[3].className = "count";
    cells[3].classList.add("found");
    if (text.free) set(cells[2], "evaluate.lines.free.count");
    else cells[2].textContent = number(text.lines.length);
    if (record.skipped) {
      tr.className = "skipped";
      set(cells[4], "evaluate.skippedRow");
      cells[3].textContent = cells[5].textContent = "–";
      continue;
    }
    const { found, expected, withBreaks } = result.rows[row++];
    cells[3].textContent = number(found);
    if (expected !== null && found !== expected) tr.classList.add("count-differs");
    const shown = document.createElement(withBreaks.errors ? "mark" : "bdi");
    shown.lang = running.lang;
    shown.dir = "auto";
    shown.className = "lines-text";
    if (record.reading) shown.textContent = record.lines.join("\n");
    else set(shown, "evaluate.nothing");
    cells[4].append(sign(!withBreaks.errors), shown);
    if (withBreaks.errors) tr.classList.add("differs");
    cells[5].textContent = number(withBreaks.errors);
  }
}

// The report of the other sets: exact readings and CER (token error rate
// for maths), per category, and each prompt with its reading.
function reportPrompts(skipped) {
  const maths = isMaths();
  set(get("summary"), !result.count ? "evaluate.none" : () => t(maths ? "evaluate.maths.summary" : "evaluate.summary", {
    exact: result.exact, count: result.count, cer: percent(result.cer),
  }) + (skipped ? " " + t("evaluate.skipped", { skipped }) : "") +
    // A reading with the other decimal separator counts apart.
    (result.separatorFree !== result.exact ? " " + t("evaluate.separator", { loose: result.separatorFree, count: result.count }) : ""));
  set(get("verdict"), !result.count ? "" : () => t(result.low ? "evaluate.low" : "evaluate.good") +
    (result.count < 10 ? " " + t("evaluate.few") : ""));
  get("verdict").classList.toggle("low", result.low);
  get("breakdown").replaceChildren();
  set(get("breakdown"), !result.count ? "" : () => Object.entries(breakdown)
    .map(([category, { exact, count }]) => t("evaluate.breakdown", { category: categoryName(category), exact, count }))
    .join(" · "));
  set(get("seed"), running.path ? "" : () => t("evaluate.seed", { seed: running.seed }));
  const same = running.path ? new URLSearchParams({ lang: running.lang, path: running.path }) :
    new URLSearchParams({ lang: running.lang, set: running.set, size: running.size, seed: running.seed });
  if (running.path && running.series !== null) same.set("series", String(running.series));
  if (running.longPath) same.set("length", "long");
  if (!running.path && fixedCount(running.set, running.lang) !== null) same.delete("size");
  if (local) same.set("local", "");
  get("same").search = "?" + same;
  const body = get("table").tBodies[0];
  body.replaceChildren();
  let row = 0;
  for (const [i, record] of records.entries()) {
    const tr = body.insertRow();
    const cells = [number(i + 1), "", "", "", ""].map(text => {
      const cell = tr.insertCell();
      cell.textContent = text;
      return cell;
    });
    cells.shift();
    set(cells[0], () => categoryName(record.item.category));
    cells[0].className = "category";
    const truth = document.createElement("bdi");
    truth.lang = record.item.language === "und" ? "und" : running.lang;
    truth.textContent = record.prompt;
    cells[1].append(maths ? formula(record.item.mathml, record.prompt, false, { prompt: record.item.latex }) : truth);
    if (record.skipped) {
      tr.className = "skipped";
      set(cells[2], "evaluate.skippedRow");
      cells[3].textContent = "–";
      continue;
    }
    const { reading, edits, exact } = result.rows[row++];
    if (maths) {
      cells[2].append(sign(exact), formula(record.candidates?.[0]?.mathml, reading, !exact), candidates(record.candidates));
      if (!exact) tr.className = "differs";
      cells[3].textContent = number(edits);
      continue;
    }
    const shown = document.createElement(exact ? "bdi" : "mark");
    shown.lang = truth.lang;
    shown.dir = "auto";
    if (reading) shown.textContent = reading;
    else set(shown, "evaluate.nothing");
    cells[2].append(sign(exact), shown);
    if (!exact) tr.className = "differs";
    cells[3].textContent = number(edits);
  }
  set(get("col-errors"), maths ? "evaluate.maths.col.errors" : "evaluate.col.errors");
}

function samples() {
  return records.filter(r => !r.skipped);
}

// "Your run": the last prompt and what the model read. A maths prompt
// shows both sides rendered as MathML, inline, with the LaTeX on hover.
let lastShown = null;
function showLast(record) {
  lastShown = record;
  const last = get("last");
  set(last, "");
  if (!record) return;
  const nothing = () => t("evaluate.nothing");
  // A check or a cross first, then the reading.
  const shownSign = sign(exactOf(record));
  // A text on several lines: how many lines were found, then each line read.
  if (record.lines) {
    const label = document.createElement("span");
    set(label, () => t("evaluate.lines.last", { count: record.lines.length }));
    const lines = document.createElement("span");
    lines.className = "lines-text";
    lines.lang = running.lang;
    if (record.reading) lines.textContent = record.lines.join("\n");
    else set(lines, "evaluate.nothing");
    last.replaceChildren(shownSign, label, " ", lines);
    return;
  }
  if (!record.candidates) {
    const sentence = document.createElement("span");
    set(sentence, () => t("evaluate.last", { prompt: record.prompt, reading: record.reading || nothing() }));
    last.replaceChildren(shownSign, sentence);
    return;
  }
  // Split the sentence around its two slots, so the formulas go in as elements.
  const mark = "\u0001";
  const parts = t("evaluate.last.maths", { prompt: `${mark}p${mark}`, reading: `${mark}r${mark}` }).split(mark);
  last.replaceChildren(shownSign, ...parts.map(part =>
    part === "p" ? formula(record.item.mathml, record.prompt, false, { code: false }) :
      part === "r" ? (record.reading ? formula(record.candidates[0]?.mathml, record.reading, false, { code: false }) : nothing()) :
        part));
}
window.addEventListener("inkcommons-language", () => {
  if (lastShown?.candidates) showLast(lastShown);
});

// A discreet mark before a reading: a check when it is exact (the same
// text, the same LaTeX tokens for maths, the same lines and breaks for a
// text on several lines), a cross otherwise. Named for screen readers.
function sign(exact) {
  return resultMark(exact, exact ? "evaluate.mark.ok" : "evaluate.mark.error");
}

// Whether one reading is exact, as the results table will score it.
function exactOf(record) {
  if (record.lines) {
    return !scoreLines([{ truth: record.prompt, free: record.item.multiline.free, reading: record.reading }]).rows[0].withBreaks.errors;
  }
  return (record.candidates ? scoreMaths : score)([{ truth: record.prompt, reading: record.reading }]).rows[0].exact;
}

// A formula as MathML, as on the demo, with its LaTeX on hover and, in the
// tables, under it; marked when it differs. A prompt passes its canonical
// LaTeX (`prompt`): it shows in the run's page language. A reading that cannot be
// rendered (unbalanced, or no MathML) shows its tokens in monospace with an
// "unreadable" note. Never throws.
function formula(source, latex, differs = false, { code: withCode = true, prompt } = {}) {
  const box = document.createElement(differs ? "mark" : "span");
  box.className = "formula-reading";
  let math = null;
  try {
    math = latex && readable(latex) ?
      mathml(source, prompt === undefined ? {} : { lang: running.page, latex: prompt }) : null;
  } catch { /* Shown as tokens below. */ }
  const code = document.createElement("code");
  if (latex) code.textContent = latex;
  else set(code, "evaluate.nothing");
  if (math) {
    if (!math.hasAttribute("alttext")) math.setAttribute("alttext", compactLatex(latex));
    box.title = latex;
    box.append(math);
    if (withCode) box.append(code);
  } else if (latex) {
    box.classList.add("unreadable");
    const note = document.createElement("span");
    note.className = "formula-note";
    set(note, "evaluate.maths.unreadable");
    box.append(code, note);
  } else box.append(code);
  return box;
}

// The top candidates of a formula reading, folded, each with its score.
function candidates(list = []) {
  const details = document.createElement("details");
  details.className = "formula-candidates";
  details.hidden = list.length < 2;
  const summary = document.createElement("summary");
  set(summary, () => t("evaluate.maths.candidates", { count: list.length }));
  const items = document.createElement("ol");
  for (const candidate of list) {
    const item = document.createElement("li");
    const score = document.createElement("span");
    score.className = "formula-score";
    set(score, () => number(candidate.score, { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
    item.append(formula(candidate.mathml, candidate.latex), score);
    items.append(item);
  }
  details.append(summary, items);
  return details;
}

// The same samples with what the model read, and a summary of the run, so
// that runs can be compared across model versions. Both are optional in the format.
function readSamples() {
  return textSamples(samples(), result.rows, running.page, i => adaptation.reading(i));
}
// The written samples of a text run, for writeCaptureZip: `rows` are their
// scores, `page` the page language, `adaptedOf(i)` the reading after
// adaptation of sample i, if any.
function textSamples(written, rows, page, adaptedOf) {
  return written.map(({ prompt, item, strokes, guides, times, model, decoding }, i) => {
    const { reading, edits } = rows[i];
    const length = [...prompt.normalize("NFC")].length;
    const sample = { prompt, text: prompt, strokes, guides, lang: page, ...times, promptId: item.id, category: item.category, outputType: item.outputType,
      reading: { text: reading, errors: edits, cer: length ? edits / length : 0, model, outputType: item.outputType,
        decoding } };
    // After the adapt step: what the adapted model read, the adapter's
    // SHA-256 (never the .icwa itself) and whether this sample trained it.
    const adapted = adaptedOf(i);
    if (adapted) {
      const text = adapted.text.normalize("NFC"), errors = distance(text, prompt.normalize("NFC"));
      sample.adaptedReading = { text, errors, cer: length ? errors / length : 0, model: adapted.model,
        outputType: item.outputType, decoding: adapted.decoding, adapter: adapted.adapter, split: adapted.split };
    }
    return sample;
  });
}
function run() {
  return runSummary(finishedAt, running.set, records.length - result.count, result, breakdown);
}
function runSummary(at, set, skipped, scored, categories) {
  return { at, set, count: scored.count, skipped, exact: scored.exact, cer: scored.cer, threshold: { ...threshold },
    low: scored.low, categories };
}

// The written samples of a maths run, for writeMathZip (the maths capture
// format, on the Evaluate page's own list, split eval-extra). Each keeps what
// the maths model read, as LaTeX tokens with its token errors, model and
// decoding (LaTeX prior on or off).
function mathsSamples(written, rows, page) {
  return written.map(({ item, strokes, guides, times, modelShown, model, decoding }, i) => {
    const { reading, edits, exact } = rows[i];
    const truth = rows[i].truth.split(" ").length;
    return { prompt: item.id, strokes, guides, modelShown, lang: page, ...times, confirmed: true, ...(model && decoding ? {
      reading: { latex: reading, errors: edits, ter: edits / truth, exact, model, outputType: "formula", decoding } } : {}) };
  });
}

// The written samples of a Several lines run, for writeMultilineZip. Each
// keeps what the model read: the lines joined by "\n", the model and its
// decoding. Intake recomputes the scores.
function linesSamples(written) {
  return written.map(({ item, strokes, guides, times, reading, model, decoding }) => ({ prompt: item.id, confirmed: true,
    strokes, guides, ...times, ...(model && decoding ? { reading: { text: reading, model, decoding } } : {}) }));
}
// The drawn run: pool, hash, seed and every drawn prompt id, skipped ones included.
const drawn = () => running.path ? pathDrawRecord(running.path, prompts, running.series) :
  drawRecord({ category: running.set, seed: running.seed }, prompts);

// Same rule as Capture: credit and uses from consent.js. A contribution
// (evaluation ticked) also needs the CC BY 4.0 licence, written to the ZIP.
function exportHint() {
  const { uses } = consent.contributor();
  return input.missing || (consent.missing ? "consent.missing" :
    uses.evaluation && !licence.checked ? "evaluate.licence.needed" : "");
}
function exportState() {
  const hint = exportHint();
  set(get("export-hint"), hint);
  get("export").disabled = !!hint || !samples().length;
  sessionExportState();
  // Say whether the ZIP will hold the readings after adaptation, or that a
  // maths ZIP is in the maths capture format, without readings.
  set(get("export-adapted"), isMaths() ? "evaluate.maths.zip" : isLines() ? "evaluate.lines.zip" :
    result && adaptation.reading(0) ? "evaluate.contribute.adapted" : "");
  // A changed choice means a new ZIP: export again before sending.
  send.hide();
}

// My session's export: the same hint, and at least one run.
function sessionExportState() {
  const hint = exportHint();
  set(get("session-export-hint"), hint);
  get("session-export-button").disabled = !!hint || !session?.current?.runs.length;
}

let downloadURL;
function download(blob, name) {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  downloadURL = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadURL;
  link.download = name;
  link.click();
}

// Drawn prompts follow the run's language: its capture list is that language.
const list = () => running.lang;

// The finished run as My session keeps it: what its own export needs, minus
// the contributor, licence, device and input method, asked at export. Each
// written sample keeps its ink, guides, times, reading, model and decoding,
// and its reading after adaptation when there is one. Skipped prompts keep
// no ink: only their number, and the drawn ids in `draw`.
function sessionRun() {
  const maths = isMaths(), lines = isLines();
  return {
    kind: maths ? "maths" : lines ? "multiline" : "text",
    set: running.set, lang: running.lang, page: running.page, size: running.size, seed: running.seed,
    // A path step: its number, and for formulas the list they export to.
    ...(running.path ? { path: running.path } : {}), ...(running.mathsSet ? { mathsSet: running.mathsSet } : {}),
    ...(running.series != null ? { series: running.series } : {}), ...(running.longPath ? { longPath: true } : {}),
    finishedAt, list: maths ? "eval" : list(), draw: maths || lines ? null : drawn(),
    skipped: records.length - samples().length,
    samples: samples().map(({ prompt, item, strokes, guides, times, modelShown, reading, candidates, lines: read, model, decoding }, i) => {
      const adapted = maths || lines ? null : adaptation.reading(i);
      return { prompt, item, strokes, guides, times, reading, model, decoding,
        ...(candidates ? { candidates, modelShown } : {}), ...(read ? { lines: read } : {}), ...(adapted ? { adapted } : {}) };
    }),
  };
}

// A kept run's score line, as its results screen words it.
function sessionSummary(run) {
  const written = run.samples;
  if (run.set === MULTILINE) {
    const sum = scoreLines(written.map(r => ({ truth: r.prompt, free: r.item.multiline.free, reading: r.reading })));
    return [t("evaluate.lines.summary", { found: sum.linesFound, expected: sum.linesExpected, exact: sum.countExact, counted: sum.counted }),
      t("evaluate.lines.cer.line", { cer: percent(sum.lineCer) }), t("evaluate.lines.cer.breaks", { cer: percent(sum.cerBreaks) }),
      t("evaluate.lines.cer.flat", { cer: percent(sum.cerNoBreaks) })].join(" · ");
  }
  const maths = run.set === MATHS;
  const { exact, count, cer } = (maths ? scoreMaths : score)(written.map(r => ({ truth: r.prompt, reading: r.reading })));
  return t(maths ? "evaluate.maths.summary" : "evaluate.summary", { exact, count, cer: percent(cer) });
}

session = createSession({
  panel: get("my-session"), title: get("my-session-title"), total: get("session-total"), runs: get("session-runs"),
  message: get("session-message"), undo: get("session-undo"), clear: get("session-clear"), dialog: get("session-confirm"),
  question: get("session-question"), confirm: get("session-ok"), cancel: get("session-cancel"),
  exporter: get("session-export"),
}, {
  keepLabel: () => get("chain").querySelector(".label").textContent,
  setName: run => run.path ? t("path.banner.title", { step: run.path, total: STEPS.length,
    title: t("path.step." + STEPS.find(s => s.step === run.path).key) }) :
    choice.querySelector(`option[value="${run.set}"]`)?.textContent ?? run.set,
  languageName: lang => language.querySelector(`option[value="${lang}"]`)?.textContent ?? lang,
  // A formula shows as MathML in the run's page language, its LaTeX on hover.
  prompt(sample, run) {
    if (run.set !== MATHS || !sample.item.mathml) return null;
    try {
      const math = mathml(sample.item.mathml, { lang: run.page, latex: sample.item.latex });
      if (!math.hasAttribute("alttext")) math.setAttribute("alttext", compactLatex(sample.prompt));
      const box = document.createElement("span");
      box.className = "formula-reading";
      box.title = sample.prompt;
      box.append(math);
      return box;
    } catch {
      return null;
    }
  },
  summary: sessionSummary,
  exact: exactOf,
  sign,
  reading: sample => sample.lines ? sample.lines.join("\n") : sample.reading,
  // Shown again: whether there is a run to export. Changed: a session ZIP
  // already written is out of date, so the e-mail step goes.
  rendered: () => {
    sessionExportState();
    // The path banner marks the steps kept in My session.
    if (pathStep) showPath();
  },
  changed: () => {
    if (get("send").closest("#my-session")) send.hide();
  },
});
const restored = session.restore();
showPath();

get("export").addEventListener("click", () => {
  set(get("export-error"), "");
  consent.clearError();
  try {
    const contributor = consent.contributor();
    if (isMaths()) {
      const written = mathsSamples(samples(), result.rows, running.page);
      const mathsSet = running.mathsSet ?? "eval", file = zipName(mathsSet, running.path ?? null);
      download(writeMathZip({ set: mathsSet, device: input.device(), input: input.value(), contributor,
        licenceAccepted: licence.checked, writer: profile.value(), samples: written }), file);
      send.show({ kind: running.path ? "path step " + running.path : "evaluate maths", file, count: written.length, contributor, licenceAccepted: licence.checked });
      return;
    }
    if (isLines()) {
      const written = linesSamples(samples());
      download(writeMultilineZip({ language: running.lang, device: input.device(), input: input.value(), contributor,
        licenceAccepted: licence.checked, writer: profile.value(), samples: written }), linesZipName);
      send.show({ kind: "evaluate multiline", file: linesZipName, count: written.length, contributor, licenceAccepted: licence.checked });
      return;
    }
    const written = readSamples();
    download(writeCaptureZip({ list: list(), device: input.device(), input: input.value(), draw: drawn(), contributor,
      licenceAccepted: licence.checked, writer: profile.value(), run: run(), samples: written }), "inkcommons-evaluate.zip");
    send.show({ kind: running.path ? "path step " + running.path : "evaluate " + running.set, file: "inkcommons-evaluate.zip", count: written.length, contributor,
      licenceAccepted: licence.checked });
  } catch (error) {
    if (!input.rejected(error) && !consent.rejected(error)) set(get("export-error"), "evaluate.zip");
  }
});

// My session's export: every kept run, each written by its own export as
// above, in one session ZIP (session-export.mjs), with the answers given
// once: credit, uses, licence and input method. The current answer to "How
// are you writing?" applies to every run.
const SESSION_KINDS = { text: "words", maths: "math", multiline: "multiline" };
function sessionRunZip(run, shared) {
  const scoredBy = scorer => scorer(run.samples.map(r => ({ truth: r.prompt, reading: r.reading })));
  if (run.kind === "maths") {
    return writeMathZip({ set: run.mathsSet ?? "eval", ...shared, samples: mathsSamples(run.samples, scoredBy(scoreMaths).rows, run.page) });
  }
  if (run.kind === "multiline") return writeMultilineZip({ language: run.lang, ...shared, samples: linesSamples(run.samples) });
  const scored = scoredBy(score);
  const categoriesOf = written => byCategory(written, items => score(items.map(r => ({ truth: r.prompt, reading: r.reading }))));
  return writeCaptureZip({ list: run.list, ...shared, draw: run.draw,
    run: runSummary(run.finishedAt, run.set, run.skipped, scored, categoriesOf(run.samples)),
    samples: textSamples(run.samples, scored.rows, run.page, i => run.samples[i].adapted) });
}

get("session-export-button").addEventListener("click", async () => {
  const current = session.current;
  set(get("session-export-error"), "");
  consent.clearError();
  if (!current?.runs.length) return;
  try {
    const contributor = consent.contributor();
    const shared = { device: input.device(), input: input.value(), contributor, licenceAccepted: licence.checked,
      writer: profile.value() };
    const runs = current.runs.map(run => ({ kind: SESSION_KINDS[run.kind], removed: run.removed, zip: sessionRunZip(run, shared) }));
    download(await writeSessionZip({ session: current.session, removed: current.removed, runs }), sessionZipName);
    send.show({ kind: "evaluate session", file: sessionZipName, count: current.runs.reduce((n, run) => n + run.samples.length, 0),
      contributor, licenceAccepted: licence.checked });
  } catch (error) {
    if (!input.rejected(error) && !consent.rejected(error)) set(get("session-export-error"), "evaluate.session.zip");
  }
});

// The consent, licence and e-mail blocks serve both exports: under the
// results for the run, in My session at setup. Each moves back to its
// place, kept by a marker, when a run starts.
const shareable = ["consent", "licence-field", "send"].map(id => {
  const element = get(id), marker = document.createComment(id);
  element.before(marker);
  return { element, marker };
});
function shareIn(sessionPanel) {
  for (const { element, marker } of shareable) {
    if (sessionPanel) get(element.id === "send" ? "session-send-slot" : "session-consent-slot").append(element);
    else marker.after(element);
  }
  session.exporting(sessionPanel);
}
shareIn(true);

// Back to setup for another run: the finished run is cleared from the tab.
function setupAgain() {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  downloadURL = null;
  records = [];
  result = null;
  running = null;
  licence.checked = false;
  consent.reset();
  adaptation.stop();
  // The answer to "How are you writing?" stays for the session.
  input.home();
  profile.home();
  get("results").hidden = true;
  get("setup").hidden = false;
  set(get("path-status"), "");
  get("inkml").hidden = false;
  showLines(null);
  pad.reset();
  preview();
  shareIn(true);
  session.show(true);
  (pathStep ? get("path-title") : choice).focus();
}
function tryAgain() {
  if (series !== null) {
    series = (series + 1) >>> 0;
    address();
  }
  setupAgain();
}
get("again").addEventListener("click", tryAgain);
get("keep-more").addEventListener("click", () => {
  if (!running || series === null || !samples().length) return;
  session.add(sessionRun());
  tryAgain();
});
// A shortcut from the last step or the path overview. Use the same export
// form, including its input, optional profile and consent checks. Keep the
// session in this tab even when the browser cannot persist it.
const exporter = get("session-export");
const adultNotice = get("setup").querySelector(".adults");
function prepareSessionZip() {
  get("setup").hidden = get("inkml").hidden = get("hint").hidden = true;
  get("session-back").hidden = false;
  get("session-runs").before(exporter);
  get("session-consent-slot").before(adultNotice, get("input-method"), get("writer-profile"));
  get("my-session-title").focus();
}
get("session-back").addEventListener("click", () => {
  get("session-back").hidden = true;
  get("session-clear").before(exporter);
  get("privacy").nextElementSibling.after(adultNotice);
  get("hint").hidden = false;
  const url = new URL(location.href);
  url.searchParams.delete("export");
  history.replaceState(history.state, "", url);
  setupAgain();
  if (!worker) load();
});
get("keep-export").addEventListener("click", () => {
  if (!running || !samples().length) return;
  session.add(sessionRun());
  setupAgain();
  prepareSessionZip();
});
// Chain another set: keep the finished run in My session, then set up the next.
// On the path: keep the step, then set up the next step, or after the last
// one go back to the path.
get("chain").addEventListener("click", () => {
  if (!running || !samples().length) return;
  session.add(sessionRun());
  const step = running?.path;
  if (step) {
    const next = STEPS.find(s => s.step > step && stepAvailable(s.step));
    if (!next) {
      // Every save has finished before the path page reads the session.
      get("chain").disabled = get("again").disabled = get("keep-export").disabled = get("keep-more").disabled = true;
      session.saved().then(saved => {
        if (saved) return location.assign(pathLink(null));
        get("again").disabled = get("keep-export").disabled = false;
        setupAgain();
        prepareSessionZip();
      });
      return;
    }
    pathStep = next;
    address();
    if (wanted() !== loaded) load();
  }
  setupAgain();
});

get("start").addEventListener("click", start);
get("read").addEventListener("click", read);
get("skip").addEventListener("click", () => {
  const item = prompts[records.length];
  records.push({ prompt: item.text, item, skipped: true });
  showLast(null);
  next();
});
get("redo").addEventListener("click", () => {
  records.pop();
  showLast(null);
  next();
});
get("finish").addEventListener("click", finish);
// Undo stroke, Clear and the guide size, as on every pad page (Ctrl+Z or Cmd+Z undoes).
// Clear drops this prompt's ink and any reading still pending for it.
// Evaluate is free writing: the Paper control (paper.js) remembers a paper
// per Read-as type, shared with the demo. Each set has one: the Read-as type
// its prompts are mostly read with, "auto" for the mixed set.
const PAPER_MODES = { "path-letters": "text", "path-digits": "number", "path-words": "text", "path-units": "alphanumeric", multiline: "text", maths: "formula", numbers: "number", symbols: "alphanumeric", letters: "text", words: "text", sentences: "text" };
const paperMode = () => (running && PAPER_MODES[running.path && !isMaths() ? runSet(running.path) : running.set]) || "auto";
const toolbar = padToolbar(pad, {
  undo: get("undo"), clear: get("clear"), link: true, paper: "auto", settings: get("pad-settings"),
  onClear() {
    if (waiting) {
      waiting = null;
      revision++;
      set(get("status"), "");
    }
    pad.reset();
  },
});
get("retry").addEventListener("click", load);
licence.addEventListener("change", exportState);

// These controls live in setup. A running or saved step keeps its own selection.
pathMode.addEventListener("change", () => {
  series = pathMode.value === "fixed" ? null : series ?? newSeed();
  set(get("path-status"), "");
  address();
  preview();
});
get("path-refresh").addEventListener("click", () => {
  series = (series + 1) >>> 0;
  address();
  preview();
  set(get("path-status"), "path.selection.updated");
});
language.addEventListener("change", () => {
  chosen = true;
  address();
  load();
});
for (const select of [choice, size]) {
  select.addEventListener("change", () => {
    // "How many" first shows the set's count or the writer's choice again.
    preview();
    address();
    // Switching between formulas and lines loads the other model.
    if (wanted() !== loaded) load();
  });
}
// The language follows the interface until the writer picks one.
window.addEventListener("inkcommons-language", () => {
  const lang = window.InkCommonsI18n.lang;
  if (chosen || get("setup").hidden || language.value === lang) return;
  language.value = lang;
  if (pathStep) address();
  load();
});
if (params.get("export") === "session") {
  // A saved session is sufficient. No recognition worker or model download.
  restored.then(() => {
    if (session.current?.runs.length) return prepareSessionZip();
    get("session-empty").hidden = false;
    load();
  });
} else load();

// Read a saved InkML file: open it from this device (never uploaded), show
// it on its own pad, replay it, read it with the demo's worker, on several
// lines when it has them, and score the reading against its truth
// annotation. Its readings use negative revisions, apart from the run's.
const inkmlPad = createPad(get("inkml-pad"), () => {});
const inkmlReplay = createReplayBar(get("inkml-replay"), inkmlPad);
let opened = null, openedCount = 0;
function readOpened() {
  opened.pending = !ready || !worker;
  if (opened.pending) return;
  // A formula goes to the maths module (as the Math formulas set), text to
  // the line reader on several lines.
  worker.postMessage({ revision: opened.revision, strokes: inkmlPad.strokes.map(s => s.points),
    ...(opened.formula ? { outputType: "formula" } : { outputType: "auto", multiline: true }) });
}
function showOpened(data) {
  const math = !data.error && data.result?.kind === "math";
  const text = data.error ? "" : math ? data.result.candidates[0]?.latex ?? "" :
    data.text ?? data.result.candidates[0]?.text ?? "";
  get("inkml-reading").textContent = text || t("evaluate.nothing");
  get("inkml-reading").lang = math ? "und" : opened.language || language.value;
  get("inkml-reading").classList.toggle("inkml-latex", math);
  const count = data.lines?.length ?? 1;
  set(get("inkml-lines"), count > 1 ? () => t("evaluate.inkml.lines", { count }) : "");
  get("inkml-view").dataset.lines = String(count);
  if (!opened.truth) return;
  if (opened.formula) {
    const { errors, length, ter, exact } = scoreFormulaAgainst(opened.truth, math ? text : "");
    set(get("truth-score"), () => exact ? t("inkml.exact") : t("inkml.score.formula", { errors, length, ter: percent(ter) }));
    return;
  }
  const { errors, length, cer, exact } = scoreAgainst(opened.truth, text);
  set(get("truth-score"), () => exact ? t("inkml.exact") : t("inkml.score", { errors, length, cer: percent(cer) }));
}
const truthTitle = get("truth").querySelector("h3"), truthNote = get("truth").querySelector(".inkml-note");
for (const element of [truthTitle, truthNote]) element.removeAttribute("data-i18n");
inkmlButton(get("open-inkml"), {
  drop: [get("inkml")],
  onOpen(ink, name) {
    opened = { revision: -(++openedCount), truth: ink.truth, language: ink.language, formula: ink.formula };
    set(truthTitle, ink.formula ? "inkml.truth.formula" : "inkml.truth");
    set(truthNote, ink.formula ? "inkml.truth.formula.note" : "inkml.truth.note");
    get("truth-text").classList.toggle("inkml-latex", ink.formula);
    get("inkml-view").hidden = false;
    delete get("inkml-view").dataset.lines;
    inkmlPad.reset(ink.strokes, ink.frame);
    set(get("inkml-status"), () => t("inkml.opened", { name: name || t("inkml.pasted"), strokes: ink.strokes.length }) +
      (ink.timed ? "" : " " + t("inkml.untimed")));
    set(get("inkml-reading"), "evaluate.inkml.reading.wait");
    set(get("inkml-lines"), "");
    get("truth").hidden = !ink.truth;
    get("truth-text").textContent = ink.truth;
    get("truth-text").lang = ink.formula ? "und" : ink.language || language.value;
    set(get("truth-score"), "");
    inkmlReplay.open();
    readOpened();
  },
  onError(code) {
    set(get("inkml-status"), errorKey(code));
  },
});
