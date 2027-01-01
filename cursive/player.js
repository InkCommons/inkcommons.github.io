"use strict";

const $ = (selector) => document.querySelector(selector);
// English stays inline. lang.js supplies the French for each key.
const i18n = window.InkCommonsI18n;
const tr = (key, english) => i18n.text("cursive." + key, english);
const handKeys = ["everyday", "connected", "anglaise", "ronde", "manuscript",
  "ecole", "anglaise-1900", "traditionnelle", "ecriture-a", "ecriture-b"];
const handText = (i, part) =>
  tr(`hand.${handKeys[i]}.${["name", "era", "text"][part]}`, hands[i][part]);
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
  [
    "École",
    "Éduscol 2020 · approximation",
    "This InkCommons approximation draws on Éduscol’s 2020 guidance. Choose ornate or block capitals. Ruled loops reach three interlines above and two below the baseline. Ruled 2 uses two above and one below. The pen lifts before o, a, c, d, g, q and x, then adds accents after the word.",
  ],
  [
    "Anglaise 1900",
    "c. 1880–1950",
    "Slanted school anglaise with a steel nib: shaded downstrokes, lead-ins from the baseline and small eyelets. An interpretation of period plates.",
  ],
  [
    "Traditionnelle",
    "1965–1990",
    "Upright ballpoint cursive for Seyès ruling: lead-ins from the baseline, eyelets on r and v, upper loops three interlines high.",
  ],
  [
    "Écriture A",
    "DGESCO 2013 · approximation",
    "An InkCommons approximation of DGESCO’s 2013 model A. Watch the short hook on o meet the next letter at half height. The final s closes on the left without an exit stroke.",
  ],
  [
    "Écriture B",
    "DGESCO 2013 · approximation",
    "An InkCommons approximation of DGESCO’s 2013 model B. The letters g, j and y end in hooks. Look for print-like r, s and z and a detached j.",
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

// The text field's limit. The engine shapes at most 128 characters per call,
// so layout() wraps longer text into rows and shapes each one separately.
const textLimit = 5000;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let typing = null;
let pastePrefix;
// An eraser rubs out deleted ink on the sheet before the new layout appears.
let erasing = null,
  shownSource = "",
  selectionBefore = null;
let palette;
function setPalette() {
  const root = getComputedStyle(document.documentElement);
  const color = (name) => root.getPropertyValue("--" + name).trim();
  palette = {
    sheet: color("sheet"),
    desk: color("paper"),
    stroke: color("stroke"),
    guide: color("guide"),
    paper: color("paper-rule"),
    paperStrong: color("paper-strong"),
    margin: color("paper-margin"),
    rule: color("rule"),
    selection: color("selection"),
    grips: [color("right-grip"), color("red")],
  };
  if (editor) {
    editor.paint();
    redraw();
  }
}
setPalette();
window.addEventListener("inkcommons-theme", setPalette);

function selectHandText() {
  $(".notes h2").textContent = handText(hand, 0);
  $("#description").textContent = handText(hand, 2);
}

// Choose a school preset without overwriting the saved paper preference.
function applySchoolPreset() {
  const school = $("#school");
  const lined = handKeys[hand] === "ecole" && school.value !== "free";
  $("#school-label").hidden = school.hidden = handKeys[hand] !== "ecole";
  $("#capitals").closest("label").hidden = lined;
  $("#capitals").disabled = lined;
  if (lined) $("#seyes").checked = true;
}

function selectHand(index) {
  hand = index;
  applySchoolPreset();
  Array.from($("#hands").children).forEach((btn, i) =>
    btn.setAttribute("aria-pressed", i === hand),
  );
  selectHandText();
  const address = engine.preset(hand);
  const preset = [...new Float64Array(engine.memory.buffer, address, 6), 0.84];
  ranges.forEach((range, i) => (range.value = preset[i]));
  $("#lift").checked = false;
  update();
}

let view = "right",
  focusBar = null,
  nextBar = 0;
const sides = ["Right-handed", "Left-handed"];
const sideText = (side) => tr(["right", "left"][side], sides[side]);
const markNames = ["Accents and cedillas", "Dots on i and j", "Lowercase t bars"];
const markTimes = ["After the letter", "At the next lift", "At the end of the word"];

// Refresh the labels built here when the interface language changes.
function relabel() {
  writers.forEach((writer, side) => {
    writer.panel.querySelector("legend").textContent = sideText(side);
    writer.marks.forEach((select, i) => {
      select.previousSibling.textContent = tr("mark." + i, markNames[i]);
      [...select.options].forEach(
        (option, j) => (option.text = tr("mark.time." + j, markTimes[j])),
      );
    });
  });
  [...$("#hands").children].forEach((button, i) => {
    button.firstChild.textContent = handText(i, 1);
    button.lastChild.textContent = handText(i, 0);
  });
  // The template's labels hold a text node before their control.
  const fields = [[".position", "Hand position"], [".bar", "Lowercase t bar"],
    [".paper-angle", "Paper rotation "], [".pen-angle", "Pen angle "]];
  for (const writer of writers) {
    fields.forEach(([selector, english], i) => {
      const label = writer.panel.querySelector(selector).closest("label");
      label.firstChild.textContent = tr("field." + i, english);
    });
  }
  ranges.forEach((range, i) => {
    const name = tr("setting." + i, settings[i][0]);
    range.parentElement.firstChild.textContent = name;
    range.setAttribute("aria-label", name);
  });
}
const writers = [];
function setupWriters() {
  for (const name of sides) {
    const panel =
      $("#writer-options").content.firstElementChild.cloneNode(true);
    panel.querySelector("legend").textContent = name;
    i18n.translate(panel);
    const position = panel.querySelector(".position"),
      bar = panel.querySelector(".bar"),
      paperAngle = panel.querySelector(".paper-angle"),
      penAngle = panel.querySelector(".pen-angle");
    for (const input of [position, bar, paperAngle, penAngle]) {
      input.oninput = update;
    }
    const marks = markNames.map((name) => {
      const label = document.createElement("label");
      label.append(name);
      const select = document.createElement("select");
      markTimes.forEach((time, i) => select.add(new Option(time, String(i + 1))));
      select.value = "2";
      select.onchange = update;
      label.append(select);
      panel.querySelector(".mark-timing").append(label);
      return select;
    });
    writers.push({ panel, position, bar, paperAngle, penAngle, marks });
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
    button.append(period, document.createTextNode(name));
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
  relabel();
  window.addEventListener("inkcommons-language", () => {
    relabel();
    selectHandText();
    update();
  });
  $("#reset").onclick = () => {
    for (const writer of writers) {
      for (const select of writer.marks) select.value = "2";
      writer.position.value =
        writer.bar.value =
        writer.paperAngle.value =
        writer.penAngle.value =
          "0";
    }
    $("#capitals").value = "0";
    $("#school").value = "free";
    $("#nib").checked = true;
    selectHand(hand);
  };
  $("#sample").onchange = (event) => {
    text.value = event.target.value;
    const example = event.target.selectedOptions[0].dataset.i18n;
    event.target.selectedIndex = 0;
    if (example === "cursive.sample.upper" || example === "cursive.sample.lower") {
      if (example === "cursive.sample.upper" && $("#school").value === "free") $("#capitals").value = "2";
      if (handKeys[hand] !== "ecole") return selectHand(handKeys.indexOf("ecole"));
    }
    update();
  };
  // Keep the browser in charge of clipboard access, maxlength and undo.
  // InputEvent.data can be null or contain more than was actually inserted.
  const capturePaste = () => {
    pastePrefix = text.value.slice(0, text.selectionStart).normalize("NFC");
  };
  text.addEventListener("paste", capturePaste);
  const nfcLength = (index) => text.value.slice(0, index).normalize("NFC").length;
  text.addEventListener("beforeinput", (event) => {
    if (event.inputType?.startsWith("insertFromPaste")) capturePaste();
    // Typing or pasting over a selection erases it first.
    selectionBefore = [nfcLength(text.selectionStart), nfcLength(text.selectionEnd)];
  });
  text.oninput = update;
  text.addEventListener("compositionend", update);
  $("#animate-input").onchange = () => {
    if (!typing?.paste) finishTyping();
  };
  $("#animate-paste").onchange = () => {
    if (typing?.paste) finishTyping();
  };
  $("#animate-erase").onchange = () => {
    if (erasing) finishTyping();
  };
  reducedMotion.addEventListener("change", finishTyping);
  $("#school").onchange = () => {
    applySchoolPreset();
    update();
    editor.sync();
  };
  $("#capitals").onchange = update;
  $("#lift").onchange = update;
  const guide = $("#guide");
  const presets = ["seyes", "squares", "lines"];
  let choice = location.hash.slice(1);
  if (!presets.includes(choice)) {
    try { choice = localStorage.getItem("inkcommons-paper"); } catch { /* Optional preference. */ }
  }
  if (presets.includes(choice)) guide.querySelector('[value="' + choice + '"]').checked = true;
  guide.onchange = () => {
    try { localStorage.setItem("inkcommons-paper", paperKind()); } catch { /* Storage is optional. */ }
    if (scene) {
      placeRows(scene);
      if (scene.other) placeRows(scene.other);
    }
    editor.sync();
    redraw();
  };
  for (const button of $("#placement").children)
    button.onclick = () => setPlacement(button.id);
  $("#format").onchange = () => {
    setFormat($("#format").value);
    update();
  };
  $("#zoom").onchange = redraw;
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
const continuous = {
  scale: 225, lineBox: 760, interline: 95, originX: 205, originY: 495,
  margin: 102.5, right: 60,
};
// Portrait paper uses ten drawing units per millimetre. Keep a little
// clearance after the red margin and before the right edge.
const formats = {
  a4: { width: 2100, height: 2970, margin: 400 },
  notebook: { width: 1700, height: 2200, margin: 320 },
};
const pageGap = 48;
let sheet = continuous;
// Full-screen letters: page, scroll or fit, and a page the reader chose.
let letterOverflow = null,
  letterPage = null;

function setFormat(name) {
  const size = formats[name];
  sheet = size ? {
    ...size, originX: size.margin + 30, originY: 200, right: 80,
    interline: 20, scale: 20 / 0.42, lineBox: 160,
  } : continuous;
  $("#zoom").hidden = !size;
  paper.width = sheet.width;
  if (projection) projection.canvas.width = paper.width;
}

function rulingStep() {
  return sheet.height && paperKind() === "squares" ? 25 : sheet.interline;
}

function paragraphs(source) {
  let offset = 0;
  return source.split("\n").map((line) => {
    const row = { line, offset, ink: [] };
    offset += line.length + 1;
    return row;
  });
}

// The short first shaping of long rows in layout(). Only the line break
// check turns it off, to compare with shaping whole rows.
let shapeProbe = true;
// Shapings of the last layout, per side. Typing in a long text then reshapes
// only the rows that changed: a shaping depends on the settings, the row's
// text, its index (the seed) and the capitalization context. Only the checks
// turn reuse off, to compare with shaping everything.
let shapeReuse = true;
const shapeCache = [new Map(), new Map()],
  shapeFits = new WeakMap();

function layout(source, side) {
  const { scale, originX } = sheet;
  const { position, bar, paperAngle, penAngle } = writers[side];
  const schedule = writers[side].marks.reduce(
    (mask, select, i) => mask | (Number(select.value) << (2 * i)),
    0,
  );
  if (!engine.set_marks(schedule)) throw new Error("Invalid mark schedule");
  const grip = engine.set_writer(
    side,
    +position.value,
    +bar.value,
    +paperAngle.value,
    +penAngle.value,
  );
  const bars = [],
    rows = [];
  const points = [];
  let end = 0;
  const options = ranges.map((range) => range.valueAsNumber);
  let context = 0;
  const capitals = $("#capitals").disabled ? 2 : +$("#capitals").value,
    school = handKeys[hand] === "ecole" ? $("#school").selectedIndex : 0,
    lift = +$("#lift").checked;
  const settingsKey = JSON.stringify([hand, options, lift, capitals, school, schedule,
    +position.value, +bar.value, +paperAngle.value, +penAngle.value]);
  const reused = shapeCache[side],
    shaped = new Map();
  shapeCache[side] = shaped;
  // The mark timings of the last shaping, one per point.
  let timings = null;
  function shape(line, i) {
    const key = i + "|" + context + "|" + line;
    const known = shapeReuse && (shaped.get(key) ?? (reused.get("") === settingsKey ? reused.get(key) : null));
    if (known) {
      shaped.set(key, known);
      timings = known.timings;
      return known.path;
    }
    const bytes = new TextEncoder().encode(line);
    const address = engine.input();
    new Uint8Array(engine.memory.buffer, address, 512).set(bytes);
    const count = engine.layout(
      bytes.length,
      hand,
      ...options,
      lift,
      0,
      7 + i,
      capitals,
      context,
      school,
    );
    if (!count) return null;
    // A subsequent layout can reuse the buffer or grow WebAssembly memory,
    // so keep copies.
    const path = new Float64Array(engine.memory.buffer, engine.points(), count * 6).slice();
    timings = new Uint8Array(engine.memory.buffer, engine.mark_timings(), count).slice();
    shaped.set(key, { path, timings });
    return path;
  }
  shaped.set("", settingsKey);
  // The first letter whose ink passes the right edge, or `length` when the
  // row fits. Remembered with the shaping, for the current sheet width.
  const edge = paper.width - sheet.right,
    edgeKey = edge + "|" + originX + "|" + scale;
  const fitOf = (path, length) => {
    const known = shapeFits.get(path);
    if (known?.key === edgeKey) return Math.min(known.fit, length);
    let fit = Infinity;
    for (let j = 0; j < path.length; j += 6)
      if (originX + path[j] * scale > edge) fit = Math.min(fit, path[j + 5]);
    shapeFits.set(path, { key: edgeKey, fit });
    return Math.min(fit, length);
  };
  const lines = paragraphs(source);
  // Where the last row overflowed (a letter index): the next row's probe
  // goes a few letters and one word beyond.
  let overflow = 0,
    read = 0;
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i];
    row.firstPoint = points.length;
    rows.push(row);
    // Reconstruct the context from the original text, including skipped
    // whitespace. A visual wrap alone never starts a new sentence.
    // Rows come in text order, so carry it on from the previous row.
    for (const ch of source.slice(read, row.offset))
      context = engine.capital_after(context, ch.codePointAt(0));
    read = row.offset;
    if (!row.line.trim()) continue;
    // The engine shapes at most 128 characters and 512 bytes. A long
    // letter paragraph starts with a first chunk, which the fit below then
    // shortens further.
    let remainder = "";
    if (row.line.length > 120 || new TextEncoder().encode(row.line).length > 480) {
      const space = row.line.lastIndexOf(" ", 120);
      const cut = space > 0 ? space : 120;
      remainder = row.line.slice(cut);
      row.line = row.line.slice(0, cut);
    }
    // Shaping costs about as much as the text is long, and on a narrow sheet
    // a row ends long before 120 characters. So a long row is first shaped
    // from a probe that ends one word after where the last row overflowed,
    // plus a few letters. Up to the start of the probe's last word, its
    // letters are placed as in the whole row: an overflow there gives the
    // same cut as the whole row would, and the row is cut at once. Otherwise
    // the whole row is shaped, as before.
    let path = null,
      blank = false,
      probed = false;
    const after = overflow ? row.line.indexOf(" ", overflow + 3) : -1;
    const probeEnd = after > 0 ? row.line.indexOf(" ", after + 1) : -1;
    const lastWord = after + 1;
    if (shapeProbe && probeEnd > 0 && row.line.slice(0, lastWord).trim()) {
      const probe = shape(row.line.slice(0, probeEnd), i);
      const fit = probe ? fitOf(probe, probeEnd) : probeEnd;
      if (fit < lastWord) {
        overflow = fit;
        probed = true;
        const space = row.line.lastIndexOf(" ", fit);
        const cut = space > 0 ? space : Math.max(1, fit);
        remainder = row.line.slice(cut) + remainder;
        row.line = row.line.slice(0, cut);
        blank = !row.line.trim();
        if (!blank) {
          path = shape(row.line, i);
          if (!path) return null;
        }
      }
    }
    if (!path && !blank) {
      path = shape(row.line, i);
      if (!path) return null;
    }
    // Fit by actual pen extent. A very long word can break without losing
    // a character. Recheck the terminal flourish after each split.
    // The row's own first overflow, when the probe did not find it.
    let first = !probed;
    while (!blank && row.line.length > 1) {
      const fit = fitOf(path, row.line.length);
      if (fit === row.line.length) break;
      if (first) overflow = fit;
      first = false;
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
    const chars = Array.from(line),
      seen = new Set();
    for (let j = 0; j < path.length; j += 6) {
      const x = path[j],
        y = path[j + 1];
      end = offset + path[j + 3];
      const letter = path[j + 5];
      const timing = timings[j / 6];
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
          timing,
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
        timing,
      ]);
    }
  }
  if (!points.length) return null;
  for (const p of points) {
    p[0] = originX + p[0] * scale;
    p[1] *= scale;
    p[2] *= scale;
  }
  const item = { points, rows, bars, side, schedule, grip, end, scale, baselines: [] };
  placeRows(item);
  return item;
}

