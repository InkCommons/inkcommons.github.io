import { addInkTools, touches } from "./ink-tools.js?v=gestures2";
import { bounds, classify } from "./ink-gestures.js?v=spacing3";
import { addGestureHelp } from "./gesture-help.js?v=spacing4";
import { RATIO, track, createGuideControl, readLink, chosen, xHeightOf } from "./guides.js";
import { createPaperControl, paperOf } from "./paper.js";

// Both the recogniser and capture page use the same canvas and sample order.
export function createPad(pad, changed, { movable = false } = {}) {
  const ctx = pad.getContext("2d");
  let strokes = [];
  let highlighted = null;
  let pointer = null;
  let erase = null;
  const history = [], future = [];
  const gestures = { scratch: false, lasso: false };
  if (movable) Object.assign(gestures, { insert: false, bridge: false, space: false });
  let selection = null, contact = null;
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
    const accent = getComputedStyle(pad).getPropertyValue("--red");
    const dx = contact?.dx ?? 0, dy = contact?.dy ?? 0;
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
      const marked = selection?.items.has(strokes[s]);
      if (marked) {
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.translate(dx, dy);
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
      if (marked) ctx.restore();
    });
    if (selection) {
      const b = selection.box, margin = 10 / scale;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5 / scale;
      ctx.setLineDash([5 / scale, 4 / scale]);
      ctx.strokeRect(b.left + dx - margin, b.top + dy - margin,
        b.right - b.left + 2 * margin, b.bottom - b.top + 2 * margin);
      ctx.restore();
    }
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

  // Edits replace arrays, keeping old coordinates and channel values for Undo.
  function replace(next) {
    future.length = 0;
    history.push({ before: strokes, frame, remaining: next.length });
    if (history.length > 128) history.shift();
    strokes = next;
  }

  function select(next) {
    selection = next;
    pad.dispatchEvent(new Event("ink-selection"));
  }

  function beginContact(event, pointerType) {
    const rect = pad.getBoundingClientRect();
    const { scale, left, top } = editing(rect);
    const x = (event.clientX - rect.left - left) / scale;
    const y = (event.clientY - rect.top - top) / scale;
    const b = selection.box, margin = 12 / scale;
    const inside = x >= b.left - margin && x <= b.right + margin &&
      y >= b.top - margin && y <= b.bottom + margin;
    contact = { pointerType, x, y, inside, dx: 0, dy: 0, moved: false };
    if (!inside) select(null); // Consume this entire contact, even if it drags.
  }

  function moveContact(point, rect, scale, top) {
    if (!contact.inside) return;
    if (Math.hypot(point.x - contact.x, point.y - contact.y) * scale < 5 && !contact.moved) return;
    contact.moved = true;
    if (!movable) return;
    pad.classList.add("moving-ink");
    const b = selection.box;
    const clamp = (v, min, max) => Math.max(Math.min(0, min), Math.min(Math.max(0, max), v));
    contact.dx = clamp(point.x - contact.x, 2 / scale - b.left, (rect.width - 2) / scale - b.right);
    contact.dy = clamp(point.y - contact.y, (2 - top) / scale - b.top, (rect.height - 2 - top) / scale - b.bottom);
  }

  function endContact(keep) {
    const { x, y, dx, dy, moved, inside } = contact;
    contact = null;
    pad.classList.remove("moving-ink");
    if (!keep || !inside) return;
    const now = performance.now(), last = selection.tap;
    selection.tap = null;
    if (moved) {
      if (!dx && !dy) return;
      const movedStrokes = [];
      replace(strokes.map(stroke => {
        if (!selection.items.has(stroke)) return stroke;
        const copy = { ...stroke, points: stroke.points.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) };
        movedStrokes.push(copy);
        return copy;
      }));
      select({ items: new Set(movedStrokes), box: bounds(movedStrokes) });
    } else if (last && now - last.time <= 480 &&
        Math.hypot(x - last.x, y - last.y) * editing(pad.getBoundingClientRect()).scale <= 24) {
      pad.dispatchEvent(new Event("ink-actions"));
    } else selection.tap = { x, y, time: now };
  }

  function interpret() {
    const rect = pad.getBoundingClientRect();
    const scale = editing(rect).scale;
    // A page's edit mode (the Formula demo's, ADR 0036) sees the stroke
    // first. A gesture is never ink: it leaves the strokes it returns, as
    // one Undo step, or nothing when it returns none. `amend` adds them to
    // the last Undo step instead (the strokes of one insertion).
    const edit = api.editGesture?.(strokes.at(-1), strokes.slice(0, -1), scale);
    if (edit) {
      strokes.pop();
      const last = history.at(-1);
      if (edit.strokes && edit.amend && last?.remaining === strokes.length) {
        future.length = 0;
        last.remaining = edit.strokes.length;
        strokes = edit.strokes;
      } else if (edit.strokes) replace(edit.strokes);
      return;
    }
    // While it is on, the pad's own gestures wait: its only erasure is its own.
    const result = api.gesturesSuspended ? null : classify(strokes, scale, gestures, rect.width);
    if (!result) { future.length = 0; return; }
    const loop = strokes.pop();
    if (result.shift) replace(strokes.map(stroke => result.shift.items.has(stroke)
      ? { ...stroke, points: stroke.points.map(p => ({ ...p, x: p.x + result.shift.dx })) } : stroke));
    else if (result.kept) replace(result.kept);
    else select({ items: new Set(result.selected), box: bounds(result.selected), loop });
  }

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
      if (contact) moveContact(sample, rect, scale, top);
      else if (erase) {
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
  const active = () => contact?.pointerType ?? erase?.pointerType ?? strokes.at(-1)?.pointerType;
  function owns(event) {
    return event.pointerId === pointer || (cursor(event.pointerType) && cursor(active()));
  }

  // Finish the current stroke and keep its ink. Only a touch that was
  // cancelled before it moved is dropped: a scroll or a palm, not writing.
  function endStroke(keep) {
    if (pointer === null) return;
    pointer = null;
    if (contact) endContact(keep);
    else if (erase) {
      const next = strokes;
      strokes = erase.before;
      if (keep && strokes.length !== next.length) replace(next);
      erase = null;
      if (keep) pad.dispatchEvent(new Event("ink-erased"));
    } else {
      const stroke = strokes.at(-1);
      if (keep) interpret();
      else if (stroke.pointerType === "touch" && stroke.points.length < 2) strokes.pop();
      else future.length = 0;
    }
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
    if (selection) beginContact(event, pointerType);
    else if (pad.classList.contains("erasing")) erase = { before: strokes, pointerType };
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
    canvas: pad, gestures, movable,
    /**
     * Null, or a page's edit mode: (stroke, ink before it, CSS px per ink
     * unit) → null to keep the stroke as ink, or `{ strokes }`, the pad's
     * new strokes (one Undo step), or `{}` to drop the stroke. With
     * `amend: true`, the new strokes join the last Undo step, if the ink
     * has not changed since it.
     */
    editGesture: null,
    /**
     * True while a page's edit mode suspends the pad's own gestures (scratch,
     * circle to select, spacing). The writer's choices in `gestures` stay.
     */
    gesturesSuspended: false,
    get selection() { return selection; },
    deselect() {
      if (pointer !== null) return;
      const hadSelection = !!selection;
      select(null);
      draw();
      if (hadSelection) changed();
    },
    replaceSelection(target, generated) {
      if (!movable || !target || target !== selection || pointer !== null || pad.inert || !generated.length) return false;
      const b = target.box, g = bounds(generated);
      const rect = pad.getBoundingClientRect();
      const {scale, top} = editing(rect);
      const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
      // Preserve aspect ratio. Leave enough room to turn a flat dash into
      // a taller symbol without dropping neighbouring strokes.
      const width = Math.min(Math.max(28 / scale, b.right - b.left), 2 * Math.min(cx, rect.width / scale - cx));
      const height = Math.min(Math.max(28 / scale, b.bottom - b.top),
        2 * Math.min(cy + top / scale, (rect.height - top) / scale - cy));
      const k = Math.min(width / (g.right - g.left), height / (g.bottom - g.top));
      if (!Number.isFinite(k) || k <= 0) return false;
      // Fit synthetic time into the first contiguous selected run. Earlier
      // and later neighbours keep their exact timestamps, even with late marks.
      const first = strokes.find(s => target.items.has(s));
      let last = first;
      for (let i = strokes.indexOf(first) + 1; i < strokes.length && target.items.has(strokes[i]); i++) last = strokes[i];
      const start = first.points[0].t, end = last.points.at(-1).t;
      const t0 = generated[0].points[0].t, duration = generated.at(-1).points.at(-1).t - t0;
      const timed = Number.isFinite(start) && Number.isFinite(end) && end >= start && duration > 0;
      const fitted = generated.map(stroke => ({...stroke, points: stroke.points.map(p => ({
        t: timed ? start + (p.t - t0) / duration * (end - start) : p.t, pressure: p.pressure,
        x: cx + (p.x - (g.left + g.right) / 2) * k, y: cy + (p.y - (g.top + g.bottom) / 2) * k,
      }))}));
      replace(strokes.flatMap(s => s === first ? fitted : target.items.has(s) ? [] : [s]));
      select(null);
      draw();
      changed();
      return true;
    },
    deleteSelection() {
      if (!selection || pointer !== null || pad.inert) return;
      replace(strokes.filter(stroke => !selection.items.has(stroke)));
      select(null);
      draw();
      changed();
    },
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
      if (pointer !== null || !strokes.length) return Promise.resolve();
      if (selection) api.deselect();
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
    get canRedo() { return pointer === null && future.length > 0; },
    get canUndo() { return pointer === null && !!(strokes.length || history.length); },
    get drawing() { return pointer !== null; },
    /** Map ink coordinates to CSS pixels: left + x · scale, top + y · scale. */
    get transform() { return strokes.length ? view(pad.getBoundingClientRect()) : null; },
    preview(ranges) {
      if (ranges) select(null);
      highlighted = ranges;
      pad.inert = ranges !== null;
      draw();
    },
    undo() {
      if (pointer !== null) return;
      stopPlayback();
      const loop = selection?.loop;
      select(null);
      if (loop) {
        future.length = 0;
        strokes.push(loop);
      } else if (history.at(-1)?.remaining === strokes.length) {
        future.push({ after: strokes, frame });
        const previous = history.pop();
        strokes = previous.before;
        frame = previous.frame;
      } else if (strokes.length) future.push({ stroke: strokes.pop(), frame });
      if (future.length > 128) future.shift();
      draw();
      changed();
    },
    redo() {
      if (!api.canRedo || pad.inert) return;
      stopPlayback();
      select(null);
      const next = future.pop();
      if (next.stroke) strokes.push(next.stroke);
      else {
        history.push({ before: strokes, frame, remaining: next.after.length });
        strokes = next.after;
      }
      frame = next.frame;
      draw();
      changed();
    },
    rewrite(next, size) {
      if (!movable || pointer !== null || pad.inert || selection) return false;
      stopPlayback();
      replace(next);
      frame = framed(size);
      draw();
      changed();
      return true;
    },
    reset(next = [], size) {
      stopPlayback();
      pointer = null;
      erase = null;
      contact = null;
      pad.classList.remove("moving-ink");
      select(null);
      history.length = future.length = 0;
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
  if (settings) {
    after.remove();
    addGestureHelp(pad, settings, clear.parentElement, pad.movable);
  }
  undo.addEventListener("click", () => onUndo());
  clear.addEventListener("click", () => {
    guides.clearNote();
    onClear();
  });
  document.addEventListener("keydown", event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "z") return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, math-field, [contenteditable]")) return;
    const action = event.shiftKey ? document.getElementById("redo-ink") : undo;
    if (action.disabled || action.hidden || action.closest("[hidden]") || pad.canvas.inert) return;
    event.preventDefault();
    action.click();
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
