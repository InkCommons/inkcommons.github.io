// The endless wall. Cells are rendered lazily in the shared worker: the visible
// area plus a margin, nearest first. A cell's letter, palette and seed depend
// only on its column and row, so coming back shows the same initial.
import { PALETTES, cell, engine } from "../lettrine.js";

const i18n = /** @type {any} */ (window).InkCommonsI18n;
const wall = document.getElementById("wall");
const layer = document.getElementById("cells");
const position = document.getElementById("position");
const announce = document.getElementById("announce");
const shareLink = /** @type {HTMLAnchorElement} */ (document.getElementById("share-link"));
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const worker = engine();

// Cells kept beyond the visible area, on each side.
const MARGIN = 1;
// Least recently used SVGs beyond this count are dropped, unless on screen.
const CACHE_MIN = 160;
// Coordinates are clamped so CSS positions stay exact.
const LIMIT = 1_000_000;

const clamp = v => Math.max(-LIMIT, Math.min(LIMIT, v));
const key = (x, y) => x + "," + y;
const colors = Object.fromEntries(PALETTES.map(p => [p.id, p.colors]));

// View centre in cell units: cell (x, y) covers [x, x + 1) × [y, y + 1).
const query = new URLSearchParams(location.search);
const start = name => {
  const value = query.get(name);
  return /^-?\d{1,7}$/.test(value ?? "") ? clamp(Number(value)) : 0;
};
const view = { x: start("x") + 0.5, y: start("y") + 0.5 };
let active = { x: Math.floor(view.x), y: Math.floor(view.y) };
let step = 188;
let cellSize = 176;

const cache = new Map();   // key → blob URL, oldest first
const shown = new Map();   // key → cell element in the DOM
const pending = new Map(); // key → worker job id
let rendered = 0;
let frame = 0;

function measure() {
  const style = getComputedStyle(wall);
  cellSize = parseFloat(style.getPropertyValue("--cell")) || 176;
  step = cellSize + (parseFloat(style.getPropertyValue("--gap")) || 12);
}

function cacheGet(k) {
  const url = cache.get(k);
  if (url) {
    cache.delete(k);
    cache.set(k, url);
  }
  return url;
}

function cachePut(k, url, needed) {
  cache.set(k, url);
  const cap = Math.max(CACHE_MIN, Math.ceil(needed * 1.5));
  for (const old of cache.keys()) {
    if (cache.size <= cap) break;
    if (shown.has(old)) continue;
    URL.revokeObjectURL(cache.get(old));
    cache.delete(old);
  }
  wall.dataset.cap = String(cap);
}

function label(params, x, y, name = "wall.cell") {
  return i18n.t(name, {
    letter: params.letter, palette: i18n.t("initials.palette." + params.palette), seed: params.seed, x, y,
  });
}

function makeCell(x, y) {
  const params = cell(x, y);
  const a = document.createElement("a");
  a.className = "cell";
  a.tabIndex = -1;
  a.draggable = false;
  a.dataset.x = String(x);
  a.dataset.y = String(y);
  a.dataset.letter = params.letter;
  a.dataset.palette = params.palette;
  a.dataset.seed = String(params.seed);
  const [field, , letter] = colors[params.palette];
  a.style.setProperty("--field", field);
  a.style.setProperty("--letter", letter);
  a.href = "../?" + new URLSearchParams({ letter: params.letter, palette: params.palette, seed: String(params.seed) }) + "#generator";
  i18n.set(a, () => label(params, x, y, "wall.cell.label"), "aria-label");
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  img.decoding = "async";
  img.addEventListener("load", () => {
    a.classList.add("ready");
    rendered++;
    wall.dataset.rendered = String(rendered);
  });
  a.append(img);
  return a;
}