// Move complete rows so changing paper preserves playback and typing progress.
// Only the first and last rows need the full outer margins for tall strokes.
function placeRows(item) {
  const { rows, points, baselines } = item;
  const { originY, lineBox, height } = sheet;
  item.pitch = gridPitch(paperKind(), rulingStep()) ?? (height || sheet.roll ? 80 : lineBox);
  const capacity = height ? 1 + Math.floor((height - originY - 100) / item.pitch) : rows.length;
  const pages = Math.ceil(rows.length / capacity);
  item.pixelsHigh = height
    ? pages * height + (pages - 1) * pageGap
    : lineBox + (rows.length - 1) * item.pitch;
  for (const [i, row] of rows.entries()) {
    const pageTop = height ? Math.floor(i / capacity) * (height + pageGap) : 0;
    const baseline = pageTop + originY + (i % capacity) * item.pitch;
    const shift = baseline - (baselines[i] ?? 0);
    baselines[i] = baseline;
    const end = rows[i + 1]?.firstPoint ?? points.length;
    for (let j = row.firstPoint; j < end; j++) points[j][1] += shift;
  }
}

// A point stores x, y, width, time, pen state, letter and mark timing.
// Negative keys identify supplementary strokes, independently of the body.
// Use the actual Rust stroke order even when a new letter postpones a mark.
// An ornate À can have a crossbar and an accent at different times.
// Keep the two timing bits in the key so they animate separately.
function strokeKey(letter, timing) {
  return timing ? ~((letter << 2) | timing) : letter;
}

