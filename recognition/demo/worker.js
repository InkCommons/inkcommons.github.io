import { loadFormulaReader, loadMathReader, loadRecognizer, mathModelInfo, modelInfo } from "./model.js?v=m811d";

let model, local, language;
self.onmessage = async ({ data }) => {
  if ("local" in data) {
    try {
      local = data.local;
      language = data.language;
      // A formula-only session (Evaluate's Math formulas set) loads the maths
      // module, not the line model; other sessions load the line model and
      // the maths module only on a first formula.
      if (data.reader === "formula") await loadFormulaReader(local);
      else model = await loadRecognizer(data.local, data.language);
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
    model ??= await loadRecognizer(local, language);
    const reader = await readerFor(outputType);
    const settings = decoding(model.options, outputType);
    // The model and settings let the evaluate page record how each reading was made.
    const languageModel = reader === model.reader ? (outputType === "number" ? null : `lm/${language}-4.lm`) : "lm/math-5.lm";
    const how = { model: modelInfo(local), decoding: { ...settings, languageModel } };
    // Multi-line ink (M5.2b): split into text lines, read each line. One
    // line found reads as before, with the debug view when asked.
    if (multiline) {
      const read = await reader.recognizeMultiline(strokes, settings);
      if (read.lines.length > 1) {
        // `result` holds the joined text as one candidate, for pages that read one line.
        const result = { candidates: [{ text: read.text, score: 1 }], multiline: true };
        const lines = read.lines.map(({ strokes, box, slope, result }) => ({ strokes, box, slope, candidates: result.candidates }));
        return self.postMessage({ revision, result, lines, text: read.text, ...how });
      }
      const [line] = read.lines;
      const inOrder = line?.strokes.every((id, i) => id === i) && line.strokes.length === strokes.length;
      if (inOrder && !debug) return self.postMessage({ revision, result: line.result, ...how });
    }
    const result = await reader.recognize(strokes, { ...settings, debug });
    // postMessage copies enumerable properties only: send the hidden debug object (ADR 0029) next to the result.
    self.postMessage({ revision, result, debug: result.debug, ...how });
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
