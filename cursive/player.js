"use strict";

const $ = (selector) => document.querySelector(selector);
const paper = $("#preview"),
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
let editor,
  engine,
  hand = 2,
  scene,
  projection;
let elapsed = 0,
  frame = null,
  previous,
  clock = window;

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let typing = null;
let pastePrefix;
let palette;
function setPalette() {
  const root = getComputedStyle(document.documentElement);
  const color = (name) => root.getPropertyValue("--" + name).trim();
  palette = {
    sheet: color("sheet"),
    stroke: color("stroke"),
    guide: color("guide"),
    paper: color("paper-rule"),
    paperStrong: color("paper-strong"),
    margin: color("paper-margin"),
    rule: color("rule"),
    selection: color("selection"),
    grips: [color("right-grip"), color("red")],
  };
  if (projection && !projection.win.closed)
    projection.win.document.body.style.backgroundColor = palette.sheet;
  if (editor) {
    editor.paint();
    redraw();
  }
}
setPalette();
window.addEventListener("inkcommons-theme", setPalette);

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

let view = "right",
  focusBar = null,
  nextBar = 0;
const sides = ["Right-handed", "Left-handed"];
const writers = [];
function setupWriters() {
  for (const name of sides) {
    const panel =
      $("#writer-options").content.firstElementChild.cloneNode(true);
    panel.querySelector("legend").textContent = name;
    const position = panel.querySelector(".position"),
      bar = panel.querySelector(".bar"),
      paperAngle = panel.querySelector(".paper-angle"),
      penAngle = panel.querySelector(".pen-angle");
    for (const input of [position, bar, paperAngle, penAngle]) {
      input.oninput = update;
    }
    writers.push({ panel, position, bar, paperAngle, penAngle });
    $("#writers").append(panel);
  }
  for (const button of $("#view").children) {
    button.onclick = () => {
      view = button.dataset.view;
      for (const other of $("#view").children)
        other.setAttribute("aria-pressed", other === button);
      update();
    };
  }
  $("#nib").onchange = redraw;
  $("#watch").onclick = watchBar;
}

function watchBar() {
  if (!scene?.bars.length) {
    text.value = "petite";
    update();
  }
  finishTyping();
  stop();
  const bar = scene.bars[nextBar++ % scene.bars.length];
  elapsed = bar.start;
  toggle();
  focusBar = bar;
}

function controls() {
  setupWriters();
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
  $("#reset").onclick = () => {
    for (const writer of writers) {
      writer.position.value =
        writer.bar.value =
        writer.paperAngle.value =
        writer.penAngle.value =
          "0";
    }
    $("#capitals").value = "0";
    $("#nib").checked = true;
    selectHand(hand);
  };
  $("#sample").onchange = (event) => {
    text.value = event.target.value;
    event.target.selectedIndex = 0;
    update();
  };
  // Keep the browser in charge of clipboard access, maxlength and undo.
  // InputEvent.data can be null or contain more than was actually inserted.
  const capturePaste = () => {
    pastePrefix = text.value.slice(0, text.selectionStart).normalize("NFC");
  };
  text.addEventListener("paste", capturePaste);
  text.addEventListener("beforeinput", (event) => {
    if (event.inputType?.startsWith("insertFromPaste")) capturePaste();
  });
  text.oninput = update;
  text.addEventListener("compositionend", update);
  $("#animate-input").onchange = () => {
    if (!typing?.paste) finishTyping();
  };
  $("#animate-paste").onchange = () => {
    if (typing?.paste) finishTyping();
  };
  reducedMotion.addEventListener("change", finishTyping);
  $("#capitals").onchange = update;
  $("#marks").onchange = $("#lift").onchange = update;
  $("#guide").onchange = () => {
    editor.paint();
    redraw();
  };
  $("#project").onclick = openProjection;
  play.onclick = toggle;
  slider.oninput = () => {
    const position = slider.valueAsNumber;
    finishTyping();
    elapsed = (position * scene.end) / 1000;
    if (position === 1000) activeLine = scene.rows.length - 1;
    stop();
    redraw();
  };
  $("#preview-window").addEventListener("scroll", () => render(paper));
  window.addEventListener("resize", redraw);
  document.addEventListener("visibilitychange", reschedule);
  window.addEventListener("pagehide", () => {
    stop();
    projection?.win.close();
  });
}

