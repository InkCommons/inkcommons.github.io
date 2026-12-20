// A local contact sheet. Never embed the source XML or parse a filename as HTML.
import { readInkmlFile, errorKey } from "../inkml-open.js";

const maxFiles = 100, maxBytes = 32 * 1024 * 1024, maxPoints = 400000;

function preview({ strokes, frame }) {
  const canvas = document.createElement("canvas");
  canvas.width = 288;
  canvas.height = 144;
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d");
  const scale = Math.min(canvas.width / frame.width, canvas.height / frame.height);
  ctx.translate((canvas.width - scale * frame.width) / 2, (canvas.height - scale * frame.height) / 2);
  ctx.lineWidth = 3;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  for (const { points } of strokes) {
    ctx.moveTo(points[0].x * scale, points[0].y * scale);
    // Include a zero-length segment for dots.
    for (const p of points) ctx.lineTo(p.x * scale, p.y * scale);
  }
  ctx.stroke();
  return canvas;
}

export function createExplorer({ display, status, outputType }) {
  const { t, set } = window.InkCommonsI18n;
  const panel = document.querySelector("#ink-explorer");
  const grid = panel.querySelector(".ink-grid");
  const count = panel.querySelector("#ink-count");
  const prev = panel.querySelector("#ink-prev"), next = panel.querySelector("#ink-next");
  let items = [], selected = -1, mode = outputType.value, revision = 0;
  // A formula file can switch the reader automatically. Remember the
  // user's own choice so the next ordinary file switches back.
  outputType.addEventListener("change", () => { mode = outputType.value; });

  function close() {
    revision++;
    items = [];
    selected = -1;
    grid.replaceChildren();
    panel.hidden = true;
    set(count, "");
  }

  function select(index, focus = false) {
    const item = items[index];
    if (!item) return;
    revision++;
    items[selected]?.button.setAttribute("aria-pressed", "false");
    selected = index;
    item.button.setAttribute("aria-pressed", "true");
    prev.disabled = index === 0;
    next.disabled = index === items.length - 1;
    set(count, () => t("demo.files.count", { index: index + 1, total: items.length }));
    if (focus) item.button.focus({ preventScroll: true });
    const top = item.button.offsetTop, bottom = top + item.button.offsetHeight;
    if (top < grid.scrollTop) grid.scrollTop = top;
    else if (bottom > grid.scrollTop + grid.clientHeight) grid.scrollTop = bottom - grid.clientHeight;
    display(item.ink, item.name, mode);
  }

  prev.addEventListener("click", () => select(selected - 1));
  next.addEventListener("click", () => select(selected + 1));
  panel.querySelector("#ink-close").addEventListener("click", () => {
    close();
    document.querySelector("#open-inkml").focus();
  });
  grid.addEventListener("keydown", event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const at = items.findIndex(item => item.button === event.target);
    if (at < 0) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    select(at + (event.key === "ArrowLeft" ? -1 : 1), true);
  });

  async function open(files, current) {
    if (files.length > maxFiles || files.reduce((n, file) => n + file.size, 0) > maxBytes) {
      set(status, "demo.files.limit");
      return;
    }
    const request = ++revision;
    const rows = [];
    let points = 0;
    for (const file of files) {
      try {
        const ink = await readInkmlFile(file);
        if (!current() || request !== revision) return;
        points += ink.strokes.reduce((n, stroke) => n + stroke.points.length, 0);
        if (points > maxPoints) {
          set(status, "demo.files.limit");
          return;
        }
        rows.push({ name: file.name, ink });
      } catch (error) {
        if (!current() || request !== revision) return;
        rows.push({ name: file.name, error: errorKey(error.code) });
      }
    }
    close();
    for (const row of rows) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ink-tile";
      button.title = row.name;
      if (row.ink) {
        const index = items.length;
        items.push({ ...row, button });
        button.append(preview(row.ink));
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", () => select(index));
      } else {
        const error = document.createElement("span");
        set(error, row.error);
        button.append(error);
        button.disabled = true;
      }
      const filename = document.createElement("bdi");
      filename.textContent = row.name;
      button.append(filename);
      grid.append(button);
    }
    panel.hidden = false;
    grid.scrollTop = 0;
    if (items.length) select(0);
    else {
      prev.disabled = next.disabled = true;
      set(count, "demo.files.none");
      set(status, "demo.files.none");
    }
  }

  return { open, close };
}
