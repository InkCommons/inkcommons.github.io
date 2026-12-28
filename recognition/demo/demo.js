import { createSuggestions } from "./suggestions.js?v=2";
import { createExplorer } from "./explorer.js";
import { formulaAddress, linkedFormula } from "../../cursive/formulas/address.mjs";
import { createPad, padToolbar } from "../pad.js?v=insert1";
// Readings show as on Evaluate and the capture pages (safe MathML, ⩽ ⩾).
import { mathml } from "../math-display.mjs";
import { createFormulaPad } from "../formula-pad.js";
import { createPlayer } from "../school/player.js";
import { inkmlDocument } from "./collection.mjs?v=edits1";
import { createDebugView } from "./debug.js?v=fusion1";
import { createFullscreen } from "./fullscreen.js";
import { createFormulaEditor } from "./formula-edit.js?v=3";
import { createEditMode } from "./edit-mode.js?v=replace1";
import { linkedSettings, trackLink } from "./link.js";
import { inkmlButton, createReplayBar, scoreAgainst, scoreFormulaAgainst, errorKey } from "../inkml-open.js?v=edits1";
import { fillIcons, setIcon } from "../icons.js?v=inktools1";

// The buttons' line icons (../icons.js), next to their labels.
fillIcons();

const local = new URLSearchParams(location.search).has("local");
if (local) document.querySelector("#adapt").search = "?adapt=1&local";
// Edit mode follows every change of the pad's ink (set once it exists).
let syncEdit = () => {};
const pad = createPad(document.querySelector("#pad"), changed, { movable: true });
// A deep link overrides the saved language, output type and debug mode.
const deepLink = linkedSettings(document.querySelector("#output-type"));
// Debug mode only adds a view: turning it on or off reads the ink again.
const debugView = createDebugView({
  pad, canvas: document.querySelector("#pad"), onToggle: () => changed(), linked: deepLink.debug,
});
const sample = document.querySelector("#sample");
const clear = document.querySelector("#clear");
const saveInk = document.querySelector("#save-ink");
const copyInk = document.querySelector("#copy-ink");
const copyStatus = document.querySelector("#ink-copy-status");
const copyXml = document.querySelector("#ink-copy-xml");
let copyAttempt = 0;
const undo = document.querySelector("#undo");
const recognise = document.querySelector("#recognise");
const retry = document.querySelector("#retry");
const message = document.querySelector("#message");
const list = document.querySelector("#candidates");
const language = document.querySelector("#language");
const outputType = document.querySelector("#output-type");
const confirm = document.querySelector("#confirm");
const reference = document.querySelector("#reference");
const results = document.querySelector("#results");
const suggestions = createSuggestions();
const replay = document.querySelector("#replay");
const input = document.querySelector("#input");
const alignment = document.querySelector("#alignment");
const playInk = document.querySelector("#play-ink");
const ownReplay = document.querySelector(".own-replay");
const player = createPlayer(document.querySelector(".school"), highlight);
const formulaNote = document.querySelector("#formula-note");
const formulaReader = document.querySelector("#formula-reader");
const equations = document.querySelector("#formula-equations");
const readerUsed = document.querySelector("#formula-reader-used");
// Each formula answer names the reader that produced it.
function showReaderUsed(reader) {
  readerUsed.hidden = reader !== "279" && reader !== "classic";
  set(readerUsed, readerUsed.hidden ? "" : "demo.reader.used." + reader);
}
// The classic reader is the default. Preview reader 279 is used only when
// the user chose it, which the link keeps (reader=279).
formulaReader.value = new URLSearchParams(location.search).get("reader") === "279" ? "279" : "classic";
function showReaderNote() {
  document.querySelector("#formula-current-note").hidden = formulaReader.value !== "279";
  document.querySelector("#formula-classic-note").hidden = formulaReader.value !== "classic";
}
showReaderNote();
formulaReader.addEventListener("change", () => {
  const url = new URL(location.href);
  url.searchParams.set("reader", formulaReader.value);
  history.replaceState(history.state, "", url);
  showReaderNote();
  changed();
});
const sheet = document.querySelector("#input .sheet");
const formulaBest = document.querySelector("#formula-best");
const formulaMath = document.querySelector("#formula-math");
const formulaLatex = document.querySelector("#formula-latex");
const formulaReplay = document.querySelector("#formula-replay");
const linesBest = document.querySelector("#lines-best");
const linesText = document.querySelector("#lines-text");
const truthBlock = document.querySelector("#truth");
const truthText = document.querySelector("#truth-text");
const truthScore = document.querySelector("#truth-score");
const inkmlStatus = document.querySelector("#inkml-status");
// Formula reads with the separate maths module (M8.15b), not the line model.
const isFormula = () => outputType.value === "formula";
const { t, set, number } = window.InkCommonsI18n;
// The recognition language picks the model's language model. It follows the
// interface language until the visitor chooses one for this tab session.
const languageKey = "inkcommons-recognition-language";
let chosen = false;
language.value = window.InkCommonsI18n.lang;
try {
  const saved = sessionStorage.getItem(languageKey);
  if (saved === "en" || saved === "fr") {
    language.value = saved;
    chosen = true;
  }
} catch { /* Storage may be disabled. */ }
if (deepLink.lang) {
  language.value = deepLink.lang;
  chosen = true;
}
if (deepLink.type) outputType.value = deepLink.type;

