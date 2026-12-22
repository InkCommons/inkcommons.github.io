// Local symbol review accepts only archives written by the maths capture page.
// Discard all metadata except the confirmed prompt, display language and ink.
import { readMathCaptureFiles } from "../demo/collection.mjs?v=6";
import { documentXml, sets } from "./math-export.mjs?v=10";
import { displayLatex } from "../math-display.mjs";
import { timesOf } from "../writing-time.mjs";

// Set 3 in site revision 84d7097. Only a comment in math-v3.toml changed
// when M8.12 became M8.11b. The prompt IDs, LaTeX and MathML are identical.
const legacySet3Hash = "d0f0f6f50d31758a9c27979a56e63935281a1e02791d9ee9acc390d4781e6574";

function check(valid, field) {
  if (!valid) throw new Error("invalid maths capture " + field);
}

function point(text) {
  const values = text.split(" ", 5);
  check(values.length === 4 && values.every(v => Number.isFinite(+v) && String(+v) === v), "point");
  const [x, y, t, pressure] = values.map(Number);
  check(Math.abs(x) <= 1e6 && Math.abs(y) <= 1e6 && t >= 0 && t <= 86400000 &&
    pressure >= 0 && pressure <= 1, "point range");
  return { x, y, t, pressure };
}

function strokesOf(ink, sample, budget) {
  check(ink && ink.length <= 4 * 1024 * 1024 && Array.isArray(sample.pointerTypes) &&
    sample.pointerTypes.length > 0 && sample.pointerTypes.length <= 5000, "traces");
  const traces = [];
  for (const match of ink.matchAll(/<trace xml:id="t\d+">([^<]*)<\/trace>/g)) {
    check(traces.length < sample.pointerTypes.length, "trace count");
    traces.push(match[1]);
  }
  // Match the exact exporter dialect, including the source, prompt, timestamp,
  // profile and sequential trace IDs. Never parse untrusted XML into the DOM.
  // Pre-timestamp exports omit both fields. Explicit nulls are invalid.
  check(sample.startedAt !== null && sample.endedAt !== null, "sample time");
  const { startedAt } = timesOf(sample, check);
  check(traces.length === sample.pointerTypes.length &&
    documentXml(traces, sample.latex, sample.prompt, startedAt) === ink, "InkML profile");
  const strokes = traces.map(trace => {
    const points = trace.split(", ", budget.remaining + 1);
    check(points.length <= budget.remaining, "point count");
    budget.remaining -= points.length;
    return { points: points.map(point) };
  });
  check(strokes[0].points[0].t === 0, "start");
  return strokes;
}

export async function readReviewZip(file) {
  const files = await readMathCaptureFiles(file);
  const text = files.get("manifest.json");
  check(text && text.length <= 4 * 1024 * 1024, "manifest");
  let manifest;
  try { manifest = JSON.parse(text); }
  catch { throw new Error("invalid maths capture manifest"); }
  check(manifest?.version === 1 && manifest.kind === "math" && manifest.language === "und" &&
    manifest.confirmation === "formula" && Array.isArray(manifest.samples) &&
    manifest.samples.length === files.size - 2, "manifest");
  const set = Object.values(sets).find(({ list }) => list.list === manifest.prompts?.list &&
    list.version === manifest.prompts.version && (list.sha256 === manifest.prompts.sha256 ||
      (list === sets[3].list && manifest.prompts.sha256 === legacySet3Hash)));
  check(set, "prompt list");
  const byId = new Map(set.prompts.map(p => [p.id, p]));
  const refs = [], budget = { remaining: 1000000 };
  const samples = manifest.samples.map((sample, i) => {
    const id = "formula-" + String(i + 1).padStart(4, "0");
    check(sample?.id === id && sample.file === id + ".inkml" && sample.confirmed === true, "sample");
    const { prompt, latex } = sample;
    const reference = byId.get(prompt);
    check(reference && [undefined, "en", "fr"].includes(sample.lang), "truth");
    // Older captures without lang allow either decimal separator. Infer the
    // display language only for a French rendering distinct from the original.
    const lang = sample.lang === undefined && latex !== reference.latex ? "fr" : sample.lang;
    check(latex === displayLatex(reference.latex, lang), "truth");
    refs.push([id, prompt, latex].join("\t") + "\n");
    return { prompt, lang, strokes: strokesOf(files.get(sample.file), sample, budget) };
  });
  check(files.get("refs.tsv") === refs.join(""), "refs");
  return { samples, prompts: set.prompts };
}
