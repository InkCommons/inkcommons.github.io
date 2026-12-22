import { icon } from "./icons.js?v=inktools1";

const { set } = window.InkCommonsI18n;
window.InkCommonsI18n.add({
  en: {
    "tools.redo": "Redo (Ctrl+Shift+Z or ⌘⇧Z)",
    "tools.pen": "Pen", "tools.eraser": "Eraser", "tools.options": "Eraser mode",
    "tools.once": "One gesture", "tools.stay": "Stay active",
  },
  fr: {
    "tools.redo": "Rétablir (Ctrl+Maj+Z ou ⌘⇧Z)",
    "tools.pen": "Stylo", "tools.eraser": "Gomme", "tools.options": "Mode de la gomme",
    "tools.once": "Un geste", "tools.stay": "Rester active",
  },
});

// Test the capsule swept between two samples, including taps and very fast
// movements. All distances are in the original ink frame.
function near(p, a, b, r) {
  const x = b.x - a.x, y = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)));
  return (p.x - a.x - x * t) ** 2 + (p.y - a.y - y * t) ** 2 <= r * r;
}
function side(p, a, b) {
  return Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
}
export function touches(points, a, b, radius) {
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (near(p, a, b, radius)) return true;
    if (!i) continue;
    const q = points[i - 1];
    if (near(a, p, q, radius) || near(b, p, q, radius) ||
        (side(p, a, b) * side(q, a, b) < 0 && side(a, p, q) * side(b, p, q) < 0)) return true;
  }
  return false;
}

export function addInkTools(pad, clear) {
  const key = "inkcommons-eraser-once";
  let once = false;
  try { once = localStorage.getItem(key) === "true"; } catch { /* Optional preference. */ }
  const group = document.createElement("div");
  group.className = "ink-tools";
  clear.after(group);
  function button(id, label, glyph) {
    const item = document.createElement("button");
    item.type = "button";
    item.id = id;
    if (glyph) {
      item.append(icon(glyph));
      set(item, label, "aria-label");
      set(item, label, "title");
    } else set(item, label);
    return item;
  }
  const redo = button("redo-ink", "tools.redo", "undo");
  redo.disabled = true;
  redo.onclick = () => pad.redo();
  clear.before(redo);
  const pen = button("pen", "tools.pen", "pen");
  const eraser = button("eraser", "tools.eraser", "eraser");
  const options = button("eraser-options", "tools.options", "chevron");
  const menu = document.createElement("div");
  menu.className = "eraser-choices";
  menu.id = "eraser-choices";
  menu.hidden = true;
  options.setAttribute("aria-controls", menu.id);
  options.setAttribute("aria-expanded", "false");
  const single = button("erase-once", "tools.once");
  const stay = button("erase-stay", "tools.stay");
  menu.append(single, stay);
  group.append(pen, eraser, options, menu);
  function toggle(open) {
    menu.hidden = !open;
    options.setAttribute("aria-expanded", String(open));
    single.setAttribute("aria-pressed", String(once));
    stay.setAttribute("aria-pressed", String(!once));
  }
  function select(erase) {
    if (pad.drawing) return;
    toggle(false);
    if (erase && pad.selection) pad.deselect();
    pad.canvas.classList.toggle("erasing", erase);
    pen.setAttribute("aria-pressed", String(!erase));
    eraser.setAttribute("aria-pressed", String(erase));
  }
  select(false);
  pen.onclick = () => select(false);
  options.onclick = () => toggle(menu.hidden);
  for (const choice of [single, stay]) choice.onclick = () => {
    once = choice === single;
    try { localStorage.setItem(key, String(once)); } catch { /* Keep it for this page. */ }
    select(true);
    eraser.focus({ preventScroll: true });
  };
  let timer, held = false;
  eraser.onpointerdown = event => {
    if (event.button !== 0 || pad.drawing) return;
    held = false;
    if (pad.selection) return;
    timer = setTimeout(() => { held = true; toggle(true); }, 550);
  };
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
    eraser.addEventListener(type, () => clearTimeout(timer));
  }
  eraser.oncontextmenu = event => event.preventDefault();
  eraser.onclick = event => {
    if (pad.selection) {
      toggle(false);
      pad.deleteSelection();
    } else if (!held || !event.detail) select(true);
    held = false;
  };
  document.addEventListener("pointerdown", event => {
    if (!menu.hidden && !group.contains(event.target)) toggle(false);
  });
  group.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      event.stopPropagation();
      toggle(false);
      options.focus();
    }
  });
  pad.canvas.addEventListener("ink-erased", () => { if (once) select(false); });
}