// The Formula type writes on the shared formula pad (formula-pad.js).
const formulaPad = createFormulaPad(sheet, { after: formulaNote });
// Full screen (Formula only): the pad and the readings fill the screen, with
// the pad's toolbar: Undo, Clear, the Paper control and its size, Recognise.
const fullscreenButton = document.querySelector("#fullscreen");
const fullscreen = createFullscreen({
  target: document.querySelector(".demo"),
  button: fullscreenButton,
  toolbar: document.querySelector("#pad-settings"),
  label: on => {
    const key = on ? "demo.fullscreen.exit" : "demo.fullscreen.enter";
    set(fullscreenButton.querySelector(".label"), key);
    set(fullscreenButton, key, "title");
    setIcon(fullscreenButton, on ? "fullscreen-exit" : "fullscreen-enter");
  },
});
// MathField round trip (Formula only): a reading goes into a MathLive field,
// and "Rewrite in cursive" writes the edited formula back on the pad.
const formulaEdit = document.querySelector("#formula-edit");
const formulaEditor = createFormulaEditor({
  pad, panel: formulaEdit, box: document.querySelector("#formula-field"), rewrite: document.querySelector("#rewrite"),
  modes: [...document.querySelectorAll('input[name="rewrite-mode"]')], status: document.querySelector("#formula-roundtrip"),
});
// Edit mode (Formula only, ADR 0036 of InkCommons Recognition): a
// scratch-out deletes the symbols of the best reading under it, a caret or
// a bar between symbols opens an insertion point. The gestures resolve
// against the reading on screen (`editBasis`): its symbols, relations and
// the strokes that were read. After an edit, the MathField follows the best
// reading until the mode is turned off.
let editBasis = null, following = false;
const editMode = createEditMode({
  pad, button: document.querySelector("#edit-mode"), status: document.querySelector("#edit-status"),
  marker: document.querySelector("#insert-marker"),
  reading: () => editBasis,
  onEdit() {
    following = true;
    if (!pad.strokes.length) formulaEditor.follow("");
  },
  onChange(on) {
    if (!on) following = false;
  },
});
syncEdit = () => editMode.sync();
function showFormulaPad() {
  if (!isFormula()) formulaEdit.hidden = true;
  document.querySelector("#edit-mode").hidden = !isFormula();
  if (!isFormula()) editMode.set(false);
  document.querySelector("#formula-reader-settings").hidden = fullscreenButton.hidden = !isFormula();
  formulaNote.hidden = !isFormula();
  if (!isFormula()) fullscreen.exit();
  formulaPad.show(isFormula());
}
showFormulaPad();

set(document.querySelector("#pad-title"), "demo.ink");