function currentLetter() {
  for (const plan of typing.plans.values()) {
    const key = plan.queue[0];
    if (key !== undefined) return key < 0 ? ~key >> 2 : key;
  }
  return typing.end;
}

function planTyping(item, previous, start, end, source) {
  const keys = previous?.remaining;
  const durations = new Map();
  let lastBody = -1;
  for (let i = 1; i < item.points.length; i++) {
    const p = item.points[i];
    if (!p[4]) continue;
    const key = strokeKey(p[5], p[6]);
    if (!p[6]) lastBody = i;
    if (!keys?.has(key) && (p[5] < start || p[5] >= end)) continue;
    const elapsed = durations.get(key) ?? 0;
    p[7] = elapsed;
    p[8] = elapsed + Math.max(0.01, p[3] - item.points[i - 1][3]);
    durations.set(key, p[8]);
  }
  const queue = [...durations.keys()];
  const waiting = new Set();
  for (let i = 0; i < item.points.length; i++) {
    const p = item.points[i];
    if (!p[4]) continue;
    const key = strokeKey(p[5], p[6]);
    if (!durations.has(key)) continue;
    p[7] /= durations.get(key);
    p[8] /= durations.get(key);
    // A delimiter or an actual break in the path releases pending strokes.
    if (
      p[6] > 1 &&
      i > lastBody &&
      end === source.length &&
      /\p{L}$/u.test(source)
    )
      waiting.add(key);
  }
  // The input field uses the same points in line coordinates.
  let index = 0;
  for (const row of item.rows)
    for (const p of row.ink) {
      p[7] = item.points[index][7];
      p[8] = item.points[index][8];
      index++;
    }
  return {
    queue,
    waiting,
    remaining: new Set(queue),
    progress:
      previous?.queue[0] === queue[0] && previous ? previous.progress : 0,
  };
}

