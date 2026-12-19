// Notebook atlas: every ruling of the InkCommons Core catalogue, drawn from
// its descriptor (recognition/vendor/inkcommons-core-rulings.js). The same
// descriptors feed the pads' Paper picker and the catalogue docs, so the
// three never diverge. No external calls: the PDF is written in the browser
// and the cursive font is built by the site's own engine.
import * as R from "../recognition/vendor/inkcommons-core-rulings.js";
import { rulingPicker } from "../recognition/ruling-picker.js";
import { HEIGHT, PLACES, WIDTH, project } from "./map.mjs";

const { t, set, text } = window.InkCommonsI18n;
const lang = () => (document.documentElement.lang === "fr" ? "fr" : "en");
const $ = selector => document.querySelector(selector);
const el = (tag, attributes = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    if (name === "text") node.textContent = value;
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children);
  return node;
};
const mm = value => new Intl.NumberFormat(lang(), { maximumFractionDigits: 2 }).format(value);
const local = text => text[lang()];
const theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
const SVG = "http://www.w3.org/2000/svg";
const url = id => `?r=${encodeURIComponent(id)}`;
const SITE = "inkcommons.github.io/papers/";

/** An inline SVG of a ruling over w × h mm at `scale` px per mm. */
function preview(ruling, w, h, scale, options = {}) {
  const width = Math.round(w * scale), height = Math.round(h * scale);
  const markup = R.rulingSvg(ruling, { x: 0, y: 0, width, height }, { pxPerMm: scale, background: true, origin: { x: 0, y: (options.top ?? 4) * scale }, theme: options.theme ?? theme(), ...options.style });
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", width);
  svg.setAttribute("height", height);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.innerHTML = markup + (options.extra ?? "");
  return svg;
}

function card(ruling) {
  const link = el("a", { class: "card", href: url(ruling.id) });
  link.append(preview(ruling, 42, 22, 4, { style: { margin: false } }), el("strong", { text: local(ruling.names) }), el("span", { text: local(ruling.level) }));
  return link;
}

// ——— Ways in ———

function regions() {
  const groups = R.rulingGroups();
  // A hand-drawn world map (world.svg, decorative) with HTML links over it.
  // The dots use the map's own projection (map.mjs); regions that belong to no
  // country are listed in a strip under the map.
  const placed = groups.filter(({ region }) => PLACES[region.id]);
  const unplaced = groups.filter(({ region }) => !PLACES[region.id]);
  const marker = id => (id === "INT" ? "★" : "✎");
  const dot = ({ region }) => {
    const { at, label: [dx, dy] } = PLACES[region.id];
    const [x, y] = project(...at);
    const leader = Math.hypot(dx, dy) > 18;
    return el("a", { href: `#region-${region.id}`, style: `left:${((x / WIDTH) * 100).toFixed(2)}%;top:${((y / HEIGHT) * 100).toFixed(2)}%`, title: local(region.names), "aria-label": local(region.names), "data-region": region.id },
      leader ? el("span", { class: "leader", "aria-hidden": "true", style: `width:${(Math.hypot(dx, dy) - 8).toFixed(1)}px;transform:rotate(${Math.atan2(dy, dx).toFixed(3)}rad)` }) : "",
      el("span", { class: "dot", "aria-hidden": "true" }),
      el("span", { class: "code", "aria-hidden": "true", style: `--dx:${dx}px;--dy:${dy}px`, text: region.id }));
  };
  const map = $("#region-map");
  map.replaceChildren(
    el("div", { class: "map-frame", role: "group", "aria-label": t("papers.mapLabel"), style: `aspect-ratio:${WIDTH} / ${HEIGHT}` },
      el("div", { class: "map-land", "aria-hidden": "true" }), ...placed.map(dot)),
    unplaced.length ? el("div", { class: "map-legend" },
      el("span", { class: "map-legend-title", id: "map-legend-title", text: t("papers.offMap") }),
      el("ul", { "aria-labelledby": "map-legend-title" }, ...unplaced.map(({ region }) => el("li", {},
        el("a", { href: `#region-${region.id}`, "data-region": region.id }, el("span", { class: "marker", "aria-hidden": "true", text: marker(region.id) }), local(region.names)))))) : "");
  $("#regions").replaceChildren(...groups.map(({ region, rulings }) => el("section", { id: `region-${region.id}`, class: "group" },
    el("h3", { text: local(region.names) }),
    el("div", { class: "cards" }, ...rulings.map(card)))));
}

