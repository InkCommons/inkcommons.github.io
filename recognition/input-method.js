// Input method of an exported ZIP, shared by the capture and evaluate pages.
// The page guesses it from the pointer types of the strokes and the screen,
// the writer confirms or changes it before export. collection.mjs writes
// { method, detail?, guessed } and checks it. No device model or brand is asked.
export const methods = ["finger", "stylus-screen", "pen-tablet", "mouse", "trackpad", "other"];

// Pointer types each method usually gives. A different majority shows a hint.
const expected = {
  finger: ["touch"], "stylus-screen": ["pen"], "pen-tablet": ["pen", "mouse"],
  mouse: ["mouse"], trackpad: ["mouse"], other: null,
};

/** The most common known pointer type of the strokes, or null. */
export function dominant(pointerTypes) {
  const counts = new Map();
  for (const type of pointerTypes) {
    if (["pen", "touch", "mouse"].includes(type)) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  let best = null;
  for (const [type, count] of counts) if (!best || count > counts.get(best)) best = type;
  return best;
}

/**
 * Guess the method. A pen on a touch screen is a stylus on the screen, a pen
 * without one a graphics tablet. With no strokes, a coarse pointer suggests a finger.
 */
export function guessMethod(pointerTypes, { touchScreen = false, coarse = false } = {}) {
  const type = dominant(pointerTypes);
  if (type === "pen") return touchScreen ? "stylus-screen" : "pen-tablet";
  if (type === "touch") return "finger";
  if (type === "mouse") return "mouse";
  if (pointerTypes.length) return "other";
  return coarse ? "finger" : "mouse";
}

function screen() {
  const media = query => typeof matchMedia === "function" && matchMedia(query).matches;
  return {
    touchScreen: navigator.maxTouchPoints > 0 || media("(any-pointer: coarse)"),
    coarse: media("(pointer: coarse)"),
  };
}

const markup = `
  <legend data-i18n="consent.input.legend">How did you write?</legend>
  <p id="input-note" data-i18n="consent.input.note">Required before export. We guessed from your strokes and this screen: check it.</p>
  <div role="radiogroup" aria-labelledby="input-note">
    <label class="check"><input type="radio" name="input-method" value="finger" autocomplete="off">
      <span data-i18n="consent.input.finger">Finger on a touch screen</span></label>
    <label class="check"><input type="radio" name="input-method" value="stylus-screen" autocomplete="off">
      <span data-i18n="consent.input.stylus-screen">Stylus on the screen (tablet, phone, pen display or 2-in-1 laptop)</span></label>
    <label class="check"><input type="radio" name="input-method" value="pen-tablet" autocomplete="off">
      <span data-i18n="consent.input.pen-tablet">Graphics tablet without a screen</span></label>
    <label class="check"><input type="radio" name="input-method" value="mouse" autocomplete="off">
      <span data-i18n="consent.input.mouse">Mouse</span></label>
    <label class="check"><input type="radio" name="input-method" value="trackpad" autocomplete="off">
      <span data-i18n="consent.input.trackpad">Trackpad</span></label>
    <label class="check"><input type="radio" name="input-method" value="other" autocomplete="off">
      <span data-i18n="consent.input.other">Other</span></label>
  </div>
  <label id="input-detail-field" hidden><span data-i18n="consent.input.detail">Describe it in a few words</span>
    <input id="input-detail" type="text" dir="auto" maxlength="64" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="input-detail-hint input-error">
  </label>
  <p id="input-detail-hint" hidden data-i18n="consent.input.detail.hint">No personal or brand information, for example “voice control”.</p>
  <p id="input-error" role="alert"></p>
  <p id="input-guess"></p>
  <label class="check"><input type="checkbox" id="input-confirm" autocomplete="off">
    <span data-i18n="consent.input.confirm">This is how I wrote</span></label>
  <p id="input-mismatch" class="mismatch" role="status"></p>`;

const labels = {
  finger: "consent.input.finger", "stylus-screen": "consent.input.stylus-screen",
  "pen-tablet": "consent.input.pen-tablet", mouse: "consent.input.mouse",
  trackpad: "consent.input.trackpad", other: "consent.input.other",
};
const mismatches = {
  pen: "consent.input.mismatch.pen", touch: "consent.input.mismatch.touch", mouse: "consent.input.mismatch.mouse",
};

// Fill an empty <fieldset> and call changed() after every choice. Call
// observe() with the pointer types of the samples to export.
export function createInputMethod(fieldset, changed = () => {}) {
  const { t, set, translate } = window.InkCommonsI18n;
  fieldset.innerHTML = markup;
  fieldset.setAttribute("aria-describedby", "input-note");
  translate(fieldset);
  const get = id => fieldset.querySelector("#" + id);
  const radios = [...fieldset.querySelectorAll("input[type=radio]")];
  const confirm = get("input-confirm"), detail = get("input-detail");
  let guessed = guessMethod([], screen()), types = [];

  const method = () => radios.find(r => r.checked)?.value;
  const detailText = () => detail.value.trim().replace(/\s+/gu, " ").normalize("NFC");
  const select = value => { for (const radio of radios) radio.checked = radio.value === value; };

  function render() {
    const other = method() === "other";
    get("input-detail-field").hidden = get("input-detail-hint").hidden = !other;
    set(get("input-guess"), () => t("consent.input.guess", { method: t(labels[guessed]) }));
    const type = dominant(types), allowed = expected[method()];
    set(get("input-mismatch"), type && allowed && !allowed.includes(type) ? mismatches[type] : "");
  }
  function update() {
    set(get("input-error"), "");
    render();
    changed();
  }

  // Picking a method confirms it. The box stays for a writer who keeps the guess.
  for (const radio of radios) radio.addEventListener("change", () => {
    confirm.checked = true;
    update();
  });
  confirm.addEventListener("change", update);
  detail.addEventListener("input", update);

  const input = {
    get confirmed() {
      return confirm.checked;
    },
    // Why export must wait, as an i18n key, or "".
    get missing() {
      if (!confirm.checked) return "consent.input.missing";
      return method() === "other" && !detailText() ? "consent.input.detail.missing" : "";
    },
    value() {
      const value = { method: method() };
      if (value.method === "other") value.detail = detailText();
      value.guessed = guessed;
      return value;
    },
    // New samples refine the guess. An unconfirmed choice follows it.
    observe(pointerTypes) {
      guess(pointerTypes);
      changed();
    },
    reset() {
      clear();
      changed();
    },
    // Report an invalid detail from the ZIP writer. Returns false for other errors.
    rejected(error) {
      if (!/input detail/.test(error?.message)) return false;
      set(get("input-error"), "consent.input.detail.invalid");
      detail.focus();
      return true;
    },
  };
  function guess(pointerTypes) {
    types = [...pointerTypes];
    guessed = guessMethod(types, screen());
    if (!confirm.checked) select(guessed);
    render();
  }
  function clear() {
    confirm.checked = false;
    detail.value = "";
    set(get("input-error"), "");
    guess([]);
  }
  clear();
  return input;
}
