import { createPad } from "../pad.js";
import { writeCaptureZip } from "../demo/collection.mjs";
import { createConsent, createSend } from "../consent.js";
import { createInputMethod } from "../input-method.js";
import { sets } from "./sets.js";
import { score, threshold } from "./score.mjs";

// Evaluate recognition: write a short set, let the demo model read each
// prompt, then see the score. Everything stays in this tab. Nothing is saved
// unless the writer downloads a ZIP, in the capture page's format.
const get = id => document.getElementById(id);
const { t, set, number } = window.InkCommonsI18n;
const params = new URLSearchParams(location.search);
const local = params.has("local");
if (local) {
  get("adapt-link").search = "?local";
  get("demo-link").search = "?local";
}
const language = get("language");
const choice = get("set");
const licence = get("licence");
const pad = createPad(get("pad"), changed);
const send = createSend(get("send"));
const consent = createConsent(get("consent"), exportState);
const input = createInputMethod(get("input-method"), exportState);

// Deep links: ?lang=en|fr and ?set=words|numbers. Invalid values are ignored.
const linked = { lang: params.get("lang"), set: params.get("set") };
let chosen = false;
language.value = window.InkCommonsI18n.lang;
if (linked.lang === "en" || linked.lang === "fr") {
  language.value = linked.lang;
  chosen = true;
}
if (sets[linked.set] && sets[linked.set].available !== false) choice.value = linked.set;

// One record per reached prompt: { prompt, strokes, reading, model, decoding }
// or { prompt, skipped }. model and decoding say how the worker read it.
let prompts = [];
let records = [];
let running = null;
let worker, ready = false, revision = 0, waiting = null;

function address() {
  const next = new URLSearchParams(location.search);
  next.set("lang", language.value);
  next.set("set", choice.value);
  history.replaceState(history.state, "", location.pathname + "?" + next + location.hash);
}

function preview() {
  prompts = sets[choice.value].prompts(language.value);
  set(get("preview"), () => prompts.join(" · "));
  get("start").disabled = !ready;
}

// The demo's own worker, model and decoding. Reload it when the language changes.
function load() {
  ready = false;
  get("retry").hidden = true;
  set(get("model"), "evaluate.loading");
  preview();
  try {
    if (!worker) {
      worker = new Worker(new URL("../demo/worker.js", import.meta.url), { type: "module" });
      worker.onmessage = receive;
      worker.onerror = () => {
        worker.terminate();
        worker = null;
        unavailable();
      };
    }
    worker.postMessage({ local, language: language.value });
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
    return;
  }
  if (!waiting || data.revision !== waiting.revision) return;
  const { prompt, strokes } = waiting;
  waiting = null;
  if (data.error) {
    set(get("status"), "evaluate.error");
    changed();
    return;
  }
  const reading = data.result.candidates[0]?.text ?? "";
  records.push({ prompt, strokes, reading, model: data.model, decoding: data.decoding });
  set(get("last"), () => t("evaluate.last", { prompt, reading: reading || t("evaluate.nothing") }));
  next();
}

function changed() {
  const canEdit = pad.strokes.length > 0 && !pad.drawing && !waiting;
  get("undo").disabled = get("clear").disabled = !canEdit;
  get("read").disabled = !canEdit || !ready;
  get("skip").disabled = pad.drawing || !!waiting;
  get("redo").disabled = !records.length || !!waiting;
  get("finish").disabled = !!waiting;
  // Ink written during a reading would be cleared with the next prompt.
  get("pad").inert = !!waiting;
}

function showPrompt() {
  const index = records.length;
  if (index === prompts.length) return finish();
  set(get("position"), () => t("evaluate.position", { number: index + 1, total: prompts.length }));
  get("word").textContent = prompts[index];
  get("word").lang = running.set === "words" ? running.lang : "und";
  const skipped = records.filter(r => r.skipped).length;
  set(get("counts"), () => t("evaluate.counts", { read: records.length - skipped, skipped }));
  pad.reset();
  changed();
  get("task").focus();
}

