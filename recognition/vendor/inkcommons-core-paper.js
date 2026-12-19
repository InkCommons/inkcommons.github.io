// Vendored from InkCommons/inkcommons-core (MIT), src/paper.ts at commit
// 2ef2523 (paper backgrounds, PR #12), with its types stripped by
// `bun build --no-bundle`; the code is unchanged. Source SHA-256:
// 1b20daecf184bb3dd42d89ce66ac9f183c125ed73c9aa0aff53ad5e83316eb14
// Update it from the core repo, never by hand (see recognition/paper.js).
export const PAPER_KINDS = ["blank", "squares", "ruled", "seyes", "dots"];
export const PAPER_SPACING_MM = { squares: 5, ruled: 8, seyes: 8, dots: 5 };
export const PAPER_MARGIN_STEPS = 4;
const UNITS_PER_MM = 96 / 25.4;
const MIN_SPACING = 2;
const MAX_SPACING = 1000;
const MAX_COORDINATE = 1e5;
export function standardPaper(kind, options = {}) {
  if (kind === "blank")
    return { kind };
  const mm = Number.isFinite(options.spacingMm) && options.spacingMm > 0 ? options.spacingMm : PAPER_SPACING_MM[kind];
  const spacing = Math.round(mm * UNITS_PER_MM * 1000) / 1000;
  const margin = options.margin && (kind === "ruled" || kind === "seyes") ? Math.round(PAPER_MARGIN_STEPS * spacing * 1000) / 1000 : undefined;
  return margin === undefined ? { kind, spacing } : { kind, spacing, margin };
}
export function standardPapers(options = {}) {
  return PAPER_KINDS.map((kind) => standardPaper(kind, { margin: options.margin ?? true }));
}
export function normalizePaper(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return;
  const { kind, spacing, margin } = value;
  if (typeof kind !== "string" || !PAPER_KINDS.includes(kind))
    return;
  const paper = { kind };
  if (kind === "blank")
    return paper;
  paper.spacing = typeof spacing === "number" && Number.isFinite(spacing) && spacing >= MIN_SPACING && spacing <= MAX_SPACING ? spacing : standardPaper(paper.kind).spacing;
  if (typeof margin === "number" && Number.isFinite(margin) && Math.abs(margin) <= MAX_COORDINATE)
    paper.margin = margin;
  return paper;
}
export function samePaper(a, b) {
  const x = normalizePaper(a), y = normalizePaper(b);
  if (!x || !y)
    return !x && !y;
  return x.kind === y.kind && x.spacing === y.spacing && x.margin === y.margin;
}
export function paperSpacingMm(paper) {
  const p = normalizePaper(paper);
  return p?.spacing === undefined ? undefined : Math.round(p.spacing / UNITS_PER_MM * 10) / 10;
}
export const PAPER_COLOURS = {
  squares: "#c8d0da",
  ruled: "#a9bedb",
  seyesMinor: "#c5d2ec",
  seyesMajor: "#8f9bd3",
  dot: "#98a4b3",
  margin: "#e0848c"
};
const n = (v) => String(Math.round(v * 1000) / 1000);
export function paperSvg(paper, box, options = {}) {
  const p = normalizePaper(paper);
  if (!p || p.kind === "blank" || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0)
    return "";
  const id = options.id && /^[A-Za-z][\w-]*$/.test(options.id) ? options.id : "ic-paper";
  const s = p.spacing;
  const line = (d, colour, width, cls) => `<path class="${cls}" d="${d}" fill="none" stroke="${colour}" stroke-width="${n(width)}"/>`;
  let tile;
  switch (p.kind) {
    case "squares":
      tile = line(`M${n(s)} 0H0V${n(s)}`, PAPER_COLOURS.squares, 0.5, "ic-paper-line");
      break;
    case "ruled":
      tile = line(`M0 0H${n(s)}M0 ${n(s)}H${n(s)}`, PAPER_COLOURS.ruled, 0.6, "ic-paper-line");
      break;
    case "seyes": {
      const q = s / 4;
      tile = line(`M0 ${n(q)}H${n(s)}M0 ${n(2 * q)}H${n(s)}M0 ${n(3 * q)}H${n(s)}`, PAPER_COLOURS.seyesMinor, 0.4, "ic-paper-line") + line(`M0 0H${n(s)}M0 ${n(s)}H${n(s)}M0 0V${n(s)}M${n(s)} 0V${n(s)}`, PAPER_COLOURS.seyesMajor, 0.6, "ic-paper-major");
      break;
    }
    case "dots": {
      const r = n(Math.min(1.2, Math.max(0.6, s / 20)));
      const corners = [[0, 0], [s, 0], [0, s], [s, s]];
      tile = corners.map(([x, y]) => `<circle class="ic-paper-dot" cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${PAPER_COLOURS.dot}"/>`).join("");
      break;
    }
  }
  const { x, y, width, height } = box;
  const margin = p.margin !== undefined && p.margin >= x && p.margin <= x + width ? line(`M${n(p.margin)} ${n(y)}V${n(y + height)}`, PAPER_COLOURS.margin, 0.8, "ic-paper-margin") : "";
  return `<g class="ic-paper" data-paper="${p.kind}" pointer-events="none">` + `<defs><pattern id="${id}" x="0" y="0" width="${n(s)}" height="${n(s)}" patternUnits="userSpaceOnUse">${tile}</pattern></defs>` + `<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" fill="url(#${id})"/>${margin}</g>`;
}