function advanceTyping(plan, delta, now) {
  if (!plan.queue.length) return;
  if (plan.waiting.has(plan.queue[0]) && now < typing.release) return;
  const speed =
    Number($("#speed").value) *
    (typing.paste ? 1 : Math.min(5, 1 + (plan.queue.length - 1) * 0.55));
  const duration = plan.queue[0] < 0 ? 145 : 260;
  plan.progress += (delta * speed) / duration;
  if (plan.progress >= 1) {
    plan.remaining.delete(plan.queue.shift());
    plan.progress = 0;
  }
}

// The characters an edit removed from the previous text, or null.
// Pure deletions leave the caret where the removed text started.
function removedRange(event, before, after, caret) {
  const type = event?.inputType;
  if (!type || event.isComposing) return null;
  let from, to;
  if (type.startsWith("delete")) {
    from = caret;
    to = caret + before.length - after.length;
  } else if (type.startsWith("insert") && selectionBefore?.[0] < selectionBefore?.[1]) {
    [from, to] = selectionBefore;
  } else return null;
  const kept = before.length - to;
  if (
    from < 0 || to <= from || to > before.length ||
    before.slice(0, from) !== after.slice(0, from) ||
    before.slice(to) !== after.slice(after.length - kept)
  ) {
    // Fall back to the common prefix and suffix of both texts.
    const shortest = Math.min(before.length, after.length);
    from = 0;
    while (from < shortest && before[from] === after[from]) from++;
    let suffix = 0;
    while (
      suffix < shortest - from &&
      before.at(-1 - suffix) === after.at(-1 - suffix)
    )
      suffix++;
    to = before.length - suffix;
  }
  return to > from ? { from, to, direction: /Backward/.test(type) ? -1 : 1, type } : null;
}

// Each removed segment gets a distance along the eraser's path: right to
// left for Backspace, left to right otherwise, one written row after another.
// Joins into and out of removed letters and their delayed marks go too.
function planErase(item, from, to, direction) {
  const inside = (p) => p[5] >= from && p[5] < to;
  const spans = new Map(),
    segments = [];
  let row = 0;
  for (let i = 1; i < item.points.length; i++) {
    while (item.rows[row + 1]?.firstPoint <= i) row++;
    const a = item.points[i - 1],
      b = item.points[i];
    if (!b[4] || !(inside(b) || inside(a))) continue;
    const span = spans.get(row) ?? { row, min: Infinity, max: -Infinity, top: Infinity, bottom: -Infinity };
    for (const p of [a, b]) {
      span.min = Math.min(span.min, p[0] - p[2]);
      span.max = Math.max(span.max, p[0] + p[2]);
      span.top = Math.min(span.top, p[1] - p[2]);
      span.bottom = Math.max(span.bottom, p[1] + p[2]);
    }
    spans.set(row, span);
    segments.push([i, row, (a[0] + b[0]) / 2]);
  }
  if (!segments.length) return null;
  const rows = [...spans.values()].sort((a, b) => direction * (a.row - b.row));
  let total = 0;
  for (const span of rows) {
    span.base = total;
    total += span.max - span.min;
  }
  const distance = new Map();
  for (const [i, index, x] of segments) {
    const span = spans.get(index);
    distance.set(i, span.base + (direction > 0 ? x - span.min : span.max - x));
  }
  // Keep the eraser readable on small page previews.
  const xHeight = item.scale * 0.42;
  return { distance, rows, total, front: 0, crumbs: [], xHeight, direction };
}

// About a third of a second for one letter, faster per letter for longer
// runs and never more than 1.5 s, so cutting a long text never blocks.
const eraseTime = (count) => Math.min(1500, 340 * count ** 0.7);
const eraseFade = 140;

function startErase(old, from, to, direction, now) {
  const sides = new Map();
  for (const item of old.other ? [old, old.other] : [old]) {
    const plan = planErase(item, from, to, direction);
    if (plan) sides.set(item.side, plan);
  }
  if (!sides.size) return null;
  return {
    old, from, to, direction, sides,
    start: now, now, deadline: now + eraseTime(to - from),
    fadeStart: null, line: 0, row: sides.values().next().value.rows[0].row,
  };
}

