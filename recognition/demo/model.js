import { createRecognizer } from "./recognizer.mjs";

// Research-preview bundle on the Hugging Face Hub.
const MODEL_BASE_URL = "https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/main/";

export const options = {
  languages: ["en"], maxCandidates: 4,
  beamWidth: 4, lmOrder: 4, lmWeight: 0.35, wordBonus: 1.5, charBonus: 1.0,
};

async function bytes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("Download failed");
  return new Uint8Array(await response.arrayBuffer());
}

export async function loadRecognizer(local) {
  const base = local ? new URL("./model/", import.meta.url) : MODEL_BASE_URL;
  const [wasm, weights, alphabet, lm] = await Promise.all([
    bytes(new URL("./recognizer.wasm", import.meta.url)),
    bytes(new URL("model.safetensors", base)),
    bytes(new URL("model.alphabet.txt", base)),
    bytes(new URL("lm/en-4.lm", base)),
  ]);
  return createRecognizer(wasm, { weights, alphabet, lm });
}
