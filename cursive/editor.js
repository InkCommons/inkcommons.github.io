"use strict";

function paperKind() {
  return document.querySelector('#guide input:checked').value;
}

// A written line occupies one large Seyès square or two small squares.
function gridPitch(kind, interline) {
  return kind === "seyes" || kind === "squares" ? 4 * interline : null;
}

// Ruled paper behind the writing. The interline is the x-height.
// Seyès ("grands carreaux"): a strong rule every four interlines, with the
// baseline on a strong rule, vertical rules on the same 4-interline grid and
// a red margin. "Petits carreaux": a square grid of two interlines.
// "lines": the guide lines used before, three above and two below.
function drawPaper(ctx, kind, { left, width, baseline, interline, from, to, margin, thin, thick, ruledMargin = false }) {
  if (!kind) return;
  const rule = (y, size, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(left, Math.round(y), width, size);
  };
  if (kind === "lines") {
    for (let i = -3; i <= 2; i++)
      rule(baseline + i * interline, i === 0 ? thick : thin, palette.guide);
    return;
  }
  const step = kind === "seyes" ? 1 : 2,
    major = kind === "seyes" ? 4 : 2;
  const top = baseline + from * interline,
    bottom = baseline + to * interline;
  for (let i = Math.ceil(from / step) * step; i <= to; i += step) {
    const strong = kind === "seyes" && i % major === 0;
    rule(baseline + i * interline, strong ? thick : thin, strong ? palette.paperStrong : palette.paper);
  }
  ctx.fillStyle = kind === "seyes" ? palette.paperStrong : palette.paper;
  const cell = major * interline;
  const first = ruledMargin ? Math.ceil((left - margin) / cell) : 1;
  for (let x = margin + first * cell; x < left + width; x += cell)
    if (x !== margin) ctx.fillRect(Math.round(x), top, thin, bottom - top);
  ctx.fillStyle = palette.margin;
  ctx.fillRect(Math.round(margin), top, thick, bottom - top);
}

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
    nib = document.querySelector("#pen-input");
  const contrast = matchMedia("(forced-colors: active)");
  const lineBox = 92,
    scale = 32,
    interline = scale * 0.42,
    baseline = 60,
    margin = 40;
  let pitch = lineBox,
    rows = [],
    options = {},
    composing = false,
    enabled = false,
    drag = null;

  function layout(lines, settings) {
    options = settings;
    const offsets = [0];
    for (const part of text.value.matchAll(/\P{Mark}\p{Mark}*/gu))
      offsets.push(part.index + part[0].length);
    rows = lines.map(({ line, ink, offset }, index) => {
      let at = offset;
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
      return { stops, ink, index, offset };
    });
    sync();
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
    pitch = gridPitch(paperKind(), interline) ?? lineBox;
    for (const row of rows) row.y = baseline + pitch * row.index;
    enabled =
      mode.checked &&
      !options.invalid &&
      !composing &&
      !contrast.matches &&
      !!ctx &&
      !!rows.length;
    field.classList.toggle("ink", enabled);
    nib.parentElement.hidden = !mode.checked;
    pen.hidden = caret.hidden = true;
    canvas.hidden = !enabled;
    content.style.width = enabled
      ? Math.ceil(Math.max(...rows.map((r) => r.stops.at(-1).x)) + margin) +
        "px"
      : "";
    content.style.height = enabled ? lineBox + pitch * (rows.length - 1) + "px" : "";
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
      // The native caret is already at the end of a paste. Follow the
      // current letter without changing the selection or undo history.
      const index = typing?.paste ? currentLetter() : null;
      const line =
        index == null ? null : rows.findLast((r) => r.offset <= index);
      const { row, stop } = line
        ? { row: line, stop: line.stops[index - line.offset] }
        : position(offset);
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
        Math.max(field.scrollTop, y + lineBox - field.clientHeight),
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
    const kind = paperKind();
    const paper = { left: sx, width: w, interline, margin: margin / 2, thin: 1, thick: 1 };
    if (gridPitch(kind, interline)) {
      drawPaper(ctx, kind, {
        ...paper, baseline,
        from: (sy - baseline) / interline,
        to: (sy + h - baseline) / interline,
      });
    }
    const selectionTop = Math.min(48, pitch * 2 / 3);
    for (const row of rows) {
      if (row.y < sy - lineBox || row.y > sy + h + lineBox) continue;
      if (focus && start !== end) {
        const selected = row.stops.filter(
          (s) => s.offset >= start && s.offset <= end,
        );
        if (selected.length) {
          ctx.fillStyle = palette.selection;
          ctx.fillRect(
            selected[0].x,
            row.y - selectionTop,
            selected.at(-1).x - selected[0].x,
            Math.min(72, pitch),
          );
        }
      }
      if (kind === "lines") drawPaper(ctx, kind, { ...paper, baseline: row.y });
      ctx.save();
      ctx.translate(margin, row.y);
      ctx.scale(scale, scale);
      const tip = trace(
        ctx,
        row.ink,
        0.85 / ratio / scale,
        Infinity,
        row.offset,
      );
      if (tip && typing) {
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
    pen.style.left = x - 7 + (typing ? 0 : 4) + "px";
    pen.style.top = y - 50 + "px";
    pen.classList.toggle("is-left", options.left);
    // The engine measures the barrel from the positive x axis. The SVG points up at rest.
    pen.style.transform = Number.isFinite(options.grip)
      ? "rotate(" + (90 + options.grip) + "deg)"
      : "";
  }
  function nearest(row, x) {
    return row.stops.reduce((a, b) =>
      Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b,
    ).offset;
  }
  function hit(event) {
    const box = content.getBoundingClientRect();
    const y = event.clientY - box.top;
    const index = Math.floor((y - baseline + 2 * pitch / 3) / pitch);
    const row = rows[Math.max(0, Math.min(rows.length - 1, index))];
    return nearest(row, event.clientX - box.left + (y - row.y) * options.slant);
  }
  function select(a, b) {
    text.setSelectionRange(
      Math.min(a, b),
      Math.max(a, b),
      a > b ? "backward" : "forward",
    );
    finishTyping();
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
  text.addEventListener("compositionstart", () => {
    composing = true;
    sync();
  });
  text.addEventListener("compositionend", () => {
    composing = false;
    sync();
  });
  for (const control of [mode, nib, contrast])
    control.addEventListener("change", sync);
  for (const event of ["focus", "blur", "select"])
    text.addEventListener(event, reveal);
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === text) reveal();
  });
  field.addEventListener("scroll", paint);
  new ResizeObserver(reveal).observe(field);
  return { layout, paint, reveal, sync };
}
