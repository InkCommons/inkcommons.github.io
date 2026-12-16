"use strict";

// Keep the native textarea as the text, IME, clipboard and undo owner.
// Project the engine's per-letter coordinates onto its UTF-16 selection.
function createCursiveInput(text, trace) {
  const field = document.querySelector("#field"),
    content = text.parentElement;
  const canvas = content.querySelector("canvas"),
    ctx = canvas.getContext("2d");
  const caret = content.querySelector("#caret"),
    pen = content.querySelector(".inkcommons-pen");
  const mode = document.querySelector("#cursive-input"),
    animate = document.querySelector("#animate-input"),
    nib = document.querySelector("#pen-input");
  const contrast = matchMedia("(forced-colors: active)"),
    reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const pitch = 92,
    scale = 32,
    baseline = 60,
    margin = 40;
  let rows = [],
    options = {},
    composing = false,
    enabled = false,
    typed = false,
    drag = null,
    motion = null,
    frame = 0;

  function layout(lines, settings) {
    options = settings;
    const offsets = [0];
    for (const part of text.value.matchAll(/\P{Mark}\p{Mark}*/gu))
      offsets.push(part.index + part[0].length);
    let at = 0;
    rows = lines.map(({ line, ink }, index) => {
      const letters = Array.from(line, () => ({
        min: Infinity,
        max: -Infinity,
      }));
      for (const [x, y, , , , id] of ink) {
        const bounds = letters[id];
        if (!bounds) continue;
        const u = x + y * settings.slant;
        bounds.min = Math.min(bounds.min, u);
        bounds.max = Math.max(bounds.max, u);
      }
      const stops = [{ x: margin, offset: offsets[at] }];
      let edge = 0;
      for (const [i, letter] of letters.entries()) {
        const next = letters[i + 1];
        const right = Number.isFinite(letter.max)
          ? Number.isFinite(next?.min)
            ? (letter.max + next.min) / 2
            : letter.max
          : edge + settings.space;
        edge = Math.max(edge + 0.12, right);
        stops.push({ x: margin + edge * scale, offset: offsets[++at] });
      }
      at++; // A soft wrap consumes a space, a hard wrap a newline.
      return { stops, ink, index, y: baseline + pitch * index };
    });
    sync();
    if (typed && enabled && animate.checked && !reduced.matches) {
      const { row, column } = position(text.selectionEnd);
      const letter = column - 1;
      const path = row.ink.filter((p) => p[5] === letter);
      if (path.length > 1) {
        motion = {
          row,
          letter,
          start: performance.now(),
          from: path[0][3],
          to: path.at(-1)[3],
        };
        frame = requestAnimationFrame(tick);
      }
    }
    typed = false;
    paint();
  }

  function tick() {
    if (!motion) return;
    paint();
    if (motion) frame = requestAnimationFrame(tick);
  }
  function position(offset) {
    for (const row of rows) {
      const column = row.stops.findIndex((s) => s.offset >= offset);
      if (column >= 0) return { row, column, stop: row.stops[column] };
    }
    const row = rows.at(-1);
    return { row, column: row.stops.length - 1, stop: row.stops.at(-1) };
  }
  function sync() {
    cancelAnimationFrame(frame);
    motion = null;
    enabled =
      mode.checked &&
      !options.invalid &&
      !composing &&
      !contrast.matches &&
      !!ctx &&
      !!rows.length;
    field.classList.toggle("ink", enabled);
    animate.parentElement.hidden = nib.parentElement.hidden = !mode.checked;
    pen.hidden = caret.hidden = true;
    canvas.hidden = !enabled;
    content.style.width = enabled
      ? Math.ceil(Math.max(...rows.map((r) => r.stops.at(-1).x)) + margin) +
        "px"
      : "";
    content.style.height = enabled ? pitch * rows.length + "px" : "";
    const wrap = enabled ? "off" : "soft";
    if (text.wrap !== wrap) text.wrap = wrap;
    if (enabled) reveal();
  }
  function reveal() {
    if (!enabled) return;
    if (document.activeElement === text) {
      const offset =
        text.selectionDirection === "backward"
          ? text.selectionStart
          : text.selectionEnd;
      const { row, stop } = position(offset);
      const x = stop.x,
        y = row.index * pitch;
      field.scrollLeft = Math.max(
        0,
        Math.min(
          x - margin,
          Math.max(field.scrollLeft, x + margin - field.clientWidth),
        ),
      );
      field.scrollTop = Math.min(
        y,
        Math.max(field.scrollTop, y + pitch - field.clientHeight),
      );
    }
    paint();
  }
  function paint() {
    if (!enabled) return;
    const w = field.clientWidth,
      h = field.clientHeight,
      ratio = Math.min(3, devicePixelRatio);
    const sx = field.scrollLeft,
      sy = field.scrollTop;
    if (
      canvas.width !== Math.ceil(w * ratio) ||
      canvas.height !== Math.ceil(h * ratio)
    ) {
      canvas.width = Math.ceil(w * ratio);
      canvas.height = Math.ceil(h * ratio);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
    }
    ctx.setTransform(ratio, 0, 0, ratio, -sx * ratio, -sy * ratio);
    ctx.clearRect(sx, sy, w, h);
    const focus = document.activeElement === text;
    const start = text.selectionStart,
      end = text.selectionEnd;
    const cursor = position(end);
    let x = cursor.stop.x,
      y = cursor.row.y;
    if (
      motion &&
      (performance.now() - motion.start) *
        Number(document.querySelector("#speed").value) >=
        260
    )
      motion = null;
    for (const row of rows) {
      if (row.y < sy - pitch || row.y > sy + h + pitch) continue;
      if (focus && start !== end) {
        const selected = row.stops.filter(
          (s) => s.offset >= start && s.offset <= end,
        );
        if (selected.length) {
          ctx.fillStyle = "#dce8f6";
          ctx.fillRect(
            selected[0].x,
            row.y - 48,
            selected.at(-1).x - selected[0].x,
            72,
          );
        }
      }
      if (document.querySelector("#guide").checked) {
        ctx.fillStyle = "#e1ddd5";
        for (let i = -3; i <= 2; i++)
          ctx.fillRect(sx, Math.round(row.y + i * scale * 0.42), w, 1);
      }
      ctx.save();
      ctx.translate(margin, row.y);
      ctx.scale(scale, scale);
      const move = motion?.row === row ? motion : null;
      const progress = move
        ? ((performance.now() - move.start) *
            Number(document.querySelector("#speed").value)) /
          260
        : 1;
      const time = move
        ? move.from + (move.to - move.from) * progress
        : Infinity;
      const tip = trace(ctx, row.ink, 0.85 / ratio / scale, time, move?.letter);
      if (tip && move) {
        x = margin + tip[0] * scale;
        y = row.y + tip[1] * scale;
      }
      ctx.restore();
    }
    const show = focus && start === end;
    caret.hidden = !show || nib.checked;
    pen.hidden = !show || !nib.checked;
    caret.style.cssText =
      "left:" +
      cursor.stop.x +
      "px;top:" +
      (cursor.row.y - 42) +
      "px;height:53px;transform-origin:0 42px;transform:skewX(" +
      Math.atan(-options.slant) +
      "rad)";
    pen.style.left = x - 7 + (motion ? 0 : 4) + "px";
    pen.style.top = y - 50 + "px";
    pen.classList.toggle("is-left", options.left);
  }
  function nearest(row, x) {
    return row.stops.reduce((a, b) =>
      Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b,
    ).offset;
  }
  function hit(event) {
    const box = content.getBoundingClientRect();
    const y = event.clientY - box.top;
    const row =
      rows[Math.max(0, Math.min(rows.length - 1, Math.floor(y / pitch)))];
    return nearest(row, event.clientX - box.left + (y - row.y) * options.slant);
  }
  function select(a, b) {
    text.setSelectionRange(
      Math.min(a, b),
      Math.max(a, b),
      a > b ? "backward" : "forward",
    );
    motion = null;
    reveal();
  }
  const anchor = () =>
    text.selectionDirection === "backward"
      ? text.selectionEnd
      : text.selectionStart;
  text.addEventListener("pointerdown", (event) => {
    if (!enabled || event.button !== 0) return;
    event.preventDefault();
    const offset = hit(event);
    drag = event.shiftKey ? anchor() : offset;
    text.focus({ preventScroll: true });
    text.setPointerCapture(event.pointerId);
    select(drag, offset);
  });
  text.addEventListener("pointermove", (e) => {
    if (enabled && drag !== null && text.hasPointerCapture(e.pointerId))
      select(drag, hit(e));
  });
  text.addEventListener("lostpointercapture", () => (drag = null));
  text.addEventListener("keydown", (event) => {
    if (
      !enabled ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)
    )
      return;
    event.preventDefault();
    const { row, stop } = position(
      text.selectionDirection === "backward"
        ? text.selectionStart
        : text.selectionEnd,
    );
    const target =
      event.key === "Home"
        ? row.stops[0].offset
        : event.key === "End"
          ? row.stops.at(-1).offset
          : nearest(
              rows[row.index + (event.key === "ArrowUp" ? -1 : 1)] ?? row,
              stop.x,
            );
    select(event.shiftKey ? anchor() : target, target);
  });
  text.addEventListener("input", (e) => {
    typed = e.inputType === "insertText" && !!e.data && e.data.length === 1;
  });
  text.addEventListener("compositionstart", () => {
    composing = true;
    sync();
  });
  text.addEventListener("compositionend", () => {
    composing = false;
    sync();
  });
  for (const control of [mode, animate, nib, contrast, reduced])
    control.addEventListener("change", sync);
  for (const event of ["focus", "blur", "select"])
    text.addEventListener(event, reveal);
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === text) reveal();
  });
  field.addEventListener("scroll", paint);
  new ResizeObserver(reveal).observe(field);
  return { layout, paint };
}
