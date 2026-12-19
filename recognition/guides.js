// Size of the pad's writing guides, shared by every pad page (Demo, Capture
// words and maths, Evaluate, Adapt). The pad has one line: the dashed
// midline sits at 44 % of its height and the baseline at 70 % (pad.css), so
// the x-height (baseline to midline) is 26 % of the pad's height, with room
// above for ascenders (1.69 × x-height) and below for descenders
// (1.15 × x-height). The writer chooses the x-height; the pad's height
// follows with these fixed ratios. Without a choice ("Default") the pad keeps
// its responsive height, clamp(190px, 23vw, 350px).
//
// The ink is never rescaled: it is the writer's ink, kept as written. When
// the size changes with ink on the pad, only the guides move (pad.js keeps
// the baseline under the ink).
//
// The choice is kept in localStorage for every pad page. Demo, Capture and
// Evaluate also read ?xheight=16…96 (CSS px) for one visit, without changing
// the stored choice; a change on the page keeps the address current.
export const X_HEIGHT = { min: 16, max: 96, step: 2 };
export const RATIO = { midline: 0.44, baseline: 0.7 };
export const LINE_PER_X = 1 / (RATIO.baseline - RATIO.midline);
export const presets = { small: 32, medium: 56, large: 80 };
const KEY = "inkcommons-pad-x-height";
const PARAM = "xheight";

const { t, set } = window.InkCommonsI18n;
window.InkCommonsI18n.add({
  en: {
    "guides.label": "Lowercase height",
    "guides.smaller": "Smaller guides",
    "guides.larger": "Larger guides",
    "guides.value": "{px} px",
    "guides.preset": "Guide size",
    "guides.default": "Default",
    "guides.small": "Small",
    "guides.medium": "Medium",
    "guides.large": "Large",
    "guides.custom": "Custom",
    "guides.title": "Height of a lowercase x, between the baseline and the dashed line. The pad's height follows.",
    "guides.note": "Your ink stays as written: only the guides moved.",
    "guides.paper": "Paper",
    "guides.paper.lines": "Writing lines",
    "guides.paper.seyes": "Seyès ruling",
  },
  fr: {
    "guides.label": "Hauteur des minuscules",
    "guides.smaller": "Guides plus petits",
    "guides.larger": "Guides plus grands",
    "guides.value": "{px} px",
    "guides.preset": "Taille des guides",
    "guides.default": "Par défaut",
    "guides.small": "Petite",
    "guides.medium": "Moyenne",
    "guides.large": "Grande",
    "guides.custom": "Personnalisée",
    "guides.title": "Hauteur d’un x minuscule, entre la ligne de base et la ligne pointillée. La hauteur de la zone d’écriture suit.",
    "guides.note": "Votre encre reste telle que vous l’avez écrite : seuls les guides ont bougé.",
    "guides.paper": "Papier",
    "guides.paper.lines": "Lignes d’écriture",
    "guides.paper.seyes": "Seyès (grands carreaux)",
  },
});

const valid = value => Number.isFinite(value) && value >= X_HEIGHT.min && value <= X_HEIGHT.max;
const snap = value => Math.min(X_HEIGHT.max, Math.max(X_HEIGHT.min,
  Math.round(value / X_HEIGHT.step) * X_HEIGHT.step));

function parse(text) {
  if (text === null || !/^\d{1,3}$/.test(text)) return null;
  const value = Number(text);
  return valid(value) ? value : null;
}

function stored() {
  try { return parse(localStorage.getItem(KEY)); } catch { return null; }
}

const pads = new Set();
const controls = new Set();
let linked = false;
let current = stored();

/** The chosen x-height in CSS px, or null for the default responsive pad. */
export function chosen() { return current; }

/** The x-height of a pad as drawn now, in CSS px. */
export function xHeightOf(canvas) {
  return canvas.getBoundingClientRect().height * (RATIO.baseline - RATIO.midline);
}

// Resize every pad and tell each one its old height, so its ink stays put.
function apply(value) {
  current = value;
  const before = [...pads].map(pad => [pad, pad.canvas.getBoundingClientRect().height]);
  const root = document.documentElement.style;
  if (value === null) root.removeProperty("--pad-height");
  else root.setProperty("--pad-height", `${+(value * LINE_PER_X).toFixed(3)}px`);
  for (const [pad, height] of before) pad.regauge(height);
  for (const control of controls) control.render();
}

function remember(value) {
  try {
    if (value === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(value));
  } catch { /* private mode: the choice lasts for this page */ }
  if (!linked) return;
  const params = new URLSearchParams(location.search);
  if (value === null) params.delete(PARAM);
  else params.set(PARAM, String(value));
  const query = params.toString();
  history.replaceState(history.state, "", location.pathname + (query ? "?" + query : "") + location.hash);
}

/** Choose an x-height in CSS px (snapped to the range), or null for the default. */
export function choose(value) {
  const next = value === null ? null : snap(value);
  remember(next);
  if (next !== current) apply(next);
}

// Another tab changed the choice: follow it unless this visit came from a link.
window.addEventListener("storage", event => {
  if (event.key === KEY && !linked) apply(stored());
});

/** Register a pad (from createPad) so it keeps its ink in place on a change. */
export function track(pad) {
  pads.add(pad);
}

