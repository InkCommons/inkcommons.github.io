import { createPad, padToolbar } from "../pad.js";
import { lists } from "../prompts.js";
import { createCollection } from "./collection.js";
import { createInputMethod } from "../input-method.js";
import { deleteAdapters } from "./store.js";

const get = id => document.getElementById(id);
const { t, set, number } = window.InkCommonsI18n;
const local = new URLSearchParams(location.search).has("local");
if (local) get("demo").search = "?local";
const pad = createPad(get("pad"), changed);
// How the writer writes, asked once before starting. Learned examples keep it.
const input = createInputMethod(get("input-method"), () => {
  set(get("start-hint"), input.missing);
  if (!worker) get("start").disabled = !!input.missing || collection.changing;
});
input.penHint(get("pen-mouse"));
set(get("start-hint"), input.missing);
const reference = get("reference");
const limit = 28;
let worker, timer;
let revision = 0;
let index = 0;
let step = 0;
let source = "";
let busy = false;
let canUndo = false;
let pending = false;
let outcome = "";
let editing = false;
let learnedText = "";
let tried = 0;
let correct = 0;
let attempt = "empty";
const recent = [];
let baseReading, consent;
const collection = createCollection({
  send: data => worker.postMessage(data),
  apply: adapter => request("use", { adapter }),
  purge, download, controls,
});
collection.refresh().then(controls);
// The prompt list follows the interface language until the writer picks one.
let chosen = false;
get("list").value = window.InkCommonsI18n.lang;
window.addEventListener("inkcommons-language", () => {
  const lang = window.InkCommonsI18n.lang;
  if (!worker && !chosen) get("list").value = lang;
});

function controls() {
  collection.state(!get("session").hidden, busy || pad.drawing);
  const locked = busy || pad.drawing || collection.changing;
  const mismatch = outcome === "mismatch";
  const learnable = mismatch && !pending && step < limit;
  get("pad").inert = busy || collection.changing || !!learnedText;
  get("tools").hidden = !!learnedText;
  // Clear stays during a pending reading: it drops the reading with the ink.
  get("undo").disabled = get("clear").disabled = locked || !pad.strokes.length;
  get("skip").hidden = !!outcome && !learnable;
  get("list").disabled = get("skip").disabled = get("next").disabled = locked;
  get("actions").hidden = !outcome;
  get("next").hidden = !outcome || learnable;
  get("rewrite").hidden = !mismatch;
  get("correct").hidden = get("confirm").hidden = !learnable;
  get("correct").setAttribute("aria-expanded", learnable && editing);
  set(get("correct"), editing ? "adapt.prompt" : "adapt.other");
  get("correction").hidden = !learnable || !editing;
  get("rewrite").disabled = get("correct").disabled = reference.disabled = locked;
  get("confirm").disabled = locked || !learnable || (editing && !reference.value.trim());
  get("rollback").hidden = !canUndo || pending;
  get("rollback").disabled = locked;
  for (const id of ["save", "export", "load", "import", "reset"]) get(id).disabled = locked;
  get("start").disabled = !!worker || collection.changing || !!input.missing;
  if (!step && !source) get("save").disabled = get("export").disabled = true;
}

function progress() {
  get("tried").textContent = tried;
  const counts = { correct, tried, step };
  const share = { style: "percent", maximumFractionDigits: 0 };
  set(get("correct-count"), () => tried ? `${counts.correct} (${number(counts.correct / counts.tried, share)})` : "0");
  get("learned").textContent = step;
  const right = recent.filter(Boolean).length, total = recent.length;
  set(get("recent"), () => total ? number(right / total, share) : "—");
  const label = source || (step ? "adapt.personal" : "adapt.base");
  set(get("run"), () => t("adapt.run", { label: t(label), step: counts.step, limit }));
}

function record(match) {
  // A rewrite, another stroke or a new reader must never replace a first reading.
  attempt = "counted";
  tried++;
  if (match) correct++;
  recent.push(match);
  if (recent.length > 10) recent.shift();
  progress();
}

function strokes() {
  return pad.strokes.map(stroke => stroke.points);
}

function reading(id, candidate) {
  const output = get(id);
  set(output, null);
  if (!candidate?.text) set(output, "adapt.none");
  else output.textContent = candidate.text;
  if (candidate) {
    const score = document.createElement("span");
    set(score, () => t("adapt.score", { score: number(candidate.score, { minimumFractionDigits: 3, maximumFractionDigits: 3 }) }));
    output.append(score);
  }
}