let worker, timer, result;
// The replay bar of an opened InkML file (set below).
let replayBar;
let ready = false;
let revision = 0;

// Pass a dictionary key, or "" for no message.
function show(key, snapshot, readingMethod, extra) {
  showReaderUsed(null);
  equations.hidden = true;
  equations.replaceChildren();
  const preferred = snapshot?.kind === "math" && formulaEditor.preferred(snapshot.candidates);
  suggestions(snapshot, preferred ? [preferred] : extra);
  if (!replay.hidden) closeReplay();
  result = snapshot;
  editSelection.hidden = !isFormula();
  editSelection.disabled = !pad.selection || !snapshot?.candidates?.[0]?.latex;
  const method = document.querySelector("#reading-method");
  method.hidden = !readingMethod;
  method.dataset.method = readingMethod ?? "";
  set(method, readingMethod ? "demo.method." + readingMethod : "");
  const candidates = result?.candidates ?? [];
  linesBest.hidden = true;
  showTruth(result);
  if (result?.kind === "math") return showFormula(key, candidates, preferred);
  formulaBest.hidden = true;
  formulaReplay.removeAttribute("href");
  if (result?.lines) return showLines(key, result.lines, result.text);
  confirm.hidden = !candidates.length;
  reference.value = candidates[0]?.text ?? "";
  set(message, key);
  document.querySelector("#score").hidden = !candidates.length;
  document.querySelector("#explanation").hidden = !candidates.length;
  list.replaceChildren();
  for (const candidate of candidates) {
    const row = document.createElement("li");
    const word = document.createElement("bdi");
    word.lang = language.value;
    word.textContent = candidate.text;
    const score = document.createElement("span");
    set(score, () => number(candidate.score, { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
    row.append(word, score);
    list.append(row);
  }
}

// Several text lines (M5.2b): the text with its line breaks, then each
// line's candidates. The model gesture is for one word, so it is off here.
function showLines(key, lines, text) {
  confirm.hidden = true;
  reference.value = "";
  set(message, key);
  document.querySelector("#score").hidden = false;
  document.querySelector("#explanation").hidden = false;
  linesBest.hidden = false;
  linesText.textContent = text;
  linesText.lang = language.value;
  list.replaceChildren();
  lines.forEach(({ candidates }, i) => {
    const group = document.createElement("li");
    group.className = "line-group";
    const title = document.createElement("span");
    title.className = "line-title";
    set(title, () => t("lines.line", { number: i + 1 }));
    const inner = document.createElement("ol");
    for (const candidate of candidates) {
      const row = document.createElement("li");
      const word = document.createElement("bdi");
      word.lang = language.value;
      word.textContent = candidate.text;
      const score = document.createElement("span");
      set(score, () => number(candidate.score, { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
      row.append(word, score);
      inner.append(row);
    }
    group.append(title, inner);
    list.append(group);
  });
}

// The expected text of an opened InkML file, and the reading's score
// against it. A formula (truthFormula) shows its LaTeX and is scored on
// LaTeX tokens, as on the Evaluate page; a text on characters.
let truth = "", truthFormula = false;
const truthTitle = truthBlock.querySelector("h3"), truthNote = truthBlock.querySelector(".inkml-note");
for (const element of [truthTitle, truthNote]) element.removeAttribute("data-i18n");
const percent = rate => number(rate, { style: "percent", maximumFractionDigits: 1 }).replace("\u00a0%", "\u202f%");
function showTruth(snapshot) {
  truthBlock.hidden = !truth;
  truthText.textContent = truth;
  truthText.lang = truthFormula ? "und" : language.value;
  truthText.classList.toggle("inkml-latex", truthFormula);
  set(truthTitle, truthFormula ? "inkml.truth.formula" : "inkml.truth");
  set(truthNote, truthFormula ? "inkml.truth.formula.note" : "inkml.truth.note");
  const math = snapshot?.kind === "math";
  const reading = math ? snapshot.candidates?.[0]?.latex : snapshot?.text ?? snapshot?.candidates?.[0]?.text;
  if ((isFormula() && pad.selection) || !truth || reading == null || math !== truthFormula) {
    set(truthScore, "");
    return;
  }
  if (math) {
    const { errors, length, ter, exact } = scoreFormulaAgainst(truth, reading);
    set(truthScore, () => exact ? t("inkml.exact") : t("inkml.score.formula", { errors, length, ter: percent(ter) }));
    return;
  }
  const { errors, length, cer, exact } = scoreAgainst(truth, reading);
  set(truthScore, () => exact ? t("inkml.exact") : t("inkml.score", { errors, length, cer: percent(cer) }));
}

// A maths result v1: the best reading as native MathML with its LaTeX, then
// every candidate with its score. The model gesture is for words only.
function showFormula(key, candidates, preferred) {
  const best = preferred ?? candidates[0];
  // Only a reading of the whole pad: a selection's symbols index the selection.
  editBasis = pad.selection ? null : {
    ink: readingInk().slice(), symbols: best?.symbols ?? [], relations: best?.relations ?? [], latex: best?.latex ?? "",
  };
  if (best !== candidates[0]) key = "demo.formula.preferred";
  confirm.hidden = true;
  reference.value = "";
  set(message, key);
  document.querySelector("#score").hidden = !candidates.length;
  document.querySelector("#explanation").hidden = !candidates.length;
  formulaBest.hidden = !candidates.length;
  formulaMath.replaceChildren(...[mathml(best?.mathml)].filter(Boolean));
  formulaLatex.textContent = best?.latex ?? "";
  // Only the proposed LaTeX crosses tabs. Keep it out of HTTP requests.
  formulaReplay.hidden = !formulaLatex.textContent;
  if (formulaLatex.textContent) {
    formulaReplay.href = formulaAddress("../../cursive/formulas/", new URLSearchParams(), formulaLatex.textContent, true);
  } else {
    formulaReplay.removeAttribute("href");
  }
  list.replaceChildren();
  for (const candidate of candidates) {
    const row = document.createElement("li");
    row.className = "formula-candidate";
    const reading = document.createElement("span");
    reading.className = "formula-reading";
    const latex = document.createElement("code");
    latex.textContent = candidate.latex;
    reading.append(...[mathml(candidate.mathml)].filter(Boolean), latex);
    const score = document.createElement("span");
    score.className = "formula-score";
    set(score, () => number(candidate.score, { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
    // Edit this reading in the MathField, to rewrite it in cursive.
    const use = document.createElement("button");
    use.type = "button";
    use.className = "formula-use";
    set(use, "demo.formula.use");
    set(use, () => t("demo.formula.use.label", { latex: candidate.latex }), "aria-label");
    use.addEventListener("click", () => formulaEditor.load(candidate.latex));
    row.append(reading, score, use);
    list.append(row);
  }
}


function readingInk() {
  return isFormula() && pad.selection ? pad.strokes.filter(s => pad.selection.items.has(s)) : pad.strokes;
}

function read() {
  clearTimeout(timer);
  recognise.disabled = true;
  show("demo.recognising");
  worker.postMessage({
    revision, outputType: outputType.value, strokes: readingInk().map(stroke => stroke.points),
    preview: isFormula() && formulaReader.value === "279",
    debug: debugView.enabled, multiline: !isFormula(),
    // Test-time augmentation with 3 variants (ADR 0053 of InkCommons
    // Recognition), only when chosen. The recogniser rejects it with debug.
    tta: !isFormula() && !debugView.enabled && document.querySelector("#tta-mode").checked,
  });
}

// Use the full decoder after a pause so automatic results also include the LM.
function changed() {
  revision++;
  syncEdit();
  clearTimeout(timer);
  debugView.clear();
  const canEdit = pad.strokes.length > 0 && !pad.drawing;
  sample.hidden = pad.strokes.length > 0;
  undo.disabled = !pad.canUndo;
  document.getElementById("redo-ink").disabled = !pad.canRedo;
  clear.disabled = !canEdit;
  // An opened file without times or pressure can't be saved in the capture profile.
  saveInk.disabled = !canEdit || !pad.strokes.every(({ points }) =>
    points.every(p => Number.isFinite(p.t) && Number.isFinite(p.pressure)));
  copyInk.disabled = saveInk.disabled;
  resetCopy();
  if (!pad.strokes.length) {
    truth = "";
    replayBar?.close();
    set(inkmlStatus, "");
  }
  recognise.disabled = !ready || !canEdit;
  if (!ready) return;
  show(pad.strokes.length ? "" : isFormula() ? "demo.formula.ready" : "demo.ready");
  if (canEdit) timer = setTimeout(read, 320);
}

function unavailable() {
  ready = false;
  changed();
  language.disabled = false;
  show("demo.unavailable");
  retry.hidden = false;
}

function receive({ data }) {
  if (data.ready === false) return unavailable();
  if (data.ready) {
    language.disabled = false;
    ready = true;
    changed();
  } else if (data.revision === revision) {
    recognise.disabled = false;
    if (data.error === "formula-unavailable") show("demo.formula.unavailable");
    else if (data.error) show("demo.error");
    else if (data.equations) {
      show("demo.preview.rows");
      for (const candidate of data.equations) {
        const row = document.createElement("div");
        row.className = "formula-best";
        const markup = mathml(candidate.mathml);
        const text = document.createElement("code");
        text.textContent = candidate.latex;
        if (markup) {
          const math = document.createElement("div");
          math.className = "formula-math";
          math.append(markup);
          row.append(math);
        }
        row.append(text);
        equations.append(row);
      }
      equations.hidden = false;
      showReaderUsed(data.reader);
    } else if (data.result.kind === "math") {
      show(data.result.candidates.length ? "" : "demo.empty", data.result);
      formulaEditor.reading(data.result.candidates[0]?.latex ?? "");
      if (following && editMode.on) formulaEditor.follow(editBasis?.latex ?? "");
      if (data.result.candidates.length) showReaderUsed(data.reader);
      debugView.showMath(data.result, readingInk(), data.ms, data.prior);
    } else if (data.lines) {
      show("", { ...data.result, lines: data.lines, text: data.text }, data.method, data.extra);
      debugView.showLines(data.lines, pad.strokes);
    } else {
      show(data.result.candidates.length ? "" : "demo.empty", data.result, data.method, data.extra);
      debugView.show(data.debug, pad.strokes);
    }
  }
}

function highlight(report, index) {
  // Keep the original pad intact. Only highlight ranges the report accepts.
  input.hidden = !replay.hidden && !report;
  alignment.hidden = !report;
  const row = report?.characters[index];
  const linked = row?.status === "compared";
  set(alignment, linked ? "demo.linked" : "demo.unlinked");
  pad.preview(report ? (linked ? row.source : []) : null);
  debugView.redraw();
}

// Replay the writer's own strokes at their recorded speed, next to the model.
async function playOwnInk() {
  if (pad.playing) {
    pad.stop();
    return;
  }
  set(playInk, "demo.stopInk");
  await pad.play();
  set(playInk, "demo.playInk");
}
playInk.addEventListener("click", playOwnInk);

function closeReplay() {
  pad.stop();
  ownReplay.hidden = true;
  replay.hidden = true;
  results.hidden = false;
  set(document.querySelector("#pad-title"), "demo.ink");
  player.clear();
}

confirm.addEventListener("submit", event => {
  event.preventDefault();
  if (!result || pad.drawing) return;
  // Only actual pointer captures have a pointerType. The keyboard example
  // is synthetic. Preserve exact sample offsets for the report's ink links.
  let inkml;
  if (pad.strokes.every(stroke => stroke.pointerType)) {
    const traces = pad.strokes.map(({ points }) =>
      `<trace>${points.map(p => `${p.x} ${p.y}`).join(", ")}</trace>`);
    inkml = `<ink xmlns="http://www.w3.org/2003/InkML">${traces.join("")}</ink>`;
  }
  results.hidden = true;
  replay.hidden = false;
  set(document.querySelector("#pad-title"), "demo.gesture");
  player.show({ text: reference.value, result, inkml });
  ownReplay.hidden = false;
  playOwnInk();
  replay.querySelector("#hand").focus();
});
document.querySelector("#back").addEventListener("click", () => {
  closeReplay();
  reference.focus();
});

function load() {
  ready = false;
  changed();
  language.disabled = true;
  retry.hidden = true;
  show("demo.loading");
  try {
    if (!worker) {
      worker = new Worker(new URL("./worker.js?v=rows423", import.meta.url), { type: "module" });
      worker.onmessage = receive;
      worker.onerror = () => {
        worker.terminate();
        worker = null;
        unavailable();
      };
    }
    worker.postMessage({ local, demo: true, language: language.value });
  } catch {
    unavailable();
  }
}

sample.addEventListener("click", () => {
  if (isFormula()) {
    pad.reset(FORMULA_EXAMPLE.map(stroke => ({ points: stroke.map(([x, y]) => ({ x, y })) })), { width: 216, height: 180 });
    undo.focus();
    return;
  }
  // Synthetic “hi” for visitors using the keyboard.
  const example = [
    [[76, 30], [74, 80], [73, 125], [74, 90], [83, 76], [93, 74], [102, 85], [103, 118], [107, 124], [116, 123], [126, 115]],
    [[128, 78], [127, 113], [129, 122], [136, 126], [143, 122]],
    [[130, 52], [131, 51]],
  ];
  pad.reset(example.map(stroke => ({
    points: stroke.map(([x, y]) => ({ x, y })),
  })), { width: 216, height: 180 });
  undo.focus();
});
// Undo stroke, Clear and the guide size, as on every pad page (Ctrl+Z or Cmd+Z undoes).
// Clearing changes the revision, so a pending reading is dropped.
// The demo is free writing: the Paper control (paper.js) remembers a paper
// per Read-as type.
const editSelection = document.createElement("button");
editSelection.id = "selection-edit";
editSelection.type = "button";
editSelection.disabled = true;
editSelection.hidden = !isFormula();
set(editSelection, "demo.formula.selection");
editSelection.onclick = () => {
  const latex = document.querySelector("#selected-reading").value;
  if (!pad.selection || !result?.candidates?.some(c => c.latex === latex)) return;
  editSelection.closest("dialog").close();
  formulaEditor.load(latex);
};
const toolbar = padToolbar(pad, { undo, clear, link: true, paper: outputType.value, settings: document.querySelector("#pad-settings") });
document.querySelector("#selection-keep").before(editSelection);
function currentInkML() {
  // Several lines save the reading with its line breaks.
  const truth = (result?.lines ? result.text : result && reference.value.trim()) || "";
  return inkmlDocument(pad.strokes, escapeXml(truth), language.value || "und");
}

function resetCopy() {
  copyAttempt++;
  set(copyStatus, "");
  copyXml.hidden = true;
  copyXml.value = "";
}

copyInk.addEventListener("click", async () => {
  if (copyInk.disabled) return;
  resetCopy();
  const attempt = copyAttempt;
  const xml = currentInkML();
  try {
    await navigator.clipboard.writeText(xml);
  } catch {
    // A permission prompt can outlive the ink that was copied.
    if (attempt !== copyAttempt) return;
    set(copyStatus, "demo.copyInk.manual");
    copyXml.value = xml;
    copyXml.hidden = false;
    copyXml.focus();
    copyXml.select();
    return;
  }
  if (attempt === copyAttempt) set(copyStatus, "demo.copyInk.done");
});

// Build the file on click so no blob: link stays in the page.
saveInk.addEventListener("click", () => {
  if (saveInk.disabled) return;
  const xml = currentInkML();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([xml], { type: "application/inkml+xml" }));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  link.download = `inkcommons-${stamp}.inkml`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
});
recognise.addEventListener("click", read);
// Open InkML: a file from this device, pasted or dropped on the pad, read
// here and never uploaded. It replaces the pad's ink, replays at the
// writer's speed and is read. A formula (a maths capture export or a LaTeX
// truth), or any ink opened in the Formula type, is read by the maths
// module on the formula pad; other ink by the line reader, on several lines
// when it has them. Its truth annotation is the expected text or formula.
replayBar = createReplayBar(document.querySelector("#inkml-replay"), pad);
function displayInk(ink, name, mode) {
  const type = ink.formula ? "formula" : mode ?? outputType.value;
  truthFormula = type === "formula";
  if (type !== outputType.value) {
    outputType.value = type;
    showFormulaPad();
    toolbar.paper.mode = type;
  }
  // The pad can append or undo strokes. Keep the original file intact.
  pad.reset(ink.strokes.slice(), ink.frame);
  truth = ink.truth;
  showTruth(null);
  set(inkmlStatus, () => t("inkml.opened", { name: name || t("inkml.pasted"), strokes: ink.strokes.length }) +
    (ink.timed ? "" : " " + t("inkml.untimed")));
  replayBar.open(mode === undefined);
}
const explorer = createExplorer({ display: displayInk, status: inkmlStatus, outputType });
inkmlButton(document.querySelector("#open-inkml"), {
  drop: [sheet, document.querySelector("#ink-explorer")],
  onBatch: explorer.open,
  onOpen(ink, name) {
    explorer.close();
    displayInk(ink, name);
  },
  onError(code) {
    set(inkmlStatus, errorKey(code));
  },
});
// The output type only changes decoding: read the same ink again.
outputType.addEventListener("change", () => {
  showFormulaPad();
  toolbar.paper.mode = outputType.value;
  changed();
});
retry.addEventListener("click", load);
language.addEventListener("change", () => {
  chosen = true;
  try { sessionStorage.setItem(languageKey, language.value); } catch { /* Keep the choice in memory. */ }
  load();
});
window.addEventListener("inkcommons-language", () => {
  if (chosen || language.disabled || language.value === window.InkCommonsI18n.lang) return;
  language.value = window.InkCommonsI18n.lang;
  load();
});
// ?latex= (from the Formulas page): write that formula on the pad, ready to
// recognise and edit, with the page's ?hand=, ?seed= and ?variants=.
const { latex: linkedLatex } = linkedFormula(location);
if (linkedLatex && isFormula()) formulaEditor.load(linkedLatex).then(() => formulaEditor.write(linkedLatex));
trackLink({ language, outputType, chosen: () => chosen });
load();

// Synthetic « x ^ { 2 } + 1 » from the Cursive engine (connected hand, commit
// d594bb4, seed 7): every fifth sample of the Formula test ink, fitted to the
// example frame. The M8.8 stroke model never saw this hand in training.
const FORMULA_EXAMPLE = [[[28,97],[33,90],[38,84],[43,78],[47,74],[50,71],[53,68],[55,68],[56,68],[57,70],[57,73],[57,77],[56,83],[53,90],[49,95],[45,98],[41,98],[38,97],[36,94],[36,93]],[[77,71],[75,68],[71,68],[66,70],[61,74],[57,79],[55,86],[57,93],[61,96],[66,97],[74,95],[77,93]],[[86,51],[87,48],[89,45],[91,43],[93,41],[96,41],[98,40],[101,40],[103,41],[105,41],[106,43],[108,44],[108,46],[108,49],[107,51],[105,54],[103,57],[100,60],[97,63],[94,66],[90,69],[87,72],[85,75],[82,78],[82,79],[87,78],[91,79],[96,79],[100,79],[104,78]],[[116,85],[118,85],[120,85],[122,85],[125,85],[127,85],[130,85],[132,85],[134,85],[136,85],[139,85],[141,85],[143,85],[145,85],[145,85]],[[133,70],[133,72],[133,74],[132,76],[132,79],[131,81],[131,83],[131,86],[130,88],[130,90],[129,93],[129,95],[129,97],[128,99],[128,99]],[[165,59],[169,57],[174,53],[178,50],[183,46],[186,43],[188,40],[187,44],[186,49],[185,54],[184,60],[183,66],[182,72],[181,77],[180,83],[179,88],[178,93],[177,97],[177,98]]];

function escapeXml(text) {
  return text.replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
}
