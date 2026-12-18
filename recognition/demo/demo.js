import { createPad } from "../pad.js";
import { createPlayer } from "../school/player.js";
import { inkmlDocument } from "./collection.mjs";
import { createDebugView } from "./debug.js";
import { linkedSettings, trackLink } from "./link.js";

const local = new URLSearchParams(location.search).has("local");
if (local) document.querySelector("#adapt").search = "?local";
const pad = createPad(document.querySelector("#pad"), changed);
// A deep link overrides the saved language, output type and debug mode.
const deepLink = linkedSettings(document.querySelector("#output-type"));
// Debug mode only adds a view: turning it on or off reads the ink again.
const debugView = createDebugView({
  pad, canvas: document.querySelector("#pad"), onToggle: () => changed(), linked: deepLink.debug,
});
const sample = document.querySelector("#sample");
const clear = document.querySelector("#clear");
const saveInk = document.querySelector("#save-ink");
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
const replay = document.querySelector("#replay");
const input = document.querySelector("#input");
const alignment = document.querySelector("#alignment");
const playInk = document.querySelector("#play-ink");
const ownReplay = document.querySelector(".own-replay");
const player = createPlayer(document.querySelector(".school"), highlight);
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

set(document.querySelector("#pad-title"), "demo.ink");

let worker, timer, result;
let ready = false;
let revision = 0;

// Pass a dictionary key, or "" for no message.
function show(key, snapshot) {
  if (!replay.hidden) closeReplay();
  result = snapshot;
  const candidates = result?.candidates ?? [];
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

function read() {
  clearTimeout(timer);
  recognise.disabled = true;
  show("demo.recognising");
  worker.postMessage({
    revision, outputType: outputType.value, strokes: pad.strokes.map(stroke => stroke.points),
    debug: debugView.enabled,
  });
}

// Use the full decoder after a pause so automatic results also include the LM.
function changed() {
  revision++;
  clearTimeout(timer);
  debugView.clear();
  const canEdit = pad.strokes.length > 0 && !pad.drawing;
  sample.hidden = pad.strokes.length > 0;
  undo.disabled = clear.disabled = saveInk.disabled = !canEdit;
  recognise.disabled = !ready || !canEdit;
  if (!ready) return;
  show(pad.strokes.length ? "" : "demo.ready");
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
    if (data.error) show("demo.error");
    else {
      show(data.result.candidates.length ? "" : "demo.empty", data.result);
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
// Ctrl+Z or Cmd+Z removes the last stroke, except while typing in a field.
document.addEventListener("keydown", event => {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z") return;
  if (event.target.closest("input, textarea, select, [contenteditable]")) return;
  if (undo.disabled) return;
  event.preventDefault();
  undo.click();
});

clear.addEventListener("click", () => pad.reset());
// Build the file on click so no blob: link stays in the page.
saveInk.addEventListener("click", () => {
  if (!pad.strokes.length || pad.drawing) return;
  const truth = (result && reference.value.trim()) || "";
  const xml = inkmlDocument(pad.strokes, escapeXml(truth), language.value || "und");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([xml], { type: "application/inkml+xml" }));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  link.download = `inkcommons-${stamp}.inkml`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
});
recognise.addEventListener("click", read);
// The output type only changes decoding: read the same ink again.
outputType.addEventListener("change", changed);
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
trackLink({ language, outputType, chosen: () => chosen });
load();

function escapeXml(text) {
  return text.replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
}