function scripts() {
  const order = ["latin", "cyrillic", "devanagari", "arabic", "cjk", "any"];
  $("#scripts").replaceChildren(...order.map(script => {
    const rulings = R.RULINGS.filter(r => r.script === script);
    const section = el("section", { class: "group" }, el("h3", { text: local(R.SCRIPT_NAMES[script]) }));
    section.append(rulings.length
      ? el("ul", { class: "chips" }, ...rulings.map(r => el("li", {}, el("a", { href: url(r.id), text: local(r.names) }))))
      : el("p", { class: "note", text: t("papers.later") }));
    return section;
  }));
}

function timelines() {
  const progressions = new Map();
  for (const r of R.RULINGS) if (r.progression) {
    if (!progressions.has(r.progression.id)) progressions.set(r.progression.id, []);
    progressions.get(r.progression.id).push(r);
  }
  $("#timelines").replaceChildren(...[...progressions].map(([id, rulings]) => {
    rulings.sort((a, b) => a.progression.step - b.progression.step);
    const region = R.REGIONS.find(g => g.id === rulings[0].region);
    return el("section", { class: "timeline" },
      el("h3", { text: `${local(region.names)}${id.includes("-") ? ` · ${t("papers.track." + id.split("-").slice(1).join("-"))}` : ""}` }),
      el("ol", {}, ...rulings.map(r => el("li", {},
        el("a", { href: url(r.id) }, preview(r, 24, 16, 3), el("strong", { text: local(r.variant ?? r.names) }),
          el("span", { text: r.level.ages ? t("papers.ages", { from: r.level.ages[0], to: r.level.ages[1] }) : local(r.level) }))))));
  }));
}

// ——— Comparison ———

function fillSelect(select, value) {
  select.replaceChildren(...R.rulingGroups().map(({ region, rulings }) =>
    el("optgroup", { label: local(region.names) }, ...rulings.map(r => el("option", { value: r.id, text: local(r.names) })))));
  select.value = value;
}

function comparePair() {
  const scale = R.PX_PER_MM;
  const [a, b] = [$("#compare-a").value, $("#compare-b").value].map(R.getRuling);
  $("#compare-pair").replaceChildren(...[a, b].map(r => el("figure", {},
    preview(r, 60, 50, scale, { extra: scaleBar(scale, 50) }),
    el("figcaption", { text: `${local(r.names)} · ${t("papers.period", { mm: mm(r.period) })}` }))));
}

/** A 1 cm scale bar in the lower left corner, `height` mm high sheet. */
function scaleBar(scale, height) {
  const x = 4 * scale, y = (height - 3) * scale, w = 10 * scale;
  return `<g class="scale-bar"><rect x="${x - 2}" y="${y - 14}" width="${w + 4}" height="${18}" rx="2"/><path d="M${x} ${y}h${w}M${x} ${y - 4}v4M${x + w} ${y - 4}v4"/><text x="${x + w / 2}" y="${y - 6}">1 cm</text></g>`;
}

// The cursive font, built by the site's font engine in a worker.
let font = null;
let fontRequest = null;
function cursiveFont() {
  fontRequest ??= new Promise((resolve, reject) => {
    const worker = new Worker("../cursive/fonts/worker.js?v=capitals1");
    worker.onmessage = async ({ data }) => {
      if (data.error) return reject(new Error(data.error));
      if (data.catalog) {
        const presets = new Map(data.catalog.trim().split("\n").map(line => line.split(" ")));
        worker.postMessage({ id: 1, query: presets.get("ecole") ?? [...presets.values()][0] });
        return;
      }
      const face = new FontFace("InkAtlasCursive", data.bytes);
      await face.load();
      document.fonts.add(face);
      // The lowercase height of the face, as a fraction of its size.
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.font = "100px InkAtlasCursive";
      const x = ctx.measureText("x").actualBoundingBoxAscent / 100;
      worker.terminate();
      resolve(font = { family: "InkAtlasCursive", x: x > 0.05 ? x : 0.3 });
    };
    worker.onerror = () => reject(new Error("font engine"));
  });
  return fontRequest;
}

