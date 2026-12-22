import { hasFractionShape, fractionFallback, mixedReading } from "./mixed-reading.mjs";
import { continuousRun, fuseLine } from "./fusion.mjs";
import { loadFusion, fusionInfo, loadFormulaReader, loadMathReader, loadRecognizer, mathModelInfo, modelInfo } from "./model.js?v=paired279";

let model, local, language, demo;
self.onmessage = async ({ data }) => {
  if ("local" in data) {
    try {
      local = data.local;
      demo = data.demo === true;
      language = data.language;
      // A formula-only session (Evaluate's Math formulas set) loads the maths
      // module, not the line model; other sessions load the line model and
      // the maths module only on a first formula.
      if (data.reader === "formula") await loadFormulaReader(local);
      else model = await loadRecognizer(data.local, data.language, demo);
      self.postMessage({ ready: true });
    } catch {
      self.postMessage({ ready: false });
    }
    return;
  }

  const { revision, strokes, outputType = "auto", debug = false, multiline = false } = data;
  if (outputType === "formula") return readFormula(revision, strokes, demo && data.preview === true);
  try {
    // A formula-only session that reads a line after all loads the line model then.
    model ??= await loadRecognizer(local, language, demo);
    const reader = await readerFor(outputType);
    const settings = decoding(model.options, outputType);
    // The model and settings let the evaluate page record how each reading was made.
    const languageModel = reader === model.reader ? (outputType === "number" ? null : `lm/${language}-4.lm`) : "lm/math-5.lm";
    const inputLanguage = language;
    const how = { model: demo && reader === model.reader ? fusionInfo() : modelInfo(local), decoding: { ...settings, languageModel } };
    // Only the demo enables fusion. Evaluate keeps its recorded baseline.
    const dual = demo && ["auto", "number", "text"].includes(outputType);
    let read;
    if (dual) {
      settings.markOrder = "strokes";
      how.decoding.markOrder = settings.markOrder;
      try { read = await loadFusion(local); } catch { /* retain the pen reading */ }
    }
    const finish = (result, points) => {
      if (!dual) return undefined;
      return read ? fuseLine(read, points, inputLanguage, outputType, result) : "offline";
    };
    // A stacked fraction may be mistaken for two lines. Keep the line
    // scores and diagnostics intact and send keyboard choices separately.
    const extra = demo && outputType === "auto" && hasFractionShape(strokes)
      ? await fractionSuggestions(strokes, reader, settings) : [];
    // Multi-line ink (M5.2b): split into text lines, read each line. One
    // line found reads as before, with the debug view when asked.
    if (multiline) {
      const read = await reader.recognizeMultiline(strokes, settings);
      if (read.lines.length > 1 && !(dual && continuousRun(read.lines))) {
        // `result` holds the joined text as one candidate, for pages that read one line.
        const lines = read.lines.map(({ strokes: ids, box, slope, result }) => {
          const method = finish(result, ids.map(id => strokes[id]));
          return { strokes: ids, box, slope, candidates: result.candidates, method };
        });
        const text = !dual ? read.text : lines.map(line => line.candidates[0]?.text ?? "").join("\n");
        const result = { candidates: [{ text, score: 1 }], multiline: true };
        const method = lines.find(line => line.method !== "fusion")?.method ?? lines[0].method;
        return self.postMessage({ revision, result, lines, text, method, extra, ...how });
      }
      const [line] = read.lines;
      const inOrder = read.lines.length === 1 && line.strokes.length === strokes.length
        && line.strokes.every((id, i) => id === i);
      if (inOrder && !debug) {
        const method = finish(line.result, strokes);
        return self.postMessage({ revision, result: line.result, method, extra, ...how });
      }
    }
    const result = await reader.recognize(strokes, { ...settings, debug });
    const method = finish(result, strokes);
    if (dual && result.debug) {
      result.debug.readerLabel = method === "fusion" ? "M2.12 · M2.11" : "M2.11";
    }
    if (method === "fusion" && result.debug) {
      // The totals and the alignment come from the trajectory beam.
      // Never attach them to a different word after reranking.
      const trace = result.debug;
      if (trace.candidates[0]?.text !== result.candidates[0].text) trace.alignment = null;
      const original = trace.candidates;
      trace.candidates = result.candidates.map(c => {
        const terms = original.find(t => t.text === c.text);
        return { ...terms, text: c.text, score: c.score };
      });
    }
    // postMessage copies enumerable properties only: send the hidden debug object (ADR 0029) next to the result.
    self.postMessage({ revision, result, method, extra, debug: result.debug, ...how });
  } catch {
    self.postMessage({ revision, error: true });
  }
};

// Inline maths and alphanumeric use the maths LM. If it cannot load, they
// read without an LM, as before.
async function readerFor(outputType) {
  if (outputType !== "inline-math" && outputType !== "alphanumeric") return model.reader;
  try {
    return await loadMathReader(local);
  } catch {
    return model.reader;
  }
}

