// How the writer is writing, asked once at setup on the capture, evaluate and
// adapt pages, prefilled from a guess. The answer serves every export of the
// session: collection.mjs writes { method, detail?, guessed } and the device
// category is derived from it. Exports show a one-line summary whose
// "Change" reopens this same control. No device model or brand is asked.
export const methods = ["finger", "stylus-screen", "pen-tablet", "mouse", "trackpad", "other"];

// Pointer types each method usually gives. A different majority shows a hint.
const expected = {
  finger: ["touch"], "stylus-screen": ["pen"], "pen-tablet": ["pen", "mouse"],
  mouse: ["mouse"], trackpad: ["mouse"], other: null,
};

/**
 * Whether a stroke's pressure comes from a pen. The Pointer Events spec has a
 * mouse report 0.5 while a button is down and 0 otherwise; any other value
 * comes from a pressure sensor.
 */
export function penPressure(points) {
  return points.some(({ pressure: p }) => Number.isFinite(p) && p > 0 && p !== 0.5);
}

/**
 * The pointer type a stroke is counted as for the guess. Some tablet drivers
 * send pen strokes as "mouse" with real pressure: those count as "pen". Raw
 * types stay in the manifest. A string is taken as is.
 */
export function strokeType(stroke) {
  if (typeof stroke === "string") return stroke;
  return stroke.pointerType === "mouse" && penPressure(stroke.points ?? []) ? "pen" : stroke.pointerType;
}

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
 * Guess the method from the majority of the strokes (pointer types, or strokes
 * with points, see strokeType). A pen on a touch screen is a stylus on the
 * screen, a pen without one a graphics tablet without a screen. With no
 * strokes, a coarse pointer suggests a finger.
 */
export function guessMethod(strokes, { touchScreen = false, coarse = false } = {}) {
  const pointerTypes = strokes.map(strokeType);
  const type = dominant(pointerTypes);
  if (type === "pen") return touchScreen ? "stylus-screen" : "pen-tablet";
  if (type === "touch") return "finger";
  if (type === "mouse") return "mouse";
  if (pointerTypes.length) return "other";
  return coarse ? "finger" : "mouse";
}

function screenInfo() {
  const media = query => typeof matchMedia === "function" && matchMedia(query).matches;
  return {
    touchScreen: navigator.maxTouchPoints > 0 || media("(any-pointer: coarse)"),
    coarse: media("(pointer: coarse)"),
  };
}

/** The device category of the manifest, derived from the method and the screen. */
export function deviceFor(method, shortSide = Math.min(window.screen.width, window.screen.height)) {
  if (["pen-tablet", "mouse", "trackpad"].includes(method)) return "computer";
  if (["finger", "stylus-screen"].includes(method)) return shortSide < 600 ? "phone" : "tablet";
  return "unspecified";
}

/**
 * A pen method whose strokes arrive as mouse events without pen pressure: the
 * tablet driver is in mouse mode and pressure is lost.
 */
export function penAsMouse(method, strokes) {
  return ["pen-tablet", "stylus-screen"].includes(method) && strokes.map(strokeType).includes("mouse");
}

const markup = `
  <legend data-i18n="consent.input.legend">How are you writing?</legend>
  <p id="input-note" data-i18n="consent.input.note">We guessed from this device: check it. Your answer is used for every export of this session.</p>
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
    <span data-i18n="consent.input.confirm">This is how I’m writing</span></label>
  <p id="input-mismatch" class="mismatch" role="status"></p>`;

const summaryMarkup = `
  <p class="input-line"><span id="input-written"></span> · <button type="button" class="link" id="input-change" aria-expanded="false" data-i18n="consent.input.change">Change</button></p>
  <p id="input-summary-hint" class="mismatch" role="status"></p>
  <div id="input-slot"></div>`;

const labels = {
  finger: "consent.input.finger", "stylus-screen": "consent.input.stylus-screen",
  "pen-tablet": "consent.input.pen-tablet", mouse: "consent.input.mouse",
  trackpad: "consent.input.trackpad", other: "consent.input.other",
};
const mismatches = {
  pen: "consent.input.mismatch.pen", touch: "consent.input.mismatch.touch", mouse: "consent.input.mismatch.mouse",
};

