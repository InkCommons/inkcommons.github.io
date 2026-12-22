// Open a local InkML file on a pad, with no upload: read it with FileReader,
// parse it with DOMParser, show the ink, replay it and read it. Shared by the
// demo and the Evaluate page. The same file can be pasted (the Paste button,
// Ctrl/Cmd+V on the page, or its raw XML in a small dialog) or dropped on
// the pad: nothing is fetched, the same parser and limits apply. Reads the site's own exports (X, Y, T, F and a
// `truth` annotation) and generic InkML: X and Y, with T and F optional, in
// any order given by the traceFormat. Malformed or oversized files are
// rejected with a message, never half loaded.
import { distance } from "./evaluate/score.mjs";
import { scoreMaths } from "./evaluate/maths.mjs";

const INKML = "http://www.w3.org/2003/InkML";
export const LIMITS = { bytes: 5 * 1024 * 1024, strokes: 2000, points: 200000 };

export class InkmlError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/**
 * Parse an InkML document. Returns { strokes: [{ points: [{ x, y, t?, pressure? }] }],
 * truth, language, timed, frame: { width, height } }. Coordinates are moved so
 * the ink starts near (0, 0) with a margin, in the file's own units (the pad
 * scales them to fit). Throws an InkmlError with a code: "size", "xml",
 * "format", "empty", "encoding" or "points".
 */
export function parseInkml(text) {
  if (typeof text !== "string" || text.length > LIMITS.bytes) throw new InkmlError("size");
  // No DOCTYPE: an InkML file needs none, and it keeps entity expansion out.
  if (/<!DOCTYPE/i.test(text)) throw new InkmlError("xml");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const root = doc.documentElement;
  if (doc.getElementsByTagName("parsererror").length || root.localName !== "ink" ||
    (root.namespaceURI && root.namespaceURI !== INKML)) throw new InkmlError("xml");
  const named = (parent, name) => [...parent.getElementsByTagNameNS("*", name)];

  // The trace format: the first one in the file, or X Y by default.
  const format = named(root, "traceFormat")[0];
  const channels = format ? named(format, "channel").map(c => c.getAttribute("name")) : ["X", "Y"];
  const index = name => channels.indexOf(name);
  const [ix, iy, it, ip] = ["X", "Y", "T", "F"].map(index);
  if (ix < 0 || iy < 0 || new Set(channels).size !== channels.length) throw new InkmlError("format");

  // The ink's own annotations, not those of a trace group.
  const annotation = type => [...root.children]
    .find(e => e.localName === "annotation" && e.getAttribute("type") === type)?.textContent ?? "";
  const truth = annotation("truth").normalize("NFC").slice(0, 2000);
  const language = annotation("language").trim();
  const source = annotation("source").trim().slice(0, 200);

  const generated = new Set(source === "inkcommons-formula-edit"
    ? annotation("synthetic-traces").split(/\s+/).filter(Boolean) : []);
  const strokes = [];
  let count = 0;
  for (const trace of named(root, "trace")) {
    if (strokes.length >= LIMITS.strokes) throw new InkmlError("points");
    const points = [];
    for (const raw of trace.textContent.split(",")) {
      const fields = raw.trim().split(/\s+/).filter(Boolean);
      if (!fields.length) continue;
      // Only explicit values: no difference (' ") or omitted (* ? !) encodings.
      if (fields.length !== channels.length || fields.some(f => !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(f))) {
        throw new InkmlError("encoding");
      }
      const v = fields.map(Number);
      if (!v.every(Number.isFinite) || Math.abs(v[ix]) > 1e9 || Math.abs(v[iy]) > 1e9) throw new InkmlError("encoding");
      const point = { x: v[ix], y: v[iy] };
      if (it >= 0) point.t = v[it];
      if (ip >= 0) point.pressure = v[ip];
      points.push(point);
      if (++count > LIMITS.points) throw new InkmlError("points");
    }
    if (points.length) strokes.push(generated.has(trace.getAttribute("xml:id"))
      ? { points, synthetic: true } : { points });
  }
  if (!strokes.length) throw new InkmlError("empty");

  // Times from the first point, so the site's T (ms from the first point)
  // and other clocks replay alike. A file whose times go back is untimed.
  const timed = it >= 0 && strokes.every(({ points }) => points.every((p, i) => i === 0 || p.t >= points[i - 1].t));
  const t0 = timed ? strokes[0].points[0].t : 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { points } of strokes) {
    for (const p of points) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
  }
  const margin = Math.max(x1 - x0, y1 - y0, 1) * 0.06;
  for (const { points } of strokes) {
    for (const p of points) {
      p.x = p.x - x0 + margin;
      p.y = p.y - y0 + margin;
      if (timed) p.t -= t0;
      else delete p.t;
    }
  }
  return {
    strokes, truth, language: /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(language) ? language : "",
    source, formula: isFormulaInk({ source, truth }),
    timed, frame: { width: x1 - x0 + 2 * margin, height: y1 - y0 + 2 * margin },
  };
}

