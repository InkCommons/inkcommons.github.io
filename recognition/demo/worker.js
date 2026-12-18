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

  const { revision, strokes } = data;
  try {
    const result = await model.reader.recognize(strokes, model.options);
    self.postMessage({ revision, result });
  } catch {
    self.postMessage({ revision, error: true });
  }
};