// Holding Backspace or Delete extends the same erasure on the original ink.
function extendErase(pending, removal, now) {
  const { from, to, direction } = removal;
  if (pending.fadeStart !== null || direction !== pending.direction) return null;
  let range;
  if (to === pending.from) range = [from, pending.to];
  else if (from === pending.from) range = [pending.from, pending.to + to - from];
  else return null;
  [pending.from, pending.to] = range;
  for (const [side, plan] of pending.sides) {
    const item = pending.old.side === side ? pending.old : pending.old.other;
    const next = planErase(item, ...range, direction);
    // The new path starts where the old one started, so keep the front.
    if (next) pending.sides.set(side, Object.assign(next, { front: plan.front, crumbs: plan.crumbs }));
  }
  // A held key keeps the eraser going a little behind the last deletion.
  pending.deadline = Math.max(pending.start + eraseTime(range[1] - range[0]), now + 180);
  return pending;
}

// Where the eraser is: its front moves steadily along the path while the
// rubber scrubs back and forth across the letters.
function eraserAt(plan, now, unit) {
  const front = Math.min(plan.front, plan.total);
  const span =
    plan.rows.find((r) => front <= r.base + r.max - r.min) ?? plan.rows.at(-1);
  const along = Math.min(front - span.base, span.max - span.min);
  const length = Math.max(1.6 * plan.xHeight, 28 * unit);
  const t = (now - erasing.start) / 90;
  const zigzag = 2 * Math.abs(2 * (t - Math.floor(t + 0.5))) - 1;
  const sweep = Math.sin((now - erasing.start) / 70);
  const middle = (span.top + span.bottom) / 2,
    reach = Math.max(0, (span.bottom - span.top) / 2 - length * 0.2);
  return {
    x: (plan.direction > 0 ? span.min + along : span.max - along) + 0.3 * length * zigzag,
    y: middle + reach * sweep,
    tilt: plan.direction * (0.35 + 0.12 * zigzag),
    length,
    row: span.row,
  };
}

function advanceErase(delta, now) {
  erasing.now = now;
  if (erasing.fadeStart === null) {
    const left = erasing.deadline - now;
    let done = true;
    for (const plan of erasing.sides.values()) {
      plan.front += left > 0 ? (plan.total - plan.front) * Math.min(1, delta / left) : plan.total;
      if (plan.front < plan.total - 0.5) done = false;
    }
    if (done || left <= 0) erasing.fadeStart = now;
  }
  for (const [side, plan] of erasing.sides) {
    plan.crumbs = plan.crumbs.filter((c) => now - c.born < 450);
    if (erasing.fadeStart !== null) continue;
    const at = eraserAt(plan, now, erasing.unit ?? 1);
    if (side === erasing.old.side) erasing.row = at.row;
    // Rubber crumbs fall behind the eraser.
    if (Math.random() < Math.min(1, delta / 30)) {
      plan.crumbs.push({
        x: at.x - plan.direction * at.length * (0.2 + 0.3 * Math.random()),
        y: at.y + at.length * (0.15 + 0.2 * Math.random()),
        vx: -plan.direction * (0.2 + Math.random()) * at.length / 900,
        vy: (0.3 + Math.random()) * at.length / 900,
        size: 0.04 + 0.04 * Math.random(),
        born: now,
      });
    }
  }
  return erasing.fadeStart === null || now - erasing.fadeStart < eraseFade;
}

