import { createPad, padToolbar } from "../pad.js";
import { lists } from "../prompts.js";
import { writeCaptureZip } from "../demo/collection.mjs?v=5";
import { writingTimes } from "../writing-time.mjs";
import { createConsent, createSend } from "../consent.js";
import { createInputMethod } from "../input-method.js";
import { createWriterProfile } from "../writer-profile.js";
import { draw, drawRecord, newSeed, parseSeed, offered, categories, mixed } from "../draw.js";
import { writeMathZip, publishable, sets, zipName } from "./math-export.mjs?v=9";
import { writeMultilineZip, promptsFor, zipName as linesZipName } from "./multiline-export.mjs?v=3";
import { writeLineZip, promptsFor as heldoutFor, zipName as heldoutZipName } from "./line-export.mjs";
import { mathml, displayLatex, compactLatex } from "../math-display.mjs";
import { displayText } from "../locale-numbers.mjs";
import { fillIcons, setIcon } from "../icons.js";
import { createFullscreen } from "../demo/fullscreen.js";
import { createCursivePrompt, promptRows } from "../cursive-prompt.js";
import { chosen as chosenSize, choose, xHeightOf, X_HEIGHT } from "../guides.js";
import { paperOf } from "../paper.js";
import { fit, countRows } from "./one-line.mjs";

const get = id => document.getElementById(id);
const { t, set } = window.InkCommonsI18n;
// The buttons' line icons (../icons.js), next to their labels.
fillIcons();
const list = get("list");
const custom = get("custom");
const reference = get("reference");
const shown = get("shown");
const licence = get("licence");
const formulaSet = get("set");
const drawLanguage = get("draw-language");
const size = get("size");
const send = createSend(get("send"));
const heldoutSplit = get("heldout-split");
const consent = createConsent(get("consent"), exportState);
// How the writer writes: asked once at setup, summarised before the export.
const input = createInputMethod(get("input-method"), () => {
  startState();
  exportState();
});
input.summary(get("input-summary"));
input.penHint(get("pen-mouse"));
// About the writer's handwriting (optional, ADR 0042): asked at setup,
// summarised before the export, written in every ZIP.
const profile = createWriterProfile(get("writer-profile"));
profile.summary(get("writer-summary"));

// The current one-line prompt (see checkFit), or "".
let oneLineText = "";
const pad = createPad(get("pad"), changed);
// The prompt again in school cursive, on request (never recorded).
const cursivePrompt = createCursivePrompt(get("cursive-toggle"), get("cursive-prompt"), { set });
// Full screen, as on Evaluate: the prompt, pad, actions and settings fill
// the screen, the session panel waits. The pad keeps its ink and its frame
// (pad.js), so the recorded points and guides do not depend on it.
const fullscreenButton = get("fullscreen");
const fullscreen = createFullscreen({
  target: get("session"),
  button: fullscreenButton,
  toolbar: get("pad-settings"),
  label: on => {
    const key = on ? "capture.fullscreen.exit" : "capture.fullscreen.enter";
    set(fullscreenButton.querySelector(".label"), key);
    set(fullscreenButton, key, "title");
    setIcon(fullscreenButton, on ? "fullscreen-exit" : "fullscreen-enter");
  },
});
let prompts = [];
let index = 0;
const samples = [];
let downloadURL;
// Maths formulas (M8.14) are chosen at start and stay for the whole session.
let maths = false;
let formulas = [];
let mathSet = 2;
// Texts on several lines (multiline-v1), in the page language at start.
let lines = false;
let texts = [];
// Held-out lines (line-heldout-v1): one French line per sample, from the
// prompts of one split, chosen at start. Read like the multi-line texts:
// confirmed one by one, no reading.
let heldout = false;
let lineTexts = [];
let lineSplit = "dev";
// Formulas, texts and held-out lines are confirmed with the "as shown" check.
const checked = () => maths || lines || heldout;
// A run drawn from the text prompt pools (../draw.js): its record and the drawn
// prompts, or null for the fixed lists.
let drawn = null;
// The page language when the session started: prompts show in it.
let sessionLang = "en";
const isDraw = value => value === mixed || categories.includes(value);
// The page language as a prompt language: French or English.
const pageLang = () => window.InkCommonsI18n.lang === "fr" ? "fr" : "en";
// The prompt list follows the interface language until the writer picks one.
let chosen = false;
list.value = window.InkCommonsI18n.lang;
// ?list=math (or fr, en, custom) preselects a prompt list, as linked from the
// demo's Formula type. Invalid values are ignored.
const linkedList = new URLSearchParams(location.search).get("list");
if ([...list.options].some(option => option.value === linkedList)) {
  list.value = linkedList;
  chosen = true;
}
// ?lang=en|fr, ?size=10|20|40 and ?seed=<0…2³²−1> draw the same prompts again.
const params = new URLSearchParams(location.search);
if (["10", "20", "40"].includes(params.get("size"))) size.value = params.get("size");
let linkedSeed = parseSeed(params.get("seed"));
drawLanguage.value = [...drawLanguage.options].some(o => o.value === params.get("lang")) ?
  params.get("lang") : window.InkCommonsI18n.lang;
