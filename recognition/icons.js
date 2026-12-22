// Line icons of the pad pages, drawn for this site: a 24 px grid, 1.75 px
// round strokes in the text colour (currentColor), no fill, hidden from
// assistive technology (the button's label names it). No external request.
//
// In the markup a button keeps its label in a span of its own, which
// lang.js may rewrite, and an empty placeholder for the icon:
//   <button id="undo"><span data-icon="undo"></span><span class="label" data-i18n="…">Undo stroke</span></button>
// fillIcons() draws every placeholder; setIcon() swaps one (full screen).
const NS = "http://www.w3.org/2000/svg";

export const icons = {
  // Undo stroke: a hooked arrow back.
  undo: "M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  // Distinguish clearing the entire sheet from erasing selected strokes.
  clear: "M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7",
  chevron: "M6 9l6 6 6-6",
  eraser: "M20.2 8.8 15.2 3.8a1.4 1.4 0 0 0-2 0L3.8 13.2a1.4 1.4 0 0 0 0 2L7.6 19h5.2l7.4-8.2a1.4 1.4 0 0 0 0-2Z M8.5 8.5l7 7 M7.6 19H21",
  // Paper: a ruled sheet.
  paper: "M6.5 3h11A1.5 1.5 0 0 1 19 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3Z M8.5 8h7 M8.5 12h7 M8.5 16h4",
  // Margin: a sheet with its margin line.
  margin: "M6.5 3h11A1.5 1.5 0 0 1 19 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3Z M9.5 3v18 M12.5 8h3.5 M12.5 12h3.5 M12.5 16h3.5",
  // Lowercase height: an x between the dashed line and the baseline.
  xheight: "M3 8h2 M8 8h2 M14 8h2 M19 8h2 M3 19h18 M9 11l6 6 M15 11l-6 6",
  smaller: "M6 12h12",
  larger: "M6 12h12 M12 6v12",
  // Guide size presets: a large and a small letter.
  size: "M3 19 8.5 5 14 19 M5 14.5h7 M15 19l3-7.5 3 7.5 M16 16.8h4",
  "fullscreen-enter": "M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5",
  "fullscreen-exit": "M9 4v5H4 M20 9h-5V4 M15 20v-5h5 M4 15h5v5",
  // Your run: a side panel, folded away or brought back.
  "run-hide": "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M15 4v16 M7.5 9.5 10 12l-2.5 2.5",
  "run-show": "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M15 4v16 M10 9.5 7.5 12l2.5 2.5",
  skip: "M5 5.5v13a.5.5 0 0 0 .8.4l8.7-6.5a.5.5 0 0 0 0-.8L5.8 5.1a.5.5 0 0 0-.8.4Z M19 5v14",
  // Read and continue: an arrow on.
  next: "M4 12h15 M13 6l6 6-6 6",
  confirm: "M4.5 12.5 9.5 17.5 19.5 6.5",
  // Recognise: a text in a reading frame.
  recognise: "M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8 M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8 M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16 M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16 M8 9h8 M8 12h8 M8 15h5",
  // Redo the previous prompt: back round.
  back: "M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5 M3.5 3.5v5h5",
  // Stop and see results: a flag.
  finish: "M5 21V4 M5 4h12l-2.5 4.5L17 13H5",
  code: "M8 7l-5 5 5 5 M16 7l5 5-5 5 M13.5 4l-3 16",
  // The handwritten version: a pen.
  pen: "M15.5 4.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z M13.5 6.5l3 3",
  // Result marks: a check when read correctly, a cross otherwise.
  ok: "M5 12.5 9.5 17 19 7",
  error: "M6.5 6.5l11 11 M17.5 6.5l-11 11",
};

/** An icon as an SVG element, decorative (aria-hidden). */
export function icon(name, className = "icon") {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "24");
  svg.setAttribute("height", "24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.dataset.icon = name;
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", icons[name]);
  svg.append(path);
  return svg;
}

/** Draw the icon of every `[data-icon]` placeholder under `root`. */
export function fillIcons(root = document) {
  for (const slot of root.querySelectorAll("span[data-icon]")) setIcon(slot, slot.dataset.icon);
}

/** Show icon `name` in a placeholder span (or the one inside a button). */
export function setIcon(element, name) {
  const slot = element.matches("span[data-icon]") ? element : element.querySelector("span[data-icon]");
  if (!slot) return;
  slot.dataset.icon = name;
  slot.className = "icon-slot";
  slot.setAttribute("aria-hidden", "true");
  slot.replaceChildren(icon(name));
}

/**
 * A result mark, before a reading: a check when it is exact, a cross
 * otherwise, named for assistive technology by `label` (an i18n key) in
 * the page language. It holds no text, so the reading's text is unchanged.
 */
export function resultMark(exact, label) {
  const mark = document.createElement("span");
  mark.className = "result-mark " + (exact ? "is-ok" : "is-error");
  mark.setAttribute("role", "img");
  window.InkCommonsI18n.set(mark, label, "aria-label");
  window.InkCommonsI18n.set(mark, label, "title");
  mark.append(icon(exact ? "ok" : "error"));
  return mark;
}
