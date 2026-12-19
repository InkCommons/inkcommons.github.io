// The paper behind a pad, and the one Paper control that picks it on every
// pad page: the demo's Read-as types (normal and full screen), every Evaluate
// set, maths included, and the capture pages (words and maths). The papers
// are:
//
// - none: a blank pad;
// - baseline: one line where the letters sit;
// - lines: writing lines, the baseline and the x-height line (dashed);
// - grid: squares of one lowercase height;
// - seyes: French school ruling, a main square of one lowercase height (8 mm
//   on paper) crossed by three thin lines a quarter apart, vertical lines
//   every square and a red margin line 0 to 3 squares from the left edge.
//
// Everything is drawn by the InkCommons core paper renderer
// (vendor/inkcommons-core-paper.js) or with its palette, in the site's light
// or dark theme, so the ink stays the most contrasted element. One spacing
// scales every paper: the size setting of the guide control (guides.js), the
// lowercase height, or the pad's own when there is none. A line of the
// ruling runs along the pad's baseline: 70 % of a text pad, 62 % of the
// taller formula pad (formula-pad.js, data-formula on the sheet).
//
// The choice and the Seyès margin are remembered per Read-as mode, and for
// the capture pages ("capture"). The defaults are writing lines for the text
// types and the capture pages (the same midline at 44 % and baseline at 70 %
// as the fixed guides of the earlier capture series) and a baseline for
// formulas. The paper is presentation only: it is never sent to the
// recogniser. Export manifests record it per sample with the guides (pad.js).
import { paperSvg, PAPER_COLOURS, PAPER_COLOURS_DARK } from "./vendor/inkcommons-core-paper.js";
import { chosen, xHeightOf } from "./guides.js";

export const PAPERS = ["none", "baseline", "lines", "grid", "seyes"];
/** The Seyès margin, in main squares from the left edge. */
export const MARGINS = [0, 1, 2, 3];
export const DEFAULT_MARGIN = 1;
/** The default paper of a Read-as mode. */
export const defaultPaper = mode => mode === "formula" ? "baseline" : "lines";

const { t, set } = window.InkCommonsI18n;
window.InkCommonsI18n.add({
  en: {
    "paper.label": "Paper",
    "paper.none": "None",
    "paper.baseline": "Baseline",
    "paper.lines": "Writing lines",
    "paper.grid": "Grid",
    "paper.seyes": "Seyès",
    "paper.margin": "Margin",
    "paper.margin.0": "No margin",
    "paper.margin.1": "1 square",
    "paper.margin.n": "{n} squares",
  },
  fr: {
    "paper.label": "Papier",
    "paper.none": "Aucun",
    "paper.baseline": "Ligne de base",
    "paper.lines": "Lignes d’écriture",
    "paper.grid": "Quadrillage",
    "paper.seyes": "Seyès",
    "paper.margin": "Marge",
    "paper.margin.0": "Sans marge",
    "paper.margin.1": "1 carreau",
    "paper.margin.n": "{n} carreaux",
  },
});

const SVG = "http://www.w3.org/2000/svg";
const views = new WeakMap();
let serial = 0;
const round = value => Math.round(value * 1000) / 1000;

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, String(value)); } catch { /* Private mode: kept for this page. */ }
}

// The stored paper of a mode. Before one Paper control, the text pads kept
// "lines" or "seyes" per page and the formula pad its own guide: read those
// once so a returning writer keeps their paper.
function storedPaper(mode) {
  const saved = read("inkcommons-paper-" + mode);
  if (PAPERS.includes(saved)) return saved;
  if (mode === "capture") return defaultPaper(mode);
  const earlier = mode === "formula" ? read("inkcommons-formula-guides") : read("inkcommons-pad-paper-demo");
  return PAPERS.includes(earlier) ? earlier : defaultPaper(mode);
}
function storedMargin(mode) {
  const saved = Number(read("inkcommons-paper-margin-" + mode) ?? NaN);
  return MARGINS.includes(saved) ? saved : DEFAULT_MARGIN;
}

/**
 * The paper behind the pad in `sheet` (one per sheet): `kind` (PAPERS),
 * `margin` (Seyès squares) and the spacing it is drawn at, in CSS px.
 */
