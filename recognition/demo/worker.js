import { loadRecognizer } from "./model.js";

let model;
self.onmessage = async ({ data }) => {
  if ("local" in data) {
    try {
      model = await loadRecognizer(data.local, data.language);
      self.postMessage({ ready: true });
    } catch {
      self.postMessage({ ready: false });
    }
    return;
  }

  const { revision, strokes, outputType = "auto" } = data;
  try {
    const result = await model.reader.recognize(strokes, decoding(model.options, outputType));
    self.postMessage({ revision, result });
  } catch {
    self.postMessage({ revision, error: true });
  }
};

// Number, alphanumeric and inline maths ignore the LM (ADR 0026). Leave the
// beam settings to the wrapper, which then uses its no-LM defaults.
function decoding(options, outputType) {
  if (outputType === "auto" || outputType === "text") return { ...options, outputType };
  const { languages, maxCandidates } = options;
  return { languages, maxCandidates, outputType };
}