/** Read ?xheight= for this visit. Pages with deep links call it once. */
export function readLink() {
  const value = parse(new URLSearchParams(location.search).get(PARAM));
  linked = true;
  if (value !== null && value !== current) apply(value);
}

// Apply the stored choice before the first layout of any pad.
if (current !== null) apply(current);

/**
 * The guide-size control, placed in a pad toolbar right after its Clear
 * button: a preset menu, − and + buttons and a slider, with the value in px.
 * Free-writing pads pass `paper`, a storage key per pad type: a Paper menu
 * then offers the writing lines or Seyès ruling (paper.js), remembered under
 * that key, and calls `onPaper(kind)` on each change. The capture series
 * pass none: their guides stay fixed so that their writing stays comparable.
 */
export function createGuideControl(after, canvas, { paper, onPaper = () => {} } = {}) {
  const group = document.createElement("div");
  group.className = "guide-size";
  group.setAttribute("role", "group");
  const label = document.createElement("span");
  label.className = "guide-label";
  label.id = "guide-label";
  set(label, "guides.label");
  set(group, "guides.title", "title");
  group.setAttribute("aria-labelledby", label.id);

  const preset = document.createElement("select");
  preset.id = "guide-preset";
  set(preset, "guides.preset", "aria-label");
  for (const name of ["default", "small", "medium", "large", "custom"]) {
    const option = document.createElement("option");
    option.value = name;
    set(option, () => name in presets ? `${t("guides." + name)} (${presets[name]} px)` : t("guides." + name));
    if (name === "custom") option.hidden = option.disabled = true;
    preset.append(option);
  }

  const button = (id, text, key, delta) => {
    const element = document.createElement("button");
    element.type = "button";
    element.id = id;
    element.className = "guide-step";
    element.textContent = text;
    set(element, key, "aria-label");
    set(element, key, "title");
    element.addEventListener("click", () => {
      choose((current ?? Math.round(xHeightOf(canvas))) + delta);
      note();
    });
    return element;
  };
  const minus = button("guide-smaller", "−", "guides.smaller", -X_HEIGHT.step);
  const plus = button("guide-larger", "+", "guides.larger", X_HEIGHT.step);

  const slider = document.createElement("input");
  slider.type = "range";
  slider.id = "guide-size";
  slider.min = String(X_HEIGHT.min);
  slider.max = String(X_HEIGHT.max);
  slider.step = String(X_HEIGHT.step);
  slider.setAttribute("aria-labelledby", label.id);
  // Read through the slider's aria-valuetext: no second live value.
  const output = document.createElement("span");
  output.id = "guide-value";
  output.className = "guide-value";
  output.setAttribute("aria-hidden", "true");

  const message = document.createElement("p");
  message.className = "guide-note";
  message.id = "guide-note";
  message.setAttribute("aria-live", "polite");

  slider.addEventListener("input", () => {
    choose(Number(slider.value));
    note();
  });
  preset.addEventListener("change", () => {
    choose(preset.value === "default" ? null : presets[preset.value] ?? current);
    note();
  });

  // Only when there is ink to keep: a short note that it was not rescaled.
  function note() {
    const inked = [...pads].some(pad => pad.canvas === canvas && pad.strokes.length);
    set(message, inked ? "guides.note" : "");
  }

  const control = {
    render() {
      const shown = current ?? snap(xHeightOf(canvas));
      slider.value = String(shown);
      set(output, () => t("guides.value", { px: current ?? Math.round(xHeightOf(canvas)) }));
      slider.setAttribute("aria-valuetext", output.textContent);
      const name = current === null ? "default" :
        Object.keys(presets).find(key => presets[key] === current) ?? "custom";
      preset.value = name;
      minus.disabled = current !== null && current <= X_HEIGHT.min;
      plus.disabled = current !== null && current >= X_HEIGHT.max;
    },
    clearNote() { set(message, ""); },
  };
  controls.add(control);
  // The default follows the window: keep the shown value current.
  new ResizeObserver(() => { if (current === null) control.render(); }).observe(canvas);

  group.append(label, minus, slider, plus, output, preset);
  if (paper) group.append(paperMenu(paper, onPaper, control));
  after.after(group);
  after.closest(".controls")?.after(message);
  control.render();
  return control;
}

const PAPERS = ["lines", "seyes"];

// The Paper menu of a free-writing pad, remembered per pad type.
function paperMenu(key, onPaper, control) {
  const menu = document.createElement("select");
  menu.id = "guide-paper";
  menu.className = "guide-paper";
  set(menu, "guides.paper", "aria-label");
  set(menu, "guides.paper", "title");
  for (const name of PAPERS) {
    const option = document.createElement("option");
    option.value = name;
    set(option, "guides.paper." + name);
    menu.append(option);
  }
  const storageKey = "inkcommons-pad-paper-" + key;
  try {
    const saved = localStorage.getItem(storageKey);
    if (PAPERS.includes(saved)) menu.value = saved;
  } catch { /* Private mode: the default. */ }
  menu.addEventListener("change", () => {
    try { localStorage.setItem(storageKey, menu.value); } catch { /* Keep it for this page. */ }
    onPaper(menu.value);
  });
  control.paper = () => menu.value;
  queueMicrotask(() => onPaper(menu.value));
  return menu;
}