/** Read a File as text, after the size check. */
export async function readInkmlFile(file) {
  if (!file || file.size > LIMITS.bytes) throw new InkmlError("size");
  return parseInkml(await file.text());
}

/** Sources of formula ink: the maths capture page's exports. */
export const FORMULA_SOURCES = ["inkcommons-math-capture", "inkcommons-formula-edit"];

/**
 * A formula: from the maths capture, or a truth in canonical LaTeX (a
 * command such as \\sqrt or \\leq, or a braced group after ^ or _). Text
 * truths have neither.
 */
export function isFormulaInk({ source = "", truth = "" }) {
  return FORMULA_SOURCES.includes(source) || /\\[A-Za-z]+|[_^]\s*\{/.test(truth);
}

/**
 * Text that should be opened as InkML when pasted: an XML declaration or an
 * <ink> root first (comments allowed before it). Anything else is an
 * ordinary paste and is left alone.
 */
export function looksLikeInkml(text) {
  return typeof text === "string" &&
    /^\uFEFF?\s*(<\?xml[\s?][^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<\?xml|<([A-Za-z_][\w.-]*:)?ink[\s>/])/.test(text.slice(0, 4096));
}

const isInkmlFile = file => /\.(inkml|xml)$/i.test(file?.name ?? "") || /inkml|xml/.test(file?.type ?? "");

/**
 * The "Open InkML" button: a hidden file input that opens on click. `onOpen`
 * gets the parsed ink and the file name ("" for pasted text); `onError` an
 * InkmlError code. Beside it, a "Paste InkML" button: the clipboard's text
 * when the browser allows it, otherwise a dialog to paste the raw XML into.
 * Ctrl/Cmd+V on the page (outside text fields) opens InkML text or an InkML
 * file, and an .inkml file dropped on one of `drop` opens too. Page paste
 * and drop only act while `button` is shown.
 */
export function inkmlButton(button, { onOpen, onError, onBatch, drop = [] }) {
  let generation = 0;
  const open = async (read, name) => {
    const request = ++generation;
    try {
      const ink = await read();
      if (request !== generation) return false;
      onOpen(ink, name);
      return true;
    } catch (error) {
      if (request === generation) onError(error instanceof InkmlError ? error.code : "xml");
      return false;
    }
  };
  // Snapshot before the drop event ends or the picker resets. Evaluate
  // retains its single-file workflow. Only the demo opts into batches.
  function choose(files, dropped = false) {
    if (!files?.length) return;
    if (onBatch && files.length > 1) {
      const request = ++generation;
      return onBatch(Array.from(files), () => request === generation);
    }
    const file = files[0];
    if (dropped && !isInkmlFile(file) && !(onBatch && /\.kml$/i.test(file.name))) {
      generation++;
      return onError("xml");
    }
    return open(() => readInkmlFile(file), file.name);
  }
  const shown = () => button.isConnected && button.getClientRects().length > 0;
  const paste = pasteButton(button, text => open(() => parseInkml(text), ""));

  document.addEventListener("paste", event => {
    if (!shown() || document.querySelector("dialog[open]")) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input, textarea, select, math-field, [contenteditable]:not([contenteditable=false])")) return;
    const data = event.clipboardData;
    const file = [...(data?.files ?? [])].find(isInkmlFile);
    if (file) {
      event.preventDefault();
      open(() => readInkmlFile(file), file.name);
      return;
    }
    const text = data?.getData("text/plain") ?? "";
    if (!looksLikeInkml(text)) return;
    event.preventDefault();
    open(() => parseInkml(text), "");
  });

  for (const zone of drop) {
    const files = event => [...(event.dataTransfer?.types ?? [])].includes("Files");
    zone.addEventListener("dragover", event => {
      if (!files(event) || !shown()) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      zone.classList.add("inkml-drop");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("inkml-drop"));
    zone.addEventListener("drop", event => {
      zone.classList.remove("inkml-drop");
      if (!files(event) || !shown()) return;
      event.preventDefault();
      choose(event.dataTransfer.files, true);
    });
  }

  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".inkml,.xml,application/inkml+xml,application/xml";
  input.multiple = !!onBatch;
  if (onBatch) input.accept += ",.kml";
  input.hidden = true;
  input.className = "inkml-file";
  button.after(input);
  button.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    choose(input.files);
    input.value = "";
  });
  return { input, paste };
}

// The Paste button after `after`, and its dialog: a labelled textarea for
// the raw XML, Open and Cancel. Esc closes the dialog; focus goes back to
// the button. A refused or empty clipboard opens the dialog; pasted text
// that is not InkML shows its error in the dialog, which stays open.
function pasteButton(after, open) {
  const { set } = window.InkCommonsI18n;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "inkml-paste";
  set(button, "inkml.paste");
  set(button, "inkml.paste.title", "title");
  after.after(button);

  const dialog = document.createElement("dialog");
  dialog.className = "inkml-dialog";
  const id = `inkml-paste-${Math.random().toString(36).slice(2, 8)}`;
  dialog.setAttribute("aria-labelledby", `${id}-title`);
  dialog.setAttribute("aria-describedby", `${id}-hint`);
  const form = document.createElement("form");
  form.method = "dialog";
  const title = document.createElement("h2");
  title.id = `${id}-title`;
  set(title, "inkml.paste.dialog");
  const hint = document.createElement("p");
  hint.id = `${id}-hint`;
  set(hint, "inkml.paste.hint");
  const label = document.createElement("label");
  label.htmlFor = `${id}-text`;
  set(label, "inkml.paste.label");
  const area = document.createElement("textarea");
  area.id = `${id}-text`;
  area.rows = 8;
  area.spellcheck = false;
  area.autocomplete = "off";
  area.setAttribute("autocapitalize", "off");
  area.setAttribute("translate", "no");
  const error = document.createElement("p");
  error.className = "inkml-dialog-error";
  error.setAttribute("role", "alert");
  const actions = document.createElement("div");
  actions.className = "inkml-dialog-actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  set(cancel, "inkml.paste.cancel");
  const confirm = document.createElement("button");
  confirm.type = "submit";
  confirm.className = "primary";
  set(confirm, "inkml.paste.open");
  actions.append(cancel, confirm);
  form.append(title, hint, label, area, error, actions);
  dialog.append(form);
  document.body.append(dialog);

  const show = (text = "", code = "") => {
    area.value = text;
    set(error, code ? errorKey(code) : "");
    if (!dialog.open) dialog.showModal();
    area.focus();
  };
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => button.focus());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    let code = "";
    try {
      parseInkml(area.value);
    } catch (failure) {
      code = failure instanceof InkmlError ? failure.code : "xml";
    }
    if (code) return show(area.value, code);
    if (await open(area.value)) dialog.close();
  });

  button.addEventListener("click", async () => {
    let text = "";
    try {
      text = await navigator.clipboard?.readText?.() ?? "";
    } catch { /* Refused or unavailable: paste in the dialog. */ }
    if (!text.trim()) return show();
    try {
      parseInkml(text);
    } catch (failure) {
      return show(text, failure instanceof InkmlError ? failure.code : "xml");
    }
    open(text);
  });
  return { button, dialog };
}

