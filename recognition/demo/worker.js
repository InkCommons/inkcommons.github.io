import { loadRecognizer, options } from "./model.js";

let reader;
self.onmessage = async ({ data }) => {
  if ("local" in data) {
    try {
      reader = await loadRecognizer(data.local);
      self.postMessage({ ready: true });
    } catch {
      self.postMessage({ ready: false });
    }
    return;
  }

  const { revision, strokes } = data;
  try {
    const { candidates } = await reader.recognize(strokes, options);
    self.postMessage({ revision, candidates: candidates.map(({ text, score }) => ({ text, score })) });
  } catch {
    self.postMessage({ revision, error: true });
  }
};
