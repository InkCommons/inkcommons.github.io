// Seyès paper (French school ruling) behind a free-writing pad, drawn by the
// InkCommons core paper renderer (vendor/inkcommons-core-paper.js), not
// redrawn here: a main square crossed by three thin lines a quarter apart
// (8 mm and 2 mm on paper), vertical lines every square and the red margin
// line. On the pad, one main interline (8 mm) is the pad's current size
// setting, the lowercase height of the guide-size control, so the ruling
// grows and shrinks with it. A main line runs along the pad's baseline.
//
// The paper is presentation only, like the other guides: it is never sent
// to the recogniser nor saved with the ink. The capture series keep their
// fixed guides and never show it.
import { paperSvg, PAPER_MARGIN_STEPS } from "./vendor/inkcommons-core-paper.js";
import { chosen, xHeightOf } from "./guides.js";

const SVG = "http://www.w3.org/2000/svg";
const views = new WeakMap();
let serial = 0;

/**
 * The paper behind the pad in `sheet` (one per sheet). A text pad shows
 * `text` ("seyes" or "lines", from the guide control's Paper menu); a
 * formula pad (formula-pad.js, data-formula on the sheet) shows Seyès when
 * its guide is "seyes". One main interline is the lowercase height: the
 * chosen one, or the pad's own (a formula pad is 1.5 times taller). A main
 * line runs along the baseline: 70 % of a text pad, 62 % of a formula pad.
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
  let text = "lines";

  function draw() {
    const formula = "formula" in sheet.dataset;
    const kind = formula ? (sheet.dataset.formula === "seyes" ? "seyes" : null) : (text === "seyes" ? "seyes" : null);
    if (kind) sheet.dataset.paper = kind;
    else delete sheet.dataset.paper;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const spacing = Math.max(8, chosen() ?? xHeightOf(canvas) / (formula ? 1.5 : 1));
    if (!kind || !width || !height || !Number.isFinite(spacing)) {
      svg.replaceChildren();
      return;
    }
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    // The core anchors the ruling at its origin: shift it so a main line
    // lies on the baseline. The margin keeps 3/4 of a narrow pad to write.
    const shift = (height * (formula ? 0.62 : 0.7)) % spacing;
    const steps = Math.max(1, Math.min(PAPER_MARGIN_STEPS, Math.floor(width / spacing / 4)));
    const box = { x: 0, y: -spacing, width, height: height + 2 * spacing };
    const markup = paperSvg({ kind: "seyes", spacing, margin: steps * spacing }, box, { id });
    svg.innerHTML = `<g transform="translate(0 ${shift.toFixed(3)})">${markup}</g>`;
  }

  new ResizeObserver(draw).observe(canvas);
  new MutationObserver(draw).observe(sheet, { attributes: true, attributeFilter: ["data-formula"] });
  view = {
    /** The text pad's paper: "seyes" or "lines". */
    get text() { return text; },
    set text(kind) {
      text = kind;
      draw();
    },
    redraw: draw,
  };
  views.set(sheet, view);
  return view;
}