/** The label of a method for the interface language. */
export function methodLabel(method) {
  return labels[method] ? window.InkCommonsI18n.t(labels[method]) : "";
}

// Fill an empty <fieldset>, the setup question, and call changed() after
// every choice. Call observe() with the strokes written so far ({ pointerType,
// points } with pressure), including the strokes on the pad, after each stroke.
export function createInputMethod(fieldset, changed = () => {}) {
  const { t, set, translate } = window.InkCommonsI18n;
  fieldset.innerHTML = markup;
  fieldset.setAttribute("aria-describedby", "input-note");
  translate(fieldset);
  const home = { parent: fieldset.parentNode, next: fieldset.nextSibling };
  const get = id => fieldset.querySelector("#" + id);
  const radios = [...fieldset.querySelectorAll("input[type=radio]")];
  const confirm = get("input-confirm"), detail = get("input-detail");
  const summaries = [], penHints = [];
  let guessed = guessMethod([], screenInfo()), types = [];

  const method = () => radios.find(r => r.checked)?.value;
  const detailText = () => detail.value.trim().replace(/\s+/gu, " ").normalize("NFC");
  const select = value => { for (const radio of radios) radio.checked = radio.value === value; };
  // A pen reaching the browser as a mouse gets its own hint, not the generic mismatch.
  const hint = () => {
    if (penAsMouse(method(), types)) return "consent.input.pen-mouse";
    const type = dominant(types.map(strokeType)), allowed = expected[method()];
    return type && allowed && !allowed.includes(type) ? mismatches[type] : "";
  };
  const written = () => {
    const name = method() === "other" && detailText() ? `${t(labels.other)} (${detailText()})` : t(labels[method()] ?? "");
    return t("consent.input.written", { method: name.charAt(0).toLocaleLowerCase() + name.slice(1) });
  };

  function render() {
    const other = method() === "other";
    get("input-detail-field").hidden = get("input-detail-hint").hidden = !other;
    // Before any stroke the guess comes from the screen only: say it is provisional.
    const key = types.length ? "consent.input.guess" : "consent.input.guess.provisional";
    set(get("input-guess"), () => t(key, { method: t(labels[guessed]) }));
    set(get("input-mismatch"), hint());
    for (const element of summaries) {
      set(element.querySelector("#input-written"), written);
      set(element.querySelector("#input-summary-hint"), hint());
    }
    for (const element of penHints) set(element, penAsMouse(method(), types) ? "consent.input.pen-mouse" : "");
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

  // Put the control back at setup, closing any summary that borrowed it.
  function goHome() {
    home.parent.insertBefore(fieldset, home.next);
    for (const element of summaries) element.querySelector("#input-change").setAttribute("aria-expanded", "false");
  }

  const input = {
    get confirmed() {
      return confirm.checked;
    },
    // Why starting or exporting must wait, as an i18n key, or "".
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
    device() {
      return deviceFor(method());
    },
    // Fill an element with "Written with: … · Change". Change shows this same
    // control below the line; choosing again updates every summary.
    summary(element) {
      element.innerHTML = summaryMarkup;
      translate(element);
      summaries.push(element);
      const button = element.querySelector("#input-change");
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-expanded") === "true") return goHome();
        element.querySelector("#input-slot").append(fieldset);
        button.setAttribute("aria-expanded", "true");
        (radios.find(r => r.checked) ?? radios[0]).focus();
      });
      render();
    },
    // Put the control back at setup.
    home() {
      goHome();
    },
    // Show the pen-as-mouse hint in an element near the pad, at the first stroke.
    penHint(element) {
      penHints.push(element);
      render();
    },
    // Strokes refine the guess. An unconfirmed choice follows it.
    observe(strokes) {
      guess(strokes);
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
  function guess(strokes) {
    types = [...strokes];
    guessed = guessMethod(types, screenInfo());
    if (!confirm.checked) select(guessed);
    render();
  }
  function clear() {
    goHome();
    confirm.checked = false;
    detail.value = "";
    set(get("input-error"), "");
    guess([]);
  }
  clear();
  return input;
}