const WORD_RULINGS = ["fr-seyes-3", "fr-seyes-2", "de-lineatur-1", "it-rigatura-a", "es-pauta-3.5", "us-primary-5-8", "us-wide-ruled", "gb-handwriting-15", "in-four-line", "int-sky-grass-earth"];

const measure = document.createElement("canvas").getContext("2d");
async function wordStrip() {
  const word = $("#word").value.trim() || t("papers.defaultWord");
  const status = $("#word-status");
  if (!font) set(status, "papers.fontBuilding");
  try { await cursiveFont(); } catch { set(status, "papers.fontFailed"); return; }
  set(status, "");
  const scale = R.PX_PER_MM * 1.25;
  $("#word-strip").replaceChildren(...WORD_RULINGS.map(R.getRuling).filter(r => r?.zones && r.script === "latin").map(r => {
    const z = r.zones;
    const h = Math.max(24, z.ascender + z.descender + 8);
    const top = 4 + z.ascender - z.baseline;
    const baseline = (top + z.baseline) * scale;
    const size = (z.xHeight * scale) / font.x;
    const text = `<text x="${8 * scale}" y="${baseline.toFixed(2)}" font-family="${font.family}" font-size="${size.toFixed(2)}" class="model">${word.replace(/[<&>"]/g, c => `&#${c.charCodeAt(0)};`)}</text>`;
    measure.font = `${size}px ${font.family}`;
    const width = Math.max(90, 16 + measure.measureText(word).width / scale);
    return el("figure", {}, preview(r, width, h, scale, { top, extra: text, style: { margin: false } }), el("figcaption", {}, el("a", { href: url(r.id), text: local(r.names) })));
  }));
}

// ——— One ruling ———

function dimensions(r) {
  const rows = [
    [t("papers.dim.period"), `${mm(r.period)} mm`],
  ];
  if (r.lines.length) rows.push([t("papers.dim.lines"), [...r.lines].sort((a, b) => a.y - b.y).map(l => `${t("papers.role." + l.role)} ${mm(l.y)} mm${l.dash ? ` (${t("papers.dotted")})` : ""}`).join(", ")]);
  if (r.cells) {
    const c = r.cells;
    const parts = [t("papers.cellSize", { w: mm(c.width), h: mm(c.height) })];
    if (c.guides?.length) parts.push(c.guides.map(g => t("papers.cellGuide." + g)).join(", "));
    if (c.ruby) parts.push(t("papers.cellRuby", { mm: mm(c.ruby) }));
    if (c.count) parts.push(t("papers.cellCount", { x: c.count[0], y: c.count[1] }));
    rows.push([t("papers.dim.cells"), parts.join(" · ")]);
  }
  if (r.writing === "vertical") rows.push([t("papers.dim.writing"), t("papers.vertical")]);
  for (const v of r.verticals ?? []) rows.push([t("papers.dim.verticals"), t("papers.every", { mm: mm(v.spacing) })]);
  for (const s of r.slant ?? []) rows.push([t("papers.dim.slant"), t("papers.slant", { angle: s.angle, mm: mm(s.spacing) })]);
  for (const b of r.bands ?? []) rows.push([t("papers.dim.band"), `${mm(b.from)}–${mm(b.to)} mm`]);
  if (r.margin) rows.push([t("papers.dim.margin"), t(r.margin.side === "start" ? "papers.marginStart" : "papers.marginEnd", { mm: mm(r.margin.distance) }) + (r.margin.opposite ? ` · ${t("papers.marginOpposite", { mm: mm(r.margin.opposite) })}` : "")]);
  if (r.zones) {
    const z = r.zones;
    const unit = z.unit ? ` (${t("papers.units", { x: z.unit.xHeight, a: z.unit.ascender, d: z.unit.descender, unit: local(z.unit.name) })})` : "";
    rows.push([t("papers.dim.zones"), t("papers.zones", { x: mm(z.xHeight), a: mm(z.ascender), d: mm(z.descender) }) + unit]);
  }
  rows.push([t("papers.dim.page"), t("papers.page", { top: mm(r.layout.top), bottom: mm(r.layout.bottom) }) + (r.layout.side ? `, ${t("papers.pageSide", { mm: mm(r.layout.side) })}` : "") + (r.layout.orientation === "landscape" ? `, ${t("papers.pdf.landscape").toLowerCase()}` : "") + (r.layout.note ? `. ${local(r.layout.note)}` : "")]);
  rows.push([t("papers.dim.approximate"), r.approximate?.length ? r.approximate.map(a => text("papers.approx." + a, a)).join("; ") : t("papers.no")]);
  return el("div", { class: "table-wrap" }, el("table", {}, el("tbody", {}, ...rows.map(([k, v]) => el("tr", {}, el("th", { scope: "row", text: k }), el("td", { text: v }))))));
}

