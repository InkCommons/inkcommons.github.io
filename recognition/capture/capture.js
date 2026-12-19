import { createPad } from "../pad.js";
import { lists } from "../prompts.js";
import { writeCaptureZip } from "../demo/collection.mjs";
import { createConsent, createSend } from "../consent.js";
import { createInputMethod } from "../input-method.js";
import { writeMathZip, publishable, sets, zipName } from "./math-export.mjs";

const get = id => document.getElementById(id);
const { t, set } = window.InkCommonsI18n;
const list = get("list");
const custom = get("custom");
const reference = get("reference");
const shown = get("shown");
const licence = get("licence");
const formulaSet = get("set");
const send = createSend(get("send"));
const consent = createConsent(get("consent"), exportState);
const input = createInputMethod(get("input-method"), exportState);
const pad = createPad(get("pad"), changed);
let prompts = [];
let index = 0;
const samples = [];
let downloadURL;
// Maths formulas (M8.14) are chosen at start and stay for the whole session.
let maths = false;
let formulas = [];
let mathSet = 2;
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
// ?set=1 or ?set=2 opens maths mode on that formula set.
const deepSet = new URLSearchParams(location.search).get("set");
if (deepSet === "1" || deepSet === "2") {
  list.value = "math";
  formulaSet.value = deepSet;
  chosen = true;
}

// Keep references on a single TSV line and reject characters outside XML 1.0.
const invalid = /[\u0000-\u001f\ud800-\udfff￾￿]/u;

function preview() {
  const pasted = list.value === "custom";
  const math = list.value === "math";
  get("paste").hidden = !pasted;
  get("math-note").hidden = !math;
  prompts = pasted ? custom.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean) :
    math ? sets[formulaSet.value].prompts.map(f => f.id) : lists[list.value];
  const count = prompts.length;
  const error = prompts.some(word => invalid.test(word)) ? "capture.invalid" :
    count > 65532 ? "capture.long" : "";
  get("start").disabled = !!error || !count;
  if (math) {
    set(get("preview"), () => t("capture.formulas", { count }));
    return;
  }
  const first = prompts.slice(0, 5).join(" · ");
  const more = count > 5 ? " …" : "";
  set(get("preview"), error || (first && (() => `${t("capture.words", { count })} · ${first}${more}`)));
}

function changed() {
  const canEdit = pad.strokes.length > 0 && !pad.drawing;
  const error = maths ? "" : invalid.test(reference.value) ? "capture.invalid" :
    !reference.value.trim() && canEdit ? "capture.empty" : "";
  set(get("error"), error);
  get("undo").disabled = get("clear").disabled = !canEdit;
  get("confirm").disabled = !canEdit || !!error || (maths && !shown.checked);
  get("skip").disabled = pad.drawing;
}

// Credit and uses live in ../consent.js. A named credit needs a name.
// The input method (../input-method.js) must be confirmed before any export.
// A ZIP is publishable only with CC BY 4.0 and evaluation. For words, any use
// needs the licence: no contribution leaves without it (ADR 0025).
function exportState() {
  const { uses } = consent.contributor();
  const unlicensed = !maths && uses.evaluation && !licence.checked;
  const missing = input.missing || (consent.missing ? "consent.missing" : unlicensed ? "capture.licence.needed" :
    maths && !publishable(consent.contributor(), licence.checked) ? "capture.math.personal" : "");
  set(get("export-hint"), samples.length ? missing : "");
  get("export").disabled = !samples.length || !!input.missing || consent.missing || unlicensed;
  // A changed choice or a new word means a new ZIP: export again before sending.
  send.hide();
}

// The licence box words its grant for words or formulas.
function licenceMode() {
  for (const el of document.querySelectorAll(".words-only")) el.hidden = maths;
  for (const el of document.querySelectorAll(".math-only")) el.hidden = !maths;
}

function showPrompt() {
  const done = index === prompts.length;
  get("editor").hidden = done;
  const position = { number: index + 1, total: prompts.length };
  const key = maths ? "capture.math.position" : "capture.position";
  set(get("position"), done ? "" : () => t(key, position));
  const formula = maths && !done ? formulas[index] : null;
  get("formula").hidden = !formula;
  get("formula-math").innerHTML = formula?.mathml ?? "";
  get("formula-latex").textContent = formula?.latex ?? "";
  shown.checked = false;
  if (done) set(get("word"), "capture.complete");
  else {
    set(get("word"), null);
    get("word").textContent = maths ? "" : prompts[index];
  }
  get("word").lang = done ? window.InkCommonsI18n.lang : ["custom", "math"].includes(list.value) ? "und" : list.value;
  reference.value = maths ? "" : prompts[index] ?? "";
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
formulaSet.addEventListener("change", preview);
preview();
get("start").addEventListener("click", () => {
  maths = list.value === "math";
  mathSet = Number(formulaSet.value);
  formulas = sets[mathSet].prompts;
  get("reference-field").hidden = maths;
  get("shown-field").hidden = !maths;
  licenceMode();
  get("setup").hidden = true;
  get("session").hidden = false;
  showPrompt();
});
get("undo").addEventListener("click", pad.undo);
// Ctrl+Z or Cmd+Z removes the last stroke, except while typing in a field.
document.addEventListener("keydown", event => {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z") return;
  if (event.target.closest("input, textarea, select, [contenteditable]")) return;
  if (get("undo").disabled) return;
  event.preventDefault();
  get("undo").click();
});

get("clear").addEventListener("click", () => pad.reset());
reference.addEventListener("input", changed);
shown.addEventListener("change", changed);
licence.addEventListener("change", exportState);
get("skip").addEventListener("click", () => {
  index++;
  showPrompt();
});
get("confirm").addEventListener("click", () => {
  samples.push(maths ? { prompt: prompts[index], confirmed: shown.checked, strokes: pad.strokes } :
    { prompt: prompts[index], text: reference.value, strokes: pad.strokes });
  input.observe(samples.flatMap(sample => sample.strokes.map(stroke => stroke.pointerType)));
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
    const device = get("device").value, contributor = consent.contributor(), method = input.value();
    downloadURL = URL.createObjectURL(maths ?
      writeMathZip({ set: mathSet, device, input: method, contributor, licenceAccepted: licence.checked, samples }) :
      writeCaptureZip({ list: list.value, device, input: method, contributor, licenceAccepted: licence.checked, samples }));
    const link = document.createElement("a");
    link.href = downloadURL;
    link.download = maths ? zipName(mathSet) : "inkcommons-capture.zip";
    link.click();
    send.show({ kind: maths ? "maths" : "words", file: link.download, count: samples.length, contributor,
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
  get("device").value = "unspecified";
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