// One coordinate system throughout a typing session. Reserve space above
// and below the baseline even before a letter with an accent or loop appears.
const scale = 225,
  pitch = 760,
  originX = 205,
  originY = 495;

function paragraphs(source) {
  let offset = 0;
  return source.split("\n").map((line) => {
    const row = { line, offset, ink: [] };
    offset += line.length + 1;
    return row;
  });
}

function layout(source, side) {
  const { position, bar, paperAngle, penAngle } = writers[side];
  const grip = engine.set_writer(
    side,
    +position.value,
    +bar.value,
    +paperAngle.value,
    +penAngle.value,
  );
  const bars = [],
    rows = [];
  const points = [],
    baselines = [];
  let end = 0;
  const options = ranges.map((range) => range.valueAsNumber);
  let context = 0;
  function shape(line, i) {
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
      +$("#capitals").value,
      context,
    );
    if (!count) return null;
    // A subsequent layout can reuse the buffer or grow WebAssembly memory.
    const ptr = engine.points();
    const path = new Float64Array(engine.memory.buffer, ptr, count * 6);
    return path;
  }
  const lines = paragraphs(source);
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i];
    rows.push(row);
    // Reconstruct the context from the original text, including skipped
    // whitespace. A visual wrap alone never starts a new sentence.
    context = 0;
    for (const ch of source.slice(0, row.offset))
      context = engine.capital_after(context, ch.codePointAt(0));
    if (!row.line.trim()) continue;
    let path = shape(row.line, i);
    if (!path) return null;
    // Fit by actual pen extent. A very long word can break without losing
    // a character. Recheck the terminal flourish after each split.
    let remainder = "";
    while (row.line.length > 1) {
      let fit = row.line.length;
      for (let j = 0; j < path.length; j += 6) {
        if (originX + path[j] * scale > 2340) fit = Math.min(fit, path[j + 5]);
      }
      if (fit === row.line.length) break;
      const space = row.line.lastIndexOf(" ", fit);
      const cut = space > 0 ? space : Math.max(1, fit);
      remainder = row.line.slice(cut) + remainder;
      row.line = row.line.slice(0, cut);
      if (!row.line.trim()) break;
      path = shape(row.line, i);
      if (!path) return null;
    }
    const { line } = row;
    if (remainder) {
      const skip = Number(remainder.startsWith(" "));
      lines.splice(i + 1, 0, {
        line: remainder.slice(skip),
        offset: row.offset + line.length + skip,
        ink: [],
      });
    }
    if (!line.trim()) continue;
    row.start = end ? end + 240 : 0;
    const offset = end ? end + 240 : 0;
    const baseline = (i * pitch) / scale;
    baselines.push(baseline);
    const chars = Array.from(line),
      seen = new Set();
    for (let j = 0; j < path.length; j += 6) {
      const x = path[j],
        y = path[j + 1] + baseline;
      end = offset + path[j + 3];
      const letter = path[j + 5];
      // Retain the original line coordinates for editing. The replay below
      // is independently fitted to the sheet and follows the playback clock.
      if ((view === "left") === Boolean(side))
        row.ink.push([
          x,
          path[j + 1],
          0.004 + 0.048 * path[j + 2],
          path[j + 3],
          path[j + 4],
          letter,
        ]);
      // The t-bar begins at a lift that revisits its letter. An immediate
      // return to the baseline leads into the next letter instead.
      if (
        !path[j + 4] &&
        chars[letter] === "t" &&
        seen.has(letter) &&
        path[j + 11] === letter &&
        path[j + 10]
      ) {
        let k = j + 6;
        while (k + 6 < path.length && path[k + 10]) k += 6;
        bars.push({
          start: end,
          end: offset + path[k + 3],
          reverse: path[k] < x,
        });
      }
      seen.add(letter);
      points.push([
        x,
        y,
        0.004 + 0.048 * path[j + 2],
        end,
        path[j + 4],
        row.offset + letter,
      ]);
    }
  }
  if (!points.length) return null;
  const pixelsHigh = rows.length * pitch;
  const dx = originX,
    dy = originY;
  for (const p of points) {
    p[0] = dx + p[0] * scale;
    p[1] = dy + p[1] * scale;
    p[2] *= scale;
  }
  return {
    points,
    rows,
    bars,
    side,
    grip,
    end,
    scale,
    pixelsHigh,
    baselines: baselines.map((y) => dy + y * scale),
  };
}

