"use strict";

const $ = (selector) => document.querySelector(selector);
const paper = $("canvas"),
  text = $("#text"),
  slider = $("#time"),
  play = $("#play");
const hands = [
  [
    "Everyday",
    "Today",
    "Short loops, light pressure and a quick, uneven rhythm.",
  ],
  [
    "Connected",
    "School-inspired",
    "Looped ascenders and a high exit from o. Try changing the join height in Pen settings.",
  ],
  [
    "Anglaise",
    "19th century",
    "A pointed pen shades the downstrokes. Look for the fine returns along the tall stems.",
  ],
  [
    "Ronde",
    "18th century",
    "Upright strokes, a circular o and a broad pen edge that darkens both sides of the bowl.",
  ],
  [
    "Manuscript",
    "Early 17th century",
    "Tall, slender loops and flourishes inspired by a French-language pen exercise.",
  ],
];
// The first six values follow the order of the Rust bridge's preset().
const settings = [
  ["Slant", -0.5, 0.5, 0.005],
  ["Letter width", 0.5, 2],
  ["Variation", 0, 2],
  ["Word spacing", 0.1, 2],
  ["Minimum pressure", 0, 1],
  ["Maximum pressure", 0, 1],
  ["Join height after o", 0.4, 1],
];
const ranges = [];
let engine,
  hand = 2,
  scene,
  projection;
let elapsed = 0,
  frame = null,
  previous,
  clock = window;

function selectHand(index) {
  hand = index;
  Array.from($("#hands").children).forEach((btn, i) =>
    btn.setAttribute("aria-pressed", i === hand),
  );
  $(".notes h2").textContent = hands[hand][0];
  $("#description").textContent = hands[hand][2];
  const address = engine.preset(hand);
  const preset = [...new Float64Array(engine.memory.buffer, address, 6), 0.84];
  ranges.forEach((range, i) => (range.value = preset[i]));
  $("#lift").checked = $("#marks").checked = false;
  update();
}

function controls() {
  hands.forEach(([name, era], i) => {
    const button = document.createElement("button"),
      period = document.createElement("span");
    period.textContent = era;
    button.append(period, name);
    button.onclick = () => selectHand(i);
    $("#hands").append(button);
  });
  settings.forEach(([name, min, max, step = 0.01], i) => {
    const label = document.createElement("label"),
      range = document.createElement("input");
    Object.assign(range, { type: "range", min, max, step });
    range.setAttribute("aria-label", name);
    ranges.push(range);
    range.oninput = () => {
      if (ranges[4].valueAsNumber > ranges[5].valueAsNumber)
        ranges[i === 4 ? 5 : 4].value = range.value;
      update();
    };
    label.append(name, document.createElement("span"), range);
    $("#ranges").append(label);
  });
  $("#reset").onclick = () => selectHand(hand);
  $("#sample").onchange = (event) => {
    text.value = event.target.value;
    event.target.selectedIndex = 0;
    update();
  };
  text.oninput = update;
  $("#marks").onchange = $("#lift").onchange = update;
  $("#guide").onchange = redraw;
  $("#project").onclick = openProjection;
  play.onclick = toggle;
  slider.oninput = () => {
    elapsed = (slider.valueAsNumber * scene.end) / 1000;
    stop();
    redraw();
  };
  window.addEventListener("resize", redraw);
  document.addEventListener("visibilitychange", reschedule);
  window.addEventListener("pagehide", () => {
    stop();
    projection?.win.close();
  });
}

function wrap(source) {
  const lines = [];
  for (let line of source.split("\n")) {
    // Break only at ordinary spaces. Keep French narrow spaces with punctuation.
    while (line.length > 30) {
      const cut = line.lastIndexOf(" ", 30);
      if (cut < 1) break;
      lines.push(line.slice(0, cut));
      line = line.slice(cut + 1);
    }
    lines.push(line);
  }
  return lines;
}

function layout(source) {
  const points = [],
    baselines = [];
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity,
    end = 0;
  const options = ranges.map((range) => range.valueAsNumber);
  for (const [i, line] of wrap(source).entries()) {
    if (!line.trim()) continue;
    const bytes = new TextEncoder().encode(line);
    const address = engine.input();
    new Uint8Array(engine.memory.buffer, address, 512).set(bytes);
    const count = engine.layout(
      bytes.length,
      hand,
      ...options,
      +$("#lift").checked,
      +$("#marks").checked,
      7 + i,
    );
    if (!count) return null;
    // A subsequent layout can reuse the buffer or grow WebAssembly memory.
    const ptr = engine.points();
    const path = new Float64Array(engine.memory.buffer, ptr, count * 5);
    const offset = end ? end + 240 : 0;
    const baseline = i * 2.7;
    baselines.push(baseline);
    for (let j = 0; j < path.length; j += 5) {
      const x = path[j],
        y = path[j + 1] + baseline;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      end = offset + path[j + 3];
      points.push([x, y, 0.004 + 0.048 * path[j + 2], end, path[j + 4]]);
    }
  }
  if (!points.length) return null;
  const width = right - left + 0.3,
    height = bottom - top + 0.28;
  const pixelsHigh = Math.min(
    3000,
    Math.max(760, Math.round((2400 * height) / width)),
  );
  const scale = Math.min(2240 / width, pixelsHigh / height, 470);
  const dx = 1200 - ((left + right) * scale) / 2,
    dy = pixelsHigh / 2 - ((top + bottom) * scale) / 2;
  for (const p of points) {
    p[0] = dx + p[0] * scale;
    p[1] = dy + p[1] * scale;
    p[2] *= scale;
  }
  return {
    points,
    end,
    scale,
    pixelsHigh,
    baselines: baselines.map((y) => dy + y * scale),
  };
}

