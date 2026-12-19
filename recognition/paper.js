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
//
// Beyond the five papers, "More rulings…" offers every notebook ruling of
// the core catalogue (vendor/inkcommons-core-rulings.js, the notebook atlas
// at /papers/), drawn at the same spacing: the size setting becomes the
// ruling's lowercase height (a character grid's cell height), and the
// ruling's baseline lies on the pad's. A page address may preset it with
// ?paper=<value>. Manifests record the closest of the five papers in
// `paper` and the catalogue id in `ruling`. The capture pages keep the five
// papers only, so their series stay comparable.
//
// How ink lines up with a paper is a property of the paper, as data
// (ALIGNMENT below, `alignment()`): the lowercase height it rules, and the
// lines a baseline may sit on. A catalogue ruling carries it in its own
// data, so a ruling of another culture brings its own convention: its zones
// (baseline and lowercase height, in mm, repeating every `period`), else its
// cells or its period. Generated ink (cursive/formulas/, the formula handed
// over to the demo) is drawn to it; the writer's own ink is never rescaled.
import { paperSvg, PAPER_COLOURS, PAPER_COLOURS_DARK } from "./vendor/inkcommons-core-paper.js";
import * as R from "./vendor/inkcommons-core-rulings.js";
import { chosen, xHeightOf } from "./guides.js";
import { rulingPicker } from "./ruling-picker.js";

export const PAPERS = ["none", "baseline", "lines", "grid", "seyes"];
/** The Seyès margin, in main squares from the left edge. */
export const MARGINS = [0, 1, 2, 3];
export const DEFAULT_MARGIN = 1;
/** The default paper of a Read-as mode. */
export const defaultPaper = mode => mode === "formula" ? "baseline" : "lines";

/**
 * How ink lines up with each of the five papers. `xHeight`: the lowercase
 * height in paper spacings. `lines`: the lines a baseline sits on, as a
 * step in spacings from the paper's baseline (null: wherever the pad puts
 * it, no snapping). The French Seyès convention: the baseline on a main
 * (thick) line, every main square, and lowercase letters one interline
 * high, a quarter of the square. Writing lines and the baseline paper: on
 * the line. Grid: on a grid line, lowercase one square high.
 */
export const ALIGNMENT = {
  none: null,
  baseline: { xHeight: 1, lines: 1 },
  lines: { xHeight: 1, lines: 1 },
  grid: { xHeight: 1, lines: 1 },
  seyes: { xHeight: 1 / 4, lines: 1 },
};

/** The core catalogue ruling of a paper value, or undefined for the five papers. */
export const rulingOf = kind => PAPERS.includes(kind) ? undefined : R.getRuling(kind);
/**
 * The alignment of a paper drawn at `spacing` (CSS px, as sheetPaper draws
 * it): `xHeight`, the lowercase height it rules, and `pitch`, the distance
 * between the lines a baseline may sit on (one of them is the paper's
 * baseline), both in CSS px. Null for no paper. A catalogue ruling's comes
 * from its data: its zones' lowercase height and period (Seyès: main lines
 * every period, lowercase one interline), else its cell or period.
 */
export function alignment(kind, spacing) {
  const ruling = rulingOf(kind);
  if (ruling) {
    const k = R.pxPerMmForXHeight(ruling, spacing);
    const xHeight = ruling.zones ? ruling.zones.xHeight : ruling.cells ? ruling.cells.height : ruling.period;
    return { xHeight: xHeight * k, pitch: ruling.period * k };
  }
  const rule = ALIGNMENT[kind];
  return rule ? { xHeight: rule.xHeight * spacing, pitch: rule.lines * spacing } : null;
}
/** The spacing to draw a paper at so that it rules a lowercase height of `xHeight` px. */
export function spacingFor(kind, xHeight) {
  if (rulingOf(kind)) return xHeight;
  const rule = ALIGNMENT[kind];
  return rule ? xHeight / rule.xHeight : xHeight;
}

/**
 * The first baseline of the paper on a pad `height` px high in `sheet`: 70 %
 * of a writing line, 62 % on the formula pad (data-formula).
 */
