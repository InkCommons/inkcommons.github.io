// The formula pad, shared by the demo's Formula type and the Math formulas
// set of Evaluate recognition. The maths recogniser reads the strokes alone,
// scaled by their median stroke size: guides are never sent to it, so they
// only shape the writing. The text pad's midline pushes fractions and
// exponents into one lowercase band, so the formula pad is 1.5 times taller,
// with a "Pad guides" choice: one faint baseline (default), a light grid,
// none or Seyès paper (paper.js). The choice is kept in localStorage for every formula pad. The
// lowercase-height control (guides.js) is hidden while the pad is a formula
// pad (pad.css); a chosen size still sets its height, times 1.5.
//
// The maths capture page keeps the text pad, so the dev and test sets keep
// their conditions.

import { sheetPaper } from "./paper.js";

const { set } = window.InkCommonsI18n;
window.InkCommonsI18n.add({
  en: {
    "formulaPad.guides": "Pad guides",
    "formulaPad.guides.baseline": "One faint baseline",
    "formulaPad.guides.grid": "Light grid",
    "formulaPad.guides.none": "No guides",
    "formulaPad.guides.seyes": "Seyès ruling",
    "formulaPad.guides.note": "The pad is taller for fractions. Guides only help you write: the recogniser reads your strokes alone, at their own size.",
  },
  fr: {
    "formulaPad.guides": "Guides de la zone d’écriture",
    "formulaPad.guides.baseline": "Une ligne de base discrète",
    "formulaPad.guides.grid": "Quadrillage léger",
    "formulaPad.guides.none": "Sans guides",
    "formulaPad.guides.seyes": "Seyès (grands carreaux)",
    "formulaPad.guides.note": "La zone est plus haute pour les fractions. Les guides servent seulement à écrire : le module lit vos traits seuls, à leur propre taille.",
  },
});

const KEY = "inkcommons-formula-guides";
export const STYLES = ["baseline", "grid", "none", "seyes"];

function stored() {
  try {
    const value = localStorage.getItem(KEY);
    return STYLES.includes(value) ? value : STYLES[0];
  } catch { return STYLES[0]; }
}

/**
 * Make `sheet` (the `.sheet` around a pad canvas) a formula pad on demand.
 * The guide choice (`#formula-guides` in `#formula-guides-field`) and its
 * note (`#formula-guides-note`) are placed right after `after`; `className`
 * adds the page's own classes to the field. `show(true)` turns the formula
 * pad on, `show(false)` restores the text pad and hides the choice.
 */
export function createFormulaPad(sheet, { after, className = "" }) {
  // Seyès paper follows data-formula="seyes" on the sheet.
  sheetPaper(sheet);
  const field = document.createElement("label");
  field.id = "formula-guides-field";
  field.className = `${className} formula-guides`.trim();
  field.hidden = true;
  const label = document.createElement("span");
  set(label, "formulaPad.guides");
  const select = document.createElement("select");
  select.id = "formula-guides";
  select.autocomplete = "off";
  select.setAttribute("aria-describedby", "formula-guides-note");
  for (const style of STYLES) {
    const option = document.createElement("option");
    option.value = style;
    set(option, `formulaPad.guides.${style}`);
    select.append(option);
  }
  select.value = stored();
  field.append(label, select);
  const note = document.createElement("p");
  note.id = "formula-guides-note";
  note.className = "formula-guides-note";
  note.hidden = true;
  set(note, "formulaPad.guides.note");
  after.after(field, note);

  let on = false;
  function render() {
    field.hidden = note.hidden = !on;
    if (on) sheet.dataset.formula = select.value;
    else delete sheet.dataset.formula;
  }
  select.addEventListener("change", () => {
    try { localStorage.setItem(KEY, select.value); } catch { /* Keep it for this page. */ }
    render();
  });
  return {
    /** The guide choice's label, for pages that move it (the demo's full screen). */
    field,
    get on() { return on; },
    get style() { return select.value; },
    show(next) {
      on = Boolean(next);
      render();
    },
  };
}
