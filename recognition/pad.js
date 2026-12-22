import { addInkTools, touches } from "./ink-tools.js";
import { RATIO, track, createGuideControl, readLink, chosen, xHeightOf } from "./guides.js";
import { createPaperControl, paperOf } from "./paper.js";

// Both the recogniser and capture page use the same canvas and sample order.
export function createPad(pad, changed) {
  const ctx = pad.getContext("2d");
  let strokes = [];
  let highlighted = null;
  let pointer = null;
  let erase = null;
  const erasures = [];
  // Replay of the writer's own ink on its real timeline (ms), or null.
  let playhead = null;
  let timeline = null;
  let frameId = 0;
  let finish = null;

  // Keep the original stroke coordinates on resize. The frame is the pad's
  // box when the first stroke began, in CSS px, and `baseline` the baseline's
  // Y in it. Ink and paper share one coordinate frame: the paper (paper.js)
  // is drawn from the pad's top-left corner at a size proportional to the
  // pad's height (its writing lines), so the ink is drawn from the same
  // corner scaled by the same factor, the pad's height over the frame's. A
  // wider pad (full screen) only reveals more paper on the right; a change
  // of height (guide size, viewport, orientation) scales ink and paper
  // together, so a stroke written on a line or along the margin stays there.
  let frame;
  // A multi-line pad (`data-lines` on its sheet) stacks that many writing
  // lines: the baseline is the first line's, and guides are per line.
  const lines = () => Math.max(1, Number(pad.closest(".sheet")?.dataset.lines) || 1);
  const framed = ({ width, height, baseline }) => ({ width, height, baseline: baseline ?? height * RATIO.baseline / lines() });
  function editing({ width, height }) {
    const scale = height / frame.height;
    return { scale, left: 0, top: height * RATIO.baseline / lines() - frame.baseline * scale };
  }
  function view({ width, height }) {
    // Fit a read-only preview to the actual ink, preserving the editing frame.
    if (highlighted) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const { points } of strokes) {
        for (const { x, y } of points) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      }
      const scale = Math.min((width - 72) / (x1 - x0 || 1), (height - 72) / (y1 - y0 || 1));
      return { scale, left: (width - (x0 + x1) * scale) / 2, top: (height - (y0 + y1) * scale) / 2 };
    }
    return editing({ width, height });
  }

  // Match the bitmap to the CSS box and the current devicePixelRatio. Moving
  // the window to a screen with another ratio fires no resize.
  function fit() {
    const { width, height } = pad.getBoundingClientRect();
    const w = Math.round(width * devicePixelRatio), h = Math.round(height * devicePixelRatio);
    if (pad.width !== w) pad.width = w;
    if (pad.height !== h) pad.height = h;
  }

  function draw() {
    fit();
    ctx.resetTransform();
    ctx.clearRect(0, 0, pad.width, pad.height);
    if (!strokes.length || !pad.clientWidth) return;
    const { scale, left, top } = view(pad.getBoundingClientRect());
    ctx.scale(devicePixelRatio, devicePixelRatio);
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.lineWidth = 3 / scale;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = getComputedStyle(pad).color;
    let tip = null;
    let air = null;
    strokes.forEach(({ points }, s) => {
      const times = playhead === null ? null : timeline[s];
      if (times && times[0] > playhead) {
        // Pen up between two strokes: move from the lift to the next touch.
        const prev = timeline[s - 1];
        if (prev && prev.at(-1) <= playhead && !air) {
          const from = strokes[s - 1].points.at(-1), to = points[0];
          const k = Math.min(1, (playhead - prev.at(-1)) / (times[0] - prev.at(-1) || 1));
          air = { from, x: from.x + k * (to.x - from.x), y: from.y + k * (to.y - from.y) };
        }
        return;
      }
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      let moved = false;
      for (let i = 0; i < points.length; i++) {
        if (times && times[i] > playhead) break;
        ctx.lineTo(points[i].x, points[i].y);
        moved ||= points[i].x !== points[0].x || points[i].y !== points[0].y;
        tip = points[i];
      }
      ctx.stroke();
      // A tap (dot, i dot, decimal point) is a zero-length path, which
      // Chromium strokes as nothing even with round caps: draw it as a dot.
      if (!moved) {
        ctx.beginPath();
        ctx.arc(points[0].x, points[0].y, ctx.lineWidth / 2, 0, 2 * Math.PI);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();
      }
    });
    if (playhead !== null && air) drawAir(ctx, air, scale, getComputedStyle(pad).getPropertyValue("--red"));
    else if (playhead !== null && tip) {
      ctx.fillStyle = getComputedStyle(pad).getPropertyValue("--red");
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 5 / scale, 0, 2 * Math.PI);
      ctx.fill();
    }
    if (playhead === null && highlighted?.length) {
      ctx.strokeStyle = getComputedStyle(pad).getPropertyValue("--red");
      for (const { stroke, start, end } of highlighted) {
        ctx.beginPath();
        const { points } = strokes[stroke];
        for (let i = start; i < end; i++) ctx.lineTo(points[i].x, points[i].y);
        ctx.stroke();
      }
    }
  }

  new ResizeObserver(draw).observe(pad);
  window.addEventListener("inkcommons-theme", draw);
  (function watchRatio() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => {
      draw();
      watchRatio();
    }, { once: true });
  })();

  function append(event) {
    const rect = pad.getBoundingClientRect();
    const { scale, left, top } = view(rect);
    const samples = event.getCoalescedEvents?.();
    for (const point of samples?.length ? samples : [event]) {
      const sample = {
        x: (point.clientX - rect.left - left) / scale,
        y: (point.clientY - rect.top - top) / scale,
        t: point.timeStamp,
        pressure: point.pressure,
      };
      if (erase) {
        const from = erase.last ?? sample;
        strokes = strokes.filter(stroke => !touches(stroke.points, from, sample, 12 / scale));
        erase.last = sample;
      } else strokes.at(-1).points.push(sample);
    }
    draw();
  }

  // Pen and mouse share one cursor. If a pen stroke's moves or lift arrive
  // as mouse events (another type and id), they still belong to the stroke:
  // the pad must not stay busy, merge the next stroke and then lose both.
  const cursor = type => type === "pen" || type === "mouse";
  const active = () => erase?.pointerType ?? strokes.at(-1)?.pointerType;
  function owns(event) {
    return event.pointerId === pointer || (cursor(event.pointerType) && cursor(active()));
  }

  // Finish the current stroke and keep its ink. Only a touch that was
  // cancelled before it moved is dropped: a scroll or a palm, not writing.
  function endStroke(keep) {
    if (pointer === null) return;
    pointer = null;
    if (erase) {
      if (!keep) strokes = erase.before;
      else if (erase.before.length !== strokes.length) {
        erasures.push({ before: erase.before, frame, remaining: strokes.length });
        if (erasures.length > 128) erasures.shift();
      }
      erase = null;
      if (keep) pad.dispatchEvent(new Event("ink-erased"));
      draw();
      changed();
      return;
    }
    const stroke = strokes.at(-1);
    if (!keep && stroke.pointerType === "touch" && stroke.points.length < 2) strokes.pop();
    draw();
    changed();
  }

  pad.addEventListener("pointerdown", event => {
    if (event.button !== 0 || pad.inert || highlighted || erase) return;
    // A second finger or a palm must not replace the stroke being written.
    if (pointer !== null) {
      if (!cursor(event.pointerType)) return;
      endStroke(true);
    }
    // No text selection, and no drag of a selection that covers the pad:
    // Chromium would take the pointer away and the stroke would be lost.
    // That also keeps focus where it was: move it off a field, as before.
    event.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    try { pad.setPointerCapture(event.pointerId); } catch { /* not an active pointer */ }
    stopPlayback();
    pointer = event.pointerId;
    if (!strokes.length) frame = framed(pad.getBoundingClientRect());
    const pointerType = ["mouse", "touch", "pen"].includes(event.pointerType) ? event.pointerType : "unknown";
    if (pad.classList.contains("erasing")) erase = { before: strokes, pointerType };
    else strokes.push({ pointerType, points: [] });
    append(event);
    changed();
  });
  pad.addEventListener("pointermove", event => {
    if (pointer === null || !owns(event)) return;
    // A pen or mouse moving with no button down has lifted: its pointerup
    // went missing. End the stroke without adding the hover point.
    if (cursor(event.pointerType) && !(event.buttons & 1)) endStroke(true);
    else append(event);
  });
  pad.addEventListener("pointerup", event => {
    if (pointer === null || !owns(event)) return;
    append(event);
    endStroke(true);
  });
  // The browser took the pointer away (gesture, drag, palm rejection,
  // tablet switch). Keep what was written.
  for (const type of ["pointercancel", "lostpointercapture"]) {
    pad.addEventListener(type, event => {
      if (event.pointerId === pointer) endStroke(false);
    });
  }

  // Real pen timing inside each stroke. Pauses between strokes keep their
  // length up to MAX_GAP, so a long hesitation does not stall the replay,
  // unless `gaps` is Infinity (real time). Ink without times (a generic InkML
  // file) moves at a uniform speed along the path, the ink's diagonal in
  // 1.2 s, as in the inbox replay.
  const MAX_GAP = 700;
  function buildTimeline(gaps = MAX_GAP) {
    const timed = strokes.every(({ points }) => points.every(p => Number.isFinite(p.t)));
    let speed = 0;
    if (!timed) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const { points } of strokes) {
        for (const { x, y } of points) {
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
      speed = (Math.hypot(x1 - x0, y1 - y0) || 1) / 1200;
    }
    let clock = 0;
    return strokes.map(({ points }, s) => {
      if (s > 0) {
        const prev = strokes[s - 1].points;
        const gap = timed ? points[0].t - prev.at(-1).t : 250;
        clock += Math.min(Math.max(gap, 60), gaps);
      }
      let travelled = 0;
      const times = points.map((p, i) => {
        if (timed) return clock + Math.max(0, p.t - points[0].t);
        if (i > 0) travelled += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) / speed;
        return clock + travelled;
      });
      clock = times.at(-1);
      return times;
    });
  }
  let rate = 1, paused = false, last = null, end = 0;
  function tick(now) {
    if (last !== null) playhead += Math.min(now - last, 100) * rate;
    last = now;
    draw();
    if (playhead >= end) {
      stopPlayback();
      draw();
      return;
    }
    frameId = requestAnimationFrame(tick);
  }
  function stopPlayback() {
    cancelAnimationFrame(frameId);
    playhead = timeline = null;
    paused = false;
    const done = finish;
    finish = null;
    done?.();
  }

  const api = {
    canvas: pad,
    get strokes() { return strokes; },
    get playing() { return playhead !== null; },
    get paused() { return paused; },
    /**
     * Replay the writer's ink at its recorded speed times `speed`. Pauses
     * between strokes are capped at 700 ms unless `realTime`. Resolves when
     * done or stopped.
     */
    play(speed = 1, { realTime = false } = {}) {
      stopPlayback();
      if (!strokes.length) return Promise.resolve();
      timeline = buildTimeline(realTime ? Infinity : MAX_GAP);
      end = timeline.at(-1).at(-1);
      rate = speed;
      playhead = 0;
      last = null;
      return new Promise(resolve => {
        finish = resolve;
        frameId = requestAnimationFrame(tick);
      });
    },
    /** Pause a replay where it is; resume() goes on from there. */
    pause() {
      if (playhead === null || paused) return;
      paused = true;
      cancelAnimationFrame(frameId);
    },
    resume() {
      if (!paused) return;
      paused = false;
      last = null;
      frameId = requestAnimationFrame(tick);
    },
    /** Change the speed of the running replay. */
    set speed(value) { rate = value; },
    stop() {
      stopPlayback();
      draw();
    },
    get canUndo() { return pointer === null && !!(strokes.length || erasures.length); },
    get drawing() { return pointer !== null; },
    /** Map ink coordinates to CSS pixels: left + x · scale, top + y · scale. */
    get transform() { return strokes.length ? view(pad.getBoundingClientRect()) : null; },
    preview(ranges) {
      highlighted = ranges;
      pad.inert = ranges !== null;
      draw();
    },
    undo() {
      if (pointer !== null) return;
      stopPlayback();
      if (erasures.at(-1)?.remaining === strokes.length) {
        const previous = erasures.pop();
        strokes = previous.before;
        frame = previous.frame;
      } else strokes.pop();
      draw();
      changed();
    },
    reset(next = [], size) {
      stopPlayback();
      pointer = null;
      erase = null;
      erasures.length = 0;
      strokes = next;
      frame = size && framed(size);
      draw();
      changed();
    },
    /**
     * The guides under the ink, for export manifests, in exactly the frame of
     * the exported X and Y (the ink's coordinates, CSS px when the first
     * stroke began): the paper as drawn now, mapped back through the same
     * scale and offset as the ink. `baselineY` is the first writing line's
     * baseline (a line of the ruling), `lineHeight` one writing line of the
     * pad, `xHeight` the lowercase height the paper rules: the spacing for
     * writing lines, grid and catalogue rulings, one interline (a quarter of
     * the main square) for Seyès. `paperSize` is the ruling's spacing, so the
     * main lines lie at baselineY + k · paperSize and a Seyès margin at
     * margin · paperSize from the left. Null without ink.
     */
    get guides() {
      if (!strokes.length || !frame) return null;
      const rect = pad.getBoundingClientRect();
      if (!rect.height) return null;
      const { scale, top } = editing(rect);
      const round = value => Math.round(value * 100) / 100;
      const sheet = pad.closest(".sheet");
      const pitch = rect.height / lines();
      // The paper's first baseline (paper.js): 70 % of a writing line, 62 % on the formula pad.
      const baseline = pitch * (sheet && "formula" in sheet.dataset ? 0.62 : RATIO.baseline);
      const paper = paperOf(sheet);
      const spacing = paper ? paper.spacing : Math.max(8, chosen() ?? xHeightOf(pad));
      const xHeight = paper?.kind === "seyes" ? spacing / 4 : spacing;
      const guides = { xHeight: round(xHeight / scale), lineHeight: round(pitch / scale),
        baselineY: round((baseline - top) / scale), unit: "CSS px" };
      // The paper behind the ink (paper.js), its spacing in ink coordinates.
      if (!paper) return guides;
      // A catalogue ruling is recorded as the closest of the five papers,
      // with its id in `ruling` (guides.ruling, InkCommons Recognition).
      guides.paper = paper.paper;
      if (paper.paper !== "none") guides.paperSize = round(paper.spacing / scale);
      if (paper.paper === "seyes") guides.margin = paper.margin;
      if (paper.ruling) guides.ruling = paper.ruling;
      return guides;
    },
    /** The pad was resized by a guide change: ink and paper scale together. */
    regauge() {
      draw();
    },
  };
  track(api);
  return api;
}