/**
 * Character errors of a reading against the annotated truth. Line breaks
 * and runs of spaces count as one space, so a line break read where the
 * writer went to the next line is no error.
 */
export function scoreAgainst(truth, reading) {
  const flat = text => text.normalize("NFC").replace(/\s+/gu, " ").trim();
  const t = flat(truth), r = flat(reading ?? "");
  const errors = distance(r, t);
  const length = [...t].length;
  return { errors, length, cer: length ? errors / length : 0, exact: errors === 0 };
}

const SPEEDS = [0.5, 1, 2, 4];
const STORAGE = "inkcommons-replay";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

/**
 * The replay bar under a pad: Replay or Pause, Restart, Speed (0.5×, 1×,
 * 2×, 4×) and pauses in real time or compressed, as in the inbox replay.
 * Space plays or pauses outside fields. With reduced motion the pad shows
 * the final ink and Replay is off. The settings are kept in localStorage.
 */
export function createReplayBar(container, pad) {
  const { t, set } = window.InkCommonsI18n;
  const settings = { speed: 1, realTime: true };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(STORAGE) || "{}")); } catch { /* Defaults. */ }
  if (!SPEEDS.includes(settings.speed)) settings.speed = 1;
  settings.realTime = settings.realTime !== false;
  const save = () => {
    try { localStorage.setItem(STORAGE, JSON.stringify(settings)); } catch { /* Keep them for this page. */ }
  };

  container.classList.add("replay-bar");
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "replay-toggle";
  const restart = document.createElement("button");
  restart.type = "button";
  restart.className = "replay-restart";
  set(restart, "inkml.restart");
  const speedLabel = document.createElement("label");
  const speedText = document.createElement("span");
  set(speedText, "inkml.speed");
  const speed = document.createElement("select");
  speed.className = "replay-speed";
  speed.autocomplete = "off";
  for (const value of SPEEDS) {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = `${value}×`;
    speed.append(option);
  }
  speed.value = String(settings.speed);
  speedLabel.append(speedText, " ", speed);
  const mode = document.createElement("select");
  mode.className = "replay-mode";
  mode.autocomplete = "off";
  for (const [value, key] of [["real", "inkml.realTime"], ["compressed", "inkml.compressed"]]) {
    const option = document.createElement("option");
    option.value = value;
    set(option, key);
    mode.append(option);
  }
  mode.value = settings.realTime ? "real" : "compressed";
  set(mode, "inkml.pauses", "aria-label");
  const help = document.createElement("span");
  help.className = "replay-help";
  const note = document.createElement("span");
  note.className = "replay-note";
  container.replaceChildren(toggle, restart, speedLabel, mode, help, note);

  const label = () => {
    const playing = pad.playing && !pad.paused;
    set(toggle, playing ? "inkml.pause" : "inkml.replay");
    toggle.setAttribute("aria-pressed", String(playing));
  };
  const motion = () => {
    toggle.disabled = restart.disabled = reducedMotion.matches;
    set(help, reducedMotion.matches ? "" : "inkml.space");
    set(note, reducedMotion.matches ? "inkml.reduced" : "");
    if (reducedMotion.matches) stop();
  };

  async function start() {
    if (reducedMotion.matches || !pad.strokes.length) return;
    const run = pad.play(settings.speed, { realTime: settings.realTime });
    label();
    container.dataset.state = "playing";
    await run;
    if (!pad.playing) {
      container.dataset.state = "done";
      label();
    }
  }
  function playPause() {
    if (reducedMotion.matches) return;
    if (pad.playing && !pad.paused) {
      pad.pause();
      container.dataset.state = "paused";
    } else if (pad.paused) {
      pad.resume();
      container.dataset.state = "playing";
    } else return start();
    label();
  }
  function stop() {
    if (pad.playing) pad.stop();
    container.dataset.state = "stopped";
    label();
  }

  toggle.addEventListener("click", playPause);
  restart.addEventListener("click", start);
  speed.addEventListener("change", () => {
    settings.speed = Number(speed.value);
    pad.speed = settings.speed;
    save();
  });
  mode.addEventListener("change", () => {
    settings.realTime = mode.value === "real";
    save();
    if (pad.playing) start();
  });
  document.addEventListener("keydown", event => {
    if (event.key !== " " || container.hidden || container.closest("[hidden]") || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof Element &&
      event.target.closest("input, textarea, select, button, summary, a, [contenteditable]")) return;
    event.preventDefault();
    playPause();
  });
  reducedMotion.addEventListener("change", motion);
  window.addEventListener("inkcommons-language", label);
  motion();
  label();
  return {
    /** Show the bar for newly loaded ink and play it once (not with reduced motion). */
    open(autoplay = true) {
      container.hidden = false;
      if (!autoplay) return stop();
      return start();
    },
    close() {
      stop();
      container.hidden = true;
    },
    stop,
  };
}

/**
 * LaTeX token errors of a formula reading against the annotated truth, with
 * the maths scoring of the Evaluate page (./evaluate/maths.mjs): normalised
 * LaTeX tokens, the token error rate in `cer`.
 */
export function scoreFormulaAgainst(truth, latex) {
  const { rows: [row], cer } = scoreMaths([{ truth, reading: latex ?? "" }]);
  const length = row.truth ? row.truth.split(" ").length : 0;
  return { errors: row.edits, length, ter: cer, exact: row.exact };
}

/** The message for an InkmlError code (inkml.error.*). */
export function errorKey(code) {
  return ["size", "xml", "format", "empty", "encoding", "points"].includes(code) ? `inkml.error.${code}` : "inkml.error.xml";
}
