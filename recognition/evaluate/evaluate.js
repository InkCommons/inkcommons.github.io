import { createPad, padToolbar } from "../pad.js";
import { writeCaptureZip } from "../demo/collection.mjs";
import { createConsent, createSend } from "../consent.js";
import { createInputMethod } from "../input-method.js";
import { draw, drawRecord, newSeed, parseSeed, offered, categories, mixed } from "../draw.js";
import { sets } from "./sets.js";
import { score, threshold, distance } from "./score.mjs";
import { createAdaptation } from "./adaptation.js";

// Evaluate recognition: write prompts drawn at random from the text prompt
// pools (../draw.js), let the demo model read each one with its reading
// type, then see the score, overall and per category. An optional step then
// adapts the model to the writer (./adaptation.js, formerly the Adapt page)
// and shows the readings before and after. Everything stays in this tab.
// Nothing is saved unless the writer downloads a ZIP, in the capture page's
// format, or chooses to keep a personal adapter.
const get = id => document.getElementById(id);
const { t, set, number } = window.InkCommonsI18n;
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
const pad = createPad(get("pad"), changed);
const send = createSend(get("send"));
const consent = createConsent(get("consent"), exportState);
// How the writer writes: asked once at setup, summarised before the exports.
const input = createInputMethod(get("input-method"), () => {
  startState();
  exportState();
});
input.summary(get("input-summary"));
input.penHint(get("pen-mouse"));

// Deep links: ?lang=en|fr, ?set=<category>|mixed, ?size=10|20|40 and
// ?seed=<0…2³²−1> to draw the same prompts again. Invalid values are ignored.
const linked = { lang: params.get("lang"), set: params.get("set"), size: params.get("size"), seed: parseSeed(params.get("seed")) };
let chosen = false;
language.value = window.InkCommonsI18n.lang;
if (linked.lang === "en" || linked.lang === "fr") {
  language.value = linked.lang;
  chosen = true;
}
if (sets[linked.set] && sets[linked.set].available !== false) choice.value = linked.set;
if (["10", "20", "40"].includes(linked.size)) size.value = linked.size;

// One record per reached prompt: { prompt, item, strokes, reading, model,
// decoding } or { prompt, item, skipped }. item is the drawn pool prompt;
// model and decoding say how the worker read it.
let prompts = [];
let records = [];
let running = null;
let worker, ready = false, revision = 0, waiting = null;


function address() {
  const next = new URLSearchParams(location.search);
  next.set("lang", language.value);
  next.set("set", choice.value);
  next.set("size", size.value);
  // A changed choice draws new prompts.
  next.delete("seed");
  linked.seed = null;
  history.replaceState(history.state, "", location.pathname + "?" + next + location.hash);
}

const categoryName = category => t("evaluate.category." + category);
function preview() {
  const category = choice.value, lang = language.value;
  const total = (category === mixed ? categories : [category]).reduce((n, c) => n + offered(c, lang).length, 0);
  set(get("preview"), () => t("evaluate.preview", { count: Number(size.value), total, category: categoryName(category) }));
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
  const { prompt, item, strokes, guides } = waiting;
  waiting = null;
  if (data.error) {
    set(get("status"), "evaluate.error");
    changed();
    return;
  }
  const reading = data.result.candidates[0]?.text ?? "";
  records.push({ prompt, item, strokes, guides, reading, model: data.model, decoding: data.decoding });
  set(get("last"), () => t("evaluate.last", { prompt, reading: reading || t("evaluate.nothing") }));
  next();
}

function changed() {
  // Every stroke so far, so a pen reaching the browser as a mouse is flagged at once.
  input.observe([...records.flatMap(r => r.strokes ?? []), ...pad.strokes].map(s => s.pointerType));
  const canEdit = pad.strokes.length > 0 && !pad.drawing && !waiting;
  get("undo").disabled = !canEdit;
  // Clear also cancels a pending reading of this prompt.
  get("clear").disabled = !(pad.strokes.length > 0 && !pad.drawing);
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
  get("word").textContent = prompts[index].text;
  get("word").lang = prompts[index].language === "und" ? "und" : running.lang;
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
  if (input.missing) return;
  // A linked seed draws the same prompts again; otherwise a new one.
  running = { lang: language.value, set: choice.value, size: Number(size.value), seed: linked.seed ?? newSeed() };
  linked.seed = null;
  prompts = draw({ category: running.set, language: running.lang, count: running.size, seed: running.seed });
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
  const item = prompts[records.length];
  waiting = { revision: ++revision, prompt: item.text, item, strokes, guides: pad.guides };
  set(get("status"), "evaluate.reading");
  changed();
  // Each prompt is read with its own type: text, number, alphanumeric, inline maths or auto.
  worker.postMessage({ revision, outputType: item.outputType, strokes: strokes.map(s => s.points) });
}

function percent(value) {
  // French sets a thin no-break space before %, as in the page text.
  return number(value, { style: "percent", maximumFractionDigits: 1 }).replace("\u00a0%", "\u202f%");
}

// Count, exact readings and CER per category, in pool order.
function byCategory(written) {
  const breakdown = {};
  for (const category of categories) {
    const items = written.filter(r => r.item.category === category);
    if (!items.length) continue;
    const { count, exact, cer } = score(items.map(r => ({ truth: r.prompt, reading: r.reading })));
    breakdown[category] = { count, exact, cer };
  }
  return breakdown;
}