function update() {
  ranges.forEach((range) => (range.previousElementSibling.textContent = range.value));
  const source = text.value.normalize("NFC").replaceAll("\t", " ");
  $("#count").textContent = text.value.length + " / 128";
  scene = layout(source);
  const invalid = source.trim() && !scene;
  $("#message").textContent = invalid
    ? "This text contains a character the pen cannot draw. Use French letters, numbers and punctuation."
    : "";
  text.setAttribute("aria-invalid", String(!!invalid));
  paper.setAttribute(
    "aria-label",
    scene ? source + " in " + hands[hand][0] : "Blank sheet",
  );
  play.disabled = slider.disabled = !scene;
  elapsed = scene?.end || 0;
  stop();
  redraw();
}

function render(canvas) {
  const height = scene?.pixelsHigh || 760;
  if (canvas.height !== height) canvas.height = height;
  canvas.classList.toggle("multiline", height > 760);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, height);
  if (!scene) return;
  const pixel =
    Math.max(
      canvas.width / Math.max(1, canvas.clientWidth),
      height / Math.max(1, canvas.clientHeight),
    ) / canvas.ownerDocument.defaultView.devicePixelRatio;
  if ($("#guide").checked) {
    ctx.fillStyle = "#ded9cc";
    for (const baseline of scene.baselines) {
      for (let i = -3; i <= 2; i++)
        ctx.fillRect(
          0,
          Math.round(baseline + i * 0.42 * scene.scale),
          canvas.width,
          Math.max(pixel, i === 0 ? 3 : 2),
        );
    }
  }
  ctx.strokeStyle = "#172831";
  ctx.lineCap = "round";
  const points = scene.points;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (a[3] >= elapsed) break;
    if (!b[4]) continue;
    const t = Math.min(1, (elapsed - a[3]) / (b[3] - a[3]));
    ctx.lineWidth = Math.max(pixel, (a[2] + b[2]) / 2);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    ctx.stroke();
  }
}

function redraw() {
  render(paper);
  if (projection && !projection.win.closed) render(projection.canvas);
  slider.value = scene ? Math.round((1000 * elapsed) / scene.end) : 0;
  $(".controls output").value =
    (elapsed / 1000).toFixed(1) +
    " / " +
    ((scene?.end || 0) / 1000).toFixed(1) +
    " s";
}

function stop() {
  clock.cancelAnimationFrame(frame);
  frame = null;
  play.textContent = scene && elapsed < scene.end ? "Play" : "Replay";
}

function tick() {
  const now = performance.now();
  elapsed = Math.min(
    scene.end,
    elapsed + (now - previous) * Number($("#speed").value),
  );
  previous = now;
  redraw();
  if (elapsed >= scene.end) stop();
  else frame = clock.requestAnimationFrame(tick);
}

function reschedule() {
  const running = frame !== null;
  if (running) clock.cancelAnimationFrame(frame);
  clock =
    document.hidden && projection && !projection.win.closed
      ? projection.win
      : window;
  if (running) frame = clock.requestAnimationFrame(tick);
}

function toggle() {
  if (frame !== null) {
    stop();
    return;
  }
  if (elapsed >= scene.end) elapsed = 0;
  play.textContent = "Pause";
  previous = performance.now();
  clock = document.hidden && projection ? projection.win : window;
  frame = clock.requestAnimationFrame(tick);
}

function openProjection() {
  if (projection && !projection.win.closed) {
    projection.win.focus();
    return;
  }
  const win = window.open("", "_blank", "popup,width=1120,height=660");
  $("#popup-error").textContent = win
    ? ""
    : "Allow pop-up windows for this site and try again.";
  if (!win) return;
  // Share the in-memory scene only. No user text in URLs, storage or markup.
  const doc = win.document;
  doc.title = "InkCommons Cursive";
  doc.documentElement.lang = "en";
  doc.body.style.cssText = "margin:0;background:#fffdf7";
  const canvas = doc.createElement("canvas");
  canvas.width = paper.width;
  canvas.style.cssText =
    "display:block;width:100vw;height:100vh;object-fit:contain";
  doc.body.append(canvas);
  projection = { win, canvas };
  $("#project").textContent = "Focus writing window ↗";
  win.addEventListener("resize", () => render(canvas));
  win.addEventListener("pagehide", () => {
    if (projection?.win !== win) return;
    projection = null;
    $("#project").textContent = "Open writing window ↗";
    reschedule();
  });
  reschedule();
  render(canvas);
}

async function start() {
  const response = await fetch("engine.wasm");
  if (!response.ok) throw new Error("Cannot load the cursive engine");
  const { instance } = await WebAssembly.instantiate(
    await response.arrayBuffer(),
  );
  engine = instance.exports;
  controls();
  $("#player").hidden = false;
  selectHand(hand);
  $("#fallback").hidden = true;
}
start().catch((error) => {
  console.error(error);
  $("#player").hidden = true;
  $("#failure").hidden = false;
});