function drawEraser(ctx, plan, side, unit, alpha) {
  const now = erasing.now;
  ctx.save();
  for (const c of plan.crumbs) {
    const age = now - c.born;
    ctx.globalAlpha = alpha * 0.55 * Math.max(0, 1 - age / 450);
    ctx.fillStyle = palette.stroke;
    ctx.beginPath();
    ctx.arc(c.x + c.vx * age, c.y + c.vy * age, Math.max(unit, c.size * plan.xHeight), 0, 2 * Math.PI);
    ctx.fill();
  }
  if (erasing.fadeStart !== null && alpha <= 0) return ctx.restore();
  const { x, y, tilt, length } = eraserAt(plan, now, unit);
  const height = length * 0.5;
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.lineWidth = 1.6 * unit;
  ctx.strokeStyle = palette.sheet;
  // A pink rubber block with a sleeve on the side of the writing hand.
  ctx.beginPath();
  ctx.roundRect(-length / 2, -height / 2, length, height, height * 0.3);
  ctx.fillStyle = "#ec9aa9";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  const sleeve = length * 0.45;
  ctx.roundRect(side ? -length / 2 : length / 2 - sleeve, -height / 2, sleeve, height, height * 0.3);
  ctx.fillStyle = palette.grips[side];
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function sideOf(item, side) {
  return item?.side === side ? item : item?.other?.side === side ? item.other : null;
}

function finishTyping() {
  // The loop's own erasure (loop.js) is not the visitor's typing.
  if (!typing && (!erasing || erasing.loop)) return;
  if (erasing) activeLine = erasing.line;
  if (typing?.paste) activeLine = lineAt(typing.end);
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
  $("#count").textContent = text.value.length + " / " + textLimit;
  for (const [side, writer] of writers.entries()) {
    writer.panel.hidden = view !== "both" && side !== Number(view === "left");
    for (const angle of [writer.paperAngle, writer.penAngle])
      angle.previousElementSibling.textContent = angle.value + "°";
  }
  const before = scene;
  scene = layout(source, Number(view === "left"));
  if (scene && view === "both") {
    const other = layout(source, 1);
    // Synchronize equal gestures, but never align unrelated strokes by index.
    if (!other) throw new Error("Unmatched pen paths");
    if (scene.schedule === other.schedule) {
      if (other.points.length !== scene.points.length)
        throw new Error("Unmatched pen paths");
      other.points.forEach((point, i) => (point[3] = scene.points[i][3]));
      other.end = scene.end;
      other.bars.forEach((bar, i) => {
        bar.start = scene.bars[i].start;
        bar.end = scene.bars[i].end;
      });
    } else {
      scene.end = Math.max(scene.end, other.end);
    }
    scene.other = other;
  }
  nextBar = 0;
  $("#compare-note").hidden = view !== "both";
  $("#compare-note").textContent =
    scene?.other && scene.schedule !== scene.other.schedule
      ? tr("note.independent", "Independent mark timing. Slow motion follows the right-handed t bar.")
      : tr("note.matching", "Two possible gestures, with matching letter shapes. Adjust either writer in Pen settings.");
  $("#watch").hidden = !scene || (!scene.bars.length && view !== "both");
  $("#watch").textContent = scene?.bars.length
    ? tr("watch", "Watch a t-bar in slow motion")
    : tr("watch.load", "Load “petite” to compare t-bars");

  const invalid = source.trim() && !scene;
  $("#message").textContent = invalid
    ? tr("invalid", "This text contains a character the pen cannot draw. Use French letters, numbers and punctuation.")
    : "";
  text.setAttribute("aria-invalid", String(!!invalid));
  paper.setAttribute(
    "aria-label",
    scene
      ? source +
          tr("sheet.in", " in ") +
          handText(hand, 0) +
          ", " +
          (scene.other ? [scene, scene.other] : [scene])
            .map((item) => {
              const bar = item.bars[0];
              return (
                sideText(item.side) +
                (bar
                  ? bar.reverse
                    ? tr("sheet.rtl", ", t crossed right to left")
                    : tr("sheet.ltr", ", t crossed left to right")
                  : "")
              );
            })
            .join(". ")
      : tr("sheet.blank", "Blank sheet"),
  );
  play.disabled = slider.disabled = !scene;
  elapsed = scene?.end || 0;
  const pending = typing,
    pendingErase = erasing?.loop ? null : erasing;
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
  const now = performance.now();
  const removal = removedRange(event, shownSource, source, caret);
  selectionBefore = null;
  shownSource = source;
  if (removal && $("#animate-erase").checked && !reducedMotion.matches) {
    erasing =
      (pendingErase && !pending && removal.type.startsWith("delete")
        ? extendErase(pendingErase, removal, now)
        : null) ??
      (before ? startErase(before, removal.from, removal.to, removal.direction, now) : null);
    if (erasing && erasing !== pendingErase) previous = now;
  }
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
    const continuing =
      !erasing && !paste && !pending?.paste && pending?.end === start;
    const plans = new Map();
    for (const item of scene.other ? [scene, scene.other] : [scene]) {
      const old = continuing ? pending.plans.get(item.side) : null;
      plans.set(item.side, planTyping(item, old, start, end, source));
    }
    if ([...plans.values()].some((plan) => plan.queue.length)) {
      typing = {
        end,
        plans,
        paste,
        // Pending marks wait for the eraser and its crossfade.
        release: paste ? 0 : (erasing ? erasing.deadline + eraseFade : now) + 620,
      };
      if (!continuing && !erasing) previous = now;
    }
  }
  if (typing || erasing) {
    clock = document.hidden && projection ? projection.win : window;
    frame = clock.requestAnimationFrame(tick);
  }
  activeLine = event?.target === text && scene ? lineAt(caret) : 0;
  if (erasing) {
    erasing.line = activeLine;
    activeLine = erasing.row;
  }
  editor.layout(scene?.rows ?? paragraphs(source), {
    invalid: !!invalid,
    left: view === "left",
    grip: scene?.grip,
    slant: ranges[0].valueAsNumber,
    space: ranges[1].valueAsNumber * ranges[3].valueAsNumber,
  });
  if (!drawPaused) redraw();
  if (typeof loopUpdated === "function") loopUpdated(event);
}

let activeLine = 0;
// While set (link.js trying sheet sizes for a letter), update() lays out
// without drawing; the caller draws the chosen layout once.
let drawPaused = false;
// The part of the sheet the canvas shows, in sheet units ({ top, bottom }),
// while render() draws: ink and sheets wholly outside it are not drawn,
// since they would leave no pixel.
let drawView = null;
// Only the drawing check turns this off, to compare with drawing everything.
let drawCull = true;