// ?set=1 to ?set=5 opens maths mode on that formula set. Set 5, the maths
// diagnostic list, can be written one step of the writing path at a time:
// &step=5 (simple formulas), 6 (structured) or 7 (mathematical sentences).
const deepSet = params.get("set");
if (["1", "2", "3", "4", "5"].includes(deepSet)) {
  list.value = "math";
  formulaSet.value = deepSet;
  chosen = true;
}
let mathStep = deepSet === "5" && ["5", "6", "7"].includes(params.get("step")) ? Number(params.get("step")) : null;
/** The prompts of a formula set, of one step only when one was chosen. */
const setPrompts = set => sets[set].prompts.filter(p => mathStep === null || Number(set) !== 5 || p.step === mathStep);
// ?set=multiline opens the « Plusieurs lignes » mode.
if (deepSet === "multiline") {
  list.value = "multiline";
  chosen = true;
}
// ?set=line-heldout opens the held-out lines on the dev prompts,
// &split=test on the test prompts.
if (deepSet === "line-heldout") {
  list.value = "line-heldout";
  heldoutSplit.value = params.get("split") === "test" ? "test" : "dev";
  chosen = true;
}

// Keep references on a single TSV line and reject characters outside XML 1.0.
const invalid = /[\u0000-\u001f\ud800-\udfff￾￿]/u;

let setupError = "";
function preview() {
  const pasted = list.value === "custom";
  const math = list.value === "math";
  const multiline = list.value === "multiline";
  const lineList = list.value === "line-heldout";
  const drawing = isDraw(list.value);
  get("paste").hidden = !pasted;
  get("math-note").hidden = !math;
  get("lines-note").hidden = !multiline;
  get("heldout-note").hidden = !lineList;
  get("draw-options").hidden = !drawing;
  if (drawing) {
    const category = list.value, lang = drawLanguage.value;
    const total = (category === mixed ? categories : [category]).reduce((n, c) => n + offered(c, lang).length, 0);
    setupError = "";
    set(get("preview"), () => t("capture.drawn", { count: Number(size.value), total,
      category: t("capture.category." + category) }));
    startState();
    return;
  }
  prompts = pasted ? custom.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean) :
    math ? setPrompts(formulaSet.value).map(f => f.id) :
    multiline ? promptsFor(pageLang()).map(p => p.id) :
    lineList ? heldoutFor(heldoutSplit.value).map(p => p.id) : lists[list.value];
  const count = prompts.length;
  const error = prompts.some(word => invalid.test(word)) ? "capture.invalid" :
    count > 65532 ? "capture.long" : "";
  setupError = error || (count ? "" : "none");
  startState();
  if (math) {
    set(get("preview"), () => t("capture.formulas", { count }));
    return;
  }
  if (multiline) {
    set(get("preview"), () => t("capture.texts", { count }));
    return;
  }
  if (lineList) {
    set(get("preview"), () => t("capture.heldout.count", { count, split: t("capture.heldout.split." + heldoutSplit.value) }));
    return;
  }
  const first = prompts.slice(0, 5).join(" · ");
  const more = count > 5 ? " …" : "";
  set(get("preview"), error || (first && (() => `${t("capture.words", { count })} · ${first}${more}`)));
}

