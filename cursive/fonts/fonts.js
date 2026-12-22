"use strict";

const $ = id => document.getElementById(id);
const form = $("settings");
const preset = $("preset");
const paper = document.querySelector(".paper");
const worker = new Worker("worker.js?v=entry2");
const presets = new Map();
const capitals = $("capitals");
const controls = new Map([["capitals", capitals]]);
// Follow the hand until the user picks a mode. Reset restores that hand’s default.
let capitalOverride = null;
const hands = {
  connected: "Connected", everyday: "Everyday", anglaise: "Anglaise",
  ronde: "Ronde", manuscript: "Manuscript", ecole: "École",
  "anglaise-1900": "Anglaise 1900", traditionnelle: "Traditionnelle",
  "eduscol-2013-a": "Écriture A", "eduscol-2013-b": "Écriture B",
};
const names = { ...hands, seyes: "Seyès",
  "ecriture-a": "Écriture A · 2013", "ecriture-b": "Écriture B · 2013",
  "ecole-lined": "École · Ruled", "ecole-compact": "École · Ruled 2",
  "ecole-block": "École · Ruled · block", "ecole-block-compact": "École · Ruled 2 · block",
  light: "Light", bold: "Bold", compact: "Compact", wide: "Wide" };

const groups = [
  ["Pen", [
    ["weight", "Stroke weight", [.008, .09, .001]],
    ["slant", "Slant", [-.5, .5, .005]],
    ["width", "Width", [.5, 2, .01]],
    ["contrast", "Contrast", [0, 1, .01]],
    ["variation", "Variation", [0, 2, .01]],
  ]],
  ["Advanced pen", [
    ["nib_angle", "Nib rotation (°)", [-180, 180, 1]],
    ["pressure_min", "Minimum pressure", [0, 1, .01]],
    ["pressure_max", "Maximum pressure", [0, 1, .01]],
    ["seed", "Variation seed", "number"],
  ]],
  ["Hand and school features", [
    ["hand", "Base hand", hands],
    ["school_forms", "Use school features"],
    ["lead_in", "Lead-in", {ecole: "École · m n p v w z at half height", baseline: "Baseline", mid: "Mid-height", none: "None"}],
    ["no_lead_in_before", "Skip lead-in before", {"": "None", acdg: "a c d g", "acdgoxqœæ": "a c d g o x q œ æ"}],
    ["mid_height_joins", "Mid-height joins"],
    ["eyelets", "Eyelets"], ["upper_loops", "Upper loops"],
    ["broken_upper_loops", "Broken upper loops"],
    ["lower_loops", "Lower loops"], ["lower_hook", "Lower hook"],
    ["e_form", "Shape of e", {looped: "Looped", broken: "Broken"}],
    ["r_form", "Shape of r", {cursive: "Cursive", script: "Script"}],
    ["s_form", "Shape of s", {closed: "Closed", drop: "Drop final exit", open: "Open", script: "Script"}],
    ["z_form", "Shape of z", {looped: "Looped", script: "Script"}],
    ["lift_before_rounds", "Lift before rounds and x"],
    ["no_join_after", "Lift after", {"": "None", fgjy: "f g j y", gjy: "g j y", j: "j", q: "q", fgjqy: "f g j q y"}],
    ["join_capitals", "Join capitals"],
    ["pressure_model", "Pressure model", {monoline: "Monoline", light: "Light", pointed: "Pointed"}],
    ["marks_after_word", "Mark after the word"],
    ["ruling", "Set school proportions"],
    ["upper_height", "Upper height", [1, 5, .025]], ["lower_depth", "Lower depth", [.25, 4, .025]],
    ["t_height", "Height of t", [1, 5, .025]], ["d_height", "Height of d", [1, 5, .025]],
  ], "School heights use x-heights. Mark timing alone has no effect on printed letters."],
  ["Metrics", [
    ["x_height", "X-height (em)", [.22, .52, .005]],
    ["letter_width", "Letter width", [.6, 1.5, .01]],
    ["letter_spacing", "Letter spacing (em)", [-.04, .3, .005]],
    ["word_spacing", "Word spacing (em)", [.1, 2, .01]],
    ["ascender", "Ascender (em)", [.6, 2.6, .01]],
    ["descender", "Descender depth (em)", [.2, 2.2, .01]],
  ]],
  ["Joins and features", [
    ["join_height", "High join (x-heights)", [.4, 1, .01]],
    ["ligatures", "li ligature"],
    ["alternates", "Include alternates (ss02, ss03)"],
    ["kerning", "Kerning"], ["gestures", "Embed InkCommons gestures"],
  ], "Choose a stylistic set beside Waterfall to try it. Alternates vary e, m, n, o and l. Gesture coordinates must fit within two em."],
  ["Name", [["family", "Font family", "text"], ["style", "Style", "text"]]],
  ["Author and metadata", [
    ["designer", "Designer", "text:128"],
    ["designer_url", "Designer URL", "url"],
    ["manufacturer", "Manufacturer", "text:128"],
    ["vendor_url", "Vendor URL", "url"],
    ["vendor_id", "Vendor ID (1–4 letters or digits)", "text:4"],
    ["copyright", "Copyright notice", "text:512"],
    ["copyright_mode", "Base notice", {append: "Keep, add mine after it", replace: "Replace with mine"}],
    ["license", "License text", "text:16384"],
    ["license_url", "License URL", "url"],
    ["version", "Version (such as 1.002)", "text:11"],
    ["version_label", "Version label", "text:128"],
    ["description", "Description", "text:2048"],
    ["unique_id", "Unique ID prefix", "text:128"],
    ["created", "Created (UTC)", "date"],
    ["modified", "Modified (UTC)", "date"],
  ], "Your notice follows the base notice, which the SIL Open Font License requires in fonts derived from these outlines. Replace it only if you hold the copyright of the base design or drew every outline yourself; you can then change the license. Dates use YYYY-MM-DD. Shared links include these fields."],
];
// Author fields are absent from preset queries. The engine writes them only when set.
const metadataKeys = groups.at(-1)[1].map(([id]) => id);
const metadataDefaults = {copyright_mode: "append"};
const licenseKeys = ["license", "license_url"];