function next() {
  set(get("status"), "");
  showPrompt();
}

function start() {
  running = { lang: language.value, set: choice.value, outputType: sets[choice.value].outputType };
  records = [];
  set(get("last"), "");
  get("setup").hidden = true;
  get("results").hidden = true;
  get("session").hidden = false;
  next();
}

function read() {
  if (!pad.strokes.length || pad.drawing || waiting) return;
  // Keep a copy: the pad replaces its strokes on the next prompt.
  const strokes = pad.strokes.map(({ pointerType, points }) => ({ pointerType, points: points.slice() }));
  waiting = { revision: ++revision, prompt: prompts[records.length], strokes };
  set(get("status"), "evaluate.reading");
  changed();
  worker.postMessage({ revision, outputType: running.outputType, strokes: strokes.map(s => s.points) });
}

function percent(value) {
  // French sets a thin no-break space before %, as in the page text.
  return number(value, { style: "percent", maximumFractionDigits: 1 }).replace("\u00a0%", "\u202f%");
}

let result, finishedAt;
function finish() {
  finishedAt = new Date().toISOString();
  const written = records.filter(r => !r.skipped);
  result = score(written.map(r => ({ truth: r.prompt, reading: r.reading })));
  get("session").hidden = true;
  get("results").hidden = false;
  const skipped = records.length - written.length;
  set(get("summary"), !result.count ? "evaluate.none" : () => t("evaluate.summary", {
    exact: result.exact, count: result.count, cer: percent(result.cer),
  }) + (skipped ? " " + t("evaluate.skipped", { skipped }) : ""));
  set(get("verdict"), !result.count ? "" : () => t(result.low ? "evaluate.low" : "evaluate.good") +
    (result.count < 10 ? " " + t("evaluate.few") : ""));
  get("verdict").classList.toggle("low", result.low);
  const body = get("table").tBodies[0];
  body.replaceChildren();
  let row = 0;
  for (const [i, record] of records.entries()) {
    const tr = body.insertRow();
    const cells = [number(i + 1), "", "", ""].map(text => {
      const cell = tr.insertCell();
      cell.textContent = text;
      return cell;
    });
    const truth = document.createElement("bdi");
    truth.lang = get("word").lang;
    truth.textContent = record.prompt;
    cells[1].append(truth);
    if (record.skipped) {
      tr.className = "skipped";
      set(cells[2], "evaluate.skippedRow");
      cells[3].textContent = "–";
      continue;
    }
    const { reading, edits, exact } = result.rows[row++];
    const shown = document.createElement(exact ? "bdi" : "mark");
    shown.lang = truth.lang;
    shown.dir = "auto";
    if (reading) shown.textContent = reading;
    else set(shown, "evaluate.nothing");
    cells[2].append(shown);
    if (!exact) tr.className = "differs";
    cells[3].textContent = number(edits);
  }
  get("table").hidden = !records.length;
  get("threshold").hidden = !result.count;
  // Below the bar, the ways to help come first and open. Otherwise they stay folded.
  get("help").hidden = !result.count;
  get("help").open = result.low;
  get("help").classList.toggle("low", result.low);
  set(get("help-lead"), result.low ? "evaluate.help.low" : "evaluate.help.good");
  set(get("adapt-error"), "");
  set(get("export-error"), "");
  input.observe(written.flatMap(r => r.strokes.map(s => s.pointerType)));
  exportState();
  get("results-title").focus();
}

function samples() {
  return records.filter(r => !r.skipped).map(({ prompt, strokes }) => ({ prompt, text: prompt, strokes }));
}