function showResult({ base, adapted, error }) {
  baseReading = base?.text || "";
  reading("base", base);
  reading("adapted", adapted);
  const result = get("result");
  if (error) {
    set(get("error"), "adapt.unreadable");
    outcome = learnedText ? "learned" : "";
    set(result, learnedText ? "adapt.learned" : "");
    return;
  }
  const text = adapted?.text || "";
  const read = () => text ? t("adapt.quoted", { text }) : t("adapt.noword");
  const expected = learnedText || get("word").textContent;
  const match = text.normalize("NFC") === expected.normalize("NFC");
  if (learnedText) {
    outcome = "learned";
    set(result, () => t(match ? "adapt.now" : "adapt.still", { read: read() }));
  } else {
    outcome = match ? "match" : "mismatch";
    const full = !match && step >= limit;
    set(result, () => (match ? t("adapt.correct", { read: read() }) :
      t("adapt.mismatch", { read: read(), expected: t("adapt.quoted", { text: expected }) })) +
      (full ? " " + t("adapt.limit") : ""));
    if (attempt === "writing") record(match);
  }
}

function compare(delay = 0) {
  clearTimeout(timer);
  revision++;
  outcome = "";
  const ready = pad.strokes.length && !pad.drawing;
  const taught = learnedText;
  set(get("hint"), taught ? () => t("adapt.taught", { text: t("adapt.quoted", { text: taught }) }) : "adapt.hint");
  set(get("result"), "");
  for (const id of ["base", "adapted"]) {
    set(get(id), null);
    get(id).textContent = ready ? "…" : "—";
  }
  if (ready) timer = setTimeout(() => {
    set(get("result"), "adapt.reading");
    worker.postMessage({ action: "compare", revision, language: get("word").lang, strokes: strokes() });
  }, delay);
  controls();
}

function changed() {
  input.observe(pad.strokes.map(s => s.pointerType));
  if (pad.strokes.length && attempt === "empty") attempt = "writing";
  editing = false;
  reference.value = "";
  if (!pending) set(get("error"), "");
  compare(600);
}

function promptWord() {
  const language = get("list").value;
  const words = lists[language];
  attempt = "empty";
  learnedText = "";
  const position = { number: index + 1, total: words.length };
  set(get("position"), () => t("adapt.position", position));
  get("word").textContent = words[index];
  get("word").lang = reference.lang = language;
  set(get("next"), index + 1 === words.length ? "adapt.repeat" : "adapt.next");
  pad.reset();
  get("task").focus();
}

function request(action, data = {}) {
  clearTimeout(timer);
  busy = true;
  controls();
  set(get("storage"), "");
  if (!pending) set(get("error"), "");
  worker.postMessage({ action, revision: ++revision, ...data });
}

function download(file) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function newRun(name = "") {
  baseReading = consent = null;
  source = name;
  step = 0;
  pending = canUndo = editing = false;
  learnedText = "";
  reference.value = "";
  tried = correct = recent.length = 0;
  // Reset and load show the old ink for comparison, outside the new run.
  attempt = "empty";
  progress();
  set(get("error"), "");
}

function failure(action, error) {
  if (action === "confirm" || action === "rollback") {
    set(get("error"), action === "confirm" ? "adapt.failed.confirm" : "adapt.failed.rollback");
  } else {
    set(get("storage"), error === "VersionError" ? "adapt.failed.version" :
      error === "OutdatedAdapter" ? "adapt.failed.outdated" :
      action === "import" ? "adapt.failed.import" :
      action === "save" ? "adapt.failed.save" :
      () => t("adapt.failed", { action: t("adapt.action." + action) }));
  }
}

async function receive({ data }) {
  if (data.jobId) return collection.rebuild.receive(data);
  const { action, error } = data;
  if (data.revision !== revision) return;
  busy = false;
  if (action === "compare") {
    showResult(data);
    controls();
    if (learnedText) get("next").focus();
    return;
  }

  const status = get("storage");
  if (action === "start") {
    if (error) return unavailable();
    get("setup").hidden = true;
    get("session").hidden = get("adapter").hidden = false;
    get("personal").open = false;
    newRun();
    promptWord();
    return;
  }
  if (error && action === "purge") return stop();
  if (error) failure(action, error);
  else if (data.pending) {
    pending = true;
    set(get("error"), "adapt.pending");
  } else if (action === "confirm") {
    step = data.step;
    // The writer can also teach from a preview left on the pad by reset or load.
    if (attempt === "empty") record(false);
    canUndo = true;
    learnedText = data.text;
    busy = true;
    if (consent) {
      await collection.learn({
        strokes: pad.strokes, guides: pad.guides ?? undefined, text: data.text, language: get("word").lang,
        prompt: get("word").textContent, device: input.device(), input: input.value(), created: performance.now(),
        base: baseReading, model: data.model, decoder: data.decoder, engine: "601d986",
      }, consent);
      if (revision !== data.revision) return;
    }
  } else if (action === "rollback") {
    step--;
    canUndo = false;
    learnedText = "";
  } else if (action === "purge") {
    newRun();
    set(status, "adapt.purged");
  } else if (action === "use") {
    newRun("adapt.rebuilt");
    collection.rebuild.invalidate("rebuild.using");
    set(status, "adapt.use");
    get("personal").open = true;
    get("task").focus();
  } else if (action === "reset") {
    newRun();
    set(status, "adapt.reset");
  } else if (action === "load" || action === "import") {
    if (data.missing) set(status, data.outdated ? "adapt.outdated" : "adapt.missing");
    else {
      newRun(action === "load" ? "adapt.saved" : "adapt.imported");
      set(status, action === "load" ? "adapt.loaded" : "adapt.importedTab");
    }
  } else if (action === "save") set(status, "adapt.stored");
  else if (action === "export") download(data.file);
  const readerChanged = !error && !data.missing && !data.pending &&
    ["confirm", "rollback", "reset", "load", "import", "use", "purge"].includes(action);
  if (!outcome || readerChanged) {
    progress();
    compare();
  } else controls();
  if (action === "rollback" || data.pending) get("task").focus();
  else if (action === "confirm" && error && editing) reference.focus();
  else if (action !== "use" && action !== "purge" && (action !== "confirm" || error)) {
    get(action).focus({ preventScroll: true });
  }
}

