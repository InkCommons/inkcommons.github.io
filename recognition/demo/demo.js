import { createPad } from "../pad.js";
import { createPlayer } from "../school/player.js";

const local = new URLSearchParams(location.search).has("local");
if (local) document.querySelector("#adapt").search = "?local";
const pad = createPad(document.querySelector("#pad"), changed);
const sample = document.querySelector("#sample");
const clear = document.querySelector("#clear");
const undo = document.querySelector("#undo");
const recognise = document.querySelector("#recognise");
const retry = document.querySelector("#retry");
const message = document.querySelector("#message");
const list = document.querySelector("#candidates");
const language = document.querySelector("#language");
const confirm = document.querySelector("#confirm");
const reference = document.querySelector("#reference");
const results = document.querySelector("#results");
const replay = document.querySelector("#replay");
const input = document.querySelector("#input");
const alignment = document.querySelector("#alignment");
const player = createPlayer(document.querySelector(".school"), highlight);
const languageKey = "inkcommons-recognition-language";
language.value = navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en";
try {
  const saved = sessionStorage.getItem(languageKey);
  if (saved === "en" || saved === "fr") language.value = saved;
} catch { /* Storage may be disabled. */ }

let worker, timer, result;
let ready = false;
let revision = 0;

function show(text, snapshot) {
  if (!replay.hidden) closeReplay();
  result = snapshot;
  const candidates = result?.candidates ?? [];
  confirm.hidden = !candidates.length;
  reference.value = candidates[0]?.text ?? "";
  message.textContent = text;
  document.querySelector("#score").hidden = !candidates.length;
  document.querySelector("#explanation").hidden = !candidates.length;
  list.replaceChildren();
  for (const candidate of candidates) {
    const row = document.createElement("li");
    const word = document.createElement("bdi");
    word.lang = language.value;
    word.textContent = candidate.text;
    const score = document.createElement("span");
    score.textContent = candidate.score.toFixed(3);
    row.append(word, score);
    list.append(row);
  }
}

function read() {
  clearTimeout(timer);
  recognise.disabled = true;
  show("Recognising…");
  worker.postMessage({ revision, strokes: pad.strokes.map(stroke => stroke.points) });
}

// Use the full decoder after a pause so automatic results also include the LM.
function changed() {
  revision++;
  clearTimeout(timer);
  const canEdit = pad.strokes.length > 0 && !pad.drawing;
  sample.hidden = pad.strokes.length > 0;
  undo.disabled = clear.disabled = !canEdit;
  recognise.disabled = !ready || !canEdit;
  if (!ready) return;
  show(pad.strokes.length ? "" : "Write a word or try the example. Readings update when you pause.");
  if (canEdit) timer = setTimeout(read, 320);
}

function unavailable() {
  ready = false;
  changed();
  language.disabled = false;
  show("The recognition model couldn’t load. Check your connection and try again. Your ink is still here.");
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
    if (data.error) show("Couldn’t read this ink. Try a shorter word.");
    else show(data.result.candidates.length ? "" : "No reading yet. Add another stroke or try a different word.", data.result);
  }
}

function highlight(report, index) {
  // Keep the original pad intact. Only highlight ranges the report accepts.
  input.hidden = !replay.hidden && !report;
  alignment.hidden = !report;
  const row = report?.characters[index];
  const linked = row?.status === "compared";
  alignment.textContent = linked ? "La partie associée à cette lettre apparaît en rouge."
    : "Le tracé d’origine est affiché en entier. Le lien avec cette lettre est incertain.";
  pad.preview(report ? (linked ? row.source : []) : null);
}

function closeReplay() {
  replay.hidden = true;
  results.hidden = false;
  document.querySelector("#pad-title").textContent = "Your ink";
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
  document.querySelector("#pad-title").textContent = "Votre geste";
  player.show({ text: reference.value, result, inkml });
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
  show("Loading the recognition model…");
  try {
    if (!worker) {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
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

sample.addEventListener("click", () => {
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
undo.addEventListener("click", pad.undo);
clear.addEventListener("click", () => pad.reset());
recognise.addEventListener("click", read);
retry.addEventListener("click", load);
language.addEventListener("change", () => {
  try { sessionStorage.setItem(languageKey, language.value); } catch { /* Keep the choice in memory. */ }
  load();
});
load();