function request(x, y, priority, needed) {
  const k = key(x, y);
  if (cache.has(k) || pending.has(k)) return;
  const job = worker.render(cell(x, y), { priority, companion: false });
  pending.set(k, job.id);
  job.promise.then(({ svg }) => {
    pending.delete(k);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    cachePut(k, url, needed);
    const element = shown.get(k);
    if (element) element.querySelector("img").src = url;
    updateData();
  }, () => {
    pending.delete(k);
    updateData();
  });
}

function updateData() {
  wall.dataset.cells = String(shown.size);
  wall.dataset.cached = String(cache.size);
  wall.dataset.pending = String(pending.size);
}

// Place the cells around the view centre, add the missing ones, drop the
// others and cancel their queued renders.
function layout() {
  frame = 0;
  const width = wall.clientWidth;
  const height = wall.clientHeight;
  const halfX = width / 2 / step;
  const halfY = height / 2 / step;
  const x0 = Math.floor(view.x - halfX) - MARGIN;
  const x1 = Math.floor(view.x + halfX) + MARGIN;
  const y0 = Math.floor(view.y - halfY) - MARGIN;
  const y1 = Math.floor(view.y + halfY) + MARGIN;
  const needed = (x1 - x0 + 1) * (y1 - y0 + 1);
  const wanted = new Set();
  const order = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (Math.abs(x) > LIMIT || Math.abs(y) > LIMIT) continue;
      const k = key(x, y);
      wanted.add(k);
      let element = shown.get(k);
      if (!element) {
        element = makeCell(x, y);
        const url = cacheGet(k);
        if (url) element.querySelector("img").src = url;
        shown.set(k, element);
        layer.append(element);
      }
      const left = width / 2 + (x - view.x) * step + (step - cellSize) / 2;
      const top = height / 2 + (y - view.y) * step + (step - cellSize) / 2;
      element.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      element.classList.toggle("active", x === active.x && y === active.y);
      order.push([(x + 0.5 - view.x) ** 2 + (y + 0.5 - view.y) ** 2, x, y]);
    }
  }
  for (const [k, element] of shown) {
    if (!wanted.has(k)) {
      element.remove();
      shown.delete(k);
    }
  }
  const dropped = [];
  for (const [k, id] of pending) {
    if (!wanted.has(k)) {
      dropped.push(id);
      pending.delete(k);
    }
  }
  worker.cancel(dropped);
  order.sort((a, b) => a[0] - b[0]);
  for (const [distance, x, y] of order) request(x, y, distance, needed);
  updateData();
  const cx = Math.floor(view.x);
  const cy = Math.floor(view.y);
  wall.dataset.x = String(cx);
  wall.dataset.y = String(cy);
  i18n.set(position, () => i18n.t("wall.position", { x: cx, y: cy }));
  scheduleAddress(cx, cy);
}

function draw() {
  if (!frame) frame = requestAnimationFrame(layout);
}

let addressTimer = 0;
function scheduleAddress(x, y) {
  const href = "?" + new URLSearchParams({ x: String(x), y: String(y) });
  shareLink.href = href;
  clearTimeout(addressTimer);
  addressTimer = setTimeout(() => history.replaceState(null, "", href), 250);
}

// Moving the view by hand keeps the selected cell on screen.
function keepActiveVisible() {
  const halfX = wall.clientWidth / 2 / step;
  const halfY = wall.clientHeight / 2 / step;
  if (Math.abs(active.x + 0.5 - view.x) > halfX || Math.abs(active.y + 0.5 - view.y) > halfY) {
    active = { x: Math.floor(view.x), y: Math.floor(view.y) };
  }
}

function pan(dx, dy) {
  view.x = Math.max(-LIMIT, Math.min(LIMIT, view.x + dx));
  view.y = Math.max(-LIMIT, Math.min(LIMIT, view.y + dy));
  keepActiveVisible();
  draw();
}

