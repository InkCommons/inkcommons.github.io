// The formula pad, shared by the demo's Formula type and the Math formulas
// set of Evaluate recognition. The maths recogniser reads the strokes alone,
// scaled by their median stroke size: guides are never sent to it, so they
// only shape the writing. The text pad's midline pushes fractions and
// exponents into one lowercase band, so the formula pad is 1.5 times taller,
// with its baseline at 62 %. Its paper comes from the shared Paper control
// (paper.js), a baseline by default; the size setting sets its height, times
// 1.5.
//
// The maths capture page keeps the text pad, so the dev and test sets keep
// their conditions.

const { set } = window.InkCommonsI18n;
window.InkCommonsI18n.add({
  en: {
    "formulaPad.guides.note": "The pad is taller for fractions. Guides only help you write: the recogniser reads your strokes alone, at their own size.",
  },
  fr: {
    "formulaPad.guides.note": "La zone est plus haute pour les fractions. Les guides servent seulement à écrire : le module lit vos traits seuls, à leur propre taille.",
  },
});

/**
 * Make `sheet` (the `.sheet` around a pad canvas) a formula pad on demand.
 * Its note (`#formula-guides-note`) is placed right after `after`.
 * `show(true)` turns the formula pad on, `show(false)` restores the text pad.
 */
export function createFormulaPad(sheet, { after }) {
  const note = document.createElement("p");
  note.id = "formula-guides-note";
  note.className = "formula-guides-note";
  note.hidden = true;
  set(note, "formulaPad.guides.note");
  after.after(note);

  let on = false;
  return {
    get on() { return on; },
    show(next) {
      on = Boolean(next);
      note.hidden = !on;
      if (on) sheet.dataset.formula = "";
      else delete sheet.dataset.formula;
    },
  };
}
