import { createPad } from "../pad.js";
import { lists } from "../prompts.js";
import { createCollection } from "./collection.js";
import { deleteAdapters } from "./store.js";

const get = id => document.getElementById(id);
const local = new URLSearchParams(location.search).has("local");
if (local) get("demo").search = "?local";
const pad = createPad(get("pad"), changed);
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

function controls() {
  collection.state(!get("session").hidden, busy || pad.drawing);
  const locked = busy || pad.drawing || collection.changing;
  const mismatch = outcome === "mismatch";
  const learnable = mismatch && !pending && step < limit;
  get("pad").inert = busy || collection.changing || !!learnedText;
  get("tools").hidden = !!learnedText;
  get("undo").disabled = get("clear").disabled = locked || !pad.strokes.length;
  get("clear").hidden = mismatch; // Rewrite already clears the pad.
  get("skip").hidden = !!outcome && !learnable;
  get("list").disabled = get("skip").disabled = get("next").disabled = locked;
  get("actions").hidden = !outcome;
  get("next").hidden = !outcome || learnable;
  get("rewrite").hidden = !mismatch;
  get("correct").hidden = get("confirm").hidden = !learnable;
  get("correct").setAttribute("aria-expanded", learnable && editing);
  get("correct").textContent = editing ? "Use the prompt" : "I wrote something else";
  get("correction").hidden = !learnable || !editing;
  get("rewrite").disabled = get("correct").disabled = reference.disabled = locked;
  get("confirm").disabled = locked || !learnable || (editing && !reference.value.trim());
  get("rollback").hidden = !canUndo || pending;
  get("rollback").disabled = locked;
  for (const id of ["save", "export", "load", "import", "reset"]) get(id).disabled = locked;
  get("start").disabled = !!worker || collection.changing;
  if (!step && !source) get("save").disabled = get("export").disabled = true;
}

function progress() {
  get("tried").textContent = tried;
  get("correct-count").textContent = tried ? `${correct} (${Math.round(100 * correct / tried)}%)` : "0";
  get("learned").textContent = step;
  get("recent").textContent = recent.length ?
    Math.round(100 * recent.filter(Boolean).length / recent.length) + "%" : "—";
  const label = source || (step ? "Personal adapter" : "Base model");
  get("run").textContent = `${label} · ${step} of ${limit} words learned`;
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
  output.textContent = candidate?.text || "No reading";
  if (candidate) {
    const score = document.createElement("span");
    score.textContent = "Score " + candidate.score.toFixed(3);
    output.append(score);
  }
}

function showResult({ base, adapted, error }) {
  baseReading = base?.text || "";
  reading("base", base);
  reading("adapted", adapted);
  const result = get("result");
  if (error) {
    get("error").textContent = "Couldn’t read this ink. Try a shorter word.";
    outcome = learnedText ? "learned" : "";
    result.textContent = learnedText ? "Word learned." : "";
    return;
  }
  const text = adapted?.text || "";
  const read = text ? `«${text}»` : "no word";
  const expected = learnedText || get("word").textContent;
  const match = text.normalize("NFC") === expected.normalize("NFC");
  if (learnedText) {
    outcome = "learned";
    result.textContent = match ? `Now read as ${read} ✓` : `Still read as ${read}, keep going.`;
  } else {
    outcome = match ? "match" : "mismatch";
    result.textContent = match ? `Read correctly ✓ ${read}` : `Read as ${read}, expected «${expected}»`;
    if (!match && step >= limit) result.textContent += " Learning limit reached.";
    if (attempt === "writing") record(match);
  }
}

function compare(delay = 0) {
  clearTimeout(timer);
  revision++;
  outcome = "";
  const ready = pad.strokes.length && !pad.drawing;
  get("hint").textContent = learnedText ? `You taught the reader «${learnedText}».` : "Write this word, then pause.";
  get("result").textContent = "";
  get("base").textContent = get("adapted").textContent = ready ? "…" : "—";
  if (ready) timer = setTimeout(() => {
    get("result").textContent = "Reading…";
    worker.postMessage({ action: "compare", revision, language: get("word").lang, strokes: strokes() });
  }, delay);
  controls();
}

function changed() {
  if (pad.strokes.length && attempt === "empty") attempt = "writing";
  editing = false;
  reference.value = "";
  if (!pending) get("error").textContent = "";
  compare(600);
}

function promptWord() {
  const language = get("list").value;
  const words = lists[language];
  attempt = "empty";
  learnedText = "";
  get("position").textContent = `Word ${index + 1} of ${words.length}`;
  get("word").textContent = words[index];
  get("word").lang = reference.lang = language;
  get("next").textContent = index + 1 === words.length ? "Repeat list" : "Next word →";
  pad.reset();
  get("task").focus();
}