/** The ruling with its zones shaded and labelled: where lowercase, ascenders and descenders sit. */
function zoneDiagram(r) {
  const z = r.zones;
  if (!z) return el("p", { class: "note", text: t(r.cells ? "papers.noZonesCells" : "papers.noZones") });
  const scale = Math.min(10, 150 / (z.ascender + z.descender + 6));
  const top = 3 + z.ascender - z.baseline;
  const b = (top + z.baseline) * scale, w = 70 * scale;
  const band = (from, to, cls, label, sample) => `<rect class="zone ${cls}" x="${4 * scale}" y="${from}" width="${30 * scale}" height="${to - from}"/><text class="zone-label" x="${36 * scale}" y="${(from + to) / 2 + 5}">${label}</text><text class="zone-sample" x="${19 * scale}" y="${(from + to) / 2 + 6}">${sample}</text>`;
  const extra = band(b - z.ascender * scale, b - z.xHeight * scale, "ascender", t("papers.zone.ascender"), "l b h") +
    band(b - z.xHeight * scale, b, "x", t("papers.zone.x"), "a c e") +
    band(b, b + z.descender * scale, "descender", t("papers.zone.descender"), "g p y") +
    `<path class="baseline-mark" d="M0 ${b}H${w}"/>`;
  return preview(r, 70, z.ascender + z.descender + 6, scale, { top, extra, style: { margin: false } });
}

// Ruling page settings shared by the pad and the PDF: slant and tracing model.
const page = { slant: null, model: "" };
const escapeXml = text => text.replace(/[<&>"]/g, c => `&#${c.charCodeAt(0)};`);

/** SVG text for a tracing model on each writing line of a w × h mm sheet (top: the period's offset). */
function modelText(r, w, h, scale, top = 4) {
  if (!page.model || !font || !r.zones || r.script !== "latin") return "";
  const size = (r.zones.xHeight * scale) / font.x;
  return R.rulingRows(r, { x: 0, y: 0, width: w, height: h }, { y: top })
    .map(row => `<text class="trace" x="${(6 * scale).toFixed(1)}" y="${(row.baseline * scale).toFixed(2)}" font-family="${font.family}" font-size="${size.toFixed(2)}">${escapeXml(page.model)}</text>`).join("");
}

/**
 * The tracing model as a 1-bit picture for the PDF: the cursive font at
 * 300 dpi, sized to the ruling's x-height, cropped to the text.
 */
function traceMask(r, maxWidthMm) {
  const dpmm = 300 / 25.4;
  const z = r.zones;
  const above = z.ascender * 1.3, below = z.descender * 1.3;
  const size = (z.xHeight * dpmm) / font.x;
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  ctx.font = `${size}px ${font.family}`;
  const width = Math.max(8, Math.min(Math.ceil(ctx.measureText(page.model).width + 4 * dpmm), Math.floor(maxWidthMm * dpmm)));
  const height = Math.ceil((above + below) * dpmm);
  ctx.canvas.width = width; ctx.canvas.height = height;
  ctx.font = `${size}px ${font.family}`;
  ctx.fillText(page.model, 0, above * dpmm);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const stride = Math.ceil(width / 8), bits = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y * width + x) * 4 + 3] > 96) bits[y * stride + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return { width, height, bits, widthMm: width / dpmm, heightMm: height / dpmm, baseline: above };
}

