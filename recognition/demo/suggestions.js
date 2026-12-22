import { mathml } from "../math-display.mjs";

const { set } = window.InkCommonsI18n;

// The strip is a choice of text to copy. It does not relabel the scored
// candidates, change the reference transcript or edit any ink.
export function createSuggestions() {
  const panel = document.querySelector("#results");
  const quick = document.querySelector("#quick-readings");
  // Move the same controls so a screen rotation keeps the chosen reading.
  // Leave them in the results pane in full screen, where the pad is centred.
  const layout = document.querySelector(".demo");
  const narrow = matchMedia("(max-width: 760px)");
  function place() {
    if (narrow.matches && !layout.classList.contains("is-fullscreen")) {
      document.querySelector("#pad-settings").before(quick);
    } else panel.querySelector(".reading-settings").after(quick);
  }
  narrow.addEventListener("change", place);
  new MutationObserver(place).observe(layout, { attributes: true, attributeFilter: ["class"] });
  place();
  const strip = document.querySelector("#suggestions");
  const size = document.querySelector("#suggestion-size");
  const render = document.querySelector("#render-formulas");
  const copy = document.querySelector("#copy-reading");
  const value = document.querySelector("#selected-reading");
  const status = document.querySelector("#copy-status");
  const key = "inkcommons-demo-suggestions";
  let choices = [], selected;
  try {
    const prefs = JSON.parse(localStorage.getItem(key) || "{}");
    if ([...size.options].some(o => o.value === prefs.size)) size.value = prefs.size;
    render.checked = prefs.render !== false;
  } catch { /* Defaults also work without storage. */ }

  function select(text) {
    selected = text;
    value.value = text ?? "";
    set(status, "");
    for (const button of strip.children) button.setAttribute("aria-pressed", String(button.value === text));
  }

  function draw() {
    layout.dataset.size = size.value;
    panel.classList.toggle("literal", !render.checked);
    strip.replaceChildren();
    strip.scrollLeft = 0;
    for (const candidate of choices) {
      const button = document.createElement("button");
      button.type = "button";
      const text = candidate.latex ?? candidate.text;
      button.value = text;
      button.setAttribute("aria-label", text);
      const parts = candidate.latex ? ["", text, ""] : text.split("$");
      const math = render.checked && parts.length === 3 && mathml(candidate.mathml);
      if (math) button.append(parts[0], math, parts[2]);
      else button.textContent = text;
      button.onclick = () => select(text);
      strip.append(button);
    }
    strip.hidden = value.parentElement.hidden = !choices.length;
    select(selected);
  }
  for (const control of [size, render]) control.onchange = () => {
    try { localStorage.setItem(key, JSON.stringify({size: size.value, render: render.checked})); } catch { /* Optional. */ }
    draw();
  };
  copy.onclick = async () => {
    const text = selected;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (text === selected) set(status, "demo.choice.copied");
    } catch {
      if (text !== selected) return;
      value.select();
      set(status, "demo.choice.manual");
    }
  };

  // Touch devices scroll natively. Dragging with the mouse must not also
  // select the button on which the drag started.
  let drag, moved = false;
  strip.onpointerdown = event => {
    moved = false;
    if (event.pointerType === "mouse" && event.button === 0) {
      drag = { id: event.pointerId, x: event.clientX, start: strip.scrollLeft };
    }
  };
  strip.onpointermove = event => {
    if (drag?.id !== event.pointerId || !(event.buttons & 1)) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) <= 5 && !moved) return;
    moved = true;
    strip.setPointerCapture(event.pointerId);
    strip.scrollLeft = drag.start - dx;
  };
  strip.onpointerup = strip.onpointercancel = () => { drag = null; };
  strip.addEventListener("click", event => {
    if (moved && event.detail) event.stopPropagation();
  }, true);

  return (result, extra = []) => {
    const seen = new Set();
    choices = [...extra, ...(result?.candidates ?? [])].filter(candidate => {
      const text = candidate.latex ?? candidate.text;
      if (!text || seen.has(text)) return false;
      seen.add(text);
      return true;
    }).slice(0, 16);
    selected = choices[0]?.latex ?? choices[0]?.text;
    draw();
  };
}
