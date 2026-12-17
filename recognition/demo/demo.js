// Research-preview bundle on the Hugging Face Hub.
const MODEL_BASE_URL = "https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/main/";
const base = new URLSearchParams(location.search).has("local") ? "./model/" : MODEL_BASE_URL;

const pad = document.querySelector("#pad");
const ctx = pad.getContext("2d");
const sample = document.querySelector("#sample");
const clear = document.querySelector("#clear");
const undo = document.querySelector("#undo");
const recognise = document.querySelector("#recognise");
const retry = document.querySelector("#retry");
const message = document.querySelector("#message");
const list = document.querySelector("#candidates");
const strokes = [];
let pointer = null;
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
  worker.postMessage({ revision, strokes });
}

// Use the full decoder after a pause so automatic results also include the LM.
function changed() {
  revision++;
  clearTimeout(timer);
  const canEdit = strokes.length > 0 && pointer === null;
  sample.hidden = strokes.length > 0;
  undo.disabled = clear.disabled = !canEdit;
  recognise.disabled = !ready || !canEdit;
  if (!ready) return;
  show(strokes.length ? "" : "Write a word or try the example. Readings update when you pause.");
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

// Keep the original stroke coordinates on resize. Scale around the baseline.
let frame;
function view({ width, height }) {
  const scale = Math.min(width / frame.width, height / frame.height);
  return { scale, left: (width - frame.width * scale) / 2, top: (height - frame.height * scale) * 0.7 };
}

function draw() {
  ctx.resetTransform();
  ctx.clearRect(0, 0, pad.width, pad.height);
  if (!strokes.length) return;
  const { scale, left, top } = view(pad.getBoundingClientRect());
  ctx.scale(devicePixelRatio, devicePixelRatio);
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  ctx.lineWidth = 3 / scale;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.strokeStyle = getComputedStyle(pad).color;
  for (const stroke of strokes) {
    ctx.beginPath();
    ctx.moveTo(stroke[0].x, stroke[0].y);
    for (const point of stroke) ctx.lineTo(point.x, point.y);
    ctx.stroke();
  }
}

new ResizeObserver(() => {
  const { width, height } = pad.getBoundingClientRect();
  pad.width = Math.round(width * devicePixelRatio);
  pad.height = Math.round(height * devicePixelRatio);
  draw();
}).observe(pad);
window.addEventListener("inkcommons-theme", draw);

function append(event) {
  const rect = pad.getBoundingClientRect();
  const { scale, left, top } = view(rect);
  const samples = event.getCoalescedEvents?.();
  for (const point of samples?.length ? samples : [event]) {
    strokes.at(-1).push({
      x: (point.clientX - rect.left - left) / scale,
      y: (point.clientY - rect.top - top) / scale,
      t: point.timeStamp,
    });
  }
  draw();
}

pad.addEventListener("pointerdown", event => {
  if (pointer !== null || event.button !== 0) return;
  pad.setPointerCapture(event.pointerId);
  pointer = event.pointerId;
  if (!strokes.length) frame = pad.getBoundingClientRect();
  strokes.push([]);
  changed();
  append(event);
});
pad.addEventListener("pointermove", event => {
  if (event.pointerId === pointer) append(event);
});
function endStroke(event) {
  if (event.pointerId !== pointer) return;
  if (event.type === "pointerup") append(event);
  pointer = null;
  changed();
}
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  pad.addEventListener(type, endStroke);
}

sample.addEventListener("click", () => {
  // Synthetic “hi” for visitors using the keyboard.
  frame = { width: 216, height: 180 };
  const example = [
    [[76, 30], [74, 80], [73, 125], [74, 90], [83, 76], [93, 74], [102, 85], [103, 118], [107, 124], [116, 123], [126, 115]],
    [[128, 78], [127, 113], [129, 122], [136, 126], [143, 122]],
    [[130, 52], [131, 51]],
  ];
  for (const stroke of example) strokes.push(stroke.map(([x, y]) => ({ x, y })));
  draw();
  changed();
  undo.focus();
});
undo.addEventListener("click", () => {
  strokes.pop();
  draw();
  changed();
});
clear.addEventListener("click", () => {
  strokes.length = 0;
  draw();
  changed();
});
recognise.addEventListener("click", read);
retry.addEventListener("click", load);
if (base) load();
else show("The research model hasn’t been published yet. You can draw here, but recognition is unavailable.");
