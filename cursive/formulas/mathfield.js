// A MathLive formula field, shared by the Formulas page and the Formula
// demo. MathLive (MIT) is vendored at a pinned version with its checksums
// (vendor/mathlive/, vendor/build/mathlive.sh) and loaded on first use, from
// this site only: its fonts come from vendor/mathlive/fonts/, and its sounds
// and speech are off, so the field makes no request elsewhere.
const VENDOR = new URL("../../vendor/mathlive/", import.meta.url);
let loading = null;

function loadMathLive() {
  loading ??= import(new URL("mathlive.min.mjs", VENDOR).href).then(module => {
    const { MathfieldElement } = module;
    MathfieldElement.fontsDirectory = new URL("fonts/", VENDOR).href;
    MathfieldElement.soundsDirectory = null;
    MathfieldElement.plonkSound = null;
    MathfieldElement.keypressSound = null;
    return module;
  });
  loading.catch(() => { loading = null; });
  return loading;
}

/**
 * Put a <math-field> in `container` and resolve with it once MathLive is
 * ready. `label` names it for assistive technology; `onInput(latex)` runs on
 * each edit. The field's `value` is its LaTeX.
 */
export async function createMathField(container, { value = "", label = "", onInput = () => {} } = {}) {
  await loadMathLive();
  const field = document.createElement("math-field");
  field.setAttribute("math-virtual-keyboard-policy", "auto");
  if (label) field.setAttribute("aria-label", label);
  container.replaceChildren(field);
  field.value = value;
  // MathLive's own menu offers Compute Engine and speech actions: keep the
  // field to editing.
  field.menuItems = [];
  field.addEventListener("input", () => onInput(field.value));
  return field;
}