// Number, alphanumeric and inline maths ignore the prose LM (ADR 0026). Leave
// the beam settings to the wrapper, which uses the maths LM defaults for the
// last two (ADR 0032) and its no-LM defaults for number.
function decoding(options, outputType) {
  if (outputType === "auto" || outputType === "text") return { ...options, outputType };
  const { languages, maxCandidates } = options;
  return { languages, maxCandidates, outputType };
}

// Only try a page reading for a tall leading stroke with a central cusp.
// The Wasm page reader checks the equations and owns the segmentation.
function possibleBrace(strokes) {
  if (strokes.length < 9 || strokes.length > 61) return -1;
  const bounds = strokes.map(path => {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { x, y } of path) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { left, right, top, bottom };
  });
  const index = bounds.findIndex(b => bounds.every(n => n === b || n.left > b.right));
  if (index < 0 || strokes[index].length < 7) return -1;
  const { left, right, top, bottom } = bounds[index];
  const w = right - left, h = bottom - top;
  if (h <= 0 || w < h * 0.06 || w > h * 0.28) return -1;
  // The generic page reader can also find two rows beside a parenthesis.
  // Match the brace detector's two inset shoulders, in either pen direction.
  const path = strokes[index];
  const first = path[0], last = path[path.length - 1];
  if (Math.min(first.x, last.x) < left + 0.68 * w || Math.abs(first.y - last.y) < 0.85 * h) return -1;
  let upper = false, tip = false, lower = false;
  for (const point of path) {
    const x = (point.x - left) / w, y = (point.y - top) / h;
    if ((y < 0.4 || y > 0.6) && x < 0.18) return -1;
    if (y >= 0.43 && y <= 0.57 && x <= 0.1) tip = true;
    if (x >= 0.22 && x <= 0.78) {
      if (y >= 0.08 && y < 0.43) upper = true;
      if (y >= 0.57 && y <= 0.92) lower = true;
    }
  }
  return upper && tip && lower ? index : -1;
}

// Formulas use the separate maths module (M8.10), downloaded on first use.
// It returns a maths result v1 (kind "math"), not a line result.
async function readFormula(revision, strokes, preview) {
  let maths;
  try {
    maths = await loadFormulaReader(local, preview);
  } catch {
    self.postMessage({ revision, error: "formula-unavailable" });
    return;
  }
  try {
    const start = performance.now();
    const brace = preview ? possibleBrace(strokes) : -1;
    if (brace >= 0) {
      const { layout, math } = await maths.recognizePage(strokes, { maxCandidates: 5 }).catch(() => ({}));
      // Only display a pair when exactly the leading brace is unresolved.
      // Each result uses its own local stroke indices, never the whole pad.
      if (math?.length === 2 && layout.unresolved.length === 1 && layout.unresolved[0] === brace &&
          math.every(row => !row.result.partial && row.result.candidates[0]?.latex.includes("=")) &&
          math[0].strokes.length + math[1].strokes.length === strokes.length - 1) {
        self.postMessage({ revision, equations: math.map(row => row.result.candidates[0]) });
        return;
      }
    }
    const maxCandidates = demo ? 16 : 5;
    const result = await maths.recognize(strokes, { maxCandidates });
    // prior: the LaTeX prior's weight (M8.11c), or null without one. As for
    // lines, the model and settings say how the reading was made (Evaluate).
    const priorWeight = maths.priorWeight ?? null;
    self.postMessage({ revision, result, ms: performance.now() - start, prior: priorWeight, model: mathModelInfo(local),
      decoding: { maxCandidates, latexPrior: priorWeight !== null, priorWeight } });
  } catch {
    self.postMessage({ revision, error: true });
  }
}

// The maths module is optional. Losing it must not prevent a text reading.
async function fractionSuggestions(strokes, reader, settings) {
  let maths;
  try { maths = await loadFormulaReader(local); } catch { return []; }
  const markup = new Map();
  function remember(result) {
    for (const candidate of result.candidates ?? []) markup.set(candidate.latex, candidate.mathml);
    return result;
  }
  const tracked = { recognize: async (...args) => remember(await maths.recognize(...args)) };
  let mixed, variants;
  try {
    const page = await maths.recognizePage(strokes, { maxCandidates: 1 });
    for (const group of page.math ?? []) remember(group.result);
    mixed = await mixedReading(strokes, page, reader, settings, tracked);
  } catch { /* The fraction partition can still succeed. */ }
  try {
    variants = await fractionFallback(strokes, reader, settings, tracked, true);
  } catch { /* Keep the page reading. */ }
  return [...new Set([mixed, ...(variants ?? [])].filter(Boolean))].slice(0, 3)
    .map(text => ({ text, mathml: markup.get(text.split("$")[1]) }));
}
