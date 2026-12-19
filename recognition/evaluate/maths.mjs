// The "Math formulas" set of the evaluate page: prompts drawn from the
// Evaluate page's own maths list (math-eval-prompts.js, generated in
// InkCommons Recognition from data/prompts/math-eval-v1.toml, CC0), read by
// the separate maths model (the demo's Formula type, M8.11), scored on
// normalised LaTeX tokens. The list is never a test or dev list: its
// contributions go to the split eval-extra (docs/data/math-capture.md there).
import { list, prompts } from "./math-eval-prompts.js";

export { list };
export const MATHS = "maths";
/** Topics in list order. */
export const topics = [...new Set(prompts.map(p => p.topic))];

// Mulberry32 and a Fisher–Yates shuffle, as in ../draw.js, so a seed draws
// the same formulas in every browser. Kept here so a cached draw.js never
// lacks them.
function generator(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Draw `count` distinct formulas: a seeded shuffle of the list, then the first
 * ones. Each item has the shape of a text pool prompt, read as a formula.
 */
export function drawMaths({ count, seed }) {
  if (count > prompts.length) throw new RangeError("Unsupported run size");
  return shuffle(prompts, generator(seed)).slice(0, count).map(p => ({
    id: p.id, text: p.latex, mathml: p.mathml, category: p.topic, outputType: "formula", language: "und",
  }));
}

/** How many formulas the list offers. */
export const offeredMaths = () => prompts.length;

/** Normalised LaTeX tokens: the canonical form separates tokens by spaces. */
export function tokens(latex) {
  return (latex ?? "").normalize("NFC").trim().split(/\s+/u).filter(Boolean);
}

// Levenshtein distance over tokens.
function distance(x, y) {
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[y.length];
}

// The preview model reads about one formula in ten exactly (M8.11): the
// score is low below either bar, as for text, so the ways to help open.
export const mathsThreshold = { exact: 0.7, ter: 0.1 };

/**
 * items: [{ truth, reading }] of LaTeX. Exact means the same token sequence;
 * the token error rate (TER) is the total token edit distance over the total
 * number of truth tokens, the maths analogue of the character error rate.
 */
export function scoreMaths(items) {
  let exact = 0, errors = 0, length = 0;
  const rows = items.map(({ truth, reading }) => {
    const t = tokens(truth), r = tokens(reading);
    const edits = distance(r, t);
    exact += edits === 0;
    errors += edits;
    length += t.length;
    return { truth: t.join(" "), reading: r.join(" "), edits, exact: edits === 0 };
  });
  const count = items.length;
  const cer = length ? errors / length : 0;
  const low = count > 0 && (exact / count < mathsThreshold.exact || cer > mathsThreshold.ter);
  // `cer` holds the token error rate, so the page's run code stays shared.
  return { count, exact, cer, low, rows };
}

// Keep only MathML elements with the module's own attributes, as the demo
// does, so a reading can never add script, links or styles to the page.
// Relations show as in French classrooms: ⩽ and ⩾ (one bar), never ≦ ≧.
const MATHML = "http://www.w3.org/1998/Math/MathML";
const shown = { "≤": "⩽", "≥": "⩾" };
export function mathml(source) {
  if (!source) return null;
  const root = new DOMParser().parseFromString(source, "application/xml").documentElement;
  const safe = root.namespaceURI === MATHML && root.localName === "math" &&
    [root, ...root.querySelectorAll("*")].every(element => element.namespaceURI === MATHML &&
      [...element.attributes].every(({ name }) => name === "xmlns" || name === "data-symbol"));
  if (!safe) return null;
  const math = document.importNode(root, true);
  for (const mo of math.getElementsByTagNameNS(MATHML, "mo")) {
    if (shown[mo.textContent]) mo.textContent = shown[mo.textContent];
  }
  return math;
}

// Whether a LaTeX reading can be rendered: groups { } balanced, and inside
// a group no parenthesis or bracket closing what the group did not open, as
// in "\sqrt { x ) = 0 }", nor left open at its end. Outside groups brackets
// are free, for intervals such as "[ 0 , 1 )" or "] 0 , 1 [".
export function readable(latex) {
  const groups = [];
  for (const token of String(latex).split(/\s+/u)) {
    const depth = groups.length;
    if (token === "{") groups.push(0);
    else if (token === "}") {
      if (!depth || groups.pop() !== 0) return false;
    } else if (depth && (token === "(" || token === "[")) groups[depth - 1]++;
    else if (depth && (token === ")" || token === "]")) {
      if (!groups[depth - 1]) return false;
      groups[depth - 1]--;
    }
  }
  return groups.length === 0;
}
