import { createRecognizer } from "./recognizer.mjs";

async function bytes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("Download failed");
  return new Uint8Array(await response.arrayBuffer());
}

let reader;
self.onmessage = async ({ data }) => {
  if (data.base) {
    try {
      const [wasm, weights, alphabet, lm] = await Promise.all([
        bytes("recognizer.wasm"),
        bytes(new URL("model.safetensors", data.base)),
        bytes(new URL("model.alphabet.txt", data.base)),
        bytes(new URL("lm/en-4.lm", data.base)),
      ]);
      reader = await createRecognizer(wasm, { weights, alphabet, lm });
      self.postMessage({ ready: true });
    } catch {
      self.postMessage({ ready: false });
    }
    return;
  }

  const { revision, strokes } = data;
  try {
    const { candidates } = await reader.recognize(strokes, { languages: ["en"], maxCandidates: 5 });
    self.postMessage({ revision, candidates: candidates.map(({ text, score }) => ({ text, score })) });
  } catch {
    self.postMessage({ revision, error: true });
  }
};
