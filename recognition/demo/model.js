import { createRecognizer } from "./recognizer.mjs";

// M2.7b preview bundle on the Hugging Face Hub (tag m2.7b-preview). Pin the
// commit so the weights, alphabet and LMs always come from one revision.
const MODEL_BASE_URL = "https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/dfff711bea721a8f89971071b12c39fec8de1692/";

// Share in-flight downloads within this worker, but allow a failed load to retry.
const cache = new Map();
function cached(url, load) {
  if (!cache.has(url.href)) {
    cache.set(url.href, load(url).catch(error => {
      cache.delete(url.href);
      throw error;
    }));
  }
  return cache.get(url.href);
}

async function bytes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("Download failed");
  return new Uint8Array(await response.arrayBuffer());
}

export async function loadRecognizer(local, language) {
  if (language !== "en" && language !== "fr") throw new RangeError("Unsupported language");
  const base = local ? new URL("./model/", import.meta.url) : MODEL_BASE_URL;
  // Each reader owns one LM. Keep the reader instead of a second copy of the LM bytes.
  return cached(new URL(`lm/${language}-4.lm`, base), async url => {
    const [wasm, weights, alphabet, lm] = await Promise.all([
      cached(new URL("./recognizer.wasm", import.meta.url), async url => WebAssembly.compile(await bytes(url))),
      cached(new URL("model.safetensors", base), bytes),
      cached(new URL("model.alphabet.txt", base), bytes),
      bytes(url),
    ]);
    const reader = await createRecognizer(wasm, { weights, alphabet, lm });
    const options = {
      languages: [language], maxCandidates: 4,
      beamWidth: 4, lmOrder: 4, lmWeight: 0.35, wordBonus: 1.5, charBonus: 1.0,
    };
    return { reader, options };
  });
}