function pageTools(r, redraw) {
  const tools = el("div", { class: "try-tools" });
  if (r.slant?.length) {
    const slant = el("input", { type: "range", min: "45", max: "90", step: "1", value: String(page.slant ?? r.slant[0].angle), id: "try-slant" });
    const shown = el("output", { for: "try-slant", text: `${slant.value}°` });
    slant.addEventListener("input", () => { page.slant = Number(slant.value); shown.textContent = `${slant.value}°`; redraw(); });
    tools.append(el("label", { for: "try-slant", text: t("papers.slantLabel") }), slant, shown);
  }
  if (r.zones && r.script === "latin") {
    const model = el("input", { id: "try-model", maxlength: "40", autocomplete: "off", spellcheck: "false", placeholder: t("papers.modelPlaceholder") });
    model.value = page.model;
    let timer;
    model.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        page.model = model.value.trim();
        if (page.model) { try { await cursiveFont(); } catch { /* No model without the font. */ } }
        redraw();
      }, 200);
    });
    tools.append(el("label", { for: "try-model", text: t("papers.model") }), model);
  }
  return tools;
}

function pad(r) {
  const wrap = el("div", { class: "try" });
  const sheet = el("div", { class: "try-sheet" });
  const canvas = el("canvas", { "aria-label": t("papers.padLabel"), role: "img" });
  const size = el("input", { type: "range", min: "2", max: "12", step: "0.5", value: String(Math.min(8, Math.max(3, 3 * R.PX_PER_MM / (r.zones?.xHeight ?? r.period) * 2))), id: "try-size" });
  const clear = el("button", { type: "button", class: "button-small", text: t("papers.clear") });
  wrap.append(el("div", { class: "try-tools" }, el("label", { for: "try-size", text: t("papers.size") }), size, clear), pageTools(r, () => draw()), sheet);
  const strokes = [];
  let current = null;
  function draw() {
    const width = sheet.clientWidth, height = 260;
    const scale = Number(size.value);
    sheet.querySelector("svg")?.remove();
    sheet.prepend(preview(r, width / scale, height / scale, scale, { style: { slant: page.slant ?? undefined }, extra: modelText(r, width / scale, height / scale, scale) }));
    const ratio = devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    canvas.style.width = width + "px"; canvas.style.height = height + "px";
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#221f1c";
    for (const s of strokes) { ctx.beginPath(); s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
  }
  canvas.addEventListener("pointerdown", event => {
    canvas.setPointerCapture(event.pointerId);
    current = [[event.offsetX, event.offsetY]];
    strokes.push(current);
  });
  canvas.addEventListener("pointermove", event => {
    if (!current) return;
    for (const e of event.getCoalescedEvents?.() ?? [event]) current.push([e.offsetX, e.offsetY]);
    draw();
  });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => { current = null; });
  clear.addEventListener("click", () => { strokes.length = 0; draw(); });
  size.addEventListener("input", draw);
  sheet.append(canvas);
  new ResizeObserver(draw).observe(sheet);
  window.addEventListener("inkcommons-theme", draw);
  return wrap;
}

// ——— PDF ———

