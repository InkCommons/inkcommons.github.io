// The initials generator: one lettrine at a time, rendered in a worker.
// The query string reads and writes letter, palette, seed and families.
import { LETTERS, PALETTES, FAMILIES, SEED_MAX, baseName, engine, familiesParam, parseFamilies, parseSeed } from "./lettrine.js";

const i18n = /** @type {any} */ (window).InkCommonsI18n;
const $ = id => document.getElementById(id);
const form = /** @type {HTMLFormElement} */ ($("controls"));
const letterSelect = /** @type {HTMLSelectElement} */ ($("letter"));
const seedInput = /** @type {HTMLInputElement} */ ($("seed"));
const image = /** @type {HTMLImageElement} */ ($("preview-image"));
const overlay = $("gesture-overlay");
const status = $("status");
const preview = $("preview");
const downloadSvg = /** @type {HTMLAnchorElement} */ ($("download-svg"));
const downloadInkml = /** @type {HTMLAnchorElement} */ ($("download-inkml"));
const shareLink = /** @type {HTMLAnchorElement} */ ($("share-link"));
const showGesture = /** @type {HTMLInputElement} */ ($("show-gesture"));
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

for (const letter of LETTERS) letterSelect.append(new Option(letter, letter));
const palettes = $("palettes");
for (const { id, colors } of PALETTES) {
  const label = document.createElement("label");
  label.className = "palette-option";
  label.innerHTML = `<input type="radio" name="palette" value="${id}"><span class="swatches" style="--a:${colors[0]};--b:${colors[1]};--c:${colors[2]}"></span><span></span>`;
  i18n.set(label.lastElementChild, "initials.palette." + id);
  palettes.append(label);
}

// The query overrides the defaults. Invalid values are ignored.
const query = new URLSearchParams(location.search);
const state = { letter: "B", palette: "azur", seed: 42, families: [true, true, true, true] };
const queried = query.get("letter")?.toUpperCase();
if (LETTERS.includes(queried)) state.letter = queried;
if (PALETTES.some(p => p.id === query.get("palette"))) state.palette = query.get("palette");
const seed = parseSeed(query.get("seed"));
if (seed !== null) state.seed = seed;
if (query.has("families")) state.families = parseFamilies(query.get("families")) ?? state.families;

function showState() {
  letterSelect.value = state.letter;
  /** @type {any} */ (form.elements).palette.value = state.palette;
  seedInput.value = String(state.seed);
  for (const box of /** @type {any} */ (form.elements).family) box.checked = state.families[FAMILIES.indexOf(box.value)];
}

function readState() {
  state.letter = letterSelect.value;
  state.palette = /** @type {any} */ (form.elements).palette.value;
  const typed = parseSeed(seedInput.value.trim());
  if (typed !== null) state.seed = typed;
  state.families = FAMILIES.map(name => [.../** @type {any} */ (form.elements).family].find(box => box.value === name).checked);
}

function link() {
  const params = new URLSearchParams({ letter: state.letter, palette: state.palette, seed: String(state.seed) });
  if (!state.families.every(Boolean)) params.set("families", familiesParam(state.families));
  return "?" + params;
}

const paletteName = id => i18n.t("initials.palette." + id);

const urls = [];
function blobUrl(text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  urls.push(url);
  // Keep the two current files and the image being replaced.
  while (urls.length > 4) URL.revokeObjectURL(urls.shift());
  return url;
}

// Draw the InkML trajectory in the letter's own frame, one stroke after the other.
function drawGesture(svg, inkml) {
  overlay.replaceChildren();
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const transform = doc.querySelector("#lettre > [transform]")?.getAttribute("transform");
  const ink = new DOMParser().parseFromString(inkml, "application/xml");
  const ns = "http://www.w3.org/2000/svg";
  const group = document.createElementNS(ns, "g");
  if (transform) group.setAttribute("transform", transform);
  const traces = [...ink.getElementsByTagNameNS("http://www.w3.org/2003/InkML", "trace")];
  traces.forEach((trace, index) => {
    const points = trace.textContent.trim().split(",").map(p => p.trim().split(/\s+/).slice(0, 2).join(","));
    const line = document.createElementNS(ns, "polyline");
    line.setAttribute("points", points.join(" "));
    line.setAttribute("pathLength", "1");
    line.style.setProperty("--i", String(index));
    group.append(line);
    const [x, y] = points[0].split(",");
    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("cx", x);
    dot.setAttribute("cy", y);
    dot.setAttribute("r", "2.6");
    dot.style.setProperty("--i", String(index));
    group.append(dot);
  });
  overlay.append(group);
  overlay.dataset.strokes = String(traces.length);
  overlay.classList.toggle("animate", !reduceMotion.matches);
}

const worker = engine();
let current = null;
let timer = 0;

async function render() {
  if (current) worker.cancel([current.id]);
  const params = { ...state, families: [...state.families] };
  const job = worker.render(params);
  current = job;
  preview.setAttribute("aria-busy", "true");
  i18n.set(status, () => i18n.t("initials.status.rendering"));
  // The address keeps no fragment: a fragment set before the load ends would scroll the page.
  history.replaceState(null, "", link() + (location.hash === "#generator" ? location.hash : ""));
  shareLink.href = link() + "#generator";
  const started = performance.now();
  let result;
  try {
    result = await job.promise;
  } catch (error) {
    if (current !== job) return;
    i18n.set(status, () => i18n.t("initials.status.error", { error: error.message }));
    preview.setAttribute("aria-busy", "false");
    return;
  }
  if (current !== job) return;
  const ms = Math.round(performance.now() - started);
  const name = baseName(params);
  const svgUrl = blobUrl(result.svg, "image/svg+xml");
  image.src = svgUrl;
  i18n.set(image, () => i18n.t("initials.alt", { letter: params.letter, palette: paletteName(params.palette), seed: params.seed }), "alt");
  drawGesture(result.svg, result.inkml);
  downloadSvg.href = svgUrl;
  downloadSvg.download = name + ".svg";
  downloadInkml.href = blobUrl(result.inkml, "application/inkml+xml");
  downloadInkml.download = name + ".inkml";
  for (const a of [downloadSvg, downloadInkml]) a.removeAttribute("aria-disabled");
  preview.dataset.master = result.master;
  preview.dataset.name = name;
  preview.setAttribute("aria-busy", "false");
  i18n.set(status, () => i18n.t("initials.status.done", {
    name, kb: i18n.number(Math.round(result.svg.length / 1024)), ms: i18n.number(ms),
  }));
}

function update() {
  readState();
  clearTimeout(timer);
  timer = setTimeout(render, 120);
}

form.addEventListener("input", update);
form.addEventListener("submit", event => event.preventDefault());
seedInput.addEventListener("blur", showState);
$("reseed").addEventListener("click", () => {
  state.seed = crypto.getRandomValues(new Uint32Array(1))[0] % (SEED_MAX + 1);
  seedInput.value = String(state.seed);
  update();
});
showGesture.addEventListener("change", () => overlay.toggleAttribute("hidden", !showGesture.checked));
$("copy-link").addEventListener("click", async () => {
  const button = $("copy-link");
  try {
    await navigator.clipboard.writeText(new URL(link() + "#generator", location.href).href);
    i18n.set(button, "initials.copied");
  } catch {
    i18n.set(button, "initials.copyFailed");
  }
  setTimeout(() => i18n.set(button, "initials.copy"), 2000);
});

showState();
render();
