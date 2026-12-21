// Debug view of the demo: how the recogniser read the ink. It draws the
// debug object of InkCommons Recognition (ADR 0029): letter boxes and delayed
// marks over the pad, the normalised ink with its frames, the candidates'
// score terms, the timings and the model. Off by default; the choice is
// remembered in localStorage. Indices in the debug object refer to the
// original strokes, so boxes are drawn on the visitor's own ink. A formula
// (maths result v1) shows its symbols, their relations and scores instead.

const { t, set, number } = window.InkCommonsI18n;
const STORAGE = "inkcommons-recognition-debug";
// Categorical colours with enough contrast on the light and dark sheets.
const COLOURS = ["#2f6fd0", "#d9771f", "#2e9a57", "#c63d8a", "#7d5cd6", "#0f9aa0", "#a8901a", "#d4453b"];
const STAGES = ["request", "marks", "preprocess", "encode", "decode", "report", "serialize", "total"];

const shown = c => (c === " " ? "␣" : c);
const fixed = (value, digits = 2) => number(value, { minimumFractionDigits: digits, maximumFractionDigits: digits });

// `linked` is the debug key of a deep link: true, false or null when absent.
// It overrides the remembered choice without replacing it.
export function createDebugView({ pad, canvas, onToggle, linked = null }) {
  const toggle = document.querySelector("#debug-mode");
  const panel = document.querySelector("#debug");
  const overlay = document.querySelector("#debug-overlay");
  const chips = document.querySelector("#debug-chars");
  const marksText = document.querySelector("#debug-marks");
  const normal = document.querySelector("#debug-normal");
  const strip = document.querySelector("#debug-strip");
  const range = document.querySelector("#debug-frame");
  const readout = document.querySelector("#debug-frame-info");
  const table = document.querySelector("#debug-candidates tbody");
  const model = document.querySelector("#debug-model");
  const timings = document.querySelector("#debug-timings");
  const empty = document.querySelector("#debug-empty");
  const content = document.querySelector("#debug-content");
  const mathContent = document.querySelector("#debug-math");
  const symbolChips = document.querySelector("#debug-symbol-chips");
  const relationList = document.querySelector("#debug-relations");
  const mathModel = document.querySelector("#debug-math-model");
  const symbolTable = document.querySelector("#debug-symbols tbody");
  const unassigned = document.querySelector("#debug-unassigned");
  const linesContent = document.querySelector("#debug-lines");
  const lineList = document.querySelector("#debug-line-list");

  let state = null; // { debug, strokes, letters, owner } or { math, strokes, letters, marks, relations }
  let active = -1; // highlighted letter
  let frame = -1; // selected frame

  try { toggle.checked = localStorage.getItem(STORAGE) === "on"; } catch { /* Storage may be disabled. */ }
  if (linked !== null) toggle.checked = linked;
  panel.hidden = overlay.hidden = !toggle.checked;
  toggle.addEventListener("change", () => {
    try { localStorage.setItem(STORAGE, toggle.checked ? "on" : "off"); } catch { /* Keep it for this page. */ }
    panel.hidden = overlay.hidden = !toggle.checked;
    if (!toggle.checked) clear();
    onToggle();
  });

  const colour = i => COLOURS[i % COLOURS.length];
  const theme = () => {
    const style = getComputedStyle(panel);
    const value = name => style.getPropertyValue(name).trim();
    return { ink: value("--ink"), soft: value("--soft"), red: value("--red"), rule: value("--rule"), sheet: value("--sheet") };
  };

  // Size a canvas to its CSS box and return a context in CSS pixels.
  function context(element) {
    const { width, height } = element.getBoundingClientRect();
    element.width = Math.max(1, Math.round(width * devicePixelRatio));
    element.height = Math.max(1, Math.round(height * devicePixelRatio));
    const ctx = element.getContext("2d");
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    return { ctx, width, height };
  }

  function bounds(strokes, ranges) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const { stroke, start, end } of ranges) {
      const points = strokes[stroke]?.points ?? [];
      for (let i = start; i < Math.min(end, points.length); i++) {
        x0 = Math.min(x0, points[i].x);
        x1 = Math.max(x1, points[i].x);
        y0 = Math.min(y0, points[i].y);
        y1 = Math.max(y1, points[i].y);
      }
    }
    return x0 <= x1 ? { x0, y0, x1, y1 } : null;
  }

  // Letter boxes come from the dense extent without delayed marks, which
  // get their own dashed outline and an arrow to the letter they joined.
  function prepare(debug, strokes) {
    const moved = new Set(debug.marks.moved);
    const owner = new Map();
    const letters = (debug.alignment?.chars ?? []).map((c, i) => {
      for (const r of c.extent) if (moved.has(r.stroke)) owner.set(r.stroke, i);
      const body = c.extent.filter(r => !moved.has(r.stroke));
      return { char: c.char, frames: c.frames, box: /\s/.test(c.char) ? null : bounds(strokes, body) };
    });
    const marks = debug.marks.moved.map(stroke => ({
      stroke,
      host: debug.marks.hosts[stroke],
      letter: owner.get(stroke) ?? -1,
      box: bounds(strokes, [{ stroke, start: 0, end: strokes[stroke]?.points.length ?? 0 }]),
    }));
    // The letter each frame belongs to on the best path, or -1 for blanks.
    const letterOf = new Int32Array(debug.frames.count).fill(-1);
    letters.forEach(({ frames }, i) => letterOf.fill(i, frames.start, frames.end));
    return { debug, strokes, letters, marks, letterOf };
  }

  function drawOverlay() {
    const { ctx } = context(overlay);
    const view = pad.transform;
    if (!state || !view || canvas.inert || overlay.hidden) return;
    const colours = theme();
    const at = (x, y) => [view.left + x * view.scale, view.top + y * view.scale];
    const pad8 = 6;
    ctx.lineWidth = 1.5;
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textBaseline = "bottom";
    if (state.lines) return drawLines(ctx, at);
    state.letters.forEach(({ char, box }, i) => {
      if (!box) return;
      const [x0, y0] = at(box.x0, box.y0);
      const [x1, y1] = at(box.x1, box.y1);
      const highlighted = i === active;
      ctx.strokeStyle = ctx.fillStyle = colour(i);
      ctx.globalAlpha = active < 0 || highlighted ? 1 : 0.35;
      ctx.lineWidth = highlighted ? 3 : 1.5;
      ctx.strokeRect(x0 - pad8, y0 - pad8, x1 - x0 + 2 * pad8, y1 - y0 + 2 * pad8);
      if (highlighted) {
        ctx.globalAlpha = 0.12;
        ctx.fillRect(x0 - pad8, y0 - pad8, x1 - x0 + 2 * pad8, y1 - y0 + 2 * pad8);
        ctx.globalAlpha = 1;
      }
      ctx.fillText(char, x0 - pad8, y0 - pad8 - 2);
    });
    ctx.globalAlpha = 1;
    if (state.math) drawRelations(ctx, at, pad8);
    for (const mark of state.marks) {
      if (!mark.box) continue;
      const [x0, y0] = at(mark.box.x0, mark.box.y0);
      const [x1, y1] = at(mark.box.x1, mark.box.y1);
      const target = state.letters[mark.letter]?.box ?? bounds(state.strokes, [{
        stroke: mark.host, start: 0, end: state.strokes[mark.host]?.points.length ?? 0,
      }]);
      ctx.strokeStyle = mark.letter >= 0 ? colour(mark.letter) : colours.red;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);
      ctx.setLineDash([]);
      if (target) {
        const [tx0, ty0] = at(target.x0, target.y0);
        const [tx1] = at(target.x1, target.y1);
        arrow(ctx, [(x0 + x1) / 2, y1 + 4], [(tx0 + tx1) / 2, ty0 - pad8]);
      }
    }
    if (frame >= 0) {
      const [stroke, start, end] = state.debug.frames.samples[frame];
      const points = state.strokes[stroke]?.points ?? [];
      ctx.strokeStyle = ctx.fillStyle = colours.red;
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = start; i <= Math.min(end, points.length - 1); i++) ctx.lineTo(...at(points[i].x, points[i].y));
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(...at(points[start].x, points[start].y), 6, 0, 2 * Math.PI);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // One dashed box per text line found (M5.2b), numbered from the top, and
  // its baseline track along the line's slope.
  function drawLines(ctx, at) {
    const margin = 8;
    overlay.dataset.lines = String(state.lines.length);
    state.lines.forEach(({ box: [bx0, by0, bx1, by1], slope }, i) => {
      const [x0, y0] = at(bx0, by0);
      const [x1, y1] = at(bx1, by1);
      ctx.strokeStyle = ctx.fillStyle = colour(i);
      ctx.globalAlpha = active < 0 || active === i ? 1 : 0.35;
      ctx.lineWidth = active === i ? 3 : 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x0 - margin, y0 - margin, x1 - x0 + 2 * margin, y1 - y0 + 2 * margin);
      ctx.setLineDash([]);
      ctx.fillText(String(i + 1), x0 - margin, y0 - margin - 2);
      // The slope, drawn through the box centre.
      const cy = (y0 + y1) / 2, half = (x1 - x0) / 2;
      ctx.globalAlpha *= 0.5;
      ctx.beginPath();
      ctx.moveTo(x0, cy - slope * half);
      ctx.lineTo(x1, cy + slope * half);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  // An arrow from each parent box to its child. Right relations, the most
  // common, are a faint dotted line without a label.
  function drawRelations(ctx, at, pad8) {
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    for (const { parent, child, relation } of state.relations) {
      const from = state.letters[parent]?.box, to = state.letters[child]?.box;
      if (!from || !to) continue;
      const centre = box => {
        const [x0, y0] = at(box.x0, box.y0);
        const [x1, y1] = at(box.x1, box.y1);
        return [(x0 + x1) / 2, (y0 + y1) / 2];
      };
      const [a, b] = [centre(from), centre(to)];
      const dimmed = active >= 0 && active !== parent && active !== child;
      ctx.globalAlpha = dimmed ? 0.25 : 1;
      ctx.strokeStyle = ctx.fillStyle = colour(child);
      ctx.lineWidth = 1.5;
      if (relation === "Right") {
        ctx.globalAlpha *= 0.5;
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.lineTo(...b);
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      arrow(ctx, a, b);
      ctx.fillText(t("demo.math.rel." + relation), (a[0] + b[0]) / 2 + pad8, (a[1] + b[1]) / 2);
    }
    ctx.globalAlpha = 1;
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textBaseline = "bottom";
  }

  function arrow(ctx, [x0, y0], [x1, y1]) {
    const angle = Math.atan2(y1 - y0, x1 - x0);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - 8 * Math.cos(angle - 0.45), y1 - 8 * Math.sin(angle - 0.45));
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - 8 * Math.cos(angle + 0.45), y1 - 8 * Math.sin(angle + 0.45));
    ctx.stroke();
  }

  // Normalised points as the features see them, with the display estimates.
  function drawNormal() {
    const { ctx, width, height } = context(normal);
    if (!state) return;
    const { x, y, starts, estimate } = state.debug.preprocess;
    const colours = theme();
    const margin = 14;
    const maxX = Math.max(...x, 1e-6);
    const [minY, maxY] = [Math.min(...y, 0), Math.max(...y, 1)];
    const scale = Math.min((width - 2 * margin) / maxX, (height - 2 * margin) / (maxY - minY));
    const left = margin, top = (height - (maxY - minY) * scale) / 2 - minY * scale;
    const at = (u, v) => [left + u * scale, top + v * scale];
    if (estimate) {
      const [b0, b1] = estimate.baseline;
      const line = (offset, dash) => {
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(...at(-left / scale, b0 + b1 * (-left / scale) - offset));
        ctx.lineTo(...at((width - left) / scale, b0 + b1 * ((width - left) / scale) - offset));
        ctx.stroke();
      };
      ctx.strokeStyle = colours.soft;
      ctx.lineWidth = 1;
      line(0, []);
      line(estimate.xHeight, [5, 4]);
      // Slant guides every x-height along the baseline.
      const lean = Math.tan(estimate.slantDegrees * Math.PI / 180);
      ctx.setLineDash([2, 3]);
      for (let u = 0; u <= maxX; u += Math.max(estimate.xHeight, 0.25)) {
        const v = b0 + b1 * u;
        ctx.beginPath();
        ctx.moveTo(...at(u, v));
        ctx.lineTo(...at(u + lean * estimate.xHeight * 1.6, v - estimate.xHeight * 1.6));
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    const isStart = new Set(starts);
    ctx.lineWidth = 2;
    ctx.lineCap = ctx.lineJoin = "round";
    for (let i = 1; i < x.length; i++) {
      if (isStart.has(i)) continue;
      const letter = state.letterOf[i];
      ctx.strokeStyle = letter >= 0 ? colour(letter) : colours.ink;
      ctx.globalAlpha = letter >= 0 ? (active < 0 || letter === active ? 1 : 0.35) : 0.55;
      ctx.beginPath();
      ctx.moveTo(...at(x[i - 1], y[i - 1]));
      ctx.lineTo(...at(x[i], y[i]));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (frame >= 0) {
      ctx.strokeStyle = colours.red;
      ctx.beginPath();
      ctx.arc(...at(x[frame], y[frame]), 5, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }

  // One column per frame in writing order: the best non-blank class (bar)
  // and the blank probability (lower band). Coloured runs are the letters.
  function drawStrip() {
    const { ctx, width, height } = context(strip);
    if (!state) return;
    const { count, topK, blank, probs } = state.debug.frames;
    const colours = theme();
    const w = width / count;
    const bar = height - 26;
    for (let f = 0; f < count; f++) {
      const letter = state.letterOf[f];
      const p = probs[f * topK];
      ctx.globalAlpha = letter >= 0 && active >= 0 && letter !== active ? 0.35 : 1;
      ctx.fillStyle = letter >= 0 ? colour(letter) : colours.soft;
      ctx.fillRect(f * w, bar * (1 - p), Math.max(w - 0.5, 0.5), bar * p);
      ctx.globalAlpha = 0.15 + 0.85 * blank[f];
      ctx.fillStyle = colours.soft;
      ctx.fillRect(f * w, bar + 4, Math.max(w - 0.5, 0.5), 8);
    }
    ctx.globalAlpha = 1;
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.textBaseline = "bottom";
    state.letters.forEach(({ char, frames }, i) => {
      ctx.fillStyle = colour(i);
      ctx.fillText(shown(char), frames.start * w, height);
    });
    if (frame >= 0) {
      ctx.strokeStyle = colours.red;
      ctx.lineWidth = 2;
      ctx.strokeRect(frame * w, 1, Math.max(w, 3), height - 2);
    }
  }

  function describeFrame() {
    if (!state || frame < 0) {
      set(readout, "demo.debug.frameHint");
      return;
    }
    const { count, topK, blank, classes, probs, samples } = state.debug.frames;
    const alphabet = state.debug.model.alphabet;
    const top = [];
    for (let k = 0; k < topK; k++) {
      top.push(`${shown(alphabet[classes[frame * topK + k]])} ${fixed(probs[frame * topK + k])}`);
    }
    const [stroke, start, end] = samples[frame];
    set(readout, () => t("demo.debug.frame", {
      index: frame + 1, count, blank: fixed(blank[frame]), top: top.join(" · "),
      stroke: stroke + 1, points: end - start > 1 ? `${start + 1}–${end}` : String(start + 1),
    }));
  }

  function redraw() {
    drawOverlay();
    if (panel.hidden) return;
    for (const chip of [...chips.children, ...symbolChips.children]) {
      chip.setAttribute("aria-pressed", String(Number(chip.dataset.index) === active));
    }
    if (state?.math || state?.lines) return;
    drawNormal();
    drawStrip();
  }

  function select(index) {
    if (index === active) return;
    active = index;
    redraw();
  }

  function pick(index) {
    if (state?.math || state?.lines) return;
    frame = state ? Math.min(Math.max(index, -1), state.debug.frames.count - 1) : -1;
    if (frame >= 0) range.value = String(frame);
    describeFrame();
    redraw();
  }

  function chipsFor(letters) {
    return letters.map(({ char }, i) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "debug-chip";
      chip.dataset.index = String(i);
      chip.style.setProperty("--chip", colour(i));
      chip.textContent = shown(char);
      chip.setAttribute("aria-pressed", "false");
      chip.addEventListener("click", () => select(active === i ? -1 : i));
      // Hover previews with a mouse; a tap or a key press toggles.
      chip.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") select(i); });
      chip.addEventListener("pointerleave", event => { if (event.pointerType === "mouse") select(-1); });
      return chip;
    });
  }

  function fill() {
    const { debug, letters, marks } = state;
    chips.replaceChildren(...chipsFor(letters));
    set(marksText, () => marks.length
      ? marks.map(m => t("demo.debug.mark", { stroke: m.stroke + 1, host: (m.host ?? 0) + 1 })).join(" ")
      : t("demo.debug.noMarks"));

    table.replaceChildren(...debug.candidates.map(c => {
      const row = document.createElement("tr");
      const word = document.createElement("th");
      word.scope = "row";
      const bdi = document.createElement("bdi");
      bdi.textContent = c.text;
      word.append(bdi);
      row.append(word);
      [c.score, c.total, c.optical, c.language?.lm, c.language?.numeric,
        c.language?.wordBonus, c.language?.charBonus, c.language?.lexicon].forEach((value, column) => {
        const cell = document.createElement("td");
        set(cell, () => value == null ? "–" : fixed(value, column ? 2 : 3));
        row.append(cell);
      });
      return row;
    }));

    const r = debug.request;
    const rows = [
      ["demo.debug.model", () => debug.readerLabel ?? `${debug.model.id} ${debug.model.version}`],
      ["demo.debug.classes", () => t("demo.debug.classesValue", { classes: debug.model.classes, allowed: r.allowed.length })],
      ["demo.debug.decoder", () => r.decoder === "greedy" ? t("demo.debug.greedy")
        : t("demo.debug.beam", { width: r.beamWidth })],
      ["demo.debug.lm", () => r.lm ? t("demo.debug.lmValue", { order: r.lmOrder ?? "∞", weight: fixed(r.lmWeight) })
        : t("demo.debug.none")],
      ["demo.debug.bonuses", () => t("demo.debug.bonusesValue", { word: fixed(r.wordBonus), char: fixed(r.charBonus) })],
      ["demo.debug.outputType", () => r.outputType],
      ["demo.debug.markOrder", () => r.markOrder],
      ["demo.debug.frames", () => number(debug.frames.count)],
    ];
    model.replaceChildren(...rows.flatMap(([key, value]) => {
      const term = document.createElement("dt");
      set(term, key);
      const detail = document.createElement("dd");
      set(detail, value);
      return [term, detail];
    }));
    timings.replaceChildren(...STAGES.flatMap(stage => {
      const term = document.createElement("dt");
      set(term, "demo.debug.stage." + stage);
      const detail = document.createElement("dd");
      set(detail, () => t("demo.debug.ms", { ms: fixed(debug.timings[stage]) }));
      return [term, detail];
    }));
    range.max = String(debug.frames.count - 1);
    range.disabled = false;
    set(normal, () => t("demo.debug.normalLabel", {
      points: debug.frames.count,
      slant: debug.preprocess.estimate ? fixed(debug.preprocess.estimate.slantDegrees, 1) : "?",
    }), "aria-label");
  }

  // The best candidate of a maths result v1, in region-local stroke indices
  // (here all pad strokes, in writing order).
  function fillMath(result, ms, prior) {
    const best = result.candidates[0];
    symbolChips.replaceChildren(...chipsFor(state.letters));
    const label = i => best.symbols[i]?.label ?? "?";
    relationList.replaceChildren(...best.relations.map(({ parent, child, relation }) => {
      const item = document.createElement("li");
      set(item, () => t("demo.math.relation", {
        child: label(child), parent: label(parent), relation: t("demo.math.rel." + relation),
      }));
      item.style.setProperty("--chip", colour(child));
      return item;
    }));
    if (!best.relations.length) {
      const item = document.createElement("li");
      set(item, "demo.math.noRelations");
      relationList.append(item);
    }
    symbolTable.replaceChildren(...best.symbols.map((symbol, i) => {
      const row = document.createElement("tr");
      const head = document.createElement("th");
      head.scope = "row";
      const code = document.createElement("code");
      code.textContent = symbol.label;
      code.style.setProperty("--chip", colour(i));
      head.append(code);
      const score = document.createElement("td");
      set(score, () => fixed(symbol.score, 3));
      const strokes = document.createElement("td");
      strokes.textContent = [...new Set(symbol.ink.map(r => r.stroke + 1))].join(", ");
      const others = document.createElement("td");
      set(others, () => symbol.alternatives.map(a => `${a.label} ${fixed(a.score, 3)}`).join(" · ") || "–");
      row.append(head, score, strokes, others);
      return row;
    }));
    set(unassigned, () => best.unassigned.length
      ? t("demo.math.unassigned", { strokes: [...new Set(best.unassigned.map(r => r.stroke + 1))].join(", ") })
      : t("demo.math.allAssigned"));
    const rows = [
      ["demo.debug.model", () => `${result.model.id} ${result.model.version}`],
      ["demo.math.vocabulary", () => result.vocabulary],
      // The M8.11c LaTeX prior that rescored the candidates, with its weight.
      ["demo.math.prior", () => prior == null ? t("demo.math.prior.off") : t("demo.math.prior.on", { weight: fixed(prior, 2) })],
      ["demo.debug.outputType", () => "formula"],
      ["demo.math.candidates", () => number(result.candidates.length)],
      ["demo.debug.stage.total", () => t("demo.debug.ms", { ms: fixed(ms ?? 0) })],
    ];
    mathModel.replaceChildren(...rows.flatMap(([key, value]) => {
      const term = document.createElement("dt");
      set(term, key);
      const detail = document.createElement("dd");
      set(detail, value);
      return [term, detail];
    }));
  }

  function showMath(result, strokes, ms, prior = null) {
    if (!toggle.checked) return;
    const best = result?.candidates[0];
    if (!best) return clear();
    state = {
      math: true, strokes, marks: [], relations: best.relations,
      letters: best.symbols.map(({ label, ink }) => ({ char: label, box: bounds(strokes, ink) })),
    };
    active = -1;
    frame = -1;
    empty.hidden = true;
    content.hidden = true;
    linesContent.hidden = true;
    delete overlay.dataset.lines;
    mathContent.hidden = false;
    range.disabled = true;
    fillMath(result, ms, prior);
    redraw();
  }

  // Several lines: their boxes on the pad and, in the panel, each line's
  // strokes, slope and best reading.
  function showLines(lines, strokes) {
    if (!toggle.checked) return;
    state = { lines, strokes, letters: [], marks: [] };
    active = frame = -1;
    empty.hidden = true;
    content.hidden = true;
    mathContent.hidden = true;
    linesContent.hidden = false;
    range.disabled = true;
    chips.replaceChildren();
    lineList.replaceChildren(...lines.map(({ strokes: ids, slope, candidates }, i) => {
      const item = document.createElement("li");
      item.style.setProperty("--chip", colour(i));
      item.dataset.index = String(i);
      set(item, () => t("demo.debug.line", {
        number: i + 1, strokes: ids.length, slope: fixed(slope), text: candidates[0]?.text ?? "",
      }));
      item.addEventListener("pointerenter", () => select(i));
      item.addEventListener("pointerleave", () => select(-1));
      return item;
    }));
    redraw();
  }

  function show(debug, strokes) {
    if (!toggle.checked) return;
    if (!debug) return clear();
    state = prepare(debug, strokes);
    active = -1;
    frame = -1;
    empty.hidden = true;
    mathContent.hidden = true;
    linesContent.hidden = true;
    delete overlay.dataset.lines;
    content.hidden = false;
    fill();
    describeFrame();
    redraw();
  }

  function clear() {
    state = null;
    active = frame = -1;
    empty.hidden = false;
    content.hidden = true;
    mathContent.hidden = true;
    linesContent.hidden = true;
    range.disabled = true;
    delete overlay.dataset.lines;
    drawOverlay();
  }

  // Hovering the ink picks the letter under the pointer (not while writing).
  canvas.addEventListener("pointermove", event => {
    if (!state || pad.drawing || event.buttons) return;
    const view = pad.transform;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left - view.left) / view.scale;
    const y = (event.clientY - rect.top - view.top) / view.scale;
    const slack = 6 / view.scale;
    select(state.letters.findIndex(({ box }) =>
      box && x >= box.x0 - slack && x <= box.x1 + slack && y >= box.y0 - slack && y <= box.y1 + slack));
  });
  canvas.addEventListener("pointerleave", () => select(-1));
  strip.addEventListener("pointermove", event => {
    if (!state || state.math || state.lines) return;
    const rect = strip.getBoundingClientRect();
    pick(Math.floor((event.clientX - rect.left) / rect.width * state.debug.frames.count));
  });
  strip.addEventListener("pointerleave", () => pick(-1));
  range.addEventListener("input", () => pick(Number(range.value)));

  new ResizeObserver(redraw).observe(canvas);
  new ResizeObserver(redraw).observe(normal);
  window.addEventListener("inkcommons-theme", redraw);
  clear();

  return {
    get enabled() { return toggle.checked; },
    show,
    showMath,
    showLines,
    clear,
    redraw,
  };
}
