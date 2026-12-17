import { createPad } from "../pad.js";
import { lists } from "../prompts.js";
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
let confirmed = false;
let canUndo = false;
let pending = false;
let compared = false;

function controls() {
  const locked = busy || pad.drawing;
  const hasInk = pad.strokes.length > 0;
  const editable = !locked && compared && !confirmed && !pending && step < limit;
  get("pad").inert = busy;
  get("undo").disabled = get("clear").disabled = locked || !hasInk;
  get("list").disabled = get("next").disabled = locked;
  reference.disabled = !editable;
  get("confirm").disabled = !editable || !reference.value.trim();
  get("rollback").disabled = locked || !canUndo || pending;
  for (const id of ["save", "export", "load", "import", "reset"]) get(id).disabled = locked;
  if (!step && !source) get("save").disabled = get("export").disabled = true;
}

function progress() {
  const hint = step === limit ? " · Compare on fresh words now." :
    step === 10 ? " · Try a fresh word before teaching more." : "";
  const label = source || (step ? "Personal adapter" : "Base model");
  get("counts").textContent = `${label} · ${step} of ${limit} updates${hint}`;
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

function compare(delay = 0) {
  clearTimeout(timer);
  revision++;
  compared = false;
  const ready = pad.strokes.length && !pad.drawing;
  get("base").textContent = get("adapted").textContent = ready ? "…" : "—";
  if (ready) timer = setTimeout(() => {
    worker.postMessage({ action: "compare", revision, strokes: strokes() });
  }, delay);
  controls();
}

function changed() {
  confirmed = false;
  // Default to the prompted word: the writer corrects it only if they wrote something else.
  reference.value = pad.strokes.length ? get("word").textContent : "";
  if (!pending) get("error").textContent = "";
  compare(320);
}

function promptWord() {
  const language = get("list").value;
  const words = lists[language];
  get("position").textContent = `Word ${index + 1} of ${words.length} · Write`;
  get("word").textContent = words[index];
  get("word").lang = language;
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
  source = name;
  step = 0;
  pending = canUndo = confirmed = false;
  get("error").textContent = "";
}

function failure(action, error) {
  if (action === "list") {
    get("list").value = get("word").lang;
    get("list-status").textContent = "Couldn’t load that language. Your ink and updates are unchanged.";
  } else if (action === "confirm" || action === "rollback") {
    get("error").textContent = action === "confirm" ?
      "Couldn’t use this example. Check the spelling and characters, or rewrite the word." :
      "There’s no update to undo.";
  } else {
    get("storage").textContent = error === "VersionError" ?
      "The saved copy changed. Load it before saving again, or export your current adapter first." :
      action === "import" ? "Couldn’t import this file. Check that it matches the preview model." :
      action === "save" ? "Couldn’t save. Check browser storage or keep working in this tab." :
      `Couldn’t ${action}. Your adapter is still in this tab.`;
  }
}

function receive({ data }) {
  const { action, error } = data;
  if (data.revision !== revision) return;
  if (action === "compare") {
    reading("base", data.base);
    reading("adapted", data.adapted);
    if (error) get("error").textContent = "Couldn’t read this ink. Try a shorter word.";
    else {
      compared = true;
    }
    controls();
    return;
  }

  busy = false;
  const status = get("storage");
  if (action === "start") {
    if (error) return unavailable();
    get("setup").hidden = true;
    get("session").hidden = false;
    newRun();
    progress();
    promptWord();
    return;
  }
  if (error) failure(action, error);
  else if (action === "list") {
    get("list-status").textContent = "";
    index = 0;
    promptWord();
    return;
  } else if (data.pending) {
    pending = true;
    get("error").textContent = "Update failed. Reset to base before confirming another word.";
  } else if (action === "confirm") {
    step = data.step;
    confirmed = canUndo = true;
  } else if (action === "rollback") {
    step--;
    confirmed = canUndo = false;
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
  // Only re-read the ink if the head changed or the request interrupted
  // a pending comparison.
  if (!compared || (!error && !data.missing && action !== "save" && action !== "export")) {
    progress();
    compare();
  } else controls();
  if (action === "confirm" && confirmed) get("next").focus();
  else if (action !== "confirm") get(action).focus({ preventScroll: true });
}

function stop() {
  // Termination discards all Wasm instances and any queued work.
  worker?.terminate();
  worker = null;
  busy = false;
  newRun();
  get("counts").textContent = "";
  get("session").hidden = true;
  get("setup").hidden = false;
  get("start").disabled = get("list").disabled = false;
  get("list-status").textContent = get("loading").textContent = get("storage").textContent = "";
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
  get("list-status").textContent = "Loading the language model…";
  request("list", { local, language: get("list").value });
});
get("undo").addEventListener("click", pad.undo);
get("clear").addEventListener("click", () => pad.reset());
get("next").addEventListener("click", () => {
  index = (index + 1) % lists[get("list").value].length;
  promptWord();
});
reference.addEventListener("input", controls);
get("confirm").addEventListener("click", () => {
  request("confirm", { strokes: strokes(), text: reference.value.trim().normalize() });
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