function finish() {
  finishedAt = new Date().toISOString();
  const written = records.filter(r => !r.skipped);
  result = score(written.map(r => ({ truth: r.prompt, reading: r.reading })));
  breakdown = byCategory(written);
  get("session").hidden = true;
  get("results").hidden = false;
  const skipped = records.length - written.length;
  set(get("summary"), !result.count ? "evaluate.none" : () => t("evaluate.summary", {
    exact: result.exact, count: result.count, cer: percent(result.cer),
  }) + (skipped ? " " + t("evaluate.skipped", { skipped }) : ""));
  set(get("verdict"), !result.count ? "" : () => t(result.low ? "evaluate.low" : "evaluate.good") +
    (result.count < 10 ? " " + t("evaluate.few") : ""));
  get("verdict").classList.toggle("low", result.low);
  set(get("breakdown"), !result.count ? "" : () => Object.entries(breakdown)
    .map(([category, { exact, count }]) => t("evaluate.breakdown", { category: categoryName(category), exact, count }))
    .join(" · "));
  set(get("seed"), () => t("evaluate.seed", { seed: running.seed }));
  const same = new URLSearchParams({ lang: running.lang, set: running.set, size: running.size, seed: running.seed });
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
  set(get("export-error"), "");
  get("adaptation").hidden = !result.count;
  get("adaptation").open = adaptLinked;
  adaptation.show();
  exportState();
  get("results-title").focus();
}

function samples() {
  return records.filter(r => !r.skipped);
}

// The same samples with what the model read, and a summary of the run, so
// that runs can be compared across model versions. Both are optional in the format.
function readSamples() {
  return records.filter(r => !r.skipped).map(({ prompt, item, strokes, guides, model, decoding }, i) => {
    const { reading, edits } = result.rows[i];
    const length = [...prompt.normalize("NFC")].length;
    const sample = { prompt, text: prompt, strokes, guides, promptId: item.id, category: item.category, outputType: item.outputType,
      reading: { text: reading, errors: edits, cer: length ? edits / length : 0, model, outputType: item.outputType,
        decoding } };
    // After the adapt step: what the adapted model read, the adapter's
    // SHA-256 (never the .icwa itself) and whether this sample trained it.
    const adapted = adaptation.reading(i);
    if (adapted) {
      const text = adapted.text.normalize("NFC"), errors = distance(text, prompt.normalize("NFC"));
      sample.adaptedReading = { text, errors, cer: length ? errors / length : 0, model: adapted.model,
        outputType: item.outputType, decoding: adapted.decoding, adapter: adapted.adapter, split: adapted.split };
    }
    return sample;
  });
}
function run() {
  return { at: finishedAt, set: running.set, count: result.count, skipped: records.length - result.count,
    exact: result.exact, cer: result.cer, threshold: { ...threshold }, low: result.low, categories: breakdown };
}
// The drawn run: pool, hash, seed and every drawn prompt id, skipped ones included.
const drawn = () => drawRecord({ category: running.set, seed: running.seed }, prompts);

// Same rule as Capture: credit and uses from consent.js. A contribution
// (evaluation ticked) also needs the CC BY 4.0 licence, written to the ZIP.
function exportState() {
  const { uses } = consent.contributor();
  const hint = input.missing || (consent.missing ? "consent.missing" :
    uses.evaluation && !licence.checked ? "evaluate.licence.needed" : "");
  set(get("export-hint"), hint);
  get("export").disabled = !!hint || !samples().length;
  // Say whether the ZIP will hold the readings after adaptation.
  set(get("export-adapted"), result && adaptation.reading(0) ? "evaluate.contribute.adapted" : "");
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

// Drawn prompts follow the run's language: its capture list is that language.
const list = () => running.lang;

get("export").addEventListener("click", () => {
  set(get("export-error"), "");
  consent.clearError();
  try {
    const contributor = consent.contributor(), written = readSamples();
    download(writeCaptureZip({ list: list(), device: input.device(), input: input.value(), draw: drawn(), contributor,
      licenceAccepted: licence.checked, run: run(), samples: written }), "inkcommons-evaluate.zip");
    send.show({ kind: "evaluate " + running.set, file: "inkcommons-evaluate.zip", count: written.length, contributor,
      licenceAccepted: licence.checked });
  } catch (error) {
    if (!input.rejected(error) && !consent.rejected(error)) set(get("export-error"), "evaluate.zip");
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
  adaptation.stop();
  // The answer to "How are you writing?" stays for the session.
  input.home();
  get("results").hidden = true;
  get("setup").hidden = false;
  pad.reset();
  preview();
  choice.focus();
});

get("start").addEventListener("click", start);
get("read").addEventListener("click", read);
get("skip").addEventListener("click", () => {
  const item = prompts[records.length];
  records.push({ prompt: item.text, item, skipped: true });
  set(get("last"), "");
  next();
});
get("redo").addEventListener("click", () => {
  records.pop();
  set(get("last"), "");
  next();
});
get("finish").addEventListener("click", finish);
// Undo stroke, Clear and the guide size, as on every pad page (Ctrl+Z or Cmd+Z undoes).
// Clear drops this prompt's ink and any reading still pending for it.
padToolbar(pad, {
  undo: get("undo"), clear: get("clear"), link: true,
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

language.addEventListener("change", () => {
  chosen = true;
  address();
  load();
});
for (const select of [choice, size]) {
  select.addEventListener("change", () => {
    address();
    preview();
  });
}
// The language follows the interface until the writer picks one.
window.addEventListener("inkcommons-language", () => {
  const lang = window.InkCommonsI18n.lang;
  if (chosen || get("setup").hidden || language.value === lang) return;
  language.value = lang;
  load();
});
load();