function pdfForm(r) {
  const family = R.rulingFamily(r.family);
  const form = el("form", { class: "pdf", id: "pdf" });
  const field = (label, control) => el("label", {}, el("span", { text: label }), control);
  const select = (name, options, value) => {
    const s = el("select", { name });
    s.append(...options.map(([v, label]) => el("option", { value: v, text: label })));
    s.value = value;
    return s;
  };
  const check = (name, label, checked = false) => el("label", { class: "check" }, el("input", { type: "checkbox", name, checked }), el("span", { text: label }));
  const number = (name, value, min, max, step = 1) => el("input", { type: "number", name, value: String(value), min: String(min), max: String(max), step: String(step) });
  form.append(
    el("div", { class: "pdf-grid" },
      family.length > 1 ? field(t("papers.pdf.variant"), select("variant", family.map(f => [f.id, local(f.variant ?? f.names)]), r.id)) : "",
      field(t("papers.pdf.page"), select("page", [["A4", "A4"], ["A5", "A5"], ["Letter", "US Letter"], ["Legal", "US Legal"]], r.region === "US" ? "Letter" : "A4")),
      field(t("papers.pdf.orientation"), select("orientation", [["portrait", t("papers.pdf.portrait")], ["landscape", t("papers.pdf.landscape")]], r.layout.orientation ?? "portrait")),
      field(t("papers.pdf.palette"), select("palette", R.PALETTE_IDS.map(p => [p, t("papers.palette." + p)]), "colour")),
      field(t("papers.pdf.pages"), number("pages", 1, 1, 200)),
      r.margin ? field(t("papers.pdf.marginSide"), select("marginSide", [["default", t("papers.pdf.marginDefault")], ["left", t("papers.pdf.left")], ["right", t("papers.pdf.right")], ["none", t("papers.pdf.none")]], "default")) : "",
      r.margin ? field(t("papers.pdf.marginWidth"), number("marginWidth", r.margin.distance, 0, 80, 0.5)) : "",
      field(t("papers.pdf.model"), select("model", [["", t("papers.pdf.noModel")], ...R.RULINGS.filter(x => x.script === r.script || x.script === "any").map(x => [x.id, local(x.names)])], "")),
    ),
    el("div", { class: "pdf-checks" },
      r.margin ? check("mirror", t("papers.pdf.mirror")) : "",
      r.zones ? check("alternate", t("papers.pdf.alternate")) : "",
      r.zones ? check("thick", t("papers.pdf.thick")) : "",
      check("scaleBar", t("papers.pdf.scaleBar")),
      check("footer", t("papers.pdf.footer")),
      check("footerUrl", t("papers.pdf.footerUrl")),
    ),
    r.zones && r.script === "latin" ? el("p", { class: "note", text: t("papers.pdf.traceNote") }) : "",
    el("p", { class: "note", text: t("papers.pdf.note") }),
    el("div", { class: "pdf-actions" },
      el("button", { type: "submit", class: "button primary", name: "download", text: t("papers.pdf.download") }),
      el("button", { type: "button", class: "button-small", name: "print", text: t("papers.pdf.print") })),
  );
  const build = () => {
    const data = new FormData(form);
    const chosen = R.getRuling(data.get("variant") ?? r.id) ?? r;
    const side = data.get("marginSide");
    const margin = side === "none" ? false : { ...(side && side !== "default" ? { side } : {}), ...(data.get("marginWidth") ? { distance: Number(data.get("marginWidth")) } : {}) };
    const model = R.getRuling(data.get("model") ?? "");
    const name = local(chosen.names);
    const footer = data.get("footer") ? (data.get("footerUrl") ? `${name} · ${SITE}` : name) : data.get("footerUrl") ? SITE : false;
    const options = {
      page: data.get("page"), orientation: data.get("orientation"), palette: data.get("palette"),
      pages: Math.max(1, Math.min(200, Number(data.get("pages")) || 1)),
      margin, mirror: !!data.get("mirror"), scaleBar: !!data.get("scaleBar"), footer,
      dys: { alternate: !!data.get("alternate"), thickBaseline: !!data.get("thick") },
      title: name,
      ...(page.slant ? { slant: page.slant } : {}),
      ...(page.model && font && chosen.zones && chosen.script === "latin" ? { trace: traceMask(chosen, 170) } : {}),
      ...(model ? { sections: [{ ruling: model, height: 2 * model.period }, { ruling: chosen }] } : {}),
    };
    const blob = new Blob([R.rulingPdf(chosen, options)], { type: "application/pdf" });
    return { blob, file: `${chosen.id}-${options.page.toLowerCase()}${options.orientation === "landscape" ? "-landscape" : ""}.pdf` };
  };
  // A variant keeps its own margin width.
  form.elements.variant?.addEventListener("change", () => {
    const v = R.getRuling(form.elements.variant.value);
    if (v?.margin && form.elements.marginWidth) form.elements.marginWidth.value = String(v.margin.distance);
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const { blob, file } = build();
    const link = el("a", { href: URL.createObjectURL(blob), download: file });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  });
  form.elements.print.addEventListener("click", () => {
    const { blob } = build();
    const address = URL.createObjectURL(blob);
    window.open(address, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(address), 120_000);
  });
  return form;
}