function render(canvas, follow = false) {
  if (canvas === paper && $("#preview-window").hidden) return;
  const { originY, lineBox } = sheet;
  // While erasing, keep the previous layout until the crossfade.
  const base = scene ?? erasing?.old;
  const height =
    Math.max(scene?.pixelsHigh || 0, erasing?.old.pixelsHigh || 0) ||
    sheet.height || lineBox;
  const roll = canvas.parentElement,
    viewport = roll.parentElement;
  const compare = !!base?.other,
    stacked = compare && viewport.clientWidth < 720;
  const header = compare ? (stacked ? 214 : 150) : 0;
  const row = height + header;
  const outputHeight = compare ? (stacked ? row * 2 : Math.ceil(row / 2)) : row;
  // Only allocate the visible part of a long sheet. The virtual paper
  // grows vertically, without changing the horizontal scale or pitch.
  const win = canvas.ownerDocument.defaultView;
  // A full-screen letter uses the whole window for the sheet. Its page
  // and fit modes show one whole sheet at a time.
  const letter = canvas === paper && document.documentElement.classList.contains("letter");
  const paged = letter && letterOverflow !== "scroll",
    scrolling = letter && letterOverflow === "scroll";
  const fit = sheet.height && ($("#zoom").value === "page" || paged);
  const pageHeight = win.innerHeight * (letter ? 1 : canvas === paper ? 0.78 : 0.96);
  const factor = compare && !stacked ? 0.5 : 1;
  roll.style.maxWidth = fit
    ? Math.floor(pageHeight * paper.width / ((sheet.height + header) * factor)) + "px"
    : "";
  roll.style.marginInline = "auto";
  viewport.style.backgroundColor = sheet.height ? palette.desk : "";
  if (canvas !== paper) win.document.body.style.backgroundColor = sheet.height ? palette.desk : palette.sheet;
  const ratio = Math.max(1, canvas.clientWidth) / canvas.width;
  const lineHeight = lineBox * factor * ratio;
  // Always allow one complete line in the page preview. The separate
  // writing window can be shorter than a line, even at full height.
  const maxHeight =
    fit || letter ? pageHeight : canvas === paper
      ? Math.max(240, lineHeight, win.innerHeight * 0.58)
      : win.innerHeight;
  const visible = fit
    ? Math.ceil((sheet.height + header) * factor)
    : Math.min(outputHeight, 3000, Math.ceil(maxHeight / ratio));
  // A scrolled letter leaves room below so the last lines reach the upper third.
  roll.style.height =
    Math.ceil(outputHeight * ratio + (scrolling ? (viewport.clientHeight * 2) / 3 : 0)) + "px";
  viewport.style.height = Math.ceil(visible * ratio) + "px";
  if (canvas.height !== visible) canvas.height = visible;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!base) {
    drawRuling(ctx, [originY], height, Math.max(1, canvas.width / Math.max(1, canvas.clientWidth)));
    return;
  }
  // A scrolled letter follows the pen only while it writes.
  if (follow && !(scrolling && frame === null && !typing)) {
    const line =
      paged && sheet.height && letterPage !== null
        ? letterPage * (sheet.height + pageGap) + originY
        : (erasing?.old ?? scene).baselines[activeLine] ?? originY;
    const lineTop = fit
      ? Math.floor(line / (sheet.height + pageGap)) * (sheet.height + pageGap)
      : Math.max(0, line - (sheet.height ? 100 : originY));
    const top = (fit ? lineTop : header + lineTop) * factor * ratio;
    // Clamp to a closed interval of whole CSS pixels. When no such
    // position exists, pin the centre instead of chasing alternate edges.
    const low = Math.ceil(top + lineHeight - viewport.clientHeight);
    const high = Math.floor(top);
    // Like a teleprompter, keep the pen's line in the upper third.
    const target = fit ? Math.round(top) :
      scrolling ? Math.max(0, Math.round((header + line) * factor * ratio - viewport.clientHeight / 3)) :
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
  for (const item of compare ? [base, base.other] : [base]) {
    ctx.save();
    ctx.translate(0, -viewport.scrollTop / ratio);
    ctx.scale(factor, factor);
    if (compare) {
      ctx.translate(
        stacked ? 0 : paper.width * item.side,
        stacked ? row * item.side : 0,
      );
      if (item.side) {
        ctx.fillStyle = palette.rule;
        if (stacked) ctx.fillRect(0, 0, paper.width, pixel);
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
        sideText(item.side) + (bar ? (bar.reverse ? "  ·  t ←" : "  ·  t →") : ""),
        paper.width / 2,
        header * 0.74,
      );
      ctx.translate(0, header);
    }
    ctx.beginPath();
    ctx.rect(0, 0, paper.width, height);
    ctx.clip();
    const above = compare ? header + (stacked ? row * item.side : 0) : 0;
    drawView = drawCull && {
      top: viewport.scrollTop / ratio / factor - above,
      bottom: (canvas.height + viewport.scrollTop / ratio) / factor - above,
    };
    drawPath(
      ctx,
      item,
      pixel / canvas.ownerDocument.defaultView.devicePixelRatio,
      pixel,
    );
    drawView = null;
    ctx.restore();
  }
}

function traceInk(
  ctx,
  points,
  pixel,
  until = Infinity,
  offset = 0,
  side = scene?.side,
  wipe = null,
) {
  ctx.strokeStyle = palette.stroke;
  ctx.lineCap = "round";

  // Ink under or behind the eraser fades out along its path.
  const plan = wipe ? null : typing?.plans.get(side);
  const alpha = ctx.globalAlpha,
    soft = wipe && Math.max(wipe.xHeight * 0.35, 1);
  const view = drawView;
  let tip = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (!b[4]) {
      if (!typing && a[3] <= until) tip = null;
      continue;
    }
    const distance = wipe?.distance.get(i);
    if (distance !== undefined) {
      const left = Math.min(1, (distance - wipe.front + soft) / (2 * soft));
      if (left <= 0) continue;
      ctx.globalAlpha = alpha * left;
    } else if (wipe) ctx.globalAlpha = alpha;
    const letter = offset + b[5],
      key = strokeKey(letter, b[6]);
    const drawing = plan && key === plan.queue[0];
    if (!drawing && plan?.remaining.has(key)) continue;
    const start = drawing ? b[7] : a[3],
      end = drawing ? b[8] : b[3];
    const limit = drawing ? plan.progress : until;
    if (start > limit) continue;
    const t = Math.min(1, (limit - start) / (end - start));
    const width = Math.max(pixel, (a[2] + b[2]) / 2);
    ctx.lineWidth = width;
    const x = a[0] + (b[0] - a[0]) * t,
      y = a[1] + (b[1] - a[1]) * t;
    if (drawing || (!typing && end >= limit)) tip = [x, y];
    // A segment wholly above or below the view, round cap included.
    if (view && (Math.max(a[1], y) < view.top - width - 2 || Math.min(a[1], y) > view.bottom + width + 2)) continue;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;

  return tip;
}

function drawRuling(ctx, baselines, height, pixel) {
  const pattern = paperKind();
  const { originY } = sheet;
  const interline = rulingStep();
  const settings = {
    left: 0,
    width: paper.width,
    interline,
    margin: sheet.margin,
    ruledMargin: !!sheet.height,
    thin: sheet.height ? Math.max(pixel * 0.35, 0.8) : Math.max(pixel, 2),
    thick: sheet.height ? Math.max(pixel * 0.65, 1.4) : Math.max(pixel, 3),
  };
  if (sheet.height) {
    for (let top = 0; top < height; top += sheet.height + pageGap) {
      if (drawView && (top + sheet.height < drawView.top - pixel || top > drawView.bottom + pixel)) continue;
      ctx.fillStyle = palette.sheet;
      ctx.fillRect(0, top, sheet.width, sheet.height);
      if (pattern === "lines") {
        ctx.fillStyle = palette.guide;
        for (let y = originY; y <= sheet.height - 100; y += 80)
          ctx.fillRect(0, top + y, sheet.width, settings.thin);
      } else {
        drawPaper(ctx, pattern, {
          ...settings, baseline: top + originY, from: -originY / interline,
          to: (sheet.height - originY) / interline,
        });
      }
      ctx.strokeStyle = palette.rule;
      ctx.lineWidth = pixel;
      ctx.strokeRect(0, top, sheet.width, sheet.height);
    }
    return;
  }
  if (!pattern) return;
  if (pattern === "lines") {
    for (const baseline of baselines)
      drawPaper(ctx, pattern, { ...settings, baseline });
    return;
  }
  // Draw one continuous grid so adjacent writing lines never double a rule.
  drawPaper(ctx, pattern, {
    ...settings,
    baseline: originY,
    from: -originY / interline,
    to: (height - originY) / interline,
  });
}

