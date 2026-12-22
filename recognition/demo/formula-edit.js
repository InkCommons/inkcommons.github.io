// The Formula demo's MathField round trip: a reading goes into a MathLive
// field, the writer edits it there, and "Rewrite in cursive" turns the
// edited LaTeX back into ink on the pad, with the InkCommons Cursive formula
// layout, in place of the ink or beside it. The rewritten ink is ordinary
// pad ink: recognition reads it again, and the panel says whether it reads
// back as the formula in the field. The field and the engine are the shared
// components of the Formulas page (cursive/formulas/).
import { HANDS, UNIT, loadFormulaEngine, writeFormula, placeInk, frameInk, xHeight } from "../../cursive/formulas/formula-ink.js";
import { paperOf, alignment, paperBaseline } from "../paper.js";
import { mathml } from "../math-display.mjs";
import { RATIO } from "../guides.js";
import { createMathField } from "../../cursive/formulas/mathfield.js";
import { unsupportedHtml } from "../../cursive/formulas/coverage.js?v=4";

window.InkCommonsI18n.add({
  en: {
    "demo.formula.rewrite": "Rewrite in cursive",
    "demo.formula.preferred": "Selected to match your edit. Scores show the original ranking.",
    "demo.formula.selection": "Edit selected formula",
    "demo.formula.replaceSelection": "Rewrite selection only",
    "demo.formula.stale": "Select the ink again before rewriting.",
    "demo.formula.root": "Square root", "demo.formula.fraction": "Fraction",
    "demo.formula.power": "Power", "demo.formula.index": "Subscript",
  },
  fr: {
    "demo.formula.preferred": "Lecture conforme à votre correction. Les scores indiquent le classement initial.",
    "demo.formula.selection": "Modifier la formule sélectionnée",
    "demo.formula.replaceSelection": "Réécrire uniquement la sélection",
    "demo.formula.stale": "Sélectionnez à nouveau les traits avant de les réécrire.",
    "demo.formula.root": "Racine carrée", "demo.formula.fraction": "Fraction",
    "demo.formula.power": "Puissance", "demo.formula.index": "Indice",
  },
});
const { t, set } = window.InkCommonsI18n;

/**
 * `pad` is the demo's pad. Elements: `panel` (hidden until a formula is
 * loaded), `box` for the field, `rewrite` (button), `modes` (radio inputs,
 * "replace" or "beside") and `status`. Options for the pen come from the
 * address: ?hand=&seed=&variants=1, as on the Formulas page.
 */