// Pointer: drag to pan. A drag never counts as a click on a cell.
let drag = null;
let dragged = false;
wall.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, total: 0 };
  dragged = false;
});
wall.addEventListener("pointermove", event => {
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  drag.x = event.clientX;
  drag.y = event.clientY;
  drag.total += Math.abs(dx) + Math.abs(dy);
  if (drag.total > 6 && !dragged) {
    dragged = true;
    wall.setPointerCapture(event.pointerId);
  }
  if (dragged) pan(-dx / step, -dy / step);
});
const endDrag = event => {
  if (drag && event.pointerId === drag.id) drag = null;
};
wall.addEventListener("pointerup", endDrag);
wall.addEventListener("pointercancel", endDrag);
wall.addEventListener("click", event => {
  if (dragged) {
    event.preventDefault();
    dragged = false;
  }
}, true);

// Wheel and trackpad: scroll the wall in both directions.
wall.addEventListener("wheel", event => {
  event.preventDefault();
  const scale = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? wall.clientHeight : 1;
  let dx = event.deltaX * scale;
  let dy = event.deltaY * scale;
  if (event.shiftKey && !dx) [dx, dy] = [dy, 0];
  pan(dx / step, dy / step);
}, { passive: false });

// Keyboard: move the selected cell; the view follows, smoothly unless the
// system asks for reduced motion.
let glide = 0;
function centreOn(x, y) {
  const target = { x: x + 0.5, y: y + 0.5 };
  cancelAnimationFrame(glide);
  if (reduceMotion.matches) {
    view.x = target.x;
    view.y = target.y;
    draw();
    return;
  }
  const from = { ...view };
  const startTime = performance.now();
  const tick = now => {
    const t = Math.min(1, (now - startTime) / 180);
    const ease = 1 - (1 - t) ** 3;
    view.x = from.x + (target.x - from.x) * ease;
    view.y = from.y + (target.y - from.y) * ease;
    layout();
    if (t < 1) glide = requestAnimationFrame(tick);
  };
  glide = requestAnimationFrame(tick);
}

function select(x, y) {
  active = { x: clamp(x), y: clamp(y) };
  const halfX = Math.max(0.5, wall.clientWidth / 2 / step - 0.5);
  const halfY = Math.max(0.5, wall.clientHeight / 2 / step - 0.5);
  const offX = active.x + 0.5 - view.x;
  const offY = active.y + 0.5 - view.y;
  if (Math.abs(offX) > halfX || Math.abs(offY) > halfY) {
    centreOn(Math.abs(offX) > halfX ? active.x : view.x - 0.5, Math.abs(offY) > halfY ? active.y : view.y - 0.5);
  } else draw();
  const params = cell(active.x, active.y);
  i18n.set(announce, () => label(params, active.x, active.y));
}

wall.addEventListener("keydown", event => {
  const rows = Math.max(1, Math.floor(wall.clientHeight / step));
  const moves = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    PageUp: [0, -rows], PageDown: [0, rows],
  };
  if (event.key in moves) {
    const [dx, dy] = moves[event.key];
    select(active.x + dx, active.y + dy);
  } else if (event.key === "Home") {
    select(0, 0);
    centreOn(0, 0);
  } else if (event.key === "Enter" || event.key === " ") {
    shown.get(key(active.x, active.y))?.click();
  } else return;
  event.preventDefault();
});
wall.addEventListener("focus", () => select(active.x, active.y));

document.getElementById("origin").addEventListener("click", () => {
  active = { x: 0, y: 0 };
  centreOn(0, 0);
  wall.focus({ preventScroll: true });
});
document.getElementById("copy-link").addEventListener("click", async () => {
  const button = document.getElementById("copy-link");
  try {
    await navigator.clipboard.writeText(new URL(shareLink.getAttribute("href"), location.href).href);
    i18n.set(button, "initials.copied");
  } catch {
    i18n.set(button, "initials.copyFailed");
  }
  setTimeout(() => i18n.set(button, "initials.copy"), 2000);
});

new ResizeObserver(() => {
  measure();
  draw();
}).observe(wall);
measure();
layout();
