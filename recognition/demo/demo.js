import { createPad } from "../pad.js";

// Research-preview bundle on the Hugging Face Hub.
const MODEL_BASE_URL = "https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/main/";
const base = new URLSearchParams(location.search).has("local") ? "./model/" : MODEL_BASE_URL;

const pad = createPad(document.querySelector("#pad"), changed);
const sample = document.querySelector("#sample");
const clear = document.querySelector("#clear");
const undo = document.querySelector("#undo");
const recognise = document.querySelector("#recognise");
const retry = document.querySelector("#retry");
const message = document.querySelector("#message");
const list = document.querySelector("#candidates");
let worker, timer;
let ready = false;
let revision = 0;

function show(text, candidates = []) {
  message.textContent = text;
  document.querySelector("#score").hidden = !candidates.length;
  document.querySelector("#explanation").hidden = !candidates.length;
  list.replaceChildren();
  for (const candidate of candidates) {
    const row = document.createElement("li");
    const word = document.createElement("bdi");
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
  worker?.terminate();
  ready = false;
  changed();
  show("The recognition model couldn’t load. Check your connection and try again. Your ink is still here.");
  retry.hidden = false;
}

function load() {
  retry.hidden = true;
  show("Loading the recognition model…");
  try {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onerror = unavailable;
    worker.onmessage = ({ data }) => {
      if (data.ready === false) return unavailable();
      if (data.ready) {
        ready = true;
        changed();
      } else if (data.revision === revision) {
        recognise.disabled = false;
        if (data.error) show("Couldn’t read this ink. Try a shorter word.");
        else show(data.candidates.length ? "" : "No reading yet. Add another stroke or try a different word.", data.candidates);
      }
    };
    worker.postMessage({ base: new URL(base, location.href).href });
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
if (base) load();
else show("The research model hasn’t been published yet. You can draw here, but recognition is unavailable.");