function showRuling(r) {
  const section = $("#ruling");
  const z = r.zones;
  const native = r.names.native && r.names.native !== local(r.names) ? el("p", { class: "native", lang: r.names.nativeLang ?? "", dir: "auto", text: r.names.native }) : "";
  const region = R.REGIONS.find(g => g.id === r.region);
  const demo = el("a", { class: "button primary", href: `../recognition/demo/?paper=${encodeURIComponent(r.id)}`, text: t("papers.useInDemo") });
  const other = rulingPicker({ value: r.id, common: [], expanded: true, onChange: id => { location.search = url(id); } });
  other.id = "other-ruling";
  section.replaceChildren(
    el("p", { class: "ruling-nav" }, el("a", { class: "back", href: "./", text: t("papers.back") }), el("label", { for: "other-ruling", text: t("papers.other") }), other),
    el("h2", { id: "ruling-name", text: local(r.names) }), native,
    el("p", { class: "facts", text: [local(region.names), local(r.level), local(R.SCRIPT_NAMES[r.script])].join(" · ") }),
    el("p", { class: "lead", text: local(r.description) }),
    el("div", { class: "renders" },
      ...["light", "dark"].map(th => el("figure", {}, preview(r, 70, 45, R.PX_PER_MM, { theme: th, extra: scaleBar(R.PX_PER_MM, 45) }), el("figcaption", { text: t("papers.theme." + th) })))),
    el("p", { class: "note", text: t("papers.realSize") }),
    el("h3", { text: t("papers.dimensions") }), dimensions(r),
    el("h3", { text: t("papers.zonesTitle") }), zoneDiagram(r),
    r.history ? el("h3", { text: t("papers.history") }) : "", r.history ? el("p", { text: local(r.history) }) : "",
    el("h3", { text: t("papers.try") }), pad(r),
    el("p", { class: "actions" }, demo),
    el("h3", { id: "print", text: t("papers.pdf.title") }), pdfForm(r),
    el("h3", { text: t("papers.sources") }),
    el("ul", { class: "source-list" }, ...r.sources.map(s => el("li", {}, s.url ? el("a", { href: s.url, rel: "noreferrer", text: s.title }) : s.title,
      s.product ? el("span", { class: "product", text: ` (${t("papers.productSheet")})` }) : "", s.note && lang() === "en" ? ` ${s.note}` : ""))),
  );
  section.hidden = false;
  $("#catalogue").hidden = true;
  document.title = `${local(r.names)} · ${t("papers.h1")} · InkCommons`;
}

function render() {
  const id = new URLSearchParams(location.search).get("r");
  const ruling = id && R.getRuling(id);
  if (ruling) { showRuling(ruling); return; }
  $("#ruling").hidden = true;
  $("#catalogue").hidden = false;
  document.title = `${t("papers.h1")} · InkCommons`;
  regions(); scripts(); timelines();
  if (!$("#compare-a").options.length) {
    fillSelect($("#compare-a"), "fr-seyes-2");
    fillSelect($("#compare-b"), "us-wide-ruled");
  } else {
    const [a, b] = [$("#compare-a").value, $("#compare-b").value];
    fillSelect($("#compare-a"), a); fillSelect($("#compare-b"), b);
  }
  comparePair();
  if (!$("#word").value) $("#word").placeholder = t("papers.defaultWord");
  wordStrip();
}

$("#compare-a").addEventListener("change", comparePair);
$("#compare-b").addEventListener("change", comparePair);
let typing;
$("#word").addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(wordStrip, 250); });
window.addEventListener("inkcommons-language", render);
window.addEventListener("inkcommons-theme", () => { if ($("#ruling").hidden) render(); });
render();