// Normalize the time spent drawing each letter independently. Delayed dots
// and accents should not wait for the rest of the word during a local edit.
function letterTimes(points) {
  const durations = new Map();
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (!p[4]) continue;
    const start = durations.get(p[5]) ?? 0;
    p[6] = start;
    p[7] = start + Math.max(0.01, p[3] - points[i - 1][3]);
    durations.set(p[5], p[7]);
  }
  for (const p of points)
    if (p[4]) {
      p[6] /= durations.get(p[5]);
      p[7] /= durations.get(p[5]);
    }
  return durations;
}

function finishTyping() {
  if (!typing) return;
  if (typing.paste) activeLine = lineAt(typing.end);
  stop();
  editor.reveal();
  redraw();
}

function lineAt(index) {
  return Math.max(
    0,
    scene.rows.findLastIndex((r) => r.offset <= index),
  );
}

function update(event) {
  ranges.forEach(
    (range) => (range.previousElementSibling.textContent = range.value),
  );
  const source = text.value.normalize("NFC").replaceAll("\t", " ");
  $("#count").textContent = text.value.length + " / 128";
  for (const [side, writer] of writers.entries()) {
    writer.panel.hidden = view !== "both" && side !== Number(view === "left");
    for (const angle of [writer.paperAngle, writer.penAngle])
      angle.previousElementSibling.textContent = angle.value + "°";
  }
  scene = layout(source, Number(view === "left"));
  if (scene && view === "both") {
    const other = layout(source, 1);
    // Each bar has the same sample count in either direction. A lifted
    // pen travels a different distance. Lock comparison to one timeline.
    if (!other || other.points.length !== scene.points.length)
      throw new Error("Unmatched pen paths");
    other.points.forEach((point, i) => (point[3] = scene.points[i][3]));
    other.end = scene.end;
    other.bars.forEach((bar, i) => {
      bar.start = scene.bars[i].start;
      bar.end = scene.bars[i].end;
    });
    scene.other = other;
  }
  nextBar = 0;
  $("#compare-note").hidden = view !== "both";
  $("#watch").hidden = !scene || (!scene.bars.length && view !== "both");
  $("#watch").textContent = scene?.bars.length
    ? "Watch a t-bar in slow motion"
    : "Load “petite” to compare t-bars";

  const invalid = source.trim() && !scene;
  $("#message").textContent = invalid
    ? "This text contains a character the pen cannot draw. Use French letters, numbers and punctuation."
    : "";
  text.setAttribute("aria-invalid", String(!!invalid));
  paper.setAttribute(
    "aria-label",
    scene
      ? source +
          " in " +
          hands[hand][0] +
          ", " +
          (scene.other ? [scene, scene.other] : [scene])
            .map((item) => {
              const bar = item.bars[0];
              return (
                sides[item.side] +
                (bar
                  ? bar.reverse
                    ? ", t crossed right to left"
                    : ", t crossed left to right"
                  : "")
              );
            })
            .join(". ")
      : "Blank sheet",
  );
  play.disabled = slider.disabled = !scene;
  elapsed = scene?.end || 0;
  const pending = typing;
  stop();
  const paste = !!event?.inputType?.startsWith("insertFromPaste");
  const prefix = pastePrefix;
  pastePrefix = undefined;
  const animate = paste
    ? $("#animate-paste").checked
    : (event?.inputType === "insertText" || event?.type === "compositionend") &&
      !event.isComposing &&
      event.data?.normalize("NFC").length === 1 &&
      $("#animate-input").checked;
  const caret = text.value.slice(0, text.selectionEnd).normalize("NFC").length;
  if (scene && animate && !reducedMotion.matches) {
    const end = caret;
    let start = end - 1;
    if (paste) {
      // A pasted combining accent can change the preceding letter.
      const length =
        prefix?.length ??
        Math.max(
          0,
          end -
            (event.data?.replace(/\r\n?/g, "\n").normalize("NFC").length ?? 0),
        );
      start =
        prefix && !source.startsWith(prefix.replaceAll("\t", " "))
          ? length - 1
          : length;
    }
    const durations = letterTimes(scene.points);
    if (scene.other) letterTimes(scene.other.points);
    for (const row of scene.rows) letterTimes(row.ink);
    // Keep an unfinished stroke when several keystrokes land in one frame.
    const continuing = !paste && !pending?.paste && pending?.end === start;
    const queue = continuing ? pending.queue : [];
    for (let i = start; i < end; i++) if (durations.has(i)) queue.push(i);
    if (queue.length) {
      typing = {
        end,
        queue,
        paste,
        progress: continuing ? pending.progress : 0,
      };
      if (!continuing) previous = performance.now();
      clock = document.hidden && projection ? projection.win : window;
      frame = clock.requestAnimationFrame(tick);
    }
  }
  activeLine = event?.target === text && scene ? lineAt(caret) : 0;
  editor.layout(scene?.rows ?? paragraphs(source), {
    invalid: !!invalid,
    left: view === "left",
    grip: scene?.grip,
    slant: ranges[0].valueAsNumber,
    space: ranges[1].valueAsNumber * ranges[3].valueAsNumber,
  });
  redraw();
}