export function sheetPaper(sheet, canvas = sheet.querySelector("canvas")) {
  let view = views.get(sheet);
  if (view) return view;
  const id = `pad-paper-${++serial}`;
  const svg = document.createElementNS(SVG, "svg");
  svg.classList.add("pad-paper");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  sheet.prepend(svg);
  let kind = "lines", margin = DEFAULT_MARGIN;

  const spacing = () => Math.max(8, chosen() ?? xHeightOf(canvas));

  function draw() {
    sheet.dataset.paper = kind;
    const formula = "formula" in sheet.dataset;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const s = spacing();
    const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    svg.dataset.theme = theme;
    if (kind === "none" || !width || !height || !Number.isFinite(s)) {
      svg.replaceChildren();
      return;
    }
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const baseline = height * (formula ? 0.62 : 0.7);
    const colours = theme === "dark" ? PAPER_COLOURS_DARK : PAPER_COLOURS;
    if (kind === "baseline" || kind === "lines") {
      // One writing line, in the core's ruled colour: the baseline, and for
      // writing lines the x-height line one lowercase height above, dashed.
      const line = (y, cls, dash = "") =>
        `<path class="${cls}" d="M0 ${round(y)}H${round(width)}" fill="none" stroke="${colours.ruled}" stroke-width="1"${dash}/>`;
      svg.innerHTML = `<g class="ic-paper" data-paper="${kind}">` +
        (kind === "lines" ? line(baseline - s, "ic-paper-midline", ' stroke-dasharray="4 4"') : "") +
        line(baseline, "ic-paper-baseline") + "</g>";
      return;
    }
    // The core anchors the ruling at its origin: shift it so a line lies on
    // the baseline. The Seyès margin is on a vertical line.
    const shift = baseline % s;
    const box = { x: 0, y: -s, width, height: height + 2 * s };
    const paper = kind === "grid" ? { kind: "squares", spacing: s } :
      { kind: "seyes", spacing: s, ...(margin ? { margin: margin * s } : {}) };
    const markup = paperSvg(paper, box, { id, theme }).replace('data-paper="squares"', 'data-paper="grid"');
    svg.innerHTML = `<g transform="translate(0 ${shift.toFixed(3)})">${markup}</g>`;
  }

  new ResizeObserver(draw).observe(canvas);
  window.addEventListener("inkcommons-theme", draw);
  new MutationObserver(draw).observe(sheet, { attributes: true, attributeFilter: ["data-formula"] });
  view = {
    get kind() { return kind; },
    get margin() { return margin; },
    /** The spacing of the ruling, in CSS px on screen. */
    get spacing() { return spacing(); },
    show(next, nextMargin = margin) {
      kind = PAPERS.includes(next) ? next : kind;
      margin = MARGINS.includes(nextMargin) ? nextMargin : margin;
      draw();
    },
    redraw: draw,
  };
  views.set(sheet, view);
  return view;
}

/** The paper of the pad in `sheet`, if it has a Paper control. */
export const paperOf = sheet => views.get(sheet) ?? null;

/**
 * The Paper control of a free-writing pad, placed right after `after` (its
 * Clear button), before the size setting `size` (guides.js), which hides
 * with no paper. `mode` is the current Read-as mode; set `control.mode` when
 * it changes to show that mode's remembered paper.
 */
export function createPaperControl(after, sheet, canvas, { mode, size }) {
  const view = sheetPaper(sheet, canvas);
  const group = document.createElement("div");
  group.className = "paper-control";
  group.setAttribute("role", "group");

  const menu = document.createElement("select");
  menu.id = "guide-paper";
  menu.autocomplete = "off";
  set(menu, "paper.label", "aria-label");
  set(menu, "paper.label", "title");
  for (const name of PAPERS) {
    const option = document.createElement("option");
    option.value = name;
    set(option, "paper." + name);
    menu.append(option);
  }
  const label = document.createElement("label");
  label.className = "paper-label";
  label.htmlFor = menu.id;
  set(label, "paper.label");

  const margins = document.createElement("select");
  margins.id = "guide-margin";
  margins.autocomplete = "off";
  set(margins, "paper.margin", "aria-label");
  set(margins, "paper.margin", "title");
  for (const n of MARGINS) {
    const option = document.createElement("option");
    option.value = String(n);
    set(option, () => n < 2 ? t("paper.margin." + n) : t("paper.margin.n", { n }));
    margins.append(option);
  }

  group.append(label, menu, margins);
  after.after(group);

  let current = mode;
  function render() {
    margins.hidden = menu.value !== "seyes";
    if (size) size.hidden = menu.value === "none";
    view.show(menu.value, Number(margins.value));
  }
  function load() {
    menu.value = storedPaper(current);
    margins.value = String(storedMargin(current));
    render();
  }
  menu.addEventListener("change", () => {
    write("inkcommons-paper-" + current, menu.value);
    render();
  });
  margins.addEventListener("change", () => {
    write("inkcommons-paper-margin-" + current, margins.value);
    render();
  });
  window.addEventListener("storage", event => {
    if (event.key?.startsWith("inkcommons-paper-")) load();
  });
  load();
  return {
    get mode() { return current; },
    set mode(next) {
      if (next === current) return;
      current = next;
      load();
    },
    get kind() { return menu.value; },
  };
}