// The same samples with what the model read, and a summary of the run, so
// that runs can be compared across model versions. Both are optional in the format.
function readSamples() {
  return records.filter(r => !r.skipped).map(({ prompt, strokes, model, decoding }, i) => {
    const { reading, edits } = result.rows[i];
    const length = [...prompt.normalize("NFC")].length;
    return { prompt, text: prompt, strokes, reading: {
      text: reading, errors: edits, cer: length ? edits / length : 0, model, outputType: running.outputType, decoding,
    } };
  });
}
function run() {
  return { at: finishedAt, set: running.set, count: result.count, skipped: records.length - result.count,
    exact: result.exact, cer: result.cer, threshold: { ...threshold }, low: result.low };
}

// Same rule as Capture: credit and uses from consent.js. A contribution
// (evaluation ticked) also needs the CC BY 4.0 licence, written to the ZIP.
function exportState() {
  const { uses } = consent.contributor();
  const hint = input.missing || (consent.missing ? "consent.missing" :
    uses.evaluation && !licence.checked ? "evaluate.licence.needed" : "");
  set(get("export-hint"), hint);
  get("export").disabled = !!hint || !samples().length;
  // The personal ZIP for Adapt also records the input method.
  get("adapt-zip").disabled = !!input.missing || !samples().length;
  set(get("adapt-hint"), input.missing);
  // A changed choice means a new ZIP: export again before sending.
  send.hide();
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

const list = () => sets[running.set].list(running.lang);

get("export").addEventListener("click", () => {
  set(get("export-error"), "");
  consent.clearError();
  try {
    const contributor = consent.contributor(), written = readSamples();
    download(writeCaptureZip({ list: list(), device: get("device").value, input: input.value(), contributor,
      licenceAccepted: licence.checked, run: run(), samples: written }), "inkcommons-evaluate.zip");
    send.show({ kind: "evaluate " + running.set, file: "inkcommons-evaluate.zip", count: written.length, contributor,
      licenceAccepted: licence.checked });
  } catch (error) {
    if (!input.rejected(error) && !consent.rejected(error)) set(get("export-error"), "evaluate.zip");
  }
});

// A personal export for Adapt: anonymous, no use, no licence, not publishable.
get("adapt-zip").addEventListener("click", () => {
  set(get("adapt-error"), "");
  try {
    download(writeCaptureZip({ list: list(), device: get("device").value, input: input.value(),
      run: run(), samples: readSamples() }), "inkcommons-evaluate-personal.zip");
  } catch (error) {
    if (!input.rejected(error)) set(get("adapt-error"), "evaluate.zip");
  }
});

get("again").addEventListener("click", () => {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  downloadURL = null;
  records = [];
  result = null;
  running = null;
  licence.checked = false;
  consent.reset();
  input.reset();
  get("device").value = "unspecified";
  get("results").hidden = true;
  get("setup").hidden = false;
  pad.reset();
  preview();
  choice.focus();
});

get("start").addEventListener("click", start);
get("read").addEventListener("click", read);
get("skip").addEventListener("click", () => {
  records.push({ prompt: prompts[records.length], skipped: true });
  set(get("last"), "");
  next();
});
get("redo").addEventListener("click", () => {
  records.pop();
  set(get("last"), "");
  next();
});
get("finish").addEventListener("click", finish);
get("undo").addEventListener("click", pad.undo);
get("clear").addEventListener("click", () => pad.reset());
get("retry").addEventListener("click", load);
licence.addEventListener("change", exportState);
// Ctrl+Z or Cmd+Z removes the last stroke, except while typing in a field.
document.addEventListener("keydown", event => {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z") return;
  if (event.target.closest("input, textarea, select, [contenteditable]")) return;
  if (get("undo").disabled) return;
  event.preventDefault();
  get("undo").click();
});

language.addEventListener("change", () => {
  chosen = true;
  address();
  load();
});
choice.addEventListener("change", () => {
  address();
  preview();
});
// The language follows the interface until the writer picks one.
window.addEventListener("inkcommons-language", () => {
  const lang = window.InkCommonsI18n.lang;
  if (chosen || get("setup").hidden || language.value === lang) return;
  language.value = lang;
  load();
});
load();