export function paperBaseline(sheet, height) {
  const count = Math.max(1, Number(sheet?.dataset.lines) || 1);
  return height / count * (sheet && "formula" in sheet.dataset ? 0.62 : 0.7);
}

/** Whether a value names a paper: one of the five, or a catalogue ruling id. */
const known = kind => PAPERS.includes(kind) || !!rulingOf(kind);
/** The closest of the five papers to a catalogue ruling, for manifests. */
export function closestPaper(kind) {
  const r = rulingOf(kind);
  if (!r) return kind;
  if (r.family === "fr-seyes") return "seyes";
  if (r.cells || !r.zones) return "grid";
  return r.lines.filter(l => l.role !== "minor").length > 1 ? "lines" : "baseline";
}
/** The margin unit of a catalogue ruling in mm (its squares), or 0 when it has none to move. */
const marginUnit = r => r?.margin && r.verticals?.length ? r.verticals[0].spacing : 0;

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
  if (PAPERS.includes(saved) || (mode !== "capture" && rulingOf(saved))) return saved;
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
  // A page that draws generated ink (cursive/formulas/) places the paper
  // under it: the ink's baseline and lowercase height, in CSS px.
  let placed = null, writingStart = 0;

  const spacing = () => placed ? Math.max(2, spacingFor(kind, placed.xHeight))
    : Math.max(8, chosen() ?? xHeightOf(canvas));

  // Where writing starts, after the margin (Seyès or a catalogue ruling's):
  // the prompt above the pad lines up with it (--writing-start on the pad's
  // section), and a faint marker on the first writing line shows it.
  function draw() {
    const ruled = rule();
    writingStart = ruled?.start ?? 0;
    (sheet.closest("section") ?? sheet.parentElement)?.style.setProperty("--writing-start", `${round(ruled?.start ?? 0)}px`);
    if (!ruled) return;
    const { start, baseline, s, theme } = ruled;
    const size = Math.min(12, Math.max(5, s * 0.35));
    const x = start + 4, y = baseline - Math.min(s, 3 * size) / 2;
    const colour = (theme === "dark" ? PAPER_COLOURS_DARK : PAPER_COLOURS).ruled;
    svg.insertAdjacentHTML("beforeend", `<path class="ic-start-hint" d="M${round(x)} ${round(y - size / 2)}l${round(size * 0.8)} ${round(size / 2)}l${round(-size * 0.8)} ${round(size / 2)}z" fill="${colour}" opacity="0.9"/>`);
  }
  // Draw the paper; return where writing starts and the first baseline, or
  // null without paper.
  function rule() {
    sheet.dataset.paper = kind;
    const formula = "formula" in sheet.dataset;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const s = spacing();
    const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    svg.dataset.theme = theme;
    if (kind === "none" || !width || !height || !Number.isFinite(s)) {
      svg.replaceChildren();
      return null;
    }
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    // A multi-line pad stacks `data-lines` writing lines; `baseline` is the first.
    const count = Math.max(1, Number(sheet.dataset.lines) || 1);
    const pitch = height / count;
    const baseline = placed ? placed.baseline : paperBaseline(sheet, height);
    const ruling = rulingOf(kind);
    if (ruling) {
      // A catalogue ruling: its lowercase height (or cell) at the spacing,
      // its baseline (or the foot of its cells) on the pad's baseline.
      const k = R.pxPerMmForXHeight(ruling, s);
      const anchor = ruling.zones ? ruling.zones.baseline : ruling.cells ? (ruling.cells.y ?? 0) + ruling.cells.height : 0;
      const unit = marginUnit(ruling);
      const side = unit && margin ? { distance: margin * unit } : false;
      svg.innerHTML = R.rulingSvg(ruling, { x: 0, y: 0, width, height },
        { pxPerMm: k, theme, origin: { y: baseline - anchor * k }, margin: side });
      return { start: side ? margin * unit * k : 0, baseline, s, theme };
    }
    const colours = theme === "dark" ? PAPER_COLOURS_DARK : PAPER_COLOURS;
    if (kind === "baseline" || kind === "lines") {
      // One writing line, in the core's ruled colour: the baseline, and for
      // writing lines the x-height line one lowercase height above, dashed.
      const line = (y, cls, dash = "") =>
        `<path class="${cls}" d="M0 ${round(y)}H${round(width)}" fill="none" stroke="${colours.ruled}" stroke-width="1"${dash}/>`;
      let rules = "";
      for (let i = 0; i < count; i++) {
        const y = baseline + i * pitch;
        rules += (kind === "lines" ? line(y - s, "ic-paper-midline", ' stroke-dasharray="4 4"') : "") + line(y, "ic-paper-baseline");
      }
      svg.innerHTML = `<g class="ic-paper" data-paper="${kind}">` + rules + "</g>";
      return { start: 0, baseline, s, theme };
    }
    // The core anchors the ruling at its origin: shift it so a line lies on
    // the baseline. The Seyès margin is on a vertical line.
    const shift = baseline % s;
    const box = { x: 0, y: -s, width, height: height + 2 * s };
    const paper = kind === "grid" ? { kind: "squares", spacing: s } :
      { kind: "seyes", spacing: s, ...(margin ? { margin: margin * s } : {}) };
    const markup = paperSvg(paper, box, { id, theme }).replace('data-paper="squares"', 'data-paper="grid"');
    svg.innerHTML = `<g transform="translate(0 ${shift.toFixed(3)})">${markup}</g>`;
    return { start: kind === "seyes" && margin ? margin * s : 0, baseline, s, theme };
  }

  new ResizeObserver(draw).observe(canvas);
  window.addEventListener("inkcommons-theme", draw);
  new MutationObserver(draw).observe(sheet, { attributes: true, attributeFilter: ["data-formula", "data-lines"] });
  view = {
    get kind() { return kind; },
    get margin() { return margin; },
    /** The spacing of the ruling, in CSS px on screen. */
    get spacing() { return spacing(); },
    /** The closest of the five papers, and the catalogue ruling id if any: for manifests. */
    get paper() { return closestPaper(kind); },
    get ruling() { return rulingOf(kind)?.id ?? null; },
    /** Where writing starts after the margin, in CSS px, as last drawn. */
    get start() { return writingStart; },
    /**
     * Rule the paper under generated ink: `baseline` (px from the top) on a
     * line of the paper (alignment()), lowercase `xHeight` px high. Null
     * returns to the pad's own geometry.
     */
    place(geometry) {
      placed = geometry && Number.isFinite(geometry.baseline) && geometry.xHeight > 0 ? { ...geometry } : null;
      draw();
    },
    /** The start after the margin for the current paper, without drawing. */
    startFor() {
      const ruling = rulingOf(kind), s = spacing();
      if (ruling) {
        const unit = marginUnit(ruling);
        return unit && margin ? margin * unit * R.pxPerMmForXHeight(ruling, s) : 0;
      }
      return kind === "seyes" && margin ? margin * s : 0;
    },
    show(next, nextMargin = margin) {
      kind = known(next) ? next : kind;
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

  // The five papers, then the core catalogue behind "More rulings…"
  // (ruling-picker.js); the capture pages keep the five.
  const menu = rulingPicker({
    value: storedPaper(mode), common: PAPERS, catalogue: mode !== "capture",
    label: key => "paper." + key,
    onChange: value => {
      write("inkcommons-paper-" + current, value);
      render();
    },
  });
  menu.id = "guide-paper";
  menu.autocomplete = "off";
  set(menu, "paper.label", "aria-label");
  set(menu, "paper.label", "title");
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
  // A page address may preset the paper once: ?paper=seyes, ?paper=de-lineatur-1.
  let preset = new URLSearchParams(location.search).get("paper");
  if (!known(preset) || (mode === "capture" && !PAPERS.includes(preset))) preset = null;
  function render() {
    const kind = menu.paper;
    margins.hidden = !(kind === "seyes" || marginUnit(rulingOf(kind)));
    if (size) size.hidden = kind === "none";
    view.show(kind, Number(margins.value));
  }
  function load() {
    menu.paper = preset ?? storedPaper(current);
    preset = null;
    margins.value = String(storedMargin(current));
    render();
  }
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
    get kind() { return menu.paper; },
  };
}