function drawPath(ctx, item, pixel, cssPixel) {
  drawRuling(ctx, item.baselines, item.pixelsHigh, pixel);
  if (erasing) {
    const unit = Math.min(cssPixel, 10);
    erasing.unit = unit;
    const old = sideOf(erasing.old, item.side),
      fresh = sideOf(scene, item.side),
      plan = erasing.sides.get(item.side);
    // Crossfade to the new layout, which may change the following joins.
    const fade =
      erasing.fadeStart === null
        ? 0
        : Math.min(1, (erasing.now - erasing.fadeStart) / eraseFade);
    ctx.globalAlpha = 1 - fade;
    traceInk(ctx, old.points, pixel, Infinity, 0, item.side, plan ?? { distance: new Map(), front: 0, xHeight: 1 });
    // The loop rubs out the whole text: it fades to a blank sheet.
    if (fresh && fade > 0 && !erasing.loop) {
      ctx.globalAlpha = fade;
      traceInk(ctx, fresh.points, pixel, elapsed, 0, item.side);
    }
    ctx.globalAlpha = 1;
    if (plan) drawEraser(ctx, plan, item.side, unit, 1 - fade);
    return;
  }
  const tip = traceInk(ctx, item.points, pixel, elapsed, 0, item.side);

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
  if (erasing) activeLine = erasing.row;
  else if (typing?.paste) activeLine = lineAt(currentLetter());
  else if (scene && !typing && elapsed < scene.end)
    activeLine = Math.max(
      0,
      scene.rows.findLastIndex((r) => r.start <= elapsed),
    );
  render(paper, true);
  if (projection && !projection.win.closed) render(projection.canvas, true);
  slider.value = scene ? Math.round((1000 * elapsed) / scene.end) : 0;
  if (typeof letterFrame === "function") letterFrame();
  $(".controls output").value =
    (elapsed / 1000).toFixed(1) +
    " / " +
    ((scene?.end || 0) / 1000).toFixed(1) +
    " s";
}

function stop() {
  typing = null;
  erasing = null;
  focusBar = null;
  clock.cancelAnimationFrame(frame);
  frame = null;
  play.textContent =
    (typeof loopLabel === "function" && loopLabel()) ||
    (scene && elapsed < scene.end ? tr("play", "Play") : tr("replay", "Replay"));
}

function tick() {
  const now = performance.now();
  if (erasing) {
    const running = advanceErase(now - previous, now);
    previous = now;
    if (running) {
      redraw();
      frame = clock.requestAnimationFrame(tick);
      return;
    }
    // Then write any typed or pasted replacement.
    activeLine = erasing.line;
    const looped = erasing.loop;
    erasing = null;
    if (!typing) {
      stop();
      editor.reveal();
      redraw();
      if (looped) loopNext("erase");
      return;
    }
  }
  if (typing) {
    for (const plan of typing.plans.values())
      advanceTyping(plan, now - previous, now);
    previous = now;
    if (![...typing.plans.values()].some((plan) => plan.queue.length)) {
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
  if (elapsed >= until) {
    stop();
    if (typeof loopNext === "function") loopNext("write");
  } else frame = clock.requestAnimationFrame(tick);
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
  play.textContent = tr("pause", "Pause");
  previous = performance.now();
  clock = document.hidden && projection ? projection.win : window;
  frame = clock.requestAnimationFrame(tick);
}

function setPlacement(id) {
  if (id === "here") {
    projection?.win.close();
    projection = null;
    $("#popup-error").textContent = "";
  } else {
    openProjection();
    if (!projection) return;
  }
  $("#preview-window").hidden = id === "separate";
  for (const button of $("#placement").children)
    button.setAttribute("aria-pressed", button.id === id);
  reschedule();
  redraw();
}

function openProjection() {
  if (projection && !projection.win.closed) {
    projection.win.focus();
    return;
  }
  const win = window.open("", "_blank", "popup,width=1120,height=660");
  $("#popup-error").textContent = win
    ? ""
    : tr("popup", "Allow pop-up windows for this site and try again.");
  if (!win) return;
  // Share the in-memory scene only. No user text in URLs, storage or markup.
  const doc = win.document;
  doc.title = "InkCommons Cursive";
  doc.documentElement.lang = document.documentElement.lang;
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
  win.addEventListener("resize", () => render(canvas));
  win.addEventListener("pagehide", () => {
    if (projection?.win !== win) return;
    projection = null;
    setPlacement("here");
  });
}

async function start() {
  const response = await fetch("engine.wasm?v=8206b31");
  if (!response.ok) throw new Error("Cannot load the cursive engine");
  const { instance } = await WebAssembly.instantiate(
    await response.arrayBuffer(),
  );
  engine = instance.exports;
  editor = createCursiveInput(text, traceInk);
  controls();
  $("#player").hidden = false;
  // Give wide screens more writing space at the original letter size.
  // Keep the same line breaks in both windows throughout the session.
  continuous.width = Math.max(paper.width, Math.round(paper.clientWidth * 2.2));
  const size = location.hash.slice(1);
  if (Object.hasOwn(formats, size)) {
    $("#format").value = size;
    $("#seyes").checked = true;
    text.value = "La maison est jolie.\nDans le jardin, un chat dort au soleil.\nUne abeille se pose sur une fleur.";
    hand = 8;
  }
  setFormat($("#format").value);
  selectHand(hand);
  $("#fallback").hidden = true;
  if (sheet.height) $(".paper-tools").scrollIntoView({ block: "start", behavior: "instant" });
  if (location.hash === "#ecriture-a") {
    text.value = "InkCommons";
    selectHand(8);
    $("#hands button[aria-pressed=true]").scrollIntoView({
      block: "start",
      behavior: "instant",
    });
  }
  if (location.hash === "#seyes") {
    text.value = "Émilie écrit vite";
    selectHand(5);
    $("#guide").scrollIntoView({ block: "start", behavior: "instant" });
  }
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
  // The query and an encrypted fragment override the presets above.
  startLink().catch((error) => console.error(error));
}
start().catch((error) => {
  console.error(error);
  $("#player").hidden = true;
  $("#failure").hidden = false;
});