function purge(revoke) {
  if (revoke || get("session").hidden) return stop();
  newRun();
  pad.reset();
  request("purge");
}

function stop() {
  collection.rebuild.invalidate();
  // Termination discards all Wasm instances and any queued work.
  worker?.terminate();
  worker = null;
  busy = false;
  newRun();
  get("session").hidden = get("adapter").hidden = true;
  get("details").open = false;
  get("setup").hidden = false;
  get("start").disabled = !!input.missing;
  get("list").disabled = false;
  set(get("loading"), "");
  set(get("storage"), "");
  get("file").value = "";
  pad.reset();
  get("start").focus({ preventScroll: true });
}

function unavailable() {
  stop();
  set(get("loading"), "adapt.unavailable");
}

get("start").addEventListener("click", () => {
  if (input.missing) return;
  get("start").disabled = get("list").disabled = true;
  set(get("deleted"), "");
  set(get("loading"), "adapt.loading");
  index = 0;
  try {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = receive;
    worker.onerror = unavailable;
    request("start", { local, language: get("list").value });
  } catch {
    unavailable();
  }
});
get("list").addEventListener("change", () => {
  chosen = true;
  if (!worker) return;
  index = 0;
  promptWord();
});
// Undo stroke, Clear and the guide size, as on every pad page (Ctrl+Z or Cmd+Z undoes).
// Clearing starts a new comparison: a pending reading and the result are dropped.
const restart = () => {
  pad.reset();
  get("task").focus();
};
padToolbar(pad, {
  undo: get("undo"), clear: get("clear"), onClear: restart,
  onUndo() {
    pad.undo();
    if (!pad.strokes.length) get("task").focus();
  },
});
get("rewrite").addEventListener("click", restart);
for (const id of ["next", "skip"]) {
  get(id).addEventListener("click", () => {
    index = (index + 1) % lists[get("list").value].length;
    promptWord();
  });
}
get("correct").addEventListener("click", () => {
  editing = !editing;
  set(get("error"), "");
  reference.value = get("word").textContent;
  controls();
  if (editing) {
    reference.focus();
    reference.select();
  }
});
reference.addEventListener("input", () => {
  set(get("error"), "");
  controls();
});
get("confirm").addEventListener("click", () => {
  const text = editing ? reference.value.trim() : get("word").textContent;
  consent = collection.token;
  request("confirm", { language: get("word").lang, strokes: strokes(), text: text.normalize("NFC") });
});
for (const action of ["rollback", "reset", "save", "export"]) {
  get(action).addEventListener("click", () => request(action));
}
get("load").addEventListener("click", () => {
  if (!step || confirm(t("adapt.confirm.load"))) request("load");
});
get("import").addEventListener("click", () => get("file").click());
get("file").addEventListener("change", event => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file && (!step || confirm(t("adapt.confirm.import")))) request("import", { file });
});
get("stop").addEventListener("click", stop);
window.addEventListener("pagehide", () => { if (worker) stop(); });

const tabs = "BroadcastChannel" in window ? new BroadcastChannel("inkcommons-adaptation") : null;
tabs?.addEventListener("message", () => {
  stop();
  set(get("deleted"), "adapt.stopped");
});
get("delete").addEventListener("click", async () => {
  if (!confirm(t("adapt.confirm.delete"))) return;
  stop();
  tabs?.postMessage("stop");
  get("start").disabled = get("delete").disabled = true;
  try {
    await deleteAdapters();
    set(get("deleted"), "adapt.deleted");
  } catch {
    set(get("deleted"), "adapt.undeleted");
  } finally {
    get("start").disabled = get("delete").disabled = false;
  }
});