// Starting needs a valid list and the writer's answer to "How are you writing?".
function startState() {
  get("start").disabled = !!setupError || !!input.missing;
  set(get("start-hint"), input.missing);
}

function changed() {
  // Every stroke so far, so a pen reaching the browser as a mouse is flagged at once.
  input.observe([...samples.flatMap(s => s.strokes), ...pad.strokes]);
  const canEdit = pad.strokes.length > 0 && !pad.drawing;
  const error = checked() ? "" : invalid.test(reference.value) ? "capture.invalid" :
    !reference.value.trim() && canEdit ? "capture.empty" : "";
  set(get("error"), error);
  get("undo").disabled = get("clear").disabled = !canEdit;
  get("confirm").disabled = !canEdit || !!error || (checked() && !shown.checked);
  get("skip").disabled = pad.drawing;
  checkRows();
}

// Credit and uses live in ../consent.js. A named credit needs a name.
// The input method (../input-method.js) must be confirmed before any export.
// A ZIP is publishable only with CC BY 4.0 and evaluation. For words, any use
// needs the licence: no contribution leaves without it (ADR 0025).
function exportState() {
  const { uses } = consent.contributor();
  const unlicensed = !checked() && uses.evaluation && !licence.checked;
  const missing = input.missing || (consent.missing ? "consent.missing" : unlicensed ? "capture.licence.needed" :
    checked() && !publishable(consent.contributor(), licence.checked) ?
      (lines || heldout ? "capture.lines.personal" : "capture.math.personal") : "");
  set(get("export-hint"), samples.length ? missing : "");
  get("export").disabled = !samples.length || !!input.missing || consent.missing || unlicensed;
  // A changed choice or a new word means a new ZIP: export again before sending.
  send.hide();
}

// The licence box words its grant for words, formulas or texts, and the
// check next to Confirm for formulas or texts.
function licenceMode() {
  for (const el of document.querySelectorAll(".words-only")) el.hidden = checked();
  for (const el of document.querySelectorAll(".math-only")) el.hidden = !maths;
  for (const el of document.querySelectorAll(".lines-only")) el.hidden = !lines && !heldout;
}