/**
 * The same pad toolbar on every pad page: Undo stroke, Clear, the guide size,
 * then the page's own actions. Ctrl+Z or Cmd+Z undoes a stroke outside text
 * fields. `clear` runs the page's own Clear (ink, pending reading, result).
 * Free-writing pads pass `paper`, their Read-as mode, for the Paper control
 * before the size (paper.js); `guides.paper.mode` follows a change of mode.
 * Pages with deep links pass `link` to read ?xheight=.
 * `settings` (the page's `.pad-settings` row, under the actions) receives the
 * Paper control and the guide size, so nothing sits between the ink and the
 * action buttons: prompt, pad, actions, then settings, in the order the hand
 * moves and in keyboard order.
 */
export function padToolbar(pad, { undo, clear, onUndo = () => pad.undo(), onClear = () => pad.reset(), link = false, paper, settings }) {
  if (link) readLink();
  addInkTools(pad, clear);
  // The controls go right after `after`: Clear, or the start of the settings row.
  const after = settings ? settings.insertBefore(document.createElement("span"), settings.firstChild) : clear;
  const guides = createGuideControl(after, pad.canvas);
  const sheet = pad.canvas.closest(".sheet");
  if (paper && sheet) guides.paper = createPaperControl(after, sheet, pad.canvas, { mode: paper, size: guides.group });
  if (settings) after.remove();
  undo.addEventListener("click", () => onUndo());
  clear.addEventListener("click", () => {
    guides.clearNote();
    onClear();
  });
  document.addEventListener("keydown", event => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z") return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (undo.disabled || undo.hidden || undo.closest("[hidden]")) return;
    event.preventDefault();
    undo.click();
  });
  return guides;
}

// The pen in the air: a faint dashed path from the lift point and a hollow
// dashed circle where the pen is, so pen-up travel reads apart from ink.
export function drawAir(ctx, { from, x, y }, scale, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.setLineDash([4 / scale, 4 / scale]);
  ctx.lineWidth = 1.5 / scale;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2 / scale;
  ctx.beginPath();
  ctx.arc(x, y, 7 / scale, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.restore();
}
