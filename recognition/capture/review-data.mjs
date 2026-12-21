// The private review refers to the original archive, never a rebuilt ZIP.
import { sets } from "./math-export.mjs?v=10";

const format = "inkcommons-symbol-review/1";
const suggestionsFormat = "inkcommons-symbol-suggestions/1";
const sampleId = i => "formula-" + String(i + 1).padStart(4, "0");

// Only the bundled prompt list identified by the ZIP supplies the split.
// Sets 4 and 5 can contain both dev and test formulas in a single run.
function devPrompts(prompts) {
  if (prompts === sets[2].prompts) return prompts;
  if (prompts === sets[4].prompts || prompts === sets[5].prompts) return prompts.filter(p => p.split === "dev");
  return [];
}

export function canSuggest(samples, prompts) {
  const allowed = new Set(devPrompts(prompts).map(p => p.id));
  return samples.some(s => allowed.has(s.prompt));
}

async function digest(blob) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
  return Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
}

export async function makeReview(zip, samples, reviewed) {
  const rows = samples.flatMap(({ prompt }, i) => reviewed.has(i) ?
    [{ id: sampleId(i), prompt, symbols: reviewed.get(i) }] : []);
  return { format, zipSha256: await digest(zip), samples: rows };
}

function check(valid) {
  if (!valid) throw new Error("Invalid symbol review");
}

function fields(record, names) {
  check(record && typeof record === "object" && !Array.isArray(record) &&
    Object.keys(record).length === names.length && names.every(k => Object.hasOwn(record, k)));
}

export function readReview(file, zip, samples, prompts) {
  return readSidecar(file, zip, samples, prompts, format);
}

export function readSuggestions(file, zip, samples, prompts) {
  return readSidecar(file, zip, samples, prompts, suggestionsFormat);
}

// Validate the entire sidecar before making any change to the editor.
// Trace numbering starts over in each formula. A late dot can belong to
// an earlier symbol, but strokes within each group retain their order.
async function readSidecar(file, zip, samples, prompts, expected) {
  check(file.size > 0 && file.size <= 64 * 1024 * 1024);
  const review = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
  const suggestions = expected === suggestionsFormat;
  const keys = ["format", "zipSha256", "samples"];
  fields(review, suggestions ? [...keys, "models"] : keys);
  check(review.format === expected && Array.isArray(review.samples) &&
    review.samples.length <= samples.length && review.zipSha256 === await digest(zip));
  if (suggestions) {
    check(canSuggest(samples, prompts));
    fields(review.models, ["pairs", "context", "pairsAlphabet", "contextAlphabet"]);
    check(Object.values(review.models).every(hash => typeof hash === "string" && /^[0-9a-f]{64}$/.test(hash)));
  } else check(review.samples.length > 0);
  const result = new Map();
  const byId = new Map(samples.map((s, i) => [sampleId(i), i]));
  const allowed = suggestions ? devPrompts(prompts) : prompts;
  const counts = new Map(allowed.map(p => [p.id, p.mathml.match(/\bdata-symbol="/g)?.length]));
  for (const row of review.samples) {
    fields(row, ["id", "prompt", "symbols"]);
    const i = byId.get(row.id);
    check(i !== undefined && !result.has(i) && row.prompt === samples[i].prompt &&
      Array.isArray(row.symbols) && row.symbols.length > 0 && row.symbols.length === counts.get(row.prompt));
    const remaining = new Map(samples[i].strokes.map((_, n) => ["t" + n, n]));
    for (const [j, group] of row.symbols.entries()) {
      fields(group, ["symbol", "traces"]);
      check(group.symbol === j && Array.isArray(group.traces) && group.traces.length > 0);
      let last = -1;
      for (const id of group.traces) {
        const ordinal = remaining.get(id);
        check(ordinal !== undefined && ordinal > last);
        remaining.delete(id);
        last = ordinal;
      }
    }
    check(remaining.size === 0);
    result.set(i, row.symbols);
  }
  return result;
}