function element(tag, parent, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

for (const [title, fields, hint] of groups) {
  const group = element("details", form);
  if (title === "Author and metadata") group.id = "metadata";
  group.open = title === "Pen";
  element("summary", group, title);
  for (const [id, label, type] of fields) {
    const row = element("div", group);
    row.className = "control";
    element("label", row, label).htmlFor = id;
    const select = type && typeof type === "object" && !Array.isArray(type);
    const input = element(select ? "select" : "input", row);
    controls.set(id, input);
    input.id = input.name = id;
    if (select) {
      for (const [value, name] of Object.entries(type)) input.add(new Option(name, value));
    } else if (Array.isArray(type)) {
      input.type = "range";
      [input.min, input.max, input.step] = type;
      const out = element("output", row);
      out.htmlFor.add(id);
      row.insertBefore(out, input);
    } else {
      const [kind, max] = (type || "checkbox").split(":");
      input.type = kind === "date" || kind === "url" ? "text" : kind;
      if (kind === "number") Object.assign(input, {min: 0, max: 4294967295, step: 1});
      if (kind === "text") input.maxLength = Number(max || 48);
      if (kind === "url") Object.assign(input, {maxLength: 512, placeholder: "https://", inputMode: "url"});
      if (kind === "date") Object.assign(input, {maxLength: 20, placeholder: "YYYY-MM-DD"});
      if (metadataKeys.includes(id)) input.autocomplete = "off";
    }
  }
  if (hint) element("p", group, hint).className = "help";
}

// Paste or copy the author fields as one JSON object.
{
  const group = $("metadata");
  const row = element("div", group);
  row.className = "control json";
  element("label", row, "JSON").htmlFor = "metadata-json";
  const area = element("textarea", row);
  Object.assign(area, {id: "metadata-json", rows: 3, spellcheck: false,
    placeholder: '{"designer": "…", "version": "1.002"}'});
  const buttons = element("div", group);
  buttons.className = "row";
  group.append(group.querySelector(".help"));
  element("button", buttons, "Apply JSON").id = "metadata-apply";
  element("button", buttons, "Show as JSON").id = "metadata-show";
  for (const button of buttons.children) button.type = "button";
}

function baseValue(defaults, id) {
  return defaults.get(id) ?? metadataDefaults[id] ?? "";
}

function getMetadata() {
  const data = {};
  for (const id of metadataKeys) {
    const value = $(id).value;
    if (value !== baseValue(new Map(), id)) data[id] = value;
  }
  return data;
}

function setMetadata(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Expected a JSON object.");
  const unknown = Object.keys(data).filter(key => !metadataKeys.includes(key));
  if (unknown.length) throw new Error("Unknown metadata: " + unknown.join(", "));
  for (const id of metadataKeys) {
    const value = data[id] ?? baseValue(new Map(), id);
    $(id).value = String(value);
  }
  $("metadata").open = true;
  schedule(0);
}
window.InkFontGenerator = {metadataKeys, getMetadata, setMetadata};

for (const size of [20, 32, 46, 60]) {
  const row = element("div", $("waterfall"));
  element("span", row, size + " px");
  const sample = element("span", row, size > 32 ? "Bonjour, belle journée !" : "Bonjour, belle journée ! Paris · PARIS");
  sample.className = "sample";
  sample.style.fontSize = size + "px";
}
const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZàâäçéèêëîïôöùûüÿæœÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸÆŒ0123456789!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~«»‹›’‘“”€…·•°–—‐‑−×′″";
for (const ch of chars) element("span", $("glyphs"), ch).title = ch;
if (matchMedia("(max-width: 600px)").matches) $("size").value = 38;

// Use the same Seyès grid and red margin as the cursive player.
const palette = {
  paper: "rgba(110, 150, 195, .26)",
  paperStrong: "rgba(138, 133, 206, .45)",
  margin: "rgba(205, 79, 68, .68)",
};
function ruling(interline, baseline) {
  const canvas = $("ruling-paper");
  canvas.hidden = !$("seyes").checked;
  if (canvas.hidden || !interline) return;
  const scale = Math.min(2, devicePixelRatio);
  const height = paper.clientHeight;
  const style = getComputedStyle(paper);
  baseline += parseFloat(style.getPropertyValue("--pad"));
  // Avoid allocating an unbounded canvas for pasted text.
  if (height * scale > 8192) {
    canvas.hidden = true;
    return;
  }
  canvas.width = paper.clientWidth * scale;
  canvas.height = height * scale;
  drawPaper(canvas.getContext("2d"), "seyes", {
    left: 0, width: canvas.width, baseline: baseline * scale, interline: interline * scale,
    from: -baseline / interline, to: (height - baseline) / interline,
    margin: parseFloat(style.getPropertyValue("--margin")) * scale,
    thin: scale, thick: scale,
  });
}
new ResizeObserver(() => preview()).observe(paper);

function preview() {
  const size = Number($("size").value);
  $("pixels").value = size + " px";
  const height = Number($("x_height").value);
  const ascent = Number($("ascender").value);
  const descent = Number($("descender").value);
  const leading = $("seyes").checked ? 4 * height : ascent + descent;

  paper.style.setProperty("--size", size + "px");
  paper.style.setProperty("--leading", leading);
  ruling(size * height, size * (leading + ascent - descent) / 2);
  const set = $("sets").value;
  document.body.style.setProperty("--features", set === "normal" ? "normal" : '"' + set + '" 1');
}

function state() {
  const params = new URLSearchParams({v: "1", preset: preset.value});
  const defaults = presets.get(preset.value);
  const replace = $("copyright_mode").value === "replace";
  for (const [id, input] of controls) {
    if (licenseKeys.includes(id) && !replace) continue;
    const value = input.type === "checkbox" ? String(input.checked) : input.value;
    if (value !== baseValue(defaults, id) || (id === "capitals" && capitalOverride)) params.set(id, value);
  }
  return params.toString();
}

function refresh() {
  const school = $("school_forms").checked;
  const schoolFields = groups.find(([, fields]) => fields[0][0] === "hand")[1].slice(2);
  for (const [id] of schoolFields) {
    const dimension = ["upper_height", "lower_depth", "t_height", "d_height"].includes(id);
    $(id).parentNode.hidden = !school || (dimension && !$("ruling").checked);
  }
  for (const input of controls.values()) {
    if (input.type === "range") input.previousElementSibling.value = input.value;
  }
  $("capital-hint").hidden = capitals.value !== "word";
  for (const id of licenseKeys) $(id).parentNode.hidden = $("copyright_mode").value !== "replace";
  for (const option of $("sets").options) {
    option.disabled = option.value !== "normal" && !$("alternates").checked;
    if (option.disabled && option.selected) $("sets").value = "normal";
  }
  preview();
}

// Changing or resetting the preset keeps the author fields. Links set them all.
function restore(params) {
  const defaults = presets.get(preset.value);
  if (!params) params = new URLSearchParams(Object.entries(getMetadata()));
  for (const [id, input] of controls) {
    const value = params.get(id) ?? baseValue(defaults, id);
    if (input.type === "checkbox") input.checked = value === "true";
    else {
      input.value = value;
      if (input.selectedIndex === -1) input.value = baseValue(defaults, id);
    }
  }
  if (metadataKeys.some(id => params.has(id))) $("metadata").open = true;
  if (capitalOverride) capitals.value = capitalOverride;
  $("sets").value = "normal";
  schedule(0);
}

function fromLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  // A link may also carry the author fields as one JSON object.
  if (params.has("metadata")) {
    try {
      const data = JSON.parse(params.get("metadata"));
      for (const id of metadataKeys) if (data[id] != null) params.set(id, String(data[id]));
    } catch {
      status("Ignored invalid metadata JSON in the link.", true);
    }
    params.delete("metadata");
  }
  preset.value = presets.has(params.get("preset")) ? params.get("preset") : "ecole";
  // Older links used separate inclusion and school print switches.
  capitalOverride = null;
  if (params.get("v") !== "1") return restore();
  if (Array.from(capitals.options).some(option => option.value === params.get("capitals"))) {
    capitalOverride = params.get("capitals");
  } else if (params.get("ornate") === "false" || params.get("print_capitals") === "true") {
    capitalOverride = "plain";
  }
  restore(params);
}