function request(action, data = {}) {
  clearTimeout(timer);
  busy = true;
  controls();
  get("storage").textContent = "";
  if (!pending) get("error").textContent = "";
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
  get("error").textContent = "";
}

function failure(action, error) {
  if (action === "confirm" || action === "rollback") {
    get("error").textContent = action === "confirm" ?
      "Couldn’t use this example. Check the spelling and characters, or rewrite the word." :
      "There’s no learning to undo.";
  } else {
    get("storage").textContent = error === "VersionError" ?
      "The saved copy changed. Load it before saving again, or export your current adapter first." :
      action === "import" ? "Couldn’t import this file. Check that it matches the preview model." :
      action === "save" ? "Couldn’t save. Check browser storage or keep working in this tab." :
      `Couldn’t ${action}. Your adapter is still in this tab.`;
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
    get("error").textContent = "Learning failed. Reset to base before teaching another word.";
  } else if (action === "confirm") {
    step = data.step;
    // The writer can also teach from a preview left on the pad by reset or load.
    if (attempt === "empty") record(false);
    canUndo = true;
    learnedText = data.text;
    busy = true;
    if (consent) {
      await collection.learn({
        strokes: pad.strokes, text: data.text, language: get("word").lang,
        prompt: get("word").textContent, device: "unspecified", created: performance.now(),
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
    status.textContent = "Back to the base model.";
  } else if (action === "use") {
    newRun("Rebuilt adapter");
    collection.rebuild.invalidate("Using the rebuilt adapter in this tab.");
    status.textContent = "Rebuilt adapter in use. Save or export to keep it.";
    get("personal").open = true;
    get("task").focus();
  } else if (action === "reset") {
    newRun();
    status.textContent = "Back to the base model. Saved copies are unchanged.";
  } else if (action === "load" || action === "import") {
    if (data.missing) status.textContent = "No saved adapter for this model. Nothing changed.";
    else {
      newRun(action === "load" ? "Saved adapter" : "Imported adapter");
      status.textContent = action === "load" ? "Loaded the saved adapter." : "Imported into this tab only.";
    }
  } else if (action === "save") status.textContent = "Saved on this device.";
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
  get("start").disabled = get("list").disabled = false;
  get("loading").textContent = get("storage").textContent = "";
  get("file").value = "";
  pad.reset();
  get("start").focus({ preventScroll: true });
}

function unavailable() {
  stop();
  get("loading").textContent = "Couldn’t start the recogniser. Check your connection and try again.";
}

get("start").addEventListener("click", () => {
  get("start").disabled = get("list").disabled = true;
  get("deleted").textContent = "";
  get("loading").textContent = "Loading the recognition model…";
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
  if (!worker) return;
  index = 0;
  promptWord();
});
get("undo").addEventListener("click", () => {
  pad.undo();
  if (!pad.strokes.length) get("task").focus();
});
for (const id of ["clear", "rewrite"]) {
  get(id).addEventListener("click", () => {
    pad.reset();
    get("task").focus();
  });
}
for (const id of ["next", "skip"]) {
  get(id).addEventListener("click", () => {
    index = (index + 1) % lists[get("list").value].length;
    promptWord();
  });
}
get("correct").addEventListener("click", () => {
  editing = !editing;
  get("error").textContent = "";
  reference.value = get("word").textContent;
  controls();
  if (editing) {
    reference.focus();
    reference.select();
  }
});
reference.addEventListener("input", () => {
  get("error").textContent = "";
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
  if (!step || confirm("Replace this run and its undo history with the saved adapter?")) request("load");
});
get("import").addEventListener("click", () => get("file").click());
get("file").addEventListener("change", event => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file && (!step || confirm("Replace this run and its undo history with the file?"))) request("import", { file });
});
get("stop").addEventListener("click", stop);
window.addEventListener("pagehide", () => { if (worker) stop(); });

const tabs = "BroadcastChannel" in window ? new BroadcastChannel("inkcommons-adaptation") : null;
tabs?.addEventListener("message", () => {
  stop();
  get("deleted").textContent = "Adaptation stopped at the request of another tab.";
});
get("delete").addEventListener("click", async () => {
  if (!confirm("End adaptation and delete all saved adapters from this demo? Downloads will remain.")) return;
  stop();
  tabs?.postMessage("stop");
  get("start").disabled = get("delete").disabled = true;
  try {
    await deleteAdapters();
    get("deleted").textContent = "Adapters deleted from this browser.";
  } catch {
    get("deleted").textContent = "Couldn’t verify deletion. Check browser storage and try again.";
  } finally {
    get("start").disabled = get("delete").disabled = false;
  }
});