let activeLine = 0;
function render(canvas, follow = false) {
  const height = scene?.pixelsHigh || 760;
  const compare = !!scene?.other,
    stacked = compare && canvas.clientWidth < 720;
  const header = compare ? (stacked ? 214 : 150) : 0;
  const row = height + header;
  const outputHeight = compare ? (stacked ? row * 2 : Math.ceil(row / 2)) : row;
  // Only allocate the visible part of a long sheet. The virtual paper
  // grows vertically, without changing the horizontal scale or pitch.
  const roll = canvas.parentElement,
    viewport = roll.parentElement;
  const ratio = Math.max(1, canvas.clientWidth) / canvas.width;
  const win = canvas.ownerDocument.defaultView;
  const factor = compare && !stacked ? 0.5 : 1;
  const lineHeight = pitch * factor * ratio;
  // Always allow one complete line in the page preview. The separate
  // writing window can be shorter than a line, even at full height.
  const maxHeight =
    canvas === paper
      ? Math.max(240, lineHeight, win.innerHeight * 0.58)
      : win.innerHeight;
  const visible = Math.min(outputHeight, 3000, Math.ceil(maxHeight / ratio));
  roll.style.height = Math.ceil(outputHeight * ratio) + "px";
  viewport.style.height = Math.ceil(visible * ratio) + "px";
  if (canvas.height !== visible) canvas.height = visible;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!scene) return;
  if (follow) {
    const top = (header + activeLine * pitch) * factor * ratio;
    // Clamp to a closed interval of whole CSS pixels. When no such
    // position exists, pin the centre instead of chasing alternate edges.
    const low = Math.ceil(top + lineHeight - viewport.clientHeight);
    const high = Math.floor(top);
    const target =
      low > high
        ? Math.round(top + (lineHeight - viewport.clientHeight) / 2)
        : Math.max(low, Math.min(high, viewport.scrollTop));
    if (Math.abs(viewport.scrollTop - target) >= 0.5)
      viewport.scrollTop = target;
  }
  const pixel =
    Math.max(
      canvas.width / Math.max(1, canvas.clientWidth),
      canvas.height / Math.max(1, canvas.clientHeight),
    ) / factor;
  for (const item of compare ? [scene, scene.other] : [scene]) {
    ctx.save();
    ctx.translate(0, -viewport.scrollTop / ratio);
    ctx.scale(factor, factor);
    if (compare) {
      ctx.translate(
        stacked ? 0 : 2400 * item.side,
        stacked ? row * item.side : 0,
      );
      if (item.side) {
        ctx.fillStyle = palette.rule;
        if (stacked) ctx.fillRect(0, 0, 2400, pixel);
        else ctx.fillRect(0, 0, pixel, row);
      }
      const bar = item.bars[0];
      ctx.fillStyle = palette.grips[item.side];
      ctx.font =
        "600 " +
        Math.round(Math.min(header * 0.68, Math.max(52, 13 * pixel))) +
        "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        sides[item.side] + (bar ? (bar.reverse ? "  ·  t ←" : "  ·  t →") : ""),
        1200,
        header * 0.74,
      );
      ctx.translate(0, header);
    }
    ctx.beginPath();
    ctx.rect(0, 0, 2400, height);
    ctx.clip();
    drawPath(
      ctx,
      item,
      pixel / canvas.ownerDocument.defaultView.devicePixelRatio,
      pixel,
    );
    ctx.restore();
  }
}

