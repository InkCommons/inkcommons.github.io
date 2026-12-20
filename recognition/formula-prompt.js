// The formula to copy, never a recognition result. Both views use the
// same localised expression and reset when the writer changes prompts.
import { compactLatex, displayLatex } from "./math-display.mjs";

export function createFormulaPrompt(container) {
  const code = container.querySelector("#formula-code");
  const source = container.querySelector("#formula-latex");
  const model = container.querySelector("#formula-model");
  const ink = container.querySelector("#formula-model-ink");
  let generation = 0, shown = false;
  model.addEventListener("toggle", () => {
    if (model.open && !model.hidden) shown = true;
  });

  async function show(latex, lang) {
    const turn = ++generation;
    shown = false;
    code.open = model.open = false;
    model.hidden = true;
    ink.replaceChildren();
    container.hidden = !latex;
    const displayed = latex ? displayLatex(latex, lang) : "";
    source.textContent = compactLatex(displayed);
    if (!displayed) return;
    // Keep source and MathML available even when handwriting is unsupported.
    const svg = await handwritten(displayed).catch(() => null);
    if (turn !== generation || !svg) return;
    ink.innerHTML = svg;
    model.hidden = false;
  }

  return { show, get shown() { return shown || (model.open && !model.hidden); } };
}

let cursive = null;
async function handwritten(latex) {
  // The page allows no fetch: the engine comes as a module (no network).
  cursive ??= import("../cursive/formulas/formula-ink.js").then(async ink => ({ ink, engine: await ink.loadFormulaEngine({ module: true }) }));
  const { ink, engine } = await cursive;
  const written = ink.writeFormula(engine, latex, { seed: 7, hand: ink.HANDS.indexOf("ecole") });
  if (written.error) return null;
  // placeInk reserves extra space to align the writing pad's baseline.
  // This read-only preview needs just the bounds of the strokes.
  const margin = 8;
  const placed = ink.placeInk(written.strokes, { size: 56, margin });
  let bottom = 0;
  for (const stroke of placed.strokes) {
    for (const p of stroke.points) bottom = Math.max(bottom, p.y);
  }
  placed.frame.height = Math.ceil(bottom + margin);
  return ink.formulaSvg(placed, { colour: "currentColor", width: 2.5 });
}
