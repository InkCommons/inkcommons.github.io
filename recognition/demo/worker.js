import { continuousRun, fuseLine } from "./fusion.mjs";
import { loadFusion, fusionInfo, loadFormulaReader, loadMathReader, loadRecognizer, mathModelInfo, modelInfo } from "./model.js?v=fusion1";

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
  if (outputType === "formula") return readFormula(revision, strokes);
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
        return self.postMessage({ revision, result, lines, text, method, ...how });
      }
      const [line] = read.lines;
      const inOrder = read.lines.length === 1 && line.strokes.length === strokes.length
        && line.strokes.every((id, i) => id === i);
      if (inOrder && !debug) {
        const method = finish(line.result, strokes);
        return self.postMessage({ revision, result: line.result, method, ...how });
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
    self.postMessage({ revision, result, method, debug: result.debug, ...how });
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

// Formulas use the separate maths module (M8.10), downloaded on first use.
// It returns a maths result v1 (kind "math"), not a line result.
async function readFormula(revision, strokes) {
  let maths;
  try {
    maths = await loadFormulaReader(local);
  } catch {
    self.postMessage({ revision, error: "formula-unavailable" });
    return;
  }
  try {
    const start = performance.now();
    const maxCandidates = 5;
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