function traceInk(ctx, points, pixel, until = Infinity, offset = 0) {
  ctx.strokeStyle = palette.stroke;
  ctx.lineCap = "round";

  let tip = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (!b[4]) {
      if (!typing && a[3] <= until) tip = null;
      continue;
    }
    const letter = offset + b[5];
    const drawing = typing && letter === typing.queue[0];
    if (typing && letter > typing.queue[0] && letter < typing.end) continue;
    const start = drawing ? b[6] : a[3],
      end = drawing ? b[7] : b[3];
    const limit = drawing ? typing.progress : until;
    if (start > limit) continue;
    const t = Math.min(1, (limit - start) / (end - start));
    ctx.lineWidth = Math.max(pixel, (a[2] + b[2]) / 2);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    const x = a[0] + (b[0] - a[0]) * t,
      y = a[1] + (b[1] - a[1]) * t;
    ctx.lineTo(x, y);
    if (drawing || (!typing && end >= limit)) tip = [x, y];
    ctx.stroke();
  }

  return tip;
}

function drawPath(ctx, item, pixel, cssPixel) {
  // Lines are pitch / 8 apart, so consecutive bands tile the sheet.
  for (const baseline of item.baselines)
    drawPaper(ctx, $("#guide").value, {
      left: 0,
      width: 2400,
      baseline,
      interline: pitch / 8,
      from: -4,
      to: 4,
      margin: originX / 2,
      thin: Math.max(pixel, 2),
      thick: Math.max(pixel, 3),
    });
  const tip = traceInk(ctx, item.points, pixel, elapsed);

  if (
    tip &&
    (typing || (elapsed > 0 && elapsed < scene.end)) &&
    $("#nib").checked
  ) {
    // A compact grip points from the nib toward the writer's hand.
    const unit = Math.min(cssPixel, 10);
    ctx.save();
    ctx.translate(...tip);
    ctx.rotate((item.grip * Math.PI) / 180);
    ctx.scale(unit, unit);
    ctx.fillStyle = palette.grips[item.side];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(9, -3.3);
    ctx.lineTo(28, -3.3);
    ctx.lineTo(28, 3.3);
    ctx.lineTo(9, 3.3);
    ctx.closePath();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = palette.sheet;
    ctx.stroke();
    ctx.fill();
    ctx.fillRect(30, -3.3, 3, 6.6);
    ctx.beginPath();
    ctx.arc(0, 0, 2.4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }
}

function redraw() {
  if (typing?.paste) activeLine = lineAt(typing.queue[0]);
  else if (scene && !typing && elapsed < scene.end)
    activeLine = Math.max(
      0,
      scene.rows.findLastIndex((r) => r.start <= elapsed),
    );
  render(paper, true);
  if (projection && !projection.win.closed) render(projection.canvas, true);
  slider.value = scene ? Math.round((1000 * elapsed) / scene.end) : 0;
  $(".controls output").value =
    (elapsed / 1000).toFixed(1) +
    " / " +
    ((scene?.end || 0) / 1000).toFixed(1) +
    " s";
}

function stop() {
  typing = null;
  focusBar = null;
  clock.cancelAnimationFrame(frame);
  frame = null;
  play.textContent = scene && elapsed < scene.end ? "Play" : "Replay";
}

function tick() {
  const now = performance.now();
  if (typing) {
    const backlog = typing.queue.length;
    const speed =
      Number($("#speed").value) *
      (typing.paste ? 1 : Math.min(5, 1 + (backlog - 1) * 0.55));
    typing.progress += ((now - previous) * speed) / 260;
    previous = now;
    while (typing.progress >= 1 && typing.queue.length) {
      typing.progress -= 1;
      typing.queue.shift();
    }
    if (!typing.queue.length) {
      finishTyping();
      return;
    }
    if (typing.paste) editor.reveal();
    else editor.paint();
    redraw();
    frame = clock.requestAnimationFrame(tick);
    return;
  }
  const until = focusBar?.end ?? scene.end;
  const rate = focusBar
    ? (focusBar.end - focusBar.start) / 1400
    : Number($("#speed").value);
  elapsed = Math.min(until, elapsed + (now - previous) * rate);
  previous = now;
  redraw();
  if (elapsed >= until) stop();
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
  finishTyping();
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
  doc.body.style.margin = "0";
  doc.body.style.backgroundColor = palette.sheet;
  const canvas = doc.createElement("canvas");
  canvas.width = paper.width;
  doc.body.style.display = "grid";
  doc.body.style.minHeight = "100vh";
  doc.body.style.alignItems = "center";
  const viewport = doc.createElement("div"),
    roll = doc.createElement("div");
  viewport.style.cssText = "overflow:auto;scrollbar-gutter:stable;width:100vw";
  canvas.style.cssText =
    "position:sticky;top:0;display:block;width:100%;height:auto";
  roll.append(canvas);
  viewport.append(roll);
  doc.body.append(viewport);
  viewport.addEventListener("scroll", () => render(canvas));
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
  render(canvas, true);
}

async function start() {
  const response = await fetch("engine.wasm?v=d166878");
  if (!response.ok) throw new Error("Cannot load the cursive engine");
  const { instance } = await WebAssembly.instantiate(
    await response.arrayBuffer(),
  );
  engine = instance.exports;
  editor = createCursiveInput(text, traceInk);
  controls();
  $("#player").hidden = false;
  selectHand(hand);
  $("#fallback").hidden = true;
  if (location.hash === "#compare") {
    text.value = "petite";
    $('[data-view="both"]').click();
    // Start partway through the first t-bar, with no automatic motion.
    const bar = scene.bars[0];
    elapsed = bar.start + 0.28 * (bar.end - bar.start);
    stop();
    redraw();
    $(window.innerWidth < 720 ? ".writer-tools" : "#player").scrollIntoView({
      block: "start",
      behavior: "instant",
    });
  }
}
start().catch((error) => {
  console.error(error);
  $("#player").hidden = true;
  $("#failure").hidden = false;
});