let timer, pending, busy = false, revision = 0, current, fontBytes;
function status(message, error = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", error);
}

function schedule(delay) {
  refresh();
  clearTimeout(timer);
  pending = null;
  const id = ++revision;
  $("download").disabled = $("share").disabled = true;
  status("Building font…");
  timer = setTimeout(() => {
    pending = { id, query: state() };
    send();
  }, delay);
}

function send() {
  if (!pending || busy) return;
  busy = true;
  worker.postMessage(pending);
  pending = null;
}

worker.onmessage = async ({ data }) => {
  if (data.catalog) {
    const categories = ["French hands", "School models", "School aliases", "Stylistic presets"];
    const options = categories.map(label => Object.assign(element("optgroup", preset), {label}));
    for (const line of data.catalog.trim().split("\n")) {
      const [name, query] = line.split(" ");
      // Only offer labelled presets. Older school aliases fall back to École in fromLink.
      if (!Object.hasOwn(names, name)) continue;
      presets.set(name, new URLSearchParams(query));
      const n = presets.size;
      options[n <= 5 ? 0 : n <= 14 ? 1 : n <= 17 ? 2 : 3].append(new Option(names[name], name));
    }
    $("reset").disabled = preset.disabled = capitals.disabled = false;
    fromLink();
    window.addEventListener("hashchange", fromLink);
    return;
  }
  busy = false;
  send();
  if (data.id != null && data.id !== revision) return;
  if (data.error) return status(data.error, true);
  try {
    const next = new FontFace("InkPreview" + data.id, data.bytes);
    await next.load();
    if (data.id !== revision) return;
    document.fonts.add(next);
    document.body.style.setProperty("--face", next.family);
    if (current) document.fonts.delete(current);
    current = next;
    fontBytes = data.bytes;
    history.replaceState(null, "", "#" + state());
    $("download").disabled = $("share").disabled = false;
    status(Math.round(fontBytes.length / 1024) + " KB · Built locally in " + data.ms + " ms");
  } catch (error) {
    if (data.id === revision) status("Cannot preview this font. " + error.message, true);
  }
};
worker.onerror = () => status("The font engine stopped. Reload this page to try again.", true);
preset.onchange = () => restore();
capitals.onchange = () => {
  capitalOverride = capitals.value;
  schedule(0);
};
$("reset").onclick = () => {
  capitalOverride = null;
  restore();
};
form.onsubmit = event => event.preventDefault();
form.oninput = ({target}) => {
  if (!presets.size) return;
  if (target.id === "pressure_model") {
    const ranges = {monoline: [.55, .55], light: [.43, .70], pointed: [.04, .98]};
    [$("pressure_min").value, $("pressure_max").value] = ranges[target.value];
  }
  if (Number($("pressure_min").value) > Number($("pressure_max").value)) {
    $(target.id === "pressure_min" ? "pressure_max" : "pressure_min").value = target.value;
  }
  schedule(160);
};
for (const key of ["size", "seyes", "sets"]) $(key).oninput = preview;
$("metadata-json").oninput = event => event.stopPropagation();
$("metadata-apply").onclick = () => {
  try {
    setMetadata(JSON.parse($("metadata-json").value || "{}"));
  } catch (error) {
    status("Cannot apply the JSON. " + error.message, true);
  }
};
$("metadata-show").onclick = () => {
  $("metadata-json").value = JSON.stringify(getMetadata(), null, 2);
};
$("edit-label").onclick = () => $("specimen").focus();
$("share").onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    status("Link copied. It includes your font settings.");
  } catch {
    status("Copy the link from your address bar.");
  }
};
$("download").onclick = () => {
  const url = URL.createObjectURL(new Blob([fontBytes], {type: "font/ttf"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = ($("family").value.trim().replace(/[^\p{L}\p{N}_-]+/gu, "-") || "Ink") + ".ttf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};