// A text on several lines, as shown: one line per row, indented rows
// indented; a free text as one paragraph, its breaks left to the writer.
// The pad has one spare writing line, five for a free text.
function showText(text) {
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
  const rows = text.free ? [text.truth] : text.lines;
  for (const [i, row] of rows.entries()) {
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

// The handwritten version of a formula (inkcommons-cursive, school
// conventions), folded at each prompt and never remembered. Opening it
// marks the sample (model_shown). A formula the engine cannot write has no
// such option.
const model = { shown: false, formula: null };
get("formula-model").addEventListener("toggle", () => {
  if (!get("formula-model").open) return;
  model.shown = true;
});
async function showModel(formula) {
  const box = get("formula-model");
  box.open = false;
  box.hidden = true;
  model.shown = false;
  model.formula = formula;
  get("formula-model-ink").replaceChildren();
  if (!formula) return;
  const svg = await handwritten(displayLatex(formula.latex, sessionLang)).catch(() => null);
  if (model.formula !== formula || !svg) return;
  get("formula-model-ink").innerHTML = svg;
  box.hidden = false;
}
let cursive = null;
async function handwritten(latex) {
  // The page allows no fetch: the engine comes as a module (no network).
  cursive ??= import("../../cursive/formulas/formula-ink.js").then(async ink => ({ ink, engine: await ink.loadFormulaEngine({ module: true }) }));
  const { ink, engine } = await cursive;
  const written = ink.writeFormula(engine, latex, { seed: 7, hand: ink.HANDS.indexOf("ecole") });
  if (written.error) return null;
  return ink.formulaSvg(ink.placeInk(written.strokes, { size: 36 }), { colour: "currentColor", width: 2 });
}

// One-line prompts (held-out lines, words, drawn and custom prompts; not
// formulas, not texts on several lines) must be written on one row: a
// second row from the left margin is read as one line and fails. Before
// writing, warn when the prompt may not fit at this size and offer a
// smaller size or full screen; after writing, warn when the ink is on
// several rows. Only a notice: nothing is recorded.
const padCanvas = get("pad"), padSheet = padCanvas.closest(".sheet");
// The pad's spacing (the size setting) and lowercase height, as pad.guides.
function sizes() {
  const paper = paperOf(padSheet);
  const spacing = paper ? paper.spacing : Math.max(8, chosenSize() ?? xHeightOf(padCanvas));
  return { spacing, xHeight: paper?.kind === "seyes" ? spacing / 4 : spacing };
}
function checkFit() {
  const note = get("fit-note");
  if (!oneLineText || !padCanvas.clientWidth) {
    note.hidden = true;
    return;
  }
  const { spacing, xHeight } = sizes();
  // After the margin, less one lowercase height at the right edge.
  const usable = padCanvas.clientWidth - (paperOf(padSheet)?.start ?? 0) - xHeight;
  const result = fit(oneLineText, xHeight, usable);
  note.hidden = result.fits;
  // The size that fits, on the size setting's steps, if the setting goes that low.
  const target = Math.floor(spacing * result.fitting / xHeight / X_HEIGHT.step) * X_HEIGHT.step;
  get("fit-smaller").hidden = target < X_HEIGHT.min;
  get("fit-smaller").dataset.size = String(target);
  get("fit-fullscreen").hidden = fullscreen.active;
}
get("fit-smaller").addEventListener("click", () => {
  choose(Number(get("fit-smaller").dataset.size));
  checkFit();
});
get("fit-fullscreen").addEventListener("click", () => fullscreen.enter());
new ResizeObserver(checkFit).observe(padCanvas);
get("pad-settings").addEventListener("change", () => requestAnimationFrame(checkFit));
function checkRows() {
  const guides = !pad.drawing && pad.strokes.length && oneLineText ? pad.guides : null;
  get("rows-note").hidden = !guides || countRows(pad.strokes, guides.xHeight) < 2;
}
get("rows-redo").addEventListener("click", () => {
  pad.reset();
  changed();
  padCanvas.focus();
});

function showPrompt() {
  const done = index === prompts.length;
  // The list is done: back to the page, where the export is.
  if (done) fullscreen.exit();
  get("editor").hidden = done;
  const position = { number: index + 1, total: prompts.length };
  const key = maths ? "capture.math.position" : lines || heldout ? "capture.lines.position" : drawn ? "capture.drawn.position" : "capture.position";
  set(get("position"), done ? "" : () => t(key, position));
  const formula = maths && !done ? formulas[index] : null;
  get("formula").hidden = !formula;
  // The formula as shown in the page language, set in the maths font, with
  // its LaTeX as text alternative; the code itself stays folded.
  const lang = sessionLang;
  const math = formula && mathml(formula.mathml, { lang, latex: formula.latex, display: true });
  get("formula-math").replaceChildren(...(math ? [math] : []));
  get("formula-latex").textContent = formula ? compactLatex(displayLatex(formula.latex, lang)) : "";
  showModel(formula);
  const text = lines && !done ? texts[index] : null;
  const line = heldout && !done ? lineTexts[index] : null;
  get("shown-free").hidden = !text?.free;
  get("shown-lines").hidden = !line && (!text || text.free);
  showText(text);
  shown.checked = false;
  // Words, held-out lines and texts; formulas keep their own handwritten version.
  oneLineText = done || maths || lines ? "" : line ? line.text : prompts[index] ?? "";
  checkFit();
  cursivePrompt(done || maths ? null : text ? promptRows(text) : [line ? line.text : prompts[index]],
    { lang: text ? text.language : line ? "fr" : "", wrap: !!text?.free });
  if (done) set(get("word"), "capture.complete");
  else {
    set(get("word"), null);
    // A held-out line shows as the heading's text, like a word.
    get("word").textContent = line ? line.text : maths || lines ? "" : prompts[index];
  }
  get("word").lang = done ? window.InkCommonsI18n.lang : drawn ? (drawn.items[index].language === "und" ? "und" : drawn.language) :
    ["custom", "math"].includes(list.value) ? "und" : lines ? sessionLang : heldout ? "fr" : list.value;
  reference.value = checked() ? "" : prompts[index] ?? "";
  pad.reset();
  const counts = { confirmed: samples.length, skipped: index - samples.length };
  set(get("counts"), () => t("capture.counts", counts));
  exportState();
  get("task").focus();
}

list.addEventListener("change", () => {
  chosen = true;
  preview();
});
window.addEventListener("inkcommons-language", () => {
  const lang = window.InkCommonsI18n.lang;
  if (!get("setup").hidden && !chosen && list.value !== lang) {
    list.value = lang;
    preview();
  }
  if (get("word").textContent && get("editor").hidden) get("word").lang = lang;
});
custom.addEventListener("input", preview);
heldoutSplit.addEventListener("change", preview);
// Choosing a set by hand writes all of it.
formulaSet.addEventListener("change", () => { mathStep = null; preview(); });
for (const select of [drawLanguage, size]) {
  select.addEventListener("change", () => {
    linkedSeed = null;
    preview();
  });
}
preview();
get("start").addEventListener("click", () => {
  if (input.missing) return;
  // A linked seed draws the same prompts again; otherwise a new one.
  drawn = null;
  // Prompts show in the page language at start (numbers, decimal comma),
  // and every sample records it: a later language switch changes nothing.
  sessionLang = pageLang();
  if (isDraw(list.value)) {
    const run = { category: list.value, language: drawLanguage.value, count: Number(size.value),
      seed: linkedSeed ?? newSeed() };
    linkedSeed = null;
    const items = draw(run);
    drawn = { ...run, items, record: drawRecord(run, items) };
    // Numbers shown to everyone (language "und") follow the page language:
    // 3,14 in French, 3.14 in English (locale-numbers.mjs).
    prompts = items.map(p => displayText(p.text, sessionLang, p.language));
  }
  maths = list.value === "math";
  mathSet = Number(formulaSet.value);
  formulas = setPrompts(mathSet);
  lines = list.value === "multiline";
  texts = lines ? promptsFor(sessionLang) : [];
  if (lines) prompts = texts.map(p => p.id);
  heldout = list.value === "line-heldout";
  lineSplit = heldoutSplit.value;
  lineTexts = heldout ? heldoutFor(lineSplit) : [];
  if (heldout) prompts = lineTexts.map(p => p.id);
  get("reference-field").hidden = checked();
  get("shown-field").hidden = !checked();
  licenceMode();
  get("setup").hidden = true;
  get("session").hidden = false;
  showPrompt();
});
// Undo stroke, Clear, the Paper control and the guide size, as on every pad
// page (Ctrl+Z or Cmd+Z undoes). The capture pages remember their own paper
// ("capture"); by default the writing lines, the fixed guides of the earlier
// series. Each sample records the paper it was written on in its guides.
padToolbar(pad, { undo: get("undo"), clear: get("clear"), link: true, paper: "capture", settings: get("pad-settings") });
reference.addEventListener("input", changed);
shown.addEventListener("change", changed);
licence.addEventListener("change", exportState);
get("skip").addEventListener("click", () => {
  index++;
  showPrompt();
});
get("confirm").addEventListener("click", () => {
  const item = drawn?.items[index];
  // The guides under the ink, in its coordinates, for normalisation and analysis.
  const guides = pad.guides;
  // The page language the prompt was shown in, and for formulas whether the
  // writer opened the handwritten version.
  const lang = sessionLang;
  // When it was written, UTC: first pen-down and last pen-up.
  const times = writingTimes(pad.strokes);
  samples.push(maths ? { prompt: prompts[index], confirmed: shown.checked, strokes: pad.strokes, guides, lang,
    modelShown: model.shown, ...times } :
    lines || heldout ? { prompt: prompts[index], confirmed: shown.checked, strokes: pad.strokes, guides, ...times } :
    { prompt: prompts[index], text: reference.value, strokes: pad.strokes, guides, lang, ...times,
      ...(item && { promptId: item.id, category: item.category, outputType: item.outputType }) });
  index++;
  showPrompt();
});

function revokeDownload() {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  downloadURL = null;
}

get("export").addEventListener("click", () => {
  revokeDownload();
  set(get("export-error"), "");
  consent.clearError();
  try {
    const device = input.device(), contributor = consent.contributor(), method = input.value(), writer = profile.value();
    // A drawn run is captured in its language, with the record of the draw.
    downloadURL = URL.createObjectURL(maths ?
      writeMathZip({ set: mathSet, device, input: method, contributor, licenceAccepted: licence.checked, writer, samples }) :
      lines ? writeMultilineZip({ language: sessionLang, device, input: method, contributor,
        licenceAccepted: licence.checked, writer, samples }) :
      heldout ? writeLineZip({ split: lineSplit, device, input: method, contributor,
        licenceAccepted: licence.checked, writer, samples }) :
      writeCaptureZip({ list: drawn ? drawn.language : list.value, device, input: method, draw: drawn?.record,
        contributor, licenceAccepted: licence.checked, writer, samples }));
    const link = document.createElement("a");
    link.href = downloadURL;
    link.download = maths ? zipName(mathSet, mathStep) : lines ? linesZipName : heldout ? heldoutZipName : "inkcommons-capture.zip";
    link.click();
    send.show({ kind: maths ? "maths" : lines ? "multiline" : heldout ? "line-heldout " + lineSplit : "words", file: link.download, count: samples.length, contributor,
      licenceAccepted: licence.checked });
  } catch (error) {
    if (!input.rejected(error) && !consent.rejected(error)) set(get("export-error"), "capture.zip");
  }
});

get("delete").addEventListener("click", () => {
  if (!window.confirm(t("capture.delete"))) return;
  revokeDownload();
  samples.length = 0;
  index = 0;
  maths = false;
  lines = false;
  texts = [];
  heldout = false;
  lineTexts = [];
  heldoutSplit.value = "dev";
  fullscreen.exit();
  oneLineText = "";
  checkFit();
  showText(null);
  cursivePrompt(null);
  get("shown-lines").hidden = get("shown-free").hidden = true;
  custom.value = "";
  reference.value = "";
  shown.checked = false;
  licence.checked = false;
  get("formula").hidden = true;
  get("formula-math").innerHTML = "";
  get("formula-latex").textContent = "";
  get("reference-field").hidden = false;
  get("shown-field").hidden = true;
  licenceMode();
  set(get("word"), "");
  chosen = false;
  list.value = window.InkCommonsI18n.lang;
  formulaSet.value = "2";
  mathStep = null;
  drawn = null;
  drawLanguage.value = window.InkCommonsI18n.lang;
  get("session").hidden = true;
  pad.reset();
  get("setup").hidden = false;
  set(get("position"), "");
  set(get("counts"), "");
  consent.reset();
  input.reset();
  set(get("export-error"), "");
  preview();
  list.focus();
});