export function createFormulaEditor({ pad, panel, box, rewrite, modes, status }) {
  const params = new URLSearchParams(location.search);
  const pen = {
    hand: Math.max(0, HANDS.indexOf(params.get("hand"))),
    seed: /^\d{1,6}$/.test(params.get("seed") ?? "") ? Number(params.get("seed")) : 7,
    variants: params.get("variants") === "1",
  };
  // The status is text, except an unsupported command, whose message links
  // the symbol coverage: one slot at a time follows language changes.
  const say = (value, slot = "text") => {
    set(status, "", slot === "text" ? "html" : "text");
    set(status, value, slot);
  };
  let field = null, engine = null, expected = null, pending = null, ink = null;

  rewrite.removeAttribute("data-i18n");
  let target = null, version = 0;
  // A page is restored by identity on Undo/Redo. Never transfer an edit
  // preference to a different file, a changed stroke or a new selection.
  const corrections = new WeakMap();
  const controls = document.createElement("div");
  controls.className = "formula-wrap";
  for (const [name, wrap] of Object.entries({
    root: x => `\\sqrt{${x}}`, fraction: x => `\\frac{${x}}{1}`,
    power: x => `{${x}}^{2}`, index: x => `{${x}}_{1}`,
  })) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = "wrap-" + name;
    set(button, "demo.formula." + name);
    button.onclick = () => {
      if (!field?.value.trim()) return;
      field.value = wrap(field.value);
      field.focus();
    };
    controls.append(button);
  }
  box.after(controls);
  pad.canvas.addEventListener("ink-selection", () => {
    if (target !== pad.selection) {
      version++;
      panel.hidden = true;
      rewrite.disabled = true;
    }
  });

  async function ready() {
    pending ??= Promise.all([
      loadFormulaEngine(),
      createMathField(box, { label: t("demo.formula.field"), onInput: () => { rewrite.disabled = !field.value.trim(); } }),
    ]).then(([loadedEngine, loadedField]) => {
      engine = loadedEngine;
      field = loadedField;
      panel.dataset.ready = "true";
    });
    pending.catch(() => {
      pending = null;
      say("demo.formula.fieldUnavailable");
    });
    return pending;
  }

  // The canonical form of a LaTeX source, to compare a reading with the field.
  function canonical(latex) {
    const written = engine && latex ? writeFormula(engine, latex, pen) : null;
    return written && !written.error ? written.canonical : (latex ?? "").replace(/\s+/g, " ").trim();
  }

  /** Put `latex` (a reading) in the field, opening the panel. */
  async function load(latex) {
    target = pad.selection;
    const token = ++version;
    rewrite.disabled = true;
    panel.hidden = false;
    modes[0].closest("fieldset").hidden = !!target;
    set(rewrite, target ? "demo.formula.replaceSelection" : "demo.formula.rewrite");
    await ready();
    if (token !== version || target !== pad.selection || panel.hidden) return;
    field.value = latex;
    rewrite.disabled = !latex.trim();
    expected = null;
    say("");
    field.focus();
  }

  /** Write the field's formula on the pad, in place of the ink or beside it. */
  async function write(latex = field?.value) {
    const token = version;
    await ready();
    if (token !== version || target !== pad.selection || panel.hidden || pad.drawing) return false;
    const written = writeFormula(engine, latex, pen);
    if (written.error) {
      // A reading of earlier ink still on its way must not replace the error.
      expected = ink = null;
      if (written.error === "unsupported") say(() => unsupportedHtml(t, written.token), "html");
      else say(() => t(`demo.formula.rewrite.${written.error}`, { at: written.at + 1, token: written.token }));
      return false;
    }
    if (target) {
      expected = ink = null;
      const start = pad.strokes.findIndex(stroke => target.items.has(stroke));
      if (!pad.replaceSelection(target, written.strokes)) {
        say("demo.formula.stale");
        return false;
      }
      corrections.set(pad.strokes, {
        page: pad.strokes.slice(), start, count: written.strokes.length, latex: written.canonical,
      });
      panel.dataset.rewritten = written.canonical;
      delete panel.dataset.readBack;
      return true;
    }
    const mode = modes.find(input => input.checked)?.value ?? "replace";
    if (mode === "beside" && pad.strokes.length) {
      // Match the size of the writer's ink: its height against the formula's.
      const old = bounds(pad.strokes);
      const ink = bounds(written.strokes);
      const size = Math.min(3 * UNIT, Math.max(UNIT / 2, (old.y1 - old.y0) / Math.max(ink.y1 - ink.y0, 0.42)));
      const gap = 0.6 * size;
      const baseline = old.y1 - 0.25 * (old.y1 - old.y0);
      const added = written.strokes.map(({ symbol, points }) => ({
        symbol,
        points: points.map(p => ({ ...p, x: old.x1 + gap + (p.x - ink.x0) * size, y: baseline + p.y * size })),
      }));
      const kept = pad.strokes.map(stroke => ({ ...stroke, points: stroke.points.map(p => ({ ...p })) }));
      const { strokes, frame } = frameInk([...kept, ...added], baseline);
      if (!pad.rewrite(strokes, frame)) return false;
    } else {
      for (const key of ["inkBaseline", "inkXHeight", "paperXHeight", "paperHome", "paperPitch"]) delete panel.dataset[key];
      const { strokes, frame } = onPaper(written.strokes) ?? placeInk(written.strokes);
      if (!pad.rewrite(strokes, frame)) return false;
    }
    expected = written.canonical;
    ink = { strokes: pad.strokes, count: pad.strokes.length };
    panel.dataset.rewritten = written.canonical;
    panel.dataset.strokes = String(pad.strokes.length);
    delete panel.dataset.readBack;
    say("demo.formula.rewrite.reading");
    return true;
  }

  // Prefer an existing reading only if its MathML subtree covers exactly
  // the rewritten ink. A matching prefix alone can include a neighbour
  // inside the radical. Repeated structures are deliberately ambiguous.
  function preferred(candidates) {
    const edit = corrections.get(pad.strokes);
    if (!edit || pad.selection || edit.page.length !== pad.strokes.length ||
        edit.page.some((stroke, i) => pad.strokes[i] !== stroke)) return;
    const tag = edit.latex.startsWith("\\sqrt ") ? "msqrt" : edit.latex.startsWith("\\frac ") ? "mfrac" :
      edit.latex.includes(" ^ ") ? "msup" : edit.latex.includes(" _ ") ? "msub" : null;
    if (!tag) return;
    return candidates.find(candidate => {
      if (!candidate.symbols || candidate.unassigned?.length ||
          !(" " + candidate.latex + " ").includes(" " + edit.latex + " ")) return false;
      const nodes = mathml(candidate.mathml)?.querySelectorAll(tag);
      if (nodes?.length !== 1) return false;
      const ids = new Set([nodes[0], ...nodes[0].querySelectorAll("[data-symbol]")]
        .filter(node => node.hasAttribute("data-symbol")).map(node => Number(node.getAttribute("data-symbol"))));
      const covered = new Set();
      for (const [id, symbol] of candidate.symbols.entries()) {
        for (const {stroke} of symbol.ink) {
          const inside = stroke >= edit.start && stroke < edit.start + edit.count;
          if (inside !== ids.has(id)) return false;
          if (inside) covered.add(stroke);
        }
      }
      return covered.size === edit.count;
    });
  }

  /** A new best reading of the pad: say whether it is the field's formula. */
  function reading(latex) {
    // Strokes written or undone since: this reading is no round trip.
    if (ink && (pad.strokes !== ink.strokes || pad.strokes.length !== ink.count)) expected = ink = null;
    if (expected === null) return;
    const read = canonical(latex);
    panel.dataset.readBack = read;
    if (read === expected) say("demo.formula.rewrite.same");
    else say(() => t("demo.formula.rewrite.different", { latex: read || "∅" }));
  }

  /**
   * Generated ink ruled to the pad's paper (paper.js, alignment()): the
   * paper's lowercase height, the main row's baseline on the line of the
   * paper nearest the pad's baseline that leaves room for scripts and
   * fraction parts above and limits below. In the pad's CSS px, with the
   * pad's own frame. A formula too wide or too tall for the pad at that
   * height is written smaller, still on a line. Null without paper: then it
   * is fitted to the pad as before.
   */
  function onPaper(engineStrokes) {
    const canvas = pad.canvas, sheet = canvas.closest(".sheet");
    const paper = paperOf(sheet);
    const { width, height } = canvas.getBoundingClientRect();
    const rule = paper && height ? alignment(paper.kind, paper.spacing) : null;
    if (!rule) return null;
    const ink = bounds(engineStrokes);
    const room = 0.25 * rule.xHeight;
    const round = value => Math.round(value * 100) / 100;
    const home = paperBaseline(sheet, height);
    const start = (paper.start ?? 0) + 2 * rule.xHeight;
    const size = Math.min(rule.xHeight / xHeight(1),
      (width - start - room) / Math.max(ink.x1 - ink.x0, 1e-6), (height - 2 * room) / Math.max(ink.y1 - ink.y0, 1e-6));
    let baseline = null;
    for (let step = 0; step * rule.pitch <= height && baseline === null; step++) {
      for (const k of step ? [-step, step] : [0]) {
        const y = home + k * rule.pitch;
        if (y + ink.y0 * size >= room && y + ink.y1 * size <= height - room) { baseline = y; break; }
      }
    }
    if (baseline === null || !(size > 0)) return null;
    // Where the ink went, for the checks: its baseline and lowercase height, the paper's lines.
    Object.assign(panel.dataset, { inkBaseline: round(baseline), inkXHeight: round(xHeight(size)), paperXHeight: round(rule.xHeight), paperHome: round(home), paperPitch: round(rule.pitch) });
    const left = start - ink.x0 * size;
    const strokes = engineStrokes.map(({ symbol, points }) => ({
      symbol,
      points: points.map(({ x, y, t, pressure }) => ({
        x: round(left + x * size), y: round(baseline + y * size), t: Math.round(t), pressure: round(pressure ?? 0.5),
      })),
    }));
    // The pad's own frame (pad.js): its ink coordinates are its CSS px.
    const lines = Math.max(1, Number(sheet.dataset.lines) || 1);
    return { strokes, frame: { width: round(width), height: round(height), baseline: round(height * RATIO.baseline / lines) } };
  }

  rewrite.addEventListener("click", () => { write(); });
  return {
    load, write, reading, preferred,
    get field() { return field; },
    get pen() { return pen; },
  };
}

function bounds(strokes) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { points } of strokes) {
    for (const { x, y } of points) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  return { x0, x1, y0, y1 };
}
